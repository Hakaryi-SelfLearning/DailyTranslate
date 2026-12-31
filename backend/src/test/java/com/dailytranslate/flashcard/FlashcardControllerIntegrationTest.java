package com.dailytranslate.flashcard;

import com.fasterxml.jackson.databind.JsonNode;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FlashcardControllerIntegrationTest {

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) {
        String dbName = "dt_test_flashcard_" + UUID.randomUUID().toString().replace("-", "");
        registry.add("spring.datasource.url", () -> "jdbc:h2:mem:" + dbName + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1");
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper mapper;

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
}
