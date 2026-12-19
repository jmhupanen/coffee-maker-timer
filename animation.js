import * as THREE from 'https://esm.sh/three@0.187.0';
import { CUPS_TO_COVER_BASE, PIPE_FILL_START, PUMP_START, TANK_LEVELS } from './timer.js';
import { reflections } from './reflections.js';

const TANK_DEPTH = 91;
let tankVolume;

let coffeeMesh, coffeeSurfaceMesh, coffeeSurfaceGeo, carafeGroup;
let waterMesh, waterSurfaceMat, bubbles, stream, drops;
const toTube = new THREE.Vector3();
let pipe, column, air;
const particle = new THREE.Object3D();
let coffeeProfile, surfaceWaves;
const darkCoffee = new THREE.Color(0x080403);
const SEGMENTS = 64;
function ringDirections(segments) {
  return Array.from({ length: segments + 1 }, (_, i) => {
    const angle = 2 * Math.PI * i / segments;
    return { sin: Math.sin(angle), cos: Math.cos(angle) };
  });
}
const bodyRing = ringDirections(SEGMENTS);
const streamRing = ringDirections(10);

// Inner glass cross-section measured from Pan, with clearance for the facets.
// Each pair is [height above the floor, radius] at the scene's model scale.
const BASE = [
  [0, 0.455], [0.0023, 0.465], [0.0088, 0.472], [0.0177, 0.475],
  [0.0347, 0.4755], [0.0444, 0.478], [0.0532, 0.484],
  [0.0586, 0.492], [0.0868, 0.569], [0.0974, 0.582], [0.1135, 0.587],
];
let steam;
const steamParticles = Array.from({ length: 30 }, (_, i) => ({ trail: i % 3 - 1 }));
let spray, lastFrame;
let animationTime = 0;

const lerp = (a, b, t) => a + (b - a) * t;

