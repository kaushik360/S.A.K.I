"""
SAKI Core - the "brain" of one chat session, with no terminal code.

WHY THIS FILE EXISTS
--------------------
main.py mixes two jobs: talking to the terminal (input()/print()) and
running SAKI's logic (memory, AI, history). A web server can't use
input() or print(), so it can't reuse main.py.

This file holds only the logic. Anything that wants to talk to SAKI
(the terminal today, the FastAPI/WebSocket server in Stage 4) creates a
SakiSession and calls its methods. Methods RETURN data instead of
printing it, and never ask questions with input(); confirming dangerous
actions (like clearing memory) is the caller's job.

main.py is intentionally NOT changed yet - it keeps working exactly as before.

Usage:
    session = SakiSession()
    result = session.chat("Hi SAKI!")
    if result.ok:
        print(result.reply)
"""

from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

from ai_handler import AIHandler
from config import Config
from conversation_manager import ConversationManager
from memory_manager import MemoryManager


@dataclass
class ChatResult:
    """
    What one chat turn produced.

    A dataclass is just a small class for holding data; Python writes the
    __init__ for us. Returning this object (instead of a bare string) lets
    the caller tell success from failure and see which memories were used.
    """
    reply: Optional[str]                      # SAKI's answer, or None on failure
    error: Optional[str] = None               # Human-readable error, if any
    memories_used: List[Dict] = field(default_factory=list)
    memories_stored: int = 0                  # New memories saved this turn

    @property
    def ok(self) -> bool:
        return self.reply is not None and self.error is None


class SakiSession:
    """
    One conversation with SAKI.

    Holds the conversation history for this session and connects the
    existing modules: AIHandler, MemoryManager, ConversationManager.
    Each session has its own history, so in the future two browser tabs
    can each have their own SakiSession.
    """

    def __init__(self,
                 ai_handler: Optional[AIHandler] = None,
                 memory_manager: Optional[MemoryManager] = None,
                 conversation_manager: Optional[ConversationManager] = None):
        # Fail early with a clear message if the API key is missing.
        Config.validate()

        # Parts can be passed in (handy for sharing or testing); otherwise
        # we create them, exactly like main.py does.
        self.ai = ai_handler or AIHandler()
        self.memory = memory_manager or MemoryManager()
        self.conversations = conversation_manager or ConversationManager()

        self.history: List[Dict] = []

    # ------------------------------------------------------------------ #
    # Chat
    # ------------------------------------------------------------------ #

    def chat(self, user_message: str, extract: bool = True) -> ChatResult:
        """
        Run one chat turn: retrieve memories -> ask AI -> update history
        -> (optionally) extract new memories.

        extract=False lets a caller skip extraction here and run
        extract_memories() itself later (e.g. in the background, so the
        reply reaches the user faster - planned for Stage 4).
        """
        user_message = (user_message or "").strip()
        if not user_message:
            return ChatResult(reply=None, error="Empty message")

        memories = self.memory.get_relevant_memories(user_message)

        reply = self.ai.get_response(
            user_message=user_message,
            conversation_history=self.history,
            memories=memories,
        )

        # Reasoning models can return None or "" if they run out of tokens.
        if not reply or not reply.strip():
            return ChatResult(
                reply=None,
                error="SAKI couldn't produce a reply. Please try again.",
                memories_used=memories,
            )

        stored = self.extract_memories(user_message, reply) if extract else 0

        self._append_to_history(user_message, reply)

        return ChatResult(reply=reply, memories_used=memories, memories_stored=stored)

    def _append_to_history(self, user_message: str, reply: str):
        """Add an exchange and trim history (same rules as main.py)."""
        self.history.append({"role": "user", "content": user_message})
        self.history.append({"role": "assistant", "content": reply})

        if len(self.history) > Config.MAX_HISTORY:
            self.history = self.history[-Config.MAX_HISTORY:]
            # History sent to the AI must start with a user message.
            if self.history and self.history[0]["role"] != "user":
                self.history = self.history[1:]

    def clear(self):
        """Start a fresh conversation (memories are kept)."""
        self.history = []

    # ------------------------------------------------------------------ #
    # Memory
    # ------------------------------------------------------------------ #

    def extract_memories(self, user_message: str, assistant_message: str,
                         force: bool = False) -> int:
        """Extract and store memories from one exchange. Returns count stored."""
        return self.memory.extract_and_store(user_message, assistant_message, force=force)

    def extract_from_last_exchange(self, force: bool = True) -> int:
        """Force-extract from the most recent exchange (used on exit/disconnect)."""
        if len(self.history) < 2:
            return 0
        user_msg = self.history[-2]["content"]
        assistant_msg = self.history[-1]["content"]
        if not user_msg or not assistant_msg:
            return 0
        return self.extract_memories(user_msg, assistant_msg, force=force)

    def list_memories(self, category: Optional[str] = None) -> List[Dict]:
        return self.memory.list_all_memories(category)

    def search_memories(self, query: str) -> List[Dict]:
        return self.memory.search_memories(query)

    def memory_stats(self) -> Dict:
        return self.memory.get_statistics()

    def delete_memory(self, memory_id: str) -> bool:
        return self.memory.delete_memory(memory_id)

    def clear_memories(self) -> bool:
        """Delete ALL memories. The caller must confirm with the user first."""
        return self.memory.clear_all_memories()

    def dedupe_memories(self) -> int:
        """Remove near-duplicate memories (same 80% rule as main.py). Returns count removed."""
        seen_word_sets = []
        duplicates = []
        for mem in self.memory.list_all_memories():
            words = set(mem["content"].lower().strip().split())
            if not words:
                continue
            is_dup = any(
                len(words & seen) / max(len(words), len(seen)) > 0.8
                for seen in seen_word_sets
            )
            if is_dup:
                duplicates.append(mem["id"])
            else:
                seen_word_sets.append(words)

        for dup_id in duplicates:
            self.memory.delete_memory(dup_id)
        return len(duplicates)

    # ------------------------------------------------------------------ #
    # Saved conversations
    # ------------------------------------------------------------------ #

    def save_conversation(self, title: Optional[str] = None) -> Optional[str]:
        """Save current history. Returns the filename, or None if nothing to save."""
        if not self.history:
            return None
        path = self.conversations.save_conversation(self.history, title or None)
        return path.name

    def list_conversations(self) -> List[Dict]:
        return self.conversations.list_conversations()

    def load_conversation(self, filename: str) -> int:
        """Replace current history with a saved one. Returns message count."""
        self._check_filename(filename)
        self.history = self.conversations.load_conversation(filename)
        return len(self.history)

    def delete_conversation(self, filename: str) -> bool:
        self._check_filename(filename)
        return self.conversations.delete_conversation(filename)

    @staticmethod
    def _check_filename(filename: str):
        """
        Safety check: only allow a plain file name like "2026..._auto.json".

        Later, filenames will arrive from the browser. Without this, a
        name like "..\\..\\secret.txt" could reach files outside
        data/conversations (a "path traversal" attack).
        """
        if not filename or Path(filename).name != filename or not filename.endswith(".json"):
            raise ValueError(f"Invalid conversation filename: {filename!r}")
