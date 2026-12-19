import * as THREE from 'https://esm.sh/three@0.187.0';
import { OrbitControls } from 'https://esm.sh/three@0.187.0/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'https://esm.sh/three@0.187.0/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'https://esm.sh/three@0.187.0/addons/loaders/DRACOLoader.js';
import { reflections } from './reflections.js';

let renderer, camera, scene, controls;
const bodyMeshes = [];   // model meshes that respond to colour swatches

const bodyPrints = [];

function printMaterial(source) {
  const ink = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: source.side,
    map: source.map,
    transparent: !!source.map,
    depthWrite: !source.map,
    toneMapped: false,
  });
  if (source.map) {
    // The exported logos have baked-in ink colours. Keep only their alpha masks.
    ink.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        'diffuseColor.a *= texture2D(map, vMapUv).a;'
      );
    };
  }
  return ink;
}

let framePending = false;
let renderPending = false;
let onFrame;

export function requestRender() {
  renderPending = true;
  requestTick();
}

export function requestTick() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(render);
}

function render() {
  // Damping can emit another change during update, scheduling the next frame.
  framePending = false;
  // Consume this frame's request before the timer schedules the next one.
  const draw = renderPending;
  renderPending = false;
  onFrame();
  if (!draw) return;
  controls.update();
  renderer.render(scene, camera);
}

// Only the fixed key light and model meshes contribute to the shadow map.
function invalidateShadows() {
  renderer.shadowMap.needsUpdate = true;
  requestRender();
}

export function initScene(onTick) {
  onFrame = onTick;
  const canvas = document.getElementById('threejs-canvas');
  const wrapper = document.getElementById('canvas-wrapper');

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  // Keep the refraction buffer at CSS resolution on high-density screens.
  renderer.transmissionResolutionScale = 1 / renderer.getPixelRatio();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  canvas.addEventListener('webglcontextrestored', invalidateShadows);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 2.2;
  renderer.setClearColor(0x000000, 0);

  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
  camera.position.set(8.0, 2.2, 0.0);
  camera.lookAt(0, 1.8, 0);

  scene = new THREE.Scene();

  // Hemisphere gives wrap-around sky→ground ambient that eliminates dark faces
  scene.add(new THREE.HemisphereLight(0xfff8e7, 0x554433, 3.5));

  const key = new THREE.DirectionalLight(0xfff5e0, 4.0);
  key.position.set(4, 7, -4);
  key.castShadow = true;
  key.shadow.mapSize.width = 2048;
  key.shadow.mapSize.height = 2048;
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -1;
  key.shadow.camera.near = 0.1;
  key.shadow.camera.far = 22;
  scene.add(key);

  // Front fill
  const front = new THREE.DirectionalLight(0xffffff, 2.5);
  front.position.set(8, 2, 0);
  scene.add(front);

  // Left fill
  const left = new THREE.DirectionalLight(0xeef4ff, 2.0);
  left.position.set(3, 3, 6);
  scene.add(left);

  // Right fill
  const right = new THREE.DirectionalLight(0xfff0e0, 2.0);
  right.position.set(3, 3, -6);
  scene.add(right);

  // Back fill — stops the rear faces from being completely black
  const back = new THREE.DirectionalLight(0xffffff, 1.5);
  back.position.set(-7, 4, 0);
  scene.add(back);

  const rim = new THREE.DirectionalLight(0xffffff, 1.2);
  rim.position.set(-5, 6, 3);
  scene.add(rim);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    new THREE.ShadowMaterial({ opacity: 0.28 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.8, 0);
  controls.minDistance = 2;
  controls.maxDistance = 12;
  controls.maxPolarAngle = Math.PI * 0.84;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.saveState();
  controls.addEventListener('change', requestRender);
  document.getElementById('recenter-btn').addEventListener('click', () => {
    // Drain any remaining pan or rotation before restoring the saved view.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    controls.reset();
  });

  const resize = () => {
    const w = wrapper.clientWidth, h = wrapper.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep a minimum horizontal field of view in portrait without changing orbit distance.
    camera.zoom = Math.min(1, camera.aspect / 0.9);
    controls.zoom0 = camera.zoom;
    camera.updateProjectionMatrix();
    requestRender();
  };
  new ResizeObserver(resize).observe(wrapper);
  resize();
}

export function loadModel(onReady, onError) {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);
  loader.load(
    'moccamaster-optimized.glb',
    gltf => {
      dracoLoader.dispose();
      onReady(prepareModel(gltf.scene));
      // Three.js also compiles hidden meshes, including the stream and carafe liquids.
      renderer.compileAsync(scene, camera).catch(err => console.warn('Shader warmup failed:', err));
      invalidateShadows();
    },
    (xhr) => console.log(`Loading model… ${Math.round(xhr.loaded / xhr.total * 100)}%`),
    err => {
      dracoLoader.dispose();
      console.error('GLB load error:', err);
      onError();
    }
  );
}

