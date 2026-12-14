// Emberfall Tactics — synthesized sound. No audio files: every effect is a short
// WebAudio oscillator/noise shape, created lazily on the first user gesture.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, gain = 0.1, delay = 0, lowpass = 1200) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

// One named effect per game event, so main.js never thinks in frequencies.
export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.06); },
  move() { tone(220, 0.12, 'sine', 0.05, 330); },
  swing() { noiseBurst(0.12, 0.07, 0, 2400); },
  hit() { noiseBurst(0.16, 0.14, 0, 900); tone(140, 0.16, 'square', 0.05, 70); },
  crit() { noiseBurst(0.22, 0.16, 0, 1600); tone(880, 0.2, 'sawtooth', 0.06, 220); },
  miss() { tone(520, 0.14, 'sine', 0.05, 260); },
  bow() { tone(980, 0.1, 'triangle', 0.05, 480); },
  fire() { noiseBurst(0.4, 0.13, 0, 700); tone(90, 0.35, 'sawtooth', 0.05, 45); },
  heal() { tone(523, 0.18, 'sine', 0.07); tone(784, 0.24, 'sine', 0.07, null, 0.1); },
  stun() { tone(196, 0.25, 'square', 0.07, 98); },
  death() { tone(330, 0.4, 'triangle', 0.09, 55); noiseBurst(0.3, 0.08, 0, 500); },
  turn() { tone(440, 0.1, 'triangle', 0.06); tone(587, 0.14, 'triangle', 0.06, null, 0.09); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'triangle', 0.09, null, i * 0.13)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.36, 'triangle', 0.09, null, i * 0.16)); },
  denied() { tone(160, 0.12, 'square', 0.05); },
};
