"""Bulk import from a platform's data export: free of AI, capped, repeatable, Pro-gated."""
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth import AuthUser, get_current_user
from app.config import settings
from app.database import AiUsageDB, Base, ProfileDB, ReelDB, get_db
from app.main import app
from app.ratelimit import _store as _ip_store
from app.routes import reels

PRO = AuthUser(id="u-pro", claims={"app_metadata": {"tier": "pro"}})
FREE = AuthUser(id="u-free", claims={})
IG = "https://www.instagram.com/reel/"


@pytest.fixture
def env(monkeypatch):
    _ip_store.clear()
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine)
    with Session() as db:
        db.add(ProfileDB(user_id="u-free", trial_started_at=datetime.utcnow() - timedelta(days=30)))
        db.commit()
    who, queued = {"user": PRO}, []

    def _db():
        with Session() as db:
            yield db
    monkeypatch.setattr(reels, "SessionLocal", Session)
    monkeypatch.setattr(reels, "_enqueue", lambda fn, *a: queued.append((fn, a)))
    # Any network read during an import is the bug this file exists to catch.
    monkeypatch.setattr(reels.extractor, "extract_info", lambda *_: pytest.fail("import must not fetch"))
    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_user] = lambda: who["user"]
    yield TestClient(app), Session, who, queued
    app.dependency_overrides.clear()


def _post(client, *items):
    return client.post("/api/reels/import", json={"items": list(items)})


def test_imports_without_spending_and_is_repeatable(env):
    client, Session, _, queued = env
    items = [
        {"url": IG + "AAA/?igsh=x", "text": "Three easy dinners for busy weeks\nmore", "uploader": "cook",
         "saved_at": 1700000000},
        {"url": IG + "AAA/"},                                        # same post twice in one file
        {"url": "https://www.youtube.com/shorts/dQw4w9WgXcQ"},
        {"url": "http://169.254.169.254/latest?q=instagram.com"},    # SSRF shape
    ]
    assert _post(client, *items).json() == {"imported": 2, "already_saved": 1, "unsupported": 1, "no_room": 0}
    assert _post(client, *items).json() == {"imported": 0, "already_saved": 3, "unsupported": 1, "no_room": 0}
    with Session() as db:
        ig = db.query(ReelDB).filter(ReelDB.platform == "instagram").one()
        yt = db.query(ReelDB).filter(ReelDB.platform == "youtube").one()
        assert (ig.title, ig.uploader, ig.summary_status) == ("Three easy dinners for busy weeks", "cook", "indexed")
        assert ig.created_at == datetime(2023, 11, 14, 22, 13, 20)   # the original save date
        assert yt.title == "YouTube Video" and "dQw4w9WgXcQ" in yt.thumbnail_url
        assert db.query(AiUsageDB).count() == 0
    assert queued == []


def test_a_save_date_in_the_future_is_not_believed(env):
    client, Session, *_ = env
    _post(client, {"url": IG + "F/", "saved_at": 4102444800})
    with Session() as db:
        assert db.query(ReelDB).one().created_at <= datetime.utcnow()


def test_stops_at_the_cap_and_says_so(env, monkeypatch):
    monkeypatch.setattr(settings, "PRO_SAVE_LIMIT", 2)
    client, Session, *_ = env
    r = _post(client, *[{"url": f"{IG}C{n}/", "saved_at": 1700000000 - n} for n in range(5)])
    assert r.json() == {"imported": 2, "already_saved": 0, "unsupported": 0, "no_room": 3}
    with Session() as db:                                            # sent newest first, so newest win
        assert {x.url[-2:] for x in db.query(ReelDB)} == {"C0", "C1"}


def test_free_plan_is_refused_and_told_why(env):
    client, Session, who, _ = env
    who["user"] = FREE
    r = _post(client, {"url": IG + "A/"})
    assert r.status_code == 403 and "Pro feature" in r.json()["detail"]
    assert client.get("/api/account/usage").json()["features"]["import"] is False


def test_oversized_batches_are_rejected(env):
    assert _post(env[0], *[{"url": f"{IG}{n}/"} for n in range(101)]).status_code == 422
    assert _post(env[0]).status_code == 422


def test_first_tap_reads_the_post_before_charging(env):
    client, Session, _, queued = env
    _post(client, {"url": IG + "T/"})
    with Session() as db:
        rid = db.query(ReelDB).one().id
    r = client.post(f"/api/reels/{rid}/summarize")
    assert r.status_code == 200 and r.json()["summary_status"] == "pending"
    assert [(fn, a[0]) for fn, a in queued] == [(reels._extract_and_summarize, rid)]
    with Session() as db:
        assert db.query(AiUsageDB).count() == 0                      # the chain charges, only if it finds text


def test_a_card_with_caption_and_picture_is_summarized_directly(env, monkeypatch):
    client, Session, _, queued = env
    _post(client, {"url": IG + "D/", "text": "Bake at 200 degrees for forty minutes, then rest it. " * 3})
    with Session() as db:
        row = db.query(ReelDB).one()
        row.thumbnail_url, rid = "https://x/y.jpg", row.id
        db.commit()
    monkeypatch.setattr(reels.summarizer, "summarize", lambda **k: {
        "summary": ["Bake it"], "tags": [], "category": "cooking", "title": None})
    r = client.post(f"/api/reels/{rid}/summarize")
    assert r.json()["summary_status"] == "ready" and queued == []
