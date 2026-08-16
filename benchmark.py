"""
benchmark.py — Latency analytics for the RAG pipeline

Usage:
    python benchmark.py --n 100 --output benchmark_results.json

Outputs:
  • Console table: P50 / P70 / P100 per stage
  • benchmark_results.json with all measurements
"""

import patch_torch
import argparse
import json
import time
import random
import statistics
from pathlib import Path

import requests
from datasets import load_dataset
from tqdm import tqdm

API_BASE = "http://localhost:8000"


def load_test_queries(n: int) -> list[str]:
    """Sample n queries from MSMARCO-XI."""
    print(f"Loading {n} test queries from MSMARCO-XI…")
    
    import os
    if os.getenv("DATASET_SOURCE", "default").lower() == "synthetic":
        print("Using synthetic queries for offline benchmark mode.")
        synthetic_queries = [
            "What is Reciprocal Rank Fusion (RRF) in retrieval?",
            "How does FAISS flat compare to HNSW?",
            "What is the capital of France?",
            "Who co-founded Google with Larry Page?",
            "What is the speed of light?",
            "Where is the Taj Mahal located?",
            "What are grounding guardrails?",
            "Is Python interpreted or compiled?",
            "What is the retrieval latency requirement?",
            "Explain RAG pipeline components."
        ]
        import random
        return [random.choice(synthetic_queries) for _ in range(n)]

    try:
        ds = load_dataset("ai4bharat/MSMARCO-XI", "default", split="train", streaming=True)
        # Try to read one row to verify connectivity
        next(iter(ds))
    except Exception as e:
        print(f"Failed to stream queries from HuggingFace ({e}). Falling back to synthetic queries.")
        synthetic_queries = [
            "What is Reciprocal Rank Fusion (RRF) in retrieval?",
            "How does FAISS flat compare to HNSW?",
            "What is the capital of France?",
            "Who co-founded Google with Larry Page?",
            "What is the speed of light?",
            "Where is the Taj Mahal located?",
            "What are grounding guardrails?",
            "Is Python interpreted or compiled?",
            "What is the retrieval latency requirement?",
            "Explain RAG pipeline components."
        ]
        import random
        return [random.choice(synthetic_queries) for _ in range(n)]

    queries = []
    for row in ds:
        q = row.get("Eng_Query") or row.get("query", "")
        if q.strip():
            queries.append(q.strip())
        if len(queries) >= n * 3:
            break
    import random
    sampled = random.sample(queries, min(n, len(queries)))
    print(f"Sampled {len(sampled)} queries")
    return sampled


def run_benchmark(queries: list[str]) -> list[dict]:
    results = []
    print(f"Benchmarking {len(queries)} queries against {API_BASE}/query…")
    for q in tqdm(queries, desc="Queries"):
        try:
            resp = requests.post(
                f"{API_BASE}/query",
                json={"query": q, "top_k": 5, "use_hnsw": True},
                timeout=10,
            )
            if resp.status_code == 200:
                data = resp.json()
                lat  = data.get("latency", {})
                results.append({
                    "query": q[:80],
                    "retrieval_ms":  lat.get("retrieval_ms", 0),
                    "generation_ms": lat.get("generation_ms", 0),
                    "guardrail_ms":  lat.get("guardrail_ms", 0),
                    "total_ms":      lat.get("total_ms", 0),
                    "guardrail_passed": data.get("guardrail_passed", False),
                })
            else:
                results.append({"query": q[:80], "error": resp.status_code, "total_ms": 9999})
        except Exception as e:
            results.append({"query": q[:80], "error": str(e), "total_ms": 9999})
        time.sleep(0.05)   # gentle throttle
    return results


def percentile(data: list[float], p: int) -> float:
    if not data:
        return 0.0
    data_sorted = sorted(data)
    idx = max(0, int(len(data_sorted) * p / 100) - 1)
    return round(data_sorted[idx], 2)


def print_report(results: list[dict]):
    successful = [r for r in results if "error" not in r]
    error_count = len(results) - len(successful)
    print(f"\n{'='*60}")
    print(f"  LATENCY REPORT  (n={len(results)}, errors={error_count})")
    print(f"{'='*60}")

    for stage in ["retrieval_ms", "generation_ms", "guardrail_ms", "total_ms"]:
        vals = [r[stage] for r in successful if stage in r]
        if not vals:
            continue
        p50 = percentile(vals, 50)
        p70 = percentile(vals, 70)
        p100 = percentile(vals, 100)
        mean = round(statistics.mean(vals), 2)
        label = stage.replace("_ms", "").ljust(12)
        print(f"  {label}  P50={p50:>7.1f}ms  P70={p70:>7.1f}ms  P100={p100:>7.1f}ms  mean={mean:>7.1f}ms")

    guard_pass = sum(1 for r in successful if r.get("guardrail_passed"))
    print(f"\n  Guardrail pass rate: {guard_pass}/{len(successful)} ({100*guard_pass//max(1,len(successful))}%)")
    print(f"{'='*60}\n")


def main():
    parser = argparse.ArgumentParser(description="Benchmark the RAG pipeline latency")
    parser.add_argument("--n", type=int, default=100, help="Number of queries to benchmark")
    parser.add_argument("--output", default="benchmark_results.json", help="Output JSON file")
    args = parser.parse_args()

    queries = load_test_queries(args.n)
    results = run_benchmark(queries)
    print_report(results)

    Path(args.output).write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Full results saved to {args.output}")


if __name__ == "__main__":
    main()
