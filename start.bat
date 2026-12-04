@echo off
cd /d "%~dp0"
echo Dang khoi dong DailyTranslate...
docker compose up -d
if %errorlevel% neq 0 (
    echo.
    echo [LOI] Khong the chay Docker. Hay dam bao Docker Desktop dang mo!
    pause
    exit /b 1
)

powershell -NoProfile -Command "for ($i=0; $i -lt 15; $i++) { try { $r = Invoke-RestMethod -Uri 'http://localhost:3001/api/health' -TimeoutSec 2; if ($r.status -eq 'ok') { break } } catch {}; Start-Sleep -Seconds 1 }"
start "" http://localhost:3001
