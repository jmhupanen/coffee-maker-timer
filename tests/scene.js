import { Group, Scene, Vector3 } from 'three';

export let tick;
export let deliverModel;

export function initScene(onTick) { tick = onTick; }
export function loadModel(onReady) { deliverModel = onReady; }
export let renders = 0;
export let ticks = 0;
export function requestRender() { renders++; }
export function requestTick() { ticks++; }
export function setMachineColor() {}

export function finishLoading() {
  const scene = new Scene();
  const tank = new Group();
  tank.scale.setScalar(8.8828); // Model scale at 3.6 scene units tall.
  deliverModel({
    scene, tank, spray: new Vector3(0, 2, 0), lidY: 1,
    dripTip: new Vector3(0, 1.1, -0.028), tube: new Vector3(0, 0.9, 0),
    carafeCenter: new Vector3(), fillHeight: 1, carafeRadius: 0.587,
  });
  const carafe = scene.children.find(child => child.isGroup);
  const [coffee, surface, bubbles] = carafe.children;
  const steam = scene.children.find(child => child.geometry?.isInstancedBufferGeometry);
  const stream = scene.children.find(child => child.geometry?.type === 'CylinderGeometry');
  const drops = scene.children.find(child => child.isInstancedMesh);
  const [water, pipe] = tank.children;
  return { coffee, surface, bubbles, stream, drops, steam, water, pipe };
}
