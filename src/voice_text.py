"""
Voice Text Helpers - prepare SAKI's reply text for text-to-speech.

These functions were moved out of voice_handler.py unchanged so that both
the terminal voice (voice_handler.py) and the web server (voice_service.py)
use the SAME rules for what SAKI says out loud.
"""

import re


def clean_text(text: str) -> str:
    """Remove things that sound bad when read aloud (code, URLs, emoji, markdown)."""
    text = re.sub(r'```[\s\S]*?```', 'see the code on screen', text)
    text = re.sub(r'`([^`]+)`', r'\1', text)
    text = re.sub(r'https?://\S+', '', text)
    text = re.sub(r'^[❌✅].+$', '', text, flags=re.MULTILINE)
    text = re.sub(r'[\U0001F300-\U0001F9FF\U0001F600-\U0001F64F'
                  r'\U0001F680-\U0001F6FF☀-⛿✀-➿]', '', text)
    text = re.sub(r'[*`]', '', text)
    text = re.sub(r'(?<!\w)_(?!\w)', ' ', text)
    text = re.sub(r'(?<=\s)_|_(?=\s)', ' ', text)
    text = re.sub(r'^#+\s+', '', text, flags=re.MULTILINE)
    text = re.sub(r'^>\s+', '', text, flags=re.MULTILINE)
    text = re.sub(r'\n+', ' ', text)
    text = re.sub(r'\s+', ' ', text)
    return text.strip()


def limit_length(text: str, max_chars: int) -> str:
    """
    Cut very long replies at the last sentence end before max_chars.
    max_chars <= 0 means unlimited (VOICE_MAX_CHARS=0 in .env).
    """
    if max_chars <= 0 or len(text) <= max_chars:
        return text
    truncated = text[:max_chars]
    last_boundary = max(
        truncated.rfind('.'), truncated.rfind('!'),
        truncated.rfind('?'), truncated.rfind('\n')
    )
    return truncated[:last_boundary + 1] if last_boundary > 0 else truncated


def split_into_chunks(text: str, max_len: int = 300) -> list:
    """
    Split text into pieces of at most ~max_len characters, at sentence ends
    (or commas for very long sentences). Short pieces are converted to
    audio faster, so SAKI can start talking before the whole reply is ready.
    """
    if len(text) <= max_len:
        return [text]

    chunks, current_chunk = [], ""
    sentences = re.split(r'([.!?\n]+)', text)

    combined = []
    for i in range(0, len(sentences) - 1, 2):
        combined.append(sentences[i] + (sentences[i + 1] if i + 1 < len(sentences) else ''))
    if len(sentences) % 2 == 1:
        combined.append(sentences[-1])

    for sentence in combined:
        sentence = sentence.strip()
        if not sentence:
            continue
        if len(current_chunk) + len(sentence) + 1 <= max_len:
            current_chunk = (current_chunk + " " + sentence).strip()
        else:
            if current_chunk:
                chunks.append(current_chunk)
            if len(sentence) > max_len:
                parts, temp = re.split(r'(,)', sentence), ""
                for part in parts:
                    if len(temp) + len(part) <= max_len:
                        temp += part
                    else:
                        if temp:
                            chunks.append(temp.strip())
                        temp = part
                current_chunk = temp.strip()
            else:
                current_chunk = sentence

    if current_chunk:
        chunks.append(current_chunk)
    return chunks
