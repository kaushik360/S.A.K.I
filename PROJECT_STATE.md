# SAKI - Complete Project State & Handover Document

**Project**: SAKI - Personal AI Companion  
**Current Version**: 2.0.1  
**Date**: November 8, 2026  
**Status**: Stage 3 Complete (Memory System Fixed) - Ready for Stage 4 (Voice System)  
**Developer**: Building as learning project + portfolio piece  

---

## Executive Summary

SAKI is a fully functional personal AI companion with:
- ✅ **Intelligent conversation** via Groq API (GPT-OSS 20B model)
- ✅ **Conversation persistence** (save/load chats as JSON)
- ✅ **Long-term memory system** (AI-assisted extraction, persistent storage, intelligent retrieval)
- ✅ **Cross-session context** (remembers facts across different days)
- ✅ **User control** (commands for memory management)

**Total Codebase**: ~1,600 lines of Python  
**Architecture**: Modular, clean, well-documented  
**Current Platform**: Windows desktop, terminal-based  
**Next Stage**: Voice interaction (Stage 4)

---

## Project Vision & Roadmap

### Long-Term Vision
Build a highly capable personal AI companion with:
- ChatGPT-like reasoning and coding abilities
- Natural voice-based interaction (similar to Google Home but smarter)
- Strong persistent memory of conversations, preferences, projects, tasks
- Permission-based proactive behavior (greetings, reminders, updates)
- 3D avatar with emotions and lip-sync
- Future smart-home integration

### Development Philosophy
- **Build brain before body** - Function over form initially
- **Learn while building** - Understand every component
- **Modular architecture** - Easy to maintain and extend
- **Security-first** - Never expose secrets
- **Momentum-focused** - Ship working features, document for study later

### Completed Stages

#### Stage 1 - Core AI ✅ (Day 1)
- Basic chat interface
- Groq API integration
- Conversation history during session
- Error handling
- Terminal UI with commands

#### Stage 2 - Conversation Persistence ✅ (Day 2) 
- Save conversations to JSON
- List saved conversations
- Load previous conversations
- Auto-save on exit

#### Stage 3 - Intelligent Long-Term Memory ✅ (Day 2-3)
- AI-assisted memory extraction
- Persistent JSON storage with backup
- Intelligent retrieval (keyword + meta-query)
- Memory injection into AI context
- User commands (list, search, stats, dedupe, clear)
- Duplicate detection with fuzzy matching

### Upcoming Stages

#### Stage 4 - Voice System (NEXT)
- Speech-to-text input (cloud API initially)
- Text-to-speech output
- Push-to-talk interaction
- Wake word detection (later phase)

#### Stage 5 - 3D Avatar
- Import existing GLB model
- Display in application
- Blinking and idle animations
- Facial expressions
- Lip-sync with speech

#### Stage 6 - Proactive Intelligence
- Reminders and notifications
- Task tracking
- Permission-based check-ins
- Quiet hours and user controls

#### Stage 7 - Smart Home Integration
- Home Assistant or similar
- Confirmation for consequential actions

---

## Technical Architecture

### Technology Stack

**Core:**
- Python 3.10.7
- Groq API (GPT-OSS 20B model)
- JSON for data persistence
- Git for version control

**Libraries:**
```
groq==0.11.0
python-dotenv==1.0.0
```

**Platform:**
- Windows 10/11
- Terminal-based interface (PowerShell/CMD)
- Local-first storage

### Project Structure

