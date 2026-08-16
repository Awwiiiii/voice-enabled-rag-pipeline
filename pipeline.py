"""
pipeline.py — RAGHarness: the structured orchestration layer

Flow:
    Audio  →  [STT: Sarvam saaras:v3]
           →  [Guardrail: unsafe / off-topic]
           →  [Retriever: BM25 + FAISS Hybrid RRF]
           →  [Guardrail: grounding + hallucination]
           →  [LLM: Gemini Flash]
           →  Structured RAGResponse (with per-stage latency)

Features:
  • Pydantic I/O models
  • Tenacity retry on STT + LLM calls
  • Async-compatible (asyncio.to_thread wrappers)
  • Per-stage perf_counter timing
"""

import patch_torch
import os
import json
import pickle
import logging
import time
import re
from pathlib import Path
from typing import List, Optional, Dict, Any

import numpy as np
from dotenv import load_dotenv
from pydantic import BaseModel, Field
from tenacity import retry, stop_after_attempt, wait_exponential, before_sleep_log
import faiss
from rank_bm25 import BM25Okapi
from sentence_transformers import SentenceTransformer
import google.generativeai as genai

load_dotenv()
logger = logging.getLogger(__name__)

# ─────────────────────────── Config ────────────────────────────
INDEX_DIR    = Path(os.getenv("INDEX_PATH", "data/faiss_index")).resolve()
EMBED_MODEL  = os.getenv("EMBED_MODEL", "all-MiniLM-L6-v2")
TOP_K        = int(os.getenv("TOP_K", "5"))
GOOGLE_KEY   = os.getenv("GOOGLE_API_KEY", "")
SARVAM_KEY   = os.getenv("SARVAM_API_KEY", "")


# ═══════════════════════════════════════════════════════════════
# PYDANTIC I/O MODELS
# ═══════════════════════════════════════════════════════════════

class RAGQuery(BaseModel):
    text: str = Field(..., min_length=3, max_length=1000, description="User question")
    top_k: int = Field(default=TOP_K, ge=1, le=20)
    use_hnsw: bool = Field(default=True, description="Use HNSW (faster) vs Flat (exact)")


class RetrievedPassage(BaseModel):
    text: str
    score: float
    strategy: str
    query_type: str
    rank: int


class LatencyBreakdown(BaseModel):
    stt_ms: float = 0.0
    retrieval_ms: float = 0.0
    generation_ms: float = 0.0
    guardrail_ms: float = 0.0
    total_ms: float = 0.0


class RAGResponse(BaseModel):
    query: str
    answer: str
    passages: List[RetrievedPassage]
    latency: LatencyBreakdown
    guardrail_passed: bool
    guardrail_note: str = ""
    error: Optional[str] = None


# ═══════════════════════════════════════════════════════════════
# RETRIEVER  (BM25 + FAISS → Reciprocal Rank Fusion)
# ═══════════════════════════════════════════════════════════════

