# Architecture Decisions

This document tracks major technical decisions and their rationale.

---

## Stage 1 - Core AI

### Decision: Modular file structure (config, ai_handler, main)
**Why**: Separation of concerns makes code easier to test, modify, and understand. Each module has one clear responsibility.

### Decision: Groq API over local models
**Why**: 
- Free tier available
- No GPU/VRAM requirements on your laptop
- Fast inference speeds
- Easy to switch to other providers later

### Decision: Environment variables for secrets
**Why**: Security - prevents accidental exposure of API keys in Git or screenshots.

### Decision: Conversation history as list of dicts
**Why**: Matches OpenAI/Groq API format exactly. Easy to serialize and send directly to API.

### Decision: GPT-OSS 20B model
**Why**: Available on free tier, good balance of speed and quality, open-source.

---

## Stage 2 - Persistent Memory

### Decision: JSON for storage (not SQLite or database)
**Why**: 
- Human-readable for debugging
- Simple for small scale
- No additional dependencies
- Easy to export/import
- Can migrate to database later if needed

### Decision: Timestamp-based filenames
**Why**: Guarantees uniqueness, provides chronological sorting, no collision risk.

### Decision: Store full conversation, not incremental
**Why**: Simplicity - each file is self-contained. Trade: slight disk space for simplicity.

### Decision: Pathlib over os.path
**Why**: Modern Python standard, cleaner syntax, cross-platform by default.

---

## Stage 3 - Voice (Planned)

### Decision: Cloud speech services initially (not local)
**Why**: Better accuracy, no model downloads, easier setup. Can add local option later.

### Decision: Push-to-talk before wake word
**Why**: Simpler implementation, avoids false triggers, lower resource usage.

---

## Stage 3 - Intelligent Long-Term Memory

### Decision: Three-module architecture (store, extractor, manager)
**Why**: 
- Separation of concerns: storage ≠ extraction ≠ orchestration
- Easy to test each component independently
- Can swap extraction method without touching storage
- Manager provides clean API for main.py

### Decision: Single JSON file for memories (not one file per memory)
**Why**:
- Simpler than filesystem traversal for search
- Human-readable for debugging
- Atomic save operations with backup
- Easy migration path to SQLite later
- Small data size (thousands of memories = few MB)

### Decision: AI-assisted extraction via Groq
**Why**:
- Leverages existing API integration (no new dependencies)
- Uses AI intelligence for semantic understanding
- More reliable than regex/keyword-only approaches
- Respects free-tier limits with throttling

### Decision: Keyword-based retrieval (Phase 1)
**Why**:
- Simple and fast
- No embedding models or vector DB needed
- Works for 80% of use cases
- Can upgrade to semantic search later if needed

### Decision: Extraction throttling (every 2nd, 5th, 10th message, then every 5)
**Why**:
- Balances API usage with memory capture
- Prevents rate limiting
- Reduces noise from trivial exchanges
- User can always manually trigger with future command

### Decision: Silent auto-storage (no confirmation prompts)
**Why**:
- Non-disruptive to conversation flow
- User can review with `memory list` anytime
- Easy deletion if unwanted
- Avoids "are you sure?" fatigue

### Decision: Inject memories into system prompt
**Why**:
- AI sees memories as "background knowledge"
- Doesn't pollute conversation history
- More token-efficient than user messages
- Natural integration with existing prompts

---

## Future Considerations

### When to migrate to database?
- When search becomes slow (>1000 conversations)
- When need complex queries
- When adding multi-user support

### When to add local AI models?
- For complete privacy
- For offline usage
- When free API limits are too restrictive

### When to add caching?
- If API costs become significant
- For offline mode
- For frequently repeated queries

---

**Note**: These decisions can be revisited as SAKI evolves.
