"""
Quick test script for Stage 3 memory integration
"""

import sys
sys.path.insert(0, 'src')

from config import Config
from ai_handler import AIHandler
from memory_manager import MemoryManager

print("="*50)
print("Stage 3 Memory Integration Test")
print("="*50 + "\n")

# Initialize
Config.validate()
ai_handler = AIHandler()
memory_manager = MemoryManager()
print()

# Test 1: User message with goal
print("Test 1: Setting a goal\n")
user_msg = "I'm preparing for MHT CET 2027 in physics, chemistry, and math."
print(f"You: {user_msg}\n")

# Get relevant memories
relevant = memory_manager.get_relevant_memories(user_msg)
print(f"Relevant memories retrieved: {len(relevant)}\n")

# Get AI response
response = ai_handler.get_response(user_msg, memories=relevant)
print(f"SAKI: {response}\n")

# Extract memories
stored = memory_manager.extract_and_store(user_msg, response)
print(f"New memories stored: {stored}\n")

print("-"*50 + "\n")

# Test 2: Ask question that should use memory
print("Test 2: Using memory context\n")
user_msg2 = "Can you help me create a study schedule?"
print(f"You: {user_msg2}\n")

# Get relevant memories (should find exam prep)
relevant2 = memory_manager.get_relevant_memories(user_msg2)
print(f"Relevant memories retrieved: {len(relevant2)}")
for mem in relevant2:
    print(f"   - {mem['content'][:60]}...")
print()

# Get AI response with memory
response2 = ai_handler.get_response(user_msg2, memories=relevant2)
print(f"SAKI: {response2}\n")

print("-"*50 + "\n")

# Test 3: Memory statistics
print("Test 3: Memory stats\n")
stats = memory_manager.get_statistics()
print(f"Total memories: {stats['total_memories']}")
print(f"By category: {stats['by_category']}\n")

# Test 4: List all memories
print("Test 4: List all memories\n")
all_mems = memory_manager.list_all_memories()
for i, mem in enumerate(all_mems, 1):
    print(f"{i}. [{mem['category']}] {mem['content']}")

print("\n" + "="*50)
print("✅ All integration tests complete!")
print("="*50)
