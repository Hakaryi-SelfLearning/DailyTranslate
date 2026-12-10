import os
import sys
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from main import app
from database import init_db, seed_sample_data
from services.vietnamese_chunker import chunk_paragraphs


def test_vietnamese_chunker_merges_and_splits():
    # Generate paragraphs of ~45 words each and verify merging into 130-170 word chunks
    sample_sentence = "Buổi sáng hôm nay tôi đi bộ dọc theo con đường rợp bóng cây xanh mát và ngắm nhìn phố phường thức giấc. "
    para_45 = sample_sentence * 2
    paragraphs = [para_45 for _ in range(5)]
    chunks = chunk_paragraphs(paragraphs, min_words=130, target_max=170, hard_max=200, tail_max=220)
    assert len(chunks) >= 1
    assert 130 <= chunks[0]["word_count"] <= 220


def test_long_paragraph_splits_cleanly():
    long_sentence = "Cuộc sống hiện đại đôi khi khiến chúng ta quên mất giá trị của sự tĩnh lặng trong tâm hồn. "
    long_para = long_sentence * 25  # > 350 words
    chunks = chunk_paragraphs([long_para], min_words=130, target_max=170, hard_max=200, tail_max=220)
    assert len(chunks) >= 2
    assert chunks[0]["word_count"] <= 220


def test_api_lessons_and_d2r_no_reference_answer():
    init_db()
    seed_sample_data()
    client = TestClient(app)

    resp = client.get("/api/lessons")
    assert resp.status_code == 200
    lessons = resp.json()
    assert len(lessons) >= 2
    first = lessons[0]
    assert "hidden_reference" not in first
    assert len(first["vocab_hints"]) >= 3
    assert len(first["grammar_hints"]) >= 2

    # Round 1 Diagnose (offline fallback)
    r1 = client.post(
        f"/api/lessons/{first['id']}/diagnose",
        json={"user_translation": "On Monday morning, I decided to leave home earlier to walk through a small alley."},
    )
    assert r1.status_code == 200
    r1_data = r1.json()
    assert "errors" in r1_data
    assert "hidden_reference" not in r1_data

    # Round 2 Revise (offline fallback)
    r2 = client.post(
        f"/api/lessons/{first['id']}/revise",
        json={
            "user_translation": (
                "On Monday morning, I decided to leave home fifteen minutes earlier than usual to walk through a quiet alley "
                "instead of squeezing through heavy boulevard traffic."
            )
        },
    )
    assert r2.status_code == 200
    r2_data = r2.json()
    assert "score" in r2_data
    assert "anki_cards" in r2_data
    assert r2_data.get("native_polish")
    assert r2_data.get("reference_translation")


def test_rss_sources_crud():
    init_db()
    seed_sample_data()
    client = TestClient(app)

    list_resp = client.get("/api/rss/sources")
    assert list_resp.status_code == 200
    sources = list_resp.json()
    assert len(sources) >= 5

    # Create a custom source
    create_resp = client.post(
        "/api/rss/sources",
        json={
            "name": "Test Conversational Blog",
            "url": "https://example.com/test-feed.rss",
            "description": "Test RSS feed",
            "category": "Giao tiếp / Test",
            "auto_fetch": True,
        },
    )
    assert create_resp.status_code == 200
    created = create_resp.json()
    assert created["auto_fetch"] is True

    # Toggle auto_fetch off
    patch_resp = client.patch(f"/api/rss/sources/{created['id']}", json={"auto_fetch": False})
    assert patch_resp.status_code == 200
    assert patch_resp.json()["auto_fetch"] is False

    # Delete custom source
    del_resp = client.delete(f"/api/rss/sources/{created['id']}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True


def test_streak_endpoints():
    init_db()
    seed_sample_data()
    client = TestClient(app)

    checkin_resp = client.post("/api/streak/checkin", json={})
    assert checkin_resp.status_code == 200
    data = checkin_resp.json()
    assert data["studied_today"] is True
    assert data["current_streak"] >= 1
    assert data["total_days"] >= 1

    get_resp = client.get("/api/streak")
    assert get_resp.status_code == 200
    assert get_resp.json()["today"] in get_resp.json()["studied_dates"]


def test_quick_flashcard_and_analytics():
    init_db()
    seed_sample_data()
    client = TestClient(app)

    lessons = client.get("/api/lessons").json()
    lesson_id = lessons[0]["id"]

    fc_resp = client.post(
        "/api/flashcards",
        json={
            "lesson_id": lesson_id,
            "front_vi": "cảm giác nhẹ nhõm",
            "back_en": "feel a weight lift off my mind",
            "note": "Cụm giao tiếp tự nhiên",
        },
    )
    assert fc_resp.status_code == 200
    assert fc_resp.json()["back_en"] == "feel a weight lift off my mind"

    # Duplicate flashcard (case-insensitive) should return existing card with already_exists=True
    fc_dup = client.post(
        "/api/flashcards",
        json={
            "lesson_id": lesson_id,
            "front_vi": "nhẹ nhõm",
            "back_en": "Feel A Weight Lift Off My Mind",
            "note": "",
        },
    )
    assert fc_dup.status_code == 200
    assert fc_dup.json()["already_exists"] is True
    assert fc_dup.json()["id"] == fc_resp.json()["id"]

    # Round 1 Diagnose (single sentence mode)
    r1_sent = client.post(
        f"/api/lessons/{lesson_id}/diagnose",
        json={
            "user_translation": "This morning I left home fifteen minutes early.",
            "target_sentence": "Sáng nay mình thử ra khỏi nhà sớm hơn mọi hôm tầm mười lăm phút.",
        },
    )
    assert r1_sent.status_code == 200
    assert "errors" in r1_sent.json()

    lesson_detail = client.get(f"/api/lessons/{lesson_id}").json()
    assert any(
        a.get("target_sentence") == "Sáng nay mình thử ra khỏi nhà sớm hơn mọi hôm tầm mười lăm phút."
        for a in lesson_detail["attempts"]
    )

    an_resp = client.get("/api/analytics")
    assert an_resp.status_code == 200
    an_data = an_resp.json()
    assert "error_breakdown" in an_data
    assert "score_history" in an_data
    assert "recent_errors" in an_data
    assert an_data["total_flashcards"] >= 1