class HybridRetriever:
    """Loads pre-built FAISS indexes and BM25 corpus from disk."""

    def __init__(self):
        self._loaded = False
        self.flat_index: Optional[faiss.Index] = None
        self.hnsw_index: Optional[faiss.Index] = None
        self.chunks_meta: List[Dict] = []
        self.bm25: Optional[BM25Okapi] = None
        self.embed_model: Optional[SentenceTransformer] = None

    def load(self):
        if self._loaded:
            return
        logger.info("Loading FAISS indexes…")
        self.flat_index = faiss.read_index(str(INDEX_DIR / "flat.index"))
        self.hnsw_index = faiss.read_index(str(INDEX_DIR / "hnsw.index"))

        logger.info("Loading chunk metadata…")
        with open(INDEX_DIR / "chunks_meta.json", encoding="utf-8") as f:
            self.chunks_meta = json.load(f)

        logger.info("Loading BM25 corpus…")
        with open(INDEX_DIR / "bm25_corpus.pkl", "rb") as f:
            corpus = pickle.load(f)
        self.bm25 = BM25Okapi(corpus)

        logger.info(f"Loading embedding model ({EMBED_MODEL})…")
        self.embed_model = SentenceTransformer(EMBED_MODEL)
        self._loaded = True
        logger.info(f"Retriever ready — {len(self.chunks_meta)} chunks")

    def _faiss_search(self, query: str, k: int, use_hnsw: bool) -> List[int]:
        """Return chunk indices ranked by vector similarity."""
        emb = self.embed_model.encode([query], normalize_embeddings=True).astype("float32")
        index = self.hnsw_index if use_hnsw else self.flat_index
        _, ids = index.search(emb, k)
        return ids[0].tolist()

    def _bm25_search(self, query: str, k: int) -> List[int]:
        """Return chunk indices ranked by BM25 score."""
        tokens = re.sub(r"[^\w\s]", " ", query.lower()).split()
        scores = self.bm25.get_scores(tokens)
        top_ids = np.argsort(scores)[::-1][:k].tolist()
        return top_ids

    @staticmethod
    def _rrf(ranked_lists: List[List[int]], k: int = 60) -> List[int]:
        """Reciprocal Rank Fusion."""
        scores: Dict[int, float] = {}
        for ranked in ranked_lists:
            for rank, doc_id in enumerate(ranked):
                scores[doc_id] = scores.get(doc_id, 0) + 1.0 / (k + rank + 1)
        return sorted(scores, key=scores.get, reverse=True)

    def retrieve(self, query: str, top_k: int = TOP_K, use_hnsw: bool = True) -> List[RetrievedPassage]:
        faiss_ids  = self._faiss_search(query, top_k * 2, use_hnsw)
        bm25_ids   = self._bm25_search(query, top_k * 2)
        fused_ids  = self._rrf([faiss_ids, bm25_ids])[:top_k]

        if not fused_ids:
            return []

        valid_indices = [idx for idx in fused_ids if idx < len(self.chunks_meta)]
        chunks = [self.chunks_meta[idx] for idx in valid_indices]

        if not chunks:
            return []

        emb_q = self.embed_model.encode([query], normalize_embeddings=True)[0]
        emb_cs = self.embed_model.encode([c["text"] for c in chunks], normalize_embeddings=True)

        results = []
        for rank, (chunk, emb_c) in enumerate(zip(chunks, emb_cs)):
            score = float(emb_q @ emb_c)
            results.append(RetrievedPassage(
                text=chunk["text"],
                score=round(score, 4),
                strategy=chunk.get("strategy", "unknown"),
                query_type=chunk.get("query_type", "unknown"),
                rank=rank + 1,
            ))
        return results


# ═══════════════════════════════════════════════════════════════
# STT  (Sarvam saaras:v3)
# ═══════════════════════════════════════════════════════════════

@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=1, max=8),
    before_sleep=before_sleep_log(logger, logging.WARNING),
    reraise=True,
)
def transcribe_audio(audio_bytes: bytes, filename: str = "audio.wav") -> str:
    """Send audio to Sarvam STT and return transcript text."""
    if not SARVAM_KEY:
        raise ValueError("SARVAM_API_KEY not set. Add it to your .env file.")
    import requests
    headers = {"api-subscription-key": SARVAM_KEY}
    if filename.endswith(".webm"):
        mime_type = "audio/webm"
    elif filename.endswith(".ogg"):
        mime_type = "audio/ogg"
    elif filename.endswith(".mp3"):
        mime_type = "audio/mpeg"
    else:
        mime_type = "audio/wav"
    files   = {"file": (filename, audio_bytes, mime_type)}
    data    = {"model": "saaras:v3", "with_timestamps": False}
    resp = requests.post(
        "https://api.sarvam.ai/speech-to-text",
        headers=headers,
        files=files,
        data=data,
        timeout=30,
    )
    if resp.status_code != 200:
        raise ValueError(f"Sarvam STT failed (HTTP {resp.status_code}): {resp.text}")
    payload = resp.json()
    transcript = payload.get("transcript", "")
    if not transcript:
        raise ValueError(f"Empty transcript returned by Sarvam API: {payload}")
    return transcript.strip()


# ═══════════════════════════════════════════════════════════════
# LLM  (Gemini Flash with retry)
# ═══════════════════════════════════════════════════════════════

def _init_gemini():
    if not GOOGLE_KEY:
        raise ValueError("GOOGLE_API_KEY not set. Add it to your .env file.")
    genai.configure(api_key=GOOGLE_KEY)
    return genai.GenerativeModel(
        model_name="gemini-flash-latest",
        generation_config=genai.types.GenerationConfig(
            temperature=0.2,
            max_output_tokens=300,
        ),
        system_instruction=(
            "You are a concise question-answering assistant. "
            "Answer the user's question using ONLY the provided context passages. "
            "If the answer is not in the passages, say: "
            "'I cannot find a reliable answer in the available context.' "
            "Do not make up information."
        ),
    )


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=1, max=8),
    before_sleep=before_sleep_log(logger, logging.WARNING),
    reraise=True,
)
def generate_answer(query: str, passages: List[RetrievedPassage], model) -> str:
    """Generate a grounded answer using Gemini Flash."""
    context = "\n\n".join(
        f"[Passage {p.rank} | strategy={p.strategy}]\n{p.text}"
        for p in passages
    )
    prompt = (
        f"Context:\n{context}\n\n"
        f"Question: {query}\n\n"
        f"Answer (based only on the context above):"
    )
    response = model.generate_content(prompt)
    return response.text.strip()


