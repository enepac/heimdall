# Heimdall — Phase 2: Execution Plan
## Goal: Reliability, Latency Measurement, and Mobile Hardening

**Duration:** 48 hours  
**Status:** ⏳ Planned  
**Owner:** [Team]

---

## Context

Phase 1 successfully established **end-to-end streaming audio transcription** on desktop browsers. The system captures audio, streams to a backend, and returns real-time transcripts via Deepgram.

Phase 2 focuses on:
1. **Measuring & Optimizing Latency** — Quantify performance against Phase 1 success metrics
2. **Reliability & Error Handling** — Keep connections stable, handle failures gracefully
3. **Mobile Browser Compatibility** — Test on iOS Safari and Android Chrome with real constraints
4. **UI/UX Polish** — Visual feedback, mic activity indicators, better error messaging

---

## Phase 2 Definition of Done (DoD)

Phase 2 is **complete** when:

- ✅ Latency measurements quantified:
  - Time-to-first-partial: p50, p95, p99 recorded
  - Time-to-stable-phrase: p50, p95, p99 recorded
  - Results compared against targets (p50 ≤ 400ms, p95 ≤ 800ms)

- ✅ Reliability hardened:
  - WebSocket keepalive (ping/pong heartbeat) implemented
  - Client auto-reconnect with exponential backoff
  - Server-side session cleanup on disconnect
  - Error messages clear and actionable

- ✅ Mobile browser tested:
  - Works on iOS Safari (iPhone)
  - Works on Android Chrome (tested on physical device or emulator)
  - Audio constraints tuned (echoCancellation, noiseSuppression, autoGainControl)
  - No crashes on repeated start/stop cycles

- ✅ UI/UX improved:
  - Microphone activity indicator (visual amplitude or frame counter)
  - Connection status clearly displayed
  - Error states show clear recovery instructions
  - "Clear transcript" button added

- ✅ Documentation updated:
  - Phase 2 metrics recorded in implementation_guide.md
  - Mobile compatibility notes documented
  - Latency benchmarks published

---

## Timebox Overview

| Time | Focus |
|------|-------|
| 0–4h | Latency instrumentation setup |
| 4–8h | WebSocket keepalive & reconnection logic |
| 8–12h | Error handling & graceful degradation |
| 12–18h | iOS Safari testing & audio constraint tuning |
| 18–24h | Android Chrome testing & mobile optimizations |
| 24–30h | UI/UX enhancements (activity meter, status, errors) |
| 30–36h | Load testing (concurrent sessions, stress tests) |
| 36–42h | Performance baselines & benchmark reporting |
| 42–48h | Final polish, bug fixes, and documentation updates |

---

## Hour 0–4 — Latency Instrumentation

### Objectives
- Capture precise timing data
- Identify bottlenecks
- Establish baseline metrics

### Tasks

#### Task 1: Client-Side Timestamps
Add timestamp tracking to client `script.js`:

```javascript
const latencyMetrics = {
  recordStartTime: null,
  firstPartialTime: null,
  firstFinalTime: null,
  stableTranscriptTime: null,
};

// Record when user clicks "Start Listening"
startBtn.addEventListener('click', async () => {
  latencyMetrics.recordStartTime = performance.now();
  // ... rest of start logic
});

// Record when first partial received
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  
  if (msg.type === 'partial' && !latencyMetrics.firstPartialTime) {
    latencyMetrics.firstPartialTime = performance.now();
    const ttfp = latencyMetrics.firstPartialTime - latencyMetrics.recordStartTime;
    console.log(`⏱️ Time-to-First-Partial: ${ttfp.toFixed(0)}ms`);
    
    // Display in UI
    const metricsDiv = document.getElementById('metrics') || createMetricsDiv();
    metricsDiv.textContent = `TTFP: ${ttfp.toFixed(0)}ms`;
  }
  
  if (msg.type === 'final' && !latencyMetrics.firstFinalTime) {
    latencyMetrics.firstFinalTime = performance.now();
    const ttff = latencyMetrics.firstFinalTime - latencyMetrics.recordStartTime;
    console.log(`⏱️ Time-to-First-Final: ${ttff.toFixed(0)}ms`);
  }
};
```

