# SAKI Testing Guide

Quick test scenarios to verify all features work.

---

## Stage 1 - Core AI

### Test: Basic Conversation
```
You: hello
Expected: SAKI responds with greeting
```

### Test: Context Memory (Within Session)
```
You: my name is [your name]
SAKI: [responds]
You: what's my name?
Expected: SAKI remembers from conversation history
```

---

## Stage 2 - Conversation Persistence

### Test: Save Conversation
```
You: hello
SAKI: [responds]
You: save
Expected: Prompts for title, saves conversation
```

### Test: List Conversations
```
You: list
Expected: Shows saved conversations with message counts
```

### Test: Load Conversation
```
You: load
Expected: Shows list, prompts for number, loads selected conversation
```

---

## Stage 3 - Long-Term Memory

### Test: Memory List
```
You: memory list
Expected: Shows stored memories with categories and dates
```

### Test: Meta-Query (Overview)
```
You: what do you know about me?
Expected: 
- Prints "🔍 Retrieved all X memories (meta-query)"
- SAKI lists memories in natural language
```

### Test: Meta-Query Variations
Try all these - should ALL retrieve memories:
- `what all do you know about me`
- `what do you remember about me`
- `tell me what you know`
- `what information do you have about me`
- `do you remember me`
- `what's in your memory`

### Test: Contextual Retrieval
```
You: help me study
Expected: 
- If you have "studying for MHT CET" memory
- Prints "🔍 Retrieved X relevant memories"
- SAKI mentions the exam in response
```

### Test: Memory Search
```
You: memory search
Enter: exam (or any keyword)
Expected: Shows matching memories
```

### Test: Memory Stats
```
You: memory stats
Expected: Shows total count and breakdown by category
```

### Test: Memory Dedupe
```
You: memory dedupe
Expected: Scans for duplicates, removes if found
```

### Test: Memory Clear
```
You: memory clear
Type: YES
Expected: All memories deleted (careful!)
```

---

## Common Issues

### Issue: "what do you know" doesn't retrieve memories
**Check**: 
1. Run `memory list` - are there memories?
2. Check output for "🔍 Retrieved X memories" line
3. If not printed, meta-query detection failed

**Fix**: Already implemented - keyword matching

### Issue: SAKI says "I don't have any data"
**Reason**: Memories weren't injected into AI context

**Check**: Look for "🔍 Retrieved X memories" in output
- If present → memories were retrieved
- If SAKI still says no data → system prompt issue

**Fix**: System prompt now tells SAKI to use provided context

### Issue: Duplicate memories created
**Check**: Run `memory list` and look for similar entries

**Fix**: 
1. Run `memory dedupe` command
2. Future extractions blocked by improved duplicate detection

### Issue: `load` command shows list but can't select
**Reason**: Entered invalid number

**Example**:
```
You: load
1. test_chat - 2 messages
Enter number: 2    ← Invalid (only 1 conversation)
❌ Invalid number
```

**Fix**: Enter valid number (1 in this case)

---

## Expected Memory Flow

### Session 1
```
You: I'm studying for MHT CET 2027
SAKI: [responds with study advice]
[After 2 messages, extraction happens]
💾 New memory: [goals] User is studying for MHT CET 2027

You: exit
```

### Session 2 (Different Day)
```
You: help me study
🔍 Retrieved 1 relevant memories
SAKI: Since you're studying for MHT CET 2027... [uses memory]
```

### Verify Memory Persisted
```
You: memory list
Expected: Shows the MHT CET memory from yesterday
```

---

## Debug Commands

### Check memory file directly
```powershell
type data\memory\memories.json
```

### Check if memories exist
```
python -c "import json; print(len(json.load(open('data/memory/memories.json'))))"
```

### Clear and start fresh (testing)
```
You: memory clear
Type: YES
```

---

## Performance Expectations

- **Memory retrieval**: Instant (<10ms)
- **AI response**: 1-3 seconds
- **Memory extraction**: 1-2 seconds (uses API)
- **Save/load**: Instant (<50ms)

---

## Extraction Timing

Extraction runs on messages: **2, 5, 10, then every 5**

Example:
```
Message 1: No extraction
Message 2: ✅ Extraction runs
Message 3: No extraction
Message 4: No extraction
Message 5: ✅ Extraction runs
...
Message 10: ✅ Extraction runs
Message 15: ✅ Extraction runs
```

---

## Success Criteria

✅ Can ask "what do you know about me" and get accurate response  
✅ Memories persist across SAKI restarts  
✅ No duplicate memories created  
✅ Commands work (list, search, stats, dedupe)  
✅ Conversation save/load still works  
✅ AI responses use memory context naturally  

---

## Quick Smoke Test

Run this sequence:
```
1. python src\main.py
2. memory list  ← Should show existing memories
3. what do you know about me?  ← Should list memories
4. memory stats  ← Should show counts
5. exit
```

If all work → Stage 3 is functioning correctly! 🎉
