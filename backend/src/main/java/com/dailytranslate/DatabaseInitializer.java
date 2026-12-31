package com.dailytranslate;

import com.dailytranslate.analytics.entity.UserStudyLog;
import com.dailytranslate.analytics.entity.UserStudyLogId;
import com.dailytranslate.analytics.repository.UserStudyLogRepository;
import com.dailytranslate.flashcard.entity.Flashcard;
import com.dailytranslate.flashcard.repository.FlashcardRepository;
import com.dailytranslate.lesson.entity.Article;
import com.dailytranslate.lesson.entity.Attempt;
import com.dailytranslate.lesson.entity.Lesson;
import com.dailytranslate.lesson.entity.RssSource;
import com.dailytranslate.lesson.repository.ArticleRepository;
import com.dailytranslate.lesson.repository.AttemptRepository;
import com.dailytranslate.lesson.repository.LessonRepository;
import com.dailytranslate.lesson.repository.RssSourceRepository;
import com.dailytranslate.settings.entity.GlobalSetting;
import com.dailytranslate.settings.repository.GlobalSettingRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Seeds default global settings, sample lessons, RSS sources, and the bundled admin snapshot
 * using Spring Data JPA repositories (schema itself is managed by Hibernate).
 */
@Component
public class DatabaseInitializer {
    private static final Logger log = LoggerFactory.getLogger(DatabaseInitializer.class);

    private final GlobalSettingRepository globalSettingRepository;
    private final RssSourceRepository rssSourceRepository;
    private final ArticleRepository articleRepository;
    private final LessonRepository lessonRepository;
    private final AttemptRepository attemptRepository;
    private final FlashcardRepository flashcardRepository;
    private final UserStudyLogRepository userStudyLogRepository;
    private final ObjectMapper mapper;
    private final String ankiDefaultUrl;

    public static final List<Map<String, Object>> DEFAULT_RSS_SOURCES = List.of(
            Map.of("name", "Vietcetera - Bạn Thân Bản Thân", "url", "https://vietcetera.com/rss/podcast/ban-than-ban-than.rss",
                    "description", "Khẩu ngữ tự nhiên về tâm lý học, tình bạn và cuộc sống hằng ngày.",
                    "category", "Giao tiếp / Văn nói", "auto_fetch", true),
            Map.of("name", "VnExpress - Tâm sự", "url", "https://vnexpress.net/rss/tam-su.rss",
                    "description", "Chuyện trò đời thường, chia sẻ cảm xúc và tình huống giao tiếp thật.",
                    "category", "Giao tiếp / Đời thường", "auto_fetch", true),
            Map.of("name", "Thanh Niên - Sống · Yêu · Ăn · Chơi", "url", "https://thanhnien.vn/rss/gioi-tre/song-yeu-an-choi.rss",
                    "description", "Văn phong trẻ trung, gần gũi về ăn uống, hẹn hò và thói quen giới trẻ.",
                    "category", "Giao tiếp / Giới trẻ", "auto_fetch", true),
            Map.of("name", "Dân Trí - Nhịp sống trẻ", "url", "https://dantri.com.vn/rss/nhip-song-tre.rss",
                    "description", "Câu chuyện sinh hoạt, góc nhìn đời thực và cách nói tự nhiên.",
                    "category", "Giao tiếp / Giới trẻ", "auto_fetch", true),
            Map.of("name", "Tuổi Trẻ - Nhịp sống trẻ", "url", "https://tuoitre.vn/rss/nhip-song-tre.rss",
                    "description", "Tình huống giao tiếp thường nhật, học tập và trải nghiệm người trẻ.",
                    "category", "Giao tiếp / Giới trẻ", "auto_fetch", false),
            Map.of("name", "VnExpress - Thư giãn / Cười", "url", "https://vnexpress.net/rss/cuoi.rss",
                    "description", "Mẫu chuyện ngắn hài hước, đối thoại đời thường dễ luyện dịch nhanh.",
                    "category", "Giao tiếp / Hài hước", "auto_fetch", false),
            Map.of("name", "Thanh Niên - Người sống quanh ta", "url", "https://thanhnien.vn/rss/doi-song/nguoi-song-quanh-ta.rss",
                    "description", "Kể chuyện sinh hoạt, văn hóa đô thị và đời sống thường ngày.",
                    "category", "Đời sống", "auto_fetch", false),
            Map.of("name", "VnExpress - Gia đình & Đời sống", "url", "https://vnexpress.net/rss/gia-dinh.rss",
                    "description", "Gia đình, lối sống và thói quen sinh hoạt.",
                    "category", "Đời sống", "auto_fetch", false)
    );

