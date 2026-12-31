import hashlib
import re
import unicodedata
from datetime import datetime, timezone
from typing import Any
import httpx


def _clean_url(url: str) -> str:
    return url.strip().rstrip("/")


def slugify_topic(topic: str) -> str:
    """Create a deterministic, ASCII slug for a topic deck ID."""
    normalized = unicodedata.normalize("NFD", topic.lower().replace("đ", "d"))
    ascii_only = "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_only).strip("-")
    return f"topic-{slug or 'general'}"


def _build_headers(supabase_key: str) -> dict[str, str]:
    key = supabase_key.strip()
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    # Legacy JWT keys (eyJ...) require Authorization: Bearer; sb_publishable_/sb_secret_ work via apikey
    if not key.startswith("sb_"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


async def test_supabase_connection(supabase_url: str, supabase_key: str) -> dict[str, Any]:
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key:
        return {
            "connected": False,
            "error": "Chưa cấu hình Supabase URL hoặc API Key.",
        }

    endpoint = f"{url}/rest/v1/dt_decks?select=id&limit=1"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(endpoint, headers=_build_headers(key))
        if resp.status_code == 200:
            return {"connected": True}
        if resp.status_code in (401, 403):
            if "42501" in resp.text or "Grant the required privileges" in resp.text:
                return {
                    "connected": False,
                    "error": "Key đúng nhưng role anon chưa có quyền trên bảng dt_decks/dt_cards. Hãy chạy thêm lệnh GRANT ALL trong phần SQL của Cài đặt.",
                }
            return {"connected": False, "error": f"Supabase Key không hợp lệ hoặc thiếu quyền (RLS): {resp.text[:140]}"}
        if resp.status_code == 404 or "dt_decks" in resp.text:
            return {
                "connected": False,
                "error": "Đã kết nối Supabase nhưng chưa tạo bảng dt_decks / dt_cards. Hãy chạy SQL tạo bảng trong Cài đặt.",
            }
        return {"connected": False, "error": f"Supabase trả về HTTP {resp.status_code}: {resp.text[:160]}"}
    except Exception as exc:
        return {"connected": False, "error": f"Không thể kết nối Supabase: {exc}"}


def _normalize_variants(word_en: str) -> set[str]:
    """Extract normalized English phrase variants (stripping leading articles and splitting '/')."""
    variants: set[str] = set()
    for part in re.split(r"\s*/\s*", word_en.lower()):
        cleaned = re.sub(r"[^a-z0-9\s'-]+", " ", part).strip()
        cleaned = re.sub(r"\s+", " ", cleaned)
        if not cleaned:
            continue
        variants.add(cleaned)
        no_article = re.sub(r"^(?:a|an|the)\s+", "", cleaned).strip()
        if no_article:
            variants.add(no_article)
    return variants


async def push_decks_to_supabase(
    supabase_url: str,
    supabase_key: str,
    decks: list[dict[str, Any]],
) -> dict[str, Any]:
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key:
        raise ValueError("Chưa cấu hình Supabase URL hoặc API Key.")

    now_iso = datetime.now(timezone.utc).isoformat()
    base_headers = _build_headers(key)

    existing_variants: set[str] = set()
    existing_card_ids: set[str] = set()
    existing_deck_counts: dict[str, int] = {}

    async with httpx.AsyncClient(timeout=20.0) as client:
        r_existing = await client.get(
            f"{url}/rest/v1/dt_cards?select=id,deck_id,word_en",
            headers=base_headers,
        )
        if r_existing.status_code == 200:
            for row in r_existing.json():
                if row.get("id"):
                    existing_card_ids.add(str(row["id"]))
                did = str(row.get("deck_id") or "")
                if did:
                    existing_deck_counts[did] = existing_deck_counts.get(did, 0) + 1
                w = str(row.get("word_en") or "").strip()
                if w:
                    existing_variants.update(_normalize_variants(w))

        deck_rows_map: dict[str, dict[str, Any]] = {}
        card_rows: list[dict[str, Any]] = []
        new_per_deck: dict[str, int] = {}

        for deck in decks:
            topic = str(deck.get("topic", "")).strip() or "Từ vựng tổng hợp"
            deck_id = slugify_topic(topic)
            cards = deck.get("cards", []) or []

            for idx, card in enumerate(cards):
                word_en = str(card.get("word_en", "")).strip()
                if not word_en:
                    continue
                cand_variants = _normalize_variants(word_en)
                if cand_variants and (cand_variants & existing_variants):
                    continue

                existing_variants.update(cand_variants)
                word_slug = re.sub(r"[^a-z0-9]+", "-", word_en.lower()).strip("-")[:48] or f"item-{idx}"
                card_id = f"card-{word_slug}"
                suffix = 1
                while card_id in existing_card_ids:
                    suffix += 1
                    card_id = f"card-{word_slug}-{suffix}"
                existing_card_ids.add(card_id)

                new_per_deck[deck_id] = new_per_deck.get(deck_id, 0) + 1
                if deck_id not in deck_rows_map:
                    deck_rows_map[deck_id] = {
                        "id": deck_id,
                        "title": topic,
                        "description": str(deck.get("description", "")).strip(),
                        "card_count": existing_deck_counts.get(deck_id, 0),
                        "updated_at": now_iso,
                    }

                card_rows.append(
                    {
                        "id": card_id,
                        "deck_id": deck_id,
                        "word_en": word_en,
                        "meaning_vi": str(card.get("meaning_vi", "")).strip(),
                        "example_en": str(card.get("example_en", "")).strip(),
                        "grammar_note": str(card.get("grammar_note", "")).strip(),
                        "lesson_title": str(card.get("lesson_title", "")).strip(),
                        "created_at": now_iso,
                    }
                )

        for did, drow in deck_rows_map.items():
            drow["card_count"] = existing_deck_counts.get(did, 0) + new_per_deck.get(did, 0)

        deck_rows = list(deck_rows_map.values())
        upsert_headers = {
            **base_headers,
            "Prefer": "resolution=merge-duplicates,return=minimal",
        }

        if deck_rows:
            r_decks = await client.post(f"{url}/rest/v1/dt_decks", headers=upsert_headers, json=deck_rows)
            if r_decks.status_code >= 400:
                raise RuntimeError(f"Lỗi ghi dt_decks ({r_decks.status_code}): {r_decks.text[:200]}")

        if card_rows:
            r_cards = await client.post(f"{url}/rest/v1/dt_cards", headers=upsert_headers, json=card_rows)
            if r_cards.status_code >= 400:
                raise RuntimeError(f"Lỗi ghi dt_cards ({r_cards.status_code}): {r_cards.text[:200]}")

    return {
        "decks_synced": len(deck_rows),
        "cards_synced": len(card_rows),
    }


def _is_guest_scope(user_id: str | None) -> bool:
    return bool(user_id and user_id.startswith("guest_"))


async def upsert_study_log_to_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
    study_date: str,
    actions_count: int,
    updated_at: str,
) -> bool:
    """Persist a single user study check-in row to Supabase dt_study_logs. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return False
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key or not study_date:
        return False

    scope = user_id or "guest"
    headers = {
        **_build_headers(key),
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    payload = [
        {
            "user_id": scope,
            "study_date": study_date,
            "actions_count": actions_count,
            "updated_at": updated_at,
        }
    ]
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.post(
                f"{url}/rest/v1/dt_study_logs?on_conflict=user_id,study_date",
                headers=headers,
                json=payload,
            )
        return resp.status_code < 400
    except Exception:
        return False


async def fetch_study_logs_from_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
) -> list[dict[str, Any]]:
    """Fetch persisted study check-in rows for a user from Supabase dt_study_logs. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return []
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key:
        return []

    scope = user_id or "guest"
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                f"{url}/rest/v1/dt_study_logs",
                params={
                    "select": "study_date,actions_count,updated_at",
                    "user_id": f"eq.{scope}",
                },
                headers=_build_headers(key),
            )
        if resp.status_code == 200:
            data = resp.json()
            return data if isinstance(data, list) else []
        return []
    except Exception:
        return []


