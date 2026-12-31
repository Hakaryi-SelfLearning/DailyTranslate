package com.dailytranslate.auth.security;

import com.dailytranslate.auth.service.AuthService;
import com.dailytranslate.common.security.RequestContext;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Extracts Bearer token (local dtloc_ or Supabase JWT) or isolated X-Guest-Id header.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 2)
public class AuthAndGuestFilter extends OncePerRequestFilter {
    private static final Pattern GUEST_ID_RE = Pattern.compile("^guest_[a-zA-Z0-9_-]{8,48}$");
    private final AuthService authService;

    public AuthAndGuestFilter(AuthService authService) {
        this.authService = authService;
    }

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
        try {
            String auth = request.getHeader("Authorization");
            if (auth != null && !auth.isBlank()) {
                if (!auth.toLowerCase().startsWith("bearer ")) {
                    sendUnauthorized(response, "Header Authorization không hợp lệ.");
                    return;
                }
                String token = auth.substring(7).trim();
                if (!token.isEmpty()) {
                    Map<String, String> user = token.startsWith(AuthService.LOCAL_TOKEN_PREFIX)
                            ? authService.verifyLocalToken(token)
                            : authService.verifySupabaseToken(token);
                    if (user == null) {
                        sendUnauthorized(response, "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
                        return;
                    }
                    RequestContext.set(user.get("id"), user);
                }
            } else {
                String rawGuest = request.getHeader("X-Guest-Id");
                String validGuest = (rawGuest != null && GUEST_ID_RE.matcher(rawGuest.trim()).matches())
                        ? rawGuest.trim()
                        : "";
                RequestContext.set(validGuest, null);
            }
            filterChain.doFilter(request, response);
        } finally {
            RequestContext.clear();
        }
    }

    private void sendUnauthorized(HttpServletResponse response, String message) throws IOException {
        response.setStatus(401);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"detail\":\"" + message + "\"}");
    }
}
