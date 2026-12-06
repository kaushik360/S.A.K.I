"""
Smarter memory search: find memories by MEANING, not only by shared words.

"what should I eat tonight?" finds "User is vegetarian", "I'm anxious about
jobs" finds "User feels stressed about college placements", although they
share no words. Each memory becomes an embedding (a list of numbers that
describes its meaning) and the message is compared with all of them.

HOW
  - fastembed runs a small embedding model locally on the CPU (ONNX, no
    torch, no GPU, no API calls: Groq's limits aren't touched, nothing leaves
    the PC). Config.MEMORY_EMBED_MODEL, downloaded once into data/models/.
  - The model loads in the background when SAKI starts. Until it's ready, or
    if it can't load (offline on the first run, fastembed not installed,
    MEMORY_SEARCH=keyword), search() returns None and the old keyword search
    is used instead.
  - Memory embeddings are cached in data/memory/embeddings.json, keyed by
    memory id + a hash of its text, so only new or edited memories are
    embedded again. Deleted memories drop out of the cache.
  - Score = meaning similarity, plus a small bonus when words also match.
    A memory counts only when it STANDS OUT: at least Config.MEMORY_MIN_GAP
    above a typical unrelated fact's score (the median over ANCHORS, a fixed
    set of ordinary made-up facts, so it works with 1 memory or 1000), and at
    least MIN_SCORE itself.
    A fixed cutoff didn't work: with the multilingual MiniLM model a real match
    ("what should I eat?" -> "User is vegetarian") scored 0.20 while "hi"
    scored 0.25 against unrelated memories, but the real match stood 0.17
    above the median and "hi" only 0.09. So small talk ("hi", "tell me a joke")
    brings no memories at all.
  - Model choice (Dec 2026): EmbeddingGemma needs tokenizers >= 0.20, but the
    global Python here has 0.19.1 (pinned by transformers/chromadb), so the
    default is the 220 MB paraphrase-multilingual-MiniLM-L12-v2 (~50 ms per
    search). It understands English well; Roman-letter Hindi only partly
    ("aaj kya khana chahiye?" missed "vegetarian").
"""
import hashlib
import json
import os
import re
import threading
from pathlib import Path
from typing import Dict, List, Optional

from config import Config

DATA = Path(__file__).resolve().parent.parent / "data"
CACHE_FILE = DATA / "memory" / "embeddings.json"
MODELS_DIR = DATA / "models"
KEYWORD_BONUS = 0.08            # added when a real word is shared too
MIN_SCORE = 0.15                # never count a memory below this, however it stands out
# Ordinary made-up facts about all kinds of topics: how well the message matches
# THESE is the baseline a real memory must beat. (Not the user's own memories:
# with only a few of them their median says nothing.)
ANCHORS = [
    "User likes the colour blue",
    "User has a younger brother",
    "User prefers tea over coffee",
    "User lives in an apartment in the city",
    "User's laptop is three years old",
    "User enjoys watching football on weekends",
    "User is allergic to cats",
    "User wants to learn to play the guitar",
    "User takes the bus to work",
    "User's favourite season is winter",
    "User reads mystery novels",
    "User is saving money for a trip",
]


def _hash(text: str) -> str:
    return hashlib.sha1(text.strip().lower().encode("utf-8")).hexdigest()[:16]


# Words that don't make a memory relevant: her name (in half of all messages,
# "good night saki" pulled in "User is building SAKI") and common filler.
NOT_A_MATCH = {"saki", "user", "what", "that", "this", "have", "with", "your", "about", "just",
               "like", "want", "will", "from", "they", "them", "there", "would", "could", "should",
               "been", "were", "when", "then", "than", "some", "very", "really", "know", "tell"}


def _words(text: str) -> set:
    return set(re.findall(r"\w{4,}", text.lower())) - NOT_A_MATCH