def _attempt_sync_id(
    scope: str,
    lesson_title: str,
    round_num: int,
    target_sentence: str,
    created_at: str,
) -> str:
    raw = f"{scope}|{lesson_title.strip().lower()}|{round_num}|{target_sentence.strip()}|{created_at}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


async def upsert_attempt_to_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
    lesson_title: str,
    round_num: int,
    user_translation: str,
    mqm_errors_json: str,
    score_summary_json: str,
    native_polish: str,
    reference_translation: str,
    target_sentence: str,
    created_at: str,
) -> bool:
    """Persist a single translation attempt to Supabase dt_attempts. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return False
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    clean_title = (lesson_title or "").strip()
    if not url or not key or not clean_title:
        return False

    scope = user_id or "guest"
    headers = {
        **_build_headers(key),
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    payload = [
        {
            "id": _attempt_sync_id(scope, clean_title, round_num, target_sentence, created_at),
            "user_id": scope,
            "lesson_title": clean_title,
            "round": int(round_num),
            "user_translation": user_translation or "",
            "mqm_errors_json": mqm_errors_json or "[]",
            "score_summary_json": score_summary_json or "{}",
            "native_polish": native_polish or "",
            "reference_translation": reference_translation or "",
            "target_sentence": (target_sentence or "").strip(),
            "created_at": created_at,
        }
    ]
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.post(
                f"{url}/rest/v1/dt_attempts",
                headers=headers,
                json=payload,
            )
        return resp.status_code < 400
    except Exception:
        return False


async def fetch_attempts_from_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
) -> list[dict[str, Any]]:
    """Fetch persisted translation attempts for a user from Supabase dt_attempts. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return []
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key:
        return []

    scope = user_id or "guest"
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                f"{url}/rest/v1/dt_attempts",
                params={
                    "select": (
                        "id,lesson_title,round,user_translation,mqm_errors_json,"
                        "score_summary_json,native_polish,reference_translation,"
                        "target_sentence,created_at"
                    ),
                    "user_id": f"eq.{scope}",
                    "order": "created_at.asc",
                },
                headers=_build_headers(key),
            )
        if resp.status_code == 200:
            data = resp.json()
            return data if isinstance(data, list) else []
        return []
    except Exception:
        return []


