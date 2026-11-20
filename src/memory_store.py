"""
Memory Store - Handles CRUD operations for long-term memory
Provides low-level storage interface using JSON
"""

import json
import uuid
import re
from datetime import datetime
from pathlib import Path
from typing import List, Dict, Optional


class MemoryStore:
    """
    Manages persistent storage of memories in JSON format.
    Provides CRUD operations with automatic backup and validation.
    """
    
    # Valid memory categories
    CATEGORIES = [
        'personal',
        'preferences', 
        'goals',
        'interests',
        'projects',
        'decisions',
        'learning'
    ]
    
    def __init__(self, data_dir=None):
        """
        Initialize memory store with specified directory.

        If no directory is given, use <project root>/data/memory.
        The path is built from this file's location, so it is the same
        no matter which folder SAKI is launched from.
        """
        if data_dir is None:
            data_dir = Path(__file__).resolve().parent.parent / "data" / "memory"
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        
        self.memories_file = self.data_dir / "memories.json"
        self.backup_file = self.data_dir / "memories_backup.json"
        
        # Load or initialize memories
        self.memories = self._load_memories()
    
    def _load_memories(self) -> List[Dict]:
        """Load memories from JSON file with error handling."""
        if not self.memories_file.exists():
            return []
        
        try:
            with open(self.memories_file, 'r', encoding='utf-8') as f:
                data = json.load(f)
                
            # Validate structure
            if not isinstance(data, list):
                print("⚠️  Memory file corrupted (not a list), resetting...")
                return []
            
            return data
            
        except json.JSONDecodeError:
            print("⚠️  Memory file corrupted (invalid JSON)")
            
            # Try to load backup
            if self.backup_file.exists():
                print("📂 Attempting to restore from backup...")
                try:
                    with open(self.backup_file, 'r', encoding='utf-8') as f:
                        return json.load(f)
                except Exception:
                    print("❌ Backup also corrupted, starting fresh")
            
            return []
        
        except Exception as e:
            print(f"⚠️  Error loading memories: {e}")
            return []
    
    def _save_memories(self) -> bool:
        """Save memories to JSON file with atomic write and backup."""
        try:
            # Write to temp file first (atomic write)
            temp_file = self.data_dir / "memories.json.tmp"
            with open(temp_file, 'w', encoding='utf-8') as f:
                json.dump(self.memories, f, indent=2, ensure_ascii=False)
            
            # If current file exists and is valid, copy to backup
            if self.memories_file.exists():
                try:
                    # Validate current file before backing up
                    with open(self.memories_file, 'r', encoding='utf-8') as f:
                        json.load(f)  # Validate it's valid JSON
                    # Copy to backup
                    with open(self.memories_file, 'r', encoding='utf-8') as f:
                        backup_data = f.read()
                    with open(self.backup_file, 'w', encoding='utf-8') as f:
                        f.write(backup_data)
                except Exception:
                    pass  # Skip backup if current file is invalid
            
            # Atomically replace the current file
            temp_file.replace(self.memories_file)
            
            return True
            
        except Exception as e:
            print(f"❌ Error saving memories: {e}")
            return False
    
    def add_memory(self, content: str, category: str, 
                   source: Optional[str] = None,
                   confidence: str = "medium",
                   metadata: Optional[Dict] = None) -> Optional[str]:
        """
        Add a new memory to the store.
        
        Args:
            content: The memory text
            category: Memory category (must be valid)
            source: Optional source reference
            confidence: Confidence level (low/medium/high)
            metadata: Optional additional data
        
        Returns:
            Memory ID if successful, None otherwise
        """
        # Validate category
        if category not in self.CATEGORIES:
            print(f"⚠️  Invalid category: {category}")
            return None
        
        # Validate confidence
        if confidence not in ['low', 'medium', 'high']:
            confidence = 'medium'
        
        # Check for duplicate content (fuzzy matching)
        content_normalized = content.lower().strip()
        for memory in self.memories:
            memory_normalized = memory['content'].lower().strip()
            
            # Exact match
            if memory_normalized == content_normalized:
                print(f"⚠️  Duplicate memory detected (exact), skipping")
                return None
            
            # Fuzzy match: 70% word overlap (catches similar meanings)
            content_words = set(content_normalized.split())
            memory_words = set(memory_normalized.split())
            
            if len(content_words) > 2 and len(memory_words) > 2:  # Skip very short
                overlap = content_words & memory_words
                similarity = len(overlap) / max(len(content_words), len(memory_words))
                
                if similarity > 0.7:  # 70% threshold
                    print(f"⚠️  Similar memory exists ({int(similarity * 100)}% match), skipping")
                    return None
        
        # Create memory object
        memory_id = str(uuid.uuid4())
        now = datetime.now().isoformat()
        
        memory = {
            'id': memory_id,
            'content': content,
            'category': category,
            'created_at': now,
            'updated_at': now,
            'source': source,
            'confidence': confidence,
            'metadata': metadata or {}
        }
        
        # Add to memories
        self.memories.append(memory)
        
        # Save to disk
        if self._save_memories():
            return memory_id
        else:
            # Rollback on save failure
            self.memories.pop()
            return None
    
    def get_memory(self, memory_id: str) -> Optional[Dict]:
        """Retrieve a specific memory by ID."""
        for memory in self.memories:
            if memory['id'] == memory_id:
                return memory.copy()
        return None
    
    def get_all_memories(self) -> List[Dict]:
        """Retrieve all memories."""
        return [m.copy() for m in self.memories]
    
    def get_memories_by_category(self, category: str) -> List[Dict]:
        """Retrieve all memories in a specific category."""
        if category not in self.CATEGORIES:
            return []
        
        return [m.copy() for m in self.memories if m['category'] == category]
    
    def search_memories(self, query: str, limit: int = 5) -> List[Dict]:
        """
        Search memories by keyword matching with improved relevance.
        
        Args:
            query: Search query string
            limit: Maximum results to return
        
        Returns:
            List of matching memories, sorted by relevance
        """
        # Simple stopwords to filter out
        stopwords = {'the', 'a', 'an', 'is', 'are', 'to', 'for', 'of', 'i', 'me', 
                     'my', 'you', 'and', 'in', 'on', 'it', 'what', 'how', 'can', 'do'}
        
        # Extract words from query (alphanumeric only)
        query_words = set(re.findall(r'\w+', query.lower()))
        query_words_filtered = query_words - stopwords
        
        results = []
        
        for memory in self.memories:
            content_lower = memory['content'].lower()
            
            # Exact match scores highest
            if query.lower() in content_lower:
                score = 100
            else:
                # Extract words from memory content
                content_words = set(re.findall(r'\w+', content_lower))
                content_words_filtered = content_words - stopwords
                
                # Calculate overlap
                overlap = query_words_filtered & content_words_filtered
                
                # Require at least one non-stopword match
                if not overlap:
                    continue
                
                score = len(overlap) * 10
            
            if score > 0:
                results.append({
                    'memory': memory.copy(),
                    'score': score
                })
        
        # Sort by score descending
        results.sort(key=lambda x: x['score'], reverse=True)
        
        return [r['memory'] for r in results[:limit]]
    
    def update_memory(self, memory_id: str, content: Optional[str] = None,
                     category: Optional[str] = None,
                     confidence: Optional[str] = None,
                     metadata: Optional[Dict] = None) -> bool:
        """
        Update an existing memory.
        
        Args:
            memory_id: ID of memory to update
            content: New content (optional)
            category: New category (optional)
            confidence: New confidence level (optional)
            metadata: Additional metadata to merge (optional)
        
        Returns:
            True if successful, False otherwise
        """
        for i, memory in enumerate(self.memories):
            if memory['id'] == memory_id:
                # Update fields if provided
                if content is not None:
                    memory['content'] = content
                
                if category is not None:
                    if category not in self.CATEGORIES:
                        print(f"⚠️  Invalid category: {category}")
                        return False
                    memory['category'] = category
                
                if confidence is not None:
                    if confidence in ['low', 'medium', 'high']:
                        memory['confidence'] = confidence
                    else:
                        print(f"⚠️  Invalid confidence: {confidence}")
                        return False
                
                if metadata is not None:
                    memory['metadata'].update(metadata)
                
                # Update timestamp
                memory['updated_at'] = datetime.now().isoformat()
                
                # Save changes
                return self._save_memories()
        
        print(f"⚠️  Memory not found: {memory_id}")
        return False
    
    def delete_memory(self, memory_id: str) -> bool:
        """Delete a memory by ID."""
        for i, memory in enumerate(self.memories):
            if memory['id'] == memory_id:
                self.memories.pop(i)
                return self._save_memories()
        
        print(f"⚠️  Memory not found: {memory_id}")
        return False
    
    def clear_all_memories(self) -> bool:
        """Delete all memories. Use with caution!"""
        self.memories = []
        return self._save_memories()
    
    def get_stats(self) -> Dict:
        """Get statistics about stored memories."""
        category_counts = {}
        for category in self.CATEGORIES:
            category_counts[category] = len([m for m in self.memories if m['category'] == category])
        
        return {
            'total_memories': len(self.memories),
            'by_category': category_counts,
            'oldest': min((m['created_at'] for m in self.memories), default=None),
            'newest': max((m['created_at'] for m in self.memories), default=None)
        }


