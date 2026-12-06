"""
Memory Extractor - Identifies important information from conversations
Uses AI-assisted extraction via Groq API
"""

from groq import Groq
from config import Config
import groq_fallback
import json
import re


class MemoryExtractor:
    """
    Analyzes conversations to identify information worth remembering.
    Uses the existing Groq API for intelligent extraction.
    """
    
    # Categories that can be extracted
    CATEGORIES = [
        'personal',      # Name, age, location, basic facts
        'preferences',   # Likes, dislikes, favorites
        'goals',         # Objectives, targets, aspirations
        'interests',     # Hobbies, topics of interest
        'projects',      # Ongoing work, builds
        'decisions',     # Important choices made
        'learning'       # Study topics, courses, skills
    ]
    
    # Patterns to exclude (sensitive information)
    SENSITIVE_PATTERNS = [
        r'\bpassword\s*[:=]',  # password: or password=
        r'api[_\s]?key\s*[:=]',  # api_key: or apikey=
        r'\bsecret[_\s]?(key|token|password)\s*[:=]',  # secret_key: etc (removed "code")
        r'\btoken\s*[:=]',  # token:
        r'credit[_\s]?card',
        r'\d{16}',  # Credit card numbers
        r'\bssn\b',
        r'social[_\s]?security'
    ]
    
    def __init__(self):
        """Initialize extractor with Groq client."""
        self.client = Groq(api_key=Config.GROQ_API_KEY)
        self.model = Config.MODEL_NAME
        
        # Extraction system prompt
        self.extraction_prompt = """You are a memory extraction assistant. Your job is to analyze conversations and identify ONLY important, long-term information that should be remembered about the user.

Extract information in these categories:
- personal: Basic facts (name, age, location, occupation)
- preferences: Likes, dislikes, favorites
- goals: Objectives, targets, exams, milestones
- interests: Hobbies, topics of interest
- projects: Ongoing work, builds, creations
- decisions: Important choices made
- learning: Study topics, courses, skills being learned

RULES:
1. Extract ONLY factual, long-term information
2. Ignore temporary statements like "I'm feeling tired today"
3. Ignore questions and requests
4. Extract specific, actionable facts
5. Be concise - one sentence per memory
6. Return ONLY valid JSON or the word "NONE"

OUTPUT FORMAT:
{{
  "memories": [
    {{
      "content": "User is preparing for MHT CET 2027",
      "category": "goals",
      "confidence": "high"
    }}
  ]
}}

If nothing important, return: NONE

Analyze this conversation:
User: {user_message}
Assistant: {assistant_message}

Extract memories:"""
    
    def extract_memories(self, user_message: str, assistant_message: str) -> list:
        """
        Extract important memories from a conversation exchange.
        
        Args:
            user_message: What the user said
            assistant_message: How the assistant responded
        
        Returns:
            List of memory dicts with content, category, confidence
        """
        # Check for sensitive information
        combined_text = f"{user_message} {assistant_message}".lower()
        for pattern in self.SENSITIVE_PATTERNS:
            if re.search(pattern, combined_text, re.IGNORECASE):
                print("🔒 Sensitive information detected, skipping extraction")
                return []
        
        # Skip very short exchanges
        if len(user_message.split()) < 3:
            return []
        
        # Build extraction prompt
        prompt = self.extraction_prompt.format(
            user_message=user_message,
            assistant_message=assistant_message
        )
        
        try:
            # Call Groq API for extraction
            # Try with reasoning_effort parameter (for reasoning models)
            try:
                response = groq_fallback.create(
                    self.client,
                    model=self.model,
                    messages=[
                        {"role": "system", "content": "You are a memory extraction assistant."},
                        {"role": "user", "content": prompt}
                    ],
                    temperature=0.3,  # Lower temperature for more consistent extraction
                    max_tokens=Config.EXTRACTION_MAX_TOKENS,
                    reasoning_effort="low"  # For reasoning models, minimize reasoning tokens
                )
            except TypeError:
                # Fallback: SDK doesn't support reasoning_effort, use extra_body instead
                response = groq_fallback.create(
                    self.client,
                    model=self.model,
                    messages=[
                        {"role": "system", "content": "You are a memory extraction assistant."},
                        {"role": "user", "content": prompt}
                    ],
                    temperature=0.3,
                    max_tokens=Config.EXTRACTION_MAX_TOKENS,
                    extra_body={"reasoning_effort": "low"}
                )
            
            # Handle None response safely
            result = (response.choices[0].message.content or "").strip()
            
            # Handle "NONE" response (strict check)
            if result.strip().upper() == "NONE":
                return []
            
            # Parse JSON response
            try:
                # Strip markdown code fences if present
                result = re.sub(r'^```(?:json)?\s*', '', result)
                result = re.sub(r'\s*```$', '', result)
                
                # Extract JSON from response (may have other formatting)
                json_match = re.search(r'\{.*\}', result, re.DOTALL)
                if json_match:
                    result = json_match.group(0)
                
                data = json.loads(result)
                
                if 'memories' in data and isinstance(data['memories'], list):
                    # Validate each memory
                    validated_memories = []
                    for mem in data['memories']:
                        if self._validate_memory(mem):
                            validated_memories.append(mem)
                    
                    return validated_memories
                
            except json.JSONDecodeError:
                print(f"⚠️  Failed to parse extraction result: {result[:100]}")
                return []
        
        except Exception as e:
            print(f"⚠️  Extraction error: {e}")
            return []
        
        return []
    
    def _validate_memory(self, memory: dict) -> bool:
        """Validate that a memory dict has required fields."""
        required = ['content', 'category', 'confidence']
        
        if not all(key in memory for key in required):
            return False
        
        if memory['category'] not in self.CATEGORIES:
            return False
        
        if memory['confidence'] not in ['low', 'medium', 'high']:
            return False
        
        if not memory['content'] or len(memory['content'].strip()) < 5:
            return False
        
        return True
    
    def should_extract(self, message_count: int) -> bool:
        """
        Determine if extraction should run based on message count.
        Throttles to avoid excessive API calls.
        
        Args:
            message_count: Number of messages in current session
        
        Returns:
            True if extraction should run
        """
        # Extract aggressively early (messages 1-3), then throttle
        if message_count <= 3:
            return True
        if message_count == 5 or message_count == 10:
            return True
        if message_count > 10 and message_count % 5 == 0:
            return True
        return False


