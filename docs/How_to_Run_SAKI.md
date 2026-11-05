# How to Run SAKI

Quick guide for running and using your AI companion.

---

## Starting SAKI

### Method 1: From the Project Folder

1. Open your terminal (PowerShell or Command Prompt)
2. Navigate to your SAKI folder:
   ```powershell
   cd D:\SAKI
   ```
3. Run SAKI:
   ```powershell
   python src\main.py
   ```

### Method 2: From VS Code

1. Open the `src\main.py` file
2. Press `F5` or click "Run" → "Run Without Debugging"
3. The terminal will open with SAKI running

---

## Using SAKI

Once SAKI starts, you'll see:
```
🔧 Initializing SAKI...
✅ Configuration loaded successfully!
🧠 AI Handler initialized with model: openai/gpt-oss-20b
==================================================
🤖  SAKI - Your Personal AI Companion
==================================================

Hello! I'm SAKI, ready to help you with anything.

Commands:
  • Type your message and press Enter to chat
  • Type 'exit' or 'quit' to end the session
  • Type 'clear' to start fresh

--------------------------------------------------

You: 
```

### Chatting with SAKI

Just type your message and press Enter:

```
You: Hello SAKI! How are you?

🤔 SAKI is thinking...
🤖 SAKI: Hello! I'm doing great, thank you for asking! 
I'm here and ready to help you with anything you need...

You: What's 25 * 16?

🤔 SAKI is thinking...
🤖 SAKI: 25 multiplied by 16 equals 400.

You: Thanks!
```

### Special Commands

| Command | What It Does |
|---------|--------------|
| `exit` or `quit` | Ends the conversation and closes SAKI |
| `clear` | Clears conversation history (SAKI forgets what was said) |
| `Ctrl+C` | Emergency stop (force quit) |

---

## Conversation Memory

SAKI remembers your conversation **during the current session**:

```
You: My name is Alex

🤖 SAKI: Nice to meet you, Alex!

You: What's my name?

🤖 SAKI: Your name is Alex!
```

**Important**: 
- ✅ SAKI remembers during the session
- ❌ Memory is lost when you close SAKI (we'll fix this in Stage 2!)

---

## Troubleshooting

### "GROQ_API_KEY not found!"

**Problem**: Your `.env` file is missing or incorrect.

**Solution**:
1. Check that `.env` exists in `D:\SAKI\`
2. Open it and verify it contains:
   ```
   GROQ_API_KEY=gsk_your_actual_key_here
   ```
3. Make sure there are no extra spaces

### "Error communicating with AI"

**Problem**: API request failed.

**Possible causes**:
- No internet connection
- Invalid API key
- Rate limit exceeded (too many requests)
- Groq servers are down

**Solution**:
1. Check your internet connection
2. Wait a minute and try again
3. Verify your API key at https://console.groq.com/

### SAKI is slow to respond

**Normal behavior**: 
- First response: 2-5 seconds
- Following responses: 1-3 seconds

**If it's slower**:
- Check your internet speed
- The free tier may have slower speeds during peak times

---

## Tips for Better Conversations

### Be Specific
❌ "Help me with code"
✅ "Can you explain what a Python list is?"

### Use Context
✅ "I'm learning Python and confused about classes. Can you explain?"

### Ask Follow-Up Questions
```
You: What's a function?
SAKI: [explains]
You: Can you show me an example?
SAKI: [shows example]
You: What does 'return' do in that example?
```

### Use 'clear' for New Topics
If you switch topics completely, type `clear` so SAKI doesn't get confused by old context.

---

## What SAKI Can Do Now (Stage 1)

✅ **Answer questions** about any topic
✅ **Explain concepts** in simple terms
✅ **Help with coding** problems and debugging
✅ **Have conversations** with personality
✅ **Remember context** during the current session
✅ **Do math** and logical reasoning

❌ **Cannot yet:**
- Remember conversations after you close it
- Speak (voice system comes in Stage 3)
- See files on your computer
- Control your computer
- Access the internet for current information

---

## Example Conversations to Try

### Learning Helper
```
You: I'm learning about APIs. Can you explain what they are?
```

### Coding Assistant
```
You: How do I read a file in Python?
```

### Math Helper
```
You: What's 15% of 240?
```

### Creative Partner
```
You: Can you help me brainstorm ideas for a project?
```

### Casual Chat
```
You: Tell me a joke about programming
```

---

## Next Steps

Want to improve SAKI? Here's what's coming:

**Stage 2 - Persistent Memory**
- Save conversations automatically
- Load previous sessions
- Remember important information permanently

**Stage 3 - Voice Interaction**
- Talk to SAKI with your voice
- SAKI responds with speech
- Wake word: "Hey SAKI"

**Stage 4 - 3D Avatar**
- Visual representation of SAKI
- Facial expressions
- Lip-sync with speech

---

**Enjoy chatting with SAKI!** 🤖✨