export function initAnimation({ scene, tank, modelScale, spray: sprayPosition, dripTip, tube, carafeCenter, fillHeight, carafeRadius }) {
  spray = sprayPosition;
  const liquid = { envMap: reflections, envMapIntensity: 1.6, ior: 1.333, roughness: 0.065 };
  const coffeeMat = new THREE.MeshPhysicalMaterial({ ...liquid, roughness: 0.14, transparent: true });
  // The light path across a round pot shortens toward its silhouette.
  // Tint just the diffuse component so window reflections stay neutral.
  coffeeMat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      float chord = abs(dot(normal, normalize(vViewPosition)));
      float amber = exp(-7.0 * chord);
      diffuseColor.rgb += vec3(0.095, 0.019, 0.002) * amber;
      diffuseColor.a *= 1.0 - 0.42 * amber;
    `);
  };
  const coffeeSurfaceMat = new THREE.MeshPhysicalMaterial({ ...liquid, vertexColors: true });
  const dripMat = new THREE.MeshPhysicalMaterial({
    ...liquid, color: 0x703009, transparent: true, opacity: 0.8,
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
  coffeeMesh.renderOrder = -1; // Draw the coffee before the transparent carafe glass.
  coffeeMesh.visible = false;
  coffeeMesh.position.y = -carafeH / 2;
  carafeGroup.add(coffeeMesh);

  coffeeSurfaceGeo = new THREE.RingGeometry(0, 1, SEGMENTS, 28).rotateX(-Math.PI / 2);
  const pos = coffeeSurfaceGeo.attributes.position;
  surfaceWaves = [];
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const edge = new THREE.Color(0x532407);
  const tint = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    surfaceWaves.push(waveProfile(x, z, r));
    tint.setHex(0x0c0503).lerp(edge, r ** 24).toArray(colors.array, i * 3);
  }
  coffeeSurfaceGeo.setAttribute('color', colors);
  coffeeSurfaceMesh = new THREE.Mesh(coffeeSurfaceGeo, coffeeSurfaceMat);
  coffeeSurfaceMesh.visible = false;
  carafeGroup.add(coffeeSurfaceMesh);

  const sphere = new THREE.SphereGeometry(1, 10, 7);
  bubbles = new THREE.InstancedMesh(sphere,
    new THREE.MeshPhysicalMaterial({ ...liquid, color: 0x995320 }), 28);
  bubbles.visible = false;
  bubbles.frustumCulled = false;
  carafeGroup.add(bubbles);

  stream = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.008, 1, streamRing.length - 1, 16, true), dripMat);
  stream.position.copy(dripTip);
  toTube.subVectors(tube, dripTip);
  stream.visible = false;
  scene.add(stream);
  drops = new THREE.InstancedMesh(sphere, dripMat, 3);
  drops.position.copy(stream.position);
  drops.visible = false;
  drops.frustumCulled = false;
  scene.add(drops);

  steam = buildSteam();
  steam.position.copy(spray);
  scene.add(steam);
  resetSteam();
  waterMesh = buildTankWater(liquid, tank, modelScale);
  buildPipeFlow(tank, liquid);
}

// Watr.Tank.003 has a 7 mm inner radius from Y 191 to 291 mm.
const PIPE_HEIGHT = 100;
const PIPE_RADIUS = 6.7;
// Lay out the train by edge gaps so longer bubbles have room to pulse.
const pipeBubbles = [];
let bubblePeriod = 0;
function addPipeBubble(radius, halfHeight, gap) {
  pipeBubbles.push({ offset: bubblePeriod + halfHeight, radius, halfHeight });
  bubblePeriod += 2 * halfHeight + gap;
}
for (let i = 0; i < 12; i++) {
  const lengthBias = 2 * Math.sin(i * 2.4 + 1);
  addPipeBubble(PIPE_RADIUS, 12 + lengthBias, 4.5 + 1.5 * Math.sin(i * 4));
  addPipeBubble(PIPE_RADIUS, 12 - lengthBias, 3 + Math.cos(i * 1.7));
  const radius = 2.5 + 0.4 * Math.sin(i * 3.7);
  addPipeBubble(radius, radius * 1.2, 3 + Math.sin(i * 2.1));
}
function buildPipeFlow(tank, liquid) {
  pipe = new THREE.Group();
  pipe.position.set(0, 0.1911, 0.14233);
  pipe.scale.setScalar(0.001);
  pipe.visible = false;
  tank?.add(pipe);

  column = new THREE.Mesh(new THREE.CylinderGeometry(PIPE_RADIUS, PIPE_RADIUS, 1, 24),
    new THREE.MeshPhysicalMaterial({
      ...liquid, color: 0x519bc0, transparent: true, opacity: 0.48, depthWrite: false,
    }));
  column.renderOrder = 1;
  air = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshPhysicalMaterial({
    ...liquid, color: 0x86bed0, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false,
  }), pipeBubbles.length);
  air.renderOrder = 2;
  air.frustumCulled = false;
  pipe.add(column, air);
}

function animatePipe(phase, elapsed) {
  pipe.visible = phase === 'brewing' || (phase === 'heating' && elapsed > PIPE_FILL_START);
  if (!pipe.visible) return;
  const progress = (elapsed - PIPE_FILL_START) / (PUMP_START - PIPE_FILL_START);
  const height = PIPE_HEIGHT * Math.min(1, progress);
  column.scale.y = height;
  column.position.y = height / 2;

  air.visible = phase === 'brewing';
  if (!air.visible) return;
  const time = (elapsed - PUMP_START) * 1.8;
  // Carry the bubbles together so the wide ones never pass through each other.
  const travel = pipeBubbles[0].offset + 2.5 + time * 105 + 2 * Math.sin(time * 9);
  for (let i = 0; i < air.count; i++) {
    const bubble = pipeBubbles[i];
    const y = Math.min(height, Math.max(0, travel - bubble.offset) % bubblePeriod);
    const radius = bubble.radius;
    const small = radius < PIPE_RADIUS;
    const halfHeight = bubble.halfHeight + (small ? 0 : Math.sin(i * 2 + time * 4));
    const scale = Math.min(1, y / halfHeight, (height - y) / halfHeight);
    const angle = i * 2.4 + time * 3;
    const offset = small ? 2.5 : 0;
    particle.position.set(offset * Math.cos(angle), y, offset * Math.sin(angle));
    particle.scale.set(radius, halfHeight, radius).multiplyScalar(scale);
    particle.updateMatrix();
    air.setMatrixAt(i, particle.matrix);
  }
  air.instanceMatrix.needsUpdate = true;
}

// Three r187 clears the transmission buffer to half-alpha white on transparent
// canvases. Remove that premultiplied white where the dark CSS backdrop shows.
function adaptWaterBackdrop(shader) {
  const transmission = THREE.ShaderChunk.transmission_pars_fragment.replace(
    'vec3 attenuatedColor = transmittance * transmittedLight.rgb;',
    `transmittedLight.rgb = max(vec3(0.0), transmittedLight.rgb - (1.0 - transmittedLight.a));
     vec3 attenuatedColor = transmittance * transmittedLight.rgb;`
  );
  shader.fragmentShader = shader.fragmentShader.replace('#include <transmission_pars_fragment>', transmission);
}

// Inner dimensions of Watr.Tank in millimetres, inset slightly from the walls.
function buildTankWater(liquid, tank, modelScale) {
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

  const curveSegments = 12;
  const { shape: outline, holes } = shape.extractPoints(curveSegments);
  const area = Math.abs(THREE.ShapeUtils.area(outline)) - Math.abs(THREE.ShapeUtils.area(holes[0]));
  const dx = 6.5, dy = 10.2;
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: TANK_DEPTH, bevelEnabled: false, curveSegments });
  const position = geometry.attributes.position;
  const empty = position.clone();
  for (let i = 0; i < position.count; i++) {
    if (position.getZ(i) === 0) continue;
    const x = position.getX(i), y = position.getY(i);
    empty.setZ(i, 0);
    // Widen the top rim along the tank's taper, keeping the tube vertical.
    if (Math.hypot(x, y - 2.1) > 16) {
      position.setXY(i, x + Math.sign(x) * dx, y + Math.sign(y) * dy);
    }
  }
  geometry.computeVertexNormals();
  // Interpolating toward the empty shape keeps the floor fixed at every level.
  geometry.morphAttributes.position = [empty];

  // Remove the flat upper cap. The inset surface and curved rim replace it.
  const sides = [];
  for (let i = 0; i < position.count; i += 3) {
    if (position.getZ(i) && position.getZ(i + 1) && position.getZ(i + 2)) continue;
    sides.push(i, i + 1, i + 2);
  }
  geometry.setIndex(sides);
  geometry.clearGroups();
  // Thickness uses local millimetres. Attenuation distance uses scene units.
  const water = {
    ...liquid, color: 0xc3ebf8, roughness: 0.045, transmission: 0.97,
    attenuationColor: 0x9bdeef, attenuationDistance: 2.5,
    transparent: true, depthWrite: false,
  };
  const waterMat = new THREE.MeshPhysicalMaterial({ ...water, thickness: 32 });
  const mesh = new THREE.Mesh(geometry, waterMat);
  waterSurfaceMat = new THREE.MeshPhysicalMaterial({
    ...water, thickness: TANK_DEPTH, transmission: 0.91,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
  const surface = new THREE.Mesh(waterSurface(shape, dx, dy), waterSurfaceMat);
  surface.morphTargetInfluences = mesh.morphTargetInfluences;
  waterMat.onBeforeCompile = waterSurfaceMat.onBeforeCompile = adaptWaterBackdrop;
  surface.renderOrder = 2;
  mesh.add(surface);
  // Within the transmission pass, draw the meniscus last.
  mesh.renderOrder = 1;
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.setScalar(0.001);
  mesh.position.set(0, TANK_LEVELS[0] / 1000, 0.14443);
  mesh.visible = false;
  tank?.add(mesh);

  // Integrate the expanding rectangle. Rounded corners and tube have constant area.
  mesh.updateWorldMatrix(true, false);
  const volumeScale = tank ? Math.abs(mesh.matrixWorld.determinant()) : (modelScale / 1000) ** 3;
  const width = 2 * (corners[0][0] + radius), depth = 2 * (corners[0][1] + radius);
  tankVolume = f => volumeScale * TANK_DEPTH * f *
    (area + (width * dy + depth * dx) * f + 4 * dx * dy * f * f / 3);
  return mesh;
}

// Both the outer wall and the tube pull the surface up at the contact line.
function waterSurface(shape, dx, dy) {
  const full = [], empty = [], indices = [];
  const { shape: outer, holes: [inner] } = shape.extractPoints(12);
  const faces = THREE.ShapeUtils.triangulateShape(outer, [inner]);
  for (const face of faces) indices.push(...face);
  const count = outer.length + inner.length;
  for (let row = 0; row <= 4; row++) {
    const t = row / 4;
    for (const loop of [outer, inner]) {
      const wall = loop === outer;
      const start = full.length / 3;
      for (let i = 0; i < loop.length; i++) {
        const { x, y } = loop[i];
        const inset = (1 - t) * (wall ? -0.035 : 0.12);
        const u = x * (1 + inset), v = y + (y - (wall ? 0 : 2.1)) * inset;
        empty.push(u, v, 0);
        full.push(u + (wall ? Math.sign(x) * dx : 0),
          v + (wall ? Math.sign(y) * dy : 0), TANK_DEPTH - 1.6 * (1 - t ** 3));
        if (!row) continue;
        const a = start + i, b = start + (i + 1) % loop.length;
        indices.push(a - count, a, b, a - count, b, b - count);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(full, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute(empty, 3)];
  return geo;
}

// Bake a softly feathered, rippled strand once for all camera-facing wisps.
function makeSteamTexture() {
  const size = 96;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let row = 0; row < size; row++) {
    const y = 2 * row / (size - 1) - 1;
    const bend = 0.18 * Math.sin(4 * y) + 0.06 * Math.sin(9 * y);
    for (let col = 0; col < size; col++) {
      const x = 2 * col / (size - 1) - 1;
      const ripple = Math.sin(13 * x + 5 * y + Math.sin(8 * y)) * Math.cos(7 * x - 9 * y);
      const envelope = (1 - y * y) ** 2 * (1 - x * x);
      const density = Math.exp(-7 * (x - bend) ** 2) * (0.78 + 0.22 * ripple);
      pixels[4 * (row * size + col) + 3] = 255 * envelope * density;
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Camera-facing quads keep the sprite proportions and rotation at every zoom.
function buildSteam() {
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry());
  for (const [name, size] of [['offset', 3], ['appearance', 4]]) {
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(
      new Float32Array(steamParticles.length * size), size
    ).setUsage(THREE.DynamicDrawUsage));
  }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { strand: { value: makeSteamTexture() } },
    vertexShader: `
      attribute vec3 offset;
      attribute vec4 appearance;
      varying vec2 vUv;
      varying float alpha;
      void main() {
        vUv = uv;
        alpha = appearance.w;
        float c = cos(appearance.z), s = sin(appearance.z);
        vec4 center = modelViewMatrix * vec4(offset, 1.0);
        center.xy += mat2(c, s, -s, c) * (position.xy * appearance.xy);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      uniform sampler2D strand;
      varying vec2 vUv;
      varying float alpha;
      void main() {
        gl_FragColor = vec4(1.0, 1.0, 1.0, alpha * texture2D(strand, vUv).a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

function seedWisp(w, age) {
  w.age = age;
  w.lifetime = 2.2 + Math.random() * 0.6;
  w.height = 1 + Math.random() * 0.3;
  w.width = 0.8 + Math.random() * 0.4;
  w.opacity = 0.065 + Math.random() * 0.05;
  w.spin = Math.random() - 0.5;
}

function resetSteam() {
  if (steam) steam.visible = false;
  steamParticles.forEach((w, i) => seedWisp(w, -i / steamParticles.length * 2.4));
}

// ── Animation helpers ─────────────────────────────────────────────────────────
function tankFill(remainingCups) {
  // Interpolate between marks as the tapered tank drains.
  const mark = remainingCups / 2;
  const lower = Math.floor(mark);
  const height = lerp(TANK_LEVELS[lower], TANK_LEVELS[Math.ceil(mark)], mark - lower);
  return (height - TANK_LEVELS[0]) / TANK_DEPTH;
}

// Each pair of rings encloses a polygonal frustum. Within it, volume
// interpolates linearly between the cubes of the two radii.
const unitArea = SEGMENTS * Math.sin(2 * Math.PI / SEGMENTS) / 2;
function coffeeHeight(volume) {
  for (let j = 2; j < coffeeProfile.length; j++) {
    const { x: a, y: bottom } = coffeeProfile[j - 1];
    const { x: b, y: top } = coffeeProfile[j];
    const capacity = unitArea * (top - bottom) * (a * a + a * b + b * b) / 3;
    if (volume <= capacity) {
      const r = Math.cbrt(lerp(a ** 3, b ** 3, volume / capacity));
      return bottom + 3 * volume / (unitArea * (a * a + a * r + r * r));
    }
    volume -= capacity;
  }
  return coffeeProfile.at(-1).y;
}

function setCoffeeLevel(brewedCups, volume) {
  // Grow in all three dimensions at first, easing out as the pool meets the glass.
  const t = Math.cbrt(Math.min(1, brewedCups / CUPS_TO_COVER_BASE));
  const spread = t * (1.5 - 0.5 * t * t);
  const height = coffeeHeight(volume / (spread * spread));
  const pos = coffeeMesh.geometry.attributes.position;
  let radius = 0;
  for (let j = 1; j < coffeeProfile.length; j++) {
    const point = coffeeProfile[j];
    const prev = coffeeProfile[j - 1];
    if (point.y <= height) radius = point.x;
    else if (prev.y < height) radius = lerp(prev.x, point.x, (height - prev.y) / (point.y - prev.y));

    const y = Math.min(height, point.y);
    for (let i = 0; i <= SEGMENTS; i++) {
      const { sin, cos } = bodyRing[i];
      pos.setXYZ(i * coffeeProfile.length + j, sin * radius * spread, y, cos * radius * spread);
    }
  }
  pos.needsUpdate = true;
  coffeeSurfaceMesh.position.y = coffeeMesh.position.y + height;
  coffeeSurfaceMesh.scale.set(radius * spread, Math.min(height / 0.015, 1), radius * spread);
}

export function updateFill({ cups, tankCups, fill }) {
  const waterFill = tankFill(tankCups);
  if (coffeeMesh && carafeGroup) {
    const brewedCups = fill * cups;
    coffeeMesh.visible = brewedCups > 0;
    coffeeSurfaceMesh.visible = coffeeMesh.visible;
    if (coffeeMesh.visible) setCoffeeLevel(brewedCups, tankVolume(tankFill(cups)) * fill);
    // A shallow pool lets more amber light through.
    const density = 1 - Math.exp(-brewedCups * 3);
    coffeeMesh.material.color.setHex(0x381806).lerp(darkCoffee, density);
    coffeeMesh.material.opacity = lerp(0.93, 0.995, density);
    // The surface dominates the view while the first drops spread across the base.
    coffeeSurfaceMesh.material.color.setRGB(1 + 1.5 * (1 - density), 2 - density, 1);
  }

  if (waterMesh) {
    waterMesh.visible = waterFill > 0;
    waterSurfaceMat.thickness = TANK_DEPTH * waterFill;
    waterMesh.morphTargetInfluences[0] = 1 - waterFill;
  }
}

function waveProfile(x, z, r) {
  return {
    rest: 0.006 * (r ** 22 - 1),
    amplitude: 0.005 * (1 - r),
    primary: 22 * r,
    secondary: 27 * Math.hypot(x - 0.13, z + 0.08),
  };
}

function surfaceHeight(profile, flow) {
  const { rest, amplitude, primary, secondary } = profile;
  const wave = Math.sin(primary - 9 * animationTime) + 0.55 * Math.sin(secondary - 7 * animationTime);
  return rest + flow * amplitude * wave;
}

// Accumulate area-weighted face normals directly in the indexed ring's packed buffers.
function updateSurfaceNormals() {
  const { position, normal } = coffeeSurfaceGeo.attributes;
  const p = position.array, n = normal.array, indices = coffeeSurfaceGeo.index.array;
  n.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2];
    const vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let j = i; j < i + 3; j++) {
      const k = 3 * indices[j];
      n[k] += x;
      n[k + 1] += y;
      n[k + 2] += z;
    }
  }
  coffeeSurfaceGeo.normalizeNormals();
  normal.needsUpdate = true;
}

function animateSurface(flow) {
  bubbles.visible = coffeeSurfaceMesh.visible && flow > 0;
  if (!coffeeSurfaceMesh.visible) return;
  const pos = coffeeSurfaceGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, surfaceHeight(surfaceWaves[i], flow));
  }
  pos.needsUpdate = true;
  updateSurfaceNormals();

  if (!bubbles.visible) return;
  const { position, scale } = coffeeSurfaceMesh;
  bubbles.position.copy(position);
  for (let i = 0; i < bubbles.count; i++) {
    const age = (animationTime / (3 + i % 4) + i * 0.618) % 1;
    const angle = i * 2.4 + age * 0.34;
    const r = 0.06 + 0.87 * Math.sqrt(age);
    const x = r * Math.cos(angle), z = r * Math.sin(angle);
    const size = flow * Math.min(1, scale.x / 0.15) * (0.006 + 0.003 * (i % 4)) * Math.min(1, age * 8, (1 - age) * 5);
    particle.position.set(x * scale.x, surfaceHeight(waveProfile(x, z, r), flow) * scale.y, z * scale.z);
    particle.scale.set(size, size * 0.55, size);
    particle.updateMatrix();
    bubbles.setMatrixAt(i, particle.matrix);
  }
  bubbles.instanceMatrix.needsUpdate = true;
}