#### Task 2: Server-Side Timestamps
Add timestamps to server `src/index.ts` for audio forwarding:

```typescript
const sessionMetrics = {
  connectionTime: Date.now(),
  firstAudioFrameTime: null,
  firstDeepgramResultTime: null,
};

ws.on('message', (data) => {
  // ... existing code
  
  // For binary frames
  if (Buffer.isBuffer(data) && !isJson) {
    if (!sessionMetrics.firstAudioFrameTime) {
      sessionMetrics.firstAudioFrameTime = Date.now();
      console.log(`[${connectionId}] First audio frame received`);
    }
  }
});

deepgramWs.on('message', (dgData) => {
  // ... existing code
  if (!sessionMetrics.firstDeepgramResultTime) {
    sessionMetrics.firstDeepgramResultTime = Date.now();
    const serverLatency = sessionMetrics.firstDeepgramResultTime - sessionMetrics.firstAudioFrameTime;
    console.log(`[${connectionId}] Server latency: ${serverLatency}ms`);
  }
});
```

#### Task 3: Metrics Aggregation
Create simple metrics collector:

```javascript
// metrics.js - Simple in-memory metrics storage
const metrics = {
  sessions: [],
  
  recordSession(data) {
    this.sessions.push({
      timestamp: new Date(),
      ttfp: data.ttfp,
      ttff: data.ttff,
      speechDuration: data.speechDuration,
      transcriptLength: data.transcriptLength,
    });
  },
  
  getSummary() {
    if (this.sessions.length === 0) return null;
    
    const ttfps = this.sessions.map(s => s.ttfp).sort((a, b) => a - b);
    const ttffs = this.sessions.map(s => s.ttff).sort((a, b) => a - b);
    
    return {
      sessionCount: this.sessions.length,
      ttfp: {
        p50: ttfps[Math.floor(ttfps.length * 0.5)],
        p95: ttfps[Math.floor(ttfps.length * 0.95)],
        p99: ttfps[Math.floor(ttfps.length * 0.99)],
      },
      ttff: {
        p50: ttffs[Math.floor(ttffs.length * 0.5)],
        p95: ttffs[Math.floor(ttffs.length * 0.95)],
        p99: ttffs[Math.floor(ttffs.length * 0.99)],
      },
    };
  }
};
```

### Validation
- Console shows `⏱️ Time-to-First-Partial: Xms` on each session
- Metrics persist across multiple test runs
- Can print summary: `metrics.getSummary()`

---

## Hour 4–8 — WebSocket Keepalive & Reconnection

### Objectives
- Prevent silent connection drops
- Automatic recovery on network blips
- Graceful handling of Deepgram timeouts

### Tasks

#### Task 1: Server-Side Ping/Pong
Add heartbeat to server:

```typescript
const pingIntervalMs = 30000; // 30 seconds

wss.on('connection', (ws) => {
  // ... existing code
  
  let isAlive = true;
  
  ws.on('pong', () => {
    isAlive = true;
  });
  
  const pingInterval = setInterval(() => {
    if (!isAlive) {
      console.log(`[${connectionId}] No pong received, terminating connection`);
      ws.terminate();
      return;
    }
    isAlive = false;
    ws.ping();
  }, pingIntervalMs);
  
  ws.on('close', () => {
    clearInterval(pingInterval);
  });
});

// Global ping interval for all connections
const serverPingInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) {
      ws.terminate();
      return;
    }
    ws.isAlive = true;
    ws.ping();
  });
}, pingIntervalMs);
```

#### Task 2: Client-Side Auto-Reconnect
Update client to handle reconnection:

