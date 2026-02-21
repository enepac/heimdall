# Heimdall — Locked Decisions: Backend + STT Provider

This document records the **final, locked** technical decisions for Heimdall’s backend and speech-to-text (STT) stack, optimized to meet the project’s success metrics.

---

## 1) Decision Summary (Locked)

### Backend (Locked)
- **Runtime:** Node.js 20
- **Language:** TypeScript
- **Server Role:** WebSocket streaming gateway (session-oriented)

### STT Provider (Locked)
- **Primary STT:** Deepgram Streaming (WebSocket)
- **Secondary STT (planned for failover):** Google Cloud Speech-to-Text Streaming (Phase 4)

### Transport (Locked)
- **Client ↔ Backend:** WebSocket
- **Audio Payload:** Binary frames (PCM16 mono)
- **Transcript Payload:** JSON events (partial/final/status/error)

---

## 2) Why These Choices (Optimized for Heimdall Metrics)

Heimdall success targets:
- **Time to first partial transcript:** p50 ≤ 400ms, p95 ≤ 800ms
- **Time to stable phrase:** p50 ≤ 1200ms, p95 ≤ 2000ms
- **Session failure rate:** ≤ 1% target

### Why Node.js + TypeScript
- Best-in-class developer velocity for **WebSocket** services.
- Minimal friction bridging **browser audio streaming** to STT provider.
- Simple operational model for a session-based gateway (horizontal scaling, stateless workers).
- Avoids gRPC-first complexity that is awkward for mobile web clients.

### Why Deepgram as Primary (WebSocket Streaming)
- Deepgram’s streaming API is **WebSocket-native**, matching the mobile web client path.
- Supports **interim/partial results** for “instant” UX.
- Keeps architecture simple: browser WS → gateway WS → Deepgram WS → gateway → browser.

### Why Google Cloud STT as Secondary (Phase 4)
- High-quality streaming STT option for redundancy.
- Kept as a later-phase reliability upgrade to avoid early complexity.
- Added only after baseline performance is achieved and measured.

---

## 3) What We Explicitly Did NOT Choose (and Why)

### Not Google Cloud STT as Primary
- Streaming is commonly gRPC-first; increases friction and moving parts for mobile-web-first WS pipelines.
- Can still be used later for failover.

### Not Azure Speech as Primary
- Solid product, but typically pushes stronger coupling to vendor SDK patterns; more overhead for a minimal WS gateway design.

### Not Self-hosted Whisper (local GPU/CPU)
- Harder to guarantee consistent low latency and uptime at scale.
- Adds operational complexity (GPU scheduling, scaling, cold-starts, model loading).
- Better as an optional future “cost control” path, not Phase 1.

---

## 4) Locked Message Protocol (Client ↔ Backend)

### Control Messages (JSON)
Client → Server:
- `{"type":"hello"}`
- `{"type":"start","sampleRate":16000}`
- `{"type":"stop"}`

Server → Client:
- `{"type":"status","message":"..."}`
- `{"type":"partial","text":"..."}`
- `{"type":"final","text":"..."}`
- `{"type":"error","message":"..."}`

### Audio Frames (Binary)
Client → Server:
- **Binary frames** containing raw **PCM16 mono** audio.

---

## 5) Locked Audio Format (Client Capture)

- **Source:** Mobile device microphone (open-air capture)
- **Sample Rate:** 16,000 Hz
- **Channels:** 1 (mono)
- **Encoding:** PCM16 (signed 16-bit)
- **Frame Size:** ~20ms (recommended baseline)

Rationale:
- Strong compatibility for streaming STT.
- Predictable chunk sizes → stable latency.

---

## 6) Reliability Approach (Locked)

Phase 1–2 (baseline reliability):
- WebSocket **keepalive** (ping/pong heartbeat)
- Client **reconnect** with exponential backoff
- Session cleanup on disconnect

Phase 4 (failover):
- Provider abstraction layer
- Circuit breaker + retry
- Automatic failover from Deepgram → Google Cloud STT

---

## 7) Environment Variables (Backend)

Required:
- `DEEPGRAM_API_KEY` — Primary streaming STT key

Optional:
- `PORT` — WebSocket gateway port (default: 8787)

Phase 4 future:
- `GOOGLE_APPLICATION_CREDENTIALS` or equivalent auth configuration for Google Cloud STT

---

## 8) Phase 2: Latency Instrumentation (Locked)

### Metrics Collection Strategy
- **Client-Side:** `performance.now()` for millisecond-precision event timing
- **Server-Side:** `Date.now()` for node.js event timestamps
- **Key Events Tracked:**
  - TTFP (Time-to-First-Partial): Start button click → first Deepgram partial result
  - TTFF (Time-to-First-Final): Start button click → first Deepgram final result
  - Server latency: Connection time → first audio frame → first result

### Metrics Storage
- **In-Memory:** `window.latencyMetrics` object with sessions array
- **Persistence:** Per-session data structure with timestamp, TTFP, TTFF, frame/result counts
- **Statistical Analysis:** `getSummary()` calculates p50, p95, p99 percentiles across sessions

### Instrumentation Points (Locked)
1. **Client:** latencyMetrics initialized on "Start Listening" button click
2. **Server:** sessionMetrics created on WebSocket connection
3. **Client:** TTFP captured on first partial message in ws.onmessage
4. **Server:** First audio frame time captured on first binary data arrival
5. **Server:** First Deepgram result time captured on first Results message
6. **Client:** TTFF captured on first final message in ws.onmessage
7. **Client:** Session recorded to metrics array on "Stop Listening" button click
8. **Server:** Session summary logged on stop message

### Console Access Pattern (Locked)
```javascript
window.latencyMetrics.getSummary()
// Returns: {sessionCount, ttfp: {p50, p95, p99, min, max}, ttff: {...}}
```

---

## 9) Decision Freeze

These are considered **locked** until:
- Phase 2 baseline pipeline is implemented end-to-end
- Metrics are measured on real mobile devices
- A change is justified by measured failure to meet targets

If changes are required later, they must be recorded in the main `PROJECT_PLAN.md` under **Key Decisions** and **Change Log**.
