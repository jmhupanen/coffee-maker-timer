import * as THREE from 'https://esm.sh/three@0.187.0';
import { TANK_LEVELS } from './timer.js';

const TANK_DEPTH = 91;
const CARAFE_HEIGHT_PER_CUP = 1 / 12;  // Fraction of the liquid mesh, leaving headroom at 10 cups.

let coffeeMat, coffeeSurfaceMat, dripMat;
let coffeeMesh, coffeeSurfaceMesh, coffeeSurfaceGeo, dripMesh, carafeGroup;
let waterMesh;
let coffeeProfile;
const SEGMENTS = 64;

// Inner glass cross-section measured from Pan, with clearance for the facets.
// Each pair is [height above the floor, radius] at the scene's model scale.
const BASE = [
  [0, 0.455], [0.0023, 0.465], [0.0088, 0.472], [0.0177, 0.475],
  [0.0347, 0.4755], [0.0444, 0.478], [0.0532, 0.484],
  [0.0586, 0.492], [0.0868, 0.569], [0.0974, 0.582], [0.1135, 0.587],
];
const steamParticles = [];
let spray, lastFrame;
let animationTime = 0;

const lerp = (a, b, t) => a + (b - a) * t;

function lerpHex(a, b, t) {
  const r = Math.round(lerp((a >> 16) & 0xff, (b >> 16) & 0xff, t));
  const g = Math.round(lerp((a >> 8) & 0xff, (b >> 8) & 0xff, t));
  const bl = Math.round(lerp(a & 0xff, b & 0xff, t));
  return (r << 16) | (g << 8) | bl;
}

export function initAnimation({ scene, tank, spray: sprayPosition, lidY, carafeCenter, fillHeight, carafeRadius }) {
  spray = sprayPosition;
  // Materials used by the overlay objects
  coffeeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x1e0a03), roughness: 0.25, metalness: 0.05 });
  coffeeSurfaceMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x1e0a03), roughness: 0.05, metalness: 0.12 });
  dripMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x2c1a0e), transparent: true, opacity: 0, roughness: 1.0,
  });

  // Carafe group — holds the coffee liquid
  carafeGroup = new THREE.Group();
  carafeGroup.position.copy(carafeCenter);
  scene.add(carafeGroup);

  const carafeH = Math.min(fillHeight, 1.2);
  const scale = carafeRadius / BASE.at(-1)[1];
  coffeeProfile = [
    new THREE.Vector2(0, 0),
    ...BASE.map(([y, radius]) => new THREE.Vector2(radius * scale, y * scale)),
    new THREE.Vector2(carafeRadius, carafeH),
  ];
  const body = new THREE.LatheGeometry(coffeeProfile, SEGMENTS);
  body.computeBoundingSphere();
  coffeeMesh = new THREE.Mesh(body, coffeeMat);
  coffeeMesh.visible = false;
  coffeeMesh.position.y = -carafeH / 2;
  carafeGroup.add(coffeeMesh);
  carafeGroup.userData.h = carafeH;

  coffeeSurfaceGeo = new THREE.RingGeometry(0, 1, SEGMENTS, 20).rotateX(-Math.PI / 2);
  coffeeSurfaceMesh = new THREE.Mesh(coffeeSurfaceGeo, coffeeSurfaceMat);
  coffeeSurfaceMesh.visible = false;
  carafeGroup.add(coffeeSurfaceMesh);

  // Drip stream between sprayhead and carafe lid
  const dripLen = spray.y - 0.04 - lidY;
  const dripMidY = (spray.y - 0.04 + lidY) / 2;
  dripMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.018, Math.max(dripLen, 0.1), 8),
    dripMat
  );
  dripMesh.position.set(spray.x, dripMidY, spray.z);
  dripMesh.visible = false;
  scene.add(dripMesh);

  // Steam particles
  const steamBase = new THREE.MeshStandardMaterial({ color: 0xdddddd, transparent: true, opacity: 0 });
  for (let i = 0; i < 38; i++) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), steamBase.clone());
    resetSteam(sp, true);
    sp.visible = false;
    scene.add(sp);
    steamParticles.push(sp);
  }
  if (tank) {
    waterMesh = buildTankWater();
    tank.add(waterMesh);
  }
}

// Inner dimensions of Watr.Tank in millimetres, inset slightly from the walls.
function buildTankWater() {
  const shape = new THREE.Shape();
  const radius = 20;
  const corners = [[48.6, 32.4], [-48.6, 32.4], [-48.6, -32.4], [48.6, -32.4]];
  corners.forEach(([x, y], i) => {
    const start = i * Math.PI / 2;
    shape.absarc(x, y, radius, start, start + Math.PI / 2);
  });
  shape.closePath();

  // Leave the central tube clear. Shape Y points toward negative tank Z.
  const tube = new THREE.Path();
  tube.absarc(0, 2.1, 15.5, 0, Math.PI * 2, true);
  shape.holes.push(tube);

  const geometry = new THREE.ExtrudeGeometry(shape, { depth: TANK_DEPTH, bevelEnabled: false });
  const position = geometry.attributes.position;
  const empty = position.clone();
  for (let i = 0; i < position.count; i++) {
    if (position.getZ(i) === 0) continue;
    const x = position.getX(i), y = position.getY(i);
    empty.setZ(i, 0);
    // Widen the top rim along the tank's taper, keeping the tube vertical.
    if (Math.hypot(x, y - 2.1) > 16) {
      position.setXY(i, x + Math.sign(x) * 6.5, y + Math.sign(y) * 10.2);
    }
  }
  geometry.computeVertexNormals();
  // Interpolating toward the empty shape keeps the floor fixed at every level.
  geometry.morphAttributes.position = [empty];

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x82caff,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.35,
    depthWrite: false
  });

  const mesh = new THREE.Mesh(geometry, waterMat);
  // Blend water after the transparent tank walls even when their depth order flips.
  mesh.renderOrder = 1;
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.setScalar(0.001);
  mesh.position.set(0, TANK_LEVELS[0] / 1000, 0.14443);
  mesh.visible = false;
  return mesh;
}

