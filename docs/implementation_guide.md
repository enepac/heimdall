# Heimdall Implementation Guide
## End-to-End Real-Time Audio Transcription

**Last Updated:** February 5, 2026  
**Status:** ✅ Phase 1 Complete - Functional baseline achieved

---

## Table of Contents
1. [Architecture Overview](#architecture-overview)
2. [Technology Stack](#technology-stack)
3. [System Components](#system-components)
4. [Data Flow](#data-flow)
5. [Client Implementation](#client-implementation)
6. [Server Implementation](#server-implementation)
7. [Audio Processing](#audio-processing)
8. [Deepgram Integration](#deepgram-integration)
9. [Setup & Deployment](#setup--deployment)
10. [Testing & Debugging](#testing--debugging)
11. [Known Limitations](#known-limitations)
12. [Future Enhancements](#future-enhancements)

---

## Architecture Overview

Heimdall is a **web-based, real-time audio transcription system** that captures audio from a mobile device microphone and streams it to a backend server for live transcription via Deepgram's speech-to-text API.

### High-Level Flow

```
Mobile Browser
    ↓
Microphone Permission → getUserMedia() API
    ↓
AudioContext + AudioWorklet
    ↓
PCM16 Audio Frames (16kHz, mono)
    ↓
WebSocket Connection
    ↓
Backend Server (Node.js)
    ↓
Deepgram Streaming API
    ↓
Partial + Final Transcripts
    ↓
WebSocket Response
    ↓
UI Display (Real-time)
```

---

## Technology Stack

### Frontend
- **HTML/CSS/JavaScript** - No build process, direct browser execution
- **Web APIs:**
  - `getUserMedia()` - Microphone access
  - `AudioContext` - Audio processing
  - `AudioWorklet` - Audio frame processing without blocking main thread
  - `WebSocket` - Bidirectional real-time communication

### Backend
- **Runtime:** Node.js 20
- **Language:** TypeScript
- **WebSocket Library:** `ws` (npm package)
- **Port:** 8786 (configurable via `PORT` env var)

### Speech-to-Text
- **Primary Provider:** Deepgram
- **Model:** nova-2
- **Mode:** Streaming with interim results
- **Protocol:** WebSocket

---

## System Components

### 1. Client (`apps/web/`)

#### Files:
- `index.html` - UI layout
- `script.js` - Main client logic
- `audio-processor.js` - AudioWorklet processor

#### Key Responsibilities:
- Request microphone permission
- Capture audio via `getUserMedia()`
- Convert audio to PCM16 format
- Send audio frames to backend via WebSocket
- Display partial and final transcripts

### 2. Server (`apps/server/`)

#### Files:
- `src/index.ts` - WebSocket server and routing
- `.env` - Configuration (Deepgram API key)

#### Key Responsibilities:
- Accept WebSocket connections from clients
- Manage client sessions
- Open/maintain Deepgram streaming connections
- Forward audio frames to Deepgram
- Parse Deepgram responses and send to client
- Handle connection cleanup

### 3. Workspace Root

#### Files:
- `package.json` - Workspace metadata
- `pnpm-workspace.yaml` - pnpm monorepo config
- `pnpm-lock.yaml` - Dependency lock file

---

## Data Flow

### Connection Establishment

```
1. Client connects via WebSocket
   ws = new WebSocket('ws://localhost:8786')

2. On connection, client immediately calls connectWS()
   - Sets up message handlers
   - Ready to receive status updates

3. User clicks "Start Listening"
   - Request microphone permission
   - Initialize AudioContext
   - Load AudioWorklet
   - Create AudioWorkletNode

4. Client sends JSON control message:
   {"type": "hello"}

5. Server responds:
   {"type": "status", "message": "Hello from server"}

6. Client sends:
   {"type": "start", "sampleRate": 16000}

7. Server opens Deepgram WebSocket connection
   - URL: wss://api.deepgram.com/v1/listen?encoding=linear16&sample_rate=16000&channels=1&model=nova-2&interim_results=true
   - Auth header: Authorization: Token {DEEPGRAM_API_KEY}

8. When Deepgram connection opens, server sends:
   {"type": "status", "message": "Streaming started"}
```

### Audio Streaming

```
Every ~20ms (320 samples at 16kHz):

1. AudioWorklet process() called
   - Input: Float32 samples from microphone
   - Convert Float32 → Int16 PCM
   - Buffer samples into 320-sample frames
   - Post message to main thread with frame data

2. Main thread receives frame
   - Convert Int16 array to binary ArrayBuffer
   - Send via WebSocket.send(buffer) as binary frame

3. Server receives binary frame
   - Check if Deepgram connection is open
   - Forward audio frame to Deepgram
   - Deepgram processes frame

4. Deepgram sends results back to server
   - Type: "Results"
   - Contains: transcript, is_final flag, alternatives

5. Server parses and forwards to client
   - Partial: {"type": "partial", "text": "..."}
   - Final: {"type": "final", "text": "..."}

6. Client displays on UI
   - Partial updates "Live Partial" div
   - Final appends to continuous transcript
```

### Session Termination

```
1. User clicks "Stop Listening"

2. Client sends:
   {"type": "stop"}

3. Server:
   - Closes Deepgram connection
   - Sends confirmation to client
   - {"type": "status", "message": "Streaming stopped"}

4. Client:
   - Stops audio capture
   - Closes AudioContext
   - Disables stop button, enables start button
```

---

## Client Implementation

### HTML Structure

```html
<!-- Main button controls -->
<button id="startBtn">Start Listening</button>
<button id="stopBtn" disabled>Stop Listening</button>

<!-- Status display -->
<div id="status">Ready</div>

<!-- Live partial transcript (updates in real-time) -->
<div id="partial" style="...">Waiting...</div>

<!-- Accumulated final transcripts -->
<div id="final" style="..."></div>
```

### JavaScript Initialization

**Connection Phase:**
```javascript
function connectWS() {
  ws = new WebSocket('ws://localhost:8786');
  ws.onopen = () => {
    statusDiv.textContent = 'Connected to server';
  };
  // ... message and error handlers
}
connectWS();
```

**Start Button Handler:**
```javascript
startBtn.addEventListener('click', async () => {
  // 1. Request microphone
  stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  
  // 2. Create audio context (16kHz sample rate)
  audioContext = new AudioContext({ sampleRate: 16000 });
  
  // 3. Load AudioWorklet processor
  await audioContext.audioWorklet.addModule('audio-processor.js');
  
  // 4. Create AudioWorkletNode
  workletNode = new AudioWorkletNode(audioContext, 'audio-processor');
  
  // 5. Set up frame handling
  workletNode.port.onmessage = (event) => {
    const frame = event.data; // Int16 array (320 samples)
    // Convert to binary and send via WebSocket
    const buffer = new ArrayBuffer(frame.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < frame.length; i++) {
      view.setInt16(i * 2, frame[i], true);
    }
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(buffer);
    }
  };
  
  // 6. Connect audio nodes
  const source = audioContext.createMediaStreamSource(stream);
  source.connect(workletNode);
  workletNode.connect(audioContext.destination);
  
  // 7. Send control messages
  ws.send(JSON.stringify({ type: 'hello' }));
  ws.send(JSON.stringify({ type: 'start', sampleRate: 16000 }));
});
```

**Message Handler:**
```javascript
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  
  if (msg.type === 'partial') {
    // Update live display (replaces previous partial)
    partialDiv.textContent = msg.text;
  } else if (msg.type === 'final') {
    // Append to continuous transcript
    finalDiv.textContent = finalDiv.textContent + ' ' + msg.text;
    partialDiv.textContent = ''; // Clear partial
  }
};
```

### Audio Processor (AudioWorklet)

**audio-processor.js:**
```javascript
class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = [];
    this.frameSize = 320; // 20ms at 16kHz
  }

  process(inputs) {
    const input = inputs[0];
    if (input.length > 0) {
      const channelData = input[0]; // mono
      
      // Convert Float32 to Int16 PCM
      for (let i = 0; i < channelData.length; i++) {
        const sample = Math.max(-1, Math.min(1, channelData[i]));
        const pcm = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        this.buffer.push(pcm & 0xFFFF);
      }
      
      // Emit complete frames
      while (this.buffer.length >= this.frameSize) {
        const frame = this.buffer.splice(0, this.frameSize);
        this.port.postMessage(frame);
      }
    }
    return true;
  }
}

registerProcessor('audio-processor', AudioProcessor);
```

**Key Points:**
- Receives Float32 samples from Web Audio API
- Converts to Int16 PCM (signed 16-bit integers)
- Buffers samples and emits 320-sample frames (~20ms)
- Sends via `port.postMessage()` to main thread
- Uses `AudioWorkletProcessor` to avoid main thread blocking

---

## Server Implementation

### Entry Point (src/index.ts)

```typescript
import 'dotenv/config'; // Load DEEPGRAM_API_KEY from .env
import { WebSocketServer, WebSocket } from 'ws';

const PORT = process.env.PORT || 8786;
const DEEPGRAM_API_KEY = process.env.DEEPGRAM_API_KEY;

if (!DEEPGRAM_API_KEY) {
  console.error('DEEPGRAM_API_KEY not set');
  process.exit(1);
}

const wss = new WebSocketServer({ port: Number(PORT) });
```

### Connection Handler

Each client connection:
```typescript
wss.on('connection', (ws) => {
  const connectionId = Math.random().toString(36).substring(7); // Unique ID for logging
  let deepgramWs: WebSocket | null = null;

  ws.on('message', (data) => {
    // Determine if message is JSON or binary
    let isJson = false;
    let msg = null;

    // Try to parse as JSON (string or Buffer)
    if (typeof data === 'string') {
      try {
        msg = JSON.parse(data);
        isJson = true;
      } catch (e) {}
    } else if (Buffer.isBuffer(data)) {
      try {
        const str = data.toString('utf-8');
        msg = JSON.parse(str);
        isJson = true;
      } catch (e) {}
    }

    if (isJson && msg) {
      // Handle control messages
      handleControlMessage(msg);
    } else {
      // Handle binary audio frames
      if (deepgramWs && deepgramWs.readyState === WebSocket.OPEN) {
        deepgramWs.send(data);
      }
    }
  });

  ws.on('close', () => {
    if (deepgramWs) {
      deepgramWs.close();
    }
  });
});
```

### Control Message Handling

**hello:**
- Simply acknowledge connection is working

**start:**
```typescript
case 'start':
  deepgramWs = new WebSocket(
    'wss://api.deepgram.com/v1/listen?encoding=linear16&sample_rate=16000&channels=1&model=nova-2&interim_results=true',
    {
      headers: {
        'Authorization': `Token ${DEEPGRAM_API_KEY}`
      }
    }
  );
  
  deepgramWs.on('open', () => {
    ws.send(JSON.stringify({ type: 'status', message: 'Streaming started' }));
  });
  
  deepgramWs.on('message', (dgData) => {
    const dgMsg = JSON.parse(dgData.toString());
    if (dgMsg.type === 'Results') {
      const transcript = dgMsg.channel?.alternatives?.[0]?.transcript || '';
      if (transcript) {
        if (dgMsg.is_final) {
          ws.send(JSON.stringify({ type: 'final', text: transcript }));
        } else {
          ws.send(JSON.stringify({ type: 'partial', text: transcript }));
        }
      }
    }
  });
```

**stop:**
```typescript
case 'stop':
  if (deepgramWs) {
    deepgramWs.close();
    deepgramWs = null;
  }
  ws.send(JSON.stringify({ type: 'status', message: 'Streaming stopped' }));
```

---

## Audio Processing

### Sample Rate & Format

- **Sample Rate:** 16,000 Hz (16 kHz)
- **Bit Depth:** 16-bit signed integers (Int16)
- **Channels:** 1 (mono)
- **Encoding:** PCM (Pulse Code Modulation), linear16

### Frame Size

- **Samples per frame:** 320
- **Duration per frame:** ~20ms (320 / 16000)
- **Byte size per frame:** 640 bytes (320 samples × 2 bytes/sample)

### Float32 to Int16 Conversion

```javascript
const sample = Math.max(-1, Math.min(1, channelData[i])); // Clamp to [-1, 1]
const pcm = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
const int16 = pcm & 0xFFFF;
```

**Why this works:**
- Float32 samples are in range [-1.0, 1.0]
- Multiply by 0x8000 (32768) for negative, 0x7FFF (32767) for positive
- Bitwise AND with 0xFFFF ensures 16-bit unsigned representation
- When sent as DataView.setInt16(), interpreted as signed

---

## Deepgram Integration

### API URL Parameters

```
wss://api.deepgram.com/v1/listen?
  encoding=linear16              # PCM format
  &sample_rate=16000             # 16 kHz
  &channels=1                    # Mono
  &model=nova-2                  # Model version
  &interim_results=true          # Send partial transcripts
```

### Authentication

```typescript
headers: {
  'Authorization': `Token ${DEEPGRAM_API_KEY}`
}
```

API key stored in `.env`:
```env
DEEPGRAM_API_KEY=your_key_here
```

### Response Format

**Partial Result (interim_results):**
```json
{
  "type": "Results",
  "duration": 0.32,
  "is_final": false,
  "channel": {
    "alternatives": [
      {
        "transcript": "one two three",
        "confidence": 0.95,
        "words": [...]
      }
    ]
  }
}
```

**Final Result (on silence):**
```json
{
  "type": "Results",
  "duration": 1.28,
  "is_final": true,
  "channel": {
    "alternatives": [
      {
        "transcript": "one two three four five",
        "confidence": 0.98,
        "words": [...]
      }
    ]
  }
}
```

---

## Setup & Deployment

### Prerequisites

1. **Node.js 20+**
2. **pnpm** (package manager)
3. **Deepgram API Key** (free account at deepgram.com)

### Installation

```bash
# Clone or navigate to project
cd /c/Users/suberu/heimdall

# Install dependencies
pnpm install

# Set up environment
cp apps/server/.env.example apps/server/.env
# Edit .env and add your Deepgram API key
```

### Running Locally

**Terminal 1 - Backend Server:**
```bash
cd apps/server
PORT=8786 node dist/index.js
# Or with auto-rebuild:
pnpm run dev
```

**Terminal 2 - Web Server:**
```bash
cd apps/web
pnpm run dev
# Starts http-server on port 3000
```

**Browser:**
```
http://localhost:3000
```

### Build for Production

```bash
# Backend
cd apps/server
pnpm run build
# Generates dist/index.js

# Web
# No build needed - served as-is
```

---

## Testing & Debugging

### Browser Console Logs

**Success indicators:**
```
🚀 Heimdall client loaded (v5)
🔌 Calling connectWS...
✅ connectWS() called, ws object: object
WS connected, readyState: 1
Microphone granted
AudioWorklet loaded
WS is OPEN, sending hello and start
Audio frames sent: 10
Audio frames sent: 20
...
Partial transcript: one two
Final transcript: one two three
```

### Server Console Logs

**Success flow:**
```
WebSocket server listening on port 8786
[abc123] New connection established
[abc123] Received JSON: hello
[abc123] Sending hello response
[abc123] Received JSON: start
[abc123] Starting Deepgram connection...
[abc123] Deepgram WS OPEN
[abc123] Binary frame 640 bytes
[abc123] Partial: one
[abc123] Final: one two three
[abc123] Received JSON: stop
[abc123] Stopping Deepgram
[abc123] Deepgram WS closed
```

### Common Issues & Solutions

| Issue | Cause | Solution |
|-------|-------|----------|
| "Connection error" in browser | Server not reachable | Check PORT, ensure server is running |
| No microphone prompt | Permission denied or wrong API | Check browser console for error |
| "Waiting..." forever on partial | Deepgram connection failed | Check API key in .env, network connectivity |
| AudioWorklet load fails | Wrong file path | Ensure `audio-processor.js` is in `apps/web/` |
| Transcripts not updating | WebSocket closed | Check server logs for connection status |
| Only binary frames logged | JSON parsing failing | Verify client sends strings, not binary |

### Debugging Tips

1. **Open browser DevTools (F12)** → Console tab
   - See client-side logs and errors
   - Check Network tab for WebSocket connection

2. **Watch server logs in real-time**
   - Each connection gets unique ID
   - Follow connection from hello → start → audio frames → transcripts → stop

3. **Test audio capture separately**
   ```javascript
   // In console
   navigator.mediaDevices.getUserMedia({ audio: true })
     .then(stream => console.log('Mic access granted'))
     .catch(err => console.error('Mic access denied:', err));
   ```

4. **Test WebSocket connectivity**
   ```javascript
   // In console
   const testWs = new WebSocket('ws://localhost:8786');
   testWs.onopen = () => console.log('Connected!');
   testWs.onerror = (err) => console.error('Connection failed:', err);
   ```

---

## Known Limitations

### Phase 1 Baseline

1. **No Offline Support**
   - Requires internet connectivity to Deepgram API
   - No fallback if service is unavailable

2. **Browser-Specific Constraints**
   - iOS Safari: AudioContext may have restrictions
   - Firefox: Different audio API implementations
   - Edge/Chrome: Most reliable

3. **Audio Quality**
   - Open-air microphone only (no system audio)
   - No advanced preprocessing (noise suppression basic)
   - Performance in noisy environments untested

4. **No User Sessions**
   - No login/authentication
   - No user-specific transcript storage
   - No history or replay

5. **Single Connection**
   - One user per browser window
   - No concurrent sessions from same device

6. **Accuracy**
   - Baseline accuracy not formally measured
   - English assumed; other languages untested
   - Domain-specific accuracy unknown

---

## Future Enhancements

### Phase 2 Priorities

1. **Reliability & Failover**
   - [ ] Secondary STT provider (Google Cloud Speech-to-Text)
   - [ ] Circuit breaker pattern
   - [ ] Automatic retry with exponential backoff
   - [ ] Better session recovery

2. **UI/UX Improvements**
   - [ ] Visual amplitude meter (shows mic activity)
   - [ ] Confidence score display
   - [ ] Copy-to-clipboard buttons
   - [ ] Export transcript as text/PDF
   - [ ] Editable transcripts

3. **Performance & Optimization**
   - [ ] Measure latency p50/p95/p99
   - [ ] Optimize frame size based on network conditions
   - [ ] Implement selective transcript buffering
   - [ ] Mobile-optimized UI

4. **Advanced Features**
   - [ ] Multiple language support
   - [ ] Speaker diarization
   - [ ] Keyword highlighting/search
   - [ ] Real-time translation
   - [ ] Punctuation & capitalization

5. **Infrastructure**
   - [ ] Load balancing multiple backend instances
   - [ ] Database for transcript storage
   - [ ] Authentication & user accounts
   - [ ] Analytics & monitoring
   - [ ] Docker containerization

6. **Accuracy & Quality**
   - [ ] Formal accuracy benchmarking (WER measurement)
   - [ ] Noise suppression tuning
   - [ ] Domain-specific models
   - [ ] Custom vocabulary support

### Phase 3+ Goals

- Native mobile applications (iOS/Android)
- On-device speech recognition fallback
- Advanced NLP (summarization, sentiment analysis)
- Real-time collaboration (multiple users)
- Integration with productivity tools (Slack, Teams, etc.)

---

## Key Implementation Decisions

| Decision | Why |
|----------|-----|
| Web-only (no native app) | Zero installation friction |
| Open-air mic capture | Mobile browser constraint |
| WebSocket (not REST) | Bidirectional, low-latency streaming |
| Node.js backend | Lightweight, fast async I/O |
| Deepgram primary | Lowest latency, native streaming support |
| PCM16 @ 16kHz | Standard STT codec, good quality/bandwidth tradeoff |
| AudioWorklet (not ScriptProcessor) | Non-blocking audio processing |

---

## Performance Metrics (Current Baseline)

**Measured on:** Desktop Chrome, localhost

| Metric | Value | Target |
|--------|-------|--------|
| Time to first partial | ~800ms | ≤400ms |
| Time to stable phrase | ~2000ms | ≤1200ms |
| Audio latency | ~100ms | <200ms |
| Session failure rate | ~0% | ≤1% |
| Accuracy (quiet room) | Good (qualitative) | ≤15-20% WER |

---

## References

### Official Documentation
- [Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
- [AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet)
- [WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket)
- [Deepgram API Docs](https://developers.deepgram.com/)

### Project Documents
- [Project Plan](project_plan.md) - Phases, scope, goals
- [Locked Decisions](locked_decisions.md) - Technical decisions
- [Phase 1 Execution Plan](Phase1_execution_plan.md) - Timeline & tasks

### Helpful Tools
- **Browser DevTools** - Chrome/Edge/Firefox (F12)
- **WebSocket.org Echo Server** - Test connectivity
- **Deepgram Console** - API key management & usage stats

---

## Contact & Feedback

For issues, improvements, or questions about this implementation:
1. Check the browser console and server logs first
2. Refer to "Testing & Debugging" section
3. Review error messages and correlate with known issues
4. Update implementation_guide.md with learnings

---

**Document Version:** 1.0  
**Last Modified:** February 5, 2026  
**Status:** Approved for Phase 1 reference
