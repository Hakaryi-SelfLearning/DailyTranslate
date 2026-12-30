# DailyTranslate — Learn English Through Translation (Vietnamese → English)

A web application for active Vietnamese → English translation practice built on the **D2R (Draft – Diagnose – Revise – Reflect)** cycle, focusing on short **~150-word** passages (130–170 segmented words), adaptive scaffolding, spaced retrieval, and **Anki (FSRS)** flashcard sync.

**Live Demo:** [https://dailytranslate.haxuankhang194.workers.dev/](https://dailytranslate.haxuankhang194.workers.dev/)

## Key Features

- **D2R Translation Cycle:**
  - **Draft & Diagnose (Round 1):** Write your own translation and get MQM-based guiding hints without revealing the answer.
  - **Revise (Round 2):** Self-correct, view **word-level diffs** (`Draft 1 → Revised 2` and `Revised 2 → Native Polish`), and compare with a natural reference translation.
  - **Reflect:** Capture a quick 30-second micro-reflection after completing a lesson.
- **Adaptive Scaffolding & Known Vocabulary Filtering:**
  - Progressive reveal keeps English hints and sentence frames hidden until clicked, tracking an **Independence Score**.
  - Mark vocabulary hints as **Known** so they are automatically filtered out of future lessons.
  - Suggests fading scaffolding (`full` → `vocab_only` → `hidden`) when recent scores stay consistently high.
- **Recurring Error Patterns & Targeted Drills:**
  - Clusters your MQM error history into recurring patterns with quick fix rules.
  - Generates short 3–5 sentence drills targeting your weakest patterns with instant feedback.
- **Delayed Re-translation (3 / 7 / 21 Days):**
  - Automatically queues sentences with `Major` errors for hint-free re-translation at spaced intervals.
- **Focused Passage Length:** Extracts natural Vietnamese passages of ~150 segmented words (130–170 words) from RSS feeds or pasted text.
- **AI Speaking Practice & Quick Translate:** Practice conversations with AI feedback and translate snippets with vocabulary notes.
- **Anki Sync (FSRS) & Local Storage:** Sync L1 → L2 flashcards to Anki via **AnkiConnect** for FSRS spaced repetition, with SQLite persistence.

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn, Pydantic, SQLite
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide React
- **Deployment:** Cloudflare Workers (Frontend), Render (Backend), Docker & Docker Compose, Nginx

## Access the App

- **Production:** [https://dailytranslate.haxuankhang194.workers.dev/](https://dailytranslate.haxuankhang194.workers.dev/)

## Quick Start with Docker (Local)

1. Open **Docker Desktop** on your machine.
2. Run `start.bat` or execute the following in the project root:
   ```powershell
   docker compose up -d --build
   ```
3. Open your browser at `http://localhost:3001` (local container).
   - Lessons and settings are persisted in `backend/data/daily_translate.db`.
   - If you use **AnkiConnect** on the host machine from inside Docker, set the AnkiConnect URL in Settings to `http://host.docker.internal:8765`.
4. To stop the containers when you finish:
   ```powershell
   docker compose down
   ```

## Manual Setup (Local Development)

### Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```
