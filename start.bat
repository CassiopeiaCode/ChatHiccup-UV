@echo off
echo ========================================
echo 语音聊天助手 - 启动脚本
echo ========================================
echo.

echo [1/2] 启动后端 (Edge TTS 代理)...
start "Edge TTS Backend" cmd /k "cd /d %~dp0 && uv run python -m voice_chat.server"

timeout /t 3 /nobreak >nul

echo [2/2] 启动前端 (Vue)...
start "Vue Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo ========================================
echo 启动完成！
echo 后端: http://localhost:8000
echo 前端: http://localhost:5173
echo ========================================
echo.
echo 按任意键关闭此窗口...
pause >nul
