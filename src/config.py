"""
SAKI Configuration Module

This file loads all configuration settings, especially secret API keys.
It reads from the .env file to keep secrets safe.
"""

from dotenv import load_dotenv
import os
import textwrap

# Load environment variables from .env file
load_dotenv()

class Config:
    """
    Configuration class for SAKI.
    
    This class holds all settings that SAKI needs to run.
    It's organized as a class so we can access settings easily
    from anywhere in the project.
    """
    
    # AI Model Configuration
    GROQ_API_KEY = os.getenv("GROQ_API_KEY")
    MODEL_NAME = "openai/gpt-oss-20b"  # GPT-OSS 20B model (2026 current)
    
    # Token budgets for reasoning model (gpt-oss-20b uses reasoning tokens)
    CHAT_MAX_TOKENS = 2000
    EXTRACTION_MAX_TOKENS = 1500
    
    # Voice Configuration (Fish Audio API)
    FISH_API_KEY = os.getenv("FISH_API_KEY")
    FISH_VOICE_ID = os.getenv("FISH_VOICE_ID", "")
    FISH_TTS_MODEL = os.getenv("FISH_TTS_MODEL", "s2.1-pro-free")
    VOICE_ENABLED_DEFAULT = False
    VOICE_MAX_CHARS = int(os.getenv("VOICE_MAX_CHARS", "2000"))  # 0 = unlimited
    VOICE_DEBUG = os.getenv("VOICE_DEBUG", "").lower() in ("true", "1", "yes")
    
    # Speech-to-Text Configuration (Groq Whisper API)
    STT_MODEL = "whisper-large-v3-turbo"
    STT_LANGUAGE = os.getenv("STT_LANGUAGE", "en")  # Empty string = auto-detect
    STT_MAX_SECONDS = 60
    
    # SAKI Personality
    SAKI_NAME = "SAKI"
    SYSTEM_PROMPT = textwrap.dedent("""
        You are SAKI, a personal AI companion. You are helpful, 
        friendly, and slightly humorous. You provide accurate information while 
        maintaining a casual, approachable personality.
        
        IMPORTANT: You have access to a long-term memory system. When relevant information 
        about the user is provided in your context, use it naturally in your responses. 
        If asked what you remember or know about the user, reference the specific 
        information provided in the "Relevant Information About User" section if present.
    """).strip()
    
    # Conversation Settings
    MAX_HISTORY = 10  # Keep exactly 10 messages for context
    
    # Validate that API key exists
    @staticmethod
    def validate():
        """
        Check if all required configuration is present.
        If something is missing, tell the user clearly.
        """
        if not Config.GROQ_API_KEY:
            raise ValueError(
                "❌ GROQ_API_KEY not found!\n"
                "Please create a .env file with your API key.\n"
                "See .env.example for the template."
            )
        print("✅ Configuration loaded successfully!")

# Run validation when this file is imported
if __name__ == "__main__":
    Config.validate()
    print(f"🤖 SAKI configured with model: {Config.MODEL_NAME}")
