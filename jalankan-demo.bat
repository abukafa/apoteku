@echo off
title Apoteku Demo Launcher
color 0A

echo =================================================================
echo           APOTEKU - CLIENT DEMO SYSTEM LAUNCHER
echo =================================================================
echo.
echo [1/3] Menjalankan Backend Elysia (Port 3001) ^& Frontend Vite (Port 5173)...
start "Apoteku Dev Server" cmd /k "bun --filter @apoteku/backend --filter @apoteku/web --parallel run dev"

echo.
echo [2/3] Menunggu server Vite siap (Port 5173 / 5174)...
set "TARGET_PORT=5173"
for /L %%i in (1,1,10) do (
  netstat -ano | findstr "LISTENING" | findstr ":5173 " >nul && (
    set "TARGET_PORT=5173"
    goto :server_ready
  )
  netstat -ano | findstr "LISTENING" | findstr ":5174 " >nul && (
    set "TARGET_PORT=5174"
    goto :server_ready
  )
  timeout /t 1 /nobreak >nul
)
:server_ready
echo Server frontend terdeteksi aktif di port %TARGET_PORT%.

echo.
echo [3/3] Mengaktifkan Cloudflare Tunnel Publik HTTPS (Gratis ^& Unlimited)...
set "PATH=%PATH%;C:\Program Files (x86)\cloudflared;C:\Program Files\cloudflared"
where cloudflared >nul 2>&1
if not errorlevel 1 (
  start "Apoteku Cloudflare Tunnel" cmd /k "cloudflared tunnel --url http://127.0.0.1:%TARGET_PORT%"
) else (
  start "Apoteku Cloudflare Tunnel" cmd /k "npx cloudflared tunnel --url http://127.0.0.1:%TARGET_PORT%"
)

echo.
echo =================================================================
echo                      SISTEM DEMO SIAP!
echo =================================================================
echo.
echo URL Akses Publik dapat dilihat di jendela "Apoteku Cloudflare Tunnel"
echo (Contoh: https://xxxx-xxxx-xxxx.trycloudflare.com)
echo.
echo URL Akses LAN (Satu Wi-Fi):
echo http://192.168.1.34:%TARGET_PORT%
echo.
echo * Catatan: Cloudflare Tunnel gratis tanpa batas bandwidth dan
echo   langsung membuka aplikasi tanpa halaman peringatan "Visit Site".
echo =================================================================
echo.
pause
