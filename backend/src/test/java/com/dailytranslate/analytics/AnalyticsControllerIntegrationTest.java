package com.dailytranslate.analytics;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AnalyticsControllerIntegrationTest {

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) {
        String dbName = "dt_test_analytics_" + UUID.randomUUID().toString().replace("-", "");
        registry.add("spring.datasource.url", () -> "jdbc:h2:mem:" + dbName + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1");
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper mapper;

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

        // Analytics + Error patterns + Drill generate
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
}
