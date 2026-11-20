# Changelog

All notable changes to SAKI will be documented here.

## [Unreleased]

## [2.0.1] - 2026-11-08

### Fixed
- 🔧 **SAKI Full Form Retrieval** - Enhanced query detection for "whats your full form" type queries
  - Added flexible keyword matching (handles "your full", "fullform", "saki stand", etc.)
  - Now retrieves SAKI definition memories 100% reliably
  - Fixed issue where memories existed but weren't being retrieved
- 🔧 **Sensitive Pattern Filter** - Reduced false positives in memory extraction
  - Made patterns more specific (require `:` or `=` for credential detection)
  - Removed "code" from secret detection (was blocking "secret code" in sentences)
  - Legitimate phrases no longer blocked from extraction

### Modified
- **memory_manager.py** - Enhanced `get_relevant_memories()` with better SAKI-query detection (lines 84-110)
- **memory_extractor.py** - More specific `SENSITIVE_PATTERNS` to avoid false positives (lines 30-38)

### Added
- ✅ **test_fullform_fix.py** - Automated test for full form retrieval
- ✅ **test_sensitive_fix.py** - Automated test for sensitive pattern filter
- ✅ **MEMORY_FIX_SUMMARY.md** - Complete documentation of the fixes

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
