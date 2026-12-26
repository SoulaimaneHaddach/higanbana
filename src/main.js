import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Umbel } from './umbel.js';
import { Flower, heightAt, BLOOM_AT, BLOOM_FOR, END } from './flower.js';
import { Mirror } from './mirror.js';

const { clamp, damp } = THREE.MathUtils;
const STEM = 2.4;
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
controls.enableDamping = true;
controls.zoomToCursor = true;
controls.minDistance = 0.35;
controls.maxDistance = 30;
controls.maxPolarAngle = 1.54;

const flower = new Flower(new Umbel({ seed: 11, stem: STEM }), renderer);
const uniforms = flower.uniforms;
const mirror = new Mirror(flower.reflection);
scene.add(mirror.surface, flower.object);

let clock = 0;
let bloom = 0;
let goal = 1;
let pace = 1;
let hurry = false;
const building = () => clock < END;

const SHOTS = [
  { at: 0, y: -1.35, distance: 7.4, tilt: 0.1, turn: 0.1 },
  { at: 2.3, y: -1.1, distance: 5.6, tilt: 0.1, turn: 0.35 },
  { at: 4.2, y: -0.7, distance: 5.4, tilt: 0.12, turn: 0.7 },
  { at: 6.8, y: 0.15, distance: 5, tilt: 0.16, turn: 1 },
  { at: BLOOM_AT - 0.6, y: 0.3, distance: 6.4, tilt: 0.3, turn: 1.25 },
  { at: BLOOM_AT + 2.4, y: 0.25, distance: 9, tilt: 0.45, turn: 1.8 },
  { at: END - 3.6, y: -1.45, distance: 14.6, tilt: 0.21, turn: 2.25 },
];
const view = {};
const aim = {};
const speed = {};
let touring = true;

function frame() {
  const wide = Math.max(1, (1.25 / camera.aspect) ** 0.75);
  const flat = Math.cos(view.tilt) * view.distance * wide;
  controls.target.set(0, view.y, 0);
  camera.position.set(Math.sin(view.turn) * flat, view.y + Math.sin(view.tilt) * view.distance * wide, Math.cos(view.turn) * flat);
}

function tour(dt) {
  if (!touring) return;
  const shot = SHOTS.findLast((s) => clock >= s.at);
  const pull = 2;
  for (const k of ['y', 'distance', 'tilt', 'turn']) {
    aim[k] = damp(aim[k], shot[k], 1.5, dt);
    const x = view[k] - aim[k];
    const slip = (speed[k] + pull * x) * dt;
    const fade = Math.exp(-pull * dt);
    speed[k] = (speed[k] - pull * slip) * fade;
    view[k] = aim[k] + (x + slip) * fade;
  }
  frame();
}

function build() {
  clock = calm ? END : 0;
  bloom = calm ? 1 : 0;
  goal = 1;
  pace = 1;
  hurry = false;
  touring = true;
  Object.assign(view, SHOTS.at(calm ? -1 : 0));
  Object.assign(aim, view);
  Object.assign(speed, { y: 0, distance: 0, tilt: 0, turn: 0 });
}

function press() {
  if (building()) return (hurry = true);
  goal = goal ? 0 : 1;
  if (calm) bloom = goal;
}
const ARROWS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const held = new Set();
const glide = new THREE.Vector2();
const step = new THREE.Vector3();
const axis = new THREE.Vector3();
addEventListener('keyup', (e) => held.delete(e.key));
addEventListener('blur', () => held.clear());

function moveView(dt) {
  let x = 0;
  let y = 0;
  for (const key of held) {
    x += ARROWS[key][0];
    y += ARROWS[key][1];
  }
  glide.set(damp(glide.x, x, 8, dt), damp(glide.y, y, 8, dt));
  const speed = controls.getDistance() * 0.2 * dt;
  step.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(glide.x * speed);
  step.add(axis.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(glide.y * speed)).add(controls.target);
  step.set(clamp(step.x, -4, 4), clamp(step.y, 0.05 - STEM, 2.5), clamp(step.z, -4, 4)).sub(controls.target);
  controls.target.add(step);
  camera.position.add(step);
}

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key in ARROWS) {
    e.preventDefault();
    held.add(e.key);
    touring = false;
  }
  if (e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    press();
  } else if (e.key.toLowerCase() === 'r') build();
});

let down = null;
canvas.addEventListener('wheel', () => (touring = false), { passive: true });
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
  if (e.buttons && !(down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6)) touring = false;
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
    pace = damp(pace, hurry ? 7 : 1, 3, dt);
    clock = Math.min(END, clock + dt * pace);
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
  mirror.resize(renderer.domElement.width, renderer.domElement.height);
}
addEventListener('resize', resize);
resize();
build();

const timer = new THREE.Timer();
timer.connect(document);
renderer.setAnimationLoop((now) => {
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 0.05);
  const t = timer.getElapsed();

  moveAir(dt, t);
  advance(dt);
  tour(dt);
  controls.update();
  moveView(dt);
  camera.updateMatrixWorld();

  flower.update(clock, bloom, calm ? 0 : t);
  uniforms.reach.value = Math.hypot(camera.position.x, camera.position.y - uniforms.rise.value, camera.position.z);
  uniforms.push.value.set(sway.x, sway.z);
  mirror.render(renderer, camera);
  renderer.render(scene, camera);
});
