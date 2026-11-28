/**
 * Pure PCM 16-bit little-endian audio conversion utilities for Gemini Live API.
 * Input microphone audio: 16kHz mono signed 16-bit little-endian PCM.
 * Output model audio: 24kHz mono signed 16-bit little-endian PCM.
 */

export const LIVE_INPUT_SAMPLE_RATE = 16000;
export const LIVE_OUTPUT_SAMPLE_RATE = 24000;

/**
 * Converts normalized Float32 audio samples [-1.0, 1.0] into 16-bit little-endian PCM bytes.
 */
export function float32ToPcm16Bytes(samples: Float32Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  return bytes;
}

/**
 * Converts 16-bit little-endian PCM bytes into normalized Float32 audio samples [-1.0, 1.0].
 */
export function pcm16BytesToFloat32(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const output = new Float32Array(new ArrayBuffer(sampleCount * 4));
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    output[i] = int16 < 0 ? int16 / 0x8000 : int16 / 0x7fff;
  }
  return output;
}

/**
 * Encodes raw bytes to Base64 in both browser and Node.js runtimes.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Decodes Base64 string to raw bytes in both browser and Node.js runtimes.
 */
export function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function float32ToPcm16Base64(samples: Float32Array): string {
  return bytesToBase64(float32ToPcm16Bytes(samples));
}

export function base64ToPcm16Float32(base64: string): Float32Array<ArrayBuffer> {
  return pcm16BytesToFloat32(base64ToBytes(base64));
}

/**
 * Computes playback duration in seconds for a PCM 16-bit mono chunk.
 */
export function pcm16DurationSeconds(byteLength: number, sampleRate: number): number {
  if (sampleRate <= 0 || byteLength <= 0) return 0;
  return Math.floor(byteLength / 2) / sampleRate;
}

/**
 * Computes root-mean-square energy [0..1] for simple static-style audio meter bars.
 */
export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length));
}
