package com.dailytranslate.auth.service;

import java.util.Map;

public interface AuthService {
    String LOCAL_TOKEN_PREFIX = "dtloc_";
    String LOCAL_REFRESH_PREFIX = "dtref_";

    Map<String, Object> register(String fullName, String email, String password);
    Map<String, Object> login(String email, String password);
    Map<String, Object> loginLocal(String identifier, String password);
    Map<String, String> verifyLocalToken(String token);
    void revokeLocalToken(String token);
    void upsertLocalUser(String userId, String username, String password, String fullName, String email, String role);
    boolean bootstrapAdminFromEnv();
    boolean bootstrapAdminFromEnv(String userId, String username, String password, String email, String fullName);
    Map<String, String> verifySupabaseToken(String token);
    Map<String, Object> supabaseSignup(String email, String password, String fullName);
    Map<String, Object> supabaseLogin(String email, String password);
    void supabaseRecover(String email);
    Map<String, Object> supabaseRefresh(String refreshToken);
    String mapSupabaseError(int statusCode, String body);
    Map<String, Object> getCurrentUser(Map<String, String> user);
}
