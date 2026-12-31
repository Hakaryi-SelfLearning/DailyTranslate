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


def test_duplicate_title_numbering_and_cover_key():
    from services.cover_service import compute_cover_key, extract_base_title_and_part

    init_db()
    client = TestClient(app)

    base, part = extract_base_title_and_part("Nhật ký buổi sáng (Phần 3)")
    assert base == "Nhật ký buổi sáng"
    assert part == 3
    assert compute_cover_key("Nhật ký buổi sáng") == compute_cover_key("  nhật ký buổi sáng ")

    # Ingest first book with unique title
    unique_title = "Cuốn Sách Test Trùng Tên"
    r1 = client.post(
        "/api/ingest/text",
        json={
            "title": unique_title,
            "raw_text": "Hôm nay trời rất đẹp và tôi đi dạo quanh công viên gần nhà.",
            "auto_scaffold": False,
        },
    )
    assert r1.status_code == 200
    id1 = r1.json()["lesson_ids"][0]

    # Ingest second book with the exact same title
    r2 = client.post(
        "/api/ingest/text",
        json={
            "title": unique_title,
            "raw_text": "Buổi chiều tôi ngồi đọc tiếp chương hai bên tách trà ấm.",
            "auto_scaffold": False,
        },
    )
    assert r2.status_code == 200
    id2 = r2.json()["lesson_ids"][0]

    l1 = client.get(f"/api/lessons/{id1}").json()
    l2 = client.get(f"/api/lessons/{id2}").json()
    assert l1["title"] == f"{unique_title} (Phần 1)"
    assert l2["title"] == f"{unique_title} (Phần 2)"
    assert l1["part_number"] == 1
    assert l2["part_number"] == 2
    assert l1["cover_key"] == l2["cover_key"]

    # Cleanup
    client.delete(f"/api/lessons/{id1}")
    client.delete(f"/api/lessons/{id2}")


def test_cover_endpoint_validation():
    client = TestClient(app)
    bad = client.get("/api/covers/not-a-valid-hash.png")
    assert bad.status_code == 400
    missing = client.get("/api/covers/0123456789abcdef.png")
    assert missing.status_code == 404


def test_user_isolation_and_secret_settings_privacy():
    from database import get_connection
    from main import get_current_user

    init_db()
    client = TestClient(app)

    # Set a global default api_key directly in settings table and verify GET /api/settings hides it
    conn = get_connection()
    prev_row = conn.execute("SELECT value FROM settings WHERE key = 'api_key'").fetchone()
    prev_api_key = prev_row["value"] if prev_row else ""
    try:
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('api_key', 'SECRET_SERVER_GEMINI_KEY') "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        )
        conn.commit()
    finally:
        conn.close()

    try:
        # Guest request should not see SECRET_SERVER_GEMINI_KEY
        guest_settings = client.get("/api/settings").json()
        assert guest_settings["api_key"] == ""
        assert client.get("/api/auth/me").json()["user"] is None

        # Authenticated user A vs user B data isolation
        app.dependency_overrides[get_current_user] = lambda: {
            "id": "test-user-a",
            "email": "a@example.com",
            "full_name": "User A",
        }
        try:
            assert client.get("/api/auth/me").json()["user"]["id"] == "test-user-a"
            created = client.post(
                "/api/ingest/text",
                json={
                    "title": "Bài riêng của User A",
                    "raw_text": "Đây là đoạn văn bản thử nghiệm riêng tư của người dùng A.",
                    "auto_scaffold": False,
                },
            )
            assert created.status_code == 200
            lesson_a_id = created.json()["lesson_ids"][0]
            assert any(l["id"] == lesson_a_id for l in client.get("/api/lessons").json())

            # Switch to User B
            app.dependency_overrides[get_current_user] = lambda: {
                "id": "test-user-b",
                "email": "b@example.com",
                "full_name": "User B",
            }
            assert not any(l["id"] == lesson_a_id for l in client.get("/api/lessons").json())
            assert client.get(f"/api/lessons/{lesson_a_id}").status_code == 404

            # Switch back to User A and cleanup
            app.dependency_overrides[get_current_user] = lambda: {
                "id": "test-user-a",
                "email": "a@example.com",
                "full_name": "User A",
            }
            assert client.delete(f"/api/lessons/{lesson_a_id}").status_code == 200
        finally:
            app.dependency_overrides.clear()
    finally:
        conn = get_connection()
        try:
            conn.execute(
                "INSERT INTO settings (key, value) VALUES ('api_key', ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (prev_api_key,),
            )
            conn.commit()
        finally:
            conn.close()


