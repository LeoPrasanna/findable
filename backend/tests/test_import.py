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
    assert _post(client, *items).json() == {"imported": 2, "already_saved": 1, "unsupported": 1, "no_room": 0, "deleted_before": 0}
    assert _post(client, *items).json() == {"imported": 0, "already_saved": 3, "unsupported": 1, "no_room": 0, "deleted_before": 0}
    with Session() as db:
        ig = db.query(ReelDB).filter(ReelDB.platform == "instagram").one()
        yt = db.query(ReelDB).filter(ReelDB.platform == "youtube").one()
        assert (ig.title, ig.uploader, ig.summary_status) == ("Three easy dinners for busy weeks", "cook", "indexed")
        assert ig.created_at == datetime(2023, 11, 14, 22, 13, 20)   # the original save date
        assert ig.category == yt.category == "imported"
        assert yt.title == "YouTube Video" and "dQw4w9WgXcQ" in yt.thumbnail_url
        assert db.query(AiUsageDB).count() == 0
        rid = ig.id
    assert queued == []
    usage = client.get("/api/account/usage").json()
    assert (usage["imported"], usage["categories"]) == (2, 0)        # a waiting place, not a category
    assert len(client.get("/api/reels/?category=imported").json()["items"]) == 2
    # It says where a save came from, so nobody files one there by hand.
    assert client.patch(f"/api/reels/{rid}/category", json={"category": "imported"}).status_code == 422


def test_a_save_date_in_the_future_is_not_believed(env):
    client, Session, *_ = env
    _post(client, {"url": IG + "F/", "saved_at": 4102444800})
    with Session() as db:
        assert db.query(ReelDB).one().created_at <= datetime.utcnow()


def test_stops_at_the_cap_and_says_so(env, monkeypatch):
    monkeypatch.setattr(settings, "PRO_SAVE_LIMIT", 2)
    client, Session, *_ = env
    r = _post(client, *[{"url": f"{IG}C{n}/", "saved_at": 1700000000 - n} for n in range(5)])
    assert r.json() == {"imported": 2, "already_saved": 0, "unsupported": 0, "no_room": 3, "deleted_before": 0}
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
    assert r.json()["category"] == "cooking"                         # no longer "imported"
    assert client.get("/api/account/usage").json()["imported"] == 0


def test_same_post_is_recognised_however_the_link_was_made(env):
    """The live library's real link shapes against the shapes exports use."""
    client, Session, *_ = env
    shared_vs_exported = [
        ("https://www.instagram.com/reel/DAbc_1-2?stkn=random", IG + "DAbc_1-2/"),
        ("https://www.instagram.com/p/DXyz9", IG + "DXyz9/"),
        ("https://youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/shorts/dQw4w9WgXcQ"),
        ("https://youtube.com/watch?v=aaaaaaaaaaa", "https://www.youtube.com/shorts/aaaaaaaaaaa"),
        ("https://www.tiktok.com/@cook/video/7301234567890123456", "https://www.tiktok.com/@/video/7301234567890123456"),
        ("https://www.threads.net/@a/post/C1a", "https://www.threads.com/t/C1a"),
        ("https://www.linkedin.com/posts/x_y-share-7484148180528504832-d6fU",
         "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A7484148180528504832"),
        ("https://www.facebook.com/reel/123456", "https://www.facebook.com/watch/?v=123456"),
    ]
    with Session() as db:
        db.add_all(ReelDB(user_id="u-pro", url=mine, platform="x", title="t") for mine, _ in shared_vs_exported)
        db.commit()
    r = _post(client, *[{"url": theirs} for _, theirs in shared_vs_exported]).json()
    assert (r["imported"], r["already_saved"]) == (0, len(shared_vs_exported))
    # Different posts must never be mistaken for each other.
    assert _post(client, {"url": IG + "OTHER/"}, {"url": "https://www.linkedin.com/posts/a-share-7484148180528504833-x"}
                 ).json()["imported"] == 2


def test_a_deleted_save_stays_deleted_when_imported_again(env):
    client, Session, *_ = env
    a, b = {"url": IG + "KEEP/"}, {"url": IG + "GONE/"}
    _post(client, a, b)
    with Session() as db:
        rid = db.query(ReelDB).filter(ReelDB.url.like("%GONE%")).one().id
    assert client.delete(f"/api/reels/{rid}").status_code == 200
    r = _post(client, a, b).json()
    assert (r["imported"], r["already_saved"], r["deleted_before"]) == (0, 1, 1)
    # Deleting is not a ban: saving the link again works, and can be deleted again.
    with Session() as db:
        db.add(ReelDB(id="back", user_id="u-pro", url=IG + "GONE", platform="instagram", title="t"))
        db.commit()
    assert _post(client, b).json()["already_saved"] == 1
    assert client.delete("/api/reels/back").status_code == 200


def test_deletions_are_private_to_the_account_and_go_with_it(env, monkeypatch):
    from app.database import DeletedSaveDB
    from app.routes import account
    monkeypatch.setattr(account, "_delete_auth_user", lambda *_: True)
    client, Session, who, _ = env
    _post(client, {"url": IG + "X/"})
    with Session() as db:
        rid = db.query(ReelDB).one().id
    client.delete(f"/api/reels/{rid}")
    who["user"] = AuthUser(id="u-other", claims={"app_metadata": {"tier": "pro"}})
    assert _post(client, {"url": IG + "X/"}).json()["imported"] == 1
    who["user"] = PRO
    client.delete("/api/account")
    with Session() as db:
        assert db.query(DeletedSaveDB).count() == 0


def test_check_reports_what_would_happen_and_changes_nothing(env, monkeypatch):
    monkeypatch.setattr(settings, "PRO_SAVE_LIMIT", 60)
    client, Session, who, _ = env
    _post(client, {"url": IG + "HAVE/"}, {"url": IG + "GONE/"})
    with Session() as db:
        rid = db.query(ReelDB).filter(ReelDB.url.like("%GONE%")).one().id
    client.delete(f"/api/reels/{rid}")
    urls = [IG + "HAVE/?stkn=1", IG + "NEW1/", "http://10.0.0.5/instagram.com", IG + "GONE/", IG + "NEW2/", IG + "NEW1/"]
    r = client.post("/api/reels/import/check", json={"urls": urls})
    assert r.json() == {"fresh": [1, 4], "already_saved": 2, "unsupported": 1, "deleted_before": 1,
                        "room": 59, "limit": 60, "keep_free": 50}
    with Session() as db:
        assert db.query(ReelDB).count() == 1
    who["user"] = FREE
    assert client.post("/api/reels/import/check", json={"urls": urls}).status_code == 403


def test_check_handles_the_biggest_export_quickly(env):
    import time
    client, *_ = env
    t = time.perf_counter()
    r = client.post("/api/reels/import/check", json={"urls": [f"{IG}Z{n}/" for n in range(5000)]})
    assert len(r.json()["fresh"]) == 5000 and time.perf_counter() - t < 5
    assert client.post("/api/reels/import/check", json={"urls": ["x"] * 5001}).status_code == 422