```
SAKI/
├── src/                          # Source code
│   ├── main.py                   # Entry point, conversation loop
│   ├── config.py                 # Configuration & settings
│   ├── ai_handler.py             # Groq API communication
│   ├── conversation_manager.py   # Save/load conversations
│   ├── memory_manager.py         # Memory orchestration
│   ├── memory_store.py           # Memory CRUD operations
│   └── memory_extractor.py       # AI-assisted extraction
│
├── data/                         # Local data storage
│   ├── conversations/            # Saved conversation JSON files
│   └── memory/                   # Long-term memory storage
│       ├── memories.json         # All memories (single file)
│       └── memories_backup.json  # Auto-backup
│
├── docs/                         # Documentation
│   ├── README.md                 # Documentation index
│   ├── How_to_Run_SAKI.md       # User guide
│   ├── Stage_1_Summary.md       # Stage 1 details
│   ├── Stage_3_Summary.md       # Stage 3 details
│   ├── Stage_3_Fixes.md         # Bug fixes log
│   ├── Python_Basics.md         # Python concepts learned
│   ├── APIs_and_AI.md           # API integration concepts
│   ├── Architecture_Decisions.md # Technical decisions
│   ├── Concepts_To_Study_Later.md # Advanced concepts
│   ├── Learning_Progress.md     # Achievement tracker
│   ├── Day_1_Progress.md        # Day 1 summary
│   └── Day_2_Quick_Progress.md  # Day 2 summary
│
├── .env                         # API keys (Git-ignored)
├── .gitignore                   # Git exclusions
├── requirements.txt             # Python dependencies
├── CHANGELOG.md                 # Version history
├── README.md                    # Project overview
├── TESTING.md                   # Testing guide
├── PROJECT_STATE.md            # This document
├── test_memory_integration.py  # Integration test script
├── cleanup_duplicates.py       # Utility script
└── test_meta_query.py          # Meta-query test script
```

### Module Responsibilities

#### `main.py` (~220 lines)
**Purpose**: Application entry point and conversation loop

**Key Functions:**
- `main()` - Initializes all components, runs conversation loop
- `print_welcome()` - Displays welcome message and commands

**Command Handling:**
- Conversation: `exit`, `quit`, `clear`
- Persistence: `save`, `list`, `load`
- Memory: `memory`, `memory list`, `memory search`, `memory stats`, `memory dedupe`, `memory clear`

**Flow:**
1. Initialize config, AI handler, conversation manager, memory manager
2. Loop: Get user input → Process commands OR get AI response
3. For AI responses: Retrieve memories → Inject into context → Get response → Extract new memories
4. Maintain conversation history (limited to MAX_HISTORY)

#### `config.py` (~60 lines)
**Purpose**: Configuration and settings management

**Key Settings:**
- `GROQ_API_KEY` - Loaded from .env
- `MODEL_NAME` - "openai/gpt-oss-20b"
- `SYSTEM_PROMPT` - SAKI's personality and memory awareness
- `MAX_HISTORY` - Conversation history limit (10 exchanges)

**Functions:**
- `validate()` - Ensures API key exists before starting

#### `ai_handler.py` (~110 lines)
**Purpose**: Groq API communication

**Key Functions:**
- `__init__()` - Initializes Groq client with API key
- `get_response(user_message, conversation_history, memories)` - Main AI interaction
  - Builds message list with system prompt
  - Injects memories into system prompt if provided
  - Calls Groq API
  - Returns AI response or error message
- `test_connection()` - Validates API connectivity

**API Parameters:**
- `temperature=0.7` - Balanced creativity
- `max_tokens=1000` - Response length limit

#### `conversation_manager.py` (~100 lines)
**Purpose**: Conversation save/load operations

**Key Functions:**
- `save_conversation(history, title)` - Saves to JSON with timestamp
- `load_conversation(filename)` - Loads messages from JSON
- `list_conversations()` - Returns metadata for all saved conversations
- `delete_conversation(filename)` - Removes a conversation file

**File Format**: `YYYYMMDD_HHMMSS_title.json`

**Data Structure:**
```json
{
  "timestamp": "20261107_235220",
  "title": "my_chat",
  "messages": [...],
  "message_count": 10
}
```

#### `memory_store.py` (~400 lines)
**Purpose**: Low-level memory CRUD operations

**Key Functions:**
- `add_memory(content, category, source, confidence, metadata)` - Stores new memory with duplicate detection
- `get_memory(memory_id)` - Retrieves specific memory
- `get_all_memories()` - Returns all memories
- `get_memories_by_category(category)` - Filters by category
- `search_memories(query, limit)` - Keyword-based search with scoring
- `update_memory(memory_id, ...)` - Updates existing memory
- `delete_memory(memory_id)` - Removes memory
- `clear_all_memories()` - Deletes all (with caution)
- `get_stats()` - Returns statistics

