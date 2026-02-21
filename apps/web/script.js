console.log('🚀 Heimdall client loaded (v6 - Phase 2: Latency instrumentation)');

const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const statusDiv = document.getElementById('status');
const partialDiv = document.getElementById('partial');
const finalDiv = document.getElementById('final');

let ws;
let audioContext;
let stream;
let workletNode;
let audioFrameCount = 0;

// Phase 2.1: Auto-reconnection state
let reconnectAttempts = 0;
let maxReconnectAttempts = 5;
let reconnectDelay = 1000; // Start at 1 second
let reconnectTimer = null;

// Phase 2.3: iOS/Android detection
function getDeviceInfo() {
  const ua = navigator.userAgent.toLowerCase();
  return {
    isIOS: /iphone|ipad|ipod/.test(ua),
    isAndroid: /android/.test(ua),
    isSafari: /safari/.test(ua) && !/chrome/.test(ua),
    isChrome: /chrome/.test(ua),
    isFirefox: /firefox/.test(ua),
  };
}

const device = getDeviceInfo();
console.log(`Device: iOS=${device.isIOS}, Android=${device.isAndroid}, Safari=${device.isSafari}, Chrome=${device.isChrome}`);

// Phase 2.2: Structured error handling
const ErrorTypes = {
  AUDIO: 'AudioError',
  NETWORK: 'NetworkError',
  DEEPGRAM: 'DeepgramError',
  UNKNOWN: 'UnknownError'
};

function logError(type, message, details = {}) {
  const timestamp = new Date().toISOString();
  console.error(`[${timestamp}] ${type}: ${message}`, details);
}

function displayUserError(message) {
  statusDiv.textContent = `⚠️ ${message}`;
  const metricsDiv = document.getElementById('metrics');
  if (metricsDiv) {
    metricsDiv.textContent = `Error: ${message}`;
    metricsDiv.style.display = 'block';
  }
}
const latencyMetrics = {
  recordStartTime: null,
  firstPartialTime: null,
  firstFinalTime: null,
  sessionCount: 0,
  sessions: [],
  
  recordSession(data) {
    this.sessions.push({
      timestamp: new Date(),
      ttfp: data.ttfp,
      ttff: data.ttff,
      partialCount: data.partialCount,
      finalCount: data.finalCount,
    });
    console.log(`📊 Session ${this.sessions.length} recorded: TTFP=${data.ttfp}ms, TTFF=${data.ttff}ms`);
  },
  
  getSummary() {
    if (this.sessions.length === 0) return null;
    
    const ttfps = this.sessions
      .map(s => s.ttfp)
      .filter((v) => typeof v === 'number')
      .sort((a, b) => a - b);
    const ttffs = this.sessions
      .map(s => s.ttff)
      .filter((v) => typeof v === 'number')
      .sort((a, b) => a - b);
    
    const percentile = (arr, p) => arr[Math.floor(arr.length * p)];
    
    return {
      sessionCount: this.sessions.length,
      ttfp: {
        p50: ttfps.length ? percentile(ttfps, 0.5) : null,
        p95: ttfps.length ? percentile(ttfps, 0.95) : null,
        p99: ttfps.length ? percentile(ttfps, 0.99) : null,
        min: ttfps.length ? ttfps[0] : null,
        max: ttfps.length ? ttfps[ttfps.length - 1] : null,
      },
      ttff: {
        p50: ttffs.length ? percentile(ttffs, 0.5) : null,
        p95: ttffs.length ? percentile(ttffs, 0.95) : null,
        p99: ttffs.length ? percentile(ttffs, 0.99) : null,
        min: ttffs.length ? ttffs[0] : null,
        max: ttffs.length ? ttffs[ttffs.length - 1] : null,
      },
    };
  }
};

// Make metrics accessible from console
window.latencyMetrics = latencyMetrics;

const urlParams = new URLSearchParams(window.location.search);
const wsHostOverride = urlParams.get('wsHost');
const wsPortOverride = urlParams.get('wsPort');
const wsProtocolOverride = urlParams.get('wsProtocol');

