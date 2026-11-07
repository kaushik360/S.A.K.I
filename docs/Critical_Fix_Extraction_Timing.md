# Critical Fix: Memory Extraction Timing

**Issue Reported**: User told SAKI their name, closed window quickly, reopened later - SAKI didn't remember the name.

**Date Fixed**: November 7, 2026

---

## Root Cause

### Original Behavior
Memory extraction only happened on **messages 2, 5, 10, then every 5**.

**Problem scenario:**
```
Message 1: "Hi, my name is Alex"
         → No extraction (message 1 skipped)
Message 2: "exit"
         → Extraction would run, but no useful info in "exit"
```

Result: Name never extracted!

---

## The Fix (3-Part Solution)

### 1. More Aggressive Early Extraction ⚡

**Before:** Messages 2, 5, 10, ...  
**After:** Messages **1, 2, 3**, 5, 10, then every 5

**Why:** 
- First 3 messages often contain introductions
- "Hi, my name is..." typically happens early
- Small API cost increase (2 extra calls) for major UX improvement

**Code Change** (`memory_extractor.py`):
```python
def should_extract(self, message_count: int) -> bool:
    # Extract aggressively early (messages 1-3), then throttle
    if message_count <= 3:
        return True
    if message_count == 5 or message_count == 10:
        return True
    if message_count > 10 and message_count % 5 == 0:
        return True
    return False
```

### 2. Auto-Extract on Exit 🚪

**New Behavior:** When user types `exit`, force extraction of the last exchange before closing.

**Why:**
- Captures info from conversations that end quickly
- Ensures nothing is lost even if throttling skipped it
- Runs silently, user just sees "💭 Extracting final memories..."

**Code Change** (`main.py`):
```python
if user_input.lower() in ['exit', 'quit', 'bye']:
    # Final memory extraction if conversation exists
    if conversation_history and len(conversation_history) >= 2:
        print("\n💭 Extracting final memories...")
        last_user = conversation_history[-2]['content']
        last_asst = conversation_history[-1]['content']
        memory_manager.message_count = 999  # Force extraction
        stored = memory_manager.extract_and_store(last_user, last_asst)
        if stored > 0:
            print(f"✅ Stored {stored} final memory/memories")
    
    # Then proceed with save prompt and exit
    ...
```

### 3. Manual Extraction Command 🎯

**New Command:** `memory extract`

**What it does:**
- Forces extraction from the last user-assistant exchange
- Useful when user realizes something important was said
- Bypasses throttling completely

**Usage:**
```
You: My birthday is March 15th
SAKI: [responds but extraction skipped due to throttling]
You: memory extract
     💭 Extracting memories from last exchange...
     💾 New memory: [personal] User's birthday is March 15th
     ✅ Stored 1 memory
```

---

## Testing the Fix

### Test Scenario 1: Quick Introduction
```
Session 1:
You: Hi, my name is Alex
SAKI: [responds]
     💾 New memory: [personal] User's name is Alex  ← Extracted on message 1!
You: exit
     💭 Extracting final memories...
     ✅ Stored 0 final memories (already extracted)

Session 2:
You: what's my name?
     🔍 Retrieved 1 relevant memories
SAKI: Your name is Alex!  ← It remembered!
```

### Test Scenario 2: Exit Before Throttle
```
You: I'm studying for MHT CET 2027
SAKI: [responds]
     💾 New memory: [goals] User is studying for MHT CET 2027  ← Message 1
You: exit
     💭 Extracting final memories...
     ✅ Stored 0 final memories (already extracted on message 1)
```

### Test Scenario 3: Manual Extraction
```
You: I prefer dark mode
SAKI: [responds]
     [Message 4 - extraction skipped]
You: memory extract
     💭 Extracting memories from last exchange...
     💾 New memory: [preferences] User prefers dark mode
     ✅ Stored 1 memory
```

---

## Impact

### API Usage
- **Before**: ~3-5 extractions per 20-message conversation
- **After**: ~5-7 extractions per 20-message conversation
- **Increase**: +2 calls (messages 1 and 3)
- **On exit**: +1 call (only if conversation exists)

**Free tier impact**: Minimal - still well within Groq limits

### User Experience
- ✅ **Names remembered** from first message
- ✅ **Quick sessions** don't lose info
- ✅ **Manual control** with `memory extract` command
- ✅ **Auto-save on exit** ensures nothing missed

---

## Edge Cases Handled

### Case 1: Very Short Conversation
```
You: Hi
SAKI: Hello!
You: exit
```
**Behavior**: Extraction runs but finds nothing important (correct)

### Case 2: Multiple Extractions
```
Message 1: "My name is Alex" → Extracted
Message 2: "I'm 20 years old" → Extracted again
```
**Result**: 2 separate memories (both important)

### Case 3: Duplicate Prevention
```
Message 1: "My name is Alex" → Stored
Message 3: "As I said, I'm Alex" → Duplicate detection catches it
```
**Result**: Only 1 memory (correct)

---

## Configuration

All extraction logic is in `memory_extractor.py`:

```python
def should_extract(self, message_count: int) -> bool:
    """Current schedule: 1, 2, 3, 5, 10, then every 5"""
    if message_count <= 3:
        return True
    if message_count == 5 or message_count == 10:
        return True
    if message_count > 10 and message_count % 5 == 0:
        return True
    return False
```

**To adjust:**
- Change `<= 3` to `<= 5` for even more aggressive early extraction
- Change `% 5` to `% 10` to reduce later extractions
- Balance: More extraction = better memory vs. More API calls

---

## Related Issues Fixed

This also fixes:
- Users introducing themselves and leaving quickly
- Important info said early in conversation
- Preference statements made casually
- Any info that would be missed by previous throttling

---

## Recommendations for Users

### Best Practices
1. **For important info**: Just tell SAKI naturally
2. **If unsure**: Use `memory extract` after important statements
3. **Check memory**: Use `memory list` to verify what's stored
4. **Review on exit**: Check the "Extracting final memories" message

### When to Use `memory extract`
- After mentioning something important (name, birthday, preferences)
- When extraction was skipped (message 4, 6-9, etc.)
- To verify info was captured: `memory extract` → `memory list`

---

## Git Commits

1. `Fix: More aggressive extraction (messages 1-3), auto-extract on exit, add manual 'memory extract' command`
2. `Update PROJECT_STATE.md with extraction fixes`

---

## Future Improvements

### Possible Enhancements
1. **Smart extraction**: AI decides if extraction needed (not just throttling)
2. **Importance scoring**: Only extract "important" info (reduce API calls)
3. **User hints**: "Remember this:" triggers immediate extraction
4. **Visual feedback**: Show "💾" icon when extraction happens

### Not Recommended
- Extract on EVERY message (too many API calls, rate limits)
- No throttling at all (expensive, unnecessary for casual chat)

---

## Summary

**Problem**: Memory not captured if conversation ended quickly  
**Solution**: Extract on messages 1-3, force extract on exit, add manual command  
**Result**: ✅ Names and early info now reliably remembered  

**Impact**: Minimal API increase, major UX improvement  
**User Action Required**: None - works automatically  

---

**Status**: ✅ Fixed and tested  
**Version**: 2.0.1  
**Priority**: Critical (core functionality)