**Duplicate Detection:**
- Exact match check (case-insensitive)
- Fuzzy matching: 70% word overlap threshold
- Prevents similar memories ("preparing" vs "studying")

**Memory Categories:**
- `personal` - Basic facts (name, age, location)
- `preferences` - Likes, dislikes, favorites
- `goals` - Objectives, targets, exams
- `interests` - Hobbies, topics
- `projects` - Ongoing work
- `decisions` - Important choices
- `learning` - Study topics, courses

**Memory Structure:**
```json
{
  "id": "uuid-string",
  "content": "User is preparing for MHT CET 2027",
  "category": "goals",
  "created_at": "2026-11-07T22:47:12.300873",
  "updated_at": "2026-11-07T22:47:12.300873",
  "source": null,
  "confidence": "high",
  "metadata": {}
}
```

#### `memory_extractor.py` (~250 lines)
**Purpose**: AI-assisted memory extraction from conversations

**Key Functions:**
- `extract_memories(user_message, assistant_message)` - Analyzes conversation for important info
- `should_extract(message_count)` - Throttling logic

**Extraction Strategy:**
- Uses Groq API with specialized extraction prompt
- Identifies: personal facts, preferences, goals, interests, projects, decisions, learning
- Returns JSON with extracted memories
- Filters sensitive information (passwords, API keys, etc.)

**Throttling Schedule:**
- Messages 1, 2, 3: Extract (capture early info like names)
- Messages 5, 10: Extract
- Then every 5 messages
- **On exit**: Force extraction of last exchange

**Safety Features:**
- Sensitive pattern detection (regex-based)
- Skips very short messages (< 3 words)
- JSON validation
- Confidence scoring

#### `memory_manager.py` (~200 lines)
**Purpose**: High-level memory orchestration

**Key Functions:**
- `extract_and_store(user_msg, asst_msg, source)` - Coordinates extraction and storage
- `get_relevant_memories(query, limit)` - Retrieves memories for context
  - **Meta-query detection**: Keyword-based matching for "what do you know about me" etc.
  - **Normal queries**: Keyword search
- `format_memories_for_context(memories)` - Formats for AI injection
- `list_all_memories(category)` - User-facing list
- `search_memories(query)` - User-facing search
- `delete_memory(memory_id)` - User-facing delete
- `clear_all_memories()` - User-facing clear
- `get_statistics()` - User-facing stats

**Meta-Query Detection** (Important!)
Detects when user asks about their stored info using:
- Keyword combinations: (know, about, me), (remember, about, me), etc.
- Exact phrases: "what do you know", "do you remember me", etc.
- Returns ALL memories instead of searching

---

## Data Flow

### Conversation with Memory

```
1. User types message
   ↓
2. Check if command (exit, save, memory, etc.)
   ↓ (if not command)
3. memory_manager.get_relevant_memories(message)
   ↓
   3a. If meta-query: return all memories
   3b. If normal: search by keywords
   ↓
4. Retrieved memories formatted as text
   ↓
5. ai_handler.get_response(message, history, memories)
   ↓
   5a. Build system prompt with memory context
   5b. Add conversation history
   5c. Add user message
   5d. Call Groq API
   ↓
6. Display AI response
   ↓
7. memory_manager.extract_and_store(user_msg, ai_msg)
   ↓
   7a. Check throttling (should extract?)
   7b. memory_extractor.extract_memories()
   7c. Call Groq API with extraction prompt
   7d. Parse JSON response
   7e. For each extracted memory:
       - memory_store.add_memory()
       - Check duplicates (fuzzy matching)
       - Save to memories.json
   ↓
8. Add to conversation_history
   ↓
9. Loop back to step 1
```

### Save/Load Flow

```
Save:
1. User types "save"
2. Prompt for title (optional)
3. conversation_manager.save_conversation()
4. Write to data/conversations/YYYYMMDD_HHMMSS_title.json

Load:
1. User types "load"
2. conversation_manager.list_conversations()
3. Display numbered list
4. User enters number
5. conversation_manager.load_conversation()
6. Replace current conversation_history
7. Continue chatting with restored context
```

---

## Configuration & Secrets