function connectWS() {
  // Use the same host as the page was loaded from
  const wsHost = wsHostOverride || window.location.hostname;
  const wsPort = wsPortOverride || (window.location.protocol === 'https:' && window.location.port === '' ? '443' : 8788);
  const wsProtocol = wsProtocolOverride || (window.location.protocol === 'https:' ? 'wss' : 'ws');
  const wsUrl = `${wsProtocol}://${wsHost}:${wsPort}`;
  console.log(`Connecting to WebSocket: ${wsUrl}`);
  ws = new WebSocket(wsUrl);
  ws.onopen = () => {
    console.log('WS connected, readyState:', ws.readyState);
    statusDiv.textContent = 'Connected to server';
    // Phase 2.1: Reset reconnection state on successful connection
    reconnectAttempts = 0;
    reconnectDelay = 1000;
  };
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    console.log('Received:', msg);
    if (msg.type === 'status') {
      statusDiv.textContent = msg.message;
    } else if (msg.type === 'partial') {
      // Display partial in the live area
      console.log('Partial transcript:', msg.text);
      partialDiv.textContent = msg.text;
      
      // Phase 2: Track time-to-first-partial
      if (!latencyMetrics.firstPartialTime && latencyMetrics.recordStartTime) {
        latencyMetrics.firstPartialTime = performance.now();
        const ttfp = latencyMetrics.firstPartialTime - latencyMetrics.recordStartTime;
        console.log(`⏱️ Time-to-First-Partial: ${ttfp.toFixed(0)}ms`);
        console.log(`   (from "start" message send to first Deepgram partial)`);
        
        // Display in UI
        const metricsDiv = document.getElementById('metrics');
        if (metricsDiv) {
          metricsDiv.textContent = `TTFP: ${ttfp.toFixed(0)}ms`;
          metricsDiv.style.display = 'block';
        }
      }
    } else if (msg.type === 'final') {
      // Append final to the continuous transcript
      console.log('Final transcript:', msg.text);
      
      // Phase 2: Track time-to-first-final
      if (!latencyMetrics.firstFinalTime && latencyMetrics.recordStartTime) {
        latencyMetrics.firstFinalTime = performance.now();
        const ttff = latencyMetrics.firstFinalTime - latencyMetrics.recordStartTime;
        console.log(`⏱️ Time-to-First-Final: ${ttff.toFixed(0)}ms`);
        
        // Display in UI
        const metricsDiv = document.getElementById('metrics');
        if (metricsDiv) {
          metricsDiv.textContent = `TTFP: ${(latencyMetrics.firstPartialTime - latencyMetrics.recordStartTime).toFixed(0)}ms | TTFF: ${ttff.toFixed(0)}ms`;
        }
      }
      
      // Add a space before the text and append to existing content
      const currentText = finalDiv.textContent;
      if (currentText) {
        finalDiv.textContent = currentText + ' ' + msg.text;
      } else {
        finalDiv.textContent = msg.text;
      }
      // Auto-scroll to bottom
      finalDiv.scrollTop = finalDiv.scrollHeight;
      // Clear the partial display
      partialDiv.textContent = '';
    } else if (msg.type === 'error') {
      console.error('Server error:', msg.message);
      logError(ErrorTypes.DEEPGRAM, 'Server error', { message: msg.message });
      displayUserError('Transcription error: ' + msg.message);
    }
  };
  ws.onerror = (event) => {
    console.error('WebSocket error:', event);
    logError(ErrorTypes.NETWORK, 'WebSocket connection error', { event });
    displayUserError('Connection error - please wait for automatic reconnection');
  };
  ws.onclose = () => {
    console.log('WS closed');
    logError(ErrorTypes.NETWORK, 'WebSocket closed');
    displayUserError('Disconnected - attempting to reconnect...');
    // Phase 2.1: Auto-reconnect with exponential backoff
    attemptReconnect();
  };
}

