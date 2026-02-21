/* Minimal WebSocket flow test for Heimdall server. */
const WebSocket = require('ws');

const host = process.env.WS_HOST || 'localhost';
const port = process.env.WS_PORT || '8788';
const url = `ws://${host}:${port}`;

const startStreaming = process.argv.includes('--start');
const durationMs = Number(process.env.WS_DURATION_MS || 1500);

const ws = new WebSocket(url);

ws.on('open', () => {
  console.log(`Connected to ${url}`);
  ws.send(JSON.stringify({ type: 'hello' }));

  if (!startStreaming) {
    setTimeout(() => ws.close(), 200);
    return;
  }

  ws.send(JSON.stringify({ type: 'start', sampleRate: 16000 }));

  const frame = Buffer.alloc(320 * 2); // 20ms @ 16kHz, 16-bit mono
  const interval = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(frame);
    }
  }, 20);

  setTimeout(() => {
    clearInterval(interval);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'stop' }));
    }
    setTimeout(() => ws.close(), 200);
  }, durationMs);
});

ws.on('message', (data) => {
  try {
    const msg = JSON.parse(data.toString());
    console.log('Message:', msg.type);
  } catch {
    console.log('Message: (non-JSON)', data.toString());
  }
});

ws.on('close', () => {
  console.log('Closed');
  process.exit(0);
});

ws.on('error', (err) => {
  console.error('WebSocket error:', err.message);
  process.exit(1);
});
