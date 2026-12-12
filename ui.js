import { MIN_CUPS, MAX_CUPS } from './timer.js';

function formatTime(s) {
  s = Math.max(0, Math.ceil(s));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const PHASE_INFO = {
  idle: { label: 'Ready to brew', cls: '' },
  heating: { label: 'Heating up…', cls: 'heating' },
  brewing: { label: 'Brewing…', cls: 'brewing' },
  finishing: { label: 'Finishing…', cls: 'brewing' },
  done: { label: 'Coffee ready!', cls: 'done' },
};

export function showPhase(next) {
  const { label, cls } = PHASE_INFO[next] ?? PHASE_INFO.idle;
  const phaseEl = document.getElementById('phase-label');
  phaseEl.textContent = label;
  phaseEl.className = 'phase-label' + (cls ? ` ${cls}` : '');

  if (next === 'done') {
    document.getElementById('done-overlay').classList.remove('hidden');
    document.getElementById('timer').classList.add('done');
    document.getElementById('timer').textContent = '00:00';
    const button = document.getElementById('start-btn');
    button.disabled = true;
    button.classList.remove('brewing');
    document.getElementById('start-icon').textContent = '✓';
    document.getElementById('start-label').textContent = 'Coffee ready!';
  }
}

export function showProgress({ remaining, progress, fill }) {
  document.getElementById('timer').textContent = formatTime(remaining);
  document.getElementById('fill-pct').textContent = `${Math.round(fill * 100)}%`;
  document.getElementById('progress-fill').style.width = `${progress * 100}%`;
  document.querySelector('[role="progressbar"]').setAttribute('aria-valuenow', Math.round(progress * 100));
}

export function showStarted() {
  showPhase('heating');
  document.getElementById('cup-dec').disabled = true;
  document.getElementById('cup-inc').disabled = true;
  document.getElementById('reset-btn').disabled = false;
  document.getElementById('start-btn').disabled = true;
  document.getElementById('start-icon').textContent = '⏳';
  document.getElementById('start-label').textContent = 'Brewing…';
  document.getElementById('start-btn').classList.add('brewing');
}

export function showReset({ cups }) {
  showPhase('idle');
  document.getElementById('done-overlay').classList.add('hidden');
  document.getElementById('timer').classList.remove('done');
  updateCupButtons(cups);
  document.getElementById('reset-btn').disabled = true;
  document.getElementById('start-btn').disabled = false;
  document.getElementById('start-icon').textContent = '▶';
  document.getElementById('start-label').textContent = 'Start Brewing';
  document.getElementById('start-btn').classList.remove('brewing');
}

function updateCupButtons(cups) {
  document.getElementById('cup-dec').disabled = cups === MIN_CUPS;
  document.getElementById('cup-inc').disabled = cups === MAX_CUPS;
}

export function showCups({ cups, totalTime }) {
  updateCupButtons(cups);
  document.getElementById('cup-count').textContent = cups;
  document.getElementById('timer').textContent = formatTime(totalTime);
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

export function initUI({ changeCups, startBrew, resetBrew, setMachineColor, setSpeed, retryModel }) {
  document.getElementById('retry-model').addEventListener('click', retryModel);
  document.getElementById('cup-dec').addEventListener('click', () => changeCups(-1));
  document.getElementById('cup-inc').addEventListener('click', () => changeCups(1));
  document.getElementById('start-btn').addEventListener('click', startBrew);
  document.getElementById('reset-btn').addEventListener('click', resetBrew);

  document.querySelectorAll('.color-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      setMachineColor(btn.dataset.color);
      document.querySelectorAll('.color-swatch').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('color-name').textContent = btn.title;
    });
  });

  document.querySelectorAll('.speed-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setSpeed(Number(btn.dataset.speed));
      document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
}
