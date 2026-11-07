# Changelog

All notable changes to SAKI will be documented here.

## [Unreleased]

## [2.0.0] - 2026-11-07

### Added - Stage 3: Intelligent Long-Term Memory
- ✅ **memory_store.py** - CRUD operations for memory persistence
- ✅ **memory_extractor.py** - AI-assisted extraction via Groq
- ✅ **memory_manager.py** - Orchestration layer
- ✅ Automatic memory extraction from conversations
- ✅ Intelligent memory retrieval based on context
- ✅ Memory injection into AI responses
- ✅ User memory commands: list, search, stats, clear
- ✅ JSON-based persistence with auto-backup
- ✅ Duplicate detection and validation
- ✅ Sensitive information filtering
- ✅ Seven memory categories (personal, preferences, goals, interests, projects, decisions, learning)
- ✅ Extraction throttling to respect API limits
- ✅ Cross-session memory persistence

### Modified
- **ai_handler.py** - Added `memories` parameter for context injection
- **main.py** - Integrated memory system and commands

### Milestone
**Stage 3 - Intelligent Long-Term Memory: COMPLETE** 🧠
SAKI now remembers important information across sessions and provides personalized context!

## [1.0.0] - 2026-11-05

### Added
- ✅ Initial project structure
- ✅ Documentation system (Python_Basics.md, APIs_and_AI.md, Learning_Progress.md)
- ✅ Git repository initialization
- ✅ Environment variable management with .env
- ✅ Groq API integration (GPT-OSS 20B model)
- ✅ AI Handler module for API communication
- ✅ Configuration management with config.py
- ✅ Interactive chat interface in main.py
- ✅ Conversation history tracking
- ✅ Error handling for API failures
- ✅ Command system (exit, quit, clear)

### Milestone
**Stage 1 - Core AI: COMPLETE** 🎉
SAKI can now have intelligent conversations using the Groq API!

---

## Version Format
[Stage.Milestone.Patch] - YYYY-MM-DD