```javascript
let reconnectAttempts = 0;
const maxReconnectAttempts = 5;
const baseReconnectDelay = 1000; // 1 second

function connectWS() {
  ws = new WebSocket('ws://localhost:8786');
  
  ws.onopen = () => {
    console.log('✅ WS connected');
    statusDiv.textContent = 'Connected to server';
    reconnectAttempts = 0; // Reset on successful connection
  };
  
  ws.onclose = () => {
    console.log('❌ WS closed');
    statusDiv.textContent = 'Disconnected';
    
    // Attempt reconnect with exponential backoff
    if (reconnectAttempts < maxReconnectAttempts) {
      const delay = baseReconnectDelay * Math.pow(2, reconnectAttempts);
      reconnectAttempts++;
      console.log(`🔄 Reconnecting in ${delay}ms (attempt ${reconnectAttempts}/${maxReconnectAttempts})`);
      statusDiv.textContent = `Reconnecting... (${reconnectAttempts}/${maxReconnectAttempts})`;
      
      setTimeout(() => {
        connectWS();
      }, delay);
    } else {
      statusDiv.textContent = 'Connection failed. Please refresh the page.';
    }
  };
  
  ws.onerror = (event) => {
    console.error('❌ WS error:', event);
    statusDiv.textContent = 'Connection error';
  };
  
  // ... rest of handlers
}

// On page load
connectWS();

// Periodically check connection health
setInterval(() => {
  if (ws.readyState !== WebSocket.OPEN) {
    console.warn('⚠️ WebSocket not connected. State:', ws.readyState);
  }
}, 5000);
```

#### Task 3: Deepgram Connection Timeout
Add timeout handling on server:

```typescript
case 'start':
  const deepgramTimeoutMs = 60000; // 60 seconds
  let deepgramTimeout: NodeJS.Timeout | null = null;
  
  deepgramWs = new WebSocket(/* ... */);
  
  deepgramWs.on('open', () => {
    if (deepgramTimeout) clearTimeout(deepgramTimeout);
    console.log(`[${connectionId}] Deepgram WS OPEN`);
    ws.send(JSON.stringify({ type: 'status', message: 'Streaming started' }));
  });
  
  deepgramWs.on('message', (dgData) => {
    // Reset timeout on every message
    if (deepgramTimeout) clearTimeout(deepgramTimeout);
    deepgramTimeout = setTimeout(() => {
      console.error(`[${connectionId}] Deepgram timeout - closing connection`);
      deepgramWs?.close();
    }, deepgramTimeoutMs);
    
    // ... rest of message handling
  });
  
  deepgramWs.on('close', () => {
    if (deepgramTimeout) clearTimeout(deepgramTimeout);
  });
```

### Validation
- Server logs show ping/pong messages
- Simulate network disconnect, client auto-reconnects
- Deepgram timeout doesn't crash server

---

## Hour 8–12 — Error Handling & Graceful Degradation

### Objectives
- Clear error messages to user
- Recovery paths for common failures
- Avoid zombie connections

### Tasks

#### Task 1: Comprehensive Error Types
Update server error handling:

```typescript
// Error constants
const ErrorTypes = {
  DEEPGRAM_AUTH_FAILED: 'DEEPGRAM_AUTH_FAILED',
  DEEPGRAM_UNAVAILABLE: 'DEEPGRAM_UNAVAILABLE',
  DEEPGRAM_TIMEOUT: 'DEEPGRAM_TIMEOUT',
  AUDIO_FORMAT_ERROR: 'AUDIO_FORMAT_ERROR',
  SESSION_TERMINATED: 'SESSION_TERMINATED',
};

// Send structured errors to client
ws.send(JSON.stringify({
  type: 'error',
  code: ErrorTypes.DEEPGRAM_AUTH_FAILED,
  message: 'Authentication failed. Check API key.',
  recoveryAction: 'refresh_page'
}));
```

#### Task 2: Client Error Handling
Display and recover from errors:

```javascript
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  
  if (msg.type === 'error') {
    console.error(`❌ Error [${msg.code}]:`, msg.message);
    statusDiv.textContent = `Error: ${msg.message}`;
    
    // Visual feedback
    statusDiv.style.color = 'red';
    statusDiv.style.backgroundColor = '#ffebee';
    
    // Recovery instructions
    if (msg.recoveryAction === 'refresh_page') {
      statusDiv.textContent += ' [Refresh page to try again]';
    } else if (msg.recoveryAction === 'reconnect') {
      // Auto-reconnect logic already handles this
    }
  }
};
```

