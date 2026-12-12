import { Group, Scene, Vector3 } from 'three';

export let tick;
export let deliverModel;

export function initScene(onTick) { tick = onTick; }
export function loadModel(onReady) { deliverModel = onReady; }
export function requestRender() {}
export function setMachineColor() {}

export function finishLoading() {
  const scene = new Scene();
  const tank = new Group();
  deliverModel({
    scene, tank, spray: new Vector3(0, 2, 0), lidY: 1,
    carafeCenter: new Vector3(), fillHeight: 1, carafeRadius: 0.4,
  });
  const carafe = scene.children.find(child => child.isGroup);
  const [coffee, surface] = carafe.children;
  return { coffee, surface, water: tank.children[0] };
}
