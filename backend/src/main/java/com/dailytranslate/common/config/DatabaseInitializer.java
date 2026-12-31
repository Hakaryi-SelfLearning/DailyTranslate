package com.dailytranslate.common.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Initializes the exact SQLite schema shared with the Python FastAPI backend
 * and provides idempotent per-user sample lesson & RSS seeding.
 */
@Component
public class DatabaseInitializer {
    private static final Logger log = LoggerFactory.getLogger(DatabaseInitializer.class);
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final String ankiDefaultUrl;

    public static final List<Map<String, Object>> DEFAULT_RSS_SOURCES = List.of(
            Map.of("name", "Vietcetera - Bạn Thân Bản Thân", "url", "https://vietcetera.com/rss/podcast/ban-than-ban-than.rss",
                    "description", "Khẩu ngữ tự nhiên về tâm lý học, tình bạn và cuộc sống hằng ngày.",
                    "category", "Giao tiếp / Văn nói", "auto_fetch", 1),
            Map.of("name", "VnExpress - Tâm sự", "url", "https://vnexpress.net/rss/tam-su.rss",
                    "description", "Chuyện trò đời thường, chia sẻ cảm xúc và tình huống giao tiếp thật.",
                    "category", "Giao tiếp / Đời thường", "auto_fetch", 1),
            Map.of("name", "Thanh Niên - Sống · Yêu · Ăn · Chơi", "url", "https://thanhnien.vn/rss/gioi-tre/song-yeu-an-choi.rss",
                    "description", "Văn phong trẻ trung, gần gũi về ăn uống, hẹn hò và thói quen giới trẻ.",
                    "category", "Giao tiếp / Giới trẻ", "auto_fetch", 1),
            Map.of("name", "Dân Trí - Nhịp sống trẻ", "url", "https://dantri.com.vn/rss/nhip-song-tre.rss",
                    "description", "Câu chuyện sinh hoạt, góc nhìn đời thực và cách nói tự nhiên.",
                    "category", "Giao tiếp / Giới trẻ", "auto_fetch", 1),
            Map.of("name", "Tuổi Trẻ - Nhịp sống trẻ", "url", "https://tuoitre.vn/rss/nhip-song-tre.rss",
                    "description", "Tình huống giao tiếp thường nhật, học tập và trải nghiệm người trẻ.",
                    "category", "Giao tiếp / Giới trẻ", "auto_fetch", 0),
            Map.of("name", "VnExpress - Thư giãn / Cười", "url", "https://vnexpress.net/rss/cuoi.rss",
                    "description", "Mẫu chuyện ngắn hài hước, đối thoại đời thường dễ luyện dịch nhanh.",
                    "category", "Giao tiếp / Hài hước", "auto_fetch", 0),
            Map.of("name", "Thanh Niên - Người sống quanh ta", "url", "https://thanhnien.vn/rss/doi-song/nguoi-song-quanh-ta.rss",
                    "description", "Kể chuyện sinh hoạt, văn hóa đô thị và đời sống thường ngày.",
                    "category", "Đời sống", "auto_fetch", 0),
            Map.of("name", "VnExpress - Gia đình & Đời sống", "url", "https://vnexpress.net/rss/gia-dinh.rss",
                    "description", "Gia đình, lối sống và thói quen sinh hoạt.",
                    "category", "Đời sống", "auto_fetch", 0)
    );

