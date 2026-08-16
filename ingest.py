"""
ingest.py — Dataset loading + multi-strategy chunking + FAISS index building

Run once offline:
    python ingest.py

Produces:
    data/faiss_index/flat.index
    data/faiss_index/hnsw.index
    data/faiss_index/chunks_meta.json
    data/faiss_index/bm25_corpus.pkl
"""

import patch_torch
import os
import re
import json
import pickle
import time
import logging
from pathlib import Path
from typing import List, Dict, Any, Tuple

import numpy as np
from tqdm import tqdm
from datasets import load_dataset
from sentence_transformers import SentenceTransformer
import faiss

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

# ─────────────────────────── Config ────────────────────────────
INDEX_DIR   = Path(os.getenv("INDEX_PATH", "data/faiss_index")).resolve()
EMBED_MODEL = os.getenv("EMBED_MODEL", "all-MiniLM-L6-v2")
DATASET_SIZE = int(os.getenv("DATASET_SIZE", "50000"))  # passages to index
CHUNK_SIZE   = 512    # chars for fixed-size strategy
CHUNK_OVERLAP = 128   # chars overlap
SENTENCE_WINDOW = 3   # sentences per sentence-boundary chunk


# ═══════════════════════════════════════════════════════════════
# CHUNKING STRATEGIES
# ═══════════════════════════════════════════════════════════════

def chunk_passage_native(text: str, meta: Dict) -> List[Dict]:
    """Strategy 1: one chunk per passage (dataset-native splitting)."""
    return [{"text": text.strip(), "strategy": "passage_native", **meta}]


def chunk_fixed_size(text: str, meta: Dict) -> List[Dict]:
    """Strategy 2: fixed-size chunks with overlap."""
    chunks = []
    start = 0
    text = text.strip()
    while start < len(text):
        end = min(start + CHUNK_SIZE, len(text))
        chunk_text = text[start:end].strip()
        if chunk_text:
            chunks.append({
                "text": chunk_text,
                "strategy": "fixed_size",
                "chunk_start": start,
                "chunk_end": end,
                **meta
            })
        start += CHUNK_SIZE - CHUNK_OVERLAP
    return chunks


def chunk_sentence_boundary(text: str, meta: Dict) -> List[Dict]:
    """Strategy 3: sentence-boundary windows (3-sentence sliding window)."""
    sentences = re.split(r'(?<=[.!?])\s+', text.strip())
    sentences = [s.strip() for s in sentences if s.strip()]
    chunks = []
    for i in range(0, max(1, len(sentences) - SENTENCE_WINDOW + 1)):
        window = sentences[i: i + SENTENCE_WINDOW]
        chunk_text = " ".join(window).strip()
        if chunk_text:
            chunks.append({
                "text": chunk_text,
                "strategy": "sentence_boundary",
                "sent_start": i,
                "sent_end": i + len(window),
                **meta
            })
    return chunks


def chunk_query_type_semantic(text: str, meta: Dict) -> List[Dict]:
    """Strategy 4: metadata-aware chunk — prepend query_type as semantic context tag.
    Groups semantic meaning by tagging the chunk with query type for contextual
    embedding separation (description queries vs entity vs numeric, etc.).
    """
    query_type = meta.get("query_type", "unknown")
    # Prefix boosts the embedding toward the right semantic cluster
    tagged_text = f"[{query_type.upper()}] {text.strip()}"
    return [{"text": tagged_text, "strategy": "query_type_semantic", **meta}]


STRATEGIES = [
    chunk_passage_native,
    chunk_fixed_size,
    chunk_sentence_boundary,
    chunk_query_type_semantic,
]


# ═══════════════════════════════════════════════════════════════
# MAIN INGESTION
# ═══════════════════════════════════════════════════════════════

