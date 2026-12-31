import asyncio
import contextvars
import json
import os
import re
import secrets
import unicodedata
from datetime import date, datetime, timedelta, timezone
from typing import Any
from xml.sax.saxutils import escape as xml_escape
from fastapi import Body, Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

from database import get_connection, init_db, seed_admin_from_file, seed_sample_data
from services.achievements_service import evaluate_profile_and_achievements
from services.anki_service import check_anki_connection, sync_cards_to_anki
from services.auth_service import (
    AuthApiError,
    LOCAL_REFRESH_PREFIX,
    LOCAL_TOKEN_PREFIX,
    bootstrap_admin_from_env,
    get_supabase_auth_config,
    login_local_user,
    refresh_local_session,
    supabase_login,
    supabase_recover,
    supabase_refresh,
    supabase_signup,
    verify_local_token,
    verify_supabase_token,
)
from services.cover_service import (
    COVERS_DIR,
    compute_cover_key,
    ensure_cover_image,
    extract_base_title_and_part,
    find_cover_filename,
    resolve_cover_path,
)
from services.llm_service import (
    LlmApiError,
    analyze_error_patterns,
    diagnose_round_1,
    evaluate_retranslation,
    evaluate_round_2,
    evaluate_speaking_batch,
    explain_vocab_in_context,
    generate_scaffolding,
    generate_speaking_reply,
    generate_targeted_drill,
    grade_targeted_drill,
    group_flashcards_by_topic,
    translate_text,
)
from services.rss_service import fetch_rss_articles
from services.supabase_service import (
    delete_all_flashcards_from_supabase,
    delete_flashcard_from_supabase,
    delete_speaking_session_from_supabase,
    fetch_attempts_from_supabase,
    fetch_flashcards_from_supabase,
    fetch_speaking_sessions_from_supabase,
    fetch_study_logs_from_supabase,
    push_decks_to_supabase,
    test_supabase_connection,
    upsert_attempt_to_supabase,
    upsert_flashcard_to_supabase,
    upsert_speaking_session_to_supabase,
    upsert_study_log_to_supabase,
)
from services.vietnamese_chunker import chunk_paragraphs, clean_html_to_paragraphs

app = FastAPI(title="DailyTranslate Local API", version="1.1.0")

_DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
]
_env_cors = [
    origin.strip().rstrip("/")
    for origin in os.environ.get("CORS_ORIGINS", "").split(",")
    if origin.strip()
]
_cors_origins = list(dict.fromkeys([*_DEFAULT_CORS_ORIGINS, *_env_cors]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_CURRENT_GUEST_ID: contextvars.ContextVar[str] = contextvars.ContextVar("_CURRENT_GUEST_ID", default="")
_GUEST_ID_RE = re.compile(r"^guest_[a-zA-Z0-9_-]{8,48}$")


@app.middleware("http")
async def attach_guest_id_middleware(request: Request, call_next: Any) -> Any:
    raw_gid = (request.headers.get("X-Guest-Id") or "").strip()
    valid_gid = raw_gid if _GUEST_ID_RE.match(raw_gid) else ""
    token = _CURRENT_GUEST_ID.set(valid_gid)
    try:
        return await call_next(request)
    finally:
        _CURRENT_GUEST_ID.reset(token)


@app.on_event("startup")
def on_startup() -> None:
    init_db()
    seed_sample_data()
    conn = get_connection()
    try:
        has_env_admin = bootstrap_admin_from_env(conn)
        has_db_admin = bool(
            conn.execute(
                "SELECT 1 FROM local_users WHERE id = 'local-admin' LIMIT 1"
            ).fetchone()
        )
    finally:
        conn.close()
    if has_env_admin or has_db_admin:
        seed_admin_from_file(user_id="local-admin")


async def get_current_user(request: Request) -> dict[str, str] | None:
    auth_header = (request.headers.get("Authorization") or "").strip()
    if not auth_header:
        return None
    if not auth_header.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Header Authorization không hợp lệ.")
    token = auth_header[7:].strip()
    if not token:
        return None

    conn = get_connection()
    try:
        if token.startswith(LOCAL_TOKEN_PREFIX):
            local_user = verify_local_token(conn, token)
            if not local_user:
                raise HTTPException(
                    status_code=401, detail="Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại."
                )
            return local_user
        supa_url, supa_key = get_supabase_auth_config(conn)
    finally:
        conn.close()

    user = await verify_supabase_token(supa_url, supa_key, token)
    if not user:
        raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.")
    return user


def _user_id(user: dict[str, str] | None) -> str:
    return user["id"] if user else _CURRENT_GUEST_ID.get()


def _is_ephemeral_guest(uid: str) -> bool:
    return bool(uid and uid.startswith("guest_"))


def _ensure_user_seeded(conn: Any, uid: str) -> None:
    if not uid or uid == "local-admin":
        return
    art_count = conn.execute(
        "SELECT COUNT(*) FROM articles WHERE user_id = ? AND source_name != 'Dịch Nhanh'",
        (uid,),
    ).fetchone()[0]
    rss_count = conn.execute(
        "SELECT COUNT(*) FROM rss_sources WHERE user_id = ?",
        (uid,),
    ).fetchone()[0]
    if art_count == 0 or rss_count == 0:
        seed_sample_data(user_id=uid)


def _has_personal_supabase(conn: Any, uid: str) -> bool:
    scope_id = uid or "guest"
    rows = conn.execute(
        "SELECT key, value FROM user_settings WHERE user_id = ? AND key IN ('supabase_url', 'supabase_key')",
        (scope_id,),
    ).fetchall()
    kv = {r["key"]: (r["value"] or "").strip() for r in rows}
    return bool(kv.get("supabase_url") and kv.get("supabase_key"))


def _get_settings_dict(conn: Any, user_id: str = "") -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    cfg = {r["key"]: r["value"] for r in rows}

    env_gemini = os.environ.get("GEMINI_API_KEY", "").strip()
    env_supa_url = os.environ.get("SUPABASE_URL", "").strip()
    env_supa_key = os.environ.get("SUPABASE_KEY", "").strip()
    if env_gemini:
        cfg["api_key"] = env_gemini
    if env_supa_url:
        cfg["supabase_url"] = env_supa_url
    if env_supa_key:
        cfg["supabase_key"] = env_supa_key

    scope_id = user_id or "guest"
    urows = conn.execute(
        "SELECT key, value FROM user_settings WHERE user_id = ?", (scope_id,)
    ).fetchall()
    for r in urows:
        val = (r["value"] or "").strip()
        if r["key"] in ("api_key", "supabase_key"):
            if val:
                cfg[r["key"]] = r["value"]
        else:
            cfg[r["key"]] = r["value"]
    return cfg


def _get_public_settings_dict(conn: Any, user_id: str = "") -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    cfg = {r["key"]: r["value"] for r in rows}
    cfg["api_key"] = ""
    cfg["supabase_key"] = ""

    scope_id = user_id or "guest"
    urows = conn.execute(
        "SELECT key, value FROM user_settings WHERE user_id = ?", (scope_id,)
    ).fetchall()
    for r in urows:
        cfg[r["key"]] = r["value"]
    return cfg


def _today_vn() -> date:
    """Return current date in UTC+7 (Vietnam local time)."""
    vn_tz = timezone(timedelta(hours=7))
    return datetime.now(vn_tz).date()


def _record_study_day(conn: Any, date_str: str | None = None, user_id: str = "") -> None:
    target = date_str or _today_vn().isoformat()
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO user_study_logs (user_id, study_date, actions_count, updated_at)
        VALUES (?, ?, 1, ?)
        ON CONFLICT(user_id, study_date) DO UPDATE SET
            actions_count = actions_count + 1,
            updated_at = excluded.updated_at
        """,
        (user_id, target, now),
    )


def _compute_streak(conn: Any, user_id: str = "") -> dict[str, Any]:
    rows = conn.execute(
        "SELECT study_date FROM user_study_logs WHERE user_id = ? ORDER BY study_date ASC",
        (user_id,),
    ).fetchall()
    studied_dates = [r["study_date"] for r in rows]
    date_set = {date.fromisoformat(d) for d in studied_dates}
    today = _today_vn()
    studied_today = today in date_set

    # Current streak: count backwards from today (or yesterday if not studied today yet)
    current_streak = 0
    cursor = today if studied_today else today - timedelta(days=1)
    while cursor in date_set:
        current_streak += 1
        cursor -= timedelta(days=1)

    # Longest streak across all logged dates
    longest_streak = 0
    sorted_dates = sorted(date_set)
    run = 0
    prev: date | None = None
    for d in sorted_dates:
        if prev is not None and (d - prev).days == 1:
            run += 1
        else:
            run = 1
        if run > longest_streak:
            longest_streak = run
        prev = d

    return {
        "current_streak": current_streak,
        "longest_streak": longest_streak,
        "total_days": len(studied_dates),
        "studied_today": studied_today,
        "today": today.isoformat(),
        "studied_dates": studied_dates,
    }


def _serialize_lesson(conn: Any, row: Any) -> dict[str, Any]:
    attempts_rows = conn.execute(
        "SELECT * FROM attempts WHERE lesson_id = ? ORDER BY id ASC", (row["id"],)
    ).fetchall()
    attempts = []
    for a in attempts_rows:
        attempts.append(
            {
                "id": a["id"],
                "round": a["round"],
                "user_translation": a["user_translation"],
                "mqm_errors": json.loads(a["mqm_errors_json"] or "[]"),
                "score_summary": json.loads(a["score_summary_json"] or "{}"),
                "native_polish": a["native_polish"] if "native_polish" in a.keys() else "",
                "reference_translation": a["reference_translation"] if "reference_translation" in a.keys() else "",
                "target_sentence": a["target_sentence"] if "target_sentence" in a.keys() else "",
                "independence_score": a["independence_score"] if "independence_score" in a.keys() else 100,
                "revealed_hints_count": a["revealed_hints_count"] if "revealed_hints_count" in a.keys() else 0,
                "created_at": a["created_at"],
            }
        )
    base_title, part_number = extract_base_title_and_part(row["title"])
    cover_key = (
        row["cover_key"]
        if "cover_key" in row.keys() and row["cover_key"]
        else compute_cover_key(base_title)
    )
    cover_fname = find_cover_filename(cover_key)
    cover_url = None
    if cover_fname:
        try:
            cover_path = resolve_cover_path(cover_fname) or os.path.join(COVERS_DIR, cover_fname)
            mtime = int(os.path.getmtime(cover_path))
            cover_url = f"/api/covers/{cover_fname}?v={mtime}"
        except OSError:
            cover_url = f"/api/covers/{cover_fname}"

    return {
        "id": row["id"],
        "article_id": row["article_id"],
        "title": row["title"],
        "base_title": base_title,
        "part_number": part_number,
        "cover_key": cover_key,
        "cover_url": cover_url,
        "source_name": row["source_name"],
        "source_url": row["source_url"],
        "author": row["author"],
        "raw_text": row["raw_text"],
        "word_count": row["word_count"],
        "topic_domain": row["topic_domain"],
        "topic_register": row["topic_register"],
        "vocab_hints": json.loads(row["vocab_hints_json"] or "[]"),
        "grammar_hints": json.loads(row["grammar_hints_json"] or "[]"),
        "status": row["status"],
        "created_at": row["created_at"],
        "attempts": attempts,
    }


_BACKGROUND_COVER_TASKS: set[asyncio.Task[Any]] = set()


def _normalize_base_title(base: str) -> str:
    return re.sub(r"\s+", " ", (base or "").strip().lower())


def _resolve_duplicate_titles(conn: Any, articles: list[dict[str, Any]], user_id: str = "") -> None:
    """Ensure duplicate book titles get sequential (Phần N) suffixes and share cover_key."""
    existing_rows = conn.execute(
        "SELECT id, title FROM articles WHERE source_name != 'Dịch Nhanh' AND user_id = ?",
        (user_id,),
    ).fetchall()

    # Map normalized base_title -> list of (article_id | None, raw_title, part_num | None)
    groups: dict[str, list[tuple[int | None, str, int | None]]] = {}
    for r in existing_rows:
        b, p = extract_base_title_and_part(r["title"])
        norm = _normalize_base_title(b)
        groups.setdefault(norm, []).append((r["id"], b, p))

    for art in articles:
        b, p = extract_base_title_and_part(art["title"])
        norm = _normalize_base_title(b)
        existing = groups.get(norm, [])

        if existing:
            # If there's an existing unnumbered article with the same base title, upgrade it to (Phần 1)
            max_part = 0
            for eid, eb, ep in existing:
                if ep is None:
                    max_part = max(max_part, 1)
                    if eid is not None:
                        conn.execute(
                            "UPDATE articles SET title = ? WHERE id = ?",
                            (f"{eb} (Phần 1)", eid),
                        )
                else:
                    max_part = max(max_part, ep)

            next_part = max_part + 1 if p is None or p <= max_part else p
            art["title"] = f"{b} (Phần {next_part})"
            groups.setdefault(norm, []).append((None, b, next_part))
        else:
            groups.setdefault(norm, []).append((None, b, p))

        art["cover_key"] = compute_cover_key(b)


def _get_known_terms(conn: Any, user_id: str) -> list[str]:
    rows = conn.execute(
        "SELECT term_en FROM known_vocab WHERE user_id = ? ORDER BY id DESC LIMIT 80",
        (user_id,),
    ).fetchall()
    return [r["term_en"] for r in rows if r["term_en"]]


def _compute_independence_score(
    revealed_hints_count: int, total_hints_count: int, scaffolding_level: str
) -> int:
    lvl = (scaffolding_level or "full").strip().lower()
    if lvl == "hidden":
        return 100
    if total_hints_count <= 0:
        return 100
    revealed = max(0, min(revealed_hints_count, total_hints_count))
    return max(20, round(100 - (revealed / total_hints_count) * 70))


def _enqueue_retranslation_if_needed(
    conn: Any,
    user_id: str,
    lesson_id: int,
    lesson_title: str,
    source_vi: str,
    user_translation: str,
    native_polish: str,
    remaining_errors: list[dict[str, Any]],
    prev_errors: list[dict[str, Any]],
    score_summary: dict[str, Any],
    now_dt: datetime,
) -> bool:
    has_remaining_major = any(
        str(e.get("severity", "")).lower() == "major" for e in (remaining_errors or [])
    )
    has_prev_major = any(
        str(e.get("severity", "")).lower() == "major" for e in (prev_errors or [])
    )
    acc = score_summary.get("accuracy_score")
    flu = score_summary.get("fluency_score")
    avg_score = (
        (float(acc) + float(flu)) / 2
        if isinstance(acc, (int, float)) and isinstance(flu, (int, float))
        else 100.0
    )
    if not has_remaining_major and not (has_prev_major and avg_score < 85):
        return False

    clean_vi = (source_vi or "").strip()
    if not clean_vi:
        return False
    if len(clean_vi) > 420:
        first_sent = re.split(r"(?<=[.!?…])\s+|\n+", clean_vi)[0].strip()
        clean_vi = first_sent if len(first_sent) >= 20 else clean_vi[:400].strip()

    relevant_errors = remaining_errors if has_remaining_major else prev_errors
    due_at = (now_dt + timedelta(days=3)).isoformat()
    now_iso = now_dt.isoformat()
    conn.execute(
        """
        INSERT INTO retranslation_queue (
            user_id, lesson_id, lesson_title, source_vi,
            original_translation, original_native_polish, original_errors_json,
            stage, due_at, last_score, last_attempt_text, completed, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, ?)
        ON CONFLICT(user_id, lesson_id, source_vi) DO UPDATE SET
            lesson_title = excluded.lesson_title,
            original_translation = excluded.original_translation,
            original_native_polish = excluded.original_native_polish,
            original_errors_json = excluded.original_errors_json,
            stage = 0,
            due_at = excluded.due_at,
            completed = 0,
            updated_at = excluded.updated_at
        """,
        (
            user_id,
            lesson_id,
            lesson_title,
            clean_vi,
            user_translation,
            native_polish,
            json.dumps(relevant_errors[:8], ensure_ascii=False),
            due_at,
            int(round(avg_score)) if avg_score <= 100 else None,
            user_translation,
            now_iso,
            now_iso,
        ),
    )
    return True


async def _save_articles_as_lessons(
    conn: Any, articles: list[dict[str, Any]], auto_scaffold: bool, user_id: str = ""
) -> list[int]:
    config = _get_settings_dict(conn, user_id)
    known_terms = _get_known_terms(conn, user_id)
    now = datetime.now(timezone.utc).isoformat()
    _resolve_duplicate_titles(conn, articles, user_id)
    created_lessons: list[int] = []
    cover_jobs: dict[str, tuple[str, str]] = {}

    for art in articles:
        base_title, _ = extract_base_title_and_part(art["title"])
        cover_key = art.get("cover_key") or compute_cover_key(base_title)
        cur = conn.execute(
            """
            INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, cover_key, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                art["title"],
                art["source_name"],
                art["source_url"],
                art["author"],
                art["raw_text"],
                art["word_count"],
                cover_key,
                now,
            ),
        )
        article_id = cur.lastrowid
        scaffold = (
            await generate_scaffolding(art["raw_text"], config, known_terms=known_terms)
            if auto_scaffold
            else {"topic_and_tone": {"domain": "", "register": "casual"}, "vocab_hints": [], "grammar_hints": []}
        )
        topic = scaffold.get("topic_and_tone", {})
        domain = topic.get("domain", "Đời sống & Giao tiếp")
        lcur = conn.execute(
            """
            INSERT INTO lessons (article_id, topic_domain, topic_register, vocab_hints_json, grammar_hints_json, status, created_at)
            VALUES (?, ?, ?, ?, ?, 'new', ?)
            """,
            (
                article_id,
                domain,
                topic.get("register", "casual"),
                json.dumps(scaffold.get("vocab_hints", []), ensure_ascii=False),
                json.dumps(scaffold.get("grammar_hints", []), ensure_ascii=False),
                now,
            ),
        )
        created_lessons.append(lcur.lastrowid)
        cover_jobs.setdefault(cover_key, (base_title, domain))

    conn.commit()

    api_key = (config.get("api_key") or "").strip() if config.get("provider", "gemini") == "gemini" else ""
    for _, (b_title, dom) in cover_jobs.items():
        if not find_cover_filename(compute_cover_key(b_title)):
            task = asyncio.create_task(ensure_cover_image(b_title, api_key, dom))
            _BACKGROUND_COVER_TASKS.add(task)
            task.add_done_callback(_BACKGROUND_COVER_TASKS.discard)

    return created_lessons


