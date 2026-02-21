"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const ws_1 = require("ws");
const PORT = process.env.PORT || 8788;
const DEEPGRAM_API_KEY = process.env.DEEPGRAM_API_KEY;
if (!DEEPGRAM_API_KEY) {
    console.error('DEEPGRAM_API_KEY not set');
    process.exit(1);
}
const wss = new ws_1.WebSocketServer({ port: Number(PORT) });
console.log(`WebSocket server listening on port ${PORT}`);
wss.on('connection', (ws) => {
    const connectionId = Math.random().toString(36).substring(7);
    console.log(`[${connectionId}] New connection established`);
    let deepgramWs = null;
    let pingInterval = null;
    // Phase 2: Server-side latency metrics
    const sessionMetrics = {
        sessionStartTime: null, // Set on "start" message, not connection
        firstAudioFrameTime: null,
        firstDeepgramResultTime: null,
        audioFrameCount: 0,
        deepgramResultCount: 0,
    };
    // Phase 2.1: Keep-alive ping/pong (ping every 30 seconds)
    const startPingInterval = () => {
        if (pingInterval)
            clearInterval(pingInterval);
        pingInterval = setInterval(() => {
            if (ws.readyState === ws_1.WebSocket.OPEN) {
                ws.ping();
            }
            else {
                if (pingInterval)
                    clearInterval(pingInterval);
            }
        }, 30000); // 30 second heartbeat
    };
    startPingInterval();
    ws.on('pong', () => {
        console.log(`[${connectionId}] Received pong`);
    });
    ws.on('message', (data) => {
        try {
            // Try to parse as JSON string first
            let isJson = false;
            let msg = null;
            if (typeof data === 'string') {
                try {
                    msg = JSON.parse(data);
                    isJson = true;
                }
                catch (e) {
                    // Not JSON string
                }
            }
            else if (Buffer.isBuffer(data)) {
                // Try to decode Buffer as string and parse as JSON
                try {
                    const str = data.toString('utf-8');
                    msg = JSON.parse(str);
                    isJson = true;
                }
                catch (e) {
                    // Not JSON, treat as binary
                }
            }
            if (isJson && msg) {
                // JSON control messages
                console.log(`[${connectionId}] Received JSON:`, msg.type);
                switch (msg.type) {
                    case 'hello':
                        console.log(`[${connectionId}] Sending hello response`);
                        ws.send(JSON.stringify({ type: 'status', message: 'Hello from server' }));
                        break;
                    case 'start':
                        console.log(`[${connectionId}] Starting Deepgram connection...`);
                        // Phase 2: Initialize session metrics when "start" is received
                        sessionMetrics.sessionStartTime = Date.now();
                        // Open Deepgram WS
                        deepgramWs = new ws_1.WebSocket('wss://api.deepgram.com/v1/listen?encoding=linear16&sample_rate=16000&channels=1&model=nova-2&interim_results=true', {
                            headers: {
                                'Authorization': `Token ${DEEPGRAM_API_KEY}`
                            }
                        });
                        deepgramWs.on('open', () => {
                            console.log(`[${connectionId}] Deepgram WS OPEN`);
                            ws.send(JSON.stringify({ type: 'status', message: 'Streaming started' }));
                        });
                        deepgramWs.on('message', (dgData) => {
                            try {
                                const dgMsg = JSON.parse(dgData.toString());
                                if (dgMsg.type === 'Results') {
                                    const transcript = dgMsg.channel?.alternatives?.[0]?.transcript || '';
                                    if (transcript) {
                                        // Phase 2: Track first result time (only if session is active)
                                        if (!sessionMetrics.firstDeepgramResultTime && sessionMetrics.sessionStartTime) {
                                            sessionMetrics.firstDeepgramResultTime = Date.now();
                                            const serverLatency = sessionMetrics.firstDeepgramResultTime - sessionMetrics.sessionStartTime;
                                            console.log(`[${connectionId}] ⏱️ Server: First result in ${serverLatency}ms`);
                                        }
                                        if (sessionMetrics.sessionStartTime) {
                                            sessionMetrics.deepgramResultCount++;
                                        }
                                        if (dgMsg.is_final) {
                                            console.log(`[${connectionId}] Final: ${transcript}`);
                                            ws.send(JSON.stringify({ type: 'final', text: transcript }));
                                        }
                                        else {
                                            console.log(`[${connectionId}] Partial: ${transcript}`);
                                            ws.send(JSON.stringify({ type: 'partial', text: transcript }));
                                        }
                                    }
                                }
                            }
                            catch (parseErr) {
                                console.error(`[${connectionId}] Error parsing Deepgram message:`, parseErr);
                            }
                        });
                        deepgramWs.on('error', (err) => {
                            console.error(`[${connectionId}] Deepgram error:`, err.message);
                            ws.send(JSON.stringify({
                                type: 'error',
                                message: 'Speech recognition service temporarily unavailable. Please try again.'
                            }));
                            // Attempt to gracefully close the connection
                            if (deepgramWs && deepgramWs.readyState === ws_1.WebSocket.OPEN) {
                                deepgramWs.close();
                            }
                        });
                        deepgramWs.on('close', () => {
                            console.log(`[${connectionId}] Deepgram WS closed`);
                        });
                        break;
                    case 'stop':
                        console.log(`[${connectionId}] Stopping Deepgram`);
                        // Phase 2: Log session summary
                        console.log(`[${connectionId}] Session summary - Audio frames: ${sessionMetrics.audioFrameCount}, Deepgram results: ${sessionMetrics.deepgramResultCount}`);
                        if (deepgramWs) {
                            deepgramWs.close();
                            deepgramWs = null;
                        }
                        ws.send(JSON.stringify({ type: 'status', message: 'Streaming stopped' }));
                        break;
                    default:
                        console.log(`[${connectionId}] Unknown message type:`, msg.type);
                        ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
                }
            }
            else {
                // Binary audio frames
                if (Buffer.isBuffer(data)) {
                    // Phase 2: Track first audio frame (only after session started)
                    if (!sessionMetrics.firstAudioFrameTime && sessionMetrics.sessionStartTime) {
                        sessionMetrics.firstAudioFrameTime = Date.now();
                        const timeToFirstFrame = sessionMetrics.firstAudioFrameTime - sessionMetrics.sessionStartTime;
                        console.log(`[${connectionId}] ⏱️ Server: First audio frame in ${timeToFirstFrame}ms`);
                    }
                    if (sessionMetrics.sessionStartTime) {
                        sessionMetrics.audioFrameCount++;
                    }
                    // Log every 100th frame to avoid spam
                    if (Math.random() < 0.01) {
                        console.log(`[${connectionId}] Binary frame ${data.length} bytes (frame count: ${sessionMetrics.audioFrameCount})`);
                    }
                    if (deepgramWs && deepgramWs.readyState === ws_1.WebSocket.OPEN) {
                        deepgramWs.send(data);
                    }
                }
            }
        }
        catch (err) {
            console.error(`[${connectionId}] Error processing message:`, err);
            try {
                ws.send(JSON.stringify({
                    type: 'error',
                    message: 'Internal server error processing message'
                }));
            }
            catch (e) {
                console.error(`[${connectionId}] Failed to send error message:`, e);
            }
        }
    });
    ws.on('close', () => {
        console.log(`[${connectionId}] Connection closed`);
        // Cleanup ping interval
        if (pingInterval) {
            clearInterval(pingInterval);
        }
        if (deepgramWs) {
            deepgramWs.close();
        }
    });
    ws.on('error', (err) => {
        console.error(`[${connectionId}] WebSocket error:`, err);
    });
});