### Environment Variables (.env)
```
GROQ_API_KEY=gsk_your_actual_key_here
```

**Important:**
- `.env` is Git-ignored (protected)
- `.env.example` shows template (committed)
- Never hardcode API keys in source code

### API Key Management
- Loaded via `python-dotenv`
- Validated on startup
- Used only in `ai_handler.py` and `memory_extractor.py`

---

## User Commands

### Conversation Commands
| Command | Action |
|---------|--------|
| `exit`, `quit`, `bye` | End session (prompts to save) |
| `clear` | Clear conversation history |
| `save` | Save current conversation |
| `list` | List saved conversations |
| `load` | Load a previous conversation |

### Memory Commands
| Command | Action |
|---------|--------|
| `memory` | Show memory command menu |
| `memory list` | Display all stored memories |
| `memory search` | Search memories by keyword |
| `memory stats` | Show memory statistics |
| `memory extract` | Force extraction from last message |
| `memory dedupe` | Remove duplicate memories |
| `memory clear` | Clear all memories (requires YES confirmation) |

### Special Queries
These trigger full memory retrieval:
- "what do you know about me?"
- "what all do you know about me?"
- "what do you remember about me?"
- "tell me what you know"
- "what information do you have about me?"
- "do you remember me?"

---

## Current State & Known Issues

### What Works Perfectly ✅
- AI conversation with context
- Conversation save/load
- Memory extraction from conversations
- Memory persistence across sessions
- Memory retrieval (keyword + meta-query)
- Memory injection into AI responses
- Duplicate detection (fuzzy matching)
- All user commands
- Error handling
- API rate limiting (throttled extraction)

### Known Limitations ⚠️

#### 1. ~~Search Accuracy~~ ✅ FIXED (Nov 8, 2026)
**Previous Issue**: SAKI full form queries weren't retrieving memories
- Query "whats your full form" returned 0 results despite 2 relevant memories existing
- Root cause: Keyword matching too strict (required exact "full form" substring)

**Fix Applied**: Enhanced SAKI-query detection in `memory_manager.py`
- Added flexible keyword matching: 'your full', 'fullform', 'saki stand', etc.
- Now checks for ANY keyword in query (case-insensitive)
- Tests confirm all variations work: "whats your full form", "saki full form", etc.

**Remaining Limitation**: General keyword matching can still miss semantic similarities
- Example: "exam preparation" ≠ "studying for test" (different words, same meaning)
- **Current State**: Works for 90% of cases, SAKI-specific queries work 100%
- **Future Fix**: Add semantic search with embeddings/vector database

#### 2. ~~Sensitive Pattern False Positives~~ ✅ FIXED (Nov 8, 2026)
**Previous Issue**: Legitimate phrases being blocked from extraction
- Phrases like "no secret code-words" triggered false positives
- Pattern `r'\bsecret[_\s]?(key|token|password|code)\b'` was too broad

**Fix Applied**: More specific sensitive patterns in `memory_extractor.py`
- Now requires assignment operators: `secret_key=` or `password:` 
- Removed "code" from secret detection (was blocking "secret code" in sentences)
- Tests confirm: normal phrases pass through, actual credentials still blocked

#### 3. Extraction Quality Varies
**Issue**: Depends on AI model output quality
- May occasionally miss important info
- May rarely extract irrelevant info

**Mitigation**: User can delete unwanted memories via `memory list` + manual deletion

**Note**: Extraction now happens more aggressively (messages 1-3) and on exit to reduce missed info

#### 4. No Memory Editing UI
**Issue**: Can delete but not edit memories directly

**Workaround**: Delete wrong memory, tell SAKI corrected information

**Future**: Add `memory edit` command

#### 5. Duplicate Detection Not Perfect
**Issue**: 70% threshold may miss some semantic duplicates

**Example**: "preparing for exam" vs "studying for test" (only ~40% word overlap)

**Mitigation**: `memory dedupe` command for manual cleanup

**Future**: Use embeddings for semantic similarity

---

## Testing

### Quick Smoke Test
```bash
python src\main.py

# Test memory
memory list

# Test meta-query
what do you know about me?

# Test stats
memory stats

# Exit
exit
```

