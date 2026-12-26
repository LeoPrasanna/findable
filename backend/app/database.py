from sqlalchemy import create_engine, event, Column, String, DateTime, Date, JSON, Text, Integer, Boolean, ForeignKey
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import declarative_base, sessionmaker
from datetime import datetime
import logging
import uuid

from app.config import settings

logger = logging.getLogger(__name__)

# check_same_thread is a SQLite-only flag; omit it for Postgres/other drivers so a
# DATABASE_URL swap (with auth) needs no code change.
_is_sqlite = settings.DATABASE_URL.startswith("sqlite")
_connect_args = {"check_same_thread": False} if _is_sqlite else {}
# pool_pre_ping: the Supabase pooler recycles idle connections, so a pooled
# connection can be dead by the time we reuse it. Pre-ping validates it first,
# turning "server closed the connection unexpectedly" 500s into a transparent
# reconnect. Harmless on SQLite.
engine = create_engine(settings.DATABASE_URL, connect_args=_connect_args, pool_pre_ping=True)

if _is_sqlite:
    # SQLite ignores ON DELETE CASCADE unless foreign_keys is switched on per
    # connection — without this, deleting a reel strands its tasks/exercises.
    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_conn, _record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class ReelDB(Base):
    __tablename__ = "reels"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    # Owner (Supabase user id / JWT `sub`). Nullable so a pre-auth row or a migration
    # doesn't fail; every new save sets it. Indexed — every list/search filters on it.
    user_id = Column(String, nullable=True, index=True)
    # NOT globally unique: two users may save the same link. Dedup is per-user in the
    # save route, by post rather than URL (extractor.post_key).
    url = Column(String, nullable=False, index=True)
    platform = Column(String, nullable=False)
    title = Column(Text, nullable=True)
    thumbnail_url = Column(String, nullable=True)
    uploader = Column(String, nullable=True)
    duration = Column(Integer, nullable=True)
    summary = Column(JSON, nullable=True)
    tags = Column(JSON, nullable=True)
    category = Column(String, nullable=True)
    # pending = card saved, AI summary running in background; ready = summarized;
    # skipped = nothing readable to summarize; failed = summary errored (retryable).
    summary_status = Column(String, nullable=False, default="ready")
    raw_text = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    summarize_count = Column(Integer, nullable=False, default=0)
    tasks_count = Column(Integer, nullable=False, default=0)        # AI task/recipe generations
    workout_count = Column(Integer, nullable=False, default=0)      # AI workout generations
    itinerary_count = Column(Integer, nullable=False, default=0)    # AI itinerary generations (travel)
    # Stored trip itinerary (travel reels, Pro feature). JSON blob rather than a
    # child table: items aren't individually editable like tasks/exercises, so a
    # single document is simpler and regenerates atomically.
    itinerary = Column(JSON, nullable=True)
    # Flagged by the summarizer when the content is medical/high-stakes health or
    # safety advice. Sensitive reels keep thumbnail+summary+notes but are never
    # turned into tasks/workouts (enforced server-side in routes/workout.py) and
    # the app shows a "not responsible" disclaimer.
    is_sensitive = Column(Boolean, nullable=False, default=False)
    # When startup recovery last re-ran this reel's summary for free.
    #
    # recover_pending_summaries() charges nothing (user=None) because an
    # interrupted summary is our crash, not the user's action. Without this
    # stamp, a row that can never finish was re-summarized on every cold start —
    # unbounded Claude spend that never appeared in ai_usage or the action log.
    # Set = a free recovery has already been spent on this row; it gets one.
    recovered_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ExtractionCacheDB(Base):
    """
    Caches successful yt-dlp extractions keyed by canonical URL. Survives reel
    deletion, so deleting and re-saving the same link is instant and never
    re-hits the source platform (fewer requests = less throttling).
    """
    __tablename__ = "extraction_cache"

    url = Column(String, primary_key=True)
    platform = Column(String, nullable=False)
    title = Column(Text, nullable=True)
    caption = Column(Text, nullable=True)
    transcript = Column(Text, nullable=True)
    best_text = Column(Text, nullable=True)
    thumbnail_url = Column(String, nullable=True)
    uploader = Column(String, nullable=True)
    duration = Column(Integer, nullable=True)
    needs_audio = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class WorkoutExerciseDB(Base):
    __tablename__ = "workout_exercises"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    reel_id = Column(String, ForeignKey("reels.id", ondelete="CASCADE"), nullable=False)
    name = Column(String, nullable=False)
    type = Column(String, default="strength")        # strength | cardio | core | flexibility
    muscle_group = Column(String, default="full_body")
    sets = Column(Integer, nullable=True)
    reps = Column(Integer, nullable=True)
    duration_seconds = Column(Integer, nullable=True) # for holds: plank, wall-sit
    rest_seconds = Column(Integer, default=60)
    is_estimated = Column(Boolean, default=False)
    sort_order = Column(Integer, default=0)
    workout_name = Column(String, nullable=True)
    difficulty = Column(String, default="intermediate")
    estimated_minutes = Column(Integer, default=20)


