# DailyTranslate Backend — Java 21, Spring Boot 3.4 & PostgreSQL (JPA)

Backend viết bằng **Java 21 + Spring Boot 3.4 + Spring Data JPA (`@Entity` + `JpaRepository`) + PostgreSQL** (test tự động dùng H2 ở chế độ `MODE=PostgreSQL`), tổ chức theo kiến trúc **Package-by-Feature / Feature-First**, tương thích 100% API với frontend React.

## Cấu trúc thư mục (Package-by-Feature)

```text
backend/
├── pom.xml
├── mvnw.cmd / mvnw                        # Maven Wrapper (không cần cài Maven sẵn)
├── Dockerfile                             # Multi-stage JDK 21 -> JRE 21 Alpine
└── src/
    ├── main/java/com/dailytranslate/
    │   ├── DailyTranslateApplication.java # Entry point + startup bootstrap/seed runner
    │   ├── DatabaseInitializer.java       # Seed dữ liệu mặc định, bài mẫu & admin_seed.json
    │   ├── common/                        # Shared Kernel (KHÔNG import feature nào)
    │   │   ├── config/                    # CorsConfig, DatabaseConfig (ObjectMapper)
    │   │   ├── exception/                 # ApiException, GlobalExceptionHandler
    │   │   └── security/                  # RequestContext, RateLimitFilter, SecurityHeadersFilter, SsrfGuard
    │   ├── health/                        # /api/health, /api/public/lessons*, /api/sitemap.xml
    │   │   ├── controller/                # HealthController
    │   │   └── service/ (+ impl/)         # PublicLessonService / PublicLessonServiceImpl
    │   ├── auth/                          # /api/auth/* + AuthAndGuestFilter
    │   │   ├── controller/                # AuthController
    │   │   ├── dto/                       # Record DTOs (Register/Login/Recover/Refresh)
    │   │   ├── entity/                    # LocalUser, LocalSession
    │   │   ├── repository/                # LocalUserRepository, LocalSessionRepository
    │   │   ├── security/                  # AuthAndGuestFilter
    │   │   └── service/ (+ impl/)         # AuthService / AuthServiceImpl
    │   ├── settings/                      # /api/settings, /api/supabase/status + External Clients
    │   │   ├── client/                    # LlmClient, SupabaseClient
    │   │   ├── controller/                # SettingsController
    │   │   ├── entity/                    # GlobalSetting, UserSetting, UserSettingId
    │   │   ├── repository/                # GlobalSettingRepository, UserSettingRepository
    │   │   └── service/ (+ impl/)         # SettingsService, CloudHydrationService
    │   ├── lesson/                        # /api/lessons*, /api/rss/sources*, /api/ingest/*
    │   │   ├── client/                    # RssClient
    │   │   ├── controller/                # LessonController
    │   │   ├── entity/                    # Article, Lesson, Attempt, RssSource, LessonReflection
    │   │   ├── repository/                # Article/Lesson/Attempt/RssSource/LessonReflectionRepository
    │   │   └── service/ (+ impl/)         # LessonService, VietnameseChunkerService
    │   ├── flashcard/                     # /api/flashcards*, /api/anki/*, /api/known-vocab*
    │   │   ├── client/                    # AnkiClient
    │   │   ├── controller/                # FlashcardController
    │   │   ├── entity/                    # Flashcard, KnownVocab
    │   │   ├── repository/                # FlashcardRepository, KnownVocabRepository
    │   │   └── service/ (+ impl/)         # FlashcardService / FlashcardServiceImpl
    │   ├── speaking/                      # /api/translate, /api/vocab/explain, /api/speaking/*
    │   │   ├── controller/                # SpeakingController
    │   │   ├── entity/                    # SpeakingSession
    │   │   ├── repository/                # SpeakingSessionRepository
    │   │   └── service/ (+ impl/)         # SpeakingService / SpeakingServiceImpl
    │   └── analytics/                     # /api/streak*, /api/analytics*, /api/drills/*, /api/retranslation/*, /api/profile
    │       ├── controller/                # AnalyticsController
    │       ├── entity/                    # StudyLog, UserStudyLog(+Id), UserProfile, UserAchievement, ErrorPatternCache, RetranslationQueue
    │       ├── repository/                # 6 JpaRepository interfaces tương ứng
    │       └── service/ (+ impl/)         # AnalyticsService, StudyLogService, AchievementsService
    └── test/
        ├── resources/application-test.properties # H2 in-memory PostgreSQL mode
        └── java/com/dailytranslate/
            ├── health/HealthControllerIntegrationTest.java
            ├── auth/AuthControllerIntegrationTest.java
            ├── flashcard/FlashcardControllerIntegrationTest.java
            └── analytics/AnalyticsControllerIntegrationTest.java
```

## Quy tắc phụ thuộc (Dependency Rules)

```text
controller  ──▶  service (interface)  ◀──  service/impl  ──▶  repository (JpaRepository) / client
     │                                          │
     ▼                                          ▼
    dto                                entity / common / other service interface
```

- `controller/` giữ mỏng (thin): **không** inject `*Repository` trực tiếp.
- `repository/` là các interface kế thừa `JpaRepository<Entity, ID>` dùng Derived Query Methods và JPQL (`JOIN FETCH` để tránh N+1 query với `open-in-view=false`).
- `entity/` map trực tiếp xuống bảng PostgreSQL (`@Column(columnDefinition = "TEXT")` cho cột văn bản/JSON, **không** dùng `@Lob`).
- `client/` cô lập mọi HTTP call ra dịch vụ bên ngoài (`LlmClient`, `SupabaseClient`, `RssClient`, `AnkiClient`).
- `common/` **không** import bất kỳ package `<feature>` nào.

## Biến môi trường PostgreSQL (Local Docker & Render/Supabase)

- **Local (`docker-compose.yml`):** Tự khởi động container `postgres:16-alpine` và truyền `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` vào backend.
- **Production (Render + Supabase PostgreSQL):** Dùng **Session Pooler** (cổng `5432`) kèm `?prepareThreshold=0&sslmode=require`:
  ```env
  SPRING_DATASOURCE_URL=jdbc:postgresql://aws-0-<region>.pooler.supabase.com:5432/postgres?prepareThreshold=0&sslmode=require
  SPRING_DATASOURCE_USERNAME=postgres.<project_ref>
  SPRING_DATASOURCE_PASSWORD=<your_db_password>
  ```

## Cách chạy trên Windows (chỉ cần JDK 21)

```powershell
cd backend

# Chạy toàn bộ integration test (H2 PostgreSQL mode)
.\mvnw.cmd test

# Chạy với Docker PostgreSQL ở local
cd ..
docker compose up -d --build
```
