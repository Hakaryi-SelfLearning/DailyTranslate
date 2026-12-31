# DailyTranslate Backend — Java 21 & Spring Boot 3.4

Bản backend viết bằng **Java 21 + Spring Boot 3.4 + Spring JDBC (`JdbcTemplate`) + SQLite**, tương thích 100% API & database schema với frontend React. (Bản Python FastAPI cũ đã được lưu trữ trong lịch sử Git.)

## Cấu trúc thư mục (dễ đọc để học Spring Boot)

```text
backend/
├── pom.xml
├── mvnw.cmd / mvnw              # Maven Wrapper (không cần cài Maven sẵn)
├── Dockerfile                   # Multi-stage JDK 21 -> JRE 21 Alpine
└── src/main/java/com/dailytranslate/
    ├── DailyTranslateApplication.java
    ├── config/
    │   ├── ApiException.java            # Exception chuẩn kèm HttpStatus
    │   ├── GlobalExceptionHandler.java  # Trả {"detail": "..."}, không lộ stack trace
    │   ├── CorsConfig.java              # Giới hạn CORS origins/methods/headers
    │   ├── DatabaseConfig.java          # SQLite DataSource + JdbcTemplate + Jackson SNAKE_CASE
    │   └── DatabaseInitializer.java     # Khởi tạo 18 bảng SQLite + seed bài mẫu & RSS
    ├── security/
    │   ├── RequestContext.java          # ThreadLocal giữ userId / X-Guest-Id mỗi request
    │   ├── SecurityHeadersFilter.java   # nosniff, DENY, Referrer-Policy, Permissions-Policy, no-store
    │   ├── RateLimitFilter.java         # Giới hạn 15 req/phút (auth), 30 req/phút (LLM/RSS)
    │   ├── AuthAndGuestFilter.java      # Xác thực Bearer token (local/Supabase) hoặc X-Guest-Id
    │   └── SsrfGuard.java               # Chặn loopback, private IP, cloud metadata, non-http
    ├── service/
    │   ├── SettingsService.java
    │   ├── AuthService.java             # PBKDF2WithHmacSHA256 + local/Supabase Auth
    │   ├── StudyLogService.java         # Streak theo giờ Việt Nam (UTC+7)
    │   ├── VietnameseChunkerService.java# Jsoup làm sạch HTML + gom ~150 từ
    │   ├── RssService.java              # Fetch RSS an toàn (SSRF guard, không redirect, max 2MB)
    │   ├── LlmService.java              # Gemini / Anthropic / OpenAI + offline fallbacks
    │   ├── AnkiService.java             # AnkiConnect v6
    │   ├── SupabaseService.java         # Non-fatal sync (bỏ qua khách guest_)
    │   └── AchievementsService.java     # 14 huy hiệu D2R + XP + Cấp độ
    └── controller/
        ├── HealthAndPublicController.java
        ├── AuthController.java
        ├── LessonController.java
        ├── FlashcardController.java
        ├── TranslateAndSpeakingController.java
        └── AnalyticsAndProfileController.java
```

## Cách chạy trên Windows (chỉ cần JDK 21)

```powershell
cd backend

# Chạy toàn bộ test JUnit 5 + MockMvc
.\mvnw.cmd test

# Chạy server tại http://localhost:8000
.\mvnw.cmd spring-boot:run
```

## 4 lớp bảo mật OWASP đã tích hợp sẵn

1. **SSRF Protection (`SsrfGuard` + `RssService`):** Chỉ cho phép `http://`/`https://`, phân giải DNS chặn loopback/private/link-local/metadata, tắt tự động redirect, giới hạn 2MB và dùng Jsoup XML parser chống XXE.
2. **Rate Limiting (`RateLimitFilter`):** Giới hạn 15 request/phút/IP cho `/api/auth/*` và 30 request/phút/IP cho các endpoint LLM & RSS.
3. **Security Headers & CORS chặt (`SecurityHeadersFilter`, `CorsConfig`):** Gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` cho route nhạy cảm.
4. **Global Error Handling (`GlobalExceptionHandler`):** Không bao giờ trả stack trace hay chi tiết SQL ra client; đồng bộ định dạng `{"detail": "..."}` với frontend.
