"""
Quick script to remove duplicate memories
Run this once to clean up the current duplicates
"""

import sys
sys.path.insert(0, 'src')

from memory_manager import MemoryManager

print("🧹 Cleaning up duplicate memories...\n")

manager = MemoryManager()
print()

memories = manager.list_all_memories()
print(f"Current memories: {len(memories)}\n")

# Show current memories
for i, mem in enumerate(memories, 1):
    print(f"{i}. [{mem['category']}] {mem['content'][:60]}...")

print("\n" + "-"*50 + "\n")

# Find duplicates
seen = {}
duplicates = []

for mem in memories:
    content_norm = mem['content'].lower().strip()
    words = set(content_norm.split())
    
    # Check for similar memories
    is_dup = False
    for seen_content, seen_mem in seen.items():
        seen_words = set(seen_content.split())
        overlap = words & seen_words
        similarity = len(overlap) / max(len(words), len(seen_words))
        
        if similarity > 0.7:  # 70% threshold
            duplicates.append({
                'id': mem['id'],
                'content': mem['content'],
                'similar_to': seen_mem['content'],
                'similarity': similarity
            })
            is_dup = True
            break
    
    if not is_dup:
        seen[content_norm] = mem

# Show duplicates
if duplicates:
    print(f"Found {len(duplicates)} duplicate(s):\n")
    for i, dup in enumerate(duplicates, 1):
        print(f"{i}. DUPLICATE:")
        print(f"   Content: {dup['content']}")
        print(f"   Similar to: {dup['similar_to']}")
        print(f"   Similarity: {int(dup['similarity'] * 100)}%")
        print()
    
    # Remove duplicates
    confirm = input("Remove these duplicates? (y/n): ").strip().lower()
    if confirm == 'y':
        for dup in duplicates:
            manager.delete_memory(dup['id'])
        print(f"\n✅ Removed {len(duplicates)} duplicate(s)")
        print(f"✅ Remaining memories: {len(manager.list_all_memories())}")
    else:
        print("\n❌ Cancelled")
else:
    print("✅ No duplicates found!")

print("\n" + "="*50)
print("Done!")
