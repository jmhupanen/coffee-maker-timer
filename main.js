import { initScene, loadModel, requestRender, setMachineColor } from './scene.js';
import { initAnimation, updateFill, animate, resetAnimation } from './animation.js';
import * as timer from './timer.js';
import * as audio from './audio.js';
import * as ui from './ui.js';

function renderProgress(state) {
  ui.showProgress(state);
  updateFill(state);
  requestRender();
}

function changeCups(delta) {
  timer.changeCups(delta);
  const state = timer.getState();
  ui.showCups(state);
  renderProgress(state);
}

let completionTimeout;

function scheduleCompletion() {
  clearTimeout(completionTimeout);
  const { remaining, speed } = timer.getState();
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

function startBrew() {
  timer.start();
  scheduleCompletion();
  audio.startHum();
  ui.showStarted();
  requestRender();
}

function resetBrew() {
  clearTimeout(completionTimeout);
  timer.reset();
  audio.stopHum();
  resetAnimation();
  const state = timer.getState();
  ui.showReset(state);
  renderProgress(state);
}

function tick() {
  const state = timer.advance();
  if (state) renderBrew(state);
  return state;
}

function renderBrew(state) {
  renderProgress(state);
  animate(state);
  if (state.phaseChanged) ui.showPhase(state.phase);
  if (state.phase === 'done') {
    clearTimeout(completionTimeout);
    audio.stopHum();
    audio.playDoneChime();
  }
}

function retryModel() {
  ui.showLoading();
  loadModel(model => {
    initAnimation(model);
    if (!tick()) updateFill(timer.getState());
    ui.hideLoading();
  }, ui.showLoadError);
}

initScene(tick);
ui.initUI({ changeCups, startBrew, resetBrew, setMachineColor, setSpeed, retryModel });
retryModel();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) tick();
});
const initialState = timer.getState();
ui.showCups(initialState);
renderProgress(initialState);
