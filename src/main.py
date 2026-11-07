"""
SAKI - Personal AI Companion
Main Application Entry Point

This is where SAKI comes to life!
Run this file to start chatting with your AI companion.
"""

from ai_handler import AIHandler
from config import Config
from conversation_manager import ConversationManager
from memory_manager import MemoryManager
import sys
import signal
import atexit

def print_welcome():
    """Display SAKI's welcome message."""
    print("\n" + "="*50)
    print("🤖  SAKI - Your Personal AI Companion")
    print("="*50)
    print("\nHello! I'm SAKI, ready to help you with anything.")
    print("\nCommands:")
    print("  • Type your message and press Enter to chat")
    print("  • Type 'exit' or 'quit' to end the session")
    print("  • Type 'clear' to start fresh")
    print("  • Type 'save' to save current conversation")
    print("  • Type 'list' to see saved conversations")
    print("  • Type 'load' to restore a saved conversation")
    print("  • Type 'memory' to manage long-term memory")
    print("\n" + "-"*50 + "\n")


def main():
    """
    Main function that runs SAKI.
    
    This function:
    1. Validates configuration
    2. Creates an AI handler
    3. Starts a conversation loop
    4. Handles user input and AI responses
    """
    
    # Global references for cleanup handlers
    global conversation_history, memory_manager
    
    # Cleanup function for unexpected exits
    def cleanup_on_exit():
        """Run final extraction when window closes unexpectedly."""
        if 'conversation_history' in globals() and conversation_history and len(conversation_history) >= 2:
            try:
                print("\n💭 Saving final memories before exit...")
                last_user = conversation_history[-2]['content'] if len(conversation_history) >= 2 else ""
                last_asst = conversation_history[-1]['content'] if len(conversation_history) >= 1 else ""
                if last_user and last_asst and 'memory_manager' in globals():
                    memory_manager.message_count = 999
                    stored = memory_manager.extract_and_store(last_user, last_asst)
                    if stored > 0:
                        print(f"✅ Stored {stored} final memory/memories")
            except:
                pass  # Silent fail on cleanup
    
    # Register cleanup handlers
    atexit.register(cleanup_on_exit)
    signal.signal(signal.SIGINT, lambda sig, frame: (cleanup_on_exit(), sys.exit(0)))
    
    try:
        # Step 1: Validate configuration (check API key exists)
        print("🔧 Initializing SAKI...")
        Config.validate()
        
        # Step 2: Create AI handler
        ai_handler = AIHandler()
        
        # Step 2.5: Create conversation manager
        convo_manager = ConversationManager()
        
        # Step 2.6: Create memory manager
        memory_manager = MemoryManager()
        
        # Step 3: Show welcome message
        print_welcome()
        
        # Step 4: Initialize conversation history
        # This list will store the conversation so AI remembers context
        conversation_history = []
        
        # Step 5: Start the conversation loop
        while True:
            # Get user input
            user_input = input("You: ").strip()
            
            # Check for empty input
            if not user_input:
                continue
            
            # Check for exit commands
            if user_input.lower() in ['exit', 'quit', 'bye']:
                # Final memory extraction if conversation exists
                if conversation_history and len(conversation_history) >= 2:
                    print("\n💭 Extracting final memories...")
                    # Force extraction of last exchange
                    last_user = conversation_history[-2]['content'] if len(conversation_history) >= 2 else ""
                    last_asst = conversation_history[-1]['content'] if len(conversation_history) >= 1 else ""
                    if last_user and last_asst:
                        memory_manager.message_count = 999  # Force extraction
                        stored = memory_manager.extract_and_store(last_user, last_asst)
                        if stored > 0:
                            print(f"✅ Stored {stored} final memory/memories")
                
                # Auto-save if conversation exists
                if conversation_history and len(conversation_history) > 0:
                    save_choice = input("\n💾 Save this conversation? (y/n): ").strip().lower()
                    if save_choice == 'y':
                        title = input("Enter title (or press Enter for auto): ").strip()
                        filepath = convo_manager.save_conversation(
                            conversation_history,
                            title if title else None
                        )
                        print(f"✅ Saved to: {filepath.name}")
                
                print("\n👋 SAKI: Goodbye! See you next time!\n")
                break
            
            # Check for clear command
            if user_input.lower() == 'clear':
                conversation_history = []
                print("\n🔄 Conversation cleared! Starting fresh.\n")
                continue
            
            # Check for save command
            if user_input.lower() == 'save':
                if conversation_history:
                    title = input("Enter a title (or press Enter for auto): ").strip()
                    filepath = convo_manager.save_conversation(
                        conversation_history, 
                        title if title else None
                    )
                    print(f"\n💾 Conversation saved to: {filepath.name}\n")
                else:
                    print("\n⚠️  No conversation to save yet!\n")
                continue
            
            # Check for list command
            if user_input.lower() == 'list':
                convos = convo_manager.list_conversations()
                if convos:
                    print("\n📚 Saved Conversations:")
                    for i, c in enumerate(convos[:10], 1):
                        print(f"  {i}. {c['title']} - {c['message_count']} messages")
                    print()
                else:
                    print("\n📭 No saved conversations yet.\n")
                continue
            
            # Check for load command
            if user_input.lower().startswith('load'):
                convos = convo_manager.list_conversations()
                if not convos:
                    print("\n📭 No saved conversations to load.\n")
                    continue
                
                # Show list
                print("\n📚 Saved Conversations:")
                for i, c in enumerate(convos[:10], 1):
                    print(f"  {i}. {c['title']} - {c['message_count']} messages")
                
                # Get choice
                choice = input("\nEnter number to load (or 'cancel'): ").strip()
                if choice.lower() == 'cancel':
                    continue
                
                try:
                    idx = int(choice) - 1
                    if 0 <= idx < len(convos):
                        filename = convos[idx]['filename']
                        conversation_history = convo_manager.load_conversation(filename)
                        print(f"\n✅ Loaded: {convos[idx]['title']}")
                        print(f"📝 {len(conversation_history)} messages restored\n")
                    else:
                        print("\n❌ Invalid number\n")
                except ValueError:
                    print("\n❌ Please enter a number\n")
                continue
            
            # Memory commands
            if user_input.lower() == 'memory':
                print("\n🧠 Memory Commands:")
                print("  • memory list - Show all stored memories")
                print("  • memory search - Search memories by keyword")
                print("  • memory stats - Show memory statistics")
                print("  • memory extract - Force extract from last message")
                print("  • memory dedupe - Remove duplicate memories")
                print("  • memory clear - Clear all memories (with confirmation)\n")
                continue
            
            if user_input.lower() == 'memory list':
                memories = memory_manager.list_all_memories()
                if memories:
                    print(f"\n🧠 Stored Memories ({len(memories)} total):\n")
                    for i, mem in enumerate(memories, 1):
                        print(f"{i}. [{mem['category']}] {mem['content']}")
                        print(f"   Created: {mem['created_at'][:10]} | Confidence: {mem['confidence']}")
                        if i < len(memories):
                            print()
                else:
                    print("\n📭 No memories stored yet.\n")
                continue
            
            if user_input.lower() == 'memory search':
                query = input("Search query: ").strip()
                if query:
                    results = memory_manager.search_memories(query)
                    if results:
                        print(f"\n🔍 Found {len(results)} matches:\n")
                        for i, mem in enumerate(results, 1):
                            print(f"{i}. [{mem['category']}] {mem['content']}")
                            print(f"   ID: {mem['id'][:8]}... | Confidence: {mem['confidence']}")
                            print()
                    else:
                        print("\n❌ No matches found.\n")
                continue
            
            if user_input.lower() == 'memory stats':
                stats = memory_manager.get_statistics()
                print(f"\n📊 Memory Statistics:")
                print(f"   Total memories: {stats['total_memories']}")
                print(f"\n   By category:")
                for cat, count in stats['by_category'].items():
                    if count > 0:
                        print(f"     - {cat}: {count}")
                print()
                continue
            
            if user_input.lower() == 'memory clear':
                confirm = input("\n⚠️  Clear ALL memories? This cannot be undone! (type 'YES' to confirm): ").strip()
                if confirm == 'YES':
                    if memory_manager.clear_all_memories():
                        print("\n✅ All memories cleared.\n")
                    else:
                        print("\n❌ Failed to clear memories.\n")
                else:
                    print("\n❌ Cancelled.\n")
                continue
            
            if user_input.lower() == 'memory extract':
                # Manual extraction from last exchange
                if len(conversation_history) >= 2:
                    last_user = conversation_history[-2]['content']
                    last_asst = conversation_history[-1]['content']
                    print("\n💭 Extracting memories from last exchange...")
                    # Force extraction
                    old_count = memory_manager.message_count
                    memory_manager.message_count = 999  # Force extraction
                    stored = memory_manager.extract_and_store(last_user, last_asst)
                    memory_manager.message_count = old_count  # Restore
                    if stored > 0:
                        print(f"✅ Stored {stored} memory/memories\n")
                    else:
                        print("ℹ️  No new memories extracted\n")
                else:
                    print("\n⚠️  No conversation to extract from yet.\n")
                continue
            
            if user_input.lower() == 'memory dedupe':
                # Remove duplicate memories
                memories = memory_manager.list_all_memories()
                seen = {}
                duplicates = []
                
                for mem in memories:
                    content_norm = mem['content'].lower().strip()
                    words = set(content_norm.split())
                    
                    # Check for similar memories
                    is_dup = False
                    for seen_content, seen_id in seen.items():
                        seen_words = set(seen_content.split())
                        overlap = words & seen_words
                        similarity = len(overlap) / max(len(words), len(seen_words))
                        
                        if similarity > 0.8:
                            duplicates.append(mem['id'])
                            is_dup = True
                            break
                    
                    if not is_dup:
                        seen[content_norm] = mem['id']
                
                if duplicates:
                    print(f"\n🔍 Found {len(duplicates)} duplicate(s)")
                    for dup_id in duplicates:
                        memory_manager.delete_memory(dup_id)
                    print(f"✅ Removed {len(duplicates)} duplicate(s)\n")
                else:
                    print("\n✅ No duplicates found.\n")
                continue
            
            # Get AI response
            print()  # Blank line for spacing
            
            # Retrieve relevant memories
            relevant_memories = memory_manager.get_relevant_memories(user_input)
            
            # Get AI response with memory context
            ai_response = ai_handler.get_response(
                user_message=user_input,
                conversation_history=conversation_history,
                memories=relevant_memories
            )
            
            # Display AI response
            print(f"🤖 SAKI: {ai_response}\n")
            
            # Extract and store new memories
            memory_manager.extract_and_store(user_input, ai_response)
            
            # Add to conversation history for context
            conversation_history.append({
                "role": "user",
                "content": user_input
            })
            conversation_history.append({
                "role": "assistant", 
                "content": ai_response
            })
            
            # Limit history size to prevent token overflow
            # Keep only the last MAX_HISTORY messages
            if len(conversation_history) > Config.MAX_HISTORY * 2:
                # Remove oldest messages (keep system + recent messages)
                conversation_history = conversation_history[-(Config.MAX_HISTORY * 2):]
    
    except KeyboardInterrupt:
        # Handle Ctrl+C gracefully
        print("\n\n⚠️  Interrupted by user. Shutting down SAKI...")
        print("👋 Goodbye!\n")
        sys.exit(0)
    
    except Exception as e:
        # Handle unexpected errors
        print(f"\n❌ An unexpected error occurred: {str(e)}")
        print("Please check your configuration and try again.\n")
        sys.exit(1)


# This runs when you execute: python main.py
if __name__ == "__main__":
    main()
