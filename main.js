import { initScene, loadModel, requestTick, requestRender, setMachineColor } from './scene.js';
import { initAnimation, STEAM_START, updateFill, animate, resetAnimation } from './animation.js';
import * as timer from './timer.js';
import * as audio from './audio.js';
import * as ui from './ui.js';

function renderProgress(state) {
  ui.showProgress(state);
  updateFill(state);
  requestRender();
}

function readSetting(key) {
  try { return localStorage.getItem('coffee.' + key); } catch { return null; }
}

function saveSetting(key, value) {
  try { localStorage.setItem('coffee.' + key, value); } catch { /* Storage may be disabled. */ }
}

let machineColor;
function changeColor(color) {
  if (!ui.showColor(color)) return;
  machineColor = color;
  setMachineColor(color);
  saveSetting('color', color);
}

function changeCups(delta) {
  timer.changeCups(delta);
  const state = timer.getState();
  saveSetting('cups', state.cups);
  ui.showCups(state);
  renderProgress(state);
}

let completionTimeout;

function scheduleCompletion() {
  clearTimeout(completionTimeout);
  const state = timer.getState();
  ui.showFinishTime(state);
  const { remaining, speed } = state;
  completionTimeout = setTimeout(() => {
    const state = tick();
    // A browser timeout can fire slightly before the deadline.
    if (state?.remaining > 0) scheduleCompletion();
  }, Math.ceil(remaining * 1000 / speed));
}

function setSpeed(multiplier) {
  const state = timer.setSpeed(multiplier);
  if (!state) return;
  renderBrew(state);
  if (state.phase !== 'done') scheduleCompletion();
}

function toggleBrew() {
  const { phase, paused } = timer.getState();
  if (phase === 'idle' || phase === 'done') {
    resetAnimation();
    timer.start();
    audio.startHum();
  } else if (paused) {
    timer.resume();
    audio.resumeHum();
  } else {
    clearTimeout(completionTimeout);
    const state = timer.pause();
    if (state.paused) audio.pauseHum();
    renderBrew(state);
    return;
  }
  const state = timer.getState();
  ui.showPhase(state);
  renderProgress(state);
  scheduleCompletion();
}

function resetBrew() {
  clearTimeout(completionTimeout);
  timer.reset();
  audio.stopAudio();
  resetAnimation();
  const state = timer.getState();
  ui.showPhase(state);
  renderProgress(state);
}

function tick() {
  const state = timer.advance();
  if (state) renderBrew(state);
  return state;
}

function isEarlyHeating({ phase, elapsed }) {
  return phase === 'heating' && elapsed <= STEAM_START;
}

function renderBrew(state) {
  if (isEarlyHeating(state)) {
    ui.showProgress(state);
    if (!state.paused) requestTick();
  } else {
    renderProgress(state);
    animate(state);
  }
  audio.updateBrewAudio(state);
  if (state.phaseChanged || state.paused) ui.showPhase(state);
  if (state.phase === 'done') {
    clearTimeout(completionTimeout);
    audio.stopAudio();
    audio.playDoneChime();
  }
}

function retryModel() {
  ui.showLoading();
  loadModel(model => {
    initAnimation(model);
    if (machineColor) setMachineColor(machineColor);
    const state = tick();
    if (!state || isEarlyHeating(state)) updateFill(state ?? timer.getState());
    ui.hideLoading();
  }, ui.showLoadError);
}

initScene(tick);
ui.initUI({ changeCups, toggleBrew, resetBrew, changeColor, setSound: audio.setSound, setSpeed, retryModel });
const savedCups = Number(readSetting('cups'));
if (Number.isInteger(savedCups) && savedCups >= timer.MIN_CUPS && savedCups <= timer.MAX_CUPS) {
  timer.changeCups(savedCups - timer.getState().cups);
}
const savedColor = readSetting('color');
if (ui.showColor(savedColor)) machineColor = savedColor;
retryModel();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const state = tick();
  if (state && state.remaining > 0) scheduleCompletion();
});
const initialState = timer.getState();
ui.showCups(initialState);
renderProgress(initialState);
