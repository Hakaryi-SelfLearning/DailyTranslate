# DailyTranslate Workspace Rules

## Docker Build & Deployment
- Sau khi hoàn thành bất kỳ thay đổi mã nguồn nào trong `backend/` hoặc `frontend/` (hoặc cấu hình Docker), **luôn** build lại và khởi động lại các container bằng `docker compose up -d --build` để bản chạy trên Docker luôn cập nhật code mới nhất.
- Kiểm tra trạng thái container sau khi build (`docker compose ps`) trước khi kết thúc tác vụ.

## Git Commit & Push (Auto-Deploy)
- Sau khi hoàn thành và xác minh mọi thay đổi mã nguồn (pass `pytest` / `npm run build` và cập nhật Docker nếu Docker Desktop đang mở), **luôn** kiểm tra `git status --short` để chắc chắn không lẫn file bí mật (`.env`, `*.db`, key cá nhân), sau đó `git add`, `git commit` với thông điệp ngắn gọn rõ ràng và `git push origin main` để Cloudflare Workers & Render tự động deploy bản mới.
