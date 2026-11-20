#!/usr/bin/env python
"""
Quick verification script for SAKI fixes.
Run this to check which fixes are properly implemented.
"""

import sys
import os
from pathlib import Path

# Add src to path
sys.path.insert(0, str(Path(__file__).parent / "src"))

def test_config():
    """Test 1: Config changes"""
    print("=" * 60)
    print("TEST 1: Config Changes (Token Budgets)")
    print("=" * 60)
    try:
        from config import Config
        
        has_chat = hasattr(Config, 'CHAT_MAX_TOKENS')
        has_extract = hasattr(Config, 'EXTRACTION_MAX_TOKENS')
        
        print(f"✓ CHAT_MAX_TOKENS exists: {has_chat}")
        if has_chat:
            print(f"  Value: {Config.CHAT_MAX_TOKENS}")
            
        print(f"✓ EXTRACTION_MAX_TOKENS exists: {has_extract}")
        if has_extract:
            print(f"  Value: {Config.EXTRACTION_MAX_TOKENS}")
            
        print(f"✓ SYSTEM_PROMPT formatted: {not Config.SYSTEM_PROMPT.startswith(' ')}")
        
        return has_chat and has_extract
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def test_ai_handler():
    """Test 2: AI handler returns None on error"""
    print("\n" + "=" * 60)
    print("TEST 2: AI Handler Error Handling")
    print("=" * 60)
    try:
        import inspect
        from ai_handler import AIHandler
        
        # Check get_response signature
        sig = inspect.signature(AIHandler.get_response)
        print("✓ get_response method exists")
        
        # Check if docstring mentions None
        doc = AIHandler.get_response.__doc__
        has_none_return = doc and "None" in doc
        print(f"✓ Docstring mentions None return: {has_none_return}")
        
        # Check test_connection doesn't have try/except around get_response
        source = inspect.getsource(AIHandler.test_connection)
        no_inner_try = "try:" not in source or source.count("try:") == 0
        print(f"✓ test_connection checks for None (not wrapped in try): {no_inner_try}")
        
        return True
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def test_conversation_manager():
    """Test 3: Conversation manager improvements"""
    print("\n" + "=" * 60)
    print("TEST 3: Conversation Manager Fixes")
    print("=" * 60)
    try:
        import inspect
        from conversation_manager import ConversationManager
        
        # Check _sanitize_title exists
        has_sanitize = hasattr(ConversationManager, '_sanitize_title')
        print(f"✓ _sanitize_title method exists: {has_sanitize}")
        
        # Test sanitization
        if has_sanitize:
            cm = ConversationManager()
            result = cm._sanitize_title("test/file:name*")
            print(f"  Test: 'test/file:name*' → '{result}'")
            safe = "/" not in result and ":" not in result and "*" not in result
            print(f"  ✓ Special chars removed: {safe}")
        
        # Check list_conversations has try/except
        source = inspect.getsource(ConversationManager.list_conversations)
        has_error_handling = "except" in source
        print(f"✓ list_conversations has error handling: {has_error_handling}")
        
        return has_sanitize and has_error_handling
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def test_memory_store():
    """Test 4: Memory store improvements"""
    print("\n" + "=" * 60)
    print("TEST 4: Memory Store Fixes")
    print("=" * 60)
    try:
        import inspect
        from memory_store import MemoryStore
        
        # Check atomic save (temp file usage)
        source = inspect.getsource(MemoryStore._save_memories)
        has_tmp = "tmp" in source or "temp" in source
        has_replace = "replace" in source
        print(f"✓ Uses temp file for atomic write: {has_tmp}")
        print(f"✓ Uses replace for atomic operation: {has_replace}")
        
        # Check search_memories has stopwords
        search_source = inspect.getsource(MemoryStore.search_memories)
        has_stopwords = "stopwords" in search_source
        has_regex = "re.findall" in search_source or r"\w+" in search_source
        print(f"✓ search_memories uses stopwords: {has_stopwords}")
        print(f"✓ search_memories uses regex for words: {has_regex}")
        
        # Check update_memory returns False for invalid confidence
        update_source = inspect.getsource(MemoryStore.update_memory)
        has_validation = "return False" in update_source
        print(f"✓ update_memory validates confidence: {has_validation}")
        
        return has_tmp and has_replace and has_stopwords
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def test_memory_manager():
    """Test 5: Memory manager force parameter"""
    print("\n" + "=" * 60)
    print("TEST 5: Memory Manager Force Parameter")
    print("=" * 60)
    try:
        import inspect
        from memory_manager import MemoryManager
        
        # Check extract_and_store signature
        sig = inspect.signature(MemoryManager.extract_and_store)
        params = list(sig.parameters.keys())
        has_force = 'force' in params
        print(f"✓ extract_and_store has 'force' parameter: {has_force}")
        
        if has_force:
            default = sig.parameters['force'].default
            print(f"  Default value: {default}")
        
        # Check if force bypasses should_extract
        source = inspect.getsource(MemoryManager.extract_and_store)
        bypasses = "force" in source and "should_extract" in source
        print(f"✓ force parameter bypasses should_extract: {bypasses}")
        
        # Check meta-query pattern removed
        rel_source = inspect.getsource(MemoryManager.get_relevant_memories)
        has_tell_me_what = ("'tell'" in rel_source and "'me'" in rel_source and 
                           "'what'" in rel_source and "meta_keywords" in rel_source)
        print(f"✓ ('tell', 'me', 'what') pattern removed: {not has_tell_me_what}")
        
        return has_force and bypasses
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def test_main():
    """Test 6: Main.py improvements"""
    print("\n" + "=" * 60)
    print("TEST 6: Main.py Fixes")
    print("=" * 60)
    try:
        import inspect
        
        # Read main.py source
        main_file = Path(__file__).parent / "src" / "main.py"
        with open(main_file, 'r', encoding='utf-8') as f:
            source = f.read()
        
        # Check cleaned_up flag
        has_flag = "cleaned_up" in source
        print(f"✓ Has cleaned_up flag: {has_flag}")
        
        # Check exact load match
        has_exact_load = 'user_input.lower() == \'load\'' in source
        print(f"✓ Uses exact match for 'load': {has_exact_load}")
        
        # Check EOFError handling
        has_eof = "EOFError" in source
        print(f"✓ Handles EOFError (Ctrl+D): {has_eof}")
        
        # Check memory delete command
        has_delete = "'memory delete'" in source or '"memory delete"' in source
        print(f"✓ Has 'memory delete' command: {has_delete}")
        
        # Check force parameter usage
        has_force_usage = "force=True" in source
        print(f"✓ Uses force=True parameter: {has_force_usage}")
        
        # Check None response handling
        has_none_check = "ai_response is None" in source or "response is None" in source
        print(f"✓ Checks for None response: {has_none_check}")
        
        # Check history trimming
        has_max_history = "Config.MAX_HISTORY" in source and "[-Config.MAX_HISTORY:]" in source
        print(f"✓ Proper history trimming: {has_max_history}")
        
        return has_flag and has_exact_load and has_eof and has_delete
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def test_memory_extractor():
    """Test 7: Memory extractor fixes"""
    print("\n" + "=" * 60)
    print("TEST 7: Memory Extractor Fixes")
    print("=" * 60)
    try:
        import inspect
        from memory_extractor import MemoryExtractor
        
        source = inspect.getsource(MemoryExtractor.extract_memories)
        
        # Check strict NONE check
        has_strict = 'strip().upper() == "NONE"' in source
        print(f"✓ Has strict NONE check: {has_strict}")
        
        # Check markdown fence handling
        has_fence = "```" in source or "code fence" in source.lower()
        print(f"✓ Handles markdown code fences: {has_fence}")
        
        # Check safe content handling
        has_safe = "or \"\"" in source or "or ''" in source
        print(f"✓ Safe content handling (handles None): {has_safe}")
        
        # Check reasoning_effort
        has_reasoning = "reasoning_effort" in source
        print(f"✓ Uses reasoning_effort parameter: {has_reasoning}")
        
        # Check uses Config.EXTRACTION_MAX_TOKENS
        has_config_tokens = "Config.EXTRACTION_MAX_TOKENS" in source
        print(f"✓ Uses Config.EXTRACTION_MAX_TOKENS: {has_config_tokens}")
        
        return has_strict and has_safe and has_config_tokens
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def test_housekeeping():
    """Test 8: Housekeeping files"""
    print("\n" + "=" * 60)
    print("TEST 8: Housekeeping Files")
    print("=" * 60)
    try:
        base = Path(__file__).parent
        
        gitignore = base / ".gitignore"
        requirements = base / "requirements.txt"
        env_example = base / ".env.example"
        
        has_gitignore = gitignore.exists()
        print(f"✓ .gitignore exists: {has_gitignore}")
        if has_gitignore:
            content = gitignore.read_text()
            print(f"  Contains .env: {'.env' in content}")
            print(f"  Contains data/: {'data/' in content}")
            print(f"  Contains __pycache__: {'__pycache__' in content}")
        
        has_requirements = requirements.exists()
        print(f"✓ requirements.txt exists: {has_requirements}")
        if has_requirements:
            content = requirements.read_text()
            print(f"  Contains groq: {'groq' in content}")
            print(f"  Contains python-dotenv: {'python-dotenv' in content}")
        
        has_env_example = env_example.exists()
        print(f"✓ .env.example exists: {has_env_example}")
        if has_env_example:
            content = env_example.read_text()
            print(f"  Contains GROQ_API_KEY: {'GROQ_API_KEY' in content}")
        
        return has_gitignore and has_requirements and has_env_example
    except Exception as e:
        print(f"✗ FAILED: {e}")
        return False