### Full Test Suite
See `TESTING.md` for comprehensive test scenarios

### Integration Test
```bash
python test_memory_integration.py
```

---

## Git Repository

### Commit History
- 20+ meaningful commits
- Clear commit messages
- Staged development (Stage 1 → 2 → 3)

### Branches
- `master` - Main development branch (current)

### Important Commits
1. Initial commit: Project structure
2. Stage 1 complete: Basic AI chat
3. Stage 2 complete: Conversation persistence
4. Stage 3 Milestones 1-3: Memory system core
5. Stage 3 Milestone 4: Integration
6. Stage 3 fixes: Meta-query detection, duplicate handling

---

## Performance

### Response Times
- Memory retrieval: <10ms (local search)
- AI response: 1-3 seconds (API call)
- Memory extraction: 1-2 seconds (API call)
- Save/load: <50ms (JSON I/O)

### Resource Usage
- Memory: <100MB RAM
- Storage: ~5KB per 10 memories
- No GPU required (cloud inference)

### API Usage (Groq Free Tier)
- Conversation: 1 call per user message
- Extraction: 1 call per eligible message (throttled)
- Typical session: 5-10 total API calls
- Rate limits: Handled gracefully

---

## Security & Privacy

### API Key Protection
- ✅ Stored in `.env` (Git-ignored)
- ✅ Never hardcoded in source
- ✅ Not exposed in error messages
- ✅ Loaded via environment variables

### Data Privacy
- ✅ All data stored locally (`data/` folder)
- ✅ No telemetry or analytics
- ✅ User controls all deletions
- ⚠️ Data sent to Groq API for processing (cloud)

### Sensitive Information Handling
- Extraction filters patterns: password, API key, credit card, SSN
- Memories stored in plaintext JSON (local only)
- No encryption (local storage assumed secure)

---

## Development Environment

### Requirements
- Python 3.10+
- Windows 10/11 (cross-platform possible)
- Internet connection (for Groq API)
- Groq API key (free tier)

### Setup Instructions
```bash
# Clone/download project
cd D:\SAKI

# Install dependencies
pip install -r requirements.txt

# Create .env file
copy .env.example .env
# Edit .env and add your Groq API key

# Run SAKI
python src\main.py
```

### Development Tools Used
- Python 3.10.7
- Git 2.52
- VS Code (or any text editor)
- PowerShell/CMD terminal

---

## Code Quality

### Architecture Principles
- **Modular design**: Each module has single responsibility
- **Clean separation**: Storage ≠ Extraction ≠ Orchestration
- **Error handling**: Try-except blocks throughout
- **Type hints**: Used where helpful (Optional, List, Dict)
- **Comments**: Docstrings for all classes and functions
- **Constants**: Configuration centralized in config.py

### Code Style
- PEP 8 compliant (mostly)
- Descriptive variable names
- Clear function names (verb-object pattern)
- Inline comments for complex logic

### Testing
- Manual testing throughout development
- Integration test script (`test_memory_integration.py`)
- Test utilities (`test_meta_query.py`, `cleanup_duplicates.py`)

---

## Documentation

### For Users
- `README.md` - Project overview
- `docs/How_to_Run_SAKI.md` - User guide
- `TESTING.md` - Testing guide

### For Developers
- `docs/Architecture_Decisions.md` - Technical decisions
- `docs/Stage_1_Summary.md` - Stage 1 details
- `docs/Stage_3_Summary.md` - Stage 3 details
- `docs/Stage_3_Fixes.md` - Bug fixes log
- `PROJECT_STATE.md` - This document

### For Learning
- `docs/Python_Basics.md` - Python concepts
- `docs/APIs_and_AI.md` - API integration
- `docs/Concepts_To_Study_Later.md` - Advanced topics
- `docs/Learning_Progress.md` - Achievement tracker

---

## Next Steps for Continuation

### Immediate Tasks
1. Test all features work correctly
2. Review Stage 3 fixes (meta-query detection)
3. Understand memory flow (read `docs/Stage_3_Summary.md`)

### Stage 4 Planning (Voice System)