class SemanticMemorySearch:
    def __init__(self):
        self.model = None
        self.error: Optional[str] = None       # why it isn't available (shown in status)
        self._loading = False
        self._lock = threading.Lock()          # model + cache: used from several threads
        self._cache: Dict[str, Dict] = {}
        self._cache_loaded = False

    # ------------------------------------------------------------------ #
    @property
    def enabled(self) -> bool:
        return Config.MEMORY_SEARCH == "semantic"

    @property
    def ready(self) -> bool:
        return self.model is not None

    def status(self) -> str:
        if not self.enabled:
            return "keywords (MEMORY_SEARCH=keyword)"
        if self.ready:
            return f"by meaning ({Config.MEMORY_EMBED_MODEL})"
        if self.error:
            return f"keywords (meaning search unavailable: {self.error})"
        return "keywords (loading the meaning model...)"

    def start(self) -> None:
        """Load the model in the background (the first run downloads it)."""
        if not self.enabled or self.ready or self._loading:
            return
        self._loading = True
        threading.Thread(target=self._load, name="memory-embeddings", daemon=True).start()

    def _load(self) -> None:
        try:
            os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
            from fastembed import TextEmbedding
            MODELS_DIR.mkdir(parents=True, exist_ok=True)
            model = TextEmbedding(Config.MEMORY_EMBED_MODEL, cache_dir=str(MODELS_DIR))
            list(model.query_embed("warm up"))           # first call is the slow one
            self.model = model
            self.error = None
            print(f"🧠 Memory search by meaning is ready ({Config.MEMORY_EMBED_MODEL})")
        except ImportError:
            self.error = "fastembed isn't installed (pip install -r requirements.txt)"
        except Exception as e:
            self.error = str(e)[:160]
        finally:
            self._loading = False
        if self.error:
            print(f"⚠️  Memory search falls back to keywords: {self.error}")

    # ------------------------------------------------------------------ #
    def _load_cache(self) -> None:
        if self._cache_loaded:
            return
        self._cache_loaded = True
        try:
            data = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
            if data.get("model") == Config.MEMORY_EMBED_MODEL:
                self._cache = data.get("items", {})
        except (OSError, ValueError):
            self._cache = {}

    def _save_cache(self) -> None:
        try:
            CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            tmp = CACHE_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps({"model": Config.MEMORY_EMBED_MODEL, "items": self._cache}),
                           encoding="utf-8")
            os.replace(tmp, CACHE_FILE)
        except OSError as e:
            print(f"⚠️  Couldn't save memory embeddings: {e}")

    def _anchor_vectors(self):
        """Unit vectors of ANCHORS (computed once per run)."""
        import numpy as np
        if getattr(self, "_anchors", None) is None:
            vecs = np.array(list(self.model.passage_embed(ANCHORS)), dtype=np.float32)
            self._anchors = vecs / np.maximum(np.linalg.norm(vecs, axis=1, keepdims=True), 1e-9)
        return self._anchors

    def _vectors(self, memories: List[Dict]):
        """Unit vectors for these memories (embeds new/changed ones, forgets deleted ones)."""
        import numpy as np
        self._load_cache()
        missing = [m for m in memories
                   if self._cache.get(m["id"], {}).get("hash") != _hash(m["content"])]
        changed = bool(missing)
        if missing:
            for mem, vec in zip(missing, self.model.passage_embed([m["content"] for m in missing])):
                vec = np.asarray(vec, dtype=np.float32)
                vec /= (np.linalg.norm(vec) or 1.0)
                self._cache[mem["id"]] = {"hash": _hash(mem["content"]),
                                          "vec": [round(float(x), 5) for x in vec]}
        alive = {m["id"] for m in memories}
        for gone in [k for k in self._cache if k not in alive]:
            del self._cache[gone]
            changed = True
        if changed:
            self._save_cache()
        return np.array([self._cache[m["id"]]["vec"] for m in memories], dtype=np.float32)

    def search(self, query: str, memories: List[Dict], limit: int = 5,
               min_gap: Optional[float] = None) -> Optional[List[Dict]]:
        """
        The memories that stand out in meaning for this query, best first, each
        with a 'score'. None when meaning search isn't available (use keywords
        then). min_gap < 0 returns every memory, ranked (for testing).
        """
        if not self.ready or not query or not query.strip():
            return None
        if not memories:
            return []
        import numpy as np
        gap = Config.MEMORY_MIN_GAP if min_gap is None else min_gap
        try:
            with self._lock:
                vectors = self._vectors(memories)
                anchors = self._anchor_vectors()
                q = np.asarray(next(iter(self.model.query_embed(query))), dtype=np.float32)
            q /= (np.linalg.norm(q) or 1.0)
            scores = vectors @ q
            typical = float(np.median(anchors @ q))
        except Exception as e:
            print(f"⚠️  Meaning search failed, using keywords: {e}")
            return None
        words = _words(query)
        scored = []
        for mem, score in zip(memories, scores):
            score = float(score)
            if words & _words(mem["content"]):
                score += KEYWORD_BONUS
            scored.append((score, mem))
        ranked = [{**mem, "score": round(score, 3)} for score, mem in scored
                  if gap < 0 or (score >= MIN_SCORE and score - typical >= gap)]
        ranked.sort(key=lambda m: m["score"], reverse=True)
        return ranked[:limit]


# One for the whole process: the model is ~100s of MB, load it once.
semantic_search = SemanticMemorySearch()