class TaskDB(Base):
    __tablename__ = "tasks"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    reel_id = Column(String, ForeignKey("reels.id", ondelete="CASCADE"), nullable=False)
    text = Column(Text, nullable=False)
    emoji = Column(String, default="✅")
    estimated_minutes = Column(Integer, nullable=True)
    completed = Column(Boolean, default=False)
    sort_order = Column(Integer, default=0)
    kind = Column(String, default="task")     # "step" (ordered how-to) | "task" (standalone)
    source = Column(String, default="content") # "content" | "title" | "notes" (how it was derived)
    created_at = Column(DateTime, default=datetime.utcnow)


class TodoDB(Base):
    """The user's cross-reel action list — "things I actually mean to do".

    Deliberately NOT `TaskDB`. Those rows are recipe/how-to steps scoped to one
    reel: they're deleted wholesale when tasks are regenerated (see
    `routes/workout.py`), read back per-reel without filtering on `kind`, and
    owned only via a join to the parent reel. A todo has to outlive all of that
    — it can exist with no reel at all, and must never be collateral damage of
    a recipe regeneration.

    `title`/`description` are COPIED from the reel when added rather than
    joined, so `ondelete="SET NULL"` leaves a still-readable todo instead of a
    dangling row. Deleting a save should not silently delete the user's plan.

    `due_date` is a plain calendar date supplied by the client in ITS OWN
    timezone and never converted server-side. "Today" is a device-local
    concept: storing an instant would make a 9 p.m. IST task read as tomorrow
    to a UTC server. Bucketing (overdue / today / upcoming) is done client-side
    against the device clock for the same reason.
    """
    __tablename__ = "todos"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    # Owned directly (not via a reel join) — a standalone todo has no reel.
    user_id = Column(String, nullable=False, index=True)
    reel_id = Column(String, ForeignKey("reels.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(Text, nullable=False)
    description = Column(Text, nullable=True)
    priority = Column(String, nullable=False, default="medium")   # high | medium | low
    due_date = Column(Date, nullable=True)                        # null = "Someday"
    completed = Column(Boolean, nullable=False, default=False)
    completed_at = Column(DateTime, nullable=True)                # UTC instant — ordering/audit
    # The user's LOCAL calendar day at the moment they ticked it off, sent by the
    # client. `completed_at` alone can't answer "did I hit today's goal?" — a task
    # finished at 9 p.m. in Delhi is stamped 15:30 UTC the same day, but one
    # finished at 9 p.m. in Los Angeles is stamped 04:00 UTC the NEXT day, so a
    # UTC-derived "today" would move someone's daily streak by a day. Same
    # reasoning as `due_date`: calendar days are local, and we store them as given.
    completed_on = Column(Date, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class DeletedSaveDB(Base):
    """A post this user deleted, so that importing an export again leaves it out.

    Without this, "newest first" brings back exactly what was just deleted: those are
    the newest posts the library is missing. Only a hash is kept, so a deleted link is
    not still sitting here in readable form. Goes with the account.
    """
    __tablename__ = "deleted_saves"

    user_id = Column(String, primary_key=True)
    post_hash = Column(String, primary_key=True)       # SHA-256 of extractor.post_key()


class ProfileDB(Base):
    """Server-side per-user state the JWT can't carry (and the client can't
    forge): the trial clock. Created lazily on the user's first authenticated
    request. `trial_extra_days` is the seam a future referral program credits —
    the entitlement math already honors it."""
    __tablename__ = "profiles"

    user_id = Column(String, primary_key=True)
    trial_started_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    trial_extra_days = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    # ── Share key (Android invisible share) ────────────────────────────────
    # The no-display share Activity runs OUTSIDE the JS runtime and cannot use
    # the Supabase session: access tokens live ~1 h and only refresh while the
    # app is open, so a share at lunch after opening the app at breakfast would
    # always 401. Refreshing from native code was rejected — Supabase rotates
    # refresh tokens, so a native refresh revokes the token the app still holds
    # and signs the user out. See app/sharekey.py for the whole rationale.
    #
    # SHA-256 of the key, never the key itself. The tier/subject snapshots are
    # taken from the VERIFIED JWT at mint time, because a share-key request has
    # no JWT to read `app_metadata.tier` or the email from — without them a Pro
    # user's silent share would be entitled as free, and its AI usage would
    # charge a different quota bucket than a normal save.
    share_key_hash = Column(String, index=True)
    share_key_tier = Column(String)
    share_key_subject = Column(String)


class TrialGrantDB(Base):
    """One row per normalized-email hash that has ever consumed a trial.

    Containment for the re-signup loophole: deleting the account (or signing up
    as you+2@gmail.com) yields a new user id, but the normalized email hashes to
    the same row — the new profile inherits the ORIGINAL trial start instead of
    a fresh 10 days. Stores only a SHA-256 of the normalized email, never the
    address itself."""
    __tablename__ = "trial_grants"

    email_hash = Column(String, primary_key=True)
    trial_started_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class AiUsageDB(Base):
    """Per-user, per-UTC-day count of AI actions — the daily quota counter.

    DB-backed (unlike the in-memory per-IP rate limiter) so it survives restarts/
    redeploys and can't be reset by rotating IPs. One row per user per day; the
    quota helper increments `count` and refuses once it hits the limit."""
    __tablename__ = "ai_usage"

    user_id = Column(String, primary_key=True)
    day = Column(Date, primary_key=True)
    count = Column(Integer, nullable=False, default=0)


class AiActionLogDB(Base):
    """One row per successfully charged AI action — the human-readable companion
    to `ai_usage`'s bare counter, so "95 of 100 left" can be expanded into WHAT
    those actions were.

    Deliberately short-lived: rows are pruned past `AI_LOG_RETENTION_DAYS` (see
    app/quota.py). This is a UI convenience, not an audit trail — never make
    anything depend on old rows being here. Written best-effort AFTER the charge
    succeeds, so a logging failure can never block or refund an AI action."""
    __tablename__ = "ai_action_log"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, nullable=False, index=True)
    day = Column(Date, nullable=False, index=True)      # UTC day, matches ai_usage
    action = Column(String, nullable=False)             # summary | tasks | workout | itinerary | ask …
    label = Column(String, nullable=True)               # reel title / question snippet (truncated)
    created_at = Column(DateTime, default=datetime.utcnow)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_tables():
    """Bring the schema up to date. Alembic is now the single schema authority:
    `alembic upgrade head` creates everything on a fresh DB and applies any new
    migrations on an existing one — idempotent, so a no-op once at head.

    This replaces the old `create_all()` + `ALTER TABLE … except: pass` loop,
    which silently swallowed failures and is unsafe on Postgres (a failed
    statement aborts the whole transaction, so the first duplicate-column error
    would kill every later ALTER — meaning new columns would silently never
    apply to the live DB). See TODO → "Alembic migrations".

    Runs on startup; fine for a single instance. If the app is ever scaled
    horizontally, move this to a one-shot deploy step (Render preDeployCommand)
    so instances don't race to migrate."""
    from pathlib import Path
    from alembic import command
    from alembic.config import Config

    backend_dir = Path(__file__).resolve().parent.parent   # …/backend
    cfg = Config(str(backend_dir / "alembic.ini"))
    # Absolute script location so it works regardless of the process cwd
    # (env.py supplies the DB URL from settings, so no url is set here).
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))

    try:
        command.upgrade(cfg, "head")
    except OperationalError as e:
        # WHY THIS BLOCK EXISTS (outage 2026-09-07 → 09-09).
        #
        # The savehere-dev Supabase project hit the free tier's 7-day idle pause.
        # This call then raised OperationalError, uvicorn exited with status 3,
        # and Render crash-looped — serving NOTHING, with no line anywhere saying
        # why. Diagnosing it took a deploy log plus a local repro, because the
        # symptom (TLS connects, no HTTP response) looks like a hundred things.
        #
        # The re-raise is deliberate: a backend that cannot reach its database
        # must NOT come up and start answering requests. This block only makes
        # the death legible.
        host = "?"
        try:                                    # never let logging hide the error
            host = make_url(settings.DATABASE_URL).host or "?"
        except Exception:
            pass
        paused = "Tenant or user not found" in str(e) or "ENOTFOUND" in str(e)
        logger.critical(
            "[STARTUP] DATABASE UNREACHABLE at %s — the app cannot start.\n"
            "          %s\n"
            "          Checked in order: is the Supabase project PAUSED (free tier "
            "pauses after 7 days idle)? is DATABASE_URL set on THIS Render service? "
            "is it the SESSION pooler (:5432), not direct (IPv6) or transaction (:6543)?\n"
            "          Underlying error: %s",
            host,
            "This looks like a PAUSED or DELETED Supabase project — restore it in the "
            "Supabase dashboard, then redeploy." if paused
            else "The database refused or dropped the connection.",
            e,
        )
        raise
