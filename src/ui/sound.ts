let audioCtx: AudioContext | null = null;
let isMuted = false;

export function setAudioMuted(muted: boolean): void {
  isMuted = muted;
}

function getCtx(): AudioContext | null {
  if (isMuted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, durationMs: number, type: OscillatorType = 'sine', gainLevel = 0.05, delayMs = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delayMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainLevel, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

export function playClick(): void {
  playTone(540, 45, 'triangle', 0.035);
}

export function playPacketHop(stepIndex: number): void {
  const pitch = 360 + stepIndex * 28;
  playTone(pitch, 55, 'sine', 0.03);
}

export function playPass(): void {
  playTone(523.25, 110, 'triangle', 0.05, 0);
  playTone(659.25, 140, 'triangle', 0.05, 85);
}

export function playBlock(): void {
  playTone(210, 140, 'sawtooth', 0.045, 0);
  playTone(155, 200, 'sawtooth', 0.045, 95);
}

export function playAlert(): void {
  playTone(740, 100, 'square', 0.035, 0);
  playTone(880, 140, 'square', 0.035, 120);
}

export function playVictory(): void {
  playTone(523.25, 120, 'triangle', 0.055, 0);
  playTone(659.25, 120, 'triangle', 0.055, 95);
  playTone(783.99, 140, 'triangle', 0.055, 190);
  playTone(1046.5, 240, 'triangle', 0.06, 300);
}
