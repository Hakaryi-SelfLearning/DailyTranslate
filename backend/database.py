import json
import os
import sqlite3
from datetime import datetime, timezone
from typing import Any

DB_PATH = os.environ.get("DB_PATH", os.path.join(os.path.dirname(__file__), "daily_translate.db"))


def get_connection(db_path: str | None = None) -> sqlite3.Connection:
    """Create a SQLite connection with row_factory enabled."""
    target = db_path or DB_PATH
    parent = os.path.dirname(target)
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(target, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: str | None = None) -> None:
    """Initialize SQLite schema without any hidden_reference or native_polish columns."""
    conn = get_connection(db_path)
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS articles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                source_name TEXT NOT NULL DEFAULT 'Tự nhập',
                source_url TEXT NOT NULL DEFAULT '',
                author TEXT NOT NULL DEFAULT 'Sưu tầm cá nhân',
                raw_text TEXT NOT NULL,
                word_count INTEGER NOT NULL,
                cover_key TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS lessons (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                article_id INTEGER NOT NULL,
                topic_domain TEXT NOT NULL DEFAULT '',
                topic_register TEXT NOT NULL DEFAULT 'reflective',
                vocab_hints_json TEXT NOT NULL DEFAULT '[]',
                grammar_hints_json TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL DEFAULT 'new',
                created_at TEXT NOT NULL,
                FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS attempts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lesson_id INTEGER NOT NULL,
                round INTEGER NOT NULL,
                user_translation TEXT NOT NULL,
                mqm_errors_json TEXT NOT NULL DEFAULT '[]',
                score_summary_json TEXT NOT NULL DEFAULT '{}',
                native_polish TEXT NOT NULL DEFAULT '',
                reference_translation TEXT NOT NULL DEFAULT '',
                target_sentence TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS flashcards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lesson_id INTEGER NOT NULL,
                front_vi TEXT NOT NULL,
                back_en TEXT NOT NULL,
                pos TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                anki_synced INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS rss_sources (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                url TEXT NOT NULL UNIQUE,
                description TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'Đời sống',
                auto_fetch INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS study_logs (
                study_date TEXT PRIMARY KEY,
                actions_count INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )
        default_settings = {
            "provider": "gemini",
            "step1_model": "gemini-3.1-flash-lite",
            "step2_model": "gemini-3.8-flash",
            "api_key": "",
            "anki_url": os.environ.get("ANKI_DEFAULT_URL", "http://127.0.0.1:8765"),
            "anki_deck": "DailyTranslate::FSRS",
            "supabase_url": "",
            "supabase_key": "",
        }
        for k, v in default_settings.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (k, v)
            )
        # Safe idempotent migrations for existing SQLite databases
        for col in ("native_polish", "reference_translation", "target_sentence"):
            try:
                conn.execute(f"ALTER TABLE attempts ADD COLUMN {col} TEXT NOT NULL DEFAULT ''")
            except sqlite3.OperationalError:
                pass
        try:
            conn.execute("ALTER TABLE flashcards ADD COLUMN pos TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError:
            pass
        try:
            conn.execute("ALTER TABLE articles ADD COLUMN cover_key TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError:
            pass
        try:
            conn.execute("ALTER TABLE articles ADD COLUMN user_id TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError:
            pass
        try:
            conn.execute("ALTER TABLE flashcards ADD COLUMN user_id TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError:
            pass

        rss_cols = [r["name"] for r in conn.execute("PRAGMA table_info(rss_sources)").fetchall()]
        if "user_id" not in rss_cols:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS rss_sources_new (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL DEFAULT '',
                    name TEXT NOT NULL,
                    url TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    category TEXT NOT NULL DEFAULT 'Đời sống',
                    auto_fetch INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    UNIQUE(user_id, url)
                );
                INSERT INTO rss_sources_new (id, user_id, name, url, description, category, auto_fetch, created_at)
                SELECT id, '', name, url, description, category, auto_fetch, created_at FROM rss_sources;
                DROP TABLE rss_sources;
                ALTER TABLE rss_sources_new RENAME TO rss_sources;
                """
            )

        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS user_study_logs (
                user_id TEXT NOT NULL DEFAULT '',
                study_date TEXT NOT NULL,
                actions_count INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (user_id, study_date)
            );
            CREATE TABLE IF NOT EXISTS user_settings (
                user_id TEXT NOT NULL,
                key TEXT NOT NULL,
                value TEXT NOT NULL,
                PRIMARY KEY (user_id, key)
            );
            CREATE TABLE IF NOT EXISTS local_users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                email TEXT NOT NULL DEFAULT '',
                full_name TEXT NOT NULL DEFAULT 'Admin',
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'admin',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS local_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES local_users(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS speaking_sessions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL DEFAULT '',
                topic TEXT NOT NULL,
                level TEXT NOT NULL DEFAULT 'A2-B1',
                eval_interval INTEGER NOT NULL DEFAULT 3,
                turns_count INTEGER NOT NULL DEFAULT 0,
                messages_json TEXT NOT NULL DEFAULT '[]',
                evaluations_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS known_vocab (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT '',
                term_en TEXT NOT NULL,
                vi_phrase TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE(user_id, term_en)
            );
            CREATE TABLE IF NOT EXISTS lesson_reflections (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT '',
                lesson_id INTEGER NOT NULL,
                attempt_id INTEGER,
                selected_errors_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS error_pattern_cache (
                user_id TEXT PRIMARY KEY,
                patterns_json TEXT NOT NULL DEFAULT '[]',
                summary_vi TEXT NOT NULL DEFAULT '',
                analyzed_error_count INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS retranslation_queue (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT '',
                lesson_id INTEGER NOT NULL,
                lesson_title TEXT NOT NULL DEFAULT '',
                source_vi TEXT NOT NULL,
                original_translation TEXT NOT NULL DEFAULT '',
                original_native_polish TEXT NOT NULL DEFAULT '',
                original_errors_json TEXT NOT NULL DEFAULT '[]',
                stage INTEGER NOT NULL DEFAULT 0,
                due_at TEXT NOT NULL,
                last_score INTEGER,
                last_attempt_text TEXT NOT NULL DEFAULT '',
                completed INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(user_id, lesson_id, source_vi)
            );
            CREATE TABLE IF NOT EXISTS user_profiles (
                user_id TEXT PRIMARY KEY,
                display_name TEXT NOT NULL DEFAULT '',
                bio TEXT NOT NULL DEFAULT '',
                target_cefr TEXT NOT NULL DEFAULT 'B2',
                daily_goal_minutes INTEGER NOT NULL DEFAULT 15,
                avatar_emoji TEXT NOT NULL DEFAULT '🎓',
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS user_achievements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT '',
                achievement_id TEXT NOT NULL,
                unlocked_at TEXT NOT NULL,
                UNIQUE(user_id, achievement_id)
            );
            """
        )
        attempt_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(attempts)").fetchall()
        }
        if "independence_score" not in attempt_cols:
            try:
                conn.execute("ALTER TABLE attempts ADD COLUMN independence_score INTEGER DEFAULT 100")
            except sqlite3.OperationalError:
                pass
        if "revealed_hints_count" not in attempt_cols:
            try:
                conn.execute(
                    "ALTER TABLE attempts ADD COLUMN revealed_hints_count INTEGER NOT NULL DEFAULT 0"
                )
            except sqlite3.OperationalError:
                pass
        spk_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(speaking_sessions)").fetchall()
        }
        if "eval_interval" not in spk_cols:
            conn.execute(
                "ALTER TABLE speaking_sessions ADD COLUMN eval_interval INTEGER NOT NULL DEFAULT 3"
            )
        usl_count = conn.execute("SELECT COUNT(*) FROM user_study_logs").fetchone()[0]
        if usl_count == 0:
            conn.execute(
                """
                INSERT OR IGNORE INTO user_study_logs (user_id, study_date, actions_count, updated_at)
                SELECT '', study_date, actions_count, updated_at FROM study_logs
                """
            )
        conn.commit()
    finally:
        conn.close()


DEFAULT_RSS_SOURCES = [
    {
        "name": "Vietcetera - Bạn Thân Bản Thân",
        "url": "https://vietcetera.com/rss/podcast/ban-than-ban-than.rss",
        "description": "Khẩu ngữ tự nhiên về tâm lý học, tình bạn và cuộc sống hằng ngày.",
        "category": "Giao tiếp / Văn nói",
        "auto_fetch": 1,
    },
    {
        "name": "VnExpress - Tâm sự",
        "url": "https://vnexpress.net/rss/tam-su.rss",
        "description": "Chuyện trò đời thường, chia sẻ cảm xúc và tình huống giao tiếp thật.",
        "category": "Giao tiếp / Đời thường",
        "auto_fetch": 1,
    },
    {
        "name": "Thanh Niên - Sống · Yêu · Ăn · Chơi",
        "url": "https://thanhnien.vn/rss/gioi-tre/song-yeu-an-choi.rss",
        "description": "Văn phong trẻ trung, gần gũi về ăn uống, hẹn hò và thói quen giới trẻ.",
        "category": "Giao tiếp / Giới trẻ",
        "auto_fetch": 1,
    },
    {
        "name": "Dân Trí - Nhịp sống trẻ",
        "url": "https://dantri.com.vn/rss/nhip-song-tre.rss",
        "description": "Câu chuyện sinh hoạt, góc nhìn đời thực và cách nói tự nhiên.",
        "category": "Giao tiếp / Giới trẻ",
        "auto_fetch": 1,
    },
    {
        "name": "Tuổi Trẻ - Nhịp sống trẻ",
        "url": "https://tuoitre.vn/rss/nhip-song-tre.rss",
        "description": "Tình huống giao tiếp thường nhật, học tập và trải nghiệm người trẻ.",
        "category": "Giao tiếp / Giới trẻ",
        "auto_fetch": 0,
    },
    {
        "name": "VnExpress - Thư giãn / Cười",
        "url": "https://vnexpress.net/rss/cuoi.rss",
        "description": "Mẫu chuyện ngắn hài hước, đối thoại đời thường dễ luyện dịch nhanh.",
        "category": "Giao tiếp / Hài hước",
        "auto_fetch": 0,
    },
    {
        "name": "Thanh Niên - Người sống quanh ta",
        "url": "https://thanhnien.vn/rss/doi-song/nguoi-song-quanh-ta.rss",
        "description": "Kể chuyện sinh hoạt, văn hóa đô thị và đời sống thường ngày.",
        "category": "Đời sống",
        "auto_fetch": 0,
    },
    {
        "name": "VnExpress - Gia đình & Đời sống",
        "url": "https://vnexpress.net/rss/gia-dinh.rss",
        "description": "Gia đình, lối sống và thói quen sinh hoạt.",
        "category": "Đời sống",
        "auto_fetch": 0,
    },
]


def seed_sample_data(db_path: str | None = None, user_id: str = "") -> None:
    """Seed ~150-word conversational Vietnamese lessons and curated RSS sources if empty for user_id."""
    conn = get_connection(db_path)
    try:
        now = datetime.now(timezone.utc).isoformat()

        rss_count = conn.execute(
            "SELECT COUNT(*) FROM rss_sources WHERE user_id = ?", (user_id,)
        ).fetchone()[0]
        if rss_count == 0:
            for src in DEFAULT_RSS_SOURCES:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO rss_sources (user_id, name, url, description, category, auto_fetch, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (user_id, src["name"], src["url"], src["description"], src["category"], src["auto_fetch"], now),
                )

        count = conn.execute(
            "SELECT COUNT(*) FROM articles WHERE user_id = ?", (user_id,)
        ).fetchone()[0]
        if count > 0:
            conn.commit()
            return

        samples: list[dict[str, Any]] = [
            {
                "title": "Đi làm sớm mười lăm phút và ly cà phê góc phố",
                "source_name": "Bài mẫu Giao tiếp",
                "source_url": "https://vnexpress.net/tam-su",
                "author": "Biên tập DailyTranslate (Mẫu ~150 từ)",
                "raw_text": (
                    "Sáng nay mình thử ra khỏi nhà sớm hơn mọi hôm tầm mười lăm phút để đi bộ qua con hẻm nhỏ "
                    "thay vì chen chúc ngoài đường lớn. Không còn cảnh kẹt xe hay tiếng còi inh ỏi, tự nhiên thấy "
                    "đầu óc nhẹ hẳn đi. Đi ngang quán cà phê quen ở góc phố, mùi cà phê mới rang thơm lừng làm "
                    "mình dừng lại mua một ly mang đi rồi mới tản bộ tiếp.\n\n"
                    "Hồi trước mình cứ tự hào chuyện lúc nào cũng bận rộn, làm một lúc mấy đầu việc. Nhưng nghĩ lại "
                    "thì tối nào về nhà cũng mệt nhoài, ăn cơm với gia đình mà mắt vẫn dán vào điện thoại. Thật ra "
                    "sống chậm lại một chút không phải là lười đi, mà là biết từ chối mấy cuộc hẹn xã giao không cần "
                    "thiết để giữ năng lượng cho những việc mình thật sự quan tâm."
                ),
                "word_count": 148,
                "topic_domain": "Giao tiếp & Thói quen hằng ngày",
                "topic_register": "casual",
                "vocab_hints": [
                    {
                        "vi_phrase": "chen chúc ngoài đường lớn",
                        "en_suggestion": "squeeze through heavy main-road traffic",
                        "pos": "verb phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "Trong văn nói, dùng 'heavy traffic' hoặc 'bumper-to-bumper traffic' tự nhiên hơn 'crowded road'.",
                        "example_en": "I walked through a side alley instead of squeezing through heavy main-road traffic.",
                    },
                    {
                        "vi_phrase": "đầu óc nhẹ hẳn đi",
                        "en_suggestion": "feel a weight lift off my mind / feel much lighter",
                        "pos": "idiomatic phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "Cụm giao tiếp tự nhiên diễn tả cảm giác giải tỏa căng thẳng.",
                        "example_en": "Without the honking horns, my mind immediately felt much lighter.",
                    },
                    {
                        "vi_phrase": "một ly mang đi",
                        "en_suggestion": "a coffee to go / a takeaway cup",
                        "pos": "noun phrase",
                        "cefr_sense": "B1",
                        "collocation_note": "Anh-Mỹ hay dùng 'to go', Anh-Anh hay dùng 'takeaway'.",
                        "example_en": "I stopped by to grab a coffee to go before heading to work.",
                    },
                    {
                        "vi_phrase": "mệt nhoài",
                        "en_suggestion": "completely drained / worn out",
                        "pos": "adjective phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "Trong giao tiếp tự nhiên, 'drained' hoặc 'worn out' nghe thật hơn 'very tired'.",
                        "example_en": "Every night I came home completely drained.",
                    },
                    {
                        "vi_phrase": "mắt vẫn dán vào điện thoại",
                        "en_suggestion": "still glued to my phone",
                        "pos": "adjective phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "Cụm cố định 'glued to the screen/phone' rất phổ biến trong văn nói.",
                        "example_en": "I was eating dinner with my family while my eyes were still glued to my phone.",
                    },
                    {
                        "vi_phrase": "cuộc hẹn xã giao không cần thiết",
                        "en_suggestion": "unnecessary social catch-ups / pointless obligations",
                        "pos": "noun phrase",
                        "cefr_sense": "C1",
                        "collocation_note": "'social catch-ups' dùng nhẹ nhàng, đúng chất trò chuyện.",
                        "example_en": "It is about turning down unnecessary social catch-ups.",
                    },
                ],
                "grammar_hints": [
                    {
                        "vi_trigger_sentence": "Không còn cảnh kẹt xe hay tiếng còi inh ỏi, tự nhiên thấy đầu óc nhẹ hẳn đi.",
                        "structure_frame": "Without [noun A] or [noun B], I immediately felt [adjective].",
                        "grammar_point": "Cụm giới từ mở đầu câu (Without...)",
                        "usage_tip": "Ngắn gọn, đúng nhịp văn nói tự nhiên khi kể lại cảm giác tức thì.",
                    },
                    {
                        "vi_trigger_sentence": "Thật ra sống chậm lại một chút không phải là lười đi, mà là biết từ chối...",
                        "structure_frame": "Actually, [V-ing] isn't about [V-ing A]; it's about knowing how to [V-inf B].",
                        "grammar_point": "Cấu trúc tương phản 'isn't about ...; it's about ...'",
                        "usage_tip": "Dùng dạng rút gọn 'isn't / it's' để giữ giọng văn trò chuyện gần gũi.",
                    },
                ],
            },
            {
                "title": "Lướt mạng buổi tối và chuyện so sánh bản thân",
                "source_name": "Bài mẫu Giao tiếp",
                "source_url": "https://vietcetera.com/vn/podcast",
                "author": "Biên tập DailyTranslate (Mẫu ~150 từ)",
                "raw_text": (
                    "Tối nào rảnh rỗi lướt mạng xã hội, mình cũng hay thấy bạn bè cùng tuổi khoe mới lên chức, "
                    "mua xe hay đi du lịch nước ngoài. Mới đầu mình chỉ định xem cho vui để lấy động lực thôi. "
                    "Ai ngờ càng xem càng thấy sốt ruột, tự nhiên quay ra nghi ngờ bản thân dù công việc hằng ngày "
                    "của mình vẫn đang chạy đều.\n\n"
                    "Sau này ngồi cà phê nói chuyện với mấy anh chị đi trước, mình mới ngộ ra mỗi người có một "
                    "tốc độ riêng. Mấy tấm hình lung linh trên mạng chỉ là khúc đẹp nhất người ta chọn đăng lên, "
                    "chứ đâu ai kể chuyện mất ngủ hay áp lực phía sau. Thay vì cứ nhìn sang người khác rồi tự áp lực, "
                    "dạo này mình tập để ý mấy tiến bộ nhỏ của bản thân mỗi tuần, thấy nhẹ nhõm hơn hẳn."
                ),
                "word_count": 152,
                "topic_domain": "Tâm lý & Trò chuyện bạn bè",
                "topic_register": "casual",
                "vocab_hints": [
                    {
                        "vi_phrase": "lướt mạng xã hội",
                        "en_suggestion": "scroll through social media",
                        "pos": "verb phrase",
                        "cefr_sense": "B1",
                        "collocation_note": "Dùng 'scroll through' thay cho 'surf'.",
                        "example_en": "Whenever I scroll through social media at night, I see friends posting milestones.",
                    },
                    {
                        "vi_phrase": "xem cho vui để lấy động lực",
                        "en_suggestion": "browse casually for a bit of motivation",
                        "pos": "verb phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "'browse casually' diễn tả ý xem chơi cho vui rất tự nhiên.",
                        "example_en": "At first, I only meant to browse casually for a bit of motivation.",
                    },
                    {
                        "vi_phrase": "thấy sốt ruột / nghi ngờ bản thân",
                        "en_suggestion": "feel restless / start doubting myself",
                        "pos": "verb phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "'doubt' đi trực tiếp với tân ngữ, không thêm 'about'.",
                        "example_en": "The more I scrolled, the more restless I felt, and I started doubting myself.",
                    },
                    {
                        "vi_phrase": "mới ngộ ra",
                        "en_suggestion": "it finally clicked for me / I came to realize",
                        "pos": "verb phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "'it clicked for me' cực kỳ tự nhiên trong khẩu ngữ khi nói về việc chợt hiểu ra.",
                        "example_en": "After chatting over coffee, it finally clicked for me that everyone moves at their own pace.",
                    },
                    {
                        "vi_phrase": "khúc đẹp nhất người ta chọn đăng lên",
                        "en_suggestion": "a curated highlight reel",
                        "pos": "noun phrase",
                        "cefr_sense": "C1",
                        "collocation_note": "'highlight reel' là cụm rất phổ biến khi nói về mạng xã hội.",
                        "example_en": "Those glossy photos are just a curated highlight reel.",
                    },
                    {
                        "vi_phrase": "nhẹ nhõm hơn hẳn",
                        "en_suggestion": "feel way more at ease / feel a lot more relieved",
                        "pos": "adjective phrase",
                        "cefr_sense": "B2",
                        "collocation_note": "'way more at ease' mang sắc thái trò chuyện thoải mái.",
                        "example_en": "Focusing on my own small weekly wins makes me feel way more at ease.",
                    },
                ],
                "grammar_hints": [
                    {
                        "vi_trigger_sentence": "Ai ngờ càng xem càng thấy sốt ruột, tự nhiên quay ra nghi ngờ bản thân...",
                        "structure_frame": "Unexpectedly, the more I [verb], the more [adjective] I felt, and I ended up [V-ing]...",
                        "grammar_point": "So sánh kép 'The more..., the more...' + 'end up V-ing'",
                        "usage_tip": "Kết hợp 'ended up + V-ing' diễn tả kết quả ngoài dự tính rất tự nhiên.",
                    },
                    {
                        "vi_trigger_sentence": "Thay vì cứ nhìn sang người khác rồi tự áp lực, dạo này mình tập để ý...",
                        "structure_frame": "Instead of [V-ing A] and [V-ing B], I've been trying to [V-inf C] lately.",
                        "grammar_point": "Hiện tại hoàn thành tiếp diễn 'I've been trying to... lately'",
                        "usage_tip": "Dùng thì hiện tại hoàn thành tiếp diễn để kể một thói quen mới bắt đầu gần đây.",
                    },
                ],
            },
        ]

        for item in samples:
            cur = conn.execute(
                """
                INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    item["title"],
                    item["source_name"],
                    item["source_url"],
                    item["author"],
                    item["raw_text"],
                    item["word_count"],
                    now,
                ),
            )
            article_id = cur.lastrowid
            conn.execute(
                """
                INSERT INTO lessons (article_id, topic_domain, topic_register, vocab_hints_json, grammar_hints_json, status, created_at)
                VALUES (?, ?, ?, ?, ?, 'new', ?)
                """,
                (
                    article_id,
                    item["topic_domain"],
                    item["topic_register"],
                    json.dumps(item["vocab_hints"], ensure_ascii=False),
                    json.dumps(item["grammar_hints"], ensure_ascii=False),
                    now,
                ),
            )
        conn.commit()
    finally:
        conn.close()


DEFAULT_ADMIN_SEED_PATH = os.path.join(
    os.path.dirname(__file__), "seed_data", "admin_seed.json"
)


def seed_admin_from_file(
    db_path: str | None = None,
    user_id: str = "local-admin",
    seed_path: str | None = None,
) -> bool:
    """Import bundled admin snapshot once when the admin account has no articles yet."""
    target_seed = (
        seed_path
        or os.environ.get("ADMIN_SEED_PATH", "").strip()
        or DEFAULT_ADMIN_SEED_PATH
    )
    if not target_seed or not os.path.isfile(target_seed):
        return False

    conn = get_connection(db_path)
    try:
        existing = conn.execute(
            "SELECT COUNT(*) FROM articles WHERE user_id = ?", (user_id,)
        ).fetchone()[0]
        if existing > 0:
            return False

        with open(target_seed, "r", encoding="utf-8") as f:
            payload = json.load(f)

        article_id_map: dict[int, int] = {}
        for art in payload.get("articles", []):
            cur = conn.execute(
                """
                INSERT INTO articles (
                    user_id, title, source_name, source_url, author,
                    raw_text, word_count, cover_key, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    art["title"],
                    art.get("source_name", "Tự nhập"),
                    art.get("source_url", ""),
                    art.get("author", "Sưu tầm cá nhân"),
                    art["raw_text"],
                    art.get("word_count", 0),
                    art.get("cover_key", ""),
                    art.get("created_at") or datetime.now(timezone.utc).isoformat(),
                ),
            )
            article_id_map[int(art["id"])] = int(cur.lastrowid)

        lesson_id_map: dict[int, int] = {}
        for les in payload.get("lessons", []):
            new_art_id = article_id_map.get(int(les["article_id"]))
            if not new_art_id:
                continue
            cur = conn.execute(
                """
                INSERT INTO lessons (
                    article_id, topic_domain, topic_register,
                    vocab_hints_json, grammar_hints_json, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    new_art_id,
                    les.get("topic_domain", ""),
                    les.get("topic_register", "reflective"),
                    les.get("vocab_hints_json", "[]"),
                    les.get("grammar_hints_json", "[]"),
                    les.get("status", "new"),
                    les.get("created_at") or datetime.now(timezone.utc).isoformat(),
                ),
            )
            lesson_id_map[int(les["id"])] = int(cur.lastrowid)

        for att in payload.get("attempts", []):
            new_lesson_id = lesson_id_map.get(int(att["lesson_id"]))
            if not new_lesson_id:
                continue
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
                    new_lesson_id,
                    att["round"],
                    att["user_translation"],
                    att.get("mqm_errors_json", "[]"),
                    att.get("score_summary_json", "{}"),
                    att.get("native_polish", ""),
                    att.get("reference_translation", ""),
                    att.get("target_sentence", ""),
                    att.get("created_at") or datetime.now(timezone.utc).isoformat(),
                ),
            )

        for card in payload.get("flashcards", []):
            new_lesson_id = lesson_id_map.get(int(card["lesson_id"]))
            if not new_lesson_id:
                continue
            conn.execute(
                """
                INSERT INTO flashcards (
                    user_id, lesson_id, front_vi, back_en, pos,
                    note, anki_synced, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    new_lesson_id,
                    card["front_vi"],
                    card["back_en"],
                    card.get("pos", ""),
                    card.get("note", ""),
                    int(card.get("anki_synced", 0)),
                    card.get("created_at") or datetime.now(timezone.utc).isoformat(),
                ),
            )

        for src in payload.get("rss_sources", []):
            conn.execute(
                """
                INSERT OR IGNORE INTO rss_sources (
                    user_id, name, url, description, category, auto_fetch, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    src["name"],
                    src["url"],
                    src.get("description", ""),
                    src.get("category", "Đời sống"),
                    int(src.get("auto_fetch", 1)),
                    src.get("created_at") or datetime.now(timezone.utc).isoformat(),
                ),
            )

        for log in payload.get("user_study_logs", []):
            conn.execute(
                """
                INSERT OR IGNORE INTO user_study_logs (
                    user_id, study_date, actions_count, updated_at
                )
                VALUES (?, ?, ?, ?)
                """,
                (
                    user_id,
                    log["study_date"],
                    int(log.get("actions_count", 1)),
                    log.get("updated_at") or datetime.now(timezone.utc).isoformat(),
                ),
            )

        conn.commit()
        return True
    finally:
        conn.close()
