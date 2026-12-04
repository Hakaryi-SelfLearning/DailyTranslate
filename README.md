# DailyTranslate — Tự học Tiếng Anh Qua Dịch (Việt → Anh)

Ứng dụng web tự học dịch chủ động Việt → Anh theo chu trình **D2R (Draft – Diagnose – Revise – Reflect)**, trích xuất đoạn văn ngắn **~150 từ thực** (130–170 từ) và đồng bộ thẻ **Anki (FSRS)**.

## Tính năng chính

- **Luyện dịch theo chu trình D2R:** Draft (tự dịch) → Diagnose (chẩn đoán lỗi & phân tích) → Revise (chỉnh sửa) → Reflect (rút kinh nghiệm).
- **Đoạn văn ngắn tập trung:** Trích xuất đoạn văn ~150 từ thực (130–170 từ) phù hợp luyện tập hàng ngày.
- **Đồng bộ Anki (FSRS):** Kết nối với Anki qua **AnkiConnect** để lưu từ vựng/cấu trúc và ôn tập theo thuật toán FSRS.
- **Lưu trữ cục bộ:** Toàn bộ dữ liệu bài học và cấu hình được lưu trong SQLite.

## Công nghệ sử dụng

- **Backend:** Python, FastAPI, Uvicorn, Pydantic, SQLite
- **Frontend:** React, TypeScript, Vite, Lucide React
- **Triển khai:** Docker, Docker Compose, Nginx

## Chạy nhanh bằng Docker (Khuyên dùng)

1. Mở **Docker Desktop** trên máy.
2. Chạy file `start.bat` hoặc mở terminal tại thư mục dự án và chạy:
   ```powershell
   docker compose up -d --build
   ```
3. Truy cập: **http://localhost:3001**
   - Dữ liệu bài học & cấu hình được lưu bền vững tại `backend/data/daily_translate.db`.
   - Nếu dùng **AnkiConnect** trên máy host từ trong Docker, hãy đặt AnkiConnect URL trong trang Cài Đặt thành `http://host.docker.internal:8765`.
4. Khi học xong muốn tắt container:
   ```powershell
   docker compose down
   ```

## Chạy thủ công (Local Development)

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