def test_local_user_login_and_session():
    from database import get_connection
    from services.auth_service import upsert_local_user

    init_db()
    conn = get_connection()
    try:
        upsert_local_user(
            conn,
            "test-local-user",
            "localtester",
            "test.secret.pw",
            full_name="Local Tester",
            email="localtester@example.com",
        )
        conn.commit()
    finally:
        conn.close()

    client = TestClient(app)
    bad = client.post(
        "/api/auth/login",
        json={"email": "localtester", "password": "wrong"},
    )
    assert bad.status_code == 401

    ok = client.post(
        "/api/auth/login",
        json={"email": "localtester", "password": "test.secret.pw"},
    )
    assert ok.status_code == 200
    data = ok.json()
    assert data["user"]["id"] == "test-local-user"
    token = data["access_token"]
    assert token.startswith("dtloc_")

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["user"]["id"] == "test-local-user"

    conn = get_connection()
    try:
        conn.execute("DELETE FROM local_users WHERE id = 'test-local-user'")
        conn.commit()
    finally:
        conn.close()


def test_bootstrap_admin_from_env_and_seed_snapshot(tmp_path, monkeypatch):
    from database import get_connection, seed_admin_from_file
    from services.auth_service import bootstrap_admin_from_env, login_local_user

    db_file = str(tmp_path / "render_fresh.db")
    init_db(db_file)
    seed_sample_data(db_file)

    monkeypatch.setenv("ADMIN_USERNAME", "envadmin")
    monkeypatch.setenv("ADMIN_PASSWORD", "env.secret.pass")
    monkeypatch.setenv("ADMIN_EMAIL", "envadmin@example.com")
    monkeypatch.setenv("ADMIN_FULL_NAME", "Env Admin")

    conn = get_connection(db_file)
    try:
        assert bootstrap_admin_from_env(conn) is True
        res = login_local_user(conn, "envadmin", "env.secret.pass")
        assert res is not None
        assert res["user"]["id"] == "local-admin"
        assert res["user"]["email"] == "envadmin@example.com"
    finally:
        conn.close()

    # First seed imports the bundled snapshot; second call is a no-op (idempotent)
    assert seed_admin_from_file(db_path=db_file, user_id="local-admin") is True
    assert seed_admin_from_file(db_path=db_file, user_id="local-admin") is False

    conn = get_connection(db_file)
    try:
        admin_articles = conn.execute(
            "SELECT COUNT(*) FROM articles WHERE user_id = 'local-admin'"
        ).fetchone()[0]
        guest_articles = conn.execute(
            "SELECT COUNT(*) FROM articles WHERE user_id = ''"
        ).fetchone()[0]
        admin_attempts = conn.execute(
            """
            SELECT COUNT(*) FROM attempts a
            JOIN lessons l ON l.id = a.lesson_id
            JOIN articles ar ON ar.id = l.article_id
            WHERE ar.user_id = 'local-admin'
            """
        ).fetchone()[0]
        assert admin_articles == 24
        assert admin_attempts == 47
        assert guest_articles == 2
    finally:
        conn.close()