async def upsert_speaking_session_to_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
    session_row: dict[str, Any],
) -> bool:
    """Persist a speaking session (messages + evaluations) to Supabase dt_speaking_sessions."""
    if _is_guest_scope(user_id):
        return False
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    session_id = str(session_row.get("id") or "").strip()
    if not url or not key or not session_id:
        return False

    scope = user_id or "guest"
    headers = {
        **_build_headers(key),
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    payload = [
        {
            "id": session_id,
            "user_id": scope,
            "topic": str(session_row.get("topic") or "Giao tiếp hằng ngày"),
            "level": str(session_row.get("level") or "A2-B1"),
            "eval_interval": int(session_row.get("eval_interval") or 3),
            "turns_count": int(session_row.get("turns_count") or 0),
            "messages_json": str(session_row.get("messages_json") or "[]"),
            "evaluations_json": str(session_row.get("evaluations_json") or "[]"),
            "created_at": str(session_row.get("created_at") or datetime.now(timezone.utc).isoformat()),
            "updated_at": str(session_row.get("updated_at") or datetime.now(timezone.utc).isoformat()),
        }
    ]
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.post(
                f"{url}/rest/v1/dt_speaking_sessions",
                headers=headers,
                json=payload,
            )
        return resp.status_code < 400
    except Exception:
        return False


async def fetch_speaking_sessions_from_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
) -> list[dict[str, Any]]:
    """Fetch recent speaking sessions for a user from Supabase dt_speaking_sessions."""
    if _is_guest_scope(user_id):
        return []
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key:
        return []

    scope = user_id or "guest"
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                f"{url}/rest/v1/dt_speaking_sessions",
                params={
                    "select": (
                        "id,topic,level,eval_interval,turns_count,messages_json,"
                        "evaluations_json,created_at,updated_at"
                    ),
                    "user_id": f"eq.{scope}",
                    "order": "updated_at.desc",
                    "limit": "30",
                },
                headers=_build_headers(key),
            )
        if resp.status_code == 200:
            data = resp.json()
            return data if isinstance(data, list) else []
        return []
    except Exception:
        return []


