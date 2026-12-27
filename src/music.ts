import { settings } from './settings';

/**
 * Generative ambient music — no audio files, pure Web Audio API.
 * Warm evolving pads + sparse pentatonic chimes. Never repeats exactly.
 * Inspired by Ghibli's gentle piano/strings and lo-fi calm.
 *
 * Chords: Cmaj7 → Am7 → Fmaj7 → G6 (warm, nostalgic loop)
 * Chimes: C pentatonic, random sparse (like wind chimes)
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let padGain: GainNode | null = null;
let started = false;

// Frequencies (Hz)
const CHORDS: number[][] = [
  [130.81, 164.81, 196.0, 246.94],  // Cmaj7 (C3 E3 G3 B3)
  [110.0, 130.81, 164.81, 196.0],    // Am7 (A2 C3 E3 G3)
  [87.31, 130.81, 174.61, 220.0],    // Fmaj7 (F2 C3 F3 A3)
  [98.0, 146.83, 196.0, 246.94],     // G6 (G2 D3 G3 B3)
];
const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]; // C5-D5-E5-G5-A5-C6

export function ensureAudioCtx(): AudioContext | null {
  if (ctx) return ctx;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    // Gentle fade-in
    master.gain.linearRampToValueAtTime(0.35, ctx.currentTime + 4);
  } catch {
    return null;
  }
  return ctx;
}

/** Warm pad: stacked detuned triangles through a lowpass. */
function playPadChord(freqs: number[], dur: number): void {
  if (!ctx || !master) return;
  const t = ctx.currentTime;
  padGain = ctx.createGain();
  padGain.gain.setValueAtTime(0, t);
  padGain.gain.linearRampToValueAtTime(0.16, t + dur * 0.3);
  padGain.gain.linearRampToValueAtTime(0.0001, t + dur);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  filter.Q.value = 0.4;
  padGain.connect(filter);
  filter.connect(master);
  for (const f of freqs) {
    for (const detune of [-4, 3]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      osc.detune.value = detune;
      osc.connect(padGain);
      osc.start(t);
      osc.stop(t + dur + 0.1);
    }
  }
}

/** Single wind-chime note: sine + soft harmonic, long decay. */
function playChime(freq: number): void {
  if (!ctx || !master || settings.musicMuted) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
  g.connect(master);
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freq;
  osc.connect(g);
  const osc2 = ctx.createOscillator();
  osc2.type = 'sine';
  osc2.frequency.value = freq * 2.01; // slight shimmer
  const g2 = ctx.createGain();
  g2.gain.value = 0.25;
  osc2.connect(g2);
  g2.connect(g);
  osc.start(t);
  osc2.start(t);
  osc.stop(t + 3.6);
  osc2.stop(t + 3.6);
}

/** Bansuri-like lead: breathy flute with vibrato (ChatGPT music research). */
function playFlute(freq: number, dur: number): void {
  if (!ctx || !master || settings.musicMuted) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(master);
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freq;
  // vibrato: gentle 5.5Hz wobble, the breath of the bansuri
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 5.5;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = freq * 0.006;
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);
  // breath noise: very quiet filtered noise for airiness
  const noiseLen = Math.floor(ctx.sampleRate * dur);
  const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) nd[i] = (Math.random() * 2 - 1) * 0.5;
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq * 2;
  bp.Q.value = 1.2;
  const ng = ctx.createGain();
  ng.gain.value = 0.06;
  noise.connect(bp);
  bp.connect(ng);
  ng.connect(g);
  osc.connect(g);
  osc.start(t);
  lfo.start(t);
  noise.start(t);
  const stopT = t + dur + 0.1;
  osc.stop(stopT);
  lfo.stop(stopT);
  noise.stop(stopT);
}