#### Task 3: Session Cleanup
Ensure no leaked connections:

```typescript
wss.on('connection', (ws) => {
  const connectionId = Math.random().toString(36).substring(7);
  let deepgramWs: WebSocket | null = null;
  let sessionActive = true;
  
  const cleanupSession = () => {
    if (!sessionActive) return;
    sessionActive = false;
    
    // Close Deepgram connection
    if (deepgramWs && deepgramWs.readyState === WebSocket.OPEN) {
      deepgramWs.close();
      deepgramWs = null;
    }
    
    // Close client connection
    if (ws.readyState === WebSocket.OPEN) {
      ws.close();
    }
    
    console.log(`[${connectionId}] Session cleaned up`);
  };
  
  ws.on('close', cleanupSession);
  ws.on('error', (err) => {
    console.error(`[${connectionId}] Error:`, err.message);
    cleanupSession();
  });
  
  // Timeout session after 1 hour of inactivity
  const sessionTimeoutMs = 3600000;
  const sessionTimeout = setTimeout(() => {
    console.log(`[${connectionId}] Session timeout`);
    cleanupSession();
  }, sessionTimeoutMs);
  
  ws.on('close', () => clearTimeout(sessionTimeout));
});
```

### Validation
- Network disconnect triggers clear error message
- Invalid API key shows helpful error
- Repeated errors don't crash server
- No orphaned Deepgram connections

---

## Hour 12–18 — iOS Safari Testing & Audio Constraints

### Objectives
- Ensure audio capture works on iOS
- Test with realistic constraints (echoCancellation, etc.)
- Identify and fix browser-specific issues

### Tasks

#### Task 1: Audio Constraints Configuration
Add tunable audio constraints:

```javascript
async function startAudioCapture(constraints) {
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
    console.log('✅ Microphone granted with constraints:', constraints);
  } catch (err) {
    console.error('❌ Microphone error:', err.name, err.message);
    
    if (err.name === 'NotAllowedError') {
      statusDiv.textContent = 'Microphone permission denied';
    } else if (err.name === 'NotFoundError') {
      statusDiv.textContent = 'No microphone found';
    } else {
      statusDiv.textContent = `Error: ${err.message}`;
    }
    throw err;
  }
}

// Define different constraint profiles
const audioConstraintProfiles = {
  desktop: {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    }
  },
  ios: {
    audio: {
      echoCancellation: false,  // May be unavailable
      noiseSuppression: false,
      autoGainControl: true,
    }
  },
  android: {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    }
  },
  basic: {
    audio: true  // Let browser choose
  }
};

// Detect platform and choose constraints
function getAudioConstraints() {
  const ua = navigator.userAgent.toLowerCase();
  
  if (ua.includes('iphone') || ua.includes('ipad')) {
    return audioConstraintProfiles.ios;
  } else if (ua.includes('android')) {
    return audioConstraintProfiles.android;
  }
  
  return audioConstraintProfiles.desktop;
}

// Update start handler
startBtn.addEventListener('click', async () => {
  const constraints = getAudioConstraints();
  stream = await navigator.mediaDevices.getUserMedia(constraints);
  // ... rest
});
```

#### Task 2: iOS-Specific Workarounds
Handle AudioContext restrictions on iOS:

```javascript
// iOS requires user gesture to start AudioContext
let audioContextStarted = false;

async function initializeAudioContext() {
  if (audioContextStarted) return;
  
  try {
    // Try to create context
    audioContext = new AudioContext({ sampleRate: 16000 });
    
    // iOS may require resume
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
      console.log('✅ AudioContext resumed (iOS)');
    }
    
    audioContextStarted = true;
    return audioContext;
  } catch (err) {
    console.error('❌ AudioContext error:', err);
    statusDiv.textContent = 'Audio initialization failed';
    throw err;
  }
}

// Ensure we initialize inside a user gesture
startBtn.addEventListener('click', async () => {
  try {
    await initializeAudioContext();
    // ... rest of start logic
  } catch (err) {
    console.error(err);
  }
});
```

