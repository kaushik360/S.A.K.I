"""Test meta-query detection"""

import sys
sys.path.insert(0, 'src')

from memory_manager import MemoryManager

manager = MemoryManager()

test_queries = [
    "what do you know about me",
    "what all do you know about me",
    "tell me what you know",
    "what information do you have about me",
    "help me with my homework",  # Should NOT trigger
    "do you remember me",
    "what's in your memory"
]

print("Testing meta-query detection:\n")
for query in test_queries:
    # Temporarily capture the logic
    query_lower = query.lower()
    
    meta_keywords = [
        ('know', 'about', 'me'),
        ('remember', 'about', 'me'),
        ('memory', 'about', 'me'),
        ('tell', 'me', 'what'),
        ('information', 'about', 'me'),
        ('learned', 'about', 'me')
    ]
    
    is_meta_query = False
    for keywords in meta_keywords:
        if all(kw in query_lower for kw in keywords):
            is_meta_query = True
            break
    
    exact_phrases = [
        'what do you know',
        'what do you remember',
        'tell me about me',
        'what\'s in your memory',
        'do you remember me'
    ]
    
    if not is_meta_query:
        is_meta_query = any(phrase in query_lower for phrase in exact_phrases)
    
    result = "✅ META-QUERY" if is_meta_query else "❌ Normal query"
    print(f"{result}: \"{query}\"")
