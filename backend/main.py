import json
from datetime import date, datetime, timedelta, timezone
from typing import Any
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from database import get_connection, init_db, seed_sample_data
from services.anki_service import check_anki_connection, sync_cards_to_anki
from services.llm_service import (
    LlmApiError,
    diagnose_round_1,
    evaluate_round_2,
    explain_vocab_in_context,
    generate_scaffolding,
    group_flashcards_by_topic,
    translate_text,
)
from services.rss_service import fetch_rss_articles
from services.supabase_service import push_decks_to_supabase, test_supabase_connection
from services.vietnamese_chunker import chunk_paragraphs, clean_html_to_paragraphs

app = FastAPI(title="DailyTranslate Local API", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_db()
    seed_sample_data()


def _get_settings_dict(conn: Any) -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    return {r["key"]: r["value"] for r in rows}


def _today_vn() -> date:
    """Return current date in UTC+7 (Vietnam local time)."""
    vn_tz = timezone(timedelta(hours=7))
    return datetime.now(vn_tz).date()


def _record_study_day(conn: Any, date_str: str | None = None) -> None:
    target = date_str or _today_vn().isoformat()
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO study_logs (study_date, actions_count, updated_at)
        VALUES (?, 1, ?)
        ON CONFLICT(study_date) DO UPDATE SET
            actions_count = actions_count + 1,
            updated_at = excluded.updated_at
        """,
        (target, now),
    )


def _compute_streak(conn: Any) -> dict[str, Any]:
    rows = conn.execute("SELECT study_date FROM study_logs ORDER BY study_date ASC").fetchall()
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
                "created_at": a["created_at"],
            }
        )
    return {
        "id": row["id"],
        "article_id": row["article_id"],
        "title": row["title"],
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


async def _save_articles_as_lessons(
    conn: Any, articles: list[dict[str, Any]], auto_scaffold: bool
) -> list[int]:
    config = _get_settings_dict(conn)
    now = datetime.now(timezone.utc).isoformat()
    created_lessons: list[int] = []

    for art in articles:
        cur = conn.execute(
            """
            INSERT INTO articles (title, source_name, source_url, author, raw_text, word_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                art["title"],
                art["source_name"],
                art["source_url"],
                art["author"],
                art["raw_text"],
                art["word_count"],
                now,
            ),
        )
        article_id = cur.lastrowid
        scaffold = (
            await generate_scaffolding(art["raw_text"], config)
            if auto_scaffold
            else {"topic_and_tone": {"domain": "", "register": "casual"}, "vocab_hints": [], "grammar_hints": []}
        )
        topic = scaffold.get("topic_and_tone", {})
        lcur = conn.execute(
            """
            INSERT INTO lessons (article_id, topic_domain, topic_register, vocab_hints_json, grammar_hints_json, status, created_at)
            VALUES (?, ?, ?, ?, ?, 'new', ?)
            """,
            (
                article_id,
                topic.get("domain", "Đời sống & Giao tiếp"),
                topic.get("register", "casual"),
                json.dumps(scaffold.get("vocab_hints", []), ensure_ascii=False),
                json.dumps(scaffold.get("grammar_hints", []), ensure_ascii=False),
                now,
            ),
        )
        created_lessons.append(lcur.lastrowid)

    conn.commit()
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


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/lessons")
def list_lessons() -> list[dict[str, Any]]:
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE a.source_name != 'Dịch Nhanh'
            ORDER BY l.id DESC
            """
        ).fetchall()
        return [_serialize_lesson(conn, r) for r in rows]
    finally:
        conn.close()


@app.get("/api/lessons/{lesson_id}")
def get_lesson(lesson_id: int) -> dict[str, Any]:
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count
            FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ?
            """,
            (lesson_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        return _serialize_lesson(conn, row)
    finally:
        conn.close()


@app.delete("/api/lessons/{lesson_id}")
def delete_lesson(lesson_id: int) -> dict[str, bool]:
    conn = get_connection()
    try:
        row = conn.execute("SELECT article_id FROM lessons WHERE id = ?", (lesson_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        conn.execute("DELETE FROM articles WHERE id = ?", (row["article_id"],))
        conn.commit()
        return {"deleted": True}
    finally:
        conn.close()


@app.get("/api/rss/sources")
def get_rss_sources() -> list[dict[str, Any]]:
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM rss_sources ORDER BY id ASC").fetchall()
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
def create_rss_source(payload: RssSourceCreate) -> dict[str, Any]:
    conn = get_connection()
    try:
        now = datetime.now(timezone.utc).isoformat()
        try:
            cur = conn.execute(
                """
                INSERT INTO rss_sources (name, url, description, category, auto_fetch, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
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
def toggle_rss_source(source_id: int, payload: RssSourcePatch) -> dict[str, Any]:
    conn = get_connection()
    try:
        row = conn.execute("SELECT id FROM rss_sources WHERE id = ?", (source_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy nguồn RSS")
        conn.execute(
            "UPDATE rss_sources SET auto_fetch = ? WHERE id = ?",
            (1 if payload.auto_fetch else 0, source_id),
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
def delete_rss_source(source_id: int) -> dict[str, bool]:
    conn = get_connection()
    try:
        cur = conn.execute("DELETE FROM rss_sources WHERE id = ?", (source_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Không tìm thấy nguồn RSS")
        return {"deleted": True}
    finally:
        conn.close()


@app.post("/api/ingest/text")
async def ingest_text(payload: IngestTextRequest) -> dict[str, Any]:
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
        created_lessons = await _save_articles_as_lessons(conn, articles, payload.auto_scaffold)
        return {"created_count": len(created_lessons), "lesson_ids": created_lessons}
    finally:
        conn.close()


@app.post("/api/ingest/rss")
async def ingest_rss(payload: IngestRssRequest) -> dict[str, Any]:
    conn = get_connection()
    try:
        existing_rows = conn.execute("SELECT source_url FROM articles WHERE source_url != ''").fetchall()
        existing_urls = {r["source_url"] for r in existing_rows}
        articles = await fetch_rss_articles(
            payload.feed_url, payload.source_name, payload.limit, existing_urls=existing_urls
        )
        if not articles:
            raise HTTPException(status_code=404, detail="Không có bài mới nào từ nguồn RSS này.")
        created_lessons = await _save_articles_as_lessons(conn, articles, payload.auto_scaffold)
        return {"created_count": len(created_lessons), "lesson_ids": created_lessons}
    finally:
        conn.close()


@app.post("/api/ingest/rss/auto")
async def auto_ingest_rss(payload: AutoIngestRssRequest) -> dict[str, Any]:
    conn = get_connection()
    try:
        enabled_sources = conn.execute("SELECT * FROM rss_sources WHERE auto_fetch = 1 ORDER BY id ASC").fetchall()
        if not enabled_sources:
            raise HTTPException(status_code=400, detail="Chưa có nguồn RSS nào được bật 'Nạp tự động'.")

        existing_rows = conn.execute("SELECT source_url FROM articles WHERE source_url != ''").fetchall()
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

        created_lessons = await _save_articles_as_lessons(conn, collected, payload.auto_scaffold)
        return {
            "created_count": len(created_lessons),
            "lesson_ids": created_lessons,
            "sources_checked": sources_checked,
        }
    finally:
        conn.close()


@app.post("/api/lessons/{lesson_id}/scaffold")
async def regenerate_scaffold(lesson_id: int) -> dict[str, Any]:
    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, a.raw_text FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ?
            """,
            (lesson_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
        config = _get_settings_dict(conn)
        try:
            scaffold = await generate_scaffolding(row["raw_text"], config)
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
async def diagnose_lesson_round_1(lesson_id: int, payload: DraftRequest) -> dict[str, Any]:
    if not payload.user_translation.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập bản dịch nháp trước khi chấm.")

    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, l.vocab_hints_json, a.raw_text FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ?
            """,
            (lesson_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")

        config = _get_settings_dict(conn)
        vocab_hints = json.loads(row["vocab_hints_json"] or "[]")
        source_text = (payload.target_sentence or "").strip() or row["raw_text"]
        try:
            result = await diagnose_round_1(source_text, payload.user_translation, vocab_hints, config)
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc))

        now = datetime.now(timezone.utc).isoformat()
        target_sent = (payload.target_sentence or "").strip()
        conn.execute(
            """
            INSERT INTO attempts (lesson_id, round, user_translation, mqm_errors_json, score_summary_json, target_sentence, created_at)
            VALUES (?, 1, ?, ?, ?, ?, ?)
            """,
            (
                lesson_id,
                payload.user_translation,
                json.dumps(result.get("errors", []), ensure_ascii=False),
                json.dumps({"encouragement": result.get("encouragement", "")}, ensure_ascii=False),
                target_sent,
                now,
            ),
        )
        conn.execute("UPDATE lessons SET status = 'drafting' WHERE id = ?", (lesson_id,))
        _record_study_day(conn)
        conn.commit()
        return result
    finally:
        conn.close()


@app.post("/api/lessons/{lesson_id}/revise")
async def revise_lesson_round_2(lesson_id: int, payload: DraftRequest) -> dict[str, Any]:
    if not payload.user_translation.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập bản tự sửa trước khi nộp Lượt 2.")

    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT l.id, l.vocab_hints_json, a.raw_text FROM lessons l
            JOIN articles a ON a.id = l.article_id
            WHERE l.id = ?
            """,
            (lesson_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài học")

        prev_attempt = conn.execute(
            "SELECT mqm_errors_json FROM attempts WHERE lesson_id = ? AND round = 1 ORDER BY id DESC LIMIT 1",
            (lesson_id,),
        ).fetchone()
        prev_errors = json.loads(prev_attempt["mqm_errors_json"]) if prev_attempt else []
        vocab_hints = json.loads(row["vocab_hints_json"] or "[]")
        config = _get_settings_dict(conn)
        source_text = (payload.target_sentence or "").strip() or row["raw_text"]

        try:
            result = await evaluate_round_2(
                source_text, payload.user_translation, prev_errors, vocab_hints, config
            )
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc))

        now = datetime.now(timezone.utc).isoformat()
        target_sent = (payload.target_sentence or "").strip()
        conn.execute(
            """
            INSERT INTO attempts (lesson_id, round, user_translation, mqm_errors_json, score_summary_json, native_polish, reference_translation, target_sentence, created_at)
            VALUES (?, 2, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                lesson_id,
                payload.user_translation,
                json.dumps(result.get("remaining_errors", []), ensure_ascii=False),
                json.dumps(result.get("score", {}), ensure_ascii=False),
                result.get("native_polish", ""),
                result.get("reference_translation", ""),
                target_sent,
                now,
            ),
        )

        saved_cards = []
        for card in result.get("anki_cards", []):
            ccur = conn.execute(
                """
                INSERT INTO flashcards (lesson_id, front_vi, back_en, note, anki_synced, created_at)
                VALUES (?, ?, ?, ?, 0, ?)
                """,
                (
                    lesson_id,
                    card.get("front_vi", ""),
                    card.get("back_en", ""),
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
                    "note": card.get("note", ""),
                    "anki_synced": False,
                }
            )

        conn.execute("UPDATE lessons SET status = 'completed' WHERE id = ?", (lesson_id,))
        _record_study_day(conn)
        conn.commit()
        result["saved_cards"] = saved_cards
        return result
    finally:
        conn.close()


@app.post("/api/translate")
async def translate_passage(payload: TranslateRequest) -> dict[str, Any]:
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
        config = _get_settings_dict(conn)
        try:
            result = await translate_text(text, source_lang, target_lang, tone, config)
        except LlmApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        if not result.get("offline", False):
            _record_study_day(conn)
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
async def explain_vocab(payload: VocabExplainRequest) -> dict[str, Any]:
    if not payload.term.strip():
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp từ hoặc cụm từ cần tra nghĩa.")

    conn = get_connection()
    try:
        config = _get_settings_dict(conn)
        vi_context = payload.vietnamese_context.strip()
        if not vi_context and payload.lesson_id is not None:
            row = conn.execute(
                """
                SELECT a.raw_text FROM lessons l
                JOIN articles a ON a.id = l.article_id
                WHERE l.id = ?
                """,
                (payload.lesson_id,),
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
            "note": result.get("note", ""),
            "example_en": payload.english_sentence.strip(),
            "offline": bool(result.get("offline", False)),
        }
    finally:
        conn.close()


@app.get("/api/flashcards")
def list_flashcards() -> list[dict[str, Any]]:
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT f.*, a.title AS lesson_title
            FROM flashcards f
            JOIN lessons l ON l.id = f.lesson_id
            JOIN articles a ON a.id = l.article_id
            ORDER BY f.id DESC
            """
        ).fetchall()
        return [
            {
                "id": r["id"],
                "lesson_id": r["lesson_id"],
                "lesson_title": r["lesson_title"],
                "front_vi": r["front_vi"],
                "back_en": r["back_en"],
                "note": r["note"],
                "anki_synced": bool(r["anki_synced"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def _get_or_create_quick_translate_lesson(conn: Any) -> int:
    row = conn.execute(
        """
        SELECT l.id FROM lessons l
        JOIN articles a ON a.id = l.article_id
        WHERE a.source_name = 'Dịch Nhanh'
        ORDER BY l.id ASC
        LIMIT 1
        """
    ).fetchone()
    if row:
        return int(row["id"])

    now = datetime.now(timezone.utc).isoformat()
    art_cur = conn.execute(
        """
        INSERT INTO articles (title, source_name, source_url, author, raw_text, word_count, created_at)
        VALUES (?, 'Dịch Nhanh', '', 'DailyTranslate', ?, 0, ?)
        """,
        ("Từ vựng Dịch Nhanh (Anh ↔ Việt)", "Kho từ vựng lưu từ trang Dịch Nhanh.", now),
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
def create_flashcard(payload: FlashcardCreate) -> dict[str, Any]:
    front_vi = payload.front_vi.strip()
    back_en = payload.back_en.strip()
    note = payload.note.strip()
    if not front_vi or not back_en:
        raise HTTPException(status_code=400, detail="Vui lòng nhập đầy đủ từ vựng và nghĩa.")

    conn = get_connection()
    try:
        if payload.lesson_id is not None:
            row = conn.execute("SELECT id FROM lessons WHERE id = ?", (payload.lesson_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Không tìm thấy bài học")
            target_lesson_id = payload.lesson_id
        else:
            target_lesson_id = _get_or_create_quick_translate_lesson(conn)

        existing = conn.execute(
            """
            SELECT * FROM flashcards
            WHERE LOWER(TRIM(back_en)) = LOWER(?)
            ORDER BY id DESC
            LIMIT 1
            """,
            (back_en,),
        ).fetchone()
        if existing:
            return {
                "id": existing["id"],
                "lesson_id": existing["lesson_id"],
                "front_vi": existing["front_vi"],
                "back_en": existing["back_en"],
                "note": existing["note"],
                "anki_synced": bool(existing["anki_synced"]),
                "created_at": existing["created_at"],
                "already_exists": True,
            }

        now = datetime.now(timezone.utc).isoformat()
        cur = conn.execute(
            """
            INSERT INTO flashcards (lesson_id, front_vi, back_en, note, anki_synced, created_at)
            VALUES (?, ?, ?, ?, 0, ?)
            """,
            (
                target_lesson_id,
                front_vi,
                back_en,
                note,
                now,
            ),
        )
        conn.commit()
        return {
            "id": cur.lastrowid,
            "lesson_id": target_lesson_id,
            "front_vi": front_vi,
            "back_en": back_en,
            "note": note,
            "anki_synced": False,
            "created_at": now,
            "already_exists": False,
        }
    finally:
        conn.close()


@app.delete("/api/flashcards")
def delete_all_flashcards() -> dict[str, int]:
    conn = get_connection()
    try:
        cur = conn.execute("DELETE FROM flashcards")
        conn.commit()
        return {"deleted_count": cur.rowcount or 0}
    finally:
        conn.close()


@app.delete("/api/flashcards/{card_id}")
def delete_flashcard(card_id: int) -> dict[str, bool]:
    conn = get_connection()
    try:
        conn.execute("DELETE FROM flashcards WHERE id = ?", (card_id,))
        conn.commit()
        return {"deleted": True}
    finally:
        conn.close()


@app.get("/api/anki/status")
async def anki_status() -> dict[str, Any]:
    conn = get_connection()
    try:
        config = _get_settings_dict(conn)
        return await check_anki_connection(config.get("anki_url", "http://127.0.0.1:8765"))
    finally:
        conn.close()


@app.post("/api/anki/sync")
async def anki_sync(payload: AnkiSyncRequest) -> dict[str, Any]:
    conn = get_connection()
    try:
        config = _get_settings_dict(conn)
        if payload.card_ids:
            placeholders = ",".join("?" for _ in payload.card_ids)
            rows = conn.execute(
                f"SELECT * FROM flashcards WHERE id IN ({placeholders})", payload.card_ids
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM flashcards WHERE anki_synced = 0").fetchall()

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


class StreakCheckinRequest(BaseModel):
    study_date: str | None = None


@app.get("/api/streak")
def get_streak() -> dict[str, Any]:
    conn = get_connection()
    try:
        return _compute_streak(conn)
    finally:
        conn.close()


@app.post("/api/streak/checkin")
def checkin_streak(payload: StreakCheckinRequest | None = None) -> dict[str, Any]:
    conn = get_connection()
    try:
        target = payload.study_date if payload and payload.study_date else None
        if target:
            date.fromisoformat(target)  # Validate YYYY-MM-DD
        _record_study_day(conn, target)
        conn.commit()
        return _compute_streak(conn)
    except ValueError:
        raise HTTPException(status_code=400, detail="Định dạng ngày không hợp lệ (cần YYYY-MM-DD).")
    finally:
        conn.close()


@app.get("/api/supabase/status")
async def supabase_status() -> dict[str, Any]:
    conn = get_connection()
    try:
        cfg = _get_settings_dict(conn)
    finally:
        conn.close()
    return await test_supabase_connection(cfg.get("supabase_url", ""), cfg.get("supabase_key", ""))


@app.post("/api/flashcards/sync-supabase")
async def sync_flashcards_supabase(payload: AnkiSyncRequest) -> dict[str, Any]:
    conn = get_connection()
    try:
        cfg = _get_settings_dict(conn)
        if payload.card_ids:
            placeholders = ",".join("?" for _ in payload.card_ids)
            rows = conn.execute(
                f"""
                SELECT f.*, l.topic_domain, a.title AS lesson_title
                FROM flashcards f
                JOIN lessons l ON l.id = f.lesson_id
                JOIN articles a ON a.id = l.article_id
                WHERE f.id IN ({placeholders})
                ORDER BY f.id DESC
                """,
                payload.card_ids,
            ).fetchall()
        else:
            target_lesson_id = payload.lesson_id
            if target_lesson_id is None:
                latest_row = conn.execute(
                    "SELECT lesson_id FROM flashcards ORDER BY id DESC LIMIT 1"
                ).fetchone()
                target_lesson_id = latest_row["lesson_id"] if latest_row else None

            if target_lesson_id is not None:
                rows = conn.execute(
                    """
                    SELECT f.*, l.topic_domain, a.title AS lesson_title
                    FROM flashcards f
                    JOIN lessons l ON l.id = f.lesson_id
                    JOIN articles a ON a.id = l.article_id
                    WHERE f.lesson_id = ?
                    ORDER BY f.id DESC
                    """,
                    (target_lesson_id,),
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

    supa_url = cfg.get("supabase_url", "").strip()
    supa_key = cfg.get("supabase_key", "").strip()
    supabase_synced = False
    deleted_count = 0
    message = f"Đã gom {total_cards} thẻ thành {len(decks)} chủ đề!"

    if supa_url and supa_key:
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
            message = (
                f"Đã gom {res['cards_synced']} thẻ vào {res['decks_synced']} chủ đề, "
                f"đồng bộ lên Supabase và xóa {deleted_count} thẻ khỏi kho ôn tập!"
            )
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    else:
        message += " (Chưa cấu hình Supabase nên chỉ xem trước trên web — hãy nhập Supabase URL & Key trong Cài đặt để đồng bộ sang điện thoại.)"

    return {
        "decks": decks,
        "decks_count": len(decks),
        "cards_count": total_cards,
        "supabase_synced": supabase_synced,
        "deleted_count": deleted_count,
        "message": message,
    }


@app.get("/api/analytics")
def get_analytics() -> dict[str, Any]:
    conn = get_connection()
    try:
        completed_lessons = conn.execute(
            "SELECT COUNT(*) FROM lessons WHERE status = 'completed'"
        ).fetchone()[0]
        total_lessons = conn.execute("SELECT COUNT(*) FROM lessons").fetchone()[0]
        total_flashcards = conn.execute("SELECT COUNT(*) FROM flashcards").fetchone()[0]

        attempt_rows = conn.execute(
            """
            SELECT att.*, a.title AS lesson_title
            FROM attempts att
            JOIN lessons l ON l.id = att.lesson_id
            JOIN articles a ON a.id = l.article_id
            ORDER BY att.id ASC
            """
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
        }
    finally:
        conn.close()


@app.get("/api/settings")
def get_settings() -> dict[str, str]:
    conn = get_connection()
    try:
        return _get_settings_dict(conn)
    finally:
        conn.close()


@app.post("/api/settings")
def update_settings(payload: SettingsUpdate) -> dict[str, str]:
    conn = get_connection()
    try:
        for key, value in payload.model_dump().items():
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value),
            )
        conn.commit()
        return _get_settings_dict(conn)
    finally:
        conn.close()