    public DatabaseInitializer(
            GlobalSettingRepository globalSettingRepository,
            RssSourceRepository rssSourceRepository,
            ArticleRepository articleRepository,
            LessonRepository lessonRepository,
            AttemptRepository attemptRepository,
            FlashcardRepository flashcardRepository,
            UserStudyLogRepository userStudyLogRepository,
            ObjectMapper mapper,
            @Value("${dailytranslate.anki-default-url:http://127.0.0.1:8765}") String ankiDefaultUrl
    ) {
        this.globalSettingRepository = globalSettingRepository;
        this.rssSourceRepository = rssSourceRepository;
        this.articleRepository = articleRepository;
        this.lessonRepository = lessonRepository;
        this.attemptRepository = attemptRepository;
        this.flashcardRepository = flashcardRepository;
        this.userStudyLogRepository = userStudyLogRepository;
        this.mapper = mapper;
        this.ankiDefaultUrl = ankiDefaultUrl;
    }

    @Transactional
    public void initDefaults() {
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
        defaults.forEach((k, v) -> {
            if (!globalSettingRepository.existsById(k)) {
                globalSettingRepository.save(new GlobalSetting(k, v));
            }
        });

        seedSampleData("");
    }

    @Transactional
    public void ensureUserSeeded(String userId) {
        if (userId == null || userId.isEmpty() || "local-admin".equals(userId)) {
            return;
        }
        long artCount = articleRepository.countByUserIdAndSourceNameNot(userId, "Dịch Nhanh");
        long rssCount = rssSourceRepository.countByUserId(userId);
        if (artCount == 0 || rssCount == 0) {
            seedSampleData(userId);
        }
    }

    @Transactional
    public void seedSampleData(String userId) {
        String now = Instant.now().toString();
        String uid = userId == null ? "" : userId;

        if (rssSourceRepository.countByUserId(uid) == 0) {
            for (Map<String, Object> src : DEFAULT_RSS_SOURCES) {
                String url = String.valueOf(src.get("url"));
                if (rssSourceRepository.findByUserIdAndUrl(uid, url).isPresent()) continue;
                RssSource entity = new RssSource();
                entity.setUserId(uid);
                entity.setName(String.valueOf(src.get("name")));
                entity.setUrl(url);
                entity.setDescription(String.valueOf(src.get("description")));
                entity.setCategory(String.valueOf(src.get("category")));
                entity.setAutoFetch(Boolean.TRUE.equals(src.get("auto_fetch")));
                entity.setCreatedAt(now);
                rssSourceRepository.save(entity);
            }
        }

        if (articleRepository.countByUserIdAndSourceNameNot(uid, "Dịch Nhanh") > 0) {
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
            Article article = new Article();
            article.setUserId(uid);
            article.setTitle(title);
            article.setSourceName("Bài học mẫu");
            article.setSourceUrl("");
            article.setAuthor("DailyTranslate");
            article.setRawText(rawText);
            article.setWordCount(wordCount);
            article.setCoverKey("");
            article.setCreatedAt(now);
            article = articleRepository.save(article);

            Lesson lesson = new Lesson();
            lesson.setArticle(article);
            lesson.setTopicDomain(domain);
            lesson.setTopicRegister(register);
            lesson.setVocabHintsJson(mapper.writeValueAsString(vocab));
            lesson.setGrammarHintsJson(mapper.writeValueAsString(grammar));
            lesson.setStatus("new");
            lesson.setCreatedAt(now);
            lessonRepository.save(lesson);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to seed sample lesson: " + ex.getMessage(), ex);
        }
    }