const DRIP_SECONDS = 10;

// Follow the incline to the lid, then fall straight down the tube.
function pourProgress(distance) {
  return Math.min(1, distance / -toTube.y);
}

function animateStream(flow, remaining) {
  const { radialSegments, heightSegments } = stream.geometry.parameters;
  // The first ring vertex is the moving center of the coffee surface.
  const level = coffeeSurfaceMesh.visible
    ? coffeeSurfaceMesh.position.y + coffeeSurfaceGeo.attributes.position.getY(0) * coffeeSurfaceMesh.scale.y
    : coffeeMesh.position.y;
  const height = drops.position.y - (carafeGroup.position.y + level);
  const pouring = height > 0 && flow > 0;
  stream.visible = pouring && remaining > DRIP_SECONDS;
  drops.visible = pouring && remaining <= DRIP_SECONDS;
  if (stream.visible) {
    stream.scale.y = height;
    stream.position.y = drops.position.y - height / 2;
    const pos = stream.geometry.attributes.position;
    for (let row = 0; row <= heightSegments; row++) {
      const t = row / heightSegments;
      const progress = pourProgress(t * height);
      const phase = t * 9 - animationTime * 17;
      const width = (0.014 - 0.006 * t) * (1 + 0.13 * Math.sin(phase)) *
        Math.sqrt(flow);
      const drift = 0.003 * t * Math.sin(phase * 0.6);
      for (let i = 0; i <= radialSegments; i++) {
        const { sin, cos } = streamRing[i];
        pos.setXYZ(row * (radialSegments + 1) + i,
          width * sin + drift + toTube.x * progress,
          0.5 - t, width * cos + toTube.z * progress);
      }
    }
    pos.needsUpdate = true;
    stream.geometry.computeVertexNormals();
  }
  if (drops.visible) {
    for (let i = 0; i < drops.count; i++) {
      const age = (animationTime * 1.7 + i / drops.count) % 1;
      // Keep individual drops visible until the last half second of drainage.
      const size = 0.013 * Math.min(1, age * 8, remaining / 0.5);
      const distance = height * age * age;
      const progress = pourProgress(distance);
      particle.position.set(toTube.x * progress, -distance, toTube.z * progress);
      particle.scale.set(size, size * (1 + age), size);
      particle.updateMatrix();
      drops.setMatrixAt(i, particle.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }
}

function animateSteam(active, dt) {
  steam.visible = active;
  if (!active) return;
  const { offset, appearance } = steam.geometry.attributes;
  let count = 0;
  for (const w of steamParticles) {
    w.age += dt;
    if (w.age < 0) continue;
    if (w.age >= w.lifetime) seedWisp(w, w.age - w.lifetime);
    const t = w.age / w.lifetime;
    const rise = w.height * t;
    // Delay the shared currents with height so curls travel up the plume.
    const wave = animationTime * 2.3 - rise * 7 + w.trail * 0.8;
    const drift = Math.sin(animationTime * 0.85 - rise * 2);
    offset.setXYZ(count,
      0.05 * w.trail + t * (0.12 * Math.cos(wave) + 0.08 * drift),
      0.05 + rise,
      0.06 * w.trail + t * (0.15 * Math.sin(wave) + 0.16 * drift)
    );
    const rotation = w.spin * (0.3 + t) + 0.35 * Math.cos(wave);
    const opacity = w.opacity * THREE.MathUtils.smoothstep(t, 0, 0.18)
      * (1 - THREE.MathUtils.smoothstep(t, 0.18, 1));
    appearance.setXYZW(count++, (0.16 + 0.48 * t) * w.width, 0.34 + 0.45 * t, rotation, opacity);
  }
  steam.geometry.instanceCount = count;
  offset.needsUpdate = appearance.needsUpdate = true;
}

const STEAM_START = 35;

export function animate({ phase, elapsed, paused, remaining, flow = 0, speed = 1 }) {
  if (!spray) return;
  // Cap long frame gaps before scaling. A speed change starts at this frame.
  const now = performance.now();
  const dt = lastFrame ? Math.min((now - lastFrame.time) / 1000, 0.1) * lastFrame.rate : 0;
  lastFrame = paused ? undefined : { time: now, rate: Math.min(speed, 5) };
  animationTime += dt;
  animatePipe(phase, elapsed ?? PUMP_START);
  animateSurface(flow);
  animateStream(flow, remaining);
  animateSteam(elapsed >= STEAM_START && (phase === 'brewing' || phase === 'finishing'), dt);
}

export function resetAnimation() {
  if (pipe) pipe.visible = false;
  lastFrame = undefined;
  animationTime = 0;
  if (stream) animateStream(0);
  if (bubbles) bubbles.visible = false;
  resetSteam();
}
