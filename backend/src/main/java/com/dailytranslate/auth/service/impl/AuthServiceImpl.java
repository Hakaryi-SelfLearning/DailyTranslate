package com.dailytranslate.auth.service.impl;

import com.dailytranslate.DatabaseInitializer;
import com.dailytranslate.auth.entity.LocalSession;
import com.dailytranslate.auth.entity.LocalUser;
import com.dailytranslate.auth.repository.LocalSessionRepository;
import com.dailytranslate.auth.repository.LocalUserRepository;
import com.dailytranslate.auth.service.AuthService;
import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.settings.service.SettingsService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class AuthServiceImpl implements AuthService {
    private final LocalUserRepository localUserRepository;
    private final LocalSessionRepository localSessionRepository;
    private final SettingsService settingsService;
    private final DatabaseInitializer dbInit;
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    private final SecureRandom random = new SecureRandom();

    public AuthServiceImpl(
            LocalUserRepository localUserRepository,
            LocalSessionRepository localSessionRepository,
            SettingsService settingsService,
            DatabaseInitializer dbInit,
            ObjectMapper mapper
    ) {
        this.localUserRepository = localUserRepository;
        this.localSessionRepository = localSessionRepository;
        this.settingsService = settingsService;
        this.dbInit = dbInit;
        this.mapper = mapper;
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, Object> register(String fullName, String email, String password) {
        String cleanName = fullName == null ? "" : fullName.trim();
        String cleanEmail = email == null ? "" : email.trim();
        String pwd = password == null ? "" : password;
        if (cleanName.isEmpty() || cleanEmail.isEmpty() || pwd.length() < 8) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập đầy đủ họ tên, email và mật khẩu (>= 8 ký tự).");
        }
        Map<String, Object> res = supabaseSignup(cleanEmail, pwd, cleanName);
        Map<String, String> user = (Map<String, String>) res.get("user");
        if (user != null && user.get("id") != null) {
            dbInit.seedSampleData(user.get("id"));
        }
        return res;
    }

    @Override
    @SuppressWarnings("unchecked")
    @Transactional
    public Map<String, Object> login(String email, String password) {
        String cleanEmail = email == null ? "" : email.trim();
        String pwd = password == null ? "" : password;
        if (cleanEmail.isEmpty() || pwd.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập email/tài khoản và mật khẩu.");
        }
        Map<String, Object> local = loginLocal(cleanEmail, pwd);
        if (local != null) {
            Map<String, String> user = (Map<String, String>) local.get("user");
            if (user != null && user.get("id") != null) {
                dbInit.ensureUserSeeded(user.get("id"));
            }
            return local;
        }
        Map<String, Object> res = supabaseLogin(cleanEmail, pwd);
        Map<String, String> user = (Map<String, String>) res.get("user");
        if (user != null && user.get("id") != null) {
            dbInit.ensureUserSeeded(user.get("id"));
        }
        return res;
    }

    @Override
    public Map<String, Object> getCurrentUser(Map<String, String> user) {
        if (user != null && user.get("id") != null) {
            dbInit.ensureUserSeeded(user.get("id"));
        }
        Map<String, Object> out = new HashMap<>();
        out.put("user", user);
        return out;
    }

    private String hashPassword(String password) {
        byte[] salt = new byte[16];
        random.nextBytes(salt);
        byte[] hash = pbkdf2(password, salt, 120_000);
        return HexFormat.of().formatHex(salt) + ":" + HexFormat.of().formatHex(hash);
    }

    private boolean verifyPassword(String password, String stored) {
        if (stored == null || !stored.contains(":")) return false;
        String[] parts = stored.split(":", 2);
        byte[] salt = HexFormat.of().parseHex(parts[0]);
        byte[] expected = HexFormat.of().parseHex(parts[1]);
        byte[] actual = pbkdf2(password, salt, 120_000);
        return MessageDigest.isEqual(expected, actual);
    }

    private byte[] pbkdf2(String password, byte[] salt, int iterations) {
        try {
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iterations, 256);
            SecretKeyFactory skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            return skf.generateSecret(spec).getEncoded();
        } catch (Exception ex) {
            throw new IllegalStateException("Password hashing unavailable", ex);
        }
    }

    private String sha256Hex(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private String randomToken(String prefix) {
        byte[] buf = new byte[24];
        random.nextBytes(buf);
        return prefix + Base64.getUrlEncoder().withoutPadding().encodeToString(buf);
    }

    @Override
    @Transactional
    public Map<String, Object> loginLocal(String identifier, String password) {
        String id = identifier == null ? "" : identifier.trim();
        Optional<LocalUser> found = localUserRepository.findFirstByUsernameIgnoreCaseOrEmailIgnoreCase(id, id);
        if (found.isEmpty()) return null;
        LocalUser userEntity = found.get();
        if (!verifyPassword(password, userEntity.getPasswordHash())) {
            return null;
        }
        String accessToken = randomToken(LOCAL_TOKEN_PREFIX);
        String refreshToken = randomToken(LOCAL_REFRESH_PREFIX);
        Instant now = Instant.now();
        String expiresAt = now.plus(30, ChronoUnit.DAYS).toString();
        localSessionRepository.save(new LocalSession(sha256Hex(accessToken), userEntity, expiresAt, now.toString()));

        Map<String, String> user = Map.of(
                "id", userEntity.getId(),
                "email", userEntity.getEmail(),
                "full_name", userEntity.getFullName()
        );
        return Map.of(
                "user", user,
                "access_token", accessToken,
                "refresh_token", refreshToken,
                "needs_confirmation", false
        );
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, String> verifyLocalToken(String token) {
        Optional<LocalSession> found = localSessionRepository.findByTokenHashWithUser(sha256Hex(token));
        if (found.isEmpty()) return null;
        LocalSession session = found.get();
        try {
            if (Instant.parse(session.getExpiresAt()).isBefore(Instant.now())) {
                return null;
            }
        } catch (Exception ignored) {
            return null;
        }
        LocalUser u = session.getUser();
        return Map.of(
                "id", u.getId(),
                "email", u.getEmail(),
                "full_name", u.getFullName()
        );
    }

    @Override
    @Transactional
    public void revokeLocalToken(String token) {
        if (token != null && token.startsWith(LOCAL_TOKEN_PREFIX)) {
            localSessionRepository.deleteById(sha256Hex(token));
        }
    }

    @Override
    @Transactional
    public void upsertLocalUser(String userId, String username, String password, String fullName, String email, String role) {
        LocalUser user = localUserRepository.findById(userId).orElse(null);
        String hashed = hashPassword(password);
        if (user == null) {
            user = new LocalUser(userId, username, email, fullName, hashed, role, Instant.now().toString());
        } else {
            user.setUsername(username);
            user.setEmail(email);
            user.setFullName(fullName);
            user.setPasswordHash(hashed);
            user.setRole(role);
        }
        localUserRepository.save(user);
    }

    @Override
    @Transactional
    public boolean bootstrapAdminFromEnv() {
        return bootstrapAdminFromEnv(
                "local-admin",
                System.getenv("ADMIN_USERNAME"),
                System.getenv("ADMIN_PASSWORD"),
                System.getenv("ADMIN_EMAIL"),
                System.getenv("ADMIN_FULL_NAME")
        );
    }

    @Override
    @Transactional
    public boolean bootstrapAdminFromEnv(String userId, String username, String password, String email, String fullName) {
        if (password == null || password.isBlank()) {
            return false;
        }
        String cleanUsername = (username == null || username.isBlank()) ? "admin" : username.trim();
        String cleanEmail = (email == null || email.isBlank()) ? "admin@dailytranslate.local" : email.trim();
        String cleanFullName = (fullName == null || fullName.isBlank()) ? "Admin" : fullName.trim();

        Optional<LocalUser> existing = localUserRepository.findById(userId);
        if (existing.isPresent()) {
            LocalUser row = existing.get();
            if (cleanUsername.equals(row.getUsername())
                    && cleanEmail.equals(row.getEmail())
                    && cleanFullName.equals(row.getFullName())
                    && verifyPassword(password, row.getPasswordHash())) {
                return true;
            }
        }
        upsertLocalUser(userId, cleanUsername, password, cleanFullName, cleanEmail, "admin");
        return true;
    }

    @Override
    public Map<String, String> verifySupabaseToken(String token) {
        String[] cfg = settingsService.getSupabaseAuthConfig();
        if (cfg[0].isEmpty() || cfg[1].isEmpty()) return null;
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(cfg[0] + "/auth/v1/user"))
                    .timeout(Duration.ofSeconds(10))
                    .header("apikey", cfg[1])
                    .header("Authorization", "Bearer " + token)
                    .GET()
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return null;
            JsonNode node = mapper.readTree(resp.body());
            return extractUserInfo(node);
        } catch (Exception ex) {
            return null;
        }
    }

    @Override
    public Map<String, Object> supabaseSignup(String email, String password, String fullName) {
        String[] cfg = settingsService.getSupabaseAuthConfig();
        if (cfg[0].isEmpty() || cfg[1].isEmpty()) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Hệ thống chưa cấu hình Supabase Auth.");
        }
        try {
            String body = mapper.writeValueAsString(Map.of(
                    "email", email.trim(),
                    "password", password,
                    "data", Map.of("full_name", fullName.trim())
            ));
            HttpRequest req = HttpRequest.newBuilder(URI.create(cfg[0] + "/auth/v1/signup"))
                    .timeout(Duration.ofSeconds(15))
                    .header("apikey", cfg[1])
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200 && resp.statusCode() != 201) {
                throw new ApiException(
                        resp.statusCode() < 500 ? HttpStatus.BAD_REQUEST : HttpStatus.BAD_GATEWAY,
                        mapSupabaseError(resp.statusCode(), resp.body())
                );
            }
            JsonNode data = mapper.readTree(resp.body());
            JsonNode rawUser = data.has("user") && !data.get("user").isNull() ? data.get("user") : (data.has("id") ? data : null);
            Map<String, String> user = extractUserInfo(rawUser);
            String accessToken = data.path("access_token").asText("");
            String refreshToken = data.path("refresh_token").asText("");
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("user", user);
            out.put("access_token", accessToken);
            out.put("refresh_token", refreshToken);
            out.put("needs_confirmation", user != null && accessToken.isEmpty());
            return out;
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Không thể kết nối máy chủ xác thực.");
        }
    }

    @Override
    public Map<String, Object> supabaseLogin(String email, String password) {
        String[] cfg = settingsService.getSupabaseAuthConfig();
        if (cfg[0].isEmpty() || cfg[1].isEmpty()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Email hoặc mật khẩu không đúng.");
        }
        try {
            String body = mapper.writeValueAsString(Map.of("email", email.trim(), "password", password));
            HttpRequest req = HttpRequest.newBuilder(URI.create(cfg[0] + "/auth/v1/token?grant_type=password"))
                    .timeout(Duration.ofSeconds(15))
                    .header("apikey", cfg[1])
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, mapSupabaseError(resp.statusCode(), resp.body()));
            }
            JsonNode data = mapper.readTree(resp.body());
            Map<String, String> user = extractUserInfo(data.get("user"));
            return Map.of(
                    "user", user == null ? Map.of() : user,
                    "access_token", data.path("access_token").asText(""),
                    "refresh_token", data.path("refresh_token").asText(""),
                    "needs_confirmation", false
            );
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Không thể kết nối máy chủ xác thực.");
        }
    }

    @Override
    public void supabaseRecover(String email) {
        String[] cfg = settingsService.getSupabaseAuthConfig();
        if (cfg[0].isEmpty() || cfg[1].isEmpty()) return;
        try {
            String body = mapper.writeValueAsString(Map.of("email", email.trim()));
            HttpRequest req = HttpRequest.newBuilder(URI.create(cfg[0] + "/auth/v1/recover"))
                    .timeout(Duration.ofSeconds(15))
                    .header("apikey", cfg[1])
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            http.send(req, HttpResponse.BodyHandlers.ofString());
        } catch (Exception ignored) {
            // Prevent account enumeration
        }
    }

    @Override
    public Map<String, Object> supabaseRefresh(String refreshToken) {
        String[] cfg = settingsService.getSupabaseAuthConfig();
        if (cfg[0].isEmpty() || cfg[1].isEmpty()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập đã hết hạn.");
        }
        try {
            String body = mapper.writeValueAsString(Map.of("refresh_token", refreshToken));
            HttpRequest req = HttpRequest.newBuilder(URI.create(cfg[0] + "/auth/v1/token?grant_type=refresh_token"))
                    .timeout(Duration.ofSeconds(15))
                    .header("apikey", cfg[1])
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
            }
            JsonNode data = mapper.readTree(resp.body());
            return Map.of(
                    "user", Optional.ofNullable(extractUserInfo(data.get("user"))).orElse(Map.of()),
                    "access_token", data.path("access_token").asText(""),
                    "refresh_token", data.path("refresh_token").asText(""),
                    "needs_confirmation", false
            );
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Không thể làm mới phiên đăng nhập.");
        }
    }

    private Map<String, String> extractUserInfo(JsonNode raw) {
        if (raw == null || raw.isNull() || raw.path("id").asText("").isEmpty()) return null;
        String email = raw.path("email").asText("");
        String fullName = raw.path("user_metadata").path("full_name").asText("").trim();
        if (fullName.isEmpty()) {
            fullName = raw.path("user_metadata").path("name").asText("").trim();
        }
        if (fullName.isEmpty()) {
            fullName = email.contains("@") ? email.substring(0, email.indexOf('@')) : "Người dùng";
        }
        return Map.of("id", raw.path("id").asText(), "email", email, "full_name", fullName);
    }

    @Override
    public String mapSupabaseError(int statusCode, String body) {
        String rawMsg = "";
        try {
            JsonNode data = mapper.readTree(body);
            for (String k : List.of("msg", "error_description", "message", "error")) {
                if (data.has(k) && !data.get(k).isNull()) {
                    rawMsg = data.get(k).asText("");
                    if (!rawMsg.isBlank()) break;
                }
            }
        } catch (Exception ignored) {
            // keep empty
        }
        String lower = rawMsg.toLowerCase(Locale.ROOT);
        if (lower.contains("invalid login credentials") || lower.contains("invalid_credentials")) {
            return "Email hoặc mật khẩu không đúng.";
        }
        if (lower.contains("email not confirmed")) {
            return "Email chưa được xác nhận. Vui lòng kiểm tra hộp thư để kích hoạt tài khoản.";
        }
        if (lower.contains("user already registered") || lower.contains("already been registered") || lower.contains("email_exists")) {
            return "Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.";
        }
        if (lower.contains("password should be at least") || lower.contains("weak_password")) {
            return "Mật khẩu cần có ít nhất 8 ký tự.";
        }
        if (lower.contains("unable to validate email") || lower.contains("invalid format")
                || lower.contains("is invalid") || lower.contains("invalid email")) {
            return "Địa chỉ email không hợp lệ. Vui lòng dùng địa chỉ email thật (ví dụ: ten@gmail.com).";
        }
        if (lower.contains("rate limit") || statusCode == 429) {
            return "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.";
        }
        if (lower.contains("signup is disabled")) {
            return "Hệ thống tạm khóa đăng ký mới trên Supabase.";
        }
        return rawMsg.isBlank() ? "Lỗi xác thực Supabase (HTTP " + statusCode + ")." : rawMsg;
    }
}
