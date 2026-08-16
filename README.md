# VoiceRAG — HH Goa 2026 Task 2

**Voice-Enabled RAG over AI4Bharat's MSMARCO-XI dataset**

> Pipeline: **Voice input → Sarvam STT → Hybrid Retrieval (BM25 + FAISS) → Gemini Flash → Grounded Answer**

[![#RAGInGoa](https://img.shields.io/badge/%23RAGInGoa-HH%20Goa%202026-blueviolet)](#)

---

## Quick Start

### 1. Install dependencies
```bash
pip install -r requirements.txt
```

### 2. Set API keys
```bash
cp .env.example .env
# Edit .env and fill in:
#   SARVAM_API_KEY   → https://dashboard.sarvam.ai
#   GOOGLE_API_KEY   → https://aistudio.google.com
```

### 3. Build the index (one-time, ~15 min)
```bash
python ingest.py
```
This downloads MSMARCO-XI, applies 4 chunking strategies, embeds with MiniLM-L6, and saves FAISS + BM25 indexes to `data/faiss_index/`.

### 4. Start the API server
```bash
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

### 5. Open the UI
Visit `http://localhost:8000/ui` — or open `frontend/index.html` directly.

### 6. Run benchmarks
```bash
python benchmark.py --n 100
```

### 7. Run tests
```bash
pytest tests/ -v
```

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        RAGHarness                           │
│                                                             │
│  Audio ──► [Sarvam saaras:v3 STT]                          │
│                     │                                       │
│                     ▼                                       │
│            [Guardrail: unsafe / off-topic]                  │
│                     │                                       │
│         ┌───────────┴──────────┐                            │
│    [BM25 Okapi]          [FAISS HNSW]                       │
│         └───────────┬──────────┘                            │
│                     │  Reciprocal Rank Fusion               │
│                     ▼                                       │
│              Top-K Passages                                 │
│                     │                                       │
│            [Guardrail: grounding + hallucination]           │
│                     │                                       │
│            [Gemini 1.5 Flash]                               │
│                     │                                       │
│              RAGResponse (+ latency breakdown)              │
└─────────────────────────────────────────────────────────────┘
```

---

## Chunking Strategies

| Strategy | Description |
|---|---|
| **Passage-native** | One chunk per dataset passage — preserves original human-split boundaries |
| **Fixed-size + overlap** | 512-char windows, 128-char stride — dense coverage of long passages |
| **Sentence-boundary** | 3-sentence sliding window — preserves syntactic meaning |
| **Query-type semantic** | Prepend `[QUERY_TYPE]` tag — separates embedding clusters by topic type |

---

## Guardrails

| Guard | Method |
|---|---|
| **Unsafe input** | Regex + blocklist (injection patterns, profanity, PII) |
| **Off-topic** | Cosine sim < 0.12 vs topic anchor embeddings → reject |
| **Grounding** | Token overlap < 0.25 between answer and passages → reject |
| **Hallucination** | Cosine sim < 0.30 between answer and mean passage embedding → flag |

---

## Latency Budget

| Stage | Target |
|---|---|
| FAISS HNSW search | < 5ms |
| BM25 search | < 10ms |
| Embedding encode | < 15ms |
| RRF fusion | < 2ms |
| Gemini Flash | < 150ms |
| Guardrails | < 10ms |
| **Total (excl. STT)** | **< 200ms** |

*STT (Sarvam cloud API) adds ~500ms–2s of network latency and is reported separately.*

---

## API Reference

| Endpoint | Method | Description |
|---|---|---|
| `/health` | GET | Server status + chunk count |
| `/query` | POST `{query, top_k, use_hnsw}` | Text → RAGResponse |
| `/transcribe` | POST (audio file) | Audio → transcript |
| `/voice-query` | POST (audio file) | Audio → full RAGResponse |

---

## Dataset

[ai4bharat/MSMARCO-XI](https://huggingface.co/datasets/ai4bharat/MSMARCO-XI) — MS MARCO translated into Indic languages. This project indexes the **English passages** from the Hindi split's training set.

---

## Team

HH Goa 2026 · **#RAGInGoa**