/** Sparse flute phrase: 3-5 pentatonic notes, like a distant bansuri. */
function scheduleFlute(): void {
  if (!ctx) return;
  if (!settings.musicMuted) {
    const notes = 3 + Math.floor(Math.random() * 3);
    let dt = 0;
    let idx = Math.floor(Math.random() * PENTA.length);
    for (let i = 0; i < notes; i++) {
      const f = PENTA[idx] / 2; // lower octave — warm, not shrill
      const dur = 1.6 + Math.random() * 1.4;
      window.setTimeout(() => playFlute(f, dur), dt * 1000);
      dt += dur * 0.75;
      idx = Math.max(0, Math.min(PENTA.length - 1, idx + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
    }
  }
  // A phrase every 14-24 seconds — sparse, never wall-to-wall
  fluteTimer = window.setTimeout(scheduleFlute, 14000 + Math.random() * 10000);
}

let chordIdx = 0;
let chordTimer: number | null = null;
let chimeTimer: number | null = null;
let fluteTimer: number | null = null;

function scheduleChord(): void {
  if (!ctx || settings.musicMuted) return;
  playPadChord(CHORDS[chordIdx], 14);
  chordIdx = (chordIdx + 1) % CHORDS.length;
  // Next chord in 10-14s (overlapping, seamless)
  chordTimer = window.setTimeout(scheduleChord, 10000 + Math.random() * 4000);
}

function scheduleChime(): void {
  if (!ctx) return;
  if (!settings.musicMuted && Math.random() < 0.75) {
    const f = PENTA[Math.floor(Math.random() * PENTA.length)];
    playChime(f);
  }
  // Sparse: every 4-11 seconds
  chimeTimer = window.setTimeout(scheduleChime, 4000 + Math.random() * 7000);
}

/** Start the generative music. Call after user gesture (browser autoplay policy). */
export function startMusic(): void {
  if (started) return;
  const c = ensureAudioCtx();
  if (!c) return;
  started = true;
  // Resume if suspended (autoplay policy)
  if (c.state === 'suspended') {
    c.resume();
  }
  scheduleChord();
  // First chime after a gentle delay
  chimeTimer = window.setTimeout(scheduleChime, 3000);
  // First flute phrase after the world settles in
  fluteTimer = window.setTimeout(scheduleFlute, 9000);
}

/** Update mute state (called by settings). */
export function setMusicMutedGen(muted: boolean): void {
  if (master && ctx) {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.linearRampToValueAtTime(muted ? 0 : 0.35, ctx.currentTime + 1);
  }
}

export function isMusicPlaying(): boolean {
  return started;
}

/**
 * Varanasi Ganga Aarti layer — ORIGINAL synthesis (temple-bell partials +
 * soft manjira ticks), pattern inspired by public aarti recordings used as
 * reference only. No audio sampled or copied. Credit shown in-game.
 */
let aartiOn = false;
let aartiTimer: number | null = null;
let aartiCycle = 0;
function playBell(freq: number, vol: number): void {
  if (!ctx || !master || settings.musicMuted) return;
  const t = ctx.currentTime;
  for (const [mult, amp] of [[1, 1], [2.74, 0.45], [5.43, 0.18]] as const) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq * mult;
    g.gain.setValueAtTime(vol * amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 4.6);
  }
}
/** Conch-like swell: harmonic stack gliding up, breath noise — original synth. */
function playConch(): void {
  if (!ctx || !master || settings.musicMuted) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.055, t + 0.9);
  g.gain.setValueAtTime(0.055, t + 2.2);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
  g.connect(lp); lp.connect(master);
  for (const [mult, amp] of [[1, 1], [2, 0.5], [3, 0.28], [4.02, 0.14]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(174 * mult * 0.94, t); // F3, rising into pitch
    o.frequency.exponentialRampToValueAtTime(174 * mult, t + 0.8);
    const og = ctx.createGain(); og.gain.value = amp * 0.5;
    o.connect(og); og.connect(g);
    o.start(t); o.stop(t + 3.7);
  }
}
/** Soft hand-drum: sine pitch drop + skin noise tap. */
function playDrum(vol: number): void {
  if (!ctx || !master || settings.musicMuted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(196, t);
  o.frequency.exponentialRampToValueAtTime(98, t + 0.28);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + 0.45);
}
function scheduleAarti(): void {
  if (!aartiOn) return;
  // Ceremony order (public reference): conch opens, bells + manjira, drum under.
  if (aartiCycle % 6 === 0) playConch();
  playBell(392, 0.07); // G4 temple bell
  window.setTimeout(() => aartiOn && playBell(587.33, 0.045), 900);
  window.setTimeout(() => aartiOn && playBell(783.99, 0.03), 1800); // manjira-ish
  window.setTimeout(() => aartiOn && playBell(1046.5, 0.018), 2400); // high manjira tick
  playDrum(0.05);
  window.setTimeout(() => aartiOn && playDrum(0.035), 1300);
  window.setTimeout(() => aartiOn && playDrum(0.045), 2600);
  aartiCycle++;
  aartiTimer = window.setTimeout(scheduleAarti, 5200);
}
export function setAartiMode(on: boolean): void {
  if (on === aartiOn) return;
  aartiOn = on;
  if (on) { aartiCycle = 0; scheduleAarti(); }
  else if (aartiTimer) { clearTimeout(aartiTimer); aartiTimer = null; }
}
