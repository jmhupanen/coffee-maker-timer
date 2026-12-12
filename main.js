import { initScene, runLoop, setMachineColor } from './scene.js';
import { initAnimation, updateFill, animate, resetAnimation } from './animation.js';
import * as timer from './timer.js';
import * as audio from './audio.js';
import * as ui from './ui.js';

function renderProgress(state) {
  ui.showProgress(state);
  updateFill(state);
}

function changeCups(delta) {
  timer.changeCups(delta);
  const state = timer.getState();
  ui.showCups(state);
  renderProgress(state);
}

function startBrew() {
  timer.start();
  audio.startHum();
  ui.showStarted();
}

function resetBrew() {
  timer.reset();
  audio.stopHum();
  resetAnimation();
  const state = timer.getState();
  ui.showReset(state);
  renderProgress(state);
}

function tick(seconds) {
  const state = timer.advance(seconds);
  if (!state) return;
  renderProgress(state);
  animate(state);
  if (state.phaseChanged) ui.showPhase(state.phase);
  if (state.phase === 'done') {
    audio.stopHum();
    audio.playDoneChime();
  }
}

initScene(model => {
  initAnimation(model);
  updateFill(timer.getState());
  ui.hideLoading();
});
ui.initUI({ changeCups, startBrew, resetBrew, setMachineColor, setSpeed: timer.setSpeed });
ui.showCups(timer.getState());
runLoop(tick);
