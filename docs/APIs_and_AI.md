# APIs and AI Integration

Everything I learned about connecting to AI services.

---

## What Is an API?

### Simple Explanation
**API = Application Programming Interface**

Think of an API as a **waiter at a restaurant**:
- You (your code) tell the waiter (API) what you want
- The waiter takes your order to the kitchen (the service/server)
- The kitchen prepares it
- The waiter brings back your food (the response)

### Real Example: Groq API

**You want**: AI to answer "What's 2+2?"

**What happens:**
1. Your code sends a request to Groq's servers
2. Groq processes it using their powerful AI model
3. Groq sends back: "2+2 equals 4"

**Why use an API instead of running AI locally?**
- ✅ Groq has powerful servers (faster than your laptop)
- ✅ You don't need to download huge AI models
- ✅ Free tier is available
- ✅ Always get the latest models

---

## How SAKI Talks to Groq

### Step-by-Step Flow

```
You type: "Hello SAKI"
    ↓
main.py receives your message
    ↓
Calls ai_handler.get_response("Hello SAKI")
    ↓
ai_handler creates a message structure:
{
  "role": "system", 
  "content": "You are SAKI, a helpful AI"
}
{
  "role": "user",
  "content": "Hello SAKI"
}
    ↓
Sends to Groq API over the internet
    ↓
Groq's AI model processes it
    ↓
Groq sends back: "Hello! How can I help you?"
    ↓
ai_handler returns the response
    ↓
main.py displays it to you
```

### The Code

**In ai_handler.py:**
```python
response = self.client.chat.completions.create(
    model=self.model,              # Which AI model to use
    messages=messages,             # The conversation
    temperature=0.7,               # How creative (0-2)
    max_tokens=1000,               # Maximum response length
)
```

**Breaking it down:**
- `self.client` = Our connection to Groq (created with API key)
- `.chat.completions.create()` = "Hey Groq, generate a chat response!"
- `model` = Which AI brain to use (we use gpt-oss-20b)
- `messages` = The full conversation so far
- `temperature` = Creativity level (0=boring/predictable, 2=wild/creative)
- `max_tokens` = Don't let responses be too long

---

## API Authentication (API Keys)

### What Is an API Key?
An API key is like a **password that identifies you** to the service.

**Why do we need it?**
- So Groq knows who's making requests
- To track your usage (free tier limits)
- To prevent abuse

### How We Use It Securely

❌ **NEVER do this:**
```python
client = Groq(api_key="gsk_d5tKQzD5zR75...")  # Hardcoded! Dangerous!
```

✅ **ALWAYS do this:**
```python
# In .env file:
GROQ_API_KEY=gsk_d5tKQzD5zR75...

# In code:
from dotenv import load_dotenv
import os

load_dotenv()
api_key = os.getenv("GROQ_API_KEY")
client = Groq(api_key=api_key)  # Secure!
```

**Why is this better?**
- `.env` is in `.gitignore` → won't be uploaded to GitHub
- Easy to change without editing code
- Different keys for different environments

---

## Message Roles in AI Chat

AI chat APIs use three types of messages:

### 1. System Message
Tells the AI **who it is** and **how to behave**.

```python
{
    "role": "system",
    "content": "You are SAKI, a helpful AI companion. Be friendly and accurate."
}
```

This is like giving the AI its "personality instructions."

### 2. User Message
What **you** (the human) said.

```python
{
    "role": "user",
    "content": "What's the weather like?"
}
```

### 3. Assistant Message
What **the AI** said back.

```python
{
    "role": "assistant",
    "content": "I don't have access to weather data yet, but I can help with other things!"
}
```

### Full Conversation Example

```python
messages = [
    {"role": "system", "content": "You are SAKI"},
    {"role": "user", "content": "Hello!"},
    {"role": "assistant", "content": "Hi there! How can I help?"},
    {"role": "user", "content": "What's 2+2?"},
    # AI will respond to this last message
]
```

The AI sees the whole conversation and maintains context.

---

## Temperature Parameter

Controls how **creative** vs **predictable** the AI is.

```python
temperature=0.0  # Very predictable, focused, deterministic
temperature=0.7  # Balanced (SAKI's default)
temperature=1.5  # Very creative, sometimes random
temperature=2.0  # Maximum creativity (can be chaotic)
```

### When to Use What?

| Temperature | Use Case | Example |
|------------|----------|---------|
| 0.0 - 0.3 | Factual answers, code, math | "What's 15 * 7?" |
| 0.5 - 0.8 | Conversations, explanations | "Explain how APIs work" |
| 0.9 - 1.5 | Creative writing, brainstorming | "Write a story about..." |

**SAKI uses 0.7** = Good balance between accuracy and personality.

---

## Tokens and Token Limits

### What Is a Token?
A token is roughly a **piece of a word**. 

**Examples:**
- "Hello" = 1 token
- "Hello world" = 2 tokens  
- "What's happening?" ≈ 3 tokens
- "Understanding" = 1-2 tokens

**Rule of thumb**: 1 token ≈ 4 characters or ¾ of a word

### Why Do Tokens Matter?

1. **Cost**: APIs charge per token
2. **Limits**: Free tier has token limits
3. **Speed**: More tokens = slower response

**In SAKI:**
```python
max_tokens=1000  # Response won't exceed 1000 tokens (≈750 words)
```

---

## Groq Free Tier Limits (2026)

Based on our research:
- ✅ All models available (including GPT-OSS)
- ⚠️ Rate limits apply (requests per minute/day)
- ⚠️ Token limits per month
- ✅ No credit card required

If you hit limits, you'll see an error. We handle this gracefully with try-except!

---

## Error Handling in API Calls

APIs can fail for many reasons:

```python
try:
    response = self.client.chat.completions.create(...)
    return response.choices[0].message.content
    
except Exception as e:
    return f"❌ Error: {str(e)}"
```

**Common errors:**
- No internet connection
- Invalid API key
- Rate limit exceeded
- Model not found
- Server is down

Instead of crashing, we catch errors and tell the user what went wrong.

---

## How SAKI's AI Handler Works

### Initialization
```python
handler = AIHandler()
# This creates a Groq client and stores configuration
```

### Getting a Response
```python
response = handler.get_response(
    user_message="Hello SAKI",
    conversation_history=[...]  # Optional: previous messages
)
```

### What Happens Inside
1. Build message list (system + history + new message)
2. Send to Groq API
3. Wait for response
4. Extract the AI's reply
5. Return it (or return error if something failed)

---

## Practice Exercises

### Exercise 1: Understanding Roles
Create a messages list with:
- System: "You are a pirate"
- User: "What do you do?"
- What would the AI likely respond?

### Exercise 2: Temperature Experiment
Try asking the same question with different temperatures and compare responses.

### Exercise 3: Token Counting
Estimate how many tokens are in: "Can you help me understand how artificial intelligence works?"

---

## Can I Explain These? ⭐

- [ ] What an API is and why we use it
- [ ] How API keys work and why they must be secret
- [ ] The three message roles (system, user, assistant)
- [ ] What temperature controls
- [ ] What tokens are and why they matter
- [ ] How error handling prevents crashes in API calls

---

*Next: Building the Conversation System*