// ── Steam helpers ─────────────────────────────────────────────────────────────
function resetSteam(sp, scatter = false) {
  sp.position.set(
    spray.x + (Math.random() - 0.5) * 0.25,
    scatter ? spray.y + Math.random() * 0.9 : spray.y + 0.05,
    spray.z + (Math.random() - 0.5) * 0.2
  );
  sp.userData.vy = 0.36 + Math.random() * 0.36;
  sp.userData.vx = (Math.random() - 0.5) * 0.18;
  sp.userData.vz = (Math.random() - 0.5) * 0.18;
  sp.userData.maxY = spray.y + 0.9 + Math.random() * 0.5;
}

// ── Animation helpers ─────────────────────────────────────────────────────────
function tankFill(remainingCups) {
  // Interpolate between marks as the tapered tank drains.
  const mark = remainingCups / 2;
  const lower = Math.floor(mark);
  const height = lerp(TANK_LEVELS[lower], TANK_LEVELS[Math.ceil(mark)], mark - lower);
  return (height - TANK_LEVELS[0]) / TANK_DEPTH;
}

// Clip the lathe at the waterline so the foot never stretches as coffee rises.
function setCoffeeLevel(height) {
  const pos = coffeeMesh.geometry.attributes.position;
  let radius = 0;
  for (let j = 1; j < coffeeProfile.length; j++) {
    const point = coffeeProfile[j];
    const prev = coffeeProfile[j - 1];
    if (point.y <= height) radius = point.x;
    else if (prev.y < height) radius = lerp(prev.x, point.x, (height - prev.y) / (point.y - prev.y));

    for (let i = 0; i <= SEGMENTS; i++) {
      const angle = i * Math.PI * 2 / SEGMENTS;
      pos.setXYZ(i * coffeeProfile.length + j, Math.sin(angle) * radius,
        Math.min(height, point.y), Math.cos(angle) * radius);
    }
  }
  pos.needsUpdate = true;
  coffeeSurfaceMesh.position.y = coffeeMesh.position.y + height;
  coffeeSurfaceMesh.scale.set(radius, Math.min(height / 0.007, 1), radius);
}

export function updateFill({ cups, fill }) {
  if (coffeeMesh && carafeGroup) {
    const h = carafeGroup.userData.h ?? 2.0;
    const effectiveFill = fill * cups * CARAFE_HEIGHT_PER_CUP;
    const col = lerpHex(0x1e0a03, 0x0d0401, fill);
    coffeeMesh.visible = fill > 0.001;
    coffeeSurfaceMesh.visible = coffeeMesh.visible;
    if (coffeeMesh.visible) setCoffeeLevel(effectiveFill * h);
    coffeeMat.color.setHex(col);
    coffeeSurfaceMat.color.setHex(col);
  }

  if (waterMesh) {
    const waterFill = tankFill((1 - fill) * cups);
    waterMesh.visible = waterFill > 0.001;
    waterMesh.morphTargetInfluences[0] = 1 - waterFill;
  }
}

function animateSurface() {
  if (!coffeeSurfaceMesh || !coffeeSurfaceMesh.visible) return;
  const now = animationTime;
  const pos = coffeeSurfaceGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const dist = Math.sqrt(x * x + z * z);
    pos.setY(i, Math.sin(dist * coffeeSurfaceMesh.scale.x * 12 - now * 2.5) * 0.007 * (1 - dist));
  }
  pos.needsUpdate = true;
}

function animateStream(active) {
  if (!dripMesh) return;
  if (!active) { dripMesh.visible = false; return; }
  dripMesh.visible = true;
  const t = animationTime * 4;
  dripMat.opacity = 0.48 + Math.sin(t) * 0.34;
  dripMesh.scale.x = 0.8 + Math.sin(t * 1.5) * 0.2;
  dripMesh.scale.z = dripMesh.scale.x;
}

function animateSteam(active, dt) {
  if (!active) {
    steamParticles.forEach(sp => { sp.visible = false; });
    return;
  }
  steamParticles.forEach(sp => {
    sp.visible = true;
    sp.position.y += sp.userData.vy * dt;
    sp.position.x += sp.userData.vx * dt;
    sp.position.z += sp.userData.vz * dt;
    if (sp.position.y > sp.userData.maxY) resetSteam(sp);
    const t = (sp.position.y - spray.y) / (sp.userData.maxY - spray.y);
    sp.material.opacity = t < 0.25 ? (t / 0.25) * 0.36 : (1 - t) * 0.36;
  });
}

export function animate({ phase, elapsed, paused }) {
  if (!spray) return;
  if (phase === 'done') {
    animateStream(false);
    animateSteam(false);
    return;
  }
  // Keep the effects at natural speed and skip time spent paused or offscreen.
  const now = performance.now();
  const dt = Math.min((now - (lastFrame ?? now)) / 1000, 0.1);
  lastFrame = paused ? undefined : now;
  animationTime += dt;
  const streamOn = phase === 'brewing' || phase === 'finishing';
  animateSurface();
  animateStream(streamOn);
  animateSteam((phase === 'heating' && elapsed > 15) || streamOn, dt);
}

export function resetAnimation() {
  lastFrame = undefined;
  animationTime = 0;
  if (dripMesh) { dripMesh.visible = false; dripMat.opacity = 0; }
  steamParticles.forEach(sp => { sp.visible = false; resetSteam(sp, true); });
}
