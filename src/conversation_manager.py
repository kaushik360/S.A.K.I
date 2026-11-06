"""
Conversation Manager - Handles saving and loading conversations
"""

import json
import os
from datetime import datetime
from pathlib import Path

class ConversationManager:
    """Manages conversation persistence (saving/loading)."""
    
    def __init__(self, data_dir="data/conversations"):
        """Initialize with the directory where conversations are stored."""
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
    
    def save_conversation(self, conversation_history, title=None):
        """
        Save a conversation to a JSON file.
        
        Args:
            conversation_history: List of message dicts
            title: Optional title (auto-generated if None)
        
        Returns:
            Path to saved file
        """
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        
        if not title:
            title = f"conversation_{timestamp}"
        
        filename = f"{timestamp}_{title}.json"
        filepath = self.data_dir / filename
        
        data = {
            "timestamp": timestamp,
            "title": title,
            "messages": conversation_history,
            "message_count": len(conversation_history)
        }
        
        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        
        return filepath
    
    def load_conversation(self, filename):
        """Load a conversation from a JSON file."""
        filepath = self.data_dir / filename
        
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        return data['messages']
    
    def list_conversations(self):
        """List all saved conversations."""
        files = sorted(self.data_dir.glob("*.json"), reverse=True)
        
        conversations = []
        for filepath in files:
            with open(filepath, 'r', encoding='utf-8') as f:
                data = json.load(f)
                conversations.append({
                    "filename": filepath.name,
                    "title": data.get("title", "Untitled"),
                    "timestamp": data.get("timestamp", "Unknown"),
                    "message_count": data.get("message_count", 0)
                })
        
        return conversations
    
    def delete_conversation(self, filename):
        """Delete a conversation file."""
        filepath = self.data_dir / filename
        if filepath.exists():
            filepath.unlink()
            return True
        return False


# Quick test
if __name__ == "__main__":
    manager = ConversationManager()
    
    # Test save
    test_history = [
        {"role": "user", "content": "Hello!"},
        {"role": "assistant", "content": "Hi there!"}
    ]
    
    saved_path = manager.save_conversation(test_history, "test_chat")
    print(f"✅ Saved to: {saved_path}")
    
    # Test list
    convos = manager.list_conversations()
    print(f"✅ Found {len(convos)} conversations")
