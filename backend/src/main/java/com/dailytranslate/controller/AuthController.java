package com.dailytranslate.controller;

import com.dailytranslate.config.ApiException;
import com.dailytranslate.config.DatabaseInitializer;
import com.dailytranslate.security.RequestContext;
import com.dailytranslate.service.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;
    private final DatabaseInitializer dbInit;

    public AuthController(AuthService authService, DatabaseInitializer dbInit) {
        this.authService = authService;
        this.dbInit = dbInit;
    }

    @PostMapping("/register")
    public Map<String, Object> register(@RequestBody Map<String, String> body) {
        String fullName = body.getOrDefault("full_name", "").trim();
        String email = body.getOrDefault("email", "").trim();
        String password = body.getOrDefault("password", "");
        if (fullName.isEmpty() || email.isEmpty() || password.length() < 8) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập đầy đủ họ tên, email và mật khẩu (>= 8 ký tự).");
        }
        Map<String, Object> res = authService.supabaseSignup(email, password, fullName);
        @SuppressWarnings("unchecked")
        Map<String, String> user = (Map<String, String>) res.get("user");
        if (user != null && user.get("id") != null) {
            dbInit.seedSampleData(user.get("id"));
        }
        return res;
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", "").trim();
        String password = body.getOrDefault("password", "");
        if (email.isEmpty() || password.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập email/tài khoản và mật khẩu.");
        }
        Map<String, Object> local = authService.loginLocal(email, password);
        if (local != null) {
            @SuppressWarnings("unchecked")
            Map<String, String> user = (Map<String, String>) local.get("user");
            if (user != null && user.get("id") != null) {
                dbInit.ensureUserSeeded(user.get("id"));
            }
            return local;
        }
        Map<String, Object> res = authService.supabaseLogin(email, password);
        @SuppressWarnings("unchecked")
        Map<String, String> user = (Map<String, String>) res.get("user");
        if (user != null && user.get("id") != null) {
            dbInit.ensureUserSeeded(user.get("id"));
        }
        return res;
    }

    @PostMapping("/recover")
    public Map<String, Boolean> recover(@RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", "").trim();
        if (!email.isEmpty()) {
            authService.supabaseRecover(email);
        }
        return Map.of("sent", true);
    }

    @PostMapping("/refresh")
    public Map<String, Object> refresh(@RequestBody Map<String, String> body) {
        String refreshToken = body.getOrDefault("refresh_token", "").trim();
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
        Map<String, String> user = RequestContext.getUserInfo();
        if (user != null && user.get("id") != null) {
            dbInit.ensureUserSeeded(user.get("id"));
        }
        Map<String, Object> out = new java.util.HashMap<>();
        out.put("user", user);
        return out;
    }
}
