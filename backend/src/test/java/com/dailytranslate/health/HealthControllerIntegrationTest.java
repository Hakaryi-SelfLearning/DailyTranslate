package com.dailytranslate.health;

import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.common.security.SsrfGuard;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class HealthControllerIntegrationTest {

    static Path tempDb;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) throws Exception {
        tempDb = Files.createTempFile("dt-health-test-", ".db");
        registry.add("dailytranslate.db-path", () -> tempDb.toAbsolutePath().toString());
    }

    @Autowired
    MockMvc mvc;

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
}