def test_local_refresh_token_survives_session_wipe(monkeypatch):
    from database import get_connection
    from main import app
    from services.auth_service import upsert_local_user

    monkeypatch.setenv("ADMIN_PASSWORD", "refresh.test.pass")
    client = TestClient(app)
    conn = get_connection()
    try:
        upsert_local_user(
            conn,
            user_id="test-refresh-user",
            username="refreshtest",
            password="refresh.test.pass",
            full_name="Refresh Test",
            email="refreshtest@example.com",
            role="admin",
        )
        conn.commit()
    finally:
        conn.close()

    try:
        login_resp = client.post(
            "/api/auth/login",
            json={"email": "refreshtest", "password": "refresh.test.pass"},
        )
        assert login_resp.status_code == 200
        login_data = login_resp.json()
        refresh_token = login_data.get("refresh_token") or ""
        assert refresh_token.startswith("dtref_")

        # Simulate Render restart wiping ephemeral local_sessions
        conn = get_connection()
        try:
            conn.execute("DELETE FROM local_sessions WHERE user_id = 'test-refresh-user'")
            conn.commit()
        finally:
            conn.close()

        # Old access token should now fail
        old_me = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {login_data['access_token']}"},
        )
        assert old_me.status_code == 401

        # Refresh token should issue a fresh valid access token
        refresh_resp = client.post(
            "/api/auth/refresh",
            json={"refresh_token": refresh_token},
        )
        assert refresh_resp.status_code == 200
        refreshed = refresh_resp.json()
        assert refreshed["access_token"].startswith("dtloc_")
        assert refreshed["refresh_token"].startswith("dtref_")

        new_me = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {refreshed['access_token']}"},
        )
        assert new_me.status_code == 200
        assert new_me.json()["user"]["id"] == "test-refresh-user"
    finally:
        conn = get_connection()
        try:
            conn.execute("DELETE FROM local_users WHERE id = 'test-refresh-user'")
            conn.commit()
        finally:
            conn.close()


def test_hydrate_attempts_from_supabase_restores_and_deduplicates(tmp_path, monkeypatch):
    import asyncio
    import main as main_mod
    from database import get_connection

    db_file = str(tmp_path / "hydrate.db")
    init_db(db_file)

    conn = get_connection(db_file)
    try:
        art_cur = conn.execute(
            """
            INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, created_at)
            VALUES ('local-admin', 'Bài test Phần 5', 'Sách', '', 'Tác giả', 'Câu một. Câu hai.', 4, '2026-12-20T00:00:00+00:00')
            """
        )
        lesson_cur = conn.execute(
            """
            INSERT INTO lessons (article_id, topic_domain, topic_register, status, created_at)
            VALUES (?, 'Đời sống', 'reflective', 'new', '2026-12-20T00:00:00+00:00')
            """,
            (art_cur.lastrowid,),
        )
        lesson_id = lesson_cur.lastrowid
        conn.commit()

        async def fake_fetch(url, key, user_id):
            return [
                {
                    "id": "abc123",
                    "lesson_title": "Bài test Phần 5",
                    "round": 2,
                    "user_translation": "Sentence one.",
                    "mqm_errors_json": "[]",
                    "score_summary_json": '{"accuracy_score": 90, "fluency_score": 88}',
                    "native_polish": "Sentence one.",
                    "reference_translation": "Sentence one.",
                    "target_sentence": "Câu một.",
                    "created_at": "2026-12-22T09:00:00+00:00",
                }
            ]

        monkeypatch.setattr(main_mod, "fetch_attempts_from_supabase", fake_fetch)
        main_mod._ATTEMPTS_SYNCED_USERS.discard("local-admin")

        asyncio.run(main_mod._hydrate_attempts_from_supabase(conn, "local-admin"))
        # Force a second hydration run to confirm deduplication
        main_mod._ATTEMPTS_SYNCED_USERS.discard("local-admin")
        asyncio.run(main_mod._hydrate_attempts_from_supabase(conn, "local-admin"))

        count = conn.execute(
            "SELECT COUNT(*) FROM attempts WHERE lesson_id = ?", (lesson_id,)
        ).fetchone()[0]
        status = conn.execute(
            "SELECT status FROM lessons WHERE id = ?", (lesson_id,)
        ).fetchone()[0]
        assert count == 1
        assert status == "completed"
    finally:
        main_mod._ATTEMPTS_SYNCED_USERS.discard("local-admin")
        conn.close()


