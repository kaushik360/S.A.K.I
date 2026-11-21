# SAKI Status Check
Write-Host ""
Write-Host "=" * 60 -ForegroundColor Cyan
Write-Host "    SAKI STATUS CHECK" -ForegroundColor Cyan
Write-Host "=" * 60 -ForegroundColor Cyan
Write-Host ""

# Check Backend
Write-Host "[1] Backend API (Port 8000)..." -NoNewline
try {
    $response = Invoke-WebRequest -Uri "http://localhost:8000/health" -UseBasicParsing -TimeoutSec 3
    $data = $response.Content | ConvertFrom-Json
    Write-Host " ✅ ONLINE" -ForegroundColor Green
    Write-Host "    AI Model: $($data.ai_model)" -ForegroundColor Gray
    Write-Host "    Voice output: $($data.voice) | Voice input: $($data.stt)" -ForegroundColor Gray
    Write-Host "    Connections: $($data.connections)" -ForegroundColor Gray
} catch {
    Write-Host " ❌ OFFLINE" -ForegroundColor Red
    Write-Host "    Run: python src/api_server.py" -ForegroundColor Yellow
}

Write-Host ""

# Check Frontend
Write-Host "[2] Frontend UI (Port 5173)..." -NoNewline
try {
    Invoke-WebRequest -Uri "http://localhost:5173" -UseBasicParsing -TimeoutSec 3 | Out-Null
    Write-Host " ✅ ONLINE" -ForegroundColor Green
    Write-Host "    URL: http://localhost:5173" -ForegroundColor Gray
} catch {
    Write-Host " ❌ OFFLINE" -ForegroundColor Red
    Write-Host "    Run: cd frontend && npm run dev" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "=" * 60 -ForegroundColor Cyan
Write-Host ""

if ($response) {
    Write-Host "🎉 SAKI is ready! Open http://localhost:5173" -ForegroundColor Green
} else {
    Write-Host "⚠️  Please start both servers first" -ForegroundColor Yellow
}
Write-Host ""