// Phase 2.1: Attempt to reconnect with exponential backoff
function attemptReconnect() {
  if (reconnectAttempts < maxReconnectAttempts) {
    reconnectAttempts++;
    console.log(`Reconnection attempt ${reconnectAttempts}/${maxReconnectAttempts} in ${reconnectDelay}ms`);
    statusDiv.textContent = `Reconnecting... (${reconnectAttempts}/${maxReconnectAttempts})`;
    
    reconnectTimer = setTimeout(() => {
      connectWS();
      // Exponential backoff: 1s → 2s → 4s → 8s
      reconnectDelay = Math.min(reconnectDelay * 2, 8000);
    }, reconnectDelay);
  } else {
    console.error('Max reconnection attempts reached');
    statusDiv.textContent = 'Failed to reconnect - please refresh the page';
  }
}

console.log('🔌 Calling connectWS...');
connectWS();
console.log('✅ connectWS() called, ws object:', typeof ws);

startBtn.addEventListener('click', async () => {
  try {
    // Reset metrics (but don't start timing yet - wait until Deepgram is actually ready)
    latencyMetrics.recordStartTime = null;
    latencyMetrics.firstPartialTime = null;
    latencyMetrics.firstFinalTime = null;
    audioFrameCount = 0;
    
    // Phase 2.3: Prevent iOS screen lock during recording
    if (device.isIOS && 'wakeLock' in navigator) {
      try {
        const wakeLock = await navigator.wakeLock.request('screen');
        console.log('iOS: Wake lock acquired');
        // Note: Wake lock is automatically released when page is hidden or user closes it
      } catch (err) {
        console.warn('Wake lock not available:', err);
      }
    }
    
    statusDiv.textContent = 'Requesting microphone...';
    // Phase 2.3: iOS audio constraints
    const audioConstraints = device.isIOS 
      ? { audio: { echoCancellation: true, noiseSuppression: true } }
      : { audio: true };
    stream = await navigator.mediaDevices.getUserMedia(audioConstraints);
    console.log('Microphone granted');
    
    statusDiv.textContent = 'Initializing audio context...';
    audioContext = new AudioContext({ sampleRate: 16000 });
    
    // Phase 2.3: iOS requires AudioContext.resume() after user gesture
    if (device.isIOS && audioContext.state === 'suspended') {
      console.log('iOS: Resuming suspended AudioContext...');
      await audioContext.resume();
      console.log('iOS: AudioContext resumed, state:', audioContext.state);
    }
    
    // Phase 2.3: iOS fallback - use ScriptProcessorNode instead of AudioWorklet
    const source = audioContext.createMediaStreamSource(stream);
    
    if (device.isIOS || typeof audioContext.audioWorklet === 'undefined') {
      console.log('iOS or AudioWorklet not supported - using ScriptProcessorNode fallback');
      statusDiv.textContent = 'Setting up audio (iOS mode)...';
      // Use deprecated ScriptProcessorNode for iOS compatibility
      const scriptNode = audioContext.createScriptProcessor(4096, 1, 1);
      
      scriptNode.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        const buffer = new ArrayBuffer(input.length * 2);
        const view = new DataView(buffer);
        
        // Convert Float32 to Int16 PCM
        for (let i = 0; i < input.length; i++) {
          const sample = Math.max(-1, Math.min(1, input[i]));
          const pcm = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
          view.setInt16(i * 2, pcm, true);
        }
        
        audioFrameCount++;
        if (audioFrameCount % 3 === 0) {
          console.log(`Audio frames sent: ${audioFrameCount}`);
          statusDiv.textContent = `🎤 Listening... (${audioFrameCount} frames)`;
        }
        
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(buffer);
        } else {
          console.warn('WebSocket not open, frame dropped. State:', ws.readyState);
        }
      };
      
      source.connect(scriptNode);
      scriptNode.connect(audioContext.destination);
    } else {
      // Use AudioWorklet for desktop browsers
      console.log('Loading audio worklet...');
      statusDiv.textContent = 'Loading audio worklet...';
      await audioContext.audioWorklet.addModule('audio-processor.js');
      console.log('AudioWorklet loaded');
      
      workletNode = new AudioWorkletNode(audioContext, 'audio-processor');
      audioFrameCount = 0;
      
      workletNode.port.onmessage = (event) => {
        const frame = event.data; // Int16 array
        audioFrameCount++;
        
        // Show activity every 10 frames (~100ms at 16kHz, ~20ms per frame)
        if (audioFrameCount % 10 === 0) {
          console.log(`Audio frames sent: ${audioFrameCount}`);
          statusDiv.textContent = `🎤 Listening... (${audioFrameCount} frames)`;
        }
        
        // Convert to binary
        const buffer = new ArrayBuffer(frame.length * 2);
        const view = new DataView(buffer);
        for (let i = 0; i < frame.length; i++) {
          view.setInt16(i * 2, frame[i], true);
        }
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(buffer);
        } else {
          console.warn('WebSocket not open, frame dropped. State:', ws.readyState);
        }
      };
      
      source.connect(workletNode);
      workletNode.connect(audioContext.destination);
    }

    // Send start - ONLY if WS is already open
    if (ws.readyState === WebSocket.OPEN) {
      console.log('WS is OPEN, sending hello and start');
      // Phase 2: START timing NOW - right when we actually send the start message to Deepgram
      latencyMetrics.recordStartTime = performance.now();
      statusDiv.textContent = 'Starting transcription...';
      ws.send(JSON.stringify({ type: 'hello' }));
      ws.send(JSON.stringify({ type: 'start', sampleRate: 16000 }));
    } else {
      console.warn('WS not ready. State:', ws.readyState);
      statusDiv.textContent = 'Waiting for server connection...';
      // Wait for WS to open without overwriting the existing handler
      const handleOpen = () => {
        console.log('WS just opened, sending hello and start');
        // Phase 2: START timing NOW - right when we actually send the start message to Deepgram
        latencyMetrics.recordStartTime = performance.now();
        statusDiv.textContent = 'Starting transcription...';
        ws.send(JSON.stringify({ type: 'hello' }));
        ws.send(JSON.stringify({ type: 'start', sampleRate: 16000 }));
        ws.removeEventListener('open', handleOpen);
      };
      ws.addEventListener('open', handleOpen);
    }

    startBtn.disabled = true;
    stopBtn.disabled = false;
  } catch (err) {
    console.error('Error starting audio:', err);
    logError(ErrorTypes.AUDIO, 'Failed to start recording', { error: err.message });
    
    // Determine error type and show appropriate message
    let userMessage = 'Error starting recording';
    if (err.name === 'NotAllowedError') {
      userMessage = device.isIOS 
        ? 'Microphone access denied - enable in Settings > Safari > Microphone'
        : 'Microphone permission denied - please allow access';
    } else if (err.name === 'NotFoundError') {
      userMessage = 'No microphone found - please check your device';
    } else if (err.name === 'NotReadableError') {
      userMessage = 'Microphone is in use by another application';
    } else if (err instanceof TypeError) {
      userMessage = device.isIOS
        ? 'Audio API error - please try again or refresh the page'
        : 'Audio API not supported in this browser';
    } else if (err.name === 'SecurityError') {
      userMessage = device.isIOS
        ? 'HTTPS required on iOS - unable to access microphone'
        : 'Secure context required - please use HTTPS';
    }
    
    displayUserError(userMessage);
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }
});

stopBtn.addEventListener('click', () => {
  try {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }
    if (audioContext) {
      audioContext.close();
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'stop' }));
    }
    
    // Phase 2: Record session metrics
    if (latencyMetrics.recordStartTime && latencyMetrics.firstFinalTime) {
      latencyMetrics.recordSession({
        ttfp: latencyMetrics.firstPartialTime ? latencyMetrics.firstPartialTime - latencyMetrics.recordStartTime : null,
        ttff: latencyMetrics.firstFinalTime - latencyMetrics.recordStartTime,
        partialCount: Math.floor(audioFrameCount / 16),
        finalCount: (finalDiv.textContent.match(/\./g) || []).length,
      });
    }
    
    partialDiv.textContent = '';
    startBtn.disabled = false;
    stopBtn.disabled = true;
    statusDiv.textContent = 'Stopped';
  } catch (err) {
    logError(ErrorTypes.AUDIO, 'Error stopping recording', { error: err.message });
    displayUserError('Error stopping recording - state may be inconsistent');
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }
});
