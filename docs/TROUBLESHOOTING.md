# SAKI TROUBLESHOOTING GUIDE

## Connection Issues

### Problem: "WebSocket connection error" or "Not connected to server"

**Solution 1: Verify Backend is Running**
```powershell
# Check if backend is responding
curl http://localhost:8000/health
```
Should return: `{\"status\":\"healthy\"...}`

If not running:
```bash
cd D:\SAKI
python src/api_server.py
```

**Solution 2: Hard Refresh Browser**
- Press `Ctrl + Shift + R` (Windows)
- Or `Ctrl + F5`
- This clears cached JavaScript

**Solution 3: Check Firewall**
- Windows Firewall may block ports 8000 or 5174
- Allow Python and Node.js through firewall

**Solution 4: Verify WebSocket URL**
- Open browser DevTools (F12)
- Check Console for WebSocket errors
- URL should be: `ws://localhost:8000/ws`

---

## TypeScript Build Errors

### Problem: `npm run build` fails

**Solution:**
```bash
cd frontend
npm install
npm run build
```

If errors persist, check:
- Node.js version: `node --version` (need 18+)
- Clear cache: `npm cache clean --force`

---

## Backend Won't Start

### Problem: `python src/api_server.py` crashes

**Check 1: Python Version**
```bash
python --version
```
Need Python 3.10+

**Check 2: Dependencies**
```bash
pip install -r requirements.txt
```

**Check 3: API Keys**
- Check `.env` file exists
- Verify `GROQ_API_KEY` is set
- Verify `FISH_API_KEY` is set (for voice)

**Check 4: Port Already in Use**
```powershell
# Kill process on port 8000
Get-Process -Id (Get-NetTCPConnection -LocalPort 8000).OwningProcess | Stop-Process -Force
```

---

## Frontend Won't Start

### Problem: `npm run dev` fails

**Solution 1: Install Dependencies**
```bash
cd frontend
npm install
```

**Solution 2: Port Already in Use**
Vite will automatically try another port (5174, 5175, etc.)

**Solution 3: Clear Node Modules**
```bash
cd frontend
rm -r node_modules
npm install
```

---

## Quick Status Check

Run this anytime:
```powershell
powershell -ExecutionPolicy Bypass -File check_status.ps1
```

---

## Complete Reset

If nothing works, do a complete restart:

```powershell
# 1. Stop all processes
Get-Process -Name python | Stop-Process -Force
Get-Process -Name node | Stop-Process -Force

# 2. Wait 5 seconds
Start-Sleep -Seconds 5

# 3. Start fresh
# Terminal 1
cd D:\SAKI
python src/api_server.py

# Terminal 2
cd D:\SAKI\frontend
npm run dev

# 4. Hard refresh browser (Ctrl+Shift+R)
```

---

## Common Error Messages

| Error | Cause | Solution |
|-------|-------|----------|
| `Connection refused` | Backend not running | Start `python src/api_server.py` |
| `CORS error` | Wrong origin | Check CORS settings in api_server.py |
| `Module not found` | Missing dependencies | Run `pip install -r requirements.txt` |
| `TypeScript error` | Build failed | Run `npm run build` to see errors |
| `Port in use` | Process already running | Kill old process or use different port |

---

## Still Having Issues?

1. Check browser console (F12) for JavaScript errors
2. Check backend terminal for Python errors
3. Verify `.env` file has correct API keys
4. Try the CLI mode: `python src/main.py` (should work independently)
5. Review logs in both terminal windows

---

## Success Checklist

- [ ] Backend shows: `🤖 SAKI API Server Started`
- [ ] Frontend shows: `Local: http://localhost:5174/`
- [ ] Browser shows: `● ONLINE` (top right)
- [ ] Chat input is enabled (not grayed out)
- [ ] Can type and send messages

If all checked ✅ - **SAKI IS WORKING!** 🎉

---

**Last Updated:** November 10, 2026