async def delete_speaking_session_from_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
    session_id: str,
) -> bool:
    """Delete a speaking session from Supabase dt_speaking_sessions."""
    if _is_guest_scope(user_id):
        return False
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key or not session_id:
        return False

    scope = user_id or "guest"
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.delete(
                f"{url}/rest/v1/dt_speaking_sessions",
                params={"id": f"eq.{session_id}", "user_id": f"eq.{scope}"},
                headers=_build_headers(key),
            )
        return resp.status_code < 400
    except Exception:
        return False


def _flashcard_sync_id(scope: str, back_en: str) -> str:
    raw = f"{scope}|{back_en.strip().lower()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


async def upsert_flashcard_to_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
    lesson_title: str,
    front_vi: str,
    back_en: str,
    pos: str,
    note: str,
    anki_synced: bool,
    created_at: str,
) -> bool:
    """Persist a pending flashcard to Supabase dt_flashcards. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return False
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    clean_en = (back_en or "").strip()
    clean_vi = (front_vi or "").strip()
    if not url or not key or not clean_en or not clean_vi:
        return False

    scope = user_id or "guest"
    headers = {
        **_build_headers(key),
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    payload = [
        {
            "id": _flashcard_sync_id(scope, clean_en),
            "user_id": scope,
            "lesson_title": (lesson_title or "").strip(),
            "front_vi": clean_vi,
            "back_en": clean_en,
            "pos": (pos or "").strip(),
            "note": (note or "").strip(),
            "anki_synced": bool(anki_synced),
            "created_at": created_at or datetime.now(timezone.utc).isoformat(),
        }
    ]
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.post(
                f"{url}/rest/v1/dt_flashcards",
                headers=headers,
                json=payload,
            )
        return resp.status_code < 400
    except Exception:
        return False


async def fetch_flashcards_from_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
) -> list[dict[str, Any]]:
    """Fetch persisted pending flashcards for a user from Supabase dt_flashcards. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return []
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key:
        return []

    scope = user_id or "guest"
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                f"{url}/rest/v1/dt_flashcards",
                params={
                    "select": "id,lesson_title,front_vi,back_en,pos,note,anki_synced,created_at",
                    "user_id": f"eq.{scope}",
                    "order": "created_at.asc",
                },
                headers=_build_headers(key),
            )
        if resp.status_code == 200:
            data = resp.json()
            return data if isinstance(data, list) else []
        return []
    except Exception:
        return []


async def delete_flashcard_from_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
    back_en: str,
) -> bool:
    """Delete a single pending flashcard from Supabase dt_flashcards. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return False
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    clean_en = (back_en or "").strip()
    if not url or not key or not clean_en:
        return False

    scope = user_id or "guest"
    sync_id = _flashcard_sync_id(scope, clean_en)
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.delete(
                f"{url}/rest/v1/dt_flashcards",
                params={"id": f"eq.{sync_id}", "user_id": f"eq.{scope}"},
                headers=_build_headers(key),
            )
        return resp.status_code < 400
    except Exception:
        return False


async def delete_all_flashcards_from_supabase(
    supabase_url: str,
    supabase_key: str,
    user_id: str,
) -> bool:
    """Delete all pending flashcards for a user from Supabase dt_flashcards. Non-fatal on error."""
    if _is_guest_scope(user_id):
        return False
    url = _clean_url(supabase_url)
    key = supabase_key.strip()
    if not url or not key:
        return False

    scope = user_id or "guest"
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.delete(
                f"{url}/rest/v1/dt_flashcards",
                params={"user_id": f"eq.{scope}"},
                headers=_build_headers(key),
            )
        return resp.status_code < 400
    except Exception:
        return False
