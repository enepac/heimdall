# Heimdall — Project Plan

Single source of truth for Heimdall development.  
This document tracks **phases, tasks, implementation details, decisions, risks, metrics, and execution state**.

---

## 1. Project Status

**Project Name:** Heimdall  
**Objective:** No-install, mobile-web, real-time open-air audio transcription with near-instant results  
**Current Phase:** Phase 0 – Validation & Architecture (locked, exiting)  
**Overall Health:** 🟢 Green  
**Last Updated:** 2026-02-03  
**Owner(s):** coco  

---

## 2. Scope & Non-Goals

### In Scope
- Mobile web application (iOS Safari, Android Chrome)
- Open-air microphone capture from phone/tablet
- Real-time streaming transcription
- Partial (interim) + final transcripts
- No installation requirement on mobile devices

### Explicitly Out of Scope
- Native mobile applications
- Background or locked-screen transcription
- Guaranteed accuracy in noisy/uncontrolled environments
- On-device speech recognition
- Digital system-audio capture from the phone

---

## 3. Development Phases

| Phase | Name | Status |
|-----|-----|------|
| Phase 0 | Validation & Architecture | 🔄 In Progress |
| Phase 1 | Audio Capture (Mobile Web) | ⏳ Not Started |
| Phase 2 | Streaming & Realtime Transcription | ⏳ Not Started |
| Phase 3 | Accuracy & Latency Optimization | ⏳ Not Started |
| Phase 4 | Reliability & Failover | ⏳ Not Started |
| Phase 5 | Production Hardening | ⏳ Not Started |

Legend:  
- ✅ Complete  
- 🔄 In Progress  
- ⏳ Not Started  

---

## 4. Work Breakdown Structure (WBS)

### Phase 0 – Validation & Architecture (Current)

- [x] Define no-install constraint
- [x] Confirm mobile-browser feasibility
- [x] Select open-air microphone capture model
- [x] Decide web-only delivery architecture
- [x] Define concrete numeric success metrics
- [x] Lock backend runtime (Node.js + TypeScript)
- [x] Lock primary STT provider (Deepgram Streaming)
- [ ] Lock supported browser matrix (iOS Safari, Android Chrome)

---

### Phase 1 – Audio Capture (Mobile Web)

#### 1.1 Microphone Access
- [ ] `getUserMedia` microphone capture
- [ ] Audio constraints experimentation:
  - echoCancellation
  - noiseSuppression
  - autoGainControl

#### 1.2 Audio Processing
- [ ] AudioWorklet processor
- [ ] PCM16 mono conversion
- [ ] Frame sizing (20 ms @ 16 kHz)

#### 1.3 UX & Permissions
- [ ] Explicit “Tap to Start Listening” gesture
- [ ] Permission denial handling
- [ ] Live mic activity indicator

---

### Phase 2 – Streaming & Realtime Transcription

#### 2.1 Transport
- [ ] WebSocket protocol definition
- [ ] Binary audio frame streaming
- [ ] Heartbeat / keepalive
- [ ] Backpressure handling

#### 2.2 Backend Gateway
- [ ] Node.js WebSocket ingestion service
- [ ] Session lifecycle management
- [ ] Audio buffering & forwarding

#### 2.3 STT Integration
- [ ] Deepgram streaming adapter
- [ ] Partial transcript handling
- [ ] Final transcript detection

---

### Phase 3 – Accuracy & Latency Optimization

- [ ] Silence-based finalization tuning
- [ ] Partial transcript stabilization
- [ ] UI diffing (token-level updates)
- [ ] Measure latency p50 / p95
- [ ] Qualitative accuracy evaluation

---

### Phase 4 – Reliability & Failover

- [ ] STT provider abstraction layer
- [ ] Secondary STT provider (Google Cloud STT)
- [ ] Circuit breaker + retry logic
- [ ] Session-level recovery

---

### Phase 5 – Production Hardening

- [ ] Mobile browser compatibility testing
- [ ] iOS Safari edge-case handling
- [ ] Load & concurrency testing
- [ ] Observability (logs + metrics)
- [ ] Basic security review

---

## 5. Implementation Notes (Locked)

### Backend
- Runtime: Node.js 20
- Language: TypeScript
- Transport: WebSocket
- Architecture: Session-oriented streaming gateway

### Audio
- Source: Mobile device microphone (open-air)
- Format: PCM16, mono
- Sample rate: 16 kHz
- Frame size: ~20 ms
- Processing: AudioWorklet (not ScriptProcessor)

### Transcription
- Provider: Deepgram (primary)
- Mode: Streaming, realtime
- Partial results emitted immediately
- Finalization via silence detection

---

## 6. Key Decisions & Rationale

| Date | Decision | Rationale |
|----|--------|----------|
| 2026-02-03 | Web-only delivery | Zero installation friction |
| 2026-02-03 | Open-air mic capture | Required by mobile browser constraints |
| 2026-02-03 | Streaming transcription | Instant UX requirement |
| 2026-02-03 | Node.js backend | Best fit for WebSocket + mobile web |
| 2026-02-03 | Deepgram STT | Lowest latency, WS-native streaming |

---

## 7. Risks & Constraints

### Technical
- Mobile browser audio throttling
- iOS Safari AudioContext restrictions
- Mobile network jitter and packet loss

### Product
- User accuracy expectations in noisy rooms
- Foreground-only operation requirement

### Mitigation
- Explicit UX messaging
- Partial transcript stabilization
- Optional future “high-accuracy pairing” mode

---

## 8. Success Metrics (Locked)

### Time to First Partial Transcript
- p50 ≤ 400 ms
- p95 ≤ 800 ms
- Hard fail > 1200 ms

### Time to Stable Phrase
- p50 ≤ 1200 ms
- p95 ≤ 2000 ms
- Hard fail > 3000 ms

### Session Failure Rate
- Target ≤ 1%
- Hard fail > 3%

### Accuracy
- Phase 0–2: qualitative (“usable without repetition” in quiet room)
- Phase 3 target: WER ≤ 15–20% (quiet room, phone ≤ 30 cm from speakers)

---

## 9. Current Focus

**Primary Goal:**  
Exit Phase 0 cleanly and begin Phase 1 execution.

**Active Tasks:**
- [ ] Lock browser support matrix
- [ ] Initialize repository structure
- [ ] Begin Phase 1 implementation

---

## 10. Change Log

| Date | Change |
|----|-------|
| 2026-02-03 | Initial PROJECT_PLAN.md created |
| 2026-02-03 | Concrete success metrics locked |
| 2026-02-03 | Backend + STT provider locked |