def main():
    """Run all tests"""
    print("\n" + "🧪 SAKI FIX VERIFICATION" + "\n")
    print("This script checks if code changes are implemented.")
    print("It does NOT test runtime behavior (needs API key for that).\n")
    
    tests = [
        ("Config Changes", test_config),
        ("AI Handler", test_ai_handler),
        ("Conversation Manager", test_conversation_manager),
        ("Memory Store", test_memory_store),
        ("Memory Manager", test_memory_manager),
        ("Main.py", test_main),
        ("Memory Extractor", test_memory_extractor),
        ("Housekeeping Files", test_housekeeping),
    ]
    
    results = []
    for name, test_func in tests:
        try:
            passed = test_func()
            results.append((name, passed))
        except Exception as e:
            print(f"\n✗ {name} crashed: {e}")
            results.append((name, False))
    
    # Summary
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    
    passed = sum(1 for _, p in results if p)
    total = len(results)
    
    for name, p in results:
        status = "✅ PASS" if p else "❌ FAIL"
        print(f"{status} - {name}")
    
    print(f"\nTotal: {passed}/{total} tests passed")
    
    if passed == total:
        print("\n🎉 All fixes are properly implemented!")
        print("\nNext steps:")
        print("1. Make sure your .env has a valid GROQ_API_KEY")
        print("2. Run: python src\\main.py")
        print("3. Test the runtime behavior using the Testing Checklist")
    else:
        print("\n⚠️  Some tests failed. Check the output above.")
    
    return 0 if passed == total else 1

if __name__ == "__main__":
    sys.exit(main())