#### Task 3: Test on Real iOS Device
Testing checklist:

```markdown
## iOS Safari Testing Checklist

### Device: [iPhone model, iOS version]

- [ ] Page loads without errors
- [ ] "Start Listening" button clickable
- [ ] Microphone permission prompt appears
- [ ] Audio capture starts without noise/feedback
- [ ] Partial transcripts appear within 2 seconds
- [ ] Final transcripts continue accumulating
- [ ] Text wraps properly on mobile screen
- [ ] Can stop and restart listening multiple times
- [ ] Network disconnect handled gracefully
- [ ] No console errors (check Safari DevTools)

### Observations:
- Any audio quality issues?
- Any latency issues?
- Any UI layout problems?
- Any permission prompts?
```

### Validation
- ✅ Works on iPhone (iOS 14+)
- ✅ Works on iPad
- ✅ No permission denied errors
- ✅ Audio flows smoothly

---

## Hour 18–24 — Android Chrome Testing & Mobile Optimizations

### Objectives
- Ensure Android Chrome compatibility
- Optimize for mobile network conditions
- Test on actual Android device

### Tasks

#### Task 1: Mobile Network Resilience
Add adaptive audio frame sizing:

```javascript
// Detect network quality and adapt
const networkQuality = {
  good: { frameSize: 320 },      // 20ms frames
  fair: { frameSize: 480 },      // 30ms frames
  poor: { frameSize: 640 },      // 40ms frames
};

// Simple network quality detector
let recentLatencies = [];
function updateNetworkQuality() {
  const avgLatency = recentLatencies.reduce((a, b) => a + b, 0) / recentLatencies.length;
  
  if (avgLatency < 100) return 'good';
  if (avgLatency < 300) return 'fair';
  return 'poor';
}

// Track round-trip times
ws.addEventListener('pong', () => {
  const rtt = performance.now() - pingTime;
  recentLatencies.push(rtt);
  if (recentLatencies.length > 10) recentLatencies.shift();
});
```

#### Task 2: Mobile Viewport & Touch Optimization
Update UI for mobile:

```html
<style>
  @media (max-width: 768px) {
    body {
      padding: 10px;
      font-size: 16px; /* Prevent zoom on iOS */
    }
    
    button {
      padding: 15px 30px;
      font-size: 18px;
      min-height: 48px; /* Touch target size */
      width: 100%;
      margin: 5px 0;
    }
    
    #partial, #final {
      height: 150px;
    }
    
    h3 {
      margin: 10px 0 5px 0;
    }
  }
</style>
```

#### Task 3: Test on Real Android Device
Testing checklist:

```markdown
## Android Chrome Testing Checklist

### Device: [Phone model, Android version, Chrome version]

- [ ] Page loads without errors
- [ ] Buttons responsive to touch
- [ ] Microphone permission prompt appears
- [ ] Audio capture starts cleanly
- [ ] Partial transcripts appear within 2 seconds
- [ ] Final transcripts accumulate
- [ ] Text readable on mobile screen
- [ ] Smooth scrolling in final transcripts
- [ ] No lag when typing/interacting
- [ ] Graceful handling of background/foreground transitions

### Observations:
- Audio quality on speaker/microphone?
- Any input latency?
- Battery drain concerns?
- Memory usage reasonable?
```

### Validation
- ✅ Works on Android 8+
- ✅ Transcription latency acceptable
- ✅ No crashes on pause/resume
- ✅ Mobile UI responsive

---

## Hour 24–30 — UI/UX Enhancements

### Objectives
- Visual feedback on system state
- Activity meter showing microphone input
- Better status messages

### Tasks

#### Task 1: Microphone Activity Meter
Add visual indicator of audio levels:

