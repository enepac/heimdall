# Heimdall — Phase 1: 48-Hour Execution Plan
**Goal:** Establish a clean, working baseline for **mobile-web open-air audio capture** that streams to the backend and produces **real-time partial transcripts**, with minimal complexity and no premature optimization.

This plan assumes:
- Backend: **Node.js + TypeScript**
- STT: **Deepgram Streaming (WebSocket)**
- Client: **Mobile Web (iOS Safari, Android Chrome)**

---

## Phase 1 Definition of Done (DoD)

Phase 1 is considered **complete** when:

- A mobile browser can:
  - Request mic permission
  - Start capture via explicit user gesture
  - Stream PCM16 audio frames to backend
- Backend:
  - Accepts WebSocket connections
  - Relays audio frames to Deepgram streaming
  - Returns partial + final transcript events
- UI:
  - Displays partial text in near-real time
  - Appends final transcripts cleanly
- No install required on mobile devices

Accuracy, tuning, and failover are **explicitly out of scope** for Phase 1.

---

## Timebox Overview

| Time | Focus |
|----|-----|
| 0–2h | Repo + workspace scaffolding |
| 2–6h | Backend WebSocket gateway skeleton |
| 6–12h | Mobile web mic capture + AudioWorklet |
| 12–18h | Deepgram streaming integration |
| 18–24h | Minimal UI for partial/final transcripts |
| 24–30h | Latency instrumentation |
| 30–36h | Keepalive + reconnect |
| 36–48h | Mobile Safari validation & constraints tuning |

---

## Hour 0–2 — Repository & Workspace Setup

### Objectives
- One repo
- Clear separation between web and server
- No monorepo complexity beyond necessity

### Tasks
- Initialize git repository
- Create pnpm workspace
- Create `apps/web` and `apps/server`
- Verify pnpm workspace resolution

### Validation
- `pnpm install` succeeds at root
- Workspace packages are discoverable

---

## Hour 2–6 — Backend WebSocket Gateway (No STT Yet)

### Objectives
- Accept WebSocket connections
- Handle JSON control messages
- Handle binary audio frames
- Implement heartbeat (ping/pong)

### Tasks
- Create Node.js server
- Expose `/ws` endpoint
- Implement:
  - `hello`
  - `start`
  - `stop`
- Accept binary frames (no processing yet)
- Echo status messages to client

### Validation
- Mobile browser can connect via WS
- Server logs connections cleanly
- No crashes on binary frames

---

## Hour 6–12 — Mobile Web Audio Capture

### Objectives
- Capture mic audio reliably in mobile browsers
- Convert audio to PCM16
- Chunk into fixed-size frames
- Stream frames to backend via WebSocket

### Tasks
- Implement `getUserMedia`
- Create `AudioContext` with user gesture
- Add `AudioWorklet`
- Convert Float32 → Int16 PCM
- Emit ~20ms frames (320 samples @ 16kHz)
- Send frames as binary WS messages

### Validation
- Mic permission prompt appears
- AudioContext starts only after user tap
- Frames are sent continuously while speaking
- No audible feedback loop

---

## Hour 12–18 — Deepgram Streaming Integration

### Objectives
- Establish streaming STT end-to-end
- Receive partial and final transcripts

### Tasks
- On `start`:
  - Open Deepgram WebSocket
  - Pass encoding, sample rate, language
- Forward binary audio frames to Deepgram
- Parse Deepgram transcript events
- Forward:
  - `partial` transcripts immediately
  - `final` transcripts on `is_final`

### Validation
- Speech produces text within ~1 second
- Partial text updates continuously
- Final text arrives after pause/silence

---

## Hour 18–24 — Minimal Transcript UI

### Objectives
- Make output readable and stable
- Avoid flicker and reflow chaos

### Tasks
- UI sections:
  - Status
  - Live (partial)
  - Final transcript list
- Replace partial text in place
- Append final text as immutable lines

### Validation
- Partial text updates smoothly
- Final text persists
- UI remains usable on mobile screen sizes

---

## Hour 24–30 — Latency Instrumentation

### Objectives
- Measure real performance
- Establish baseline against success metrics

### Tasks
- Record timestamps:
  - Start streaming
  - First partial received
  - First final received
- Log results (console or simple overlay)

### Validation
- Can compute:
  - Time-to-first-partial
  - Time-to-final
- Numbers are repeatable across runs

---

## Hour 30–36 — Reliability Basics

### Objectives
- Prevent silent session death
- Handle mobile network instability

### Tasks
- WebSocket ping/pong heartbeat
- Client reconnect with backoff
- Graceful cleanup on disconnect
- Prevent duplicate sessions

### Validation
- Temporary network drop recovers
- Server cleans up dead connections
- No zombie Deepgram sessions

---

## Hour 36–48 — Mobile Safari Hardening

### Objectives
- Ensure real usability on iOS Safari
- Identify browser-specific constraints early

### Tasks
- Verify:
  - AudioContext creation inside tap handler
  - Permissions persist across reload
- Experiment with constraints:
  - echoCancellation on/off
  - noiseSuppression on/off
- Select default constraint set for Phase 1

### Validation
- Works on at least:
  - iPhone Safari
  - Android Chrome
- Partial transcripts appear within target range
- No crash on repeated start/stop cycles

---

## Phase 1 Exit Criteria

Phase 1 ends when:
- End-to-end streaming works on real mobile devices
- Partial transcripts appear consistently
- No major architectural rework is required

Once complete:
- Update `PROJECT_PLAN.md`
  - Mark Phase 1 as ✅ Complete
  - Promote Phase 2 to 🔄 In Progress

---

## Explicit Non-Goals for Phase 1

- No diarization
- No speaker separation
- No advanced noise suppression
- No provider failover
- No accuracy benchmarking beyond “usable”

These are deferred intentionally to protect velocity.

---

## Phase 1 Principle

> **Make the audio move first. Optimize later.**

If audio frames flow reliably from phone → server → STT → UI, Phase 1 is a success.
