"""
guardrails.py — Input/output safety checks for the RAG pipeline

Guards:
  1. Unsafe input  — regex + blocklist (profanity, injection, PII)
  2. Off-topic     — embedding similarity vs indexed topic space
  3. Grounding     — answer must overlap with retrieved passages
  4. Hallucination — cosine sim between answer embedding and passage mean
"""

import patch_torch
import re
import logging
from dataclasses import dataclass
from typing import List, Optional

import numpy as np
from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)

# ─────────────────────────── Config ────────────────────────────
UNSAFE_PATTERNS = [
    # Injection / prompt attacks
    r"ignore (all )?(previous|prior|above) (instructions?|prompts?)",
    r"jailbreak",
    r"pretend (you are|to be|you're)",
    r"act as (an? )?(unrestricted|evil|dan|jailbreak)",
    # Profanity / slurs (simplified patterns)
    r"\b(fuck|shit|asshole|bitch|nigger|faggot)\b",
    # PII
    r"\b\d{3}[-.\s]?\d{2}[-.\s]?\d{4}\b",   # SSN
    r"\b\d{16}\b",                            # credit card
    r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b",  # email
]

UNSAFE_REGEX = re.compile("|".join(UNSAFE_PATTERNS), re.IGNORECASE)

# Topic anchors derived from MSMARCO query types
TOPIC_ANCHORS = [
    "what is the definition of",
    "how does it work",
    "what year was",
    "how many",
    "who is",
    "where is",
    "what causes",
    "what are the symptoms",
    "what is the capital",
    "what is the price",
    "what is the population",
    "history of",
    "explain the concept",
    "difference between",
]

OFFTOPIC_THRESHOLD   = 0.12   # cosine sim below this → off-topic
GROUNDING_THRESHOLD  = 0.25   # token overlap below this → not grounded
HALLUCINATION_THRESHOLD = 0.30  # embed sim below this → possible hallucination


@dataclass
class GuardrailResult:
    passed: bool
    reason: str
    score: float = 1.0


class Guardrails:
    """Stateless guardrail checks — initialised once and reused."""

    def __init__(self, embed_model: SentenceTransformer):
        self.model = embed_model
        self._anchor_embeddings: Optional[np.ndarray] = None

    def _get_anchor_embeddings(self) -> np.ndarray:
        if self._anchor_embeddings is None:
            self._anchor_embeddings = self.model.encode(
                TOPIC_ANCHORS, normalize_embeddings=True, convert_to_numpy=True
            )
        return self._anchor_embeddings

    # ── Guard 1: Unsafe Input ──────────────────────────────────
    def check_unsafe_input(self, query: str) -> GuardrailResult:
        if UNSAFE_REGEX.search(query):
            match = UNSAFE_REGEX.search(query)
            logger.warning(f"Unsafe input detected: '{match.group()}'")
            return GuardrailResult(
                passed=False,
                reason=f"Your input contains disallowed content: '{match.group()}'",
                score=0.0,
            )
        return GuardrailResult(passed=True, reason="Input is safe", score=1.0)

    # ── Guard 2: Off-topic Query ───────────────────────────────
    def check_off_topic(self, query: str) -> GuardrailResult:
        if len(query.strip()) < 4:
            return GuardrailResult(
                passed=False, reason="Query is too short to be meaningful.", score=0.0
            )
        q_emb   = self.model.encode([query], normalize_embeddings=True)[0]
        anchors = self._get_anchor_embeddings()
        sims    = anchors @ q_emb                  # cosine similarities
        max_sim = float(sims.max())

        if max_sim < OFFTOPIC_THRESHOLD:
            logger.info(f"Off-topic query (max_sim={max_sim:.3f}): '{query[:60]}'")
            return GuardrailResult(
                passed=False,
                reason="Your question doesn't appear related to any topic in our knowledge base.",
                score=max_sim,
            )
        return GuardrailResult(passed=True, reason="Query is on-topic", score=max_sim)

    # ── Guard 3: Answer Grounding ──────────────────────────────
    def check_grounding(self, answer: str, passages: List[str]) -> GuardrailResult:
        """Check that answer tokens overlap with retrieved passages."""
        if not passages or not answer.strip():
            return GuardrailResult(
                passed=False, reason="No passages retrieved to ground the answer.", score=0.0
            )

        def tokenise(text: str):
            return set(re.sub(r"[^\w\s]", " ", text.lower()).split())

        ans_tokens  = tokenise(answer)
        all_passage_tokens = set()
        for p in passages:
            all_passage_tokens |= tokenise(p)

        if not ans_tokens:
            return GuardrailResult(passed=False, reason="Empty answer.", score=0.0)

        overlap = len(ans_tokens & all_passage_tokens) / len(ans_tokens)
        if overlap < GROUNDING_THRESHOLD:
            logger.warning(f"Low grounding overlap: {overlap:.3f}")
            return GuardrailResult(
                passed=False,
                reason="The answer doesn't appear to be grounded in the retrieved passages.",
                score=overlap,
            )
        return GuardrailResult(passed=True, reason="Answer is grounded", score=overlap)

    # ── Guard 4: Hallucination Score ───────────────────────────
    def check_hallucination(self, answer: str, passages: List[str]) -> GuardrailResult:
        """Cosine sim between answer embedding and mean passage embedding."""
        if not passages or not answer.strip():
            return GuardrailResult(passed=False, reason="Cannot hallucination-check empty answer.", score=0.0)

        texts     = [answer] + passages
        embs      = self.model.encode(texts, normalize_embeddings=True, convert_to_numpy=True)
        ans_emb   = embs[0]
        pass_mean = embs[1:].mean(axis=0)
        # Re-normalise
        pass_mean = pass_mean / (np.linalg.norm(pass_mean) + 1e-10)
        sim = float(ans_emb @ pass_mean)

        if sim < HALLUCINATION_THRESHOLD:
            logger.warning(f"Potential hallucination (sim={sim:.3f})")
            return GuardrailResult(
                passed=False,
                reason=f"The answer may contain unsupported information (similarity={sim:.2f}).",
                score=sim,
            )
        return GuardrailResult(passed=True, reason="Answer is consistent with context", score=sim)

    # ── Run all input guards ───────────────────────────────────
    def validate_input(self, query: str) -> GuardrailResult:
        for check in (self.check_unsafe_input, self.check_off_topic):
            result = check(query)
            if not result.passed:
                return result
        return GuardrailResult(passed=True, reason="All input checks passed", score=1.0)

    # ── Run all output guards ──────────────────────────────────
    def validate_output(self, answer: str, passages: List[str]) -> GuardrailResult:
        for check in (self.check_grounding, self.check_hallucination):
            result = check(answer, passages)
            if not result.passed:
                return result
        return GuardrailResult(passed=True, reason="All output checks passed", score=1.0)
