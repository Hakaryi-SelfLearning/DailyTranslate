package com.dailytranslate;

import com.dailytranslate.config.ApiException;
import com.dailytranslate.security.SsrfGuard;
import com.dailytranslate.service.AuthService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class DailyTranslateApplicationTests {

    static Path tempDb;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws Exception {
        tempDb = Files.createTempFile("dt-java-test-", ".db");
        registry.add("dailytranslate.db-path", () -> tempDb.toAbsolutePath().toString());
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper mapper;

    @Autowired
    AuthService authService;

    @Test
    void healthAndSecurityHeaders() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.runtime").value("java-spring-boot"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"));
    }

    @Test
    void ssrfGuardBlocksInternalAndNonHttpUrls() {
        assertThatThrownBy(() -> SsrfGuard.validatePublicHttpUrl("http://127.0.0.1:8000/api/health"))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> SsrfGuard.validatePublicHttpUrl("http://169.254.169.254/latest/meta-data/"))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> SsrfGuard.validatePublicHttpUrl("http://localhost:8080/"))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> SsrfGuard.validatePublicHttpUrl("file:///etc/passwd"))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void guestIsolationAndAutoSeed() throws Exception {
        String g1 = "guest_alice_123456";
        String g2 = "guest_bob_987654";

        MvcResult r1 = mvc.perform(get("/api/lessons").header("X-Guest-Id", g1))
                .andExpect(status().isOk()).andReturn();
        MvcResult r2 = mvc.perform(get("/api/lessons").header("X-Guest-Id", g2))
                .andExpect(status().isOk()).andReturn();

        JsonNode l1 = mapper.readTree(r1.getResponse().getContentAsString());
        JsonNode l2 = mapper.readTree(r2.getResponse().getContentAsString());
        assertThat(l1.size()).isGreaterThanOrEqualTo(2);
        assertThat(l2.size()).isGreaterThanOrEqualTo(2);
        assertThat(l1.get(0).get("id").asInt()).isNotEqualTo(l2.get(0).get("id").asInt());

        mvc.perform(post("/api/flashcards")
                        .header("X-Guest-Id", g1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"front_vi\":\"tập trung\",\"back_en\":\"stay sharp\"}"))
                .andExpect(status().isOk());

        mvc.perform(get("/api/flashcards").header("X-Guest-Id", g1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get("/api/flashcards").header("X-Guest-Id", g2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void fullD2rCycleProfileAchievementsAndDrills() throws Exception {
        String guest = "guest_d2r_flow_01";
        MvcResult lessonsRes = mvc.perform(get("/api/lessons").header("X-Guest-Id", guest))
                .andExpect(status().isOk()).andReturn();
        int lessonId = mapper.readTree(lessonsRes.getResponse().getContentAsString()).get(0).get("id").asInt();

        // Round 1 diagnose
        mvc.perform(post("/api/lessons/" + lessonId + "/diagnose")
                        .header("X-Guest-Id", guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"user_translation\":\"Short draft.\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.errors.length()").value(1));

        // Round 2 revise with independence score
        MvcResult revRes = mvc.perform(post("/api/lessons/" + lessonId + "/revise")
                        .header("X-Guest-Id", guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"user_translation\":\"This morning I left home early to walk quietly through a peaceful alley.\",\"revealed_hints_count\":0,\"total_hints_count\":3,\"scaffolding_level\":\"full\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.independence_score").value(100))
                .andReturn();
        int attemptId = mapper.readTree(revRes.getResponse().getContentAsString()).get("attempt_id").asInt();

        // Micro-reflection
        mvc.perform(post("/api/lessons/" + lessonId + "/reflections")
                        .header("X-Guest-Id", guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"attempt_id\":" + attemptId + ",\"selected_errors\":[\"Mạo từ\"],\"note\":\"Chú ý a/an/the.\"}"))
                .andExpect(status().isOk());

        // Profile update & auto-unlocked badges
        mvc.perform(put("/api/profile")
                        .header("X-Guest-Id", guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"display_name\":\"Bé Java\",\"bio\":\"Học Spring Boot & English\",\"target_cefr\":\"C1\",\"daily_goal_minutes\":20,\"avatar_emoji\":\"🚀\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.display_name").value("Bé Java"))
                .andExpect(jsonPath("$.total_achievements").value(14))
                .andExpect(jsonPath("$.unlocked_count").value(org.hamcrest.Matchers.greaterThanOrEqualTo(3)));

        // Analytics + Error patterns + Drill generate/grade
        mvc.perform(get("/api/analytics").header("X-Guest-Id", guest))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completed_lessons").value(1));

        mvc.perform(post("/api/analytics/error-patterns").header("X-Guest-Id", guest))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patterns.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

        mvc.perform(post("/api/drills/generate")
                        .header("X-Guest-Id", guest)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"count\":4}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(4));
    }

    @Test
    void localAuthAndInvalidEmailMapping() throws Exception {
        authService.upsertLocalUser("test-java-u1", "javatest", "Secret#2026!", "Java Learner", "java@test.local", "user");

        MvcResult login = mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"javatest\",\"password\":\"Secret#2026!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value("test-java-u1"))
                .andReturn();
        String token = mapper.readTree(login.getResponse().getContentAsString()).get("access_token").asText();

        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value("test-java-u1"));

        String mapped = authService.mapSupabaseError(400, "{\"msg\":\"Email address \\\"a@example.com\\\" is invalid\"}");
        assertThat(mapped.toLowerCase()).contains("không hợp lệ");
    }

    @Test
    void bootstrapAdminFromEnvCreatesAndIsIdempotent() {
        assertThat(authService.bootstrapAdminFromEnv("local-admin", "admin", "", "admin@dailytranslate.local", "Admin")).isFalse();
        assertThat(authService.bootstrapAdminFromEnv("local-admin", "admin", "RenderAdmin#2026!", "admin@dailytranslate.local", "Admin")).isTrue();
        // Idempotent second call
        assertThat(authService.bootstrapAdminFromEnv("local-admin", "admin", "RenderAdmin#2026!", "admin@dailytranslate.local", "Admin")).isTrue();

        var session = authService.loginLocal("admin", "RenderAdmin#2026!");
        assertThat(session).isNotNull();
        assertThat(session.get("access_token").toString()).startsWith(AuthService.LOCAL_TOKEN_PREFIX);
    }
}
