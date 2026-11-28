import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_INPUT_SAMPLE_RATE,
  LIVE_OUTPUT_SAMPLE_RATE,
  base64ToPcm16Float32,
  computeRmsLevel,
  float32ToPcm16Base64,
  float32ToPcm16Bytes,
  pcm16DurationSeconds,
} from './pcmAudio';

test('float32ToPcm16Base64 round-trips signed samples accurately', () => {
  const input = new Float32Array([-1.0, -0.5, 0, 0.5, 1.0]);
  const b64 = float32ToPcm16Base64(input);
  const decoded = base64ToPcm16Float32(b64);

  assert.equal(decoded.length, input.length);
  for (let i = 0; i < input.length; i++) {
    assert.ok(
      Math.abs(decoded[i] - input[i]) < 0.001,
      `sample ${i}: expected ${input[i]}, got ${decoded[i]}`
    );
  }
});

test('float32ToPcm16Bytes clamps out-of-range samples safely', () => {
  const bytes = float32ToPcm16Bytes(new Float32Array([2.5, -3.2]));
  const view = new DataView(bytes.buffer);
  assert.equal(view.getInt16(0, true), 0x7fff);
  assert.equal(view.getInt16(2, true), -0x8000);
});

test('pcm16DurationSeconds and computeRmsLevel compute exact values', () => {
  // 16000 samples * 2 bytes = 32000 bytes => 1.0s at 16kHz
  assert.equal(pcm16DurationSeconds(32000, LIVE_INPUT_SAMPLE_RATE), 1);
  // 48000 bytes at 24kHz => 1.0s
  assert.equal(pcm16DurationSeconds(48000, LIVE_OUTPUT_SAMPLE_RATE), 1);
  assert.equal(pcm16DurationSeconds(0, LIVE_OUTPUT_SAMPLE_RATE), 0);

  assert.equal(computeRmsLevel(new Float32Array([0, 0, 0])), 0);
  assert.ok(Math.abs(computeRmsLevel(new Float32Array([0.5, -0.5, 0.5, -0.5])) - 0.5) < 1e-6);
});
