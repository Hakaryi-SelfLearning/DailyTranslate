package com.dailytranslate.auth;

import com.dailytranslate.DatabaseInitializer;
import com.dailytranslate.auth.service.AuthService;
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
class AuthControllerIntegrationTest {

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) {
        String dbName = "dt_test_auth_" + UUID.randomUUID().toString().replace("-", "");
        registry.add("spring.datasource.url", () -> "jdbc:h2:mem:" + dbName + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1");
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper mapper;

    @Autowired
    AuthService authService;

    @Autowired
    DatabaseInitializer databaseInitializer;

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
        assertThat(authService.bootstrapAdminFromEnv("local-admin", "admin", "RenderAdmin#2026!", "admin@dailytranslate.local", "Admin")).isTrue();

        var session = authService.loginLocal("admin", "RenderAdmin#2026!");
        assertThat(session).isNotNull();
        assertThat(session.get("access_token").toString()).startsWith(AuthService.LOCAL_TOKEN_PREFIX);
    }

    @Test
    void adminSeedFromResourcePopulatesLibraryHistoryAndStudyLogs() throws Exception {
        // Already seeded on startup by ApplicationRunner, so second call is idempotent
        assertThat(databaseInitializer.seedAdminFromResource("local-admin")).isFalse();

        authService.upsertLocalUser("local-admin", "admin", "SeedCheck#2026!", "Admin", "admin@dailytranslate.local", "admin");
        var session = authService.loginLocal("admin", "SeedCheck#2026!");
        String token = session.get("access_token").toString();

        MvcResult lessonsRes = mvc.perform(get("/api/lessons").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(mapper.readTree(lessonsRes.getResponse().getContentAsString()).size()).isGreaterThanOrEqualTo(20);

        MvcResult streakRes = mvc.perform(get("/api/streak").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(mapper.readTree(streakRes.getResponse().getContentAsString()).get("total_days").asInt()).isGreaterThanOrEqualTo(20);

        MvcResult analyticsRes = mvc.perform(get("/api/analytics").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(mapper.readTree(analyticsRes.getResponse().getContentAsString()).get("total_attempts").asInt()).isGreaterThanOrEqualTo(60);
    }
}
