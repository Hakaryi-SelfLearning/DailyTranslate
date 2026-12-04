from typing import Any
import httpx


def _candidate_urls(anki_url: str) -> list[str]:
    """Try configured URL first, then host.docker.internal if running inside Docker."""
    urls = [anki_url.strip()]
    if "127.0.0.1" in anki_url:
        urls.append(anki_url.replace("127.0.0.1", "host.docker.internal"))
    elif "localhost" in anki_url:
        urls.append(anki_url.replace("localhost", "host.docker.internal"))
    return list(dict.fromkeys(urls))


async def check_anki_connection(anki_url: str) -> dict[str, Any]:
    """Check if local AnkiConnect HTTP API is reachable."""
    last_err = ""
    for url in _candidate_urls(anki_url):
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                resp = await client.post(url, json={"action": "version", "version": 6})
                resp.raise_for_status()
                data = resp.json()
                if data.get("error"):
                    last_err = str(data["error"])
                    continue
                return {"connected": True, "version": data.get("result"), "resolved_url": url}
        except Exception as exc:
            last_err = str(exc)
    return {"connected": False, "error": last_err}


async def sync_cards_to_anki(
    cards: list[dict[str, Any]], deck_name: str, anki_url: str
) -> dict[str, Any]:
    """Create deck if needed and push L1->L2 flashcards to Anki via AnkiConnect, handling duplicates gracefully."""
    if not cards:
        return {"synced_count": 0, "duplicate_count": 0, "synced_ids": [], "message": "Không có thẻ mới cần đồng bộ.", "error": None}

    status = await check_anki_connection(anki_url)
    if not status.get("connected") or not status.get("resolved_url"):
        raise RuntimeError(status.get("error") or "Không kết nối được tới AnkiConnect.")
    resolved_url = status["resolved_url"]

    async with httpx.AsyncClient(timeout=10.0) as client:
        # 1. Ensure deck exists
        deck_resp = await client.post(
            resolved_url,
            json={"action": "createDeck", "version": 6, "params": {"deck": deck_name}},
        )
        deck_resp.raise_for_status()

        # 2. Build notes
        notes = []
        for card in cards:
            back_html = card["back_en"]
            if card.get("note"):
                back_html += f"<br><br><i>Ghi chú: {card['note']}</i>"
            notes.append(
                {
                    "deckName": deck_name,
                    "modelName": "Basic",
                    "fields": {
                        "Front": card["front_vi"],
                        "Back": back_html,
                    },
                    "options": {"allowDuplicate": False},
                    "tags": ["DailyTranslate", "L1-to-L2"],
                }
            )

        # 3. Check which notes can be added (to avoid failing whole batch on duplicates)
        can_resp = await client.post(
            resolved_url,
            json={"action": "canAddNotes", "version": 6, "params": {"notes": notes}},
        )
        can_resp.raise_for_status()
        can_flags = can_resp.json().get("result") or [True] * len(notes)

        new_cards = [c for c, ok in zip(cards, can_flags) if ok]
        new_notes = [n for n, ok in zip(notes, can_flags) if ok]
        dup_cards = [c for c, ok in zip(cards, can_flags) if not ok]

        added_ids: list[int] = []
        if new_notes:
            add_resp = await client.post(
                resolved_url,
                json={"action": "addNotes", "version": 6, "params": {"notes": new_notes}},
            )
            add_resp.raise_for_status()
            add_data = add_resp.json()
            if add_data.get("error"):
                raise RuntimeError(str(add_data["error"]))
            results = add_data.get("result") or []
            added_ids = [
                card["id"] for card, note_id in zip(new_cards, results) if note_id is not None
            ]

        # Mark both newly added and already-existing duplicate cards as synced in local DB
        all_synced_ids = added_ids + [c["id"] for c in dup_cards]
        dup_count = len(dup_cards)
        added_count = len(added_ids)

        if added_count > 0 and dup_count > 0:
            msg = f"Đã đẩy {added_count} thẻ mới vào '{deck_name}' ({dup_count} thẻ đã có sẵn trong Anki)."
        elif added_count > 0:
            msg = f"Đã đẩy {added_count} thẻ mới vào bộ thẻ '{deck_name}'!"
        else:
            msg = f"Tất cả {dup_count} thẻ này đã có sẵn trong Anki (đã đánh dấu đồng bộ)."

        return {
            "synced_count": added_count,
            "duplicate_count": dup_count,
            "synced_ids": all_synced_ids,
            "message": msg,
            "error": None,
        }
