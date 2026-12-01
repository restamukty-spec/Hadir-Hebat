let audioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.14) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playAttendanceSuccessSound() {
  playTone(659.25, 0, 0.14, 'triangle', 0.16); // E5
  playTone(880.0, 0.12, 0.24, 'triangle', 0.18); // A5
}

export function playFaceEnrollSound() {
  playTone(523.25, 0, 0.12, 'sine', 0.15); // C5
  playTone(659.25, 0.11, 0.12, 'sine', 0.15); // E5
  playTone(1046.5, 0.22, 0.26, 'sine', 0.18); // C6
}

export function playWarningSound() {
  playTone(440, 0, 0.16, 'triangle', 0.12);
  playTone(392, 0.16, 0.2, 'triangle', 0.12);
}

export function playG7ReminderAlarm() {
  playTone(587.33, 0, 0.18, 'sine', 0.12);
  playTone(783.99, 0.2, 0.22, 'sine', 0.12);
  playTone(587.33, 0.45, 0.18, 'sine', 0.12);
}
