/* ─────────────────────────────────────────────────────
   app.js — VoiceRAG Frontend Logic
   Handles: MediaRecorder, /voice-query, /query, UI updates
───────────────────────────────────────────────────── */

const API = "http://localhost:8000";

// ── DOM refs ───────────────────────────────────────────────
const micBtn = document.getElementById("micBtn");
const micRing = document.getElementById("micRing");
const micHint = document.getElementById("micHint");
const textInput = document.getElementById("textInput");
const sendBtn = document.getElementById("sendBtn");
const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");
const results = document.getElementById("results");

// Cards
const transcriptCard = document.getElementById("transcriptCard");
const transcriptText = document.getElementById("transcriptText");
const sttBadge = document.getElementById("sttBadge");
const answerCard = document.getElementById("answerCard");
const answerText = document.getElementById("answerText");
const guardrailBadge = document.getElementById("guardrailBadge");
const sourcesCard = document.getElementById("sourcesCard");
const sourcesSubtitle = document.getElementById("sourcesSubtitle");
const sourcesList = document.getElementById("sourcesList");
const latencyCard = document.getElementById("latencyCard");
const latencyNumbers = document.getElementById("latencyNumbers");
const latencyCanvas = document.getElementById("latencyChart");

let latencyChart = null;

// ── Health check on load ────────────────────────────────────
async function checkHealth() {
    try {
        const r = await fetch(`${API}/health`);
        if (r.ok) {
            const data = await r.json();
            const count = data.chunk_count?.toLocaleString() ?? "?";
            setStatus("online", `Online · ${count} chunks`);
        } else {
            setStatus("error", "API error");
        }
    } catch {
        setStatus("error", "Cannot reach API");
    }
}

function setStatus(state, txt) {
    const dot = statusDot.querySelector(".dot");
    dot.className = "dot " + (state === "online" ? "dot--online" : "dot--error");
    statusText.textContent = txt;
}

// ── Recording state ─────────────────────────────────────────
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;

// Initialize native Speech Recognition if supported
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

micBtn.addEventListener("click", toggleRecording);
textInput.addEventListener("keydown", e => { if (e.key === "Enter") submitText(); });
sendBtn.addEventListener("click", submitText);

async function toggleRecording() {
    console.log("toggleRecording clicked, isRecording =", isRecording);
    if (isRecording) {
        stopRecording();
    } else {
        await startRecording();
    }
}

async function startRecording() {
    console.log("startRecording started");
    if (SpeechRecognition) {
        try {
            recognition = new SpeechRecognition();
            recognition.continuous = false;
            recognition.interimResults = true;
            recognition.lang = "en-IN"; // English (India)

            recognition.onstart = () => {
                isRecording = true;
                micBtn.classList.add("recording");
                micHint.textContent = "Listening… click to stop";
                textInput.value = "";
                textInput.placeholder = "Listening...";
            };

            recognition.onresult = (event) => {
                let interimTranscript = "";
                for (let i = event.resultIndex; i < event.results.length; ++i) {
                    interimTranscript += event.results[i][0].transcript;
                }
                textInput.value = interimTranscript;
            };

            recognition.onerror = (err) => {
                console.error("Speech recognition error:", err);
                if (err.error !== "no-speech") {
                    showError("Speech recognition failed: " + err.error);
                }
            };

            recognition.onend = () => {
                isRecording = false;
                micBtn.classList.remove("recording");
                textInput.placeholder = "...or type your question here";
                const q = textInput.value.trim();
                if (q) {
                    submitText();
                } else {
                    micHint.textContent = "Click to speak your question";
                }
            };

            recognition.start();
            return;
        } catch (err) {
            console.error("Failed to start SpeechRecognition, falling back to MediaRecorder:", err);
        }
    }

    // Fallback: MediaRecorder (Sarvam backend transcription)
    try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error("navigator.mediaDevices.getUserMedia is not supported or defined in this browser context.");
        }
        console.log("Requesting getUserMedia...");
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        console.log("getUserMedia obtained stream:", stream);
        mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus" });
        console.log("MediaRecorder successfully created", mediaRecorder);
        audioChunks = [];
        mediaRecorder.ondataavailable = e => { if (e.data.size > 0) audioChunks.push(e.data); };
        mediaRecorder.onstop = handleRecordingStop;
        mediaRecorder.start(200);
        isRecording = true;
        micBtn.classList.add("recording");
        micHint.textContent = "Recording… click to stop";
    } catch (err) {
        console.error("Recording error caught:", err);
        showError("Microphone access denied: " + err.message);
    }
}

function stopRecording() {
    if (recognition) {
        recognition.stop();
    } else if (mediaRecorder && mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
        mediaRecorder.stream.getTracks().forEach(t => t.stop());
    }
    isRecording = false;
    micBtn.classList.remove("recording");
    micHint.textContent = "Processing…";
}

async function handleRecordingStop() {
    micHint.textContent = "Click to speak your question";
    const blob = new Blob(audioChunks, { type: "audio/webm" });
    await submitVoice(blob);
}

