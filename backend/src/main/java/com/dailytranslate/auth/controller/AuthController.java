package com.dailytranslate.auth.controller;

import com.dailytranslate.auth.dto.AuthLoginRequest;
import com.dailytranslate.auth.dto.AuthRecoverRequest;
import com.dailytranslate.auth.dto.AuthRefreshRequest;
import com.dailytranslate.auth.dto.AuthRegisterRequest;
import com.dailytranslate.auth.service.AuthService;
import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.common.security.RequestContext;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public Map<String, Object> register(@RequestBody AuthRegisterRequest body) {
        return authService.register(body.fullName(), body.email(), body.password());
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody AuthLoginRequest body) {
        return authService.login(body.email(), body.password());
    }

    @PostMapping("/recover")
    public Map<String, Boolean> recover(@RequestBody AuthRecoverRequest body) {
        if (body.email() != null && !body.email().isBlank()) {
            authService.supabaseRecover(body.email().trim());
        }
        return Map.of("sent", true);
    }

    @PostMapping("/refresh")
    public Map<String, Object> refresh(@RequestBody AuthRefreshRequest body) {
        String refreshToken = body.refreshToken() == null ? "" : body.refreshToken().trim();
        if (refreshToken.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Thiếu refresh_token.");
        }
        return authService.supabaseRefresh(refreshToken);
    }

    @PostMapping("/logout")
    public Map<String, Boolean> logout(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        if (authHeader != null && authHeader.toLowerCase().startsWith("bearer ")) {
            authService.revokeLocalToken(authHeader.substring(7).trim());
        }
        return Map.of("logged_out", true);
    }

    @GetMapping("/me")
    public Map<String, Object> me() {
        return authService.getCurrentUser(RequestContext.getUserInfo());
    }
}