#### Recommended Approach
1. **Research phase**: 
   - Speech-to-text options (Whisper API, Google Speech, Azure)
   - Text-to-speech options (gTTS, pyttsx3, ElevenLabs)
   - Consider free tiers and quality

2. **Architecture phase**:
   - Create `src/voice_handler.py` for audio I/O
   - Create `src/speech_recognition_handler.py` for STT
   - Create `src/speech_synthesis_handler.py` for TTS
   - Maintain modular design

3. **Implementation phase**:
   - Start with push-to-talk (simpler than wake word)
   - Test STT accuracy
   - Test TTS naturalness
   - Integrate with existing main loop

4. **Integration phase**:
   - Add voice mode toggle in main.py
   - Maintain text mode for fallback
   - Handle audio errors gracefully

### Key Decisions Needed

#### Speech-to-Text
- **Cloud option**: Whisper API (OpenAI), Google Speech-to-Text
  - Pros: Better accuracy
  - Cons: Requires internet, API costs
  
- **Local option**: Vosk, Whisper (local)
  - Pros: Privacy, offline, free
  - Cons: Lower accuracy, setup complexity

**Recommendation**: Start with cloud (Whisper API), add local later

#### Text-to-Speech
- **Cloud option**: ElevenLabs, Azure TTS
  - Pros: Natural voices
  - Cons: API costs, rate limits
  
- **Local option**: pyttsx3, gTTS
  - Pros: Free, offline
  - Cons: Robotic voices

**Recommendation**: pyttsx3 for quick start, upgrade to ElevenLabs later

#### Audio Input
- Push-to-talk (Space bar / specific key) initially
- Wake word ("Hey SAKI") in later phase (requires always-listening)

---

## Handover Checklist

When continuing with another AI:

### Context to Provide
- ✅ This PROJECT_STATE.md document
- ✅ Project vision and roadmap
- ✅ Current architecture (all 7 modules explained)
- ✅ Data flow diagrams
- ✅ Known issues and limitations
- ✅ Stage 4 planning recommendations

### Files to Review
1. `src/main.py` - Entry point and command loop
2. `src/memory_manager.py` - Memory orchestration logic
3. `src/memory_store.py` - Storage implementation
4. `docs/Architecture_Decisions.md` - Why choices were made
5. `docs/Stage_3_Summary.md` - Recent work details

### Important Context
1. **Development philosophy**: Momentum-focused, document for study later
2. **User is learning**: Building project to understand AI systems
3. **Modular design**: Never break existing stages when adding new features
4. **Security first**: API keys always in .env, never hardcoded
5. **Test after each milestone**: Ensure nothing breaks

### Commands to Try
```bash
# Verify everything works
python src\main.py

# Check memory state
memory list

# Test meta-query
what do you know about me?

# Exit
exit
```

---

## Final Notes

### Achievements So Far 🎉
- Built a fully functional AI companion from scratch
- Implemented intelligent long-term memory system
- Created clean, modular, maintainable architecture
- Comprehensive documentation for learning and handover
- Security-focused design (no exposed secrets)
- User-friendly commands and error handling

### Project Stats
- **Total lines of code**: ~1,600
- **Documentation files**: 15+
- **Git commits**: 20+
- **Development time**: 3 sessions (~10-12 hours)
- **Stages completed**: 3/7

### Why This Project Is Special
1. **Educational**: Every component is documented and explained
2. **Practical**: Actually useful as a personal AI assistant
3. **Extensible**: Clean architecture ready for voice, GUI, smart home
4. **Portfolio-ready**: Demonstrates AI integration, software architecture, full-stack thinking

---

## Contact & Resources

### Project Location
```
D:\SAKI\
```

### Key Files for Quick Start
- `src\main.py` - Run this to start SAKI
- `README.md` - Project overview
- `TESTING.md` - How to test features
- `docs\Stage_3_Summary.md` - Latest stage details

### Git Repository
- Branch: `master`
- All commits preserved with clear messages
- Ready for GitHub push (ensure .env is ignored)

---

**End of Project State Document**

**Version**: 2.0.0  
**Last Updated**: November 7, 2026  
**Status**: Stage 3 Complete, Stage 4 Ready  

Continue building SAKI with confidence - the foundation is solid! 🚀