def generate_synthetic_passages(dataset_size: int) -> List[Dict]:
    import random
    topics = [
        {
            "query": "What is Reciprocal Rank Fusion (RRF) in retrieval?",
            "passage": "Reciprocal Rank Fusion (RRF) is a method to rank documents by combining rank lists of different search strategies like FAISS and BM25.",
            "query_type": "description",
            "ans": "RRF combines search results from multiple indexes to improve ranking accuracy."
        },
        {
            "query": "How does FAISS flat compare to HNSW?",
            "passage": "FAISS IndexFlatIP computes exact inner-products for vector search, while IndexHNSWFlat constructs a proximity graph for ultra-fast approximate search.",
            "query_type": "description",
            "ans": "IndexFlat is exact but slower, whereas HNSW is fast and approximate."
        },
        {
            "query": "What is the capital of France?",
            "passage": "Paris is the capital and most populous city of France, situated on the Seine River in the north of the country.",
            "query_type": "entity",
            "ans": "The capital of France is Paris."
        },
        {
            "query": "Who co-founded Google with Larry Page?",
            "passage": "Google was founded in September 1998 by American computer scientists Larry Page and Sergey Brin while they were PhD students at Stanford.",
            "query_type": "person",
            "ans": "Sergey Brin co-founded Google with Larry Page."
        },
        {
            "query": "What is the speed of light?",
            "passage": "The speed of light in a vacuum is exactly 299,792,458 meters per second (approximately 300,000 km/s).",
            "query_type": "numeric",
            "ans": "The speed of light is approximately 299,792,458 m/s."
        },
        {
            "query": "Where is the Taj Mahal located?",
            "passage": "The Taj Mahal is an ivory-white marble mausoleum on the south bank of the Yamuna river in the Indian city of Agra.",
            "query_type": "location",
            "ans": "The Taj Mahal is located in Agra, India."
        },
        {
            "query": "What are grounding guardrails?",
            "passage": "Grounding guardrails measure token overlap or semantic alignment between generated text and source passages to prevent hallucination.",
            "query_type": "description",
            "ans": "Grounding guardrails ensure the model answers are derived directly from the source passages."
        },
        {
            "query": "Is Python interpreted or compiled?",
            "passage": "Python is an interpreted, high-level, general-purpose programming language that dynamically compiles to bytecode before execution.",
            "query_type": "description",
            "ans": "Python is dynamically interpreted, but bytecode compiles under the hood."
        }
    ]
    
    passages_out = []
    for i in range(dataset_size):
        topic = topics[i % len(topics)]
        other_passages = [
            f"Random noise passage {i} which does not contain useful information about anything.",
            f"Another irrelevant statement {i} about gardening and plants in warm climates.",
            topic["passage"],
            f"General context statement {i} containing numbers like {random.randint(100, 999)}."
        ]
        random.shuffle(other_passages)
        
        correct_idx = other_passages.index(topic["passage"])
        is_selected = [False] * len(other_passages)
        is_selected[correct_idx] = True
        
        passages_out.append({
            "text": topic["passage"],
            "query_id": 1000 + i,
            "query_type": topic["query_type"],
            "is_selected": True,
            "passage_idx": correct_idx,
            "eng_answer": topic["ans"],
        })
        
        for idx, dist in enumerate(other_passages):
            if dist != topic["passage"] and len(passages_out) < dataset_size:
                passages_out.append({
                    "text": dist,
                    "query_id": 2000 + i * 10 + idx,
                    "query_type": "noise",
                    "is_selected": False,
                    "passage_idx": idx,
                    "eng_answer": "",
                })
                
    return passages_out[:dataset_size]

def load_passages(dataset_size: int) -> List[Dict]:
    """Load passages from ai4bharat/MSMARCO-XI (English config)."""
    logger.info("Loading MSMARCO-XI dataset (English)…")
    
    source = os.getenv("DATASET_SOURCE", "default").lower()
    if source == "synthetic":
        logger.info("Forcing synthetic MSMARCO-XI dataset generation (offline mode).")
        return generate_synthetic_passages(dataset_size)

    try:
        ds = load_dataset("ai4bharat/MSMARCO-XI", "default", split="train", streaming=True)
        # Try to read one row to verify connectivity
        next(iter(ds))
        logger.info("Successfully connected to streaming Hugging Face dataset.")
    except Exception as e:
        logger.warning(f"Failed to stream dataset from Hugging Face ({e}). Falling back to generating a synthetic MSMARCO-XI dataset local subset...")
        return generate_synthetic_passages(dataset_size)

    passages_out = []
    seen_texts = set()  # deduplicate

    for row in tqdm(ds, total=dataset_size, desc="Extracting passages"):
        if len(passages_out) >= dataset_size:
            break

        query_id   = row.get("query_id", 0)
        query_type = row.get("query_type", "unknown")
        passages   = row.get("passages", {})

        eng_passages   = passages.get("English_passages", [])
        is_selected    = passages.get("is_selected", [])
        eng_answer     = row.get("Eng_Answer", "")

        for idx, (ptext, sel) in enumerate(zip(eng_passages, is_selected)):
            ptext = ptext.strip()
            if not ptext or ptext in seen_texts:
                continue
            seen_texts.add(ptext)
            passages_out.append({
                "text": ptext,
                "query_id": query_id,
                "query_type": query_type,
                "is_selected": bool(sel),
                "passage_idx": idx,
                "eng_answer": eng_answer,
            })
            if len(passages_out) >= dataset_size:
                break

    logger.info(f"Loaded {len(passages_out)} unique passages")
    return passages_out


