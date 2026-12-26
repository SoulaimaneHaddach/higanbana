import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Umbel } from './umbel.js';
import { FlowerPoints, BLOOM_AT, BLOOM_FOR, END } from './points.js';

const { clamp, damp } = THREE.MathUtils;
const STEM = 3.6;
const BLOOM_SECONDS = 3.2;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const canvas = document.getElementById('scene');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('error').hidden = false;
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color('#08090a');
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, -0.75, 0);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 1.6;
controls.maxDistance = 26;

const umbel = new Umbel({ seed: 11, stem: STEM });
const flower = new FlowerPoints(umbel);
const uniforms = flower.uniforms;
scene.add(flower.object);

let clock = 0;
let bloom = 0;
let shaped = -1;
let goal = 1;
const building = () => clock < END;

function build() {
  clock = calm ? END : 0;
  bloom = calm ? 1 : 0;
  goal = 1;
}
function finish() {
  clock = END;
  bloom = 1;
}

function press() {
  if (building()) return finish();
  goal = goal ? 0 : 1;
  if (calm) bloom = goal;
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    press();
  } else if (e.key.toLowerCase() === 'r') build();
});

let down = null;
canvas.addEventListener('pointerdown', (e) => {
  down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener('pointerup', (e) => {
  if (down && e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) press();
  down = null;
});

const wind = { x: 0, z: 0 };
const sway = { x: 0, z: 0, vx: 0, vz: 0 };
const right = new THREE.Vector3();
canvas.addEventListener('pointermove', (e) => {
  if (calm || e.buttons || e.pointerType === 'touch') return;
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  const force = clamp(e.movementX * 0.012, -0.5, 0.5);
  wind.x = clamp(wind.x + right.x * force, -1.6, 1.6);
  wind.z = clamp(wind.z + right.z * force, -1.6, 1.6);
});

function moveAir(dt, t) {
  wind.x = damp(wind.x, 0, 4, dt);
  wind.z = damp(wind.z, 0, 4, dt);
  const breeze = calm ? 0 : 0.045 * Math.sin(t * 0.7) + 0.03 * Math.sin(t * 1.63 + 1);
  for (const k of ['x', 'z']) {
    const pull = (wind[k] + breeze * (k === 'x' ? 1 : 0.6) - sway[k]) * 22;
    sway[`v${k}`] = (sway[`v${k}`] + pull * dt) * Math.exp(-2.6 * dt);
    sway[k] += sway[`v${k}`] * dt;
  }
}

function advance(dt) {
  if (building()) {
    clock += dt;
    bloom = clamp((clock - BLOOM_AT) / BLOOM_FOR, 0, 1);
  } else {
    bloom += clamp(goal - bloom, -dt / BLOOM_SECONDS, dt / BLOOM_SECONDS);
  }
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  uniforms.scale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
}
addEventListener('resize', resize);
resize();
const distance = clamp(11 / Math.min(1, camera.aspect), 11, 23);
camera.position.set(0.3, 0.24, 0.92).normalize().multiplyScalar(distance).add(controls.target);
build();

const timer = new THREE.Timer();
timer.connect(document);
renderer.setAnimationLoop((now) => {
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 0.05);
  const t = timer.getElapsed();

  moveAir(dt, t);
  advance(dt);
  if (bloom !== shaped) {
    umbel.update(bloom);
    flower.reshape();
    shaped = bloom;
  }
  controls.update();

  const reach = controls.getDistance();
  const lift = THREE.MathUtils.mapLinear(clamp(reach, 4, 10), 4, 10, 0.2, -0.75) - controls.target.y;
  controls.target.y += lift;
  camera.position.y += lift;
  camera.updateMatrixWorld();
  uniforms.reach.value = reach;
  uniforms.clock.value = clock;
  uniforms.time.value = calm ? 0 : t;
  uniforms.bloom.value = bloom;
  uniforms.push.value.set(sway.x, sway.z);
  renderer.render(scene, camera);
});
