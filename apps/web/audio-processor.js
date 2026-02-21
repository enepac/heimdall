class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = [];
    this.frameSize = 320; // ~20ms at 16kHz
  }

  process(inputs) {
    const input = inputs[0];
    if (input.length > 0) {
      const channelData = input[0]; // mono
      for (let i = 0; i < channelData.length; i++) {
        // Convert Float32 to Int16 PCM
        const sample = Math.max(-1, Math.min(1, channelData[i]));
        const pcm = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        this.buffer.push(pcm & 0xFFFF);
      }
      while (this.buffer.length >= this.frameSize) {
        const frame = this.buffer.splice(0, this.frameSize);
        // Send frame to main thread
        this.port.postMessage(frame);
      }
    }
    return true;
  }
}

registerProcessor('audio-processor', AudioProcessor);