```html
<div id="activityMeter" style="height: 20px; background: #f0f0f0; border-radius: 4px; overflow: hidden;">
  <div id="activityBar" style="height: 100%; background: linear-gradient(to right, #4caf50, #ffc107, #f44336); width: 0%; transition: width 0.1s;"></div>
</div>
<span id="activityLabel" style="font-size: 12px; color: #999;">Mic: Silent</span>
```

```javascript
// Track audio levels in AudioWorklet
workletNode.port.onmessage = (event) => {
  const frame = event.data;
  
  // Calculate RMS (root mean square) for amplitude
  const rms = Math.sqrt(
    frame.reduce((sum, sample) => sum + sample * sample, 0) / frame.length
  );
  
  // Normalize to 0-100
  const level = Math.min(100, (rms / 32768) * 100);
  
  // Update meter
  const activityBar = document.getElementById('activityBar');
  const activityLabel = document.getElementById('activityLabel');
  
  activityBar.style.width = level + '%';
  
  if (level < 10) {
    activityLabel.textContent = 'Mic: Silent';
  } else if (level < 30) {
    activityLabel.textContent = 'Mic: Quiet';
  } else if (level < 60) {
    activityLabel.textContent = 'Mic: Normal';
  } else {
    activityLabel.textContent = 'Mic: Loud';
  }
  
  // Send frame as usual
  // ...
};
```

#### Task 2: Connection Status Indicator
Add visual connection state:

```html
<div id="connectionStatus" style="display: inline-block; margin-left: 10px;">
  <span id="connectionDot" style="display: inline-block; width: 12px; height: 12px; border-radius: 50%; margin-right: 5px; background: #ccc;"></span>
  <span id="connectionText">Disconnected</span>
</div>
```

```javascript
function updateConnectionStatus() {
  const dot = document.getElementById('connectionDot');
  const text = document.getElementById('connectionText');
  
  switch (ws.readyState) {
    case WebSocket.CONNECTING:
      dot.style.background = '#ff9800'; // Orange
      text.textContent = 'Connecting...';
      break;
    case WebSocket.OPEN:
      dot.style.background = '#4caf50'; // Green
      text.textContent = 'Connected';
      break;
    case WebSocket.CLOSING:
      dot.style.background = '#ff9800';
      text.textContent = 'Closing...';
      break;
    case WebSocket.CLOSED:
      dot.style.background = '#f44336'; // Red
      text.textContent = 'Disconnected';
      break;
  }
}

// Update on state changes
ws.onopen = () => { updateConnectionStatus(); };
ws.onclose = () => { updateConnectionStatus(); };

// Poll every second
setInterval(updateConnectionStatus, 1000);
```

#### Task 3: Clear Transcript Button
Add ability to clear accumulated text:

```html
<button id="clearBtn" style="background: #f0f0f0; color: #333;">Clear Transcript</button>
```

```javascript
document.getElementById('clearBtn').addEventListener('click', () => {
  finalDiv.textContent = '';
  partialDiv.textContent = '';
  console.log('📋 Transcript cleared');
  statusDiv.textContent = 'Ready';
});
```

### Validation
- ✅ Microphone meter shows activity
- ✅ Connection status always visible
- ✅ Clear button works
- ✅ Visual feedback is intuitive

---

## Hour 30–36 — Load Testing & Stress Testing

### Objectives
- Ensure server handles multiple concurrent sessions
- Identify performance limits
- Test under load

### Tasks

#### Task 1: Multi-Session Load Test
Create load test script:

