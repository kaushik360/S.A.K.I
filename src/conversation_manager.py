"""
Conversation Manager - Handles saving and loading conversations
"""

import json
import re
from datetime import datetime
from pathlib import Path

class ConversationManager:
    """Manages conversation persistence (saving/loading)."""
    
    def __init__(self, data_dir=None):
        """
        Initialize with the directory where conversations are stored.

        If no directory is given, use <project root>/data/conversations,
        independent of the folder SAKI is launched from.
        """
        if data_dir is None:
            data_dir = Path(__file__).resolve().parent.parent / "data" / "conversations"
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
    
    def _sanitize_title(self, title: str) -> str:
        """
        Sanitize title for safe filename usage.
        Keep letters, digits, spaces, hyphens, underscores.
        Replace spaces with underscores, limit to 50 chars.
        """
        if not title:
            return "conversation"
        
        # Keep only safe characters: letters, digits, spaces, hyphens, underscores
        sanitized = re.sub(r'[^\w\s\-]', '', title)
        
        # Replace spaces with underscores
        sanitized = sanitized.replace(' ', '_')
        
        # Remove multiple underscores
        sanitized = re.sub(r'_+', '_', sanitized)
        
        # Limit length to 50 chars
        sanitized = sanitized[:50]
        
        # Strip leading/trailing underscores
        sanitized = sanitized.strip('_')
        
        # Fallback if empty after sanitization
        return sanitized if sanitized else "conversation"
    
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
        
        # Original title for JSON storage
        original_title = title if title else "auto"
        
        # Sanitize title for filename
        if title:
            safe_title = self._sanitize_title(title)
            filename = f"{timestamp}_{safe_title}.json"
        else:
            # Avoid redundant timestamp in filename for auto titles
            filename = f"{timestamp}_auto.json"
        
        filepath = self.data_dir / filename
        
        data = {
            "timestamp": timestamp,
            "title": original_title,  # Keep original title in JSON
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
        """List all saved conversations, skipping corrupted files."""
        files = sorted(self.data_dir.glob("*.json"), reverse=True)
        
        conversations = []
        for filepath in files:
            try:
                with open(filepath, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    conversations.append({
                        "filename": filepath.name,
                        "title": data.get("title", "Untitled"),
                        "timestamp": data.get("timestamp", "Unknown"),
                        "message_count": data.get("message_count", 0)
                    })
            except json.JSONDecodeError:
                print(f"⚠️  Skipping corrupted file: {filepath.name}")
            except Exception as e:
                print(f"⚠️  Error reading {filepath.name}: {e}")
        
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
