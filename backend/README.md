# DailyTranslate Backend — Java 21 & Spring Boot 3.4 (Feature-First)

Bản backend viết bằng **Java 21 + Spring Boot 3.4 + Spring JDBC (`JdbcTemplate`) + SQLite**, tổ chức theo kiến trúc **Package-by-Feature / Feature-First**, tương thích 100% API & database schema với frontend React. (Bản Python FastAPI cũ đã được lưu trữ trong lịch sử Git.)

## Cấu trúc thư mục (Package-by-Feature)

```text
backend/
├── pom.xml
├── mvnw.cmd / mvnw                        # Maven Wrapper (không cần cài Maven sẵn)
├── Dockerfile                             # Multi-stage JDK 21 -> JRE 21 Alpine
└── src/
    ├── main/java/com/dailytranslate/
    │   ├── DailyTranslateApplication.java # Entry point + bootstrap admin env runner
    │   ├── common/                        # Shared Kernel (KHÔNG import feature nào)
    │   │   ├── config/                    # CorsConfig, DatabaseConfig, DatabaseInitializer, DbHelper
    │   │   ├── exception/                 # ApiException, GlobalExceptionHandler
    │   │   └── security/                  # RequestContext, RateLimitFilter, SecurityHeadersFilter, SsrfGuard
    │   ├── health/                        # /api/health, /api/public/lessons*, /api/sitemap.xml
    │   │   ├── controller/                # HealthController
    │   │   ├── repository/                # PublicLessonRepository
    │   │   └── service/ (+ impl/)         # PublicLessonService / PublicLessonServiceImpl
    │   ├── auth/                          # /api/auth/* + AuthAndGuestFilter
    │   │   ├── controller/                # AuthController
    │   │   ├── dto/                       # Record DTOs (Register/Login/Recover/Refresh)
    │   │   ├── repository/                # AuthRepository
    │   │   ├── security/                  # AuthAndGuestFilter
    │   │   └── service/ (+ impl/)         # AuthService / AuthServiceImpl
    │   ├── settings/                      # /api/settings, /api/supabase/status + External Clients dùng chung
    │   │   ├── client/                    # LlmClient, SupabaseClient
    │   │   ├── controller/                # SettingsController
    │   │   ├── repository/                # SettingsRepository
    │   │   └── service/ (+ impl/)         # SettingsService / SettingsServiceImpl
    │   ├── lesson/                        # /api/lessons*, /api/rss/sources*, /api/ingest/*
    │   │   ├── client/                    # RssClient
    │   │   ├── controller/                # LessonController
    │   │   ├── repository/                # LessonRepository
    │   │   └── service/ (+ impl/)         # LessonService, VietnameseChunkerService
    │   ├── flashcard/                     # /api/flashcards*, /api/anki/*, /api/known-vocab*
    │   │   ├── client/                    # AnkiClient
    │   │   ├── controller/                # FlashcardController
    │   │   ├── repository/                # FlashcardRepository
    │   │   └── service/ (+ impl/)         # FlashcardService / FlashcardServiceImpl
    │   ├── speaking/                      # /api/translate, /api/vocab/explain, /api/speaking/*
    │   │   ├── controller/                # SpeakingController
    │   │   ├── repository/                # SpeakingRepository
    │   │   └── service/ (+ impl/)         # SpeakingService / SpeakingServiceImpl
    │   └── analytics/                     # /api/streak*, /api/analytics*, /api/drills/*, /api/retranslation/*, /api/profile
    │       ├── controller/                # AnalyticsController
    │       ├── repository/                # AnalyticsRepository
    │       └── service/ (+ impl/)         # AnalyticsService, StudyLogService, AchievementsService
    └── test/java/com/dailytranslate/      # Phản chiếu đúng cấu trúc src/main/java/
        ├── health/HealthControllerIntegrationTest.java
        ├── auth/AuthControllerIntegrationTest.java
        ├── flashcard/FlashcardControllerIntegrationTest.java
        └── analytics/AnalyticsControllerIntegrationTest.java
```

## Quy tắc phụ thuộc (Dependency Rules)

```text
controller  ──▶  service (interface)  ◀──  service/impl  ──▶  repository / client
     │                                          │
     ▼                                          ▼
    dto                                common / other service interface
```

- `controller/` giữ mỏng (thin): **không** inject `JdbcTemplate` hay `*Repository` trực tiếp.
- `repository/` chứa toàn bộ SQLite query (`JdbcTemplate`).
- `client/` cô lập mọi HTTP call ra dịch vụ bên ngoài (`LlmClient`, `SupabaseClient`, `RssClient`, `AnkiClient`).
- `common/` **không** import bất kỳ package `<feature>` nào.
- Không có circular dependency giữa các feature.

## Cách chạy trên Windows (chỉ cần JDK 21)

```powershell
cd backend

# Chạy toàn bộ integration test theo từng feature
.\mvnw.cmd test

# Chạy server tại http://localhost:8000
.\mvnw.cmd spring-boot:run
```

## 4 lớp bảo mật OWASP đã tích hợp sẵn

1. **SSRF Protection (`SsrfGuard` + `RssClient`):** Chỉ cho phép `http://`/`https://`, phân giải DNS chặn loopback/private/link-local/metadata, tắt tự động redirect, giới hạn 2MB và dùng Jsoup XML parser chống XXE.
2. **Rate Limiting (`RateLimitFilter`):** Giới hạn 15 request/phút/IP cho `/api/auth/*` và 30 request/phút/IP cho các endpoint LLM & RSS.
3. **Security Headers & CORS chặt (`SecurityHeadersFilter`, `CorsConfig`):** Gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` cho route nhạy cảm.
4. **Global Error Handling (`GlobalExceptionHandler`):** Không bao giờ trả stack trace hay chi tiết SQL ra client; đồng bộ định dạng `{"detail": "..."}` với frontend.
