# Day 2 - Quick Session (9 minutes!)

**Date**: November 6, 2026  
**Time**: 9 minutes  
**Status**: Stage 2 - Persistent Memory 🚧 MAJOR PROGRESS

---

## What I Built

### New File: `conversation_manager.py`
Memory system for SAKI - saves/loads conversations as JSON files

### New Commands in SAKI:
- **`save`** - Save current conversation (asks for title)
- **`list`** - View all saved conversations
- **`load`** - Restore a previous conversation (interactive picker)
- **Auto-save on exit** - Asks if you want to save before closing

---

## New Concepts Learned

### 1. File I/O (Input/Output)
```python
# Write to file
with open("file.txt", 'w') as f:
    f.write("content")

# Read from file  
with open("file.txt", 'r') as f:
    content = f.read()
```

**The `with` statement** = Auto-closes file even if error!

### 2. JSON Format
```python
import json

# Python dict → JSON file
data = {"name": "SAKI", "messages": [...]}
with open("chat.json", 'w') as f:
    json.dump(data, f, indent=2)

# JSON file → Python dict
with open("chat.json", 'r') as f:
    data = json.load(f)
```

**JSON** = Human-readable data format (like Python dicts but standardized)

### 3. Pathlib - Modern File Management
```python
from pathlib import Path

folder = Path("data/conversations")
folder.mkdir(parents=True, exist_ok=True)  # Create folder
files = folder.glob("*.json")  # Find all JSON files
```

### 4. Datetime - Timestamps
```python
from datetime import datetime

now = datetime.now()
timestamp = now.strftime("%Y%m%d_%H%M%S")
# Output: "20261106_235220"
```

### 5. String Formatting
```python
filename = f"{timestamp}_{title}.json"
# f-string: Variables in {}
```

---

## How It Works

### Save Flow:
```
You: "save"
  ↓
Check: conversation_history not empty?
  ↓
Ask: "Enter title:"
  ↓
convo_manager.save_conversation(history, title)
  ↓
Create timestamp: 20261106_235220
  ↓
Build filename: 20261106_235220_title.json
  ↓
Package data:
{
  "timestamp": "...",
  "title": "...",
  "messages": [...],
  "message_count": 4
}
  ↓
Convert to JSON and write to file
  ↓
"💾 Saved!"
```

### Load Flow:
```
You: "load"
  ↓
List all saved conversations
  ↓
Show: "1. my_chat - 10 messages"
  ↓
Ask: "Enter number:"
  ↓
Read that JSON file
  ↓
Load messages into conversation_history
  ↓
"✅ Loaded: my_chat"
  ↓
Continue chatting with restored context!
```

---

## File Structure

### Saved Conversation Example:
**File**: `data/conversations/20261106_235220_my_chat.json`

```json
{
  "timestamp": "20261106_235220",
  "title": "my_chat",
  "messages": [
    {
      "role": "user",
      "content": "Hello SAKI!"
    },
    {
      "role": "assistant",
      "content": "Hello! How can I help you?"
    }
  ],
  "message_count": 2
}
```

---

## Key Code Snippets

### The `with open()` Pattern:
```python
with open(filepath, 'w', encoding='utf-8') as f:
    json.dump(data, f, indent=2)
```
- `'w'` = write mode
- `'r'` = read mode
- `encoding='utf-8'` = support emojis/languages
- `indent=2` = pretty formatting
- File auto-closes when done!

### The `enumerate()` Function:
```python
for i, c in enumerate(convos, 1):
    print(f"{i}. {c['title']}")
```
- Gives you index + item
- Start counting from 1 (instead of 0)

---

## Testing

Try this:
```
python src\main.py

You: Hello SAKI
SAKI: [responds]
You: My favorite color is blue
SAKI: [responds]
You: save
Title: color_test
💾 Saved!

You: exit
```

Then:
```
python src\main.py

You: load
1. color_test - 4 messages
Enter number: 1
✅ Loaded: color_test

You: What's my favorite color?
SAKI: Blue! [because it remembers!]
```

---

## What's Complete

✅ Save conversations to JSON  
✅ List saved conversations  
✅ Load previous conversations  
✅ Auto-save prompt on exit  
✅ Unique timestamped filenames  
✅ Optional conversation titles  

---

## What's Next (Stage 2 Completion)

- [ ] Search conversations by content
- [ ] Delete conversations
- [ ] Export conversations
- [ ] Better formatting when viewing

---

## Quick Stats

**Time**: 9 minutes  
**New File**: conversation_manager.py (~100 lines)  
**Modified**: main.py  
**Git Commits**: 2  
**New Concepts**: 5 (File I/O, JSON, Path, Datetime, with statement)

---

## Key Takeaway

SAKI now has **PERSISTENT MEMORY!** 🧠

Conversations survive restarts. You can save important chats and continue them later.

**Next time**: Polish Stage 2 with search/delete features, then move to Stage 3 (Voice)! 🎤

---

**Stage 2: 70% Complete** 🚀