def test_speaking_session_evaluates_every_3_turns(monkeypatch):
    import main as main_mod
    from database import get_connection
    import services.llm_service as llm_mod

    # Force offline speaking helpers and disable remote Supabase calls for deterministic test
    async def no_remote_fetch(url, key, user_id):
        return []

    async def no_remote_upsert(*args, **kwargs):
        return False

    async def no_remote_delete(*args, **kwargs):
        return False

    monkeypatch.setattr(main_mod, "fetch_speaking_sessions_from_supabase", no_remote_fetch)
    monkeypatch.setattr(main_mod, "upsert_speaking_session_to_supabase", no_remote_upsert)
    monkeypatch.setattr(main_mod, "delete_speaking_session_from_supabase", no_remote_delete)
    monkeypatch.setattr(main_mod, "upsert_study_log_to_supabase", no_remote_upsert)
    monkeypatch.setattr(
        main_mod,
        "_get_settings_dict",
        lambda conn, uid="": {"api_key": "", "supabase_url": "", "supabase_key": ""},
    )

    client = TestClient(main_mod.app)
    sid = None
    try:
        start_resp = client.post(
            "/api/speaking/start",
            json={"topic": "Du lịch & Ẩm thực", "level": "A2-B1"},
        )
        assert start_resp.status_code == 200
        session = start_resp.json()
        sid = session["id"]
        assert session["turns_count"] == 0
        assert len(session["messages"]) == 1

        # Turns 1 & 2 should NOT trigger evaluation yet
        r1 = client.post(
            "/api/speaking/turn",
            json={"session_id": sid, "user_message": "I love traveling to Da Nang."},
        )
        assert r1.status_code == 200
        assert r1.json()["evaluation"] is None
        assert r1.json()["session"]["turns_count"] == 1

        r2 = client.post(
            "/api/speaking/turn",
            json={"session_id": sid, "user_message": "The food there is very delicious."},
        )
        assert r2.status_code == 200
        assert r2.json()["evaluation"] is None
        assert r2.json()["session"]["turns_count"] == 2

        # Turn 3 MUST trigger evaluation automatically
        r3 = client.post(
            "/api/speaking/turn",
            json={"session_id": sid, "user_message": "I want to visit the beach next summer."},
        )
        assert r3.status_code == 200
        ev = r3.json()["evaluation"]
        assert ev is not None
        assert ev["after_turn"] == 3
        assert len(ev["sentence_feedback"]) == 3
        assert r3.json()["session"]["turns_count"] == 3
        assert len(r3.json()["session"]["evaluations"]) == 1

        # Session appears in history list
        list_resp = client.get("/api/speaking/sessions")
        assert list_resp.status_code == 200
        assert any(s["id"] == sid for s in list_resp.json())
    finally:
        if sid:
            conn = get_connection()
            try:
                conn.execute("DELETE FROM speaking_sessions WHERE id = ?", (sid,))
                conn.commit()
            finally:
                conn.close()
        _ = llm_mod


def test_speaking_session_supports_custom_eval_interval_5(monkeypatch):
    import main as main_mod
    from database import get_connection

    async def no_remote_fetch(url, key, user_id):
        return []

    async def no_remote_upsert(*args, **kwargs):
        return False

    monkeypatch.setattr(main_mod, "fetch_speaking_sessions_from_supabase", no_remote_fetch)
    monkeypatch.setattr(main_mod, "upsert_speaking_session_to_supabase", no_remote_upsert)
    monkeypatch.setattr(main_mod, "upsert_study_log_to_supabase", no_remote_upsert)
    monkeypatch.setattr(
        main_mod,
        "_get_settings_dict",
        lambda conn, uid="": {"api_key": "", "supabase_url": "", "supabase_key": ""},
    )

    client = TestClient(main_mod.app)
    sid = None
    try:
        start_resp = client.post(
            "/api/speaking/start",
            json={"topic": "Tán gẫu tự do", "level": "B2", "eval_interval": 5},
        )
        assert start_resp.status_code == 200
        session = start_resp.json()
        sid = session["id"]
        assert session["eval_interval"] == 5

        for idx in range(1, 5):
            r = client.post(
                "/api/speaking/turn",
                json={"session_id": sid, "user_message": f"Sample sentence number {idx}."},
            )
            assert r.status_code == 200
            assert r.json()["evaluation"] is None
            assert r.json()["session"]["turns_count"] == idx

        r5 = client.post(
            "/api/speaking/turn",
            json={"session_id": sid, "user_message": "Final sentence number 5."},
        )
        assert r5.status_code == 200
        ev = r5.json()["evaluation"]
        assert ev is not None
        assert ev["after_turn"] == 5
        assert ev["batch_size"] == 5
        assert len(ev["sentence_feedback"]) == 5
        assert r5.json()["session"]["eval_interval"] == 5
    finally:
        if sid:
            conn = get_connection()
            try:
                conn.execute("DELETE FROM speaking_sessions WHERE id = ?", (sid,))
                conn.commit()
            finally:
                conn.close()


