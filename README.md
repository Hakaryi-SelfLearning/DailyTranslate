# DailyTranslate — Learn English Through Translation (Vietnamese → English)

An active Vietnamese → English translation learning platform built on the **D2R (Draft – Diagnose – Revise – Reflect)** cycle. DailyTranslate combines short **~150-word** Vietnamese passages (130–170 segmented words), adaptive scaffolding, MQM-based diagnostics, spaced retrieval, targeted practice modes, and **Anki (FSRS)** flashcard sync.

**Live Demo:** [https://dailytranslate.haxuankhang194.workers.dev/](https://dailytranslate.haxuankhang194.workers.dev/)

## Key Features

- **D2R Translation Cycle:**
  - **Draft & Diagnose (Round 1):** Write your own translation and receive MQM-based guiding hints without revealing the target answer.
  - **Revise (Round 2):** Self-correct, inspect **word-level diffs** (`Draft 1 → Revised 2` and `Revised 2 → Native Polish`), and compare against a natural reference translation.
  - **Reflect:** Capture a quick 30-second micro-reflection after completing each lesson.
- **Adaptive Scaffolding & Known Vocabulary Filtering:**
  - Progressive hint reveal keeps English vocabulary hints and sentence frames hidden until clicked while tracking an **Independence Score**.
  - Mark vocabulary items as **Known** so they are automatically filtered out of future lessons.
  - Suggests fading scaffolding (`full` → `vocab_only` → `hidden`) when recent scores stay consistently high.
- **Dedicated Practice Modes:**
  - **Dictation:** Listening-to-writing practice to sharpen accuracy and phrasing.
  - **Cloze Sprint:** Fast-paced fill-in-the-blank drills for active recall.
  - **Shadowing:** Spoken repetition practice with audio feedback.
  - **AI Speaking Practice:** Interactive conversation practice with AI-generated feedback.
  - **Quick Translate:** Translate snippets on the fly with vocabulary notes.
- **Error Patterns, Targeted Drills & Delayed Re-translation:**
  - Clusters MQM error history into recurring patterns with concise fix rules.
  - Generates 3–5 sentence drills targeting your weakest patterns with instant feedback.
  - Automatically queues sentences with `Major` errors for hint-free re-translation at spaced intervals (**3 / 7 / 21 days**).
- **Content Library & Public Sharing:**
  - Extracts natural Vietnamese passages (~150 segmented words; 130–170 words) from RSS feeds or pasted text.
  - Organize saved lessons in a visual bookshelf library and share read-only **public lesson pages**.
- **Navigation, Analytics & Gamification:**
  - Interactive **3D Home page** with seamless navigation into the learning workspace.
  - Categorized sidebar, top utility bar, and `Ctrl+K` quick-jump command palette.
  - Streak calendar, progress analytics dashboard, user profile with **XP/level system**, and **14 D2R achievements**.
- **Flashcards, Anki (FSRS) & Cloud Sync:**
  - Sync L1 → L2 flashcards to Anki via **AnkiConnect** for FSRS spaced repetition.
  - Persists data in **PostgreSQL** with optional **Supabase** authentication and cloud sync.

## Tech Stack

- **Backend:** Java 21, Spring Boot 3.4 (`3.4.3`), Spring Data JPA, PostgreSQL 16 (H2 for tests), Jsoup, Maven, OWASP security hardening, Feature-First architecture (`analytics`, `auth`, `common`, `flashcard`, `health`, `lesson`, `settings`, `speaking`)
  - *Previous Python FastAPI backend is archived in Git history.*
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS, Three.js, Motion, Lucide React
- **AI & Cloud:** Google Gemini API, Supabase (optional Auth + PostgreSQL cloud sync)
- **Deployment:** Cloudflare Workers (Frontend), Render (Backend), Docker & Docker Compose, Nginx

## Project Structure

```text
DailyTranslate/
├── backend/                  # Java 21 + Spring Boot 3.4 API (Feature-First architecture)
│   ├── src/main/java/com/dailytranslate/
│   │   ├── analytics/        # Progress stats, streaks, and error pattern analytics
│   │   ├── auth/             # Authentication, sessions, and user accounts
│   │   ├── common/           # Shared configuration, security, and utilities
│   │   ├── flashcard/        # Flashcard storage and AnkiConnect sync
│   │   ├── health/           # Health check endpoint (/api/health)
│   │   ├── lesson/           # D2R lessons, diagnostics, drills, and public sharing
│   │   ├── settings/         # User settings and scaffolding preferences
│   │   └── speaking/         # AI speaking practice endpoints
│   ├── .env.example          # Backend environment variable template
│   ├── Dockerfile
│   └── pom.xml
├── frontend/                 # React 19 + TypeScript + Vite 8 SPA
│   ├── src/
│   │   ├── api/              # Backend API client
│   │   ├── components/       # Shared UI, 3D scene, diffs, modals, and layout components
│   │   └── pages/            # Home, Workspace, Library, Practice modes, Analytics, Profile, Settings
│   ├── .env.example          # Frontend environment variable template
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── wrangler.jsonc        # Cloudflare Workers static asset config
├── docker-compose.yml        # PostgreSQL 16 + Spring Boot backend + Nginx frontend
└── start.bat                 # One-click Windows launcher for Docker Compose
```

## Quick Start with Docker (Recommended)

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running.

### Start the App
1. On Windows, run `start.bat`, or execute the following from the project root:
   ```powershell
   docker compose up -d --build
   ```
2. Open the app in your browser:
   - **Frontend:** `http://localhost:3001`
   - **Backend API:** `http://localhost:8000`
   - **Health Check:** `http://localhost:3001/api/health`
   - **PostgreSQL 16:** `localhost:5432` (persisted in the `postgres_data` Docker volume)
3. **AnkiConnect (Optional):** When connecting to Anki running on your host machine from inside Docker, set the AnkiConnect URL in Settings to `http://host.docker.internal:8765`.
4. Stop the containers when finished:
   ```powershell
   docker compose down
   ```

## Manual Setup (Local Development)

### Prerequisites
- **Java 21** (JDK 21)
- **Node.js 20+** and `npm`
- **PostgreSQL 16** running locally (or a remote instance such as Supabase)

### Backend
1. Copy `backend/.env.example` and configure your environment variables (database URL, credentials, `GEMINI_API_KEY`, etc.).
2. Start the Spring Boot server:
   - **Windows (PowerShell):**
     ```powershell
     cd backend
     .\mvnw.cmd spring-boot:run
     ```
   - **macOS / Linux:**
     ```bash
     cd backend
     ./mvnw spring-boot:run
     ```
   The API listens on `http://localhost:8000` by default (configurable via `PORT`).

### Frontend
1. Copy `frontend/.env.example` if needed (leave `VITE_API_BASE_URL` empty when using the local Vite proxy `/api`).
2. Install dependencies and start the dev server:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

## Environment Variables

### Backend (`backend/.env.example`)

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `SPRING_DATASOURCE_URL` | PostgreSQL JDBC connection URL (use Supabase Session Pooler port `5432` with `?prepareThreshold=0&sslmode=require` on Render) | `jdbc:postgresql://localhost:5432/dailytranslate` |
| `SPRING_DATASOURCE_USERNAME` | PostgreSQL username | `dailytranslate` |
| `SPRING_DATASOURCE_PASSWORD` | PostgreSQL password | `dailytranslate` |
| `DB_POOL_SIZE` | HikariCP maximum connection pool size | `5` |
| `PORT` | HTTP port for the Spring Boot server | `8000` |
| `GEMINI_API_KEY` | Google Gemini API key (required for AI scaffolding, diagnosis, speaking, and translation) | *(required for AI features)* |
| `SUPABASE_URL` | Supabase project URL (recommended for Auth + cloud sync) | *(optional)* |
| `SUPABASE_KEY` | Supabase API key | *(optional)* |
| `CORS_ORIGINS` | Comma-separated list of allowed frontend origins | `https://your-frontend.pages.dev` |
| `PUBLIC_SITE_URL` | Public frontend URL used for shareable lesson links | `https://dailytranslate.haxuankhang194.workers.dev` |
| `ANKI_DEFAULT_URL` | Default AnkiConnect endpoint (`http://host.docker.internal:8765` in Docker; leave blank on cloud) | `http://127.0.0.1:8765` |
| `ADMIN_USERNAME` | Optional bootstrap admin username on startup | `admin` |
| `ADMIN_PASSWORD` | Optional bootstrap admin password on startup | *(optional)* |
| `ADMIN_EMAIL` | Optional bootstrap admin email | `admin@dailytranslate.local` |
| `ADMIN_FULL_NAME` | Optional bootstrap admin display name | `Admin` |

### Frontend (`frontend/.env.example`)

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Backend API base URL. Leave empty for Docker/Nginx or local Vite proxy (`/api`). | `https://your-backend.onrender.com/api` |

## Testing & Building

### Backend Tests
Uses an in-memory **H2** database, so no running PostgreSQL instance is required:
```powershell
cd backend
.\mvnw.cmd test
```
*(Use `./mvnw test` on macOS / Linux.)*

### Frontend Production Build
Runs TypeScript type-checking, Vite bundling, and prerendering (`tsc && vite build && node scripts/prerender.mjs`):
```powershell
cd frontend
npm run build
```

## Deployment

Pushing to the `main` branch triggers automatic deployment:

- **Frontend — Cloudflare Workers:** Configured in [frontend/wrangler.jsonc](frontend/wrangler.jsonc), serving static assets from `./dist` with single-page application routing. Set `VITE_API_BASE_URL` to your deployed backend API URL.
- **Backend — Render + Supabase PostgreSQL:** Builds and runs the Java 21 Spring Boot container from `backend/Dockerfile`. Configure `SPRING_DATASOURCE_URL` with the Supabase Session Pooler (port `5432`, IPv4-compatible) along with `GEMINI_API_KEY`, `CORS_ORIGINS`, and `PUBLIC_SITE_URL`.