def build_chunks(passages: List[Dict]) -> List[Dict]:
    """Apply all 4 chunking strategies to every passage."""
    all_chunks = []
    for passage in tqdm(passages, desc="Chunking passages"):
        text = passage["text"]
        meta = {k: v for k, v in passage.items() if k != "text"}
        for strategy_fn in STRATEGIES:
            chunks = strategy_fn(text, meta)
            all_chunks.extend(chunks)
    logger.info(f"Total chunks produced: {len(all_chunks)}")
    return all_chunks


def embed_chunks(chunks: List[Dict], model: SentenceTransformer) -> np.ndarray:
    """Embed all chunks in batches."""
    texts = [c["text"] for c in chunks]
    logger.info(f"Embedding {len(texts)} chunks with {EMBED_MODEL}…")
    embeddings = model.encode(
        texts,
        batch_size=256,
        show_progress_bar=True,
        convert_to_numpy=True,
        normalize_embeddings=True,
    )
    return embeddings.astype("float32")


def build_faiss_indexes(embeddings: np.ndarray) -> Tuple[faiss.Index, faiss.Index]:
    """Build two FAISS indexes: Flat (exact) and HNSW (approximate/fast)."""
    dim = embeddings.shape[1]
    logger.info(f"Building FAISS Flat index (dim={dim}, n={len(embeddings)})…")
    flat_index = faiss.IndexFlatIP(dim)
    flat_index.add(embeddings)

    logger.info("Building FAISS HNSW index (M=32, efSearch=64)…")
    hnsw_index = faiss.IndexHNSWFlat(dim, 32)
    hnsw_index.hnsw.efSearch = 64
    hnsw_index.add(embeddings)

    return flat_index, hnsw_index


def build_bm25_corpus(chunks: List[Dict]) -> List[List[str]]:
    """Tokenise chunks for BM25 (stored for runtime use)."""
    corpus = []
    for c in chunks:
        tokens = re.sub(r"[^\w\s]", " ", c["text"].lower()).split()
        corpus.append(tokens)
    return corpus


def save_all(
    flat_index: faiss.Index,
    hnsw_index: faiss.Index,
    chunks: List[Dict],
    bm25_corpus: List[List[str]],
):
    os.makedirs(INDEX_DIR, exist_ok=True)

    logger.info("Saving FAISS Flat index…")
    faiss.write_index(flat_index, str(INDEX_DIR / "flat.index"))

    logger.info("Saving FAISS HNSW index…")
    faiss.write_index(hnsw_index, str(INDEX_DIR / "hnsw.index"))

    logger.info("Saving chunk metadata…")
    with open(INDEX_DIR / "chunks_meta.json", "w", encoding="utf-8") as f:
        json.dump(chunks, f, ensure_ascii=False)

    logger.info("Saving BM25 corpus…")
    with open(INDEX_DIR / "bm25_corpus.pkl", "wb") as f:
        pickle.dump(bm25_corpus, f)

    logger.info(f"All artifacts saved to {INDEX_DIR}/")


def main():
    t0 = time.time()
    passages    = load_passages(DATASET_SIZE)
    chunks      = build_chunks(passages)

    model       = SentenceTransformer(EMBED_MODEL)
    embeddings  = embed_chunks(chunks, model)

    flat_idx, hnsw_idx = build_faiss_indexes(embeddings)
    bm25_corpus        = build_bm25_corpus(chunks)

    save_all(flat_idx, hnsw_idx, chunks, bm25_corpus)
    logger.info(f"Ingestion complete in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
