import { HUM_START } from './timer.js';

let audioCtx = null;
let brew = null;
const recordings = {};
const chimeNotes = new Set();

let output;
let volume = 1;
let muted = false;

export function setSound(level, isMuted) {
  volume = level;
  muted = isMuted;
  if (output) output.gain.value = muted ? 0 : volume;
}

export function pauseHum() {
  audioCtx?.suspend();
}

export function resumeHum() {
  audioCtx?.resume();
}

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window['webkitAudioContext'])();
    output = audioCtx.createGain();
    output.connect(audioCtx.destination);
    setSound(volume, muted);
    void loadRecording('warmup', 'sounds/moccamaster-warmup.mp3');
    void loadRecording('drips', 'sounds/coffee-hum.mp3');
  }
}

async function loadRecording(key, url) {
  try {
    const response = await fetch(url);
    if (response.ok) recordings[key] = await audioCtx.decodeAudioData(await response.arrayBuffer());
  } catch {
    // Each phase can play independently if the other file fails to load.
  }
}

function gainNode(level, destination) {
  const node = audioCtx.createGain();
  node.gain.value = level;
  node.connect(destination);
  return node;
}

function startLoop(buffer, offset = 0) {
  const source = audioCtx.createBufferSource();
  const level = gainNode(0, brew.master);
  source.buffer = buffer;
  source.playbackRate.value = brew.rate;
  source.loop = true;
  if (buffer === recordings.warmup) {
    // The edit repeats every 5.5 seconds here. Skip its baked-in fade
    // so the heater can crossfade smoothly even if the brew file is late.
    source.loopStart = 22.5;
    source.loopEnd = 28;
  }
  source.connect(level);
  const now = audioCtx.currentTime;
  level.gain.setValueAtTime(0, now);
  level.gain.linearRampToValueAtTime(0.28, now + (offset ? 0.1 : 1));
  source.start(now, offset);
  return { source, level };
}

export function startHum() {
  if (brew) return;
  stopChime();
  initAudio();
  resumeHum();
  brew = { master: gainNode(1, output), rate: 1, warmup: null, drips: null };
}

export function updateBrewAudio({ phase, elapsed, flow, speed, remaining, paused }) {
  if (!brew || paused || phase === 'done') return;
  const now = audioCtx.currentTime;
  const { master, warmup, drips } = brew;
  const rate = Math.min(speed, 2);
  if (rate !== brew.rate) {
    brew.rate = rate;
    if (warmup) warmup.source.playbackRate.value = rate;
    if (drips) drips.source.playbackRate.value = rate;
  }
  if (elapsed >= HUM_START && !flow && !warmup && recordings.warmup) {
    // Skip the quiet lead-in so the hum is audible at the measured onset.
    brew.warmup = startLoop(recordings.warmup, 3);
  }
  if (flow > 0 && !drips && recordings.drips) {
    brew.drips = startLoop(recordings.drips);
    if (warmup) {
      const gain = warmup.level.gain;
      const currentLevel = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(currentLevel, now);
      gain.linearRampToValueAtTime(0, now + 1);
      warmup.source.stop(now + 1);
    }
  }
  if (phase === 'finishing' && remaining <= 5) master.gain.setTargetAtTime(remaining / 5, now, 0.01);
}

function stopChime() {
  for (const note of chimeNotes) note.stop();
  chimeNotes.clear();
}

export function stopAudio() {
  stopChime();
  if (!brew) return;
  brew.warmup?.source.stop();
  brew.drips?.source.stop();
  brew.master.disconnect();
  brew = null;
}

export function playDoneChime() {
  if (!audioCtx) return;
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
    osc.type = 'sine'; osc.frequency.value = freq;
    const t0 = audioCtx.currentTime + i * 0.2;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.05, t0 + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);
    osc.connect(g); g.connect(output);
    chimeNotes.add(osc);
    osc.onended = () => chimeNotes.delete(osc);
    osc.start(t0); osc.stop(t0 + 1.4);
  });
}
