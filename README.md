# SAKI - Personal AI Companion

**S**mart **A**I **K**ompanion **I**nterface

## About
SAKI is my personal AI companion project - a portfolio piece and practical tool that combines:
- ChatGPT-like intelligence
- Voice interaction
- Persistent memory
- 3D avatar (future)
- Smart home integration (future)

## Current Status

**Stage 3 - Intelligent Long-Term Memory** ✅ **COMPLETE!**
- [x] AI-assisted memory extraction
- [x] Persistent JSON storage with backup
- [x] Intelligent context retrieval
- [x] Memory injection into AI responses
- [x] User commands (list, search, stats, clear)
- [x] Cross-session persistence
- [x] Privacy-focused local storage

**Stage 2 - Conversation Persistence** ✅ **COMPLETE!**
- [x] Save/load conversations
- [x] Auto-save on exit
- [x] Interactive conversation picker

**Stage 1 - Core AI** ✅ **COMPLETE!**
- [x] Project setup
- [x] Basic chat functionality
- [x] Groq API integration (GPT-OSS 20B)
- [x] Conversation history during session
- [x] Error handling
- [x] Interactive terminal interface

**🎉 SAKI now has intelligent, persistent memory!**

### Try it now:
```powershell
cd D:\SAKI
python src\main.py
```

Tell SAKI about your goals, then close and reopen - it remembers!

See `docs/Stage_3_Summary.md` for complete documentation.

## Tech Stack
- **Language**: Python 3.10
- **AI Model**: Groq API (Llama 3)
- **Future**: Voice, 3D avatar, memory system

## Setup Instructions
1. Install dependencies: `pip install -r requirements.txt`
2. Create `.env` file with your Groq API key
3. Run: `python src/main.py`

## Documentation
See `docs/` folder for learning notes and architecture details.

---
Built with curiosity and determination 🚀
