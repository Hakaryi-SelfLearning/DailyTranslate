package com.dailytranslate.common.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

/**
 * In-memory sliding-window Rate Limiter (OWASP A01:2025 / A10:2025).
 * Tighter limit on /api/auth/* (15 req/min/IP) and moderate limit on LLM/RSS endpoints (30 req/min/IP).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class RateLimitFilter extends OncePerRequestFilter {
    private static final long WINDOW_MS = 60_000L;
    private static final int AUTH_LIMIT = 15;
    private static final int EXPENSIVE_LIMIT = 30;

    private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }
        String path = request.getRequestURI();
        int limit = resolveLimit(path);
        if (limit > 0) {
            String key = resolveClientIp(request) + ":" + (limit == AUTH_LIMIT ? "auth" : "api");
            if (!tryAcquire(key, limit)) {
                response.setStatus(429);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"detail\":\"Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.\"}");
                return;
            }
        }
        filterChain.doFilter(request, response);
    }

    private int resolveLimit(String path) {
        if (path.startsWith("/api/auth/")) {
            return AUTH_LIMIT;
        }
        if (path.endsWith("/diagnose") || path.endsWith("/revise")
                || path.endsWith("/scaffold") || path.equals("/api/translate")
                || path.equals("/api/vocab/explain") || path.equals("/api/speaking/turn")
                || path.startsWith("/api/ingest/rss") || path.startsWith("/api/drills/")
                || path.equals("/api/analytics/error-patterns")) {
            return EXPENSIVE_LIMIT;
        }
        return 0;
    }

    private boolean tryAcquire(String key, int limit) {
        long now = System.currentTimeMillis();
        Deque<Long> deque = buckets.computeIfAbsent(key, k -> new ConcurrentLinkedDeque<>());
        synchronized (deque) {
            while (!deque.isEmpty() && now - deque.peekFirst() > WINDOW_MS) {
                deque.pollFirst();
            }
            if (deque.size() >= limit) {
                return false;
            }
            deque.addLast(now);
            return true;
        }
    }

    private String resolveClientIp(HttpServletRequest request) {
        String fwd = request.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) {
            return fwd.split(",")[0].trim();
        }
        return request.getRemoteAddr() == null ? "unknown" : request.getRemoteAddr();
    }
}