    public DatabaseInitializer(
            JdbcTemplate jdbc,
            ObjectMapper mapper,
            @Value("${dailytranslate.anki-default-url:http://127.0.0.1:8765}") String ankiDefaultUrl
    ) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.ankiDefaultUrl = ankiDefaultUrl;
    }

    @PostConstruct
    public void init() {
        List<String> ddl = List.of(
                """
                CREATE TABLE IF NOT EXISTS articles (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL DEFAULT '',
                    title TEXT NOT NULL,
                    source_name TEXT NOT NULL DEFAULT 'Tự nhập',
                    source_url TEXT NOT NULL DEFAULT '',
                    author TEXT NOT NULL DEFAULT 'Sưu tầm cá nhân',
                    raw_text TEXT NOT NULL,
                    word_count INTEGER NOT NULL,
                    cover_key TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                )""",
                """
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
                )""",
                """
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
                    independence_score INTEGER DEFAULT 100,
                    revealed_hints_count INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
                )""",
                """
                CREATE TABLE IF NOT EXISTS flashcards (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL DEFAULT '',
                    lesson_id INTEGER NOT NULL,
                    front_vi TEXT NOT NULL,
                    back_en TEXT NOT NULL,
                    pos TEXT NOT NULL DEFAULT '',
                    note TEXT NOT NULL DEFAULT '',
                    anki_synced INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
                )""",
                """
                CREATE TABLE IF NOT EXISTS rss_sources (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL DEFAULT '',
                    name TEXT NOT NULL,
                    url TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    category TEXT NOT NULL DEFAULT 'Đời sống',
                    auto_fetch INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    UNIQUE(user_id, url)
                )""",
                """
                CREATE TABLE IF NOT EXISTS study_logs (
                    study_date TEXT PRIMARY KEY,
                    actions_count INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                )""",
                """
                CREATE TABLE IF NOT EXISTS user_study_logs (
                    user_id TEXT NOT NULL DEFAULT '',
                    study_date TEXT NOT NULL,
                    actions_count INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, study_date)
                )""",
                """
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                )""",
                """
                CREATE TABLE IF NOT EXISTS user_settings (
                    user_id TEXT NOT NULL,
                    key TEXT NOT NULL,
                    value TEXT NOT NULL,
                    PRIMARY KEY (user_id, key)
                )""",
                """
                CREATE TABLE IF NOT EXISTS local_users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE,
                    email TEXT NOT NULL DEFAULT '',
                    full_name TEXT NOT NULL DEFAULT 'Admin',
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'admin',
                    created_at TEXT NOT NULL
                )""",
                """
                CREATE TABLE IF NOT EXISTS local_sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES local_users(id) ON DELETE CASCADE
                )""",
                """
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
                )""",
                """
                CREATE TABLE IF NOT EXISTS known_vocab (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL DEFAULT '',
                    term_en TEXT NOT NULL,
                    vi_phrase TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    UNIQUE(user_id, term_en)
                )""",
                """
                CREATE TABLE IF NOT EXISTS lesson_reflections (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL DEFAULT '',
                    lesson_id INTEGER NOT NULL,
                    attempt_id INTEGER,
                    selected_errors_json TEXT NOT NULL DEFAULT '[]',
                    note TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
                )""",
                """
                CREATE TABLE IF NOT EXISTS error_pattern_cache (
                    user_id TEXT PRIMARY KEY,
                    patterns_json TEXT NOT NULL DEFAULT '[]',
                    summary_vi TEXT NOT NULL DEFAULT '',
                    analyzed_error_count INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                )""",
                """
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
                )""",
                """
                CREATE TABLE IF NOT EXISTS user_profiles (
                    user_id TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL DEFAULT '',
                    bio TEXT NOT NULL DEFAULT '',
                    target_cefr TEXT NOT NULL DEFAULT 'B2',
                    daily_goal_minutes INTEGER NOT NULL DEFAULT 15,
                    avatar_emoji TEXT NOT NULL DEFAULT '🎓',
                    updated_at TEXT NOT NULL
                )""",
                """
                CREATE TABLE IF NOT EXISTS user_achievements (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL DEFAULT '',
                    achievement_id TEXT NOT NULL,
                    unlocked_at TEXT NOT NULL,
                    UNIQUE(user_id, achievement_id)
                )"""
        );
        for (String stmt : ddl) {
            jdbc.execute(stmt);
        }

        // Default global settings
        Map<String, String> defaults = Map.of(
                "provider", "gemini",
                "step1_model", "gemini-3.1-flash-lite",
                "step2_model", "gemini-3.8-flash",
                "api_key", "",
                "anki_url", ankiDefaultUrl,
                "anki_deck", "DailyTranslate::FSRS",
                "supabase_url", "",
                "supabase_key", ""
        );
        defaults.forEach((k, v) ->
                jdbc.update("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", k, v));

        seedSampleData("");
    }

    public void ensureUserSeeded(String userId) {
        if (userId == null || userId.isEmpty() || "local-admin".equals(userId)) {
            return;
        }
        Integer artCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM articles WHERE user_id = ? AND source_name != 'Dịch Nhanh'",
                Integer.class, userId);
        Integer rssCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM rss_sources WHERE user_id = ?",
                Integer.class, userId);
        if ((artCount == null || artCount == 0) || (rssCount == null || rssCount == 0)) {
            seedSampleData(userId);
        }
    }

    public void seedSampleData(String userId) {
        String now = Instant.now().toString();
        String uid = userId == null ? "" : userId;

        Integer rssCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM rss_sources WHERE user_id = ?", Integer.class, uid);
        if (rssCount == null || rssCount == 0) {
            for (Map<String, Object> src : DEFAULT_RSS_SOURCES) {
                jdbc.update(
                        "INSERT OR IGNORE INTO rss_sources (user_id, name, url, description, category, auto_fetch, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        uid, src.get("name"), src.get("url"), src.get("description"),
                        src.get("category"), src.get("auto_fetch"), now
                );
            }
        }

        Integer artCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM articles WHERE user_id = ? AND source_name != 'Dịch Nhanh'",
                Integer.class, uid);
        if (artCount != null && artCount > 0) {
            return;
        }

        insertSampleLesson(uid, now,
                "Đi làm sớm mười lăm phút và ly cà phê góc phố",
                "Sáng nay tôi thử rời nhà sớm hơn mọi khi tầm mười lăm phút để đi bộ qua con hẻm nhỏ thay vì chen chúc trên đường lớn. Không kẹt xe, không tiếng còi inh ỏi, tự nhiên thấy đầu óc nhẹ nhàng hẳn. Ngang qua quán cà phê quen ở góc phố, mùi cà phê mới rang thơm lừng làm tôi dừng lại mua một ly mang đi rồi thong thả dạo bước.\n\nTrước kia, tôi cứ hay tự hào vì mình lúc nào cũng bận rộn, làm việc này chồng việc kia. Nhưng nhìn lại thì tối nào về nhà cũng mệt lử, ngồi ăn cơm với gia đình mà mắt vẫn dán vào điện thoại. Thật ra, sống chậm lại một chút không phải là lười biếng, mà là biết từ chối những cuộc hẹn không cần thiết để giữ sức cho điều mình thật sự quan tâm.",
                148,
                "Giao tiếp & Lối sống hằng ngày",
                "casual",
                List.of(
                        Map.of("vi_phrase", "chen chúc trên đường lớn", "en_suggestion", "squeeze through heavy main-road traffic",
                                "pos", "verb phrase", "cefr_sense", "B2",
                                "collocation_note", "Dùng 'heavy traffic' thay vì 'crowded road'.",
                                "example_en", "I took a side alley instead of squeezing through heavy main-road traffic."),
                        Map.of("vi_phrase", "tiếng còi inh ỏi", "en_suggestion", "blaring car horns",
                                "pos", "noun phrase", "cefr_sense", "B2",
                                "collocation_note", "Tính từ 'blaring' diễn tả âm thanh chói tai, khó chịu.",
                                "example_en", "Without the blaring car horns, my mind immediately felt lighter."),
                        Map.of("vi_phrase", "mua một ly mang đi", "en_suggestion", "grab a cup to go",
                                "pos", "verb phrase", "cefr_sense", "B1",
                                "collocation_note", "'coffee to go' tự nhiên trong giao tiếp hằng ngày.",
                                "example_en", "I stopped by my favorite corner café to grab a cup to go."),
                        Map.of("vi_phrase", "mệt lử", "en_suggestion", "completely drained",
                                "pos", "adjective phrase", "cefr_sense", "B2",
                                "collocation_note", "Tự nhiên hơn 'very tired'.",
                                "example_en", "Every night I came home completely drained.")
                ),
                List.of(
                        Map.of("vi_trigger_sentence", "Thay vì chen chúc trên đường lớn, tôi đi bộ qua con hẻm nhỏ.",
                                "structure_frame", "Instead of [V-ing], I [verb phrase]...",
                                "grammar_point", "Cấu trúc đối chiếu 'Instead of'",
                                "usage_tip", "Sau 'Instead of' luôn dùng danh từ hoặc V-ing.")
                ));

        insertSampleLesson(uid, now,
                "Lướt mạng buổi tối và chuyện so sánh bản thân",
                "Cứ mỗi tối rảnh rỗi lướt mạng xã hội, tôi lại thấy bạn bè bằng tuổi khoe thăng chức, mua xe mới hay đi du lịch nước ngoài. Ban đầu mình chỉ định xem qua loa cho có động lực thôi. Ai ngờ càng lướt lại càng thấy bồn chồn, rồi tự dưng nghi ngờ chính mình dù công việc hằng ngày vẫn đang tiến triển đều đều.\n\nSau này ngồi cà phê nói chuyện với mấy anh chị đi trước, tôi mới ngộ ra là mỗi người có một nhịp đi riêng. Những tấm hình lung linh trên mạng chỉ là lát cắt đẹp nhất người ta muốn khoe ra, còn những đêm mất ngủ hay áp lực phía sau thì chẳng ai đăng lên đâu. Thay vì cứ nhìn người khác rồi tự tạo áp lực, dạo này tôi tập để ý xem tuần qua mình đã tiến bộ được chút nào, thấy nhẹ lòng hơn hẳn.",
                152,
                "Tâm lý đời thường & Góc nhìn cá nhân",
                "reflective",
                List.of(
                        Map.of("vi_phrase", "lướt mạng xã hội", "en_suggestion", "scroll through social media",
                                "pos", "verb phrase", "cefr_sense", "B1",
                                "collocation_note", "Dùng 'scroll through' thay vì 'surf'.",
                                "example_en", "Whenever I scroll through social media at night, I lose track of time."),
                        Map.of("vi_phrase", "mới ngộ ra", "en_suggestion", "come to realize / it clicked for me",
                                "pos", "verb phrase", "cefr_sense", "B2",
                                "collocation_note", "Diễn tả khoảnh khắc nhận ra điều gì đó sâu sắc.",
                                "example_en", "It finally clicked for me that everyone moves at their own pace."),
                        Map.of("vi_phrase", "lát cắt đẹp nhất", "en_suggestion", "highlight reel",
                                "pos", "noun phrase", "cefr_sense", "C1",
                                "collocation_note", "Cụm rất tự nhiên khi nói về mạng xã hội.",
                                "example_en", "Those glossy photos online are just a curated highlight reel.")
                ),
                List.of(
                        Map.of("vi_trigger_sentence", "Càng lướt lại càng thấy bồn chồn.",
                                "structure_frame", "The more [S + V], the more [adj/adv] [S + V].",
                                "grammar_point", "So sánh kép 'The more..., the more...'",
                                "usage_tip", "Dùng để diễn tả hai hành động/cảm xúc tăng tiến đồng thời.")
                ));
    }

    private void insertSampleLesson(
            String uid, String now, String title, String rawText, int wordCount,
            String domain, String register, List<Map<String, Object>> vocab, List<Map<String, Object>> grammar
    ) {
        try {
            int articleId = DbHelper.insertAndGetId(
                    jdbc,
                    "INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, cover_key, created_at) VALUES (?, ?, 'Bài học mẫu', '', 'DailyTranslate', ?, ?, '', ?)",
                    uid, title, rawText, wordCount, now
            );
            jdbc.update(
                    "INSERT INTO lessons (article_id, topic_domain, topic_register, vocab_hints_json, grammar_hints_json, status, created_at) VALUES (?, ?, ?, ?, ?, 'new', ?)",
                    articleId, domain, register,
                    mapper.writeValueAsString(vocab),
                    mapper.writeValueAsString(grammar),
                    now
            );
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to seed sample lesson: " + ex.getMessage(), ex);
        }
    }

    /**
     * Imports the bundled admin snapshot (or ADMIN_SEED_PATH override) once when the
     * target user account has no articles yet (e.g., fresh Render ephemeral disk).
     */
    public boolean seedAdminFromResource(String userId) {
        String uid = (userId == null || userId.isBlank()) ? "local-admin" : userId;
        Integer existing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM articles WHERE user_id = ?", Integer.class, uid);
        if (existing != null && existing > 0) {
            return false;
        }

        JsonNode payload = loadAdminSeedJson();
        if (payload == null) {
            return false;
        }

        String now = Instant.now().toString();
        Map<Integer, Integer> articleIdMap = new HashMap<>();
        for (JsonNode art : payload.path("articles")) {
            int newArtId = DbHelper.insertAndGetId(
                    jdbc,
                    """
                    INSERT INTO articles (
                        user_id, title, source_name, source_url, author,
                        raw_text, word_count, cover_key, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    uid,
                    art.path("title").asText(""),
                    art.path("source_name").asText("Tự nhập"),
                    art.path("source_url").asText(""),
                    art.path("author").asText("Sưu tầm cá nhân"),
                    art.path("raw_text").asText(""),
                    art.path("word_count").asInt(0),
                    art.path("cover_key").asText(""),
                    nonBlank(art.path("created_at").asText(""), now)
            );
            articleIdMap.put(art.path("id").asInt(), newArtId);
        }

        Map<Integer, Integer> lessonIdMap = new HashMap<>();
        for (JsonNode les : payload.path("lessons")) {
            Integer newArtId = articleIdMap.get(les.path("article_id").asInt());
            if (newArtId == null) continue;
            int newLesId = DbHelper.insertAndGetId(
                    jdbc,
                    """
                    INSERT INTO lessons (
                        article_id, topic_domain, topic_register,
                        vocab_hints_json, grammar_hints_json, status, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    newArtId,
                    les.path("topic_domain").asText(""),
                    les.path("topic_register").asText("reflective"),
                    nonBlank(les.path("vocab_hints_json").asText(""), "[]"),
                    nonBlank(les.path("grammar_hints_json").asText(""), "[]"),
                    nonBlank(les.path("status").asText(""), "new"),
                    nonBlank(les.path("created_at").asText(""), now)
            );
            lessonIdMap.put(les.path("id").asInt(), newLesId);
        }

        for (JsonNode att : payload.path("attempts")) {
            Integer newLessonId = lessonIdMap.get(att.path("lesson_id").asInt());
            if (newLessonId == null) continue;
            jdbc.update(
                    """
                    INSERT INTO attempts (
                        lesson_id, round, user_translation, mqm_errors_json,
                        score_summary_json, native_polish, reference_translation,
                        target_sentence, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    newLessonId,
                    att.path("round").asInt(1),
                    att.path("user_translation").asText(""),
                    nonBlank(att.path("mqm_errors_json").asText(""), "[]"),
                    nonBlank(att.path("score_summary_json").asText(""), "{}"),
                    att.path("native_polish").asText(""),
                    att.path("reference_translation").asText(""),
                    att.path("target_sentence").asText(""),
                    nonBlank(att.path("created_at").asText(""), now)
            );
        }

        for (JsonNode card : payload.path("flashcards")) {
            Integer newLessonId = lessonIdMap.get(card.path("lesson_id").asInt());
            if (newLessonId == null) continue;
            jdbc.update(
                    """
                    INSERT INTO flashcards (
                        user_id, lesson_id, front_vi, back_en, pos,
                        note, anki_synced, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    uid,
                    newLessonId,
                    card.path("front_vi").asText(""),
                    card.path("back_en").asText(""),
                    card.path("pos").asText(""),
                    card.path("note").asText(""),
                    card.path("anki_synced").asInt(0),
                    nonBlank(card.path("created_at").asText(""), now)
            );
        }

        for (JsonNode src : payload.path("rss_sources")) {
            jdbc.update(
                    """
                    INSERT OR IGNORE INTO rss_sources (
                        user_id, name, url, description, category, auto_fetch, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    uid,
                    src.path("name").asText(""),
                    src.path("url").asText(""),
                    src.path("description").asText(""),
                    nonBlank(src.path("category").asText(""), "Đời sống"),
                    src.path("auto_fetch").asInt(1),
                    nonBlank(src.path("created_at").asText(""), now)
            );
        }

        for (JsonNode entry : payload.path("user_study_logs")) {
            jdbc.update(
                    """
                    INSERT OR IGNORE INTO user_study_logs (
                        user_id, study_date, actions_count, updated_at
                    ) VALUES (?, ?, ?, ?)
                    """,
                    uid,
                    entry.path("study_date").asText(""),
                    Math.max(1, entry.path("actions_count").asInt(1)),
                    nonBlank(entry.path("updated_at").asText(""), now)
            );
        }

        log.info("Seeded {} articles, {} lessons, {} attempts, {} study logs for {}",
                articleIdMap.size(), lessonIdMap.size(), payload.path("attempts").size(),
                payload.path("user_study_logs").size(), uid);
        return true;
    }

    private JsonNode loadAdminSeedJson() {
        String envPath = System.getenv("ADMIN_SEED_PATH");
        if (envPath != null && !envPath.isBlank()) {
            Path p = Path.of(envPath.trim());
            if (Files.isRegularFile(p)) {
                try (InputStream in = Files.newInputStream(p)) {
                    return mapper.readTree(in);
                } catch (Exception ex) {
                    log.warn("Failed to read ADMIN_SEED_PATH {}: {}", p, ex.getMessage());
                }
            }
        }
        try (InputStream in = DatabaseInitializer.class.getResourceAsStream("/seed_data/admin_seed.json")) {
            if (in == null) {
                return null;
            }
            return mapper.readTree(in);
        } catch (Exception ex) {
            log.warn("Failed to load classpath /seed_data/admin_seed.json: {}", ex.getMessage());
            return null;
        }
    }

    private String nonBlank(String value, String fallback) {
        return (value == null || value.isBlank()) ? fallback : value;
    }
}
