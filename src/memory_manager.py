"""
Memory Manager - Orchestrates long-term memory system
Main interface between conversation flow and memory storage
"""

from memory_store import MemoryStore
from memory_extractor import MemoryExtractor
from memory_search import semantic_search
from config import Config
from typing import List, Dict, Optional


class MemoryManager:
    """
    High-level memory management system.
    Handles extraction, storage, retrieval, and user operations.
    """
    
    def __init__(self):
        """Initialize memory manager with store and extractor."""
        self.store = MemoryStore()
        self.extractor = MemoryExtractor()
        self.message_count = 0  # Track messages for extraction throttling
        semantic_search.start()  # loads the meaning model in the background

        print(f"🧠 Memory Manager initialized with {len(self.store.memories)} existing memories")
    
    def extract_and_store(self, user_message: str, assistant_message: str, 
                          source: Optional[str] = None, force: bool = False) -> int:
        """
        Analyze conversation and store any important memories.
        
        Args:
            user_message: What the user said
            assistant_message: How assistant responded
            source: Optional source reference
            force: If True, bypass throttling and always extract
        
        Returns:
            Number of new memories stored
        """
        self.message_count += 1
        
        # Check if we should extract (throttling), unless forced
        if not force and not self.extractor.should_extract(self.message_count):
            return 0
        
        # Extract memories
        extracted = self.extractor.extract_memories(user_message, assistant_message)
        
        if not extracted:
            return 0
        
        # Store each extracted memory
        stored_count = 0
        for memory_data in extracted:
            memory_id = self.store.add_memory(
                content=memory_data['content'],
                category=memory_data['category'],
                confidence=memory_data['confidence'],
                source=source,
                metadata={
                    'original_user_message': user_message[:200],  # First 200 chars
                    'original_assistant_message': assistant_message[:200]
                }
            )
            
            if memory_id:
                stored_count += 1
                print(f"💾 New memory: [{memory_data['category']}] {memory_data['content'][:60]}...")
        
        return stored_count
    
    def get_relevant_memories(self, query: str, limit: int = 3) -> List[Dict]:
        """
        Retrieve memories relevant to the current query.
        
        Args:
            query: User's current message
            limit: Maximum memories to return
        
        Returns:
            List of relevant memory dicts
        """
        # Handle meta-queries about memory itself (flexible matching)
        query_lower = query.lower()
        
        # Check for queries about SAKI itself - MORE FLEXIBLE MATCHING
        saki_query_keywords = [
            'full form',
            'fullform', 
            'what does saki stand',
            'saki stand',
            'saki means',
            'saki acronym',
            'your full',
            'your name stand',
            'what saki mean'
        ]
        
        # Check if any SAKI-related keyword appears in query
        is_saki_query = any(keyword in query_lower for keyword in saki_query_keywords)
        
        if is_saki_query:
            # Search for memories containing SAKI definition
            results = []
            for mem in self.store.get_all_memories():
                content_lower = mem['content'].lower()
                # Look for SAKI + definition keywords
                if 'saki' in content_lower and any(word in content_lower for word in ['stands', 'stand', 'means', 'acronym', 'superior', 'autonomous', 'knitted', 'intelligence']):
                    results.append(mem)
            
            if results:
                print(f"🔍 Retrieved {len(results)} memories about SAKI")
                return results
        
        # Check for meta-query keywords (about user)
        meta_keywords = [
            ('know', 'about', 'me'),
            ('remember', 'about', 'me'),
            ('memory', 'about', 'me'),
            ('information', 'about', 'me'),
            ('learned', 'about', 'me')
        ]
        
        is_meta_query = False
        for keywords in meta_keywords:
            if all(kw in query_lower for kw in keywords):
                is_meta_query = True
                break
        
        # Also check exact phrases
        exact_phrases = [
            'what do you know',
            'what do you remember',
            'tell me about me',
            'what\'s in your memory',
            'do you remember me'
        ]
        
        if not is_meta_query:
            is_meta_query = any(phrase in query_lower for phrase in exact_phrases)
        
        if is_meta_query:
            # Return ALL memories for meta-queries
            all_memories = self.store.get_all_memories()
            if all_memories:
                print(f"🔍 Retrieved all {len(all_memories)} memories (meta-query)")
                return all_memories  # Return all, not limited
            else:
                return []
        
        # Normal query: search by meaning (memory_search.py); keywords while
        # the meaning model isn't ready or isn't available.
        memories = semantic_search.search(query, self.store.get_all_memories(),
                                          limit=max(limit, Config.MEMORY_LIMIT))
        how = "by meaning"
        if memories is None:
            memories = self.store.search_memories(query, limit=limit)
            how = "by keywords"

        if memories:
            print(f"🔍 Retrieved {len(memories)} relevant memories ({how})")

        return memories
    
    def format_memories_for_context(self, memories: List[Dict]) -> str:
        """
        Format memories into text for AI context injection.
        
        Args:
            memories: List of memory dicts
        
        Returns:
            Formatted string for system prompt
        """
        if not memories:
            return ""
        
        context = "\n\n## Relevant Information About User:\n"
        for mem in memories:
            context += f"- {mem['content']}\n"
        
        return context
    
    def list_all_memories(self, category: Optional[str] = None) -> List[Dict]:
        """
        List all memories, optionally filtered by category.
        
        Args:
            category: Optional category filter
        
        Returns:
            List of memory dicts
        """
        if category:
            return self.store.get_memories_by_category(category)
        else:
            return self.store.get_all_memories()
    
    def search_memories(self, query: str) -> List[Dict]:
        """Search memories by keyword."""
        return self.store.search_memories(query, limit=10)
    
    def delete_memory(self, memory_id: str) -> bool:
        """Delete a specific memory."""
        return self.store.delete_memory(memory_id)
    
    def clear_all_memories(self) -> bool:
        """Delete all memories. Use with caution!"""
        return self.store.clear_all_memories()
    
    def get_statistics(self) -> Dict:
        """Get memory statistics."""
        return self.store.get_stats()
    
    def reset_message_count(self):
        """Reset extraction throttling counter (e.g., on new session)."""
        self.message_count = 0


