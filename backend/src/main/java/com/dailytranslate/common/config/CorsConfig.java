package com.dailytranslate.common.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Strict CORS allowlist (OWASP A01:2025).
 * Only permits configured frontend origins, required HTTP methods, and required headers.
 */
@Configuration
public class CorsConfig implements WebMvcConfigurer {
    @Value("${dailytranslate.cors-origins:}")
    private String envCorsOrigins;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        Set<String> origins = new LinkedHashSet<>(List.of(
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:3001",
                "http://127.0.0.1:3001"
        ));
        if (envCorsOrigins != null && !envCorsOrigins.isBlank()) {
            for (String origin : envCorsOrigins.split(",")) {
                String clean = origin.trim().replaceAll("/+$", "");
                if (!clean.isEmpty() && !"*".equals(clean)) {
                    origins.add(clean);
                }
            }
        }
        registry.addMapping("/api/**")
                .allowedOrigins(new ArrayList<>(origins).toArray(String[]::new))
                .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                .allowedHeaders("Authorization", "Content-Type", "X-Guest-Id")
                .allowCredentials(true)
                .maxAge(3600);
    }
}