# ═══════════════════════════════════════════════════════════════
# RAG HARNESS
# ═══════════════════════════════════════════════════════════════

class RAGHarness:
    """
    Central orchestrator — wraps STT, retrieval, generation, and guardrails.
    Call .load() once at startup, then .run_query() or .run_voice_query().
    """

    def __init__(self):
        self.retriever = HybridRetriever()
        self.gemini_model = None
        self.guardrails = None

    def load(self):
        from guardrails import Guardrails
        self.retriever.load()
        self.gemini_model = _init_gemini()
        self.guardrails = Guardrails(self.retriever.embed_model)
        logger.info("RAGHarness ready.")

    def run_query(self, query: RAGQuery) -> RAGResponse:
        """Text query → answer (no STT)."""
        t_total = time.perf_counter()
        latency = LatencyBreakdown()

        # ── Guardrail: input ──────────────────────────────────
        t0 = time.perf_counter()
        g_in = self.guardrails.validate_input(query.text)
        latency.guardrail_ms += (time.perf_counter() - t0) * 1000

        if not g_in.passed:
            latency.total_ms = (time.perf_counter() - t_total) * 1000
            return RAGResponse(
                query=query.text,
                answer=g_in.reason,
                passages=[],
                latency=latency,
                guardrail_passed=False,
                guardrail_note=g_in.reason,
            )

        # ── Retrieval ─────────────────────────────────────────
        t0 = time.perf_counter()
        passages = self.retriever.retrieve(query.text, query.top_k, query.use_hnsw)
        latency.retrieval_ms = (time.perf_counter() - t0) * 1000

        if not passages:
            latency.total_ms = (time.perf_counter() - t_total) * 1000
            return RAGResponse(
                query=query.text,
                answer="No relevant passages found in the knowledge base.",
                passages=[],
                latency=latency,
                guardrail_passed=False,
                guardrail_note="No relevant passages retrieved.",
            )

        # ── LLM generation ────────────────────────────────────
        t0 = time.perf_counter()
        answer = generate_answer(query.text, passages, self.gemini_model)
        latency.generation_ms = (time.perf_counter() - t0) * 1000

        # ── Guardrail: output ─────────────────────────────────
        t0 = time.perf_counter()
        passage_texts = [p.text for p in passages]
        g_out = self.guardrails.validate_output(answer, passage_texts)
        latency.guardrail_ms += (time.perf_counter() - t0) * 1000

        latency.total_ms = (time.perf_counter() - t_total) * 1000

        return RAGResponse(
            query=query.text,
            answer=answer if g_out.passed else g_out.reason,
            passages=passages,
            latency=latency,
            guardrail_passed=g_out.passed,
            guardrail_note="" if g_out.passed else g_out.reason,
        )

    def run_voice_query(self, audio_bytes: bytes, filename: str = "audio.wav") -> RAGResponse:
        """Audio → transcript → answer (full pipeline)."""
        t_total = time.perf_counter()
        latency = LatencyBreakdown()

        # ── STT ───────────────────────────────────────────────
        t0 = time.perf_counter()
        try:
            transcript = transcribe_audio(audio_bytes, filename)
        except Exception as e:
            latency.total_ms = (time.perf_counter() - t_total) * 1000
            return RAGResponse(
                query="[audio]",
                answer=f"Speech recognition failed: {e}",
                passages=[],
                latency=latency,
                guardrail_passed=False,
                error=str(e),
            )
        latency.stt_ms = (time.perf_counter() - t0) * 1000

        # ── Rest of pipeline ───────────────────────────────────
        text_query = RAGQuery(text=transcript)
        result = self.run_query(text_query)
        result.latency.stt_ms = latency.stt_ms
        result.latency.total_ms += latency.stt_ms
        result.query = transcript
        return result


# ── Singleton harness (loaded once by the FastAPI app) ──────────
_harness: Optional[RAGHarness] = None


def get_harness() -> RAGHarness:
    global _harness
    if _harness is None:
        _harness = RAGHarness()
        _harness.load()
    return _harness