function findDripTip(model) {
  // The bottom ring of Holder is the outlet. Its primitives are separate meshes.
  const ring = new THREE.Box3();
  const point = new THREE.Vector3();
  model.getObjectByName('Holder')?.traverse(child => {
    if (!child.isMesh) return;
    const positions = child.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld);
      if (point.y < ring.min.y) ring.makeEmpty();
      if (point.y <= ring.min.y) ring.expandByPoint(point);
    }
  });
  return ring.isEmpty() ? null : ring.getCenter(new THREE.Vector3());
}

function prepareModel(model) {
  const spray = new THREE.Vector3();   // sprayhead world position
  let lidY = 0;                 // world Y of carafe lid top
  let carafeRadius = 0.5;               // usable radius inside the carafe glass
  let fillHeight = 1.0;              // usable fill height, computed after model loads
  const carafeCenter = new THREE.Vector3();  // carafe group centre (world)

  // ── Scale to TARGET_H units tall, bottom at y = 0 ────────────────────────
  const TARGET_H = 3.6;
  const raw = new THREE.Box3().setFromObject(model);
  const rawSize = raw.getSize(new THREE.Vector3());
  const s = TARGET_H / rawSize.y;
  model.scale.setScalar(s);

  // Keep the calibrated scale, then exclude the hidden cord and its low-hanging
  // plug from placement. Box3 includes invisible children.
  model.getObjectByName('BezierCurve')?.removeFromParent();
  const machine = new THREE.Box3().setFromObject(model);
  const center = machine.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -machine.min.y, -center.z);

  // Enable shadows + collect body meshes (colour swatches)
  model.traverse(child => {
    if (!child.isMesh) return;
    child.castShadow = child.receiveShadow = true;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    // Kalk shares its black plastic material with other parts of the machine.
    if (child.name === 'Kalk' || ['Approved_rgb_1', 'moccamaster', 'techniworm_black'].includes(mat?.name)) {
      child.material = printMaterial(mat);
      child.material.color.set(0x000000);
      bodyPrints.push(child.material);
      return;
    }
    if (child.name === 'Warnings' || mat?.name === 'techniworm_white') {
      child.material = printMaterial(mat);
      return;
    }
    if (!mat?.color || mat.transparent) return;
    const b = mat.color.r + mat.color.g + mat.color.b;
    if (b > 0.55 && b < 2.85) { child.material = mat.clone(); bodyMeshes.push(child); }
  });

  // Add to scene then force a full world-matrix update so all child positions
  // are accurate before we traverse for glass / glow meshes.
  scene.add(model);
  scene.updateMatrixWorld(true);

  // ── Full bounding box (post-placement) ───────────────────────────────────
  const box = new THREE.Box3().setFromObject(model);
  const bCtr = box.getCenter(new THREE.Vector3());
  console.log(`[model] box  min=(${box.min.toArray().map(v => v.toFixed(2))})` +
    `  max=(${box.max.toArray().map(v => v.toFixed(2))})`);

  // ── Second traverse — accurate world positions now ────────────────────────
  const glassCandidates = [];

  model.traverse(child => {
    if (!child.isMesh) return;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (!mat || mat.isMeshBasicMaterial) return;
    const mn = (mat.name || '').toLowerCase();

    const mb = new THREE.Box3().setFromObject(child);
    const mc = mb.getCenter(new THREE.Vector3());
    const ms = mb.getSize(new THREE.Vector3());

    const isGlass = mat.transparent || (mat.transmission ?? 0) > 0.05 ||
      mn.includes('glass') || mn.includes('polycarbonate') ||
      mn.includes('crystal') || mn.includes('transp');

    if (isGlass) {
      const glMat = mat.clone();
      child.material = Array.isArray(child.material) ? [glMat] : glMat;
      glMat.transparent = true;
      glMat.depthWrite = false;
      // Keep glass in the transparent pass so it overlays the refracted water.
      glMat.envMap = reflections;
      glMat.envMapIntensity = 2.4;
      glMat.color.set(0x0b1014);
      glMat.roughness = 0.055;
      glMat.metalness = 0;
      glMat.opacity = 0.2;
      if ((glMat.transmission ?? 0) > 0) glMat.transmission = 0;
      glassCandidates.push({
        name: child.name, mesh: child, box: mb, center: mc,
        vol: ms.x * ms.y * ms.z
      });
    }
  });

  // ── Pick carafe position ──────────────────────────────────────────────────
  // Use the largest glass mesh whose centre is in the lower 65 % of the model
  // (filters out the water-reservoir window which is in the upper half).
  const carafeHit = glassCandidates
    .filter(g => g.center.y < box.max.y * 0.65)
    .sort((a, b) => b.vol - a.vol)[0];

  if (carafeHit) {
    console.log(`[carafe] using glass mesh "${carafeHit.name}"  vol=${carafeHit.vol.toFixed(4)}`);
    lidY = carafeHit.box.max.y;
    carafeCenter.copy(carafeHit.center);

    // Algebraic circle fit on glass mesh vertices (mid-section only, avoids spout/lid bias)
    {
      const gpos = carafeHit.mesh?.geometry?.attributes?.position;
      if (gpos) {
        const m4 = carafeHit.mesh.matrixWorld;
        const h = carafeHit.box.getSize(new THREE.Vector3()).y;
        const loY = carafeHit.box.min.y + h * 0.2;
        const hiY = carafeHit.box.max.y - h * 0.2;
        let sx = 0, sz = 0, sx2 = 0, sz2 = 0, sxz = 0, sx3 = 0, sz3 = 0, sx2z = 0, sxz2 = 0, n = 0;
        const tmp = new THREE.Vector3();
        for (let i = 0; i < gpos.count; i++) {
          tmp.fromBufferAttribute(gpos, i).applyMatrix4(m4);
          if (tmp.y < loY || tmp.y > hiY) continue;
          const x = tmp.x, z = tmp.z;
          sx += x; sz += z; sx2 += x * x; sz2 += z * z; sxz += x * z;
          sx3 += x * x * x; sz3 += z * z * z; sx2z += x * x * z; sxz2 += x * z * z; n++;
        }
        if (n > 3) {
          const A = 2 * (sx2 - sx * sx / n), B = 2 * (sxz - sx * sz / n), C = 2 * (sz2 - sz * sz / n);
          const D = sx3 + sxz2 - sx * (sx2 + sz2) / n, E = sz3 + sx2z - sz * (sx2 + sz2) / n;
          const det = A * C - B * B;
          if (Math.abs(det) > 1e-9) {
            carafeCenter.x = (D * C - B * E) / det;
            carafeCenter.z = (A * E - B * D) / det;
            console.log(`[glass fit] cx=${carafeCenter.x.toFixed(3)} cz=${carafeCenter.z.toFixed(3)} n=${n}`);
          }
        }
      }
    }

    // Pan's inner floor sits 0.0194 above the glass base at TARGET_H = 3.6.
    const floor = carafeHit.box.min.y + 0.021;
    carafeRadius = 0.587; // Inside the 32-sided glass wall (inner radius 0.5908).
    fillHeight = lidY - 0.1 - floor;
    carafeCenter.y = floor + fillHeight / 2;
    spray.set(carafeCenter.x, box.max.y * 0.87, carafeCenter.z);
  } else {
    // Fallback: carafe lives in the front third of the model depth
    console.log('[carafe] no glass mesh found — using depth fallback');
    const fz = box.max.z * 0.65;
    spray.set(bCtr.x, box.max.y * 0.87, fz);
    lidY = box.max.y * 0.62;
    carafeCenter.set(bCtr.x, box.max.y * 0.34, fz);
  }

  console.log(`[overlay] spray=(${spray.toArray().map(v => v.toFixed(2))})`);
  console.log(`[overlay] lidY=${lidY.toFixed(2)}  carafeCenter=(${carafeCenter.toArray().map(v => v.toFixed(2))})`);

  const tank = model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('Watr.Tank'));
  // Centre of the Pan.Lid tube entrance in the GLB's model coordinates.
  const tube = model.localToWorld(new THREE.Vector3(0, 0.18851, -0.06637));
  const dripTip = findDripTip(model) ?? new THREE.Vector3(tube.x, lidY, tube.z);
  return { scene, tank, modelScale: s, spray, dripTip, tube, lidY, carafeCenter, fillHeight, carafeRadius };
}

// ── Machine colour (applied to all body meshes found in the real model) ───────
export function setMachineColor(hexStr) {
  const col = new THREE.Color(hexStr);
  // Three.js stores linear RGB. Black and white have equal contrast near 0.179.
  const luminance = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
  const ink = luminance < 0.179 ? 0xffffff : 0x000000;
  bodyPrints.forEach(mat => mat.color.set(ink));
  bodyMeshes.forEach(m => { if (m.material?.color) m.material.color.set(col); });
  requestRender();
}
