"""
app.py — FastAPI server for the Voice-Enabled RAG Pipeline

Endpoints:
  GET  /health          → system status
  POST /query           → text query → RAGResponse
  POST /transcribe      → audio file → transcript
  POST /voice-query     → audio file → full RAGResponse

Mount frontend at /ui (static files).
"""

import patch_torch
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from pipeline import RAGQuery, RAGResponse, get_harness

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


# ─────────────────────────── Lifespan ──────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load the harness once on startup."""
    logger.info("Loading RAG harness (FAISS indexes + models)…")
    harness = get_harness()
    logger.info("RAG harness ready.")
    yield
    logger.info("Shutting down.")


# ─────────────────────────── App ───────────────────────────────
app = FastAPI(
    title="Voice-Enabled RAG API",
    description="HH Goa 2026 Task 2 — MSMARCO-XI RAG pipeline with Sarvam STT",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.responses import HTMLResponse

@app.get("/test-mic", response_class=HTMLResponse)
def test_mic_page():
    return """<!DOCTYPE html>
<html>
<head>
    <title>Microphone Diagnostics</title>
</head>
<body style="font-family: sans-serif; background: #121214; color: #fff; padding: 30px;">
    <h1>Microphone Diagnostics</h1>
    <p>Use this page to check if your browser allows microphone access on <strong>localhost</strong>.</p>
    
    <div style="background: #1e1e24; padding: 20px; border-radius: 8px; margin-bottom: 20px; border: 1px solid #333;">
        <h3>System Support Details:</h3>
        <ul>
            <li>navigator.mediaDevices exists: <strong id="hasMediaDevices">checking...</strong></li>
            <li>navigator.mediaDevices.getUserMedia exists: <strong id="hasGetUserMedia">checking...</strong></li>
            <li>MediaRecorder class exists: <strong id="hasMediaRecorder">checking...</strong></li>
        </ul>
    </div>

    <button id="testBtn" style="padding: 12px 24px; font-size: 16px; font-weight: bold; background: #6200ee; color:#fff; border:none; border-radius:6px; cursor:pointer;">
        Click to Request Microphone Access
    </button>

    <div style="margin-top: 20px; background: #000; padding: 20px; border-radius: 8px; font-family: monospace; min-height: 100px; border: 1px solid #222;" id="logDiv">
        Logs will appear here...
    </div>

    <script>
        function log(msg, isError = false) {
            const logDiv = document.getElementById("logDiv");
            const color = isError ? "red" : "#a9f5a9";
            logDiv.innerHTML += `<div style="color: ${color}; margin-bottom: 5px;">[${new Date().toLocaleTimeString()}] ${msg}</div>`;
        }

        document.getElementById("hasMediaDevices").textContent = !!navigator.mediaDevices;
        document.getElementById("hasGetUserMedia").textContent = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
        document.getElementById("hasMediaRecorder").textContent = typeof MediaRecorder !== 'undefined';

        document.getElementById("testBtn").addEventListener("click", async () => {
            log("Button clicked. Attempting to request microphone...");
            try {
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                    throw new Error("getUserMedia is not supported or blocked in this browser context (likely non-secure HTTP origin).");
                }
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                log("Success! Microphone stream obtained.");
                log("Stream details: " + stream.id + " with tracks count: " + stream.getTracks().length);
                stream.getTracks().forEach(t => t.stop());
                log("Stream tracks successfully stopped.");
            } catch (err) {
                log("Error: " + err.name + " - " + err.message, true);
            }
        });
    </script>
</body>
</html>"""

# Serve the frontend
frontend_dir = Path(__file__).parent / "frontend"
if frontend_dir.exists():
    app.mount("/ui", StaticFiles(directory=str(frontend_dir), html=True), name="frontend")


# ═══════════════════════════════════════════════════════════════
# ENDPOINTS
# ═══════════════════════════════════════════════════════════════

@app.get("/")
def read_root():
    return RedirectResponse(url="/ui/")


@app.get("/health")
def health():
    harness = get_harness()
    n_chunks = len(harness.retriever.chunks_meta) if harness.retriever._loaded else 0
    return {
        "status": "ok",
        "index_loaded": harness.retriever._loaded,
        "chunk_count": n_chunks,
    }


class TextQueryRequest(BaseModel):
    query: str
    top_k: int = 5
    use_hnsw: bool = True


@app.post("/query", response_model=RAGResponse)
def query_text(request: TextQueryRequest):
    """Text query → RAG answer with latency breakdown."""
    try:
        rag_q  = RAGQuery(text=request.query, top_k=request.top_k, use_hnsw=request.use_hnsw)
        result = get_harness().run_query(rag_q)
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception("Unexpected error in /query")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    """Audio file → transcript via Sarvam STT."""
    from pipeline import transcribe_audio
    audio_bytes = await audio.read()
    if len(audio_bytes) == 0:
        raise HTTPException(status_code=400, detail="Empty audio file.")
    try:
        transcript = transcribe_audio(audio_bytes, filename=audio.filename or "audio.wav")
        return {"transcript": transcript}
    except Exception as e:
        logger.exception("STT error")
        raise HTTPException(status_code=502, detail=f"Speech recognition failed: {e}")


@app.post("/voice-query", response_model=RAGResponse)
async def voice_query(audio: UploadFile = File(...)):
    """Audio file → full RAG pipeline → answer."""
    audio_bytes = await audio.read()
    if len(audio_bytes) == 0:
        raise HTTPException(status_code=400, detail="Empty audio file.")
    try:
        result = get_harness().run_voice_query(
            audio_bytes, filename=audio.filename or "audio.wav"
        )
        return result
    except Exception as e:
        logger.exception("Voice-query error")
        raise HTTPException(status_code=500, detail=str(e))
