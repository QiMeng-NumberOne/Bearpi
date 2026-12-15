@echo off
chcp 65001 >nul
set "PROJECT_DIR=%~dp0"
echo Starting FreshChain MQTT broker...
start "FreshChain Broker" /D "%PROJECT_DIR%broker" cmd /c start_broker.bat
timeout /t 2 /nobreak >nul
echo Starting FreshChain dashboard...
start "FreshChain Gateway" /D "%PROJECT_DIR%gateway" cmd /c run_server.bat
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:8080"
echo Dashboard: http://127.0.0.1:8080
echo If the browser shows "connection refused", check the FreshChain Gateway window for errors.