class IngestTextRequest(BaseModel):
    title: str
    raw_text: str
    source_name: str = "Tự nhập"
    source_url: str = ""
    author: str = "Sưu tầm cá nhân"
    auto_scaffold: bool = True


class IngestRssRequest(BaseModel):
    feed_url: str
    source_name: str
    limit: int = 2
    auto_scaffold: bool = True


class AutoIngestRssRequest(BaseModel):
    limit: int = 3
    auto_scaffold: bool = True


class RssSourceCreate(BaseModel):
    name: str
    url: str
    description: str = ""
    category: str = "Giao tiếp / Đời thường"
    auto_fetch: bool = True


class RssSourcePatch(BaseModel):
    auto_fetch: bool


class FlashcardCreate(BaseModel):
    lesson_id: int | None = None
    front_vi: str
    back_en: str
    pos: str = ""
    note: str = ""


class TranslateRequest(BaseModel):
    text: str
    source_lang: str = "en"
    target_lang: str = "vi"
    tone: str = "Tự nhiên"


class VocabExplainRequest(BaseModel):
    lesson_id: int | None = None
    term: str
    english_sentence: str = ""
    vietnamese_context: str = ""


class DraftRequest(BaseModel):
    user_translation: str
    target_sentence: str | None = None
    revealed_hints_count: int = 0
    total_hints_count: int = 0
    scaffolding_level: str = "full"


class KnownVocabRequest(BaseModel):
    term_en: str
    vi_phrase: str = ""


class ReflectionRequest(BaseModel):
    attempt_id: int | None = None
    selected_errors: list[str] = []
    note: str = ""


class DrillGenerateRequest(BaseModel):
    pattern_ids: list[str] | None = None
    count: int = 4


class DrillGradeItem(BaseModel):
    vi_sentence: str
    user_translation: str
    target_pattern: str = ""


class DrillGradeRequest(BaseModel):
    items: list[DrillGradeItem]


class RetranslationSubmitRequest(BaseModel):
    user_translation: str


class ProfileUpdateRequest(BaseModel):
    display_name: str = ""
    bio: str = ""
    target_cefr: str = "B2"
    daily_goal_minutes: int = 15
    avatar_emoji: str = "🎓"


class AnkiSyncRequest(BaseModel):
    card_ids: list[int] | None = None
    lesson_id: int | None = None


class SettingsUpdate(BaseModel):
    provider: str
    step1_model: str
    step2_model: str
    api_key: str
    anki_url: str
    anki_deck: str
    supabase_url: str = ""
    supabase_key: str = ""


class AuthRegisterRequest(BaseModel):
    full_name: str
    email: str
    password: str


class AuthLoginRequest(BaseModel):
    email: str
    password: str


class AuthRecoverRequest(BaseModel):
    email: str


class AuthRefreshRequest(BaseModel):
    refresh_token: str


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/auth/register")
async def auth_register(payload: AuthRegisterRequest) -> dict[str, Any]:
    if not payload.full_name.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập họ và tên.")
    if not payload.email.strip() or "@" not in payload.email:
        raise HTTPException(status_code=400, detail="Địa chỉ email không hợp lệ.")
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Mật khẩu cần có ít nhất 8 ký tự.")

    conn = get_connection()
    try:
        supa_url, supa_key = get_supabase_auth_config(conn)
    finally:
        conn.close()

    try:
        res = await supabase_signup(
            supa_url, supa_key, payload.email, payload.password, payload.full_name
        )
    except AuthApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    if res.get("user") and res["user"].get("id"):
        seed_sample_data(user_id=res["user"]["id"])
    return res


@app.post("/api/auth/login")
async def auth_login(payload: AuthLoginRequest) -> dict[str, Any]:
    if not payload.email.strip() or not payload.password:
        raise HTTPException(status_code=400, detail="Vui lòng nhập đầy đủ tài khoản và mật khẩu.")

    conn = get_connection()
    try:
        try:
            local_res = login_local_user(conn, payload.email, payload.password)
        except AuthApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        if local_res:
            return local_res
        supa_url, supa_key = get_supabase_auth_config(conn)
    finally:
        conn.close()

    try:
        res = await supabase_login(supa_url, supa_key, payload.email, payload.password)
    except AuthApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    if res.get("user") and res["user"].get("id"):
        seed_sample_data(user_id=res["user"]["id"])
    return res


@app.post("/api/auth/recover")
async def auth_recover(payload: AuthRecoverRequest) -> dict[str, Any]:
    if not payload.email.strip() or "@" not in payload.email:
        raise HTTPException(status_code=400, detail="Vui lòng nhập email hợp lệ.")

    conn = get_connection()
    try:
        supa_url, supa_key = get_supabase_auth_config(conn)
    finally:
        conn.close()

    try:
        await supabase_recover(supa_url, supa_key, payload.email)
    except AuthApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    return {"sent": True}


@app.post("/api/auth/refresh")
async def auth_refresh(payload: AuthRefreshRequest) -> dict[str, Any]:
    token = (payload.refresh_token or "").strip()
    if not token:
        raise HTTPException(status_code=400, detail="Thiếu refresh token.")

    conn = get_connection()
    try:
        if token.startswith(LOCAL_REFRESH_PREFIX):
            try:
                return refresh_local_session(conn, token)
            except AuthApiError as exc:
                raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        supa_url, supa_key = get_supabase_auth_config(conn)
    finally:
        conn.close()

    try:
        return await supabase_refresh(supa_url, supa_key, token)
    except AuthApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@app.get("/api/auth/me")
async def auth_me(user: dict[str, str] | None = Depends(get_current_user)) -> dict[str, Any]:
    if user and user.get("id"):
        conn = get_connection()
        try:
            _ensure_user_seeded(conn, user["id"])
        finally:
            conn.close()
    return {"user": user}


_VALID_CEFR_TARGETS = {"A2", "B1", "B2", "C1", "C2"}


