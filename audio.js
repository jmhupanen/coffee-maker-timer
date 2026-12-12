let audioCtx = null;
let humSrc = null;
let humRequested = false;
let humGain = null;
let audioBuffers = {};
let audioLoadPromise = null;

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window['webkitAudioContext'])();
    audioLoadPromise = loadAudioFiles();
  }
}

async function loadAudioFiles() {
  try {
    const resp = await fetch('sounds/coffee-hum.mp3');
    audioBuffers.hum = await audioCtx.decodeAudioData(await resp.arrayBuffer());
  } catch (_) { }
}

function startHumReal() {
  humGain = audioCtx.createGain();
  humGain.gain.setValueAtTime(0, audioCtx.currentTime);
  humGain.gain.linearRampToValueAtTime(0.28, audioCtx.currentTime + 4);
  humGain.connect(audioCtx.destination);
  humSrc = audioCtx.createBufferSource();
  humSrc.buffer = audioBuffers.hum;
  humSrc.loop = true;
  humSrc.connect(humGain);
  humSrc.start();
}

function startHumSynth() {
  const sr = audioCtx.sampleRate, len = sr * 4;
  const buf = audioCtx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.1;
    b6 = w * 0.115926;
  }
  humSrc = audioCtx.createBufferSource();
  humSrc.buffer = buf;
  humSrc.loop = true;
  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.6;
  humGain = audioCtx.createGain();
  humGain.gain.setValueAtTime(0, audioCtx.currentTime);
  humGain.gain.linearRampToValueAtTime(0.28, audioCtx.currentTime + 4);
  humSrc.connect(lp); lp.connect(humGain); humGain.connect(audioCtx.destination);
  humSrc.start();
}

export function startHum() {
  initAudio();
  if (!audioCtx || humSrc) return;
  humRequested = true;
  audioLoadPromise.then(() => {
    if (!humRequested || humSrc) return;
    audioBuffers.hum ? startHumReal() : startHumSynth();
  });
}

export function stopHum() {
  humRequested = false;
  if (!humSrc) return;
  humGain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.7);
  const src = humSrc; humSrc = null;
  setTimeout(() => { try { src.stop(); } catch (_) { } }, 800);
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
    osc.connect(g); g.connect(audioCtx.destination);
    osc.start(t0); osc.stop(t0 + 1.4);
  });
}
