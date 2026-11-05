# Python Basics

Core Python concepts I'm learning while building SAKI.

---

## Environment Variables

### What Are They?
Environment variables are like **secret storage boxes** that live outside your code. They hold sensitive information like API keys, passwords, and configuration settings.

### Why Use Them?
❌ **BAD** (Hardcoding secrets in code):
```python
api_key = "gsk_your_key_here..."  # NEVER DO THIS!
```
**Problem**: If you upload this to GitHub, everyone sees your secret key!

✅ **GOOD** (Using environment variables):
```python
import os
api_key = os.getenv("GROQ_API_KEY")  # Safe and secure!
```
**Why it's better**: The actual key stays in `.env` which Git ignores.

### How It Works in SAKI

1. **Store** secrets in `.env` file:
   ```
   GROQ_API_KEY=your_actual_key_here
   ```

2. **Load** them with `python-dotenv`:
   ```python
   from dotenv import load_dotenv
   import os
   
   load_dotenv()  # Reads the .env file
   api_key = os.getenv("GROQ_API_KEY")  # Gets the value
   ```

3. **Use** them in your code:
   ```python
   # Now api_key contains your actual key, but it's not in the code!
   ```

### Real Example from SAKI
```python
# config.py
from dotenv import load_dotenv
import os

load_dotenv()  # Step 1: Load the .env file

class Config:
    GROQ_API_KEY = os.getenv("GROQ_API_KEY")  # Step 2: Get the key
    
    if not GROQ_API_KEY:
        raise ValueError("⚠️ No API key found! Check your .env file.")
```

### Key Functions to Remember
| Function | What It Does |
|----------|--------------|
| `load_dotenv()` | Reads the `.env` file and loads variables |
| `os.getenv("KEY_NAME")` | Gets the value of an environment variable |
| `os.getenv("KEY", "default")` | Gets value, or returns "default" if not found |

### Common Mistakes
❌ Forgetting to call `load_dotenv()` first
❌ Typo in the variable name (case-sensitive!)
❌ Committing `.env` to Git (always check .gitignore!)

### Practice Exercise
Try reading the value yourself:
```python
from dotenv import load_dotenv
import os

load_dotenv()
my_key = os.getenv("GROQ_API_KEY")
print(f"My key starts with: {my_key[:10]}...")  # Only show first 10 chars!
```

### Can I Explain This? ⭐
- [ ] What environment variables are
- [ ] Why we don't hardcode secrets
- [ ] How `load_dotenv()` works
- [ ] How `os.getenv()` retrieves values

---

*Next: Modules and Imports*


---

## Classes and Objects

### What Are Classes?
A **class** is like a blueprint or template for creating objects. Think of it like a cookie cutter—the class is the cutter, and the objects are the actual cookies you make.

### Why Use Classes?
Classes help organize related data and functions together. Instead of having scattered variables and functions, you group everything that belongs together.

### Real Example from SAKI

**In config.py:**
```python
class Config:
    GROQ_API_KEY = os.getenv("GROQ_API_KEY")
    MODEL_NAME = "openai/gpt-oss-20b"
    SYSTEM_PROMPT = "You are SAKI..."
```

Think of `Config` as a **settings container**. All SAKI's settings live inside this one class.

**How to use it:**
```python
# Access settings anywhere in the project
print(Config.MODEL_NAME)  # Prints: openai/gpt-oss-20b
api_key = Config.GROQ_API_KEY
```

### Class vs Object

```python
# AIHandler is a CLASS (the blueprint)
class AIHandler:
    def __init__(self):
        self.model = "gpt-oss-20b"
    
    def get_response(self, message):
        return "AI response"

# handler is an OBJECT (actual instance)
handler = AIHandler()  # Create an actual handler
response = handler.get_response("Hello!")
```

**Analogy**: 
- **Class** = House blueprint 🏗️
- **Object** = Actual house built from that blueprint 🏠

You can build multiple houses (objects) from one blueprint (class).

---

## The `__init__` Method

### What Is It?
`__init__` (pronounced "dunder init" or "double underscore init") is a **special method** that runs automatically when you create a new object.

Think of it as the **setup phase** or **initialization**.

### Real Example from SAKI

**In ai_handler.py:**
```python
class AIHandler:
    def __init__(self):
        # This runs automatically when you do: handler = AIHandler()
        self.client = Groq(api_key=Config.GROQ_API_KEY)
        self.model = Config.MODEL_NAME
        print("🧠 AI Handler initialized!")
```

When you write:
```python
handler = AIHandler()
```

Python automatically:
1. Creates a new AIHandler object
2. Runs the `__init__` method
3. Sets up `self.client` and `self.model`
4. Prints the initialization message

### The `self` Parameter

**What is `self`?**
`self` refers to the **specific object** you're working with.

```python
class Dog:
    def __init__(self, name):
        self.name = name  # Store the name for THIS dog
    
    def bark(self):
        print(f"{self.name} says woof!")  # Use THIS dog's name

# Create two different dogs
buddy = Dog("Buddy")
max = Dog("Max")

buddy.bark()  # Prints: Buddy says woof!
max.bark()    # Prints: Max says woof!
```