@app.get("/api/profile")
async def get_user_profile(
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        _ensure_user_seeded(conn, uid)
        if not _is_ephemeral_guest(uid):
            await _hydrate_attempts_from_supabase(conn, uid)
            await _hydrate_flashcards_from_supabase(conn, uid)
            await _hydrate_speaking_sessions_from_supabase(conn, uid)
        return evaluate_profile_and_achievements(conn, uid, user)
    finally:
        conn.close()


@app.put("/api/profile")
async def update_user_profile(
    payload: ProfileUpdateRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    scope_id = uid or "guest"
    display_name = payload.display_name.strip()[:60]
    bio = payload.bio.strip()[:240]
    target_cefr = payload.target_cefr.strip().upper()
    if target_cefr not in _VALID_CEFR_TARGETS:
        raise HTTPException(status_code=400, detail="Mục tiêu CEFR không hợp lệ (chọn A2–C2).")
    daily_goal = max(5, min(180, int(payload.daily_goal_minutes or 15)))
    avatar_emoji = (payload.avatar_emoji.strip() or "🎓")[:8]
    now_iso = datetime.now(timezone.utc).isoformat()

    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO user_profiles (user_id, display_name, bio, target_cefr, daily_goal_minutes, avatar_emoji, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                display_name = excluded.display_name,
                bio = excluded.bio,
                target_cefr = excluded.target_cefr,
                daily_goal_minutes = excluded.daily_goal_minutes,
                avatar_emoji = excluded.avatar_emoji,
                updated_at = excluded.updated_at
            """,
            (scope_id, display_name, bio, target_cefr, daily_goal, avatar_emoji, now_iso),
        )
        conn.commit()
        return evaluate_profile_and_achievements(conn, uid, user)
    finally:
        conn.close()


def _slugify(text: str) -> str:
    """Create an ASCII SEO-friendly URL slug from Vietnamese text."""
    normalized = unicodedata.normalize("NFD", (text or "").lower().replace("đ", "d"))
    ascii_only = "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_only).strip("-")
    return slug or "bai-hoc"


def _lesson_slug(lesson_id: int, title: str) -> str:
    return f"{_slugify(title)}-{lesson_id}"


def _extract_lesson_id_from_slug(slug_or_id: str) -> int | None:
    clean = (slug_or_id or "").strip()
    if clean.isdigit():
        return int(clean)
    m = re.search(r"-(\d+)$", clean)
    return int(m.group(1)) if m else None


def _build_cover_url(cover_key: str) -> str | None:
    if not cover_key:
        return None
    fname = find_cover_filename(cover_key)
    return f"/api/covers/{fname}" if fname else None


@app.get("/api/public/lessons")
def list_public_lessons() -> list[dict[str, Any]]:
    """Return read-only public/guest lessons for SEO listing and sitemap discovery."""
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT l.id, l.topic_domain, l.topic_register, l.created_at,
                   a.title, a.source_name, a.raw_text, a.word_count, a.cover_key
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE a.source_name != 'Dịch Nhanh' AND a.user_id = ''
            ORDER BY l.id DESC
            """
        ).fetchall()
        items: list[dict[str, Any]] = []
        for r in rows:
            raw = (r["raw_text"] or "").strip()
            excerpt = (raw[:160].rsplit(" ", 1)[0] + "…") if len(raw) > 160 else raw
            items.append(
                {
                    "id": r["id"],
                    "slug": _lesson_slug(r["id"], r["title"]),
                    "title": r["title"],
                    "source_name": r["source_name"],
                    "topic_domain": r["topic_domain"] or "Đời sống",
                    "topic_register": r["topic_register"] or "reflective",
                    "word_count": r["word_count"],
                    "excerpt": excerpt,
                    "cover_url": _build_cover_url(r["cover_key"]),
                    "created_at": r["created_at"],
                }
            )
        return items
    finally:
        conn.close()


@app.get("/api/public/lessons/{slug_or_id}")
def get_public_lesson(slug_or_id: str) -> dict[str, Any]:
    """Return a single read-only public/guest lesson by slug or numeric ID."""
    lesson_id = _extract_lesson_id_from_slug(slug_or_id)
    if lesson_id is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học")

    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, l.topic_domain, l.topic_register, l.vocab_hints_json,
                   l.grammar_hints_json, l.created_at,
                   a.title, a.source_name, a.source_url, a.author,
                   a.raw_text, a.word_count, a.cover_key
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.source_name != 'Dịch Nhanh' AND a.user_id = ''
            """,
            (lesson_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học công khai")

        try:
            vocab_hints = json.loads(row["vocab_hints_json"] or "[]")
        except Exception:
            vocab_hints = []
        try:
            grammar_hints = json.loads(row["grammar_hints_json"] or "[]")
        except Exception:
            grammar_hints = []

        raw = (row["raw_text"] or "").strip()
        excerpt = (raw[:160].rsplit(" ", 1)[0] + "…") if len(raw) > 160 else raw
        return {
            "id": row["id"],
            "slug": _lesson_slug(row["id"], row["title"]),
            "title": row["title"],
            "source_name": row["source_name"],
            "source_url": row["source_url"],
            "author": row["author"],
            "topic_domain": row["topic_domain"] or "Đời sống",
            "topic_register": row["topic_register"] or "reflective",
            "raw_text": raw,
            "excerpt": excerpt,
            "word_count": row["word_count"],
            "cover_url": _build_cover_url(row["cover_key"]),
            "vocab_hints": vocab_hints,
            "grammar_hints": grammar_hints,
            "created_at": row["created_at"],
        }
    finally:
        conn.close()


@app.get("/api/sitemap.xml")
def get_dynamic_sitemap() -> Response:
    """Dynamically generate sitemap.xml including static pages and public lessons."""
    base_url = os.environ.get("PUBLIC_SITE_URL", "https://dailytranslate.haxuankhang194.workers.dev").strip().rstrip("/")
    static_routes = [
        ("/", "daily", "1.0"),
        ("/luyen-dich", "daily", "0.9"),
        ("/luyen-noi", "daily", "0.9"),
        ("/dich-nhanh", "weekly", "0.8"),
        ("/kho-bai-hoc", "daily", "0.8"),
        ("/the-nho", "weekly", "0.7"),
        ("/thong-ke", "weekly", "0.5"),
    ]
    urls: list[str] = []
    for path, changefreq, priority in static_routes:
        urls.append(
            f"  <url>\n"
            f"    <loc>{xml_escape(base_url + path)}</loc>\n"
            f"    <changefreq>{changefreq}</changefreq>\n"
            f"    <priority>{priority}</priority>\n"
            f"  </url>"
        )

    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT l.id, l.created_at, a.title
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE a.source_name != 'Dịch Nhanh' AND a.user_id = ''
            ORDER BY l.id DESC
            """
        ).fetchall()
        for r in rows:
            slug = _lesson_slug(r["id"], r["title"])
            lastmod = (r["created_at"] or "")[:10]
            lastmod_tag = f"\n    <lastmod>{xml_escape(lastmod)}</lastmod>" if re.match(r"^\d{4}-\d{2}-\d{2}$", lastmod) else ""
            urls.append(
                f"  <url>\n"
                f"    <loc>{xml_escape(f'{base_url}/bai-hoc/{slug}')}</loc>{lastmod_tag}\n"
                f"    <changefreq>monthly</changefreq>\n"
                f"    <priority>0.7</priority>\n"
                f"  </url>"
            )
    finally:
        conn.close()

    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls)
        + "\n</urlset>\n"
    )
    return Response(content=xml, media_type="application/xml; charset=utf-8")


_ATTEMPTS_SYNCED_USERS: set[str] = set()
_FLASHCARDS_SYNCED_USERS: set[str] = set()


async def _hydrate_flashcards_from_supabase(conn: Any, uid: str) -> None:
    if _is_ephemeral_guest(uid) or uid in _FLASHCARDS_SYNCED_USERS:
        return
    cfg = _get_settings_dict(conn, uid)
    remote_rows = await fetch_flashcards_from_supabase(
        cfg.get("supabase_url", ""), cfg.get("supabase_key", ""), uid
    )
    if remote_rows:
        lesson_rows = conn.execute(
            """
            SELECT l.id, a.title
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE a.user_id = ?
            """,
            (uid,),
        ).fetchall()
        title_to_lesson: dict[str, int] = {
            (r["title"] or "").strip().lower(): int(r["id"]) for r in lesson_rows
        }
        inserted_any = False
        fallback_lesson_id: int | None = None
        for row in remote_rows:
            back_en = str(row.get("back_en") or "").strip()
            front_vi = str(row.get("front_vi") or "").strip()
            if not back_en or not front_vi:
                continue
            exists = conn.execute(
                """
                SELECT 1 FROM flashcards f
                JOIN lessons l ON l.id = f.lesson_id
                JOIN articles a ON a.id = l.article_id
                WHERE LOWER(TRIM(f.back_en)) = LOWER(?) AND a.user_id = ?
                LIMIT 1
                """,
                (back_en, uid),
            ).fetchone()
            if exists:
                continue
            title_key = str(row.get("lesson_title") or "").strip().lower()
            target_lesson_id = title_to_lesson.get(title_key)
            if target_lesson_id is None:
                if fallback_lesson_id is None:
                    fallback_lesson_id = _get_or_create_quick_translate_lesson(conn, uid)
                target_lesson_id = fallback_lesson_id
            created_at = str(row.get("created_at") or "").strip() or datetime.now(timezone.utc).isoformat()
            conn.execute(
                """
                INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    target_lesson_id,
                    front_vi,
                    back_en,
                    str(row.get("pos") or "").strip(),
                    str(row.get("note") or "").strip(),
                    1 if row.get("anki_synced") else 0,
                    created_at,
                ),
            )
            inserted_any = True
        if inserted_any:
            conn.commit()
    _FLASHCARDS_SYNCED_USERS.add(uid)


async def _hydrate_attempts_from_supabase(conn: Any, uid: str) -> None:
    if _is_ephemeral_guest(uid) or uid in _ATTEMPTS_SYNCED_USERS:
        return
    cfg = _get_settings_dict(conn, uid)
    remote_rows = await fetch_attempts_from_supabase(
        cfg.get("supabase_url", ""), cfg.get("supabase_key", ""), uid
    )
    if remote_rows:
        lesson_rows = conn.execute(
            """
            SELECT l.id, l.status, a.title
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE a.user_id = ?
            """,
            (uid,),
        ).fetchall()
        title_to_lesson: dict[str, tuple[int, str]] = {
            (r["title"] or "").strip().lower(): (int(r["id"]), str(r["status"] or "new"))
            for r in lesson_rows
        }
        status_updates: dict[int, str] = {}
        inserted_any = False
        for row in remote_rows:
            title_key = str(row.get("lesson_title") or "").strip().lower()
            lesson_info = title_to_lesson.get(title_key)
            if not lesson_info:
                continue
            lesson_id, current_status = lesson_info
            round_num = int(row.get("round") or 1)
            target_sent = str(row.get("target_sentence") or "").strip()
            created_at = str(row.get("created_at") or "").strip()
            if not created_at:
                continue
            exists = conn.execute(
                """
                SELECT 1 FROM attempts
                WHERE lesson_id = ? AND round = ? AND target_sentence = ? AND created_at = ?
                LIMIT 1
                """,
                (lesson_id, round_num, target_sent, created_at),
            ).fetchone()
            if not exists:
                conn.execute(
                    """
                    INSERT INTO attempts (
                        lesson_id, round, user_translation, mqm_errors_json,
                        score_summary_json, native_polish, reference_translation,
                        target_sentence, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        lesson_id,
                        round_num,
                        str(row.get("user_translation") or ""),
                        str(row.get("mqm_errors_json") or "[]"),
                        str(row.get("score_summary_json") or "{}"),
                        str(row.get("native_polish") or ""),
                        str(row.get("reference_translation") or ""),
                        target_sent,
                        created_at,
                    ),
                )
                inserted_any = True

            desired = "completed" if round_num >= 2 else "drafting"
            prev_target = status_updates.get(lesson_id, current_status)
            rank = {"new": 0, "drafting": 1, "completed": 2}
            if rank.get(desired, 0) > rank.get(prev_target, 0):
                status_updates[lesson_id] = desired

        for lid, new_status in status_updates.items():
            conn.execute("UPDATE lessons SET status = ? WHERE id = ?", (new_status, lid))
        if inserted_any or status_updates:
            conn.commit()
    _ATTEMPTS_SYNCED_USERS.add(uid)


async def _sync_today_study_log_to_supabase(conn: Any, uid: str, cfg: dict[str, str]) -> None:
    today_str = _today_vn().isoformat()
    saved_log = conn.execute(
        "SELECT actions_count, updated_at FROM user_study_logs WHERE user_id = ? AND study_date = ?",
        (uid, today_str),
    ).fetchone()
    if saved_log:
        await upsert_study_log_to_supabase(
            cfg.get("supabase_url", ""),
            cfg.get("supabase_key", ""),
            uid,
            today_str,
            int(saved_log["actions_count"]),
            str(saved_log["updated_at"]),
        )


@app.get("/api/lessons")
async def list_lessons(user: dict[str, str] | None = Depends(get_current_user)) -> list[dict[str, Any]]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        _ensure_user_seeded(conn, uid)
        await _hydrate_attempts_from_supabase(conn, uid)
        rows = conn.execute(
            """
            SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count, a.cover_key
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE a.source_name != 'Dịch Nhanh' AND a.user_id = ?
            ORDER BY l.id DESC
            """,
            (uid,),
        ).fetchall()
        return [_serialize_lesson(conn, r) for r in rows]
    finally:
        conn.close()


