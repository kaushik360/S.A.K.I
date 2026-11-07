"""Quick script to add SAKI full form to memory"""

import sys
sys.path.insert(0, 'src')

from memory_store import MemoryStore

store = MemoryStore()

# Add SAKI full form
memory_id = store.add_memory(
    content="SAKI stands for 'Superior Autonomous Knitted Intelligence'",
    category="personal",
    confidence="high",
    metadata={"user_defined": True}
)

if memory_id:
    print("✅ Added SAKI full form to memory!")
    print(f"   Memory ID: {memory_id}")
else:
    print("❌ Failed to add (might already exist)")

# Show all memories
print("\nCurrent memories:")
for i, mem in enumerate(store.get_all_memories(), 1):
    print(f"{i}. [{mem['category']}] {mem['content']}")