Each dog remembers its OWN name because of `self`.

**In SAKI:**
```python
class AIHandler:
    def __init__(self):
        self.client = Groq(...)  # THIS handler's client
        self.model = "gpt-oss-20b"  # THIS handler's model
```

---

## Importing Modules

### What Are Imports?
Imports let you use code from other files. Instead of writing everything in one huge file, you split code into modules and import what you need.

### Types of Imports

**1. Import entire module:**
```python
import os

# Use it:
os.getenv("KEY")
```

**2. Import specific functions:**
```python
from dotenv import load_dotenv

# Use it directly:
load_dotenv()
```

**3. Import from your own files:**
```python
from config import Config

# Use it:
print(Config.MODEL_NAME)
```

### How Python Finds Imports

When you write `from config import Config`:
1. Python looks for a file called `config.py` in the same folder
2. It loads that file
3. It grabs the `Config` class from it

**In SAKI:**
```
src/
├── config.py       ← defines Config class
├── ai_handler.py   ← imports Config from config.py
└── main.py         ← will import both
```

**In ai_handler.py:**
```python
from config import Config  # Get Config from config.py

# Now we can use it:
api_key = Config.GROQ_API_KEY
```

---

## Try-Except (Error Handling)

### What Is It?
`try-except` lets you handle errors gracefully instead of crashing.

### Real Example from SAKI

**In ai_handler.py:**
```python
try:
    # Try to do something that might fail
    response = self.client.chat.completions.create(...)
    return response.choices[0].message.content
    
except Exception as e:
    # If it fails, do this instead of crashing
    return f"❌ Error: {str(e)}"
```

### Without try-except:
```python
result = 10 / 0  # ❌ CRASH! Program stops
```

### With try-except:
```python
try:
    result = 10 / 0
except ZeroDivisionError:
    print("Can't divide by zero!")
    result = None
# ✅ Program continues running
```

### Why We Use It in SAKI
When calling the AI API, things can go wrong:
- No internet connection
- API key expired
- Model unavailable
- Rate limit exceeded

Instead of crashing, we catch the error and show a helpful message.

---

## Function Parameters and Arguments

### Default Values

In Python, you can give parameters default values:

```python
def get_response(self, user_message, conversation_history=None):
    #                                                    ^^^^
    #                              This means history is optional!
```

**If you provide history:**
```python
handler.get_response("Hello", history=[...])  # Uses the history
```

**If you don't:**
```python
handler.get_response("Hello")  # history=None automatically
```

### Real Example from SAKI
```python
def get_response(self, user_message, conversation_history=None):
    messages = [{"role": "system", "content": self.system_prompt}]
    
    # Only add history if it was provided
    if conversation_history:
        messages.extend(conversation_history)
    
    # Add the new message
    messages.append({"role": "user", "content": user_message})
```

---

## Lists and Dictionaries in SAKI

### Dictionaries (Key-Value Pairs)

Dictionaries store data as **key: value** pairs, like a real dictionary stores **word: definition**.

```python
# A message dictionary
message = {
    "role": "user",           # key: value
    "content": "Hello SAKI"   # key: value
}

# Access values:
print(message["role"])     # Prints: user
print(message["content"])  # Prints: Hello SAKI
```

**In SAKI, we use dictionaries for messages:**
```python
messages = [
    {"role": "system", "content": "You are SAKI"},
    {"role": "user", "content": "Hello!"},
    {"role": "assistant", "content": "Hi there!"}
]
```

### Lists (Ordered Collections)

Lists store multiple items in order, using square brackets `[]`.

```python
# List of messages
messages = [
    {"role": "system", "content": "You are SAKI"},
    {"role": "user", "content": "Hello!"}
]

# Add a new message
messages.append({"role": "assistant", "content": "Hi!"})

# Access by position (starts at 0)
first = messages[0]  # First message
last = messages[-1]  # Last message
```

**List Methods We Use:**
```python
messages.append(item)    # Add to end
messages.extend(list)    # Add multiple items
len(messages)            # How many items?
```

---

## Practice Exercises

### Exercise 1: Create Your Own Class
```python
class Pet:
    def __init__(self, name, species):
        self.name = name
        self.species = species
    
    def introduce(self):
        print(f"I'm {self.name}, a {self.species}!")

# Try creating a pet and calling introduce()
```

### Exercise 2: Environment Variables
Create a new key in your `.env` file called `SAKI_MOOD=happy`, then write code to read and print it.

### Exercise 3: Error Handling
Write a function that divides two numbers but handles division by zero gracefully.

---

## Can I Explain These? ⭐

- [ ] What a class is and why we use them
- [ ] What `__init__` does
- [ ] What `self` means in class methods
- [ ] How to import modules
- [ ] How try-except prevents crashes
- [ ] What dictionaries and lists are
- [ ] How default parameters work

---

*Next: Building the Main Application*
