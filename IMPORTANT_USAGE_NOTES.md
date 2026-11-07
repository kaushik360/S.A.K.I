# ⚠️ IMPORTANT: How to Use SAKI Properly

Critical information to ensure memories are saved correctly.

---

## The #1 Rule: Always Type "exit"

### ❌ DON'T DO THIS:
- Close the terminal window with X button
- Press Ctrl+C then immediately close
- Kill the process

### ✅ DO THIS:
```
You: exit
```

**Why?** Typing `exit` runs the cleanup code that:
1. Extracts final memories
2. Prompts to save conversation
3. Ensures nothing is lost

---

## When Memories Are Extracted

### Automatic Extraction Schedule:
- ✅ **Message 1**: Captures introductions, names
- ✅ **Message 2**: Captures early preferences
- ✅ **Message 3**: Captures early goals
- ✅ **Message 5**: Mid-conversation check
- ✅ **Message 10**: Longer conversation check
- ✅ **Every 5 messages** after that
- ✅ **On exit**: Final extraction (if you type "exit")

### Messages That Get Skipped:
- Message 4
- Messages 6-9
- Messages 11-14
- Etc.

---

## How to Ensure Important Info Is Saved

### Option 1: Tell SAKI Early (Recommended)
```
You: Hi, my name is Kaushik
     💾 New memory: [personal] User's name is Kaushik ← Extracted immediately!
```

### Option 2: Use manual extraction
```
You: Your full form is Superior Autonomous Knitted Intelligence
SAKI: Got it!
You: memory extract  ← Force extraction!
     💭 Extracting memories from last exchange...
     💾 New memory: [personal] SAKI stands for...
     ✅ Stored 1 memory
```

### Option 3: Type "exit" properly
```
You: [important info shared]
You: exit  ← Don't close window!
     💭 Extracting final memories...
     ✅ Stored 1 final memory
```

---

## How to Check If Something Was Saved

```
You: memory list
🧠 Stored Memories (4 total):

1. [goals] User is preparing for MHT CET 2027
2. [projects] User is building SAKI
3. [personal] User's name is Kaushik
4. [personal] SAKI stands for 'Superior Autonomous Knitted Intelligence'
```

If something's missing, use `memory extract` or tell SAKI again.

---

## Common Mistakes & Solutions

### Mistake 1: Closing Window Instead of Typing "exit"
**Problem**: Exit handler doesn't run, final extraction skipped

**Solution**: 
- Always type `exit` or `quit`
- Exit handler will now try to save even on window close (new fix)
- But not guaranteed if force-closed

### Mistake 2: Telling Important Info on Message 4, 6, 7, 8, or 9
**Problem**: These messages are skipped by throttling

**Solution**: Use `memory extract` immediately after

### Mistake 3: Assuming Auto-Save Means Auto-Memory-Save
**Problem**: "save" command only saves conversation, not individual facts

**How it works**:
- `save` = Saves conversation transcript
- Memory extraction = Separate system, runs on schedule
- Both are needed!

### Mistake 4: Not Verifying Memories
**Problem**: You assume something was saved but it wasn't

**Solution**: Run `memory list` after sharing important info

---

## Best Practices

### Starting a Session
```
You: Hi, I'm Kaushik          ← Name extracted on message 1
SAKI: [responds]
You: I'm preparing for MHT CET ← Goal extracted on message 2
SAKI: [responds]
You: I'm building SAKI project ← Project extracted on message 3
```

### During Session
```
You: [important fact]
You: memory extract  ← If uncertain
You: memory list     ← Verify it's there
```

### Ending Session
```
You: exit  ← DON'T close window!
     💭 Extracting final memories...
     💾 Save this conversation? (y/n): y
     ✅ Saved!
```

---

## Testing Memory Persistence

### Test 1: Name Memory
```
Session 1:
You: My name is [your name]
     💾 New memory: [personal] User's name is...
You: exit

Session 2:
You: What's my name?
     🔍 Retrieved 1 relevant memories
SAKI: Your name is [your name]!
```

### Test 2: Preferences
```
Session 1:
You: I prefer dark mode
You: memory extract  ← Force if needed
You: memory list     ← Verify
You: exit

Session 2:
You: What do I prefer?
SAKI: You prefer dark mode
```

---

## Emergency Recovery

### If Memory Not Saved:

**Option 1: Tell SAKI Again**
```
You: As I mentioned before, SAKI stands for Superior Autonomous Knitted Intelligence
     (Said early in conversation - will be extracted)
```

**Option 2: Manual Extraction**
```
You: [repeat the info]
SAKI: [responds]
You: memory extract
```

**Option 3: Add Directly** (Advanced)
Create a Python script like `add_memory.py`:
```python
from memory_store import MemoryStore

store = MemoryStore()
store.add_memory(
    content="Your important information here",
    category="personal",  # or goals, projects, etc.
    confidence="high"
)
```

---

## Current Memories (Your SAKI)

As of now, your SAKI remembers:
1. ✅ User is preparing for MHT CET 2027
2. ✅ User is building SAKI companion
3. ✅ User's name is Kaushik
4. ✅ SAKI stands for 'Superior Autonomous Knitted Intelligence'

---

## Summary

### To Ensure Memories Save:
1. **Tell important info early** (messages 1-3)
2. **Use `memory extract`** after important statements
3. **Always type `exit`** instead of closing window
4. **Verify with `memory list`**

### Commands to Know:
- `memory list` - See what's stored
- `memory extract` - Force save last exchange
- `memory search` - Find specific memories
- `exit` - Proper way to close (runs final extraction)

---

**Remember**: SAKI now has exit handlers for unexpected closes, but typing `exit` is still the most reliable way to ensure everything is saved!

---

**Quick Reference Card:**

```
Important info → memory extract → memory list → Verify → exit properly
```

That's it! 🎯