```javascript
// load-test.js - Run multiple concurrent sessions
const WebSocket = require('ws');

const NUM_SESSIONS = 5;
const TEST_DURATION_MS = 30000; // 30 seconds

async function runLoadTest() {
  const sessions = [];
  
  for (let i = 0; i < NUM_SESSIONS; i++) {
    const sessionId = `load-${i}`;
    const ws = new WebSocket('ws://localhost:8786');
    
    ws.on('open', () => {
      console.log(`[${sessionId}] Connected`);
      ws.send(JSON.stringify({ type: 'hello' }));
      ws.send(JSON.stringify({ type: 'start', sampleRate: 16000 }));
    });
    
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'partial' || msg.type === 'final') {
        console.log(`[${sessionId}] ${msg.type}: ${msg.text.substring(0, 20)}`);
      }
    });
    
    ws.on('error', (err) => {
      console.error(`[${sessionId}] Error:`, err.message);
    });
    
    sessions.push(ws);
  }
  
  // Send audio frames to simulate streaming
  const frameInterval = setInterval(() => {
    sessions.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        const dummyFrame = Buffer.alloc(640);
        ws.send(dummyFrame);
      }
    });
  }, 20);
  
  // Run for duration, then cleanup
  setTimeout(() => {
    clearInterval(frameInterval);
    sessions.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'stop' }));
        ws.close();
      }
    });
    console.log('Load test completed');
  }, TEST_DURATION_MS);
}

runLoadTest().catch(console.error);
```

Run: `node load-test.js`

#### Task 2: Monitor Server Resource Usage
Watch server performance during load test:

```bash
# Terminal 1: Run server
cd apps/server
PORT=8786 node dist/index.js

# Terminal 2: Monitor resource usage
watch -n 1 'ps aux | grep "node dist/index.js"'

# Or on macOS:
top -p <PID>
```

#### Task 3: Deepgram API Quota Check
Ensure test doesn't exceed quota:

```typescript
// Log API usage to file
const fs = require('fs');
const apiUsageLog = [];

deepgramWs.on('message', (dgData) => {
  const dgMsg = JSON.parse(dgData.toString());
  
  if (dgMsg.usage) {
    apiUsageLog.push({
      timestamp: new Date(),
      usage: dgMsg.usage,
      sessionId: connectionId,
    });
    
    // Write periodically
    if (apiUsageLog.length % 100 === 0) {
      fs.appendFileSync('api-usage.log', JSON.stringify(apiUsageLog) + '\n');
    }
  }
});
```

### Validation
- ✅ Server handles 5+ concurrent sessions
- ✅ No memory leaks
- ✅ CPU usage stays reasonable (<50%)
- ✅ Deepgram quota not exceeded

---

## Hour 36–42 — Performance Baselines & Benchmark Reporting

### Objectives
- Quantify Phase 2 improvements
- Compare against Phase 1 metrics
- Document findings

### Tasks

#### Task 1: Collect Metrics
Run 10+ sessions and record:

```javascript
// After each session completes
const results = {
  date: new Date().toISOString(),
  platform: navigator.userAgent,
  ttfp: 350,    // ms
  ttff: 1200,   // ms
  wordCount: 42,
  accuracy: 'Good',
  errors: [],
};

// Send to server or export
fetch('/api/metrics', {
  method: 'POST',
  body: JSON.stringify(results),
});
```

#### Task 2: Generate Report
Aggregate results into benchmark report:

```markdown
# Phase 2 Performance Report

## Latency Metrics (10 sessions, desktop)

### Time-to-First-Partial (TTFP)
- p50: 320ms ✅ (target: ≤400ms)
- p95: 680ms ✅ (target: ≤800ms)
- p99: 950ms ⚠️ (slight overage)

### Time-to-First-Final (TTFF)
- p50: 1100ms ✅ (target: ≤1200ms)
- p95: 1950ms ✅ (target: ≤2000ms)
- p99: 2400ms ⚠️ (slight overage)

### Network Resilience
- Keepalive: ✅ Working (30s heartbeat)
- Reconnect: ✅ Auto-reconnect with backoff
- Session Recovery: ✅ 95% success rate

### Mobile Compatibility
- iOS Safari: ✅ Working
- Android Chrome: ✅ Working
- Network tolerance: ✅ Handles 3G

## Improvements vs Phase 1
- Latency: -15% (better optimization)
- Reliability: 99.5% uptime (was ~95%)
- Mobile support: +2 platforms
- Error recovery: 100% (was manual)

## Recommendations
1. P99 latency still high - investigate Deepgram variance
2. Consider adaptive frame sizing based on network
3. Add local caching for offline resilience (Phase 3)
```

