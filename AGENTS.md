# DailyTranslate Workspace Rules

## Docker Build & Deployment
- Sau khi hoàn thành bất kỳ thay đổi mã nguồn nào trong `backend/` hoặc `frontend/` (hoặc cấu hình Docker), **luôn** build lại và khởi động lại các container bằng `docker compose up -d --build` để bản chạy trên Docker luôn cập nhật code mới nhất.
- Kiểm tra trạng thái container sau khi build (`docker compose ps`) trước khi kết thúc tác vụ.