    /**
     * Imports the bundled admin snapshot (or ADMIN_SEED_PATH override) once when the
     * target user account has no articles yet.
     */
    @Transactional
    public boolean seedAdminFromResource(String userId) {
        String uid = (userId == null || userId.isBlank()) ? "local-admin" : userId;
        if (articleRepository.countByUserId(uid) > 0) {
            return false;
        }

        JsonNode payload = loadAdminSeedJson();
        if (payload == null) {
            return false;
        }

        String now = Instant.now().toString();
        Map<Integer, Article> articleMap = new HashMap<>();
        for (JsonNode art : payload.path("articles")) {
            Article a = new Article();
            a.setUserId(uid);
            a.setTitle(art.path("title").asText(""));
            a.setSourceName(art.path("source_name").asText("Tự nhập"));
            a.setSourceUrl(art.path("source_url").asText(""));
            a.setAuthor(art.path("author").asText("Sưu tầm cá nhân"));
            a.setRawText(art.path("raw_text").asText(""));
            a.setWordCount(art.path("word_count").asInt(0));
            a.setCoverKey(art.path("cover_key").asText(""));
            a.setCreatedAt(nonBlank(art.path("created_at").asText(""), now));
            a = articleRepository.save(a);
            articleMap.put(art.path("id").asInt(), a);
        }

        Map<Integer, Lesson> lessonMap = new HashMap<>();
        for (JsonNode les : payload.path("lessons")) {
            Article art = articleMap.get(les.path("article_id").asInt());
            if (art == null) continue;
            Lesson l = new Lesson();
            l.setArticle(art);
            l.setTopicDomain(les.path("topic_domain").asText(""));
            l.setTopicRegister(les.path("topic_register").asText("reflective"));
            l.setVocabHintsJson(nonBlank(les.path("vocab_hints_json").asText(""), "[]"));
            l.setGrammarHintsJson(nonBlank(les.path("grammar_hints_json").asText(""), "[]"));
            l.setStatus(nonBlank(les.path("status").asText(""), "new"));
            l.setCreatedAt(nonBlank(les.path("created_at").asText(""), now));
            l = lessonRepository.save(l);
            lessonMap.put(les.path("id").asInt(), l);
        }

        for (JsonNode att : payload.path("attempts")) {
            Lesson lesson = lessonMap.get(att.path("lesson_id").asInt());
            if (lesson == null) continue;
            Attempt a = new Attempt();
            a.setLesson(lesson);
            a.setRound(att.path("round").asInt(1));
            a.setUserTranslation(att.path("user_translation").asText(""));
            a.setMqmErrorsJson(nonBlank(att.path("mqm_errors_json").asText(""), "[]"));
            a.setScoreSummaryJson(nonBlank(att.path("score_summary_json").asText(""), "{}"));
            a.setNativePolish(att.path("native_polish").asText(""));
            a.setReferenceTranslation(att.path("reference_translation").asText(""));
            a.setTargetSentence(att.path("target_sentence").asText(""));
            a.setCreatedAt(nonBlank(att.path("created_at").asText(""), now));
            attemptRepository.save(a);
        }

        for (JsonNode card : payload.path("flashcards")) {
            Lesson lesson = lessonMap.get(card.path("lesson_id").asInt());
            if (lesson == null) continue;
            Flashcard f = new Flashcard();
            f.setUserId(uid);
            f.setLesson(lesson);
            f.setFrontVi(card.path("front_vi").asText(""));
            f.setBackEn(card.path("back_en").asText(""));
            f.setPos(card.path("pos").asText(""));
            f.setNote(card.path("note").asText(""));
            f.setAnkiSynced(card.path("anki_synced").asInt(0) != 0);
            f.setCreatedAt(nonBlank(card.path("created_at").asText(""), now));
            flashcardRepository.save(f);
        }

        for (JsonNode src : payload.path("rss_sources")) {
            String url = src.path("url").asText("");
            if (rssSourceRepository.findByUserIdAndUrl(uid, url).isPresent()) continue;
            RssSource rs = new RssSource();
            rs.setUserId(uid);
            rs.setName(src.path("name").asText(""));
            rs.setUrl(url);
            rs.setDescription(src.path("description").asText(""));
            rs.setCategory(nonBlank(src.path("category").asText(""), "Đời sống"));
            rs.setAutoFetch(src.path("auto_fetch").asInt(1) != 0);
            rs.setCreatedAt(nonBlank(src.path("created_at").asText(""), now));
            rssSourceRepository.save(rs);
        }

        for (JsonNode entry : payload.path("user_study_logs")) {
            String studyDate = entry.path("study_date").asText("");
            if (studyDate.isBlank()) continue;
            UserStudyLogId id = new UserStudyLogId(uid, studyDate);
            if (userStudyLogRepository.existsById(id)) continue;
            userStudyLogRepository.save(new UserStudyLog(
                    uid,
                    studyDate,
                    Math.max(1, entry.path("actions_count").asInt(1)),
                    nonBlank(entry.path("updated_at").asText(""), now)
            ));
        }

        log.info("Seeded {} articles, {} lessons, {} attempts, {} study logs for {}",
                articleMap.size(), lessonMap.size(), payload.path("attempts").size(),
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