// ── Submit voice query ──────────────────────────────────────
async function submitVoice(blob) {
    showLoading();
    const form = new FormData();
    form.append("audio", blob, "recording.webm");
    try {
        const r = await fetch(`${API}/voice-query`, { method: "POST", body: form });
        if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
        renderResult(await r.json(), true);
    } catch (err) {
        showError(err.message);
    }
}

// ── Submit text query ───────────────────────────────────────
async function submitText() {
    const q = textInput.value.trim();
    if (!q) return;
    showLoading();
    try {
        const r = await fetch(`${API}/query`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: q, top_k: 5, use_hnsw: true }),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
        renderResult(await r.json(), false);
    } catch (err) {
        showError(err.message);
    }
}

// ── Render result ───────────────────────────────────────────
function renderResult(data, hasVoice) {
    micHint.textContent = "Click to speak your question";
    const lat = data.latency || {};

    // Transcript (only for voice)
    if (hasVoice && data.query && data.query !== "[audio]") {
        transcriptText.textContent = data.query;
        sttBadge.textContent = lat.stt_ms ? `STT ${lat.stt_ms.toFixed(0)}ms` : "STT";
        transcriptCard.style.display = "";
    } else {
        transcriptCard.style.display = "none";
    }

    // Answer
    answerText.textContent = data.answer || "No answer generated.";
    guardrailBadge.className = "badge " + (data.guardrail_passed ? "badge--pass" : "badge--fail");
    guardrailBadge.textContent = data.guardrail_passed ? "✓ Grounded" : "⚠ Check failed";
    if (!data.guardrail_passed && data.guardrail_note) {
        answerText.textContent += `\n\n⚠ Note: ${data.guardrail_note}`;
    }
    answerCard.style.display = "";

    // Sources
    const passages = data.passages || [];
    if (passages.length) {
        sourcesList.innerHTML = passages.map((p, i) => `
      <li class="source-item">
        <div class="source-meta">
          <span class="source-tag">#${p.rank || i + 1}</span>
          <span class="source-tag source-tag--strategy">${escHtml(p.strategy || "—")}</span>
          <span class="source-tag">${escHtml(p.query_type || "—")}</span>
          <span class="source-tag source-tag--score">score ${(p.score || 0).toFixed(3)}</span>
        </div>
        <p class="source-text">${escHtml((p.text || "").slice(0, 300))}${(p.text || "").length > 300 ? "…" : ""}</p>
      </li>`).join("");
        sourcesSubtitle.textContent = `${passages.length} passage${passages.length > 1 ? "s" : ""} retrieved`;
        sourcesCard.style.display = "";
    } else {
        sourcesCard.style.display = "none";
    }

    // Latency
    renderLatency(lat, hasVoice);
}

function renderLatency(lat, hasVoice) {
    const stages = [
        { key: "retrieval_ms", label: "Retrieval", color: "hsl(258,85%,65%)" },
        { key: "generation_ms", label: "Generation", color: "hsl(180,80%,50%)" },
        { key: "guardrail_ms", label: "Guardrails", color: "hsl(38,95%,58%)" },
        { key: "total_ms", label: "Total", color: "hsl(153,70%,50%)" },
    ];
    if (hasVoice) stages.unshift({ key: "stt_ms", label: "STT", color: "hsl(310,70%,60%)" });

    // Chips
    latencyNumbers.innerHTML = stages.map(s => {
        const v = (lat[s.key] || 0).toFixed(1);
        return `<div class="latency-chip">
      <div class="latency-chip__label">${s.label}</div>
      <div class="latency-chip__val" style="color:${s.color}">${v}</div>
      <div class="latency-chip__unit">ms</div>
    </div>`;
    }).join("");

    // Chart
    const barStages = stages.filter(s => s.key !== "total_ms");
    const labels = barStages.map(s => s.label);
    const values = barStages.map(s => lat[s.key] || 0);
    const colors = barStages.map(s => s.color);

    if (latencyChart) latencyChart.destroy();
    latencyChart = new Chart(latencyCanvas, {
        type: "bar",
        data: {
            labels,
            datasets: [{ data: values, backgroundColor: colors, borderRadius: 6, borderSkipped: false }],
        },
        options: {
            indexAxis: "y",
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: {
                    ticks: { color: "hsl(230,10%,55%)", font: { size: 10 } },
                    grid: { color: "hsla(230,30%,40%,.12)" },
                    title: { display: true, text: "ms", color: "hsl(230,10%,55%)", font: { size: 10 } },
                },
                y: { ticks: { color: "hsl(230,10%,65%)", font: { size: 11 } }, grid: { display: false } },
            },
        },
    });

    latencyCard.style.display = "";
}

function showLoading() {
    hideCards();
    micHint.textContent = "Processing…";
}

function showError(msg) {
    micHint.textContent = "Click to speak your question";
    answerText.textContent = "⚠ Error: " + msg;
    guardrailBadge.className = "badge badge--fail";
    guardrailBadge.textContent = "Error";
    answerCard.style.display = "";
    transcriptCard.style.display = "none";
    sourcesCard.style.display = "none";
    latencyCard.style.display = "none";
}

function hideCards() {
    [transcriptCard, answerCard, sourcesCard, latencyCard].forEach(c => c.style.display = "none");
}

function escHtml(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ── Init ─────────────────────────────────────────────────────
checkHealth();
