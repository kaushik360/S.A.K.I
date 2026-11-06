"""
SAKI - Personal AI Companion
Main Application Entry Point

This is where SAKI comes to life!
Run this file to start chatting with your AI companion.
"""

from ai_handler import AIHandler
from config import Config
from conversation_manager import ConversationManager
import sys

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
    
    try:
        # Step 1: Validate configuration (check API key exists)
        print("🔧 Initializing SAKI...")
        Config.validate()
        
        # Step 2: Create AI handler
        ai_handler = AIHandler()
        
        # Step 2.5: Create conversation manager
        convo_manager = ConversationManager()
        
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
            
            # Get AI response
            print()  # Blank line for spacing
            ai_response = ai_handler.get_response(
                user_message=user_input,
                conversation_history=conversation_history
            )
            
            # Display AI response
            print(f"🤖 SAKI: {ai_response}\n")
            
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