# Test functionality
if __name__ == "__main__":
    print("Testing Memory Extractor...\n")
    
    # Validate config first
    Config.validate()
    
    # Initialize extractor
    extractor = MemoryExtractor()
    print("✅ Extractor initialized\n")
    
    # Test 1: Extract from goal statement
    print("Test 1: Goal extraction")
    user_msg = "I'm preparing for the MHT CET 2027 exam and need to study physics, chemistry, and math."
    asst_msg = "That's great! MHT CET is an important exam. I can help you create a study schedule. What subjects would you like to focus on first?"
    
    memories = extractor.extract_memories(user_msg, asst_msg)
    print(f"✅ Extracted {len(memories)} memories:")
    for mem in memories:
        print(f"   - [{mem['category']}] {mem['content']} (confidence: {mem['confidence']})")
    print()
    
    # Test 2: Extract from project statement
    print("Test 2: Project extraction")
    user_msg = "I'm building a personal AI companion called SAKI using Python and Groq API."
    asst_msg = "That sounds like an exciting project! Using Python and Groq is a great choice. What features are you planning to implement?"
    
    memories = extractor.extract_memories(user_msg, asst_msg)
    print(f"✅ Extracted {len(memories)} memories:")
    for mem in memories:
        print(f"   - [{mem['category']}] {mem['content']} (confidence: {mem['confidence']})")
    print()
    
    # Test 3: No extraction (temporary statement)
    print("Test 3: Temporary statement (should skip)")
    user_msg = "I'm feeling tired today."
    asst_msg = "I hope you get some rest!"
    
    memories = extractor.extract_memories(user_msg, asst_msg)
    print(f"✅ Extracted {len(memories)} memories (expected 0)")
    print()
    
    # Test 4: Sensitive information (should skip)
    print("Test 4: Sensitive information (should skip)")
    user_msg = "My password is secret123"
    asst_msg = "I can help you with that."
    
    memories = extractor.extract_memories(user_msg, asst_msg)
    print(f"✅ Extracted {len(memories)} memories (expected 0)")
    print()
    
    # Test 5: Throttling logic
    print("Test 5: Extraction throttling")
    for i in range(1, 12):
        should = extractor.should_extract(i)
        if should:
            print(f"   Message {i}: Extract ✓")
    print()
    
    print("All tests complete! ✅")