def test_group1_known_vocab_scaffolding_filter(tmp_path, monkeypatch):
    import asyncio
    from main import app
    from database import get_connection, init_db
    from services.llm_service import generate_scaffolding

    db_file = str(tmp_path / "group1_kv.db")
    init_db(db_file)
    monkeypatch.setattr("database.DB_PATH", db_file)

    client = TestClient(app)
    add_res = client.post(
        "/api/known-vocab",
        json={"term_en": "daily rhythm / everyday routine", "vi_phrase": "nhịp sống hằng ngày"},
    )
    assert add_res.status_code == 200
    kv_id = add_res.json()["id"]

    listed = client.get("/api/known-vocab")
    assert listed.status_code == 200
    assert any(item["term_en"] == "daily rhythm / everyday routine" for item in listed.json())

    # Scaffolding offline mode filters out known terms
    scaffold = asyncio.run(
        generate_scaffolding(
            "Mỗi ngày tôi đều dành thời gian cho nhịp sống hằng ngày.",
            {"api_key": ""},
            known_terms=["daily rhythm / everyday routine"],
        )
    )
    en_suggestions = [h["en_suggestion"].lower() for h in scaffold["vocab_hints"]]
    assert "daily rhythm / everyday routine" not in en_suggestions

    del_res = client.delete(f"/api/known-vocab/{kv_id}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True


def test_group1_independence_reflections_error_map_drills_retranslation(tmp_path, monkeypatch):
    from datetime import datetime, timedelta, timezone
    from main import app
    from database import get_connection, init_db, seed_sample_data

    db_file = str(tmp_path / "group1_full.db")
    init_db(db_file)
    seed_sample_data(db_file)
    monkeypatch.setattr("database.DB_PATH", db_file)

    client = TestClient(app)
    lessons = client.get("/api/lessons").json()
    assert len(lessons) >= 1
    lesson_id = lessons[0]["id"]

    # Round 1 diagnose (offline) triggers Major error because draft is very short
    r1 = client.post(
        f"/api/lessons/{lesson_id}/diagnose",
        json={"user_translation": "Short draft.", "target_sentence": "Hôm nay trời rất đẹp."},
    )
    assert r1.status_code == 200
    assert len(r1.json()["errors"]) >= 1

    # Round 2 revise saves independence_score & revealed_hints_count
    r2 = client.post(
        f"/api/lessons/{lesson_id}/revise",
        json={
            "user_translation": "Today the weather is really nice and peaceful.",
            "target_sentence": "Hôm nay trời rất đẹp.",
            "revealed_hints_count": 2,
            "total_hints_count": 4,
            "scaffolding_level": "full",
        },
    )
    assert r2.status_code == 200
    r2_data = r2.json()
    assert r2_data["independence_score"] == 65  # 100 - (2/4)*70
    assert r2_data["revealed_hints_count"] == 2
    assert isinstance(r2_data["attempt_id"], int)

    # Micro-Reflection save & verify in /api/analytics
    refl = client.post(
        f"/api/lessons/{lesson_id}/reflections",
        json={
            "attempt_id": r2_data["attempt_id"],
            "selected_errors": ["Giới từ & mạo từ (a/an/the)"],
            "note": "Lần sau chú ý mạo từ trước danh từ đếm được.",
        },
    )
    assert refl.status_code == 200
    refl_list = client.get(f"/api/lessons/{lesson_id}/reflections")
    assert refl_list.status_code == 200
    assert len(refl_list.json()) == 1

    # Error pattern analysis & caching
    ep = client.post("/api/analytics/error-patterns")
    assert ep.status_code == 200
    ep_data = ep.json()
    assert len(ep_data["patterns"]) >= 1

    analytics = client.get("/api/analytics").json()
    assert analytics["cached_error_patterns"] is not None
    assert len(analytics["recent_reflections"]) == 1
    assert analytics["adaptive_scaffolding"]["avg_independence"] == 65

    # Targeted drill generate & grade
    drill = client.post("/api/drills/generate", json={"count": 4})
    assert drill.status_code == 200
    items = drill.json()["items"]
    assert len(items) == 4

    graded = client.post(
        "/api/drills/grade",
        json={
            "items": [
                {
                    "vi_sentence": it["vi_sentence"],
                    "user_translation": "This morning I woke up early to walk through the quiet park.",
                    "target_pattern": it["target_pattern"],
                }
                for it in items
            ]
        },
    )
    assert graded.status_code == 200
    assert len(graded.json()["results"]) == 4
    assert 0 <= graded.json()["overall_score"] <= 100

    # Delayed re-translation queue lifecycle: 0 -> 1 -> 2 -> completed
    conn = get_connection(db_file)
    try:
        past_iso = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO retranslation_queue (
                user_id, lesson_id, lesson_title, source_vi,
                original_translation, original_native_polish, original_errors_json,
                stage, due_at, completed, created_at, updated_at
            ) VALUES ('', ?, 'Bài Test', 'Tôi muốn dành thời gian cho gia đình.', 'I want give time family.', 'I want to set aside time for my family.', '[]', 0, ?, 0, ?, ?)
            """,
            (lesson_id, past_iso, now_iso, now_iso),
        )
        conn.commit()
    finally:
        conn.close()

    due = client.get("/api/retranslation/due").json()
    assert due["due_count"] == 1
    rt_id = due["items"][0]["id"]

    # Stage 0 -> 1
    s1 = client.post(
        f"/api/retranslation/{rt_id}/submit",
        json={"user_translation": "I want to set aside time for my family."},
    ).json()
    assert s1["passed"] is True
    assert s1["new_stage"] == 1
    assert s1["completed"] is False

    # Stage 1 -> 2
    s2 = client.post(
        f"/api/retranslation/{rt_id}/submit",
        json={"user_translation": "I want to carve out time for my family."},
    ).json()
    assert s2["new_stage"] == 2
    assert s2["completed"] is False

    # Stage 2 -> completed
    s3 = client.post(
        f"/api/retranslation/{rt_id}/submit",
        json={"user_translation": "I want to set aside quality time for my family."},
    ).json()
    assert s3["new_stage"] == 3
    assert s3["completed"] is True
    assert s3["next_due_at"] is None


def test_flashcard_supabase_upsert_hydrate_and_delete(tmp_path, monkeypatch):
    import main as main_mod
    from database import get_connection, init_db, seed_sample_data

    db_file = str(tmp_path / "fc_sync.db")
    init_db(db_file)
    seed_sample_data(db_file)
    monkeypatch.setattr("database.DB_PATH", db_file)

    fake_remote: dict[str, dict] = {}
    deleted_terms: list[str] = []

    async def fake_upsert(
        supabase_url,
        supabase_key,
        user_id,
        lesson_title,
        front_vi,
        back_en,
        pos,
        note,
        anki_synced,
        created_at,
    ):
        fake_remote[back_en.strip().lower()] = {
            "id": f"sync-{len(fake_remote) + 1}",
            "lesson_title": lesson_title,
            "front_vi": front_vi,
            "back_en": back_en,
            "pos": pos,
            "note": note,
            "anki_synced": anki_synced,
            "created_at": created_at,
        }
        return True

    async def fake_fetch(supabase_url, supabase_key, user_id):
        return list(fake_remote.values())

    async def fake_delete(supabase_url, supabase_key, user_id, back_en):
        deleted_terms.append(back_en.strip().lower())
        fake_remote.pop(back_en.strip().lower(), None)
        return True

    monkeypatch.setattr(main_mod, "upsert_flashcard_to_supabase", fake_upsert)
    monkeypatch.setattr(main_mod, "fetch_flashcards_from_supabase", fake_fetch)
    monkeypatch.setattr(main_mod, "delete_flashcard_from_supabase", fake_delete)
    main_mod._FLASHCARDS_SYNCED_USERS.clear()

    client = TestClient(main_mod.app)
    lessons = client.get("/api/lessons").json()
    lesson_id = lessons[0]["id"]

    # 1. Create flashcard -> automatically persisted to Supabase mock
    created = client.post(
        "/api/flashcards",
        json={
            "lesson_id": lesson_id,
            "front_vi": "sắp xếp thời gian",
            "back_en": "carve out time",
            "pos": "cụm động từ",
            "note": "Try to carve out time for yourself.",
        },
    )
    assert created.status_code == 200
    assert "carve out time" in fake_remote

    # 2. Simulate Render restart wiping SQLite + in-memory hydration cache
    conn = get_connection(db_file)
    try:
        conn.execute("DELETE FROM flashcards")
        conn.commit()
    finally:
        conn.close()
    main_mod._FLASHCARDS_SYNCED_USERS.clear()

    # 3. GET /api/flashcards automatically hydrates missing card from Supabase
    listed = client.get("/api/flashcards")
    assert listed.status_code == 200
    cards = listed.json()
    assert any(c["back_en"] == "carve out time" for c in cards)
    restored_id = next(c["id"] for c in cards if c["back_en"] == "carve out time")

    # 4. Deleting the card also deletes it from Supabase
    del_res = client.delete(f"/api/flashcards/{restored_id}")
    assert del_res.status_code == 200
    assert "carve out time" in deleted_terms
    assert "carve out time" not in fake_remote


def test_guest_id_isolation_and_auto_seed(tmp_path, monkeypatch):
    import main as main_mod
    from database import init_db

    db_file = str(tmp_path / "guest_iso.db")
    init_db(db_file)
    monkeypatch.setattr("database.DB_PATH", db_file)

    client = TestClient(main_mod.app)
    g1 = {"X-Guest-Id": "guest_alice_123456"}
    g2 = {"X-Guest-Id": "guest_bob_987654"}

    # Auto-seeded sample lessons for each guest independently
    l1 = client.get("/api/lessons", headers=g1).json()
    l2 = client.get("/api/lessons", headers=g2).json()
    assert len(l1) >= 2
    assert len(l2) >= 2
    assert {x["id"] for x in l1}.isdisjoint({x["id"] for x in l2})

    # Guest 1 creates a flashcard and a speaking session
    c1 = client.post(
        "/api/flashcards",
        headers=g1,
        json={"front_vi": "tập trung", "back_en": "lock in focus", "pos": "cụm từ", "note": ""},
    )
    assert c1.status_code == 200
    s1 = client.post(
        "/api/speaking/start",
        headers=g1,
        json={"topic": "Tán gẫu tự do", "level": "A2-B1", "eval_interval": 3},
    )
    assert s1.status_code == 200

    # Guest 2 MUST NOT see Guest 1's flashcards or speaking sessions
    assert client.get("/api/flashcards", headers=g2).json() == []
    assert client.get("/api/speaking/sessions", headers=g2).json() == []
    assert len(client.get("/api/flashcards", headers=g1).json()) == 1
    assert len(client.get("/api/speaking/sessions", headers=g1).json()) == 1


def test_non_admin_without_personal_supabase_skips_shared_push(tmp_path, monkeypatch):
    import main as main_mod
    from database import get_connection, init_db
    from services.auth_service import upsert_local_user

    db_file = str(tmp_path / "supa_guard.db")
    init_db(db_file)
    monkeypatch.setattr("database.DB_PATH", db_file)
    monkeypatch.setenv("SUPABASE_URL", "https://shared-admin.supabase.co")
    monkeypatch.setenv("SUPABASE_KEY", "sb_shared_secret")

    pushed = {"called": False}

    async def fake_push(url, key, decks):
        pushed["called"] = True
        return {"decks_synced": len(decks), "cards_synced": 1}

    monkeypatch.setattr(main_mod, "push_decks_to_supabase", fake_push)

    conn = get_connection(db_file)
    try:
        upsert_local_user(
            conn,
            user_id="regular-user-123",
            username="reguser",
            password="RegUser#2026!",
            full_name="Regular User",
            email="reguser@gmail.com",
            role="user",
        )
        conn.commit()
    finally:
        conn.close()

    client = TestClient(main_mod.app)
    login = client.post(
        "/api/auth/login",
        json={"email": "reguser", "password": "RegUser#2026!"},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    lessons = client.get("/api/lessons", headers=headers).json()
    assert len(lessons) >= 1
    client.post(
        "/api/flashcards",
        headers=headers,
        json={"lesson_id": lessons[0]["id"], "front_vi": "đều đặn", "back_en": "stay consistent"},
    )
    res = client.post("/api/flashcards/sync-supabase", headers=headers, json={})
    assert res.status_code == 200
    assert res.json()["supabase_synced"] is False
    assert pushed["called"] is False


def test_invalid_email_error_localized_vietnamese():
    import httpx
    from services.auth_service import _map_supabase_error

    resp = httpx.Response(
        400,
        json={"msg": 'Email address "dt.audit.311226.01@example.com" is invalid'},
    )
    mapped = _map_supabase_error(resp)
    assert "không hợp lệ" in mapped.lower()


def test_profile_and_achievements_unlock(tmp_path, monkeypatch):
    import main as main_mod
    from database import init_db, seed_sample_data

    db_file = str(tmp_path / "profile_ach.db")
    init_db(db_file)
    seed_sample_data(db_file)
    monkeypatch.setattr("database.DB_PATH", db_file)

    client = TestClient(main_mod.app)
    initial = client.get("/api/profile")
    assert initial.status_code == 200
    data = initial.json()
    assert data["total_achievements"] == 14
    assert data["unlocked_count"] == 0
    assert data["level_info"]["level"] == 1

    # Update custom profile fields
    upd = client.put(
        "/api/profile",
        json={
            "display_name": "Khang Learner",
            "bio": "Luyện dịch 15 phút mỗi sáng",
            "target_cefr": "C1",
            "daily_goal_minutes": 25,
            "avatar_emoji": "🚀",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["profile"]["display_name"] == "Khang Learner"
    assert upd.json()["profile"]["target_cefr"] == "C1"
    assert upd.json()["profile"]["daily_goal_minutes"] == 25
    assert upd.json()["profile"]["avatar_emoji"] == "🚀"

    # Complete 1 lesson & add 1 reflection -> unlock first_step + first_reflection
    lessons = client.get("/api/lessons").json()
    lid = lessons[0]["id"]
    r2 = client.post(
        f"/api/lessons/{lid}/revise",
        json={
            "user_translation": "This morning I walked quietly through the side alley to clear my mind.",
            "revealed_hints_count": 0,
            "total_hints_count": 3,
            "scaffolding_level": "full",
        },
    )
    assert r2.status_code == 200
    client.post(
        f"/api/lessons/{lid}/reflections",
        json={"selected_errors": ["Chọn từ tự nhiên hơn"], "note": "Cần giữ thì quá khứ nhất quán."},
    )

    after = client.get("/api/profile").json()
    unlocked_ids = {a["id"] for a in after["achievements"] if a["unlocked"]}
    assert "first_step" in unlocked_ids
    assert "first_reflection" in unlocked_ids
    assert "independent_mind" in unlocked_ids
    assert after["level_info"]["total_xp"] > 0
    assert len(after["newly_unlocked"]) >= 2