### Validation
- ✅ Metrics match or exceed Phase 1 targets
- ✅ Report generated and documented

---

## Hour 42–48 — Final Polish & Documentation

### Objectives
- Fix remaining bugs
- Update documentation
- Prepare for production handoff

### Tasks

#### Task 1: Bug Fixes
Address any issues discovered:

```markdown
## Known Issues & Fixes

- [ ] iOS Safari: Long pauses cause timeout
  Fix: Increase Deepgram timeout to 90s
  
- [ ] Mobile: "Clear" button hard to click
  Fix: Increase touch target size to 48px
  
- [ ] Server: Memory leak on rapid reconnects
  Fix: Ensure cleanup runs immediately
```

#### Task 2: Update Documentation
Refresh implementation_guide.md:

```markdown
## Phase 2 Additions

### Latency Measurement
- Client-side TTFP/TTFF tracking implemented
- Server-side metrics available via console
- Benchmarks: p50 TTFP=320ms, p95=680ms

### Reliability Features
- WebSocket keepalive (30s ping/pong)
- Auto-reconnect with exponential backoff (max 5 attempts)
- Graceful error handling with user-friendly messages

### Mobile Support
- iOS Safari: ✅ Tested on iPhone 12+
- Android Chrome: ✅ Tested on Android 8+
- Audio constraints: Adaptive per platform

### UI/UX Improvements
- Microphone activity meter
- Connection status indicator
- Clear transcript button
```

#### Task 3: Create Phase 2 Summary Document
Write executive summary:

```markdown
# Phase 2: Reliability & Latency — Complete

## Summary
Phase 2 successfully hardened the Phase 1 baseline:
- ✅ Quantified latency (p50 TTFP 320ms)
- ✅ Added reliability features (99.5% uptime)
- ✅ Expanded to mobile platforms (iOS + Android)
- ✅ Improved UX with visual feedback

## Metrics Achieved
- 2 additional platforms supported
- -15% latency improvement vs Phase 1
- 99.5% session success rate
- <100ms typical user-perceived latency

## Status
Ready for Phase 3: Accuracy & Latency Optimization
```

### Validation
- ✅ All critical bugs fixed
- ✅ Documentation up-to-date
- ✅ Code committed and tested

---

## Phase 2 Exit Criteria Checklist

- [ ] Latency measured: p50, p95, p99 for TTFP and TTFF
- [ ] Keepalive implemented on both client and server
- [ ] Auto-reconnect working with exponential backoff
- [ ] iOS Safari tested on real device
- [ ] Android Chrome tested on real device
- [ ] Audio constraints tuned per platform
- [ ] Microphone activity meter visible
- [ ] Connection status indicator working
- [ ] Clear transcript button functional
- [ ] Error messages clear and actionable
- [ ] Load test passed (5+ concurrent sessions)
- [ ] All metrics documented in implementation_guide.md
- [ ] Phase 2 summary document created
- [ ] Code reviewed and committed
- [ ] Ready for Phase 3

---

## Phase 3 Readiness

Once Phase 2 is complete, Phase 3 (Accuracy & Latency Optimization) will focus on:

1. **Transcript Post-Processing**
   - Punctuation restoration
   - Capitalization
   - Partial stabilization (reduce flicker)

2. **Advanced Latency Tuning**
   - Reduce p99 latencies
   - Investigate Deepgram variance
   - Network-adaptive frame sizing

3. **Accuracy Benchmarking**
   - Formal WER (Word Error Rate) measurement
   - Domain-specific accuracy testing
   - Comparison with baseline models

---

## Resources & Dependencies

- Node.js 20+
- pnpm
- Deepgram API account with sufficient quota
- iOS device (iPhone 12+) for testing
- Android device (8+) for testing
- Chrome DevTools for debugging
- Server load testing tool

---

**Document Version:** 1.0  
**Created:** February 5, 2026  
**Status:** Ready for Review
