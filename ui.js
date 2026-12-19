import { MIN_CUPS, MAX_CUPS } from './timer.js';

function formatTime(s) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const PHASE_INFO = {
  idle: { label: 'Ready to brew', cls: '' },
  heating: { label: 'Heating up…', cls: 'heating' },
  brewing: { label: 'Brewing…', cls: 'brewing' },
  finishing: { label: 'Finishing…', cls: 'brewing' },
  paused: { label: 'Paused', cls: '' },
  done: { label: 'Coffee ready!', cls: 'done' },
};

const finishClock = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

export function showFinishTime({ remaining, speed }) {
  const finish = document.getElementById('finish-time');
  finish.textContent = 'Estimated finish ' + finishClock.format(Date.now() + remaining * 1000 / speed);
  finish.hidden = false;
}

export function showPhase({ phase, paused, cups }) {
  const next = paused ? 'paused' : phase;
  const { label, cls } = PHASE_INFO[next] ?? PHASE_INFO.idle;
  const phaseEl = document.getElementById('phase-label');
  phaseEl.textContent = label;
  phaseEl.className = 'phase-label' + (cls ? ` ${cls}` : '');

  const idle = next === 'idle';
  const done = next === 'done';
  document.getElementById('done-overlay').classList.toggle('hidden', !done);
  document.getElementById('timer').classList.toggle('done', done);
  document.getElementById('timer-card').classList.toggle('paused', paused);
  document.getElementById('finish-time').hidden = idle || done || paused;
  document.getElementById('reset-btn').disabled = idle;
  updateCupButtons(cups, !idle);

  const [icon, action] = idle ? ['▶', 'Start Brewing']
    : done ? ['↻', 'Brew again']
    : paused ? ['▶', 'Resume'] : ['Ⅱ', 'Pause'];
  document.getElementById('start-icon').textContent = icon;
  document.getElementById('start-label').textContent = action;
}

let lastSeconds, lastWidth, lastProgress;

export function showProgress({ remaining, progress }) {
  const seconds = Math.ceil(remaining);
  const width = Math.floor(progress * 1000) / 10;
  const progressPct = Math.floor(progress * 100);

  if (seconds !== lastSeconds) {
    document.getElementById('timer').textContent = formatTime(seconds);
    lastSeconds = seconds;
  }
  if (width !== lastWidth) {
    document.getElementById('progress-fill').style.width = `${width}%`;
    lastWidth = width;
  }
  if (progressPct !== lastProgress) {
    document.getElementById('fill-pct').textContent = `${progressPct}%`;
    document.querySelector('[role="progressbar"]').setAttribute('aria-valuenow', progressPct);
    lastProgress = progressPct;
  }
}

function updateCupButtons(cups, locked = false) {
  document.getElementById('cup-dec').disabled = locked || cups === MIN_CUPS;
  document.getElementById('cup-inc').disabled = locked || cups === MAX_CUPS;
}

export function showCups({ cups, totalTime }) {
  updateCupButtons(cups);
  document.getElementById('cup-count').textContent = cups;
  const m = Math.floor(totalTime / 60), s = totalTime % 60;
  document.getElementById('brew-time-hint').textContent =
    `Total brew time: ${m}m${s ? ' ' + s + 's' : ''}`;
  const container = document.getElementById('cup-dots');
  container.innerHTML = '';
  for (let i = 0; i < MAX_CUPS; i++) {
    const dot = document.createElement('span');
    dot.className = 'cup-dot' + (i < cups ? ' filled' : '');
    container.appendChild(dot);
  }
}

export function showLoading() {
  document.getElementById('load-error').hidden = true;
  document.querySelector('.loader-spinner').hidden = false;
}

export function showLoadError() {
  document.querySelector('.loader-spinner').hidden = true;
  document.getElementById('load-error').hidden = false;
}

export function hideLoading() {
  document.getElementById('loading-overlay').classList.add('hidden');
}

function initFullscreen() {
  const main = document.getElementById('site-main');
  const button = document.getElementById('fullscreen-btn');
  let fallback = false;

  function sync() {
    const active = fallback || document.fullscreenElement === main;
    main.classList.toggle('fullscreen', active);
    const label = active ? 'Exit full screen' : 'Enter full screen';
    button.title = label;
    button.setAttribute('aria-label', label);
  }

  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('keydown', event => {
    if (fallback && event.key === 'Escape') {
      fallback = false;
      sync();
    }
  });
  button.addEventListener('click', async () => {
    if (fallback) {
      fallback = false;
    } else if (document.fullscreenElement === main) {
      // The browser may already be exiting in response to Escape.
      await document.exitFullscreen().catch(() => {});
    } else if (main.requestFullscreen && document.fullscreenEnabled !== false) {
      try {
        await main.requestFullscreen();
      } catch {
        fallback = true;
      }
    } else {
      fallback = true;
    }
    sync();
  });
}

export function initUI({ changeCups, toggleBrew, resetBrew, changeColor, setSound, setSpeed, retryModel }) {
  initFullscreen();
  document.getElementById('retry-model').addEventListener('click', retryModel);
  document.getElementById('cup-dec').addEventListener('click', () => changeCups(-1));
  document.getElementById('cup-inc').addEventListener('click', () => changeCups(1));
  document.getElementById('start-btn').addEventListener('click', toggleBrew);
  document.getElementById('reset-btn').addEventListener('click', resetBrew);

  const mute = document.getElementById('mute-btn');
  const volume = document.getElementById('volume');
  let muted = false;
  function updateSound() {
    mute.textContent = muted ? 'Unmute' : 'Mute';
    document.getElementById('volume-value').value = volume.value + '%';
    setSound(volume.valueAsNumber / 100, muted);
  }
  mute.addEventListener('click', () => {
    muted = !muted;
    updateSound();
  });
  volume.addEventListener('input', () => {
    muted = false;
    updateSound();
  });
  updateSound();

  document.querySelectorAll('.color-swatch').forEach(btn => {
    btn.addEventListener('click', () => changeColor(btn.dataset.color));
  });

  document.querySelectorAll('.speed-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setSpeed(Number(btn.dataset.speed));
      document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
}

export function showColor(color) {
  const swatches = document.querySelectorAll('.color-swatch');
  const selected = Array.from(swatches).find(btn => btn.dataset.color === color);
  if (!selected) return false;
  swatches.forEach(btn => {
    btn.classList.toggle('active', btn === selected);
    btn.setAttribute('aria-pressed', btn === selected);
  });
  document.getElementById('color-name').textContent = selected.title;
  return true;
}