@app.get("/api/lessons/{lesson_id}")
def get_lesson(
    lesson_id: int, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count, a.cover_key
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.user_id = ?
            """,
            (lesson_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        return _serialize_lesson(conn, row)
    finally:
        conn.close()


@app.get("/api/covers/{filename}")
def get_cover_image(filename: str) -> FileResponse:
    if os.path.basename(filename) != filename or not re.match(
        r"^[a-f0-9]{16}\.(png|jpg|webp)$", filename
    ):
        raise HTTPException(status_code=400, detail="Tên file ảnh không hợp lệ")
    file_path = resolve_cover_path(filename)
    if not file_path:
        raise HTTPException(status_code=404, detail="Không tìm thấy ảnh bìa")
    return FileResponse(
        file_path,
        headers={"Cache-Control": "public, max-age=86400"},
    )


class GenerateCoverRequest(BaseModel):
    force: bool = False


@app.post("/api/lessons/{lesson_id}/cover")
async def generate_lesson_cover(
    lesson_id: int,
    payload: GenerateCoverRequest | None = Body(default=None),
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    force = bool(payload.force) if payload else False
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, l.topic_domain, a.id AS article_id, a.title, a.cover_key
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.user_id = ?
            """,
            (lesson_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        config = _get_settings_dict(conn, uid)
        base_title, _ = extract_base_title_and_part(row["title"])
        cover_key = row["cover_key"] or compute_cover_key(base_title)
        if not row["cover_key"]:
            conn.execute(
                "UPDATE articles SET cover_key = ? WHERE id = ?",
                (cover_key, row["article_id"]),
            )
            conn.commit()
    finally:
        conn.close()

    if not force:
        existing = find_cover_filename(cover_key)
        if existing:
            return {"cover_url": f"/api/covers/{existing}", "generated": False}

    api_key = (config.get("api_key") or "").strip() if config.get("provider", "gemini") == "gemini" else ""

    fname = await ensure_cover_image(
        base_title,
        api_key,
        topic_domain=row["topic_domain"] or "",
        force=force,
    )
    if not fname:
        return {"cover_url": None, "generated": False}
    try:
        mtime = int(os.path.getmtime(os.path.join(COVERS_DIR, fname)))
        return {"cover_url": f"/api/covers/{fname}?v={mtime}", "generated": True}
    except OSError:
        return {"cover_url": f"/api/covers/{fname}", "generated": True}


@app.delete("/api/lessons/{lesson_id}")
def delete_lesson(
    lesson_id: int, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, bool]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.article_id FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.user_id = ?
            """,
            (lesson_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        conn.execute("DELETE FROM articles WHERE id = ? AND user_id = ?", (row["article_id"], uid))
        conn.commit()
        return {"deleted": True}
    finally:
        conn.close()


@app.get("/api/rss/sources")
def get_rss_sources(user: dict[str, str] | None = Depends(get_current_user)) -> list[dict[str, Any]]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        _ensure_user_seeded(conn, uid)
        rows = conn.execute(
            "SELECT * FROM rss_sources WHERE user_id = ? ORDER BY id ASC", (uid,)
        ).fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "url": r["url"],
                "description": r["description"],
                "category": r["category"],
                "auto_fetch": bool(r["auto_fetch"]),
            }
            for r in rows
        ]
    finally:
        conn.close()


@app.post("/api/rss/sources")
def create_rss_source(
    payload: RssSourceCreate, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        now = datetime.now(timezone.utc).isoformat()
        try:
            cur = conn.execute(
                """
                INSERT INTO rss_sources (user_id, name, url, description, category, auto_fetch, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    payload.name.strip(),
                    payload.url.strip(),
                    payload.description.strip(),
                    payload.category.strip() or "Đời sống",
                    1 if payload.auto_fetch else 0,
                    now,
                ),
            )
            conn.commit()
        except Exception:
            raise HTTPException(status_code=400, detail="URL nguồn RSS này đã tồn tại hoặc không hợp lệ.")
        row = conn.execute("SELECT * FROM rss_sources WHERE id = ?", (cur.lastrowid,)).fetchone()
        return {
            "id": row["id"],
            "name": row["name"],
            "url": row["url"],
            "description": row["description"],
            "category": row["category"],
            "auto_fetch": bool(row["auto_fetch"]),
        }
    finally:
        conn.close()


@app.patch("/api/rss/sources/{source_id}")
def toggle_rss_source(
    source_id: int,
    payload: RssSourcePatch,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id FROM rss_sources WHERE id = ? AND user_id = ?", (source_id, uid)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy nguồn RSS")
        conn.execute(
            "UPDATE rss_sources SET auto_fetch = ? WHERE id = ? AND user_id = ?",
            (1 if payload.auto_fetch else 0, source_id, uid),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM rss_sources WHERE id = ?", (source_id,)).fetchone()
        return {
            "id": updated["id"],
            "name": updated["name"],
            "url": updated["url"],
            "description": updated["description"],
            "category": updated["category"],
            "auto_fetch": bool(updated["auto_fetch"]),
        }
    finally:
        conn.close()


@app.delete("/api/rss/sources/{source_id}")
def delete_rss_source(
    source_id: int, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, bool]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        cur = conn.execute(
            "DELETE FROM rss_sources WHERE id = ? AND user_id = ?", (source_id, uid)
        )
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy nguồn RSS")
        return {"deleted": True}
    finally:
        conn.close()


@app.post("/api/ingest/text")
async def ingest_text(
    payload: IngestTextRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    paragraphs = clean_html_to_paragraphs(payload.raw_text)
    if not paragraphs:
        raise HTTPException(status_code=400, detail="Văn bản quá ngắn hoặc không hợp lệ.")
    chunks = chunk_paragraphs(paragraphs, allow_short_single=True)
    if not chunks:
        raise HTTPException(status_code=400, detail="Không thể tách đoạn từ văn bản đã nhập.")

    conn = get_connection()
    try:
        articles = [
            {
                "title": payload.title if len(chunks) == 1 else f"{payload.title} (Phần {idx + 1})",
                "source_name": payload.source_name,
                "source_url": payload.source_url,
                "author": payload.author,
                "raw_text": ch["text"],
                "word_count": ch["word_count"],
            }
            for idx, ch in enumerate(chunks)
        ]
        created_lessons = await _save_articles_as_lessons(conn, articles, payload.auto_scaffold, uid)
        return {"created_count": len(created_lessons), "lesson_ids": created_lessons}
    finally:
        conn.close()


@app.post("/api/ingest/rss")
async def ingest_rss(
    payload: IngestRssRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        existing_rows = conn.execute(
            "SELECT source_url FROM articles WHERE source_url != '' AND user_id = ?", (uid,)
        ).fetchall()
        existing_urls = {r["source_url"] for r in existing_rows}
        articles = await fetch_rss_articles(
            payload.feed_url, payload.source_name, payload.limit, existing_urls=existing_urls
        )
        if not articles:
            raise HTTPException(status_code=404, detail="Không có bài mới nào từ nguồn RSS này.")
        created_lessons = await _save_articles_as_lessons(conn, articles, payload.auto_scaffold, uid)
        return {"created_count": len(created_lessons), "lesson_ids": created_lessons}
    finally:
        conn.close()


@app.post("/api/ingest/rss/auto")
async def auto_ingest_rss(
    payload: AutoIngestRssRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        enabled_sources = conn.execute(
            "SELECT * FROM rss_sources WHERE auto_fetch = 1 AND user_id = ? ORDER BY id ASC",
            (uid,),
        ).fetchall()
        if not enabled_sources:
            raise HTTPException(status_code=400, detail="Chưa có nguồn RSS nào được bật 'Nạp tự động'.")

        existing_rows = conn.execute(
            "SELECT source_url FROM articles WHERE source_url != '' AND user_id = ?", (uid,)
        ).fetchall()
        existing_urls = {r["source_url"] for r in existing_rows}

        collected: list[dict[str, Any]] = []
        sources_checked = 0
        for src in enabled_sources:
            if len(collected) >= payload.limit:
                break
            sources_checked += 1
            try:
                remaining = payload.limit - len(collected)
                fetched = await fetch_rss_articles(
                    src["url"],
                    src["name"],
                    limit=min(1, remaining),
                    existing_urls=existing_urls,
                )
                collected.extend(fetched)
                for art in fetched:
                    if art.get("source_url"):
                        existing_urls.add(art["source_url"])
            except Exception:
                continue

        if not collected:
            return {"created_count": 0, "lesson_ids": [], "sources_checked": sources_checked}

        created_lessons = await _save_articles_as_lessons(conn, collected, payload.auto_scaffold, uid)
        return {
            "created_count": len(created_lessons),
            "lesson_ids": created_lessons,
            "sources_checked": sources_checked,
        }
    finally:
        conn.close()


@app.post("/api/lessons/{lesson_id}/scaffold")
async def regenerate_scaffold(
    lesson_id: int, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, a.raw_text FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.user_id = ?
            """,
            (lesson_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        config = _get_settings_dict(conn, uid)
        known_terms = _get_known_terms(conn, uid)
        try:
            scaffold = await generate_scaffolding(row["raw_text"], config, known_terms=known_terms)
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc))
        topic = scaffold.get("topic_and_tone", {})
        conn.execute(
            """
            UPDATE lessons
            SET topic_domain = ?, topic_register = ?, vocab_hints_json = ?, grammar_hints_json = ?
            WHERE id = ?
            """,
            (
                topic.get("domain", ""),
                topic.get("register", "casual"),
                json.dumps(scaffold.get("vocab_hints", []), ensure_ascii=False),
                json.dumps(scaffold.get("grammar_hints", []), ensure_ascii=False),
                lesson_id,
            ),
        )
        conn.commit()
        return scaffold
    finally:
        conn.close()


@app.post("/api/lessons/{lesson_id}/diagnose")
async def diagnose_lesson_round_1(
    lesson_id: int,
    payload: DraftRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    if not payload.user_translation.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập bản dịch nháp trước khi chấm.")

    uid = _user_id(user)
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, l.vocab_hints_json, a.raw_text, a.title FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.user_id = ?
            """,
            (lesson_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")

        config = _get_settings_dict(conn, uid)
        vocab_hints = json.loads(row["vocab_hints_json"] or "[]")
        source_text = (payload.target_sentence or "").strip() or row["raw_text"]
        try:
            result = await diagnose_round_1(source_text, payload.user_translation, vocab_hints, config)
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc))

        now = datetime.now(timezone.utc).isoformat()
        target_sent = (payload.target_sentence or "").strip()
        mqm_json = json.dumps(result.get("errors", []), ensure_ascii=False)
        score_json = json.dumps({"encouragement": result.get("encouragement", "")}, ensure_ascii=False)
        conn.execute(
            """
            INSERT INTO attempts (lesson_id, round, user_translation, mqm_errors_json, score_summary_json, target_sentence, created_at)
            VALUES (?, 1, ?, ?, ?, ?, ?)
            """,
            (
                lesson_id,
                payload.user_translation,
                mqm_json,
                score_json,
                target_sent,
                now,
            ),
        )
        conn.execute("UPDATE lessons SET status = 'drafting' WHERE id = ?", (lesson_id,))
        _record_study_day(conn, user_id=uid)
        conn.commit()
        await upsert_attempt_to_supabase(
            config.get("supabase_url", ""),
            config.get("supabase_key", ""),
            uid,
            row["title"],
            1,
            payload.user_translation,
            mqm_json,
            score_json,
            "",
            "",
            target_sent,
            now,
        )
        await _sync_today_study_log_to_supabase(conn, uid, config)
        return result
    finally:
        conn.close()


@app.post("/api/lessons/{lesson_id}/revise")
async def revise_lesson_round_2(
    lesson_id: int,
    payload: DraftRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    if not payload.user_translation.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập bản tự sửa trước khi nộp Lượt 2.")

    uid = _user_id(user)
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, l.vocab_hints_json, a.raw_text, a.title FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.user_id = ?
            """,
            (lesson_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")

        prev_attempt = conn.execute(
            "SELECT mqm_errors_json FROM attempts WHERE lesson_id = ? AND round = 1 ORDER BY id DESC LIMIT 1",
            (lesson_id,),
        ).fetchone()
        prev_errors = json.loads(prev_attempt["mqm_errors_json"]) if prev_attempt else []
        vocab_hints = json.loads(row["vocab_hints_json"] or "[]")
        config = _get_settings_dict(conn, uid)
        source_text = (payload.target_sentence or "").strip() or row["raw_text"]

        try:
            result = await evaluate_round_2(
                source_text, payload.user_translation, prev_errors, vocab_hints, config
            )
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc))

        now_dt = datetime.now(timezone.utc)
        now = now_dt.isoformat()
        target_sent = (payload.target_sentence or "").strip()
        mqm_json = json.dumps(result.get("remaining_errors", []), ensure_ascii=False)
        score_json = json.dumps(result.get("score", {}), ensure_ascii=False)
        native_polish = result.get("native_polish", "")
        ref_translation = result.get("reference_translation", "")
        independence_score = _compute_independence_score(
            payload.revealed_hints_count, payload.total_hints_count, payload.scaffolding_level
        )
        cur = conn.execute(
            """
            INSERT INTO attempts (
                lesson_id, round, user_translation, mqm_errors_json, score_summary_json,
                native_polish, reference_translation, target_sentence,
                independence_score, revealed_hints_count, created_at
            )
            VALUES (?, 2, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                lesson_id,
                payload.user_translation,
                mqm_json,
                score_json,
                native_polish,
                ref_translation,
                target_sent,
                independence_score,
                max(0, payload.revealed_hints_count),
                now,
            ),
        )
        attempt_id = cur.lastrowid

        enqueued_retranslation = _enqueue_retranslation_if_needed(
            conn=conn,
            user_id=uid,
            lesson_id=lesson_id,
            lesson_title=row["title"],
            source_vi=source_text,
            user_translation=payload.user_translation,
            native_polish=native_polish,
            remaining_errors=result.get("remaining_errors", []),
            prev_errors=prev_errors,
            score_summary=result.get("score", {}),
            now_dt=now_dt,
        )

        saved_cards = []
        for card in result.get("anki_cards", []):
            ccur = conn.execute(
                """
                INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    uid,
                    lesson_id,
                    card.get("front_vi", ""),
                    card.get("back_en", ""),
                    card.get("pos", ""),
                    card.get("note", ""),
                    now,
                ),
            )
            saved_cards.append(
                {
                    "id": ccur.lastrowid,
                    "lesson_id": lesson_id,
                    "front_vi": card.get("front_vi", ""),
                    "back_en": card.get("back_en", ""),
                    "pos": card.get("pos", ""),
                    "note": card.get("note", ""),
                    "anki_synced": False,
                }
            )

        conn.execute("UPDATE lessons SET status = 'completed' WHERE id = ?", (lesson_id,))
        _record_study_day(conn, user_id=uid)
        conn.commit()
        await upsert_attempt_to_supabase(
            config.get("supabase_url", ""),
            config.get("supabase_key", ""),
            uid,
            row["title"],
            2,
            payload.user_translation,
            mqm_json,
            score_json,
            native_polish,
            ref_translation,
            target_sent,
            now,
        )
        for card in saved_cards:
            await upsert_flashcard_to_supabase(
                config.get("supabase_url", ""),
                config.get("supabase_key", ""),
                uid,
                row["title"],
                card.get("front_vi", ""),
                card.get("back_en", ""),
                card.get("pos", ""),
                card.get("note", ""),
                False,
                now,
            )
        await _sync_today_study_log_to_supabase(conn, uid, config)
        result["saved_cards"] = saved_cards
        result["attempt_id"] = attempt_id
        result["independence_score"] = independence_score
        result["revealed_hints_count"] = max(0, payload.revealed_hints_count)
        result["enqueued_retranslation"] = enqueued_retranslation
        return result
    finally:
        conn.close()


@app.post("/api/translate")
async def translate_passage(
    payload: TranslateRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Vui lòng nhập văn bản cần dịch.")
    if len(text) > 3000:
        raise HTTPException(status_code=400, detail="Văn bản tối đa 3000 ký tự.")

    source_lang = "vi" if payload.source_lang == "vi" else "en"
    target_lang = "en" if source_lang == "vi" else "vi"
    tone = payload.tone.strip() or "Tự nhiên"

    conn = get_connection()
    try:
        config = _get_settings_dict(conn, uid)
        try:
            result = await translate_text(text, source_lang, target_lang, tone, config)
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        if not result.get("offline", False):
            _record_study_day(conn, user_id=uid)
            conn.commit()

        return {
            "source_lang": source_lang,
            "target_lang": target_lang,
            "tone": tone,
            "translated_text": result.get("translated_text", ""),
            "nuance_note": result.get("nuance_note", ""),
            "key_vocab": result.get("key_vocab", []),
            "offline": bool(result.get("offline", False)),
        }
    finally:
        conn.close()


@app.post("/api/vocab/explain")
async def explain_vocab(
    payload: VocabExplainRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    if not payload.term.strip():
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp từ hoặc cụm từ cần tra nghĩa.")

    uid = _user_id(user)
    conn = get_connection()
    try:
        config = _get_settings_dict(conn, uid)
        vi_context = payload.vietnamese_context.strip()
        if not vi_context and payload.lesson_id is not None:
            row = conn.execute(
                """
                SELECT a.raw_text FROM lessons l
                JOIN articles a ON a.id = l.article_id
                WHERE l.id = ? AND a.user_id = ?
                """,
                (payload.lesson_id, uid),
            ).fetchone()
            if row:
                vi_context = row["raw_text"]

        result = await explain_vocab_in_context(
            payload.term,
            payload.english_sentence,
            vi_context,
            config,
        )
        return {
            "meaning_vi": result.get("meaning_vi", ""),
            "pos": result.get("pos", ""),
            "note": result.get("note", ""),
            "example_en": payload.english_sentence.strip(),
            "offline": bool(result.get("offline", False)),
        }
    finally:
        conn.close()


@app.get("/api/flashcards")
async def list_flashcards(user: dict[str, str] | None = Depends(get_current_user)) -> list[dict[str, Any]]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        await _hydrate_flashcards_from_supabase(conn, uid)
        rows = conn.execute(
            """
            SELECT f.*, a.title AS lesson_title
            FROM flashcards f
            JOIN lessons l ON l.id = f.lesson_id
            JOIN articles a ON a.id = l.article_id
            WHERE a.user_id = ?
            ORDER BY f.id DESC
            """,
            (uid,),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "lesson_id": r["lesson_id"],
                "lesson_title": r["lesson_title"],
                "front_vi": r["front_vi"],
                "back_en": r["back_en"],
                "pos": r["pos"] if "pos" in r.keys() else "",
                "note": r["note"],
                "anki_synced": bool(r["anki_synced"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def _get_or_create_quick_translate_lesson(conn: Any, user_id: str = "") -> int:
    row = conn.execute(
        """
        SELECT l.id FROM lessons l
        JOIN articles a ON a.id = l.article_id
        WHERE a.source_name = 'Dịch Nhanh' AND a.user_id = ?
        ORDER BY l.id ASC
        LIMIT 1
        """,
        (user_id,),
    ).fetchone()
    if row:
        return int(row["id"])

    now = datetime.now(timezone.utc).isoformat()
    art_cur = conn.execute(
        """
        INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, created_at)
        VALUES (?, ?, 'Dịch Nhanh', '', 'DailyTranslate', ?, 0, ?)
        """,
        (user_id, "Từ vựng Dịch Nhanh (Anh ↔ Việt)", "Kho từ vựng lưu từ trang Dịch Nhanh.", now),
    )
    lesson_cur = conn.execute(
        """
        INSERT INTO lessons (article_id, topic_domain, topic_register, status, created_at)
        VALUES (?, 'Dịch Nhanh', 'casual', 'completed', ?)
        """,
        (art_cur.lastrowid, now),
    )
    return int(lesson_cur.lastrowid)


@app.post("/api/flashcards")
async def create_flashcard(
    payload: FlashcardCreate, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    front_vi = payload.front_vi.strip()
    back_en = payload.back_en.strip()
    pos = payload.pos.strip()
    note = payload.note.strip()
    if not front_vi or not back_en:
        raise HTTPException(status_code=400, detail="Vui lòng nhập đầy đủ từ vựng và nghĩa.")

    conn = get_connection()
    try:
        lesson_title = "Từ vựng Dịch Nhanh (Anh ↔ Việt)"
        if payload.lesson_id is not None:
            row = conn.execute(
                """
                SELECT l.id, a.title FROM lessons l
                JOIN articles a ON a.id = l.article_id
                WHERE l.id = ? AND a.user_id = ?
                """,
                (payload.lesson_id, uid),
            ).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
            target_lesson_id = payload.lesson_id
            lesson_title = str(row["title"] or "")
        else:
            target_lesson_id = _get_or_create_quick_translate_lesson(conn, uid)

        existing = conn.execute(
            """
            SELECT f.* FROM flashcards f
            JOIN lessons l ON l.id = f.lesson_id
            JOIN articles a ON a.id = l.article_id
            WHERE LOWER(TRIM(f.back_en)) = LOWER(?) AND a.user_id = ?
            ORDER BY f.id DESC
            LIMIT 1
            """,
            (back_en, uid),
        ).fetchone()
        if existing:
            return {
                "id": existing["id"],
                "lesson_id": existing["lesson_id"],
                "front_vi": existing["front_vi"],
                "back_en": existing["back_en"],
                "pos": existing["pos"] if "pos" in existing.keys() else "",
                "note": existing["note"],
                "anki_synced": bool(existing["anki_synced"]),
                "created_at": existing["created_at"],
                "already_exists": True,
            }

        now = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            """
            INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                uid,
                target_lesson_id,
                front_vi,
                back_en,
                pos,
                note,
                now,
            ),
        )
        conn.commit()
        cfg = _get_settings_dict(conn, uid)
        await upsert_flashcard_to_supabase(
            cfg.get("supabase_url", ""),
            cfg.get("supabase_key", ""),
            uid,
            lesson_title,
            front_vi,
            back_en,
            pos,
            note,
            False,
            now,
        )
        return {
            "id": cur.lastrowid,
            "lesson_id": target_lesson_id,
            "front_vi": front_vi,
            "back_en": back_en,
            "pos": pos,
            "note": note,
            "anki_synced": False,
            "created_at": now,
            "already_exists": False,
        }
    finally:
        conn.close()


@app.delete("/api/flashcards")
async def delete_all_flashcards(user: dict[str, str] | None = Depends(get_current_user)) -> dict[str, int]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            DELETE FROM flashcards
            WHERE lesson_id IN (
                SELECT l.id FROM lessons l
                JOIN articles a ON a.id = l.article_id
                WHERE a.user_id = ?
            )
            """,
            (uid,),
        )
        conn.commit()
        cfg = _get_settings_dict(conn, uid)
        await delete_all_flashcards_from_supabase(
            cfg.get("supabase_url", ""),
            cfg.get("supabase_key", ""),
            uid,
        )
        return {"deleted_count": cur.rowcount or 0}
    finally:
        conn.close()


@app.delete("/api/flashcards/{card_id}")
async def delete_flashcard(
    card_id: int, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, bool]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        existing = conn.execute(
            """
            SELECT f.back_en FROM flashcards f
            JOIN lessons l ON l.id = f.lesson_id
            JOIN articles a ON a.id = l.article_id
            WHERE f.id = ? AND a.user_id = ?
            """,
            (card_id, uid),
        ).fetchone()
        conn.execute(
            """
            DELETE FROM flashcards
            WHERE id = ? AND lesson_id IN (
                SELECT l.id FROM lessons l
                JOIN articles a ON a.id = l.article_id
                WHERE a.user_id = ?
            )
            """,
            (card_id, uid),
        )
        conn.commit()
        if existing and existing["back_en"]:
            cfg = _get_settings_dict(conn, uid)
            await delete_flashcard_from_supabase(
                cfg.get("supabase_url", ""),
                cfg.get("supabase_key", ""),
                uid,
                str(existing["back_en"]),
            )
        return {"deleted": True}
    finally:
        conn.close()


@app.get("/api/anki/status")
async def anki_status(user: dict[str, str] | None = Depends(get_current_user)) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        config = _get_settings_dict(conn, uid)
        return await check_anki_connection(config.get("anki_url", "http://127.0.0.1:8765"))
    finally:
        conn.close()


@app.post("/api/anki/sync")
async def anki_sync(
    payload: AnkiSyncRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        config = _get_settings_dict(conn, uid)
        if payload.card_ids:
            placeholders = ",".join("?" for _ in payload.card_ids)
            rows = conn.execute(
                f"""
                SELECT f.* FROM flashcards f
                JOIN lessons l ON l.id = f.lesson_id
                JOIN articles a ON a.id = l.article_id
                WHERE f.id IN ({placeholders}) AND a.user_id = ?
                """,
                [*payload.card_ids, uid],
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT f.* FROM flashcards f
                JOIN lessons l ON l.id = f.lesson_id
                JOIN articles a ON a.id = l.article_id
                WHERE f.anki_synced = 0 AND a.user_id = ?
                """,
                (uid,),
            ).fetchall()

        cards = [dict(r) for r in rows]
        if not cards:
            return {"synced_count": 0, "message": "Không có thẻ mới cần đồng bộ."}

        res = await sync_cards_to_anki(
            cards,
            config.get("anki_deck", "DailyTranslate::FSRS"),
            config.get("anki_url", "http://127.0.0.1:8765"),
        )
        for cid in res.get("synced_ids", []):
            conn.execute("UPDATE flashcards SET anki_synced = 1 WHERE id = ?", (cid,))
        conn.commit()
        return res
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Không thể kết nối AnkiConnect ({exc}). Hãy đảm bảo Anki Desktop đang mở và đã cài add-on AnkiConnect.",
        )
    finally:
        conn.close()


_STREAK_SYNCED_USERS: set[str] = set()


class StreakCheckinRequest(BaseModel):
    study_date: str | None = None


@app.get("/api/streak")
async def get_streak(user: dict[str, str] | None = Depends(get_current_user)) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        if not _is_ephemeral_guest(uid) and uid not in _STREAK_SYNCED_USERS:
            cfg = _get_settings_dict(conn, uid)
            supa_url = cfg.get("supabase_url", "")
            supa_key = cfg.get("supabase_key", "")
            remote_logs = await fetch_study_logs_from_supabase(supa_url, supa_key, uid)
            if remote_logs:
                for row in remote_logs:
                    study_date = str(row.get("study_date") or "").strip()
                    if not study_date:
                        continue
                    try:
                        date.fromisoformat(study_date)
                    except ValueError:
                        continue
                    actions_count = max(1, int(row.get("actions_count") or 1))
                    updated_at = str(row.get("updated_at") or datetime.now(timezone.utc).isoformat())
                    conn.execute(
                        """
                        INSERT INTO user_study_logs (user_id, study_date, actions_count, updated_at)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(user_id, study_date) DO UPDATE SET
                            actions_count = MAX(actions_count, excluded.actions_count),
                            updated_at = excluded.updated_at
                        """,
                        (uid, study_date, actions_count, updated_at),
                    )
                conn.commit()
            _STREAK_SYNCED_USERS.add(uid)
        return _compute_streak(conn, uid)
    finally:
        conn.close()


@app.post("/api/streak/checkin")
async def checkin_streak(
    payload: StreakCheckinRequest | None = None,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        target = payload.study_date if payload and payload.study_date else None
        if target:
            date.fromisoformat(target)  # Validate YYYY-MM-DD
        actual_date = target or _today_vn().isoformat()
        _record_study_day(conn, actual_date, uid)
        conn.commit()

        saved_row = conn.execute(
            "SELECT actions_count, updated_at FROM user_study_logs WHERE user_id = ? AND study_date = ?",
            (uid, actual_date),
        ).fetchone()
        if saved_row:
            cfg = _get_settings_dict(conn, uid)
            await upsert_study_log_to_supabase(
                cfg.get("supabase_url", ""),
                cfg.get("supabase_key", ""),
                uid,
                actual_date,
                int(saved_row["actions_count"]),
                str(saved_row["updated_at"]),
            )
        return _compute_streak(conn, uid)
    except ValueError:
        raise HTTPException(status_code=400, detail="Định dạng ngày không hợp lệ (cần YYYY-MM-DD).")
    finally:
        conn.close()


@app.get("/api/supabase/status")
async def supabase_status(user: dict[str, str] | None = Depends(get_current_user)) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        cfg = _get_settings_dict(conn, uid)
    finally:
        conn.close()
    return await test_supabase_connection(cfg.get("supabase_url", ""), cfg.get("supabase_key", ""))


@app.post("/api/flashcards/sync-supabase")
async def sync_flashcards_supabase(
    payload: AnkiSyncRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        await _hydrate_flashcards_from_supabase(conn, uid)
        cfg = _get_settings_dict(conn, uid)
        has_own_supabase = _has_personal_supabase(conn, uid)
        if payload.card_ids:
            placeholders = ",".join("?" for _ in payload.card_ids)
            rows = conn.execute(
                f"""
                SELECT f.*, l.topic_domain, a.title AS lesson_title
                FROM flashcards f
                JOIN lessons l ON l.id = f.lesson_id
                JOIN articles a ON a.id = l.article_id
                WHERE f.id IN ({placeholders}) AND a.user_id = ?
                ORDER BY f.id DESC
                """,
                [*payload.card_ids, uid],
            ).fetchall()
        else:
            target_lesson_id = payload.lesson_id
            if target_lesson_id is None:
                latest_row = conn.execute(
                    """
                    SELECT f.lesson_id FROM flashcards f
                    JOIN lessons l ON l.id = f.lesson_id
                    JOIN articles a ON a.id = l.article_id
                    WHERE a.user_id = ?
                    ORDER BY f.id DESC LIMIT 1
                    """,
                    (uid,),
                ).fetchone()
                target_lesson_id = latest_row["lesson_id"] if latest_row else None

            if target_lesson_id is not None:
                rows = conn.execute(
                    """
                    SELECT f.*, l.topic_domain, a.title AS lesson_title
                    FROM flashcards f
                    JOIN lessons l ON l.id = f.lesson_id
                    JOIN articles a ON a.id = l.article_id
                    WHERE f.lesson_id = ? AND a.user_id = ?
                    ORDER BY f.id DESC
                    """,
                    (target_lesson_id, uid),
                ).fetchall()
            else:
                rows = []

        if not rows:
            return {
                "decks": [],
                "decks_count": 0,
                "cards_count": 0,
                "supabase_synced": False,
                "message": "Kho từ vựng hiện chưa có thẻ nào.",
            }

        # Collect ALL revised English sentences per lesson (Sentence Focus Mode stores 1 sentence per attempt)
        lesson_ids = list({r["lesson_id"] for r in rows})
        revised_by_lesson: dict[int, list[str]] = {}
        if lesson_ids:
            import re as _re

            ph = ",".join("?" for _ in lesson_ids)
            att_rows = conn.execute(
                f"""
                SELECT lesson_id, native_polish, reference_translation, user_translation
                FROM attempts
                WHERE lesson_id IN ({ph})
                ORDER BY round DESC, id DESC
                """,
                lesson_ids,
            ).fetchall()
            for att in att_rows:
                lid = att["lesson_id"]
                bucket = revised_by_lesson.setdefault(lid, [])
                for raw_field in (
                    att["native_polish"],
                    att["reference_translation"],
                    att["user_translation"],
                ):
                    text = (raw_field or "").strip()
                    if not text:
                        continue
                    for sent in _re.split(r"(?<=[.!?])\s+|\n+", text):
                        s = sent.strip()
                        if s and s not in bucket:
                            bucket.append(s)

        def _pick_matching_sentence(lid: int, back_en: str) -> str:
            sents = revised_by_lesson.get(lid, [])
            needle = back_en.strip().lower()
            if not needle:
                return ""
            for s in sents:
                if needle in s.lower():
                    return s
            return ""

        items = [
            {
                "id": r["id"],
                "front_vi": r["front_vi"],
                "back_en": r["back_en"],
                "note": r["note"],
                "lesson_title": r["lesson_title"],
                "topic_domain": r["topic_domain"],
                "revised_sentence": _pick_matching_sentence(r["lesson_id"], r["back_en"]),
                "lesson_revised_sentences": revised_by_lesson.get(r["lesson_id"], [])[:15],
            }
            for r in rows
        ]
    finally:
        conn.close()

    try:
        grouped = await group_flashcards_by_topic(items, cfg)
    except LlmApiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    decks = grouped.get("decks", [])
    total_cards = sum(len(d.get("cards", [])) for d in decks)

    synced_card_ids = [item["id"] for item in items]
    synced_back_ens = [str(item.get("back_en") or "").strip() for item in items if item.get("back_en")]

    supa_url = cfg.get("supabase_url", "").strip()
    supa_key = cfg.get("supabase_key", "").strip()
    allow_supabase_push = bool(supa_url and supa_key) and (
        uid in ("", "local-admin") or has_own_supabase
    )
    supabase_synced = False
    deleted_count = 0
    message = f"Đã gom {total_cards} thẻ thành {len(decks)} chủ đề!"

    if allow_supabase_push:
        try:
            res = await push_decks_to_supabase(supa_url, supa_key, decks)
            supabase_synced = True
            if synced_card_ids:
                del_conn = get_connection()
                try:
                    del_ph = ",".join("?" for _ in synced_card_ids)
                    cur = del_conn.execute(
                        f"DELETE FROM flashcards WHERE id IN ({del_ph})",
                        synced_card_ids,
                    )
                    del_conn.commit()
                    deleted_count = cur.rowcount or len(synced_card_ids)
                finally:
                    del_conn.close()
                for back_en in synced_back_ens:
                    await delete_flashcard_from_supabase(supa_url, supa_key, uid, back_en)
            message = (
                f"Đã gom {res['cards_synced']} thẻ vào {res['decks_synced']} chủ đề, "
                f"đồng bộ lên Supabase và xóa {deleted_count} thẻ khỏi kho ôn tập!"
            )
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    else:
        message += " (Tài khoản của bạn chưa cấu hình Supabase cá nhân nên chỉ xem trước trên web — hãy nhập Supabase URL & Key riêng trong Cài đặt để đồng bộ sang điện thoại mà không lẫn dữ liệu.)"

    return {
        "decks": decks,
        "decks_count": len(decks),
        "cards_count": total_cards,
        "supabase_synced": supabase_synced,
        "deleted_count": deleted_count,
        "message": message,
    }


@app.get("/api/analytics")
async def get_analytics(user: dict[str, str] | None = Depends(get_current_user)) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        await _hydrate_flashcards_from_supabase(conn, uid)
        completed_lessons = conn.execute(
            """
            SELECT COUNT(*) FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.status = 'completed' AND a.user_id = ?
            """,
            (uid,),
        ).fetchone()[0]
        total_lessons = conn.execute(
            """
            SELECT COUNT(*) FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE a.user_id = ?
            """,
            (uid,),
        ).fetchone()[0]
        total_flashcards = conn.execute(
            """
            SELECT COUNT(*) FROM flashcards f
            JOIN lessons l ON l.id = f.lesson_id
            JOIN articles a ON a.id = l.article_id
            WHERE a.user_id = ?
            """,
            (uid,),
        ).fetchone()[0]

        attempt_rows = conn.execute(
            """
            SELECT att.*, a.title AS lesson_title
            FROM attempts att
            JOIN lessons l ON l.id = att.lesson_id
            JOIN articles a ON a.id = l.article_id
            WHERE a.user_id = ?
            ORDER BY att.id ASC
            """,
            (uid,),
        ).fetchall()

        accuracy_err = 0
        fluency_err = 0
        major_err = 0
        minor_err = 0
        acc_scores: list[int] = []
        flu_scores: list[int] = []
        score_history: list[dict[str, Any]] = []
        all_errors: list[dict[str, Any]] = []

        for row in attempt_rows:
            errs = json.loads(row["mqm_errors_json"] or "[]")
            for e in errs:
                cat = str(e.get("category", "")).lower()
                sev = str(e.get("severity", "")).lower()
                if "accuracy" in cat:
                    accuracy_err += 1
                else:
                    fluency_err += 1
                if sev == "major":
                    major_err += 1
                else:
                    minor_err += 1
                all_errors.append(
                    {
                        "span_error": e.get("span_error", ""),
                        "category": e.get("category", "Fluency/Style"),
                        "severity": e.get("severity", "Minor"),
                        "hint_to_fix": e.get("hint_to_fix", ""),
                        "lesson_title": row["lesson_title"],
                    }
                )

            if row["round"] == 2:
                sc = json.loads(row["score_summary_json"] or "{}")
                acc = sc.get("accuracy_score")
                flu = sc.get("fluency_score")
                if isinstance(acc, (int, float)):
                    acc_scores.append(int(acc))
                if isinstance(flu, (int, float)):
                    flu_scores.append(int(flu))
                score_history.append(
                    {
                        "attempt_id": row["id"],
                        "lesson_title": row["lesson_title"],
                        "accuracy_score": int(acc or 0),
                        "fluency_score": int(flu or 0),
                        "major_count": int(sc.get("major_count") or 0),
                        "minor_count": int(sc.get("minor_count") or 0),
                        "created_at": row["created_at"],
                    }
                )

        avg_accuracy = round(sum(acc_scores) / len(acc_scores)) if acc_scores else 0
        avg_fluency = round(sum(flu_scores) / len(flu_scores)) if flu_scores else 0

        # Compute adaptive scaffolding & independence metrics
        ind_scores = [
            int(r["independence_score"])
            for r in attempt_rows
            if r["round"] == 2
            and "independence_score" in r.keys()
            and r["independence_score"] is not None
        ]
        avg_independence = round(sum(ind_scores) / len(ind_scores)) if ind_scores else 100
        recent_r2 = score_history[-5:]
        recent_avg_score = (
            round(
                sum((item["accuracy_score"] + item["fluency_score"]) / 2 for item in recent_r2)
                / len(recent_r2)
            )
            if recent_r2
            else 0
        )
        should_suggest_fade = len(recent_r2) >= 5 and recent_avg_score >= 85
        suggested_level = (
            "hidden"
            if should_suggest_fade and recent_avg_score >= 92
            else ("vocab_only" if should_suggest_fade else None)
        )

        # Fetch recent reflections
        refl_rows = conn.execute(
            """
            SELECT r.id, r.lesson_id, r.attempt_id, r.selected_errors_json, r.note, r.created_at,
                   a.title AS lesson_title
            FROM lesson_reflections r
            JOIN lessons l ON l.id = r.lesson_id
            JOIN articles a ON a.id = l.article_id
            WHERE r.user_id = ?
            ORDER BY r.id DESC
            LIMIT 10
            """,
            (uid,),
        ).fetchall()
        recent_reflections = [
            {
                "id": rr["id"],
                "lesson_id": rr["lesson_id"],
                "lesson_title": rr["lesson_title"],
                "attempt_id": rr["attempt_id"],
                "selected_errors": json.loads(rr["selected_errors_json"] or "[]"),
                "note": rr["note"],
                "created_at": rr["created_at"],
            }
            for rr in refl_rows
        ]

        # Fetch cached error patterns
        cache_row = conn.execute(
            "SELECT * FROM error_pattern_cache WHERE user_id = ?", (uid,)
        ).fetchone()
        cached_error_patterns = (
            {
                "summary_vi": cache_row["summary_vi"],
                "patterns": json.loads(cache_row["patterns_json"] or "[]"),
                "analyzed_error_count": cache_row["analyzed_error_count"],
                "updated_at": cache_row["updated_at"],
            }
            if cache_row
            else None
        )

        return {
            "completed_lessons": completed_lessons,
            "total_lessons": total_lessons,
            "total_attempts": len(attempt_rows),
            "total_flashcards": total_flashcards,
            "avg_accuracy": avg_accuracy,
            "avg_fluency": avg_fluency,
            "error_breakdown": {
                "accuracy": accuracy_err,
                "fluency": fluency_err,
                "major": major_err,
                "minor": minor_err,
            },
            "score_history": score_history[-12:],
            "recent_errors": list(reversed(all_errors[-12:])),
            "adaptive_scaffolding": {
                "recent_avg_score": recent_avg_score,
                "recent_lessons_count": len(recent_r2),
                "should_suggest_fade": should_suggest_fade,
                "suggested_level": suggested_level,
                "avg_independence": avg_independence,
            },
            "recent_reflections": recent_reflections,
            "cached_error_patterns": cached_error_patterns,
        }
    finally:
        conn.close()


# ---- Known Vocab (Lọc từ đã biết) ----

@app.get("/api/known-vocab")
def list_known_vocab(user: dict[str, str] | None = Depends(get_current_user)) -> list[dict[str, Any]]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, term_en, vi_phrase, created_at FROM known_vocab WHERE user_id = ? ORDER BY id DESC",
            (uid,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@app.post("/api/known-vocab")
def add_known_vocab(
    payload: KnownVocabRequest, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, Any]:
    term = payload.term_en.strip()
    if not term:
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp từ/cụm tiếng Anh.")
    uid = _user_id(user)
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT OR IGNORE INTO known_vocab (user_id, term_en, vi_phrase, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (uid, term.lower(), payload.vi_phrase.strip(), now),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, term_en, vi_phrase, created_at FROM known_vocab WHERE user_id = ? AND term_en = ?",
            (uid, term.lower()),
        ).fetchone()
        return dict(row)
    finally:
        conn.close()


@app.delete("/api/known-vocab/{vocab_id}")
def delete_known_vocab(
    vocab_id: int, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, bool]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        cur = conn.execute(
            "DELETE FROM known_vocab WHERE id = ? AND user_id = ?", (vocab_id, uid)
        )
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy từ trong danh sách đã biết.")
        return {"deleted": True}
    finally:
        conn.close()


# ---- Micro-Reflection ----

@app.get("/api/lessons/{lesson_id}/reflections")
def list_lesson_reflections(
    lesson_id: int, user: dict[str, str] | None = Depends(get_current_user)
) -> list[dict[str, Any]]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT r.id, r.lesson_id, r.attempt_id, r.selected_errors_json, r.note, r.created_at
            FROM lesson_reflections r
            WHERE r.lesson_id = ? AND r.user_id = ?
            ORDER BY r.id DESC
            """,
            (lesson_id, uid),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "lesson_id": r["lesson_id"],
                "attempt_id": r["attempt_id"],
                "selected_errors": json.loads(r["selected_errors_json"] or "[]"),
                "note": r["note"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


@app.post("/api/lessons/{lesson_id}/reflections")
def create_lesson_reflection(
    lesson_id: int,
    payload: ReflectionRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    selected = [str(e).strip() for e in (payload.selected_errors or []) if str(e).strip()][:5]
    note = payload.note.strip()
    if not selected and not note:
        raise HTTPException(status_code=400, detail="Hãy chọn ít nhất 1 lỗi hoặc ghi 1 câu rút kinh nghiệm.")
    conn = get_connection()
    try:
        exists = conn.execute(
            """
            SELECT l.id FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ? AND a.user_id = ?
            """,
            (lesson_id, uid),
        ).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        now = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            """
            INSERT INTO lesson_reflections (user_id, lesson_id, attempt_id, selected_errors_json, note, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (uid, lesson_id, payload.attempt_id, json.dumps(selected, ensure_ascii=False), note, now),
        )
        conn.commit()
        return {
            "id": cur.lastrowid,
            "lesson_id": lesson_id,
            "attempt_id": payload.attempt_id,
            "selected_errors": selected,
            "note": note,
            "created_at": now,
        }
    finally:
        conn.close()


# ---- Fossilized Error Patterns & Targeted Drills ----

def _collect_user_mqm_errors(conn: Any, uid: str, limit: int = 40) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT att.mqm_errors_json, a.title AS lesson_title
        FROM attempts att
        JOIN lessons l ON l.id = att.lesson_id
        JOIN articles a ON a.id = l.article_id
        WHERE a.user_id = ?
        ORDER BY att.id DESC
        LIMIT 30
        """,
        (uid,),
    ).fetchall()
    errors: list[dict[str, Any]] = []
    for r in rows:
        for e in json.loads(r["mqm_errors_json"] or "[]"):
            if isinstance(e, dict):
                errors.append(
                    {
                        "span_error": e.get("span_error", ""),
                        "category": e.get("category", "Fluency/Style"),
                        "severity": e.get("severity", "Minor"),
                        "hint_to_fix": e.get("hint_to_fix", ""),
                        "lesson_title": r["lesson_title"],
                    }
                )
            if len(errors) >= limit:
                return errors
    return errors


@app.post("/api/analytics/error-patterns")
async def analyze_user_error_patterns(
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        errors = _collect_user_mqm_errors(conn, uid, limit=40)
        config = _get_settings_dict(conn, uid)
        result = await analyze_error_patterns(errors, config)
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO error_pattern_cache (user_id, patterns_json, summary_vi, analyzed_error_count, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                patterns_json = excluded.patterns_json,
                summary_vi = excluded.summary_vi,
                analyzed_error_count = excluded.analyzed_error_count,
                updated_at = excluded.updated_at
            """,
            (
                uid,
                json.dumps(result.get("patterns", []), ensure_ascii=False),
                result.get("summary_vi", ""),
                len(errors),
                now,
            ),
        )
        conn.commit()
        return {
            "summary_vi": result.get("summary_vi", ""),
            "patterns": result.get("patterns", []),
            "analyzed_error_count": len(errors),
            "updated_at": now,
            "offline": bool(result.get("offline", False)),
        }
    finally:
        conn.close()


@app.post("/api/drills/generate")
async def create_targeted_drill(
    payload: DrillGenerateRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        cache_row = conn.execute(
            "SELECT * FROM error_pattern_cache WHERE user_id = ?", (uid,)
        ).fetchone()
        config = _get_settings_dict(conn, uid)
        if cache_row:
            patterns = json.loads(cache_row["patterns_json"] or "[]")
        else:
            errors = _collect_user_mqm_errors(conn, uid, limit=40)
            analyzed = await analyze_error_patterns(errors, config)
            patterns = analyzed.get("patterns", [])
        if payload.pattern_ids:
            id_set = {pid.strip() for pid in payload.pattern_ids if pid.strip()}
            selected = [p for p in patterns if str(p.get("id", "")) in id_set]
            if selected:
                patterns = selected
        count = max(3, min(5, int(payload.count or 4)))
        drill = await generate_targeted_drill(patterns, config, count=count)
        return drill
    finally:
        conn.close()


@app.post("/api/drills/grade")
async def submit_targeted_drill(
    payload: DrillGradeRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    if not payload.items:
        raise HTTPException(status_code=400, detail="Không có câu Drill nào để chấm.")
    uid = _user_id(user)
    conn = get_connection()
    try:
        config = _get_settings_dict(conn, uid)
        items_dict = [it.model_dump() for it in payload.items]
        result = await grade_targeted_drill(items_dict, config)
        _record_study_day(conn, user_id=uid)
        conn.commit()
        return result
    finally:
        conn.close()


# ---- Delayed Re-translation (3 / 7 / 21 ngày) ----

_RETRANSLATION_INTERVALS = {0: 3, 1: 7, 2: 21}


@app.get("/api/retranslation/due")
def get_due_retranslations(
    include_upcoming: bool = False,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    try:
        total_pending = conn.execute(
            "SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND completed = 0",
            (uid,),
        ).fetchone()[0]
        if include_upcoming:
            rows = conn.execute(
                """
                SELECT * FROM retranslation_queue
                WHERE user_id = ? AND completed = 0
                ORDER BY due_at ASC LIMIT 20
                """,
                (uid,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM retranslation_queue
                WHERE user_id = ? AND completed = 0 AND due_at <= ?
                ORDER BY due_at ASC LIMIT 20
                """,
                (uid, now_iso),
            ).fetchall()
        due_count = conn.execute(
            "SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND completed = 0 AND due_at <= ?",
            (uid, now_iso),
        ).fetchone()[0]
        items = [
            {
                "id": r["id"],
                "lesson_id": r["lesson_id"],
                "lesson_title": r["lesson_title"],
                "source_vi": r["source_vi"],
                "original_translation": r["original_translation"],
                "original_native_polish": r["original_native_polish"],
                "original_errors": json.loads(r["original_errors_json"] or "[]"),
                "stage": r["stage"],
                "stage_days": _RETRANSLATION_INTERVALS.get(r["stage"], 21),
                "due_at": r["due_at"],
                "is_due": r["due_at"] <= now_iso,
                "last_score": r["last_score"],
                "completed": bool(r["completed"]),
            }
            for r in rows
        ]
        return {"due_count": due_count, "total_pending": total_pending, "items": items}
    finally:
        conn.close()


@app.post("/api/retranslation/{item_id}/submit")
async def submit_retranslation(
    item_id: int,
    payload: RetranslationSubmitRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    if not payload.user_translation.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập bản dịch lại trước khi nộp.")
    uid = _user_id(user)
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM retranslation_queue WHERE id = ? AND user_id = ?",
            (item_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy câu thử thách dịch lại.")
        config = _get_settings_dict(conn, uid)
        old_errors = json.loads(row["original_errors_json"] or "[]")
        eval_res = await evaluate_retranslation(
            source_vi=row["source_vi"],
            new_translation=payload.user_translation.strip(),
            original_translation=row["original_translation"],
            original_native_polish=row["original_native_polish"],
            original_errors=old_errors,
            config=config,
        )
        avg = (eval_res["accuracy_score"] + eval_res["fluency_score"]) / 2
        passed = bool(eval_res.get("improved")) or avg >= 75
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        curr_stage = int(row["stage"] or 0)
        if passed:
            new_stage = curr_stage + 1
            if new_stage >= 3:
                completed = 1
                next_due_at = ""
            else:
                completed = 0
                next_due_at = (now_dt + timedelta(days=_RETRANSLATION_INTERVALS[new_stage])).isoformat()
        else:
            new_stage = curr_stage
            completed = 0
            next_due_at = (now_dt + timedelta(days=2)).isoformat()

        conn.execute(
            """
            UPDATE retranslation_queue
            SET stage = ?, due_at = ?, last_score = ?, last_attempt_text = ?, completed = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                new_stage,
                next_due_at or now_iso,
                int(round(avg)),
                payload.user_translation.strip(),
                completed,
                now_iso,
                item_id,
                uid,
            ),
        )
        _record_study_day(conn, user_id=uid)
        conn.commit()
        return {
            **eval_res,
            "passed": passed,
            "original_translation": row["original_translation"],
            "original_native_polish": row["original_native_polish"],
            "new_translation": payload.user_translation.strip(),
            "previous_stage": curr_stage,
            "new_stage": new_stage,
            "next_due_at": next_due_at or None,
            "completed": bool(completed),
        }
    finally:
        conn.close()


@app.get("/api/settings")
def get_settings(user: dict[str, str] | None = Depends(get_current_user)) -> dict[str, str]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        return _get_public_settings_dict(conn, uid)
    finally:
        conn.close()


@app.post("/api/settings")
def update_settings(
    payload: SettingsUpdate, user: dict[str, str] | None = Depends(get_current_user)
) -> dict[str, str]:
    uid = _user_id(user)
    scope_id = uid or "guest"
    conn = get_connection()
    try:
        for key, value in payload.model_dump().items():
            conn.execute(
                """
                INSERT INTO user_settings (user_id, key, value)
                VALUES (?, ?, ?)
                ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value
                """,
                (scope_id, key, value),
            )
        conn.commit()
        return _get_public_settings_dict(conn, uid)
    finally:
        conn.close()


_SPEAKING_SYNCED_USERS: set[str] = set()


class SpeakingStartRequest(BaseModel):
    topic: str = "Giao tiếp hằng ngày"
    level: str = "A2-B1"
    eval_interval: int = 3


class SpeakingTurnRequest(BaseModel):
    session_id: str
    user_message: str


def _normalize_eval_interval(value: Any) -> int:
    try:
        parsed = int(value)
        return parsed if parsed in (3, 5, 7) else 3
    except Exception:
        return 3


def _serialize_speaking_session(row: Any) -> dict[str, Any]:
    try:
        messages = json.loads(row["messages_json"] or "[]")
    except Exception:
        messages = []
    try:
        evaluations = json.loads(row["evaluations_json"] or "[]")
    except Exception:
        evaluations = []
    raw_interval = row["eval_interval"] if "eval_interval" in row.keys() else 3
    return {
        "id": row["id"],
        "topic": row["topic"],
        "level": row["level"],
        "eval_interval": _normalize_eval_interval(raw_interval),
        "turns_count": int(row["turns_count"] or 0),
        "messages": messages,
        "evaluations": evaluations,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


async def _hydrate_speaking_sessions_from_supabase(conn: Any, uid: str) -> None:
    if _is_ephemeral_guest(uid) or uid in _SPEAKING_SYNCED_USERS:
        return
    cfg = _get_settings_dict(conn, uid)
    remote_rows = await fetch_speaking_sessions_from_supabase(
        cfg.get("supabase_url", ""), cfg.get("supabase_key", ""), uid
    )
    if remote_rows:
        for row in remote_rows:
            sid = str(row.get("id") or "").strip()
            if not sid:
                continue
            conn.execute(
                """
                INSERT INTO speaking_sessions (
                    id, user_id, topic, level, eval_interval, turns_count,
                    messages_json, evaluations_json, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    topic = excluded.topic,
                    level = excluded.level,
                    eval_interval = excluded.eval_interval,
                    turns_count = MAX(speaking_sessions.turns_count, excluded.turns_count),
                    messages_json = CASE
                        WHEN excluded.turns_count >= speaking_sessions.turns_count
                        THEN excluded.messages_json
                        ELSE speaking_sessions.messages_json
                    END,
                    evaluations_json = CASE
                        WHEN excluded.turns_count >= speaking_sessions.turns_count
                        THEN excluded.evaluations_json
                        ELSE speaking_sessions.evaluations_json
                    END,
                    updated_at = MAX(speaking_sessions.updated_at, excluded.updated_at)
                """,
                (
                    sid,
                    uid,
                    str(row.get("topic") or "Giao tiếp hằng ngày"),
                    str(row.get("level") or "A2-B1"),
                    _normalize_eval_interval(row.get("eval_interval")),
                    int(row.get("turns_count") or 0),
                    str(row.get("messages_json") or "[]"),
                    str(row.get("evaluations_json") or "[]"),
                    str(row.get("created_at") or datetime.now(timezone.utc).isoformat()),
                    str(row.get("updated_at") or datetime.now(timezone.utc).isoformat()),
                ),
            )
        conn.commit()
    _SPEAKING_SYNCED_USERS.add(uid)


@app.get("/api/speaking/sessions")
async def list_speaking_sessions(
    user: dict[str, str] | None = Depends(get_current_user),
) -> list[dict[str, Any]]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        await _hydrate_speaking_sessions_from_supabase(conn, uid)
        rows = conn.execute(
            """
            SELECT id, topic, level, eval_interval, turns_count, messages_json, evaluations_json, created_at, updated_at
            FROM speaking_sessions
            WHERE user_id = ?
            ORDER BY updated_at DESC
            LIMIT 30
            """,
            (uid,),
        ).fetchall()
        return [_serialize_speaking_session(r) for r in rows]
    finally:
        conn.close()


@app.post("/api/speaking/start")
async def start_speaking_session(
    payload: SpeakingStartRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    topic = (payload.topic or "").strip() or "Giao tiếp hằng ngày"
    level = (payload.level or "").strip() or "A2-B1"
    if level not in ("A2-B1", "B2", "C1"):
        level = "A2-B1"
    eval_interval = _normalize_eval_interval(payload.eval_interval)

    conn = get_connection()
    try:
        cfg = _get_settings_dict(conn, uid)
        try:
            opening = await generate_speaking_reply(topic, level, [], "", cfg)
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        now = datetime.now(timezone.utc).isoformat()
        session_id = f"spk-{secrets.token_hex(6)}"
        ai_msg = {
            "id": f"m-{secrets.token_hex(4)}",
            "role": "ai",
            "text": opening["reply_en"],
            "vi_hint": opening.get("reply_vi_hint", ""),
            "created_at": now,
        }
        messages_json = json.dumps([ai_msg], ensure_ascii=False)
        evaluations_json = "[]"

        conn.execute(
            """
            INSERT INTO speaking_sessions (
                id, user_id, topic, level, eval_interval, turns_count,
                messages_json, evaluations_json, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
            """,
            (session_id, uid, topic, level, eval_interval, messages_json, evaluations_json, now, now),
        )
        conn.commit()

        session_row = {
            "id": session_id,
            "topic": topic,
            "level": level,
            "eval_interval": eval_interval,
            "turns_count": 0,
            "messages_json": messages_json,
            "evaluations_json": evaluations_json,
            "created_at": now,
            "updated_at": now,
        }
        await upsert_speaking_session_to_supabase(
            cfg.get("supabase_url", ""), cfg.get("supabase_key", ""), uid, session_row
        )
        return {
            "id": session_id,
            "topic": topic,
            "level": level,
            "eval_interval": eval_interval,
            "turns_count": 0,
            "messages": [ai_msg],
            "evaluations": [],
            "created_at": now,
            "updated_at": now,
        }
    finally:
        conn.close()


@app.post("/api/speaking/turn")
async def speaking_turn(
    payload: SpeakingTurnRequest,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, Any]:
    uid = _user_id(user)
    user_text = (payload.user_message or "").strip()
    if not user_text:
        raise HTTPException(status_code=400, detail="Vui lòng nói hoặc nhập câu tiếng Anh.")

    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT id, topic, level, eval_interval, turns_count, messages_json, evaluations_json, created_at, updated_at
            FROM speaking_sessions
            WHERE id = ? AND user_id = ?
            """,
            (payload.session_id.strip(), uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy buổi luyện nói.")

        cfg = _get_settings_dict(conn, uid)
        topic = row["topic"]
        level = row["level"]
        eval_interval = _normalize_eval_interval(row["eval_interval"])
        messages: list[dict[str, Any]] = json.loads(row["messages_json"] or "[]")
        evaluations: list[dict[str, Any]] = json.loads(row["evaluations_json"] or "[]")

        now_user = datetime.now(timezone.utc).isoformat()
        user_msg = {
            "id": f"m-{secrets.token_hex(4)}",
            "role": "user",
            "text": user_text,
            "created_at": now_user,
        }
        messages.append(user_msg)
        turns_count = int(row["turns_count"] or 0) + 1
        should_eval = turns_count % eval_interval == 0

        history_for_llm = [
            {"role": m.get("role", "user"), "text": m.get("text", "")}
            for m in messages[:-1]
        ]

        try:
            if should_eval:
                recent_user_turns = [
                    m.get("text", "")
                    for m in messages
                    if m.get("role") == "user"
                ][-eval_interval:]
                reply_res, eval_res = await asyncio.gather(
                    generate_speaking_reply(topic, level, history_for_llm, user_text, cfg),
                    evaluate_speaking_batch(
                        topic, level, recent_user_turns, history_for_llm + [{"role": "user", "text": user_text}], cfg
                    ),
                )
            else:
                reply_res = await generate_speaking_reply(
                    topic, level, history_for_llm, user_text, cfg
                )
                eval_res = None
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        now_ai = datetime.now(timezone.utc).isoformat()
        ai_msg = {
            "id": f"m-{secrets.token_hex(4)}",
            "role": "ai",
            "text": reply_res["reply_en"],
            "vi_hint": reply_res.get("reply_vi_hint", ""),
            "created_at": now_ai,
        }
        messages.append(ai_msg)

        new_evaluation: dict[str, Any] | None = None
        if eval_res is not None:
            new_evaluation = {
                "id": f"ev-{secrets.token_hex(4)}",
                "after_turn": turns_count,
                "batch_size": eval_interval,
                "after_message_id": user_msg["id"],
                "grammar_score": eval_res["grammar_score"],
                "vocab_score": eval_res["vocab_score"],
                "fluency_score": eval_res["fluency_score"],
                "summary_vi": eval_res["summary_vi"],
                "sentence_feedback": eval_res["sentence_feedback"],
                "key_phrases": eval_res["key_phrases"],
                "created_at": now_ai,
            }
            evaluations.append(new_evaluation)

        messages_json = json.dumps(messages, ensure_ascii=False)
        evaluations_json = json.dumps(evaluations, ensure_ascii=False)

        conn.execute(
            """
            UPDATE speaking_sessions
            SET turns_count = ?, messages_json = ?, evaluations_json = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (turns_count, messages_json, evaluations_json, now_ai, row["id"], uid),
        )
        _record_study_day(conn, user_id=uid)
        conn.commit()

        session_row = {
            "id": row["id"],
            "topic": topic,
            "level": level,
            "eval_interval": eval_interval,
            "turns_count": turns_count,
            "messages_json": messages_json,
            "evaluations_json": evaluations_json,
            "created_at": row["created_at"],
            "updated_at": now_ai,
        }
        await upsert_speaking_session_to_supabase(
            cfg.get("supabase_url", ""), cfg.get("supabase_key", ""), uid, session_row
        )
        await _sync_today_study_log_to_supabase(conn, uid, cfg)

        return {
            "session": {
                "id": row["id"],
                "topic": topic,
                "level": level,
                "eval_interval": eval_interval,
                "turns_count": turns_count,
                "messages": messages,
                "evaluations": evaluations,
                "created_at": row["created_at"],
                "updated_at": now_ai,
            },
            "ai_message": ai_msg,
            "evaluation": new_evaluation,
        }
    finally:
        conn.close()


@app.delete("/api/speaking/sessions/{session_id}")
async def delete_speaking_session(
    session_id: str,
    user: dict[str, str] | None = Depends(get_current_user),
) -> dict[str, bool]:
    uid = _user_id(user)
    conn = get_connection()
    try:
        cur = conn.execute(
            "DELETE FROM speaking_sessions WHERE id = ? AND user_id = ?",
            (session_id.strip(), uid),
        )
        conn.commit()
        cfg = _get_settings_dict(conn, uid)
    finally:
        conn.close()

    await delete_speaking_session_from_supabase(
        cfg.get("supabase_url", ""), cfg.get("supabase_key", ""), uid, session_id.strip()
    )
    return {"deleted": cur.rowcount > 0}