# Test functionality if run directly
if __name__ == "__main__":
    print("Testing Memory Store...\n")
    
    # Initialize store
    store = MemoryStore()
    print(f"✅ Initialized with {len(store.memories)} existing memories\n")
    
    # Test: Add memory
    print("Test 1: Adding memories")
    id1 = store.add_memory(
        content="User is preparing for MHT CET 2027",
        category="goals",
        confidence="high"
    )
    print(f"✅ Added memory: {id1}\n")
    
    id2 = store.add_memory(
        content="User is building a personal AI companion called SAKI",
        category="projects",
        confidence="high"
    )
    print(f"✅ Added memory: {id2}\n")
    
    id3 = store.add_memory(
        content="User prefers Python for backend development",
        category="preferences",
        confidence="medium"
    )
    print(f"✅ Added memory: {id3}\n")
    
    # Test: Duplicate detection
    print("Test 2: Duplicate detection")
    dup = store.add_memory(
        content="User is preparing for MHT CET 2027",
        category="goals"
    )
    print(f"Expected None, got: {dup}\n")
    
    # Test: Search
    print("Test 3: Search")
    results = store.search_memories("exam preparation")
    print(f"✅ Found {len(results)} results for 'exam preparation'")
    for r in results:
        print(f"   - {r['content'][:50]}...\n")
    
    # Test: Get by category
    print("Test 4: Get by category")
    goals = store.get_memories_by_category("goals")
    print(f"✅ Found {len(goals)} goals:\n")
    for g in goals:
        print(f"   - {g['content']}\n")
    
    # Test: Update
    print("Test 5: Update memory")
    success = store.update_memory(id1, confidence="very_high")
    print(f"✅ Update result: {success}\n")
    
    # Test: Stats
    print("Test 6: Statistics")
    stats = store.get_stats()
    print(f"✅ Total memories: {stats['total_memories']}")
    print(f"✅ By category: {stats['by_category']}\n")
    
    # Test: Delete
    print("Test 7: Delete memory")
    success = store.delete_memory(id3)
    print(f"✅ Delete result: {success}")
    print(f"✅ Remaining memories: {len(store.memories)}\n")
    
    print("All tests complete! ✅")