# Test functionality
if __name__ == "__main__":
    print("Testing Memory Manager...\n")
    
    # Initialize manager
    manager = MemoryManager()
    print()
    
    # Test 1: Extract and store from conversation
    print("Test 1: Extract and store")
    user_msg = "I'm preparing for MHT CET 2027 and need help with physics."
    asst_msg = "I'd be happy to help you prepare for MHT CET 2027! Physics is an important subject. What topics are you currently studying?"
    
    count = manager.extract_and_store(user_msg, asst_msg, source="test_session")
    print(f"✅ Stored {count} new memories\n")
    
    # Test 2: Retrieve relevant memories
    print("Test 2: Retrieve relevant")
    query = "Help me study for my exam"
    relevant = manager.get_relevant_memories(query)
    print(f"✅ Found {len(relevant)} relevant memories:")
    for mem in relevant:
        print(f"   - {mem['content'][:60]}...")
    print()
    
    # Test 3: Format for context
    print("Test 3: Format for AI context")
    context = manager.format_memories_for_context(relevant)
    print(f"✅ Formatted context:\n{context}")
    
    # Test 4: List by category
    print("Test 4: List by category")
    goals = manager.list_all_memories(category="goals")
    print(f"✅ Found {len(goals)} goal memories")
    for g in goals:
        print(f"   - {g['content']}")
    print()
    
    # Test 5: Statistics
    print("Test 5: Statistics")
    stats = manager.get_statistics()
    print(f"✅ Total memories: {stats['total_memories']}")
    print(f"✅ By category: {stats['by_category']}")
    print()
    
    # Test 6: Search
    print("Test 6: Search")
    results = manager.search_memories("exam")
    print(f"✅ Found {len(results)} matches for 'exam':")
    for r in results:
        print(f"   - {r['content'][:60]}...")
    print()
    
    print("All tests complete! ✅")
