import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Umbel } from './umbel.js';
import { Flower, BLOOM_AT, BLOOM_FOR, END, LOOP } from './flower.js';
import { Mirror } from './mirror.js';
import { Snow } from './snow.js';
import { Drops } from './drops.js';
import { Sound } from './sound.js';

const { clamp, damp, smootherstep } = THREE.MathUtils;
const STEM = 2;
const BLOOM_SECONDS = 3.2;
const FADE_FOR = 3;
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

const NIGHT = new THREE.Color('#08090a');
const BLUE = new THREE.Color('#050914');
const DAWN = new THREE.Color('#0f0506');
const scene = new THREE.Scene();
scene.background = new THREE.Color().copy(NIGHT);
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.zoomToCursor = true;
controls.minDistance = 0.35;
controls.maxDistance = 30;
controls.maxPolarAngle = 1.54;

const flower = new Flower(new Umbel({ seed: 11, stem: STEM }), renderer);
const uniforms = flower.uniforms;
const drops = new Drops(flower);
const sound = new Sound();
const mirror = new Mirror(drops.ring, -STEM, flower.reflection, drops.reflection);
scene.add(mirror.surface, flower.object, new Snow(uniforms, STEM).object, drops.object);

let clock = 0;
let bloom = 0;
let goal = 1;
let pace = 1;
let hurry = false;
let rest = 0;
let typing = '';
let next = null;
let fade = 0;
const building = () => clock < END;

const SHOTS = [
  { at: 0, y: -0.95, distance: 7.4, tilt: 0.1, turn: 0.1 },
  { at: 2.3, y: -0.7, distance: 5.6, tilt: 0.1, turn: 0.35 },
  { at: 4.2, y: -0.45, distance: 5.4, tilt: 0.12, turn: 0.7 },
  { at: 5.6, y: -0.85, distance: 6.6, tilt: 0.24, turn: 0.95 },
  { at: BLOOM_AT - 1.9, y: 0.4, distance: 5.8, tilt: 0.34, turn: 1.25 },
  { at: BLOOM_AT + 2.4, y: 0.45, distance: 7.8, tilt: 0.46, turn: 1.75 },
  { at: BLOOM_AT + 5.6, y: 0.35, distance: 9.2, tilt: 0.4, turn: 2.2 },
  { at: END - 3.3, y: -0.8, distance: 10.7, tilt: 0.21, turn: 2.6 },
].map(({ distance, ...shot }) => ({ x: 0, z: 0, zoom: Math.log(distance), ...shot }));
const CLOSE = [2.3, 0.75];
const view = {};
const aim = {};
const speed = {};
let touring = true;
let visit = null;

const roomy = () => Math.max(1, (1.25 / camera.aspect) ** 0.75);

function frame() {
  controls.target.set(view.x, view.y, view.z);
  camera.position.setFromSphericalCoords(Math.exp(view.zoom) * roomy(), Math.PI / 2 - view.tilt, view.turn).add(controls.target);
}

function tour(dt) {
  if (!touring) return;
  const shot = visit ?? SHOTS.findLast((s) => clock >= s.at);
  const pull = visit ? 4.5 : 2;
  for (const k of ['x', 'y', 'z', 'zoom', 'tilt', 'turn']) {
    aim[k] = damp(aim[k], shot[k], visit ? 3.5 : 1.5, dt);
    const x = view[k] - aim[k];
    const slip = (speed[k] + pull * x) * dt;
    const decay = Math.exp(-pull * dt);
    speed[k] = (speed[k] - pull * slip) * decay;
    view[k] = aim[k] + (x + slip) * decay;
  }
  frame();
}

function settle() {
  Object.assign(aim, view);
  Object.assign(speed, { x: 0, y: 0, z: 0, zoom: 0, tilt: 0, turn: 0 });
}

const pointer = new THREE.Vector2();
const angles = new THREE.Spherical();
const offset = new THREE.Vector3();
const toward = new THREE.Vector3();
const seat = new THREE.Vector3();

function take(goal) {
  if (!touring) {
    angles.setFromVector3(offset.subVectors(camera.position, controls.target));
    const { x, y, z } = controls.target;
    Object.assign(view, { x, y, z, zoom: Math.log(angles.radius / roomy()), tilt: Math.PI / 2 - angles.phi, turn: angles.theta });
    settle();
  }
  const spin = Math.PI * 2;
  visit = { ...goal, turn: goal.turn + Math.round((view.turn - goal.turn) / spin) * spin };
  touring = true;
  if (calm) {
    Object.assign(view, visit);
    settle();
  }
}

function comeClose({ point, normal }, distance) {
  offset.subVectors(camera.position, point).normalize();
  if (normal && normal.dot(offset) < 0) normal.negate();
  for (const face of normal ? [0.6, 0.3, 0] : [0]) {
    toward.copy(offset).multiplyScalar(1 - face);
    if (normal) toward.addScaledVector(normal, face);
    angles.setFromVector3(toward);
    angles.phi = clamp(angles.phi, 0.12, 1.5);
    seat.setFromSphericalCoords(distance, angles.phi, angles.theta).add(point);
    if (flower.clear(point, seat)) break;
  }
  const { x, y, z } = point;
  take({ x, y, z, zoom: Math.log(distance / roomy()), tilt: Math.PI / 2 - angles.phi, turn: angles.theta });
}

function visitSpot(e) {
  if (building()) return press();
  const box = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
  const hit = flower.pick(pointer, camera, (e.pointerType === 'touch' ? 60 : 36) / box.height);
  const away = camera.position.distanceTo(hit ? hit.point : controls.target);
  const closer = CLOSE.find((d) => away > d * 1.6);
  if (hit && closer) return comeClose(hit, closer);
  if (!hit && away > CLOSE[0] * 1.6) return press();
  angles.setFromVector3(offset.subVectors(camera.position, controls.target));
  take({ ...SHOTS.at(-1), turn: angles.theta });
}

function restart() {
  clock = calm ? END : 0;
  bloom = calm ? 1 : 0;
  goal = 1;
  pace = 1;
  hurry = false;
  rest = 0;
}

function build() {
  restart();
  drops.reset();
  touring = true;
  visit = null;
  Object.assign(view, SHOTS.at(calm ? -1 : 0));
  settle();
}

function press() {
  if (building()) return (hurry = true);
  goal = goal ? 0 : 1;
  if (calm) bloom = goal;
}

function speak(list) {
  next = { words: list };
}

function change(dt) {
  if (!next) return;
  fade = Math.min(1, fade + dt / FADE_FOR);
  if (fade < 1) return;
  flower.setWords(next.words);
  drops.words = flower.words;
  next = null;
  fade = 0;
  restart();
  touring = true;
  visit = null;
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
  sound.arm();
  if (e.key in ARROWS) {
    e.preventDefault();
    held.add(e.key);
    touring = false;
    return;
  }
  if (e.key === 'Backspace') {
    e.preventDefault();
    typing = typing.slice(0, -1);
    return;
  }
  if (e.repeat) return;
  if (e.key === 'Enter') {
    if (typing) speak(typing.split(' ').filter(Boolean).map((w) => w.slice(0, 14)).slice(0, 16));
    typing = '';
  } else if (e.key === 'Escape') {
    if (typing) typing = '';
    else speak(null);
  } else if (e.key === '`') {
    sound.toggle();
  } else if (e.key === ' ') {
    e.preventDefault();
    if (!typing) press();
    else if (!typing.endsWith(' ')) typing += ' ';
  } else if (/^[a-z]$/i.test(e.key) && typing.length < 120) {
    typing += e.key.toLowerCase();
  }
});

addEventListener('pointerdown', () => sound.arm());

let down = null;
canvas.addEventListener('wheel', () => (touring = false), { passive: true });
canvas.addEventListener('pointerdown', (e) => {
  down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener('pointerup', (e) => {
  if (down && e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) visitSpot(e);
  down = null;
});

canvas.addEventListener('pointermove', (e) => {
  if (e.buttons && !(down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6)) touring = false;
});

function advance(dt) {
  if (building()) {
    pace = damp(pace, hurry ? 7 : 1, 3, dt);
    clock = Math.min(END, clock + dt * pace);
    bloom = clamp((clock - BLOOM_AT) / BLOOM_FOR, 0, 1);
  } else {
    bloom += clamp(goal - bloom, -dt / BLOOM_SECONDS, dt / BLOOM_SECONDS);
    rest += dt;
    if (!calm && !next && rest > LOOP.at + LOOP.dissolve + LOOP.gone) restart();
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
  const dt = clamp(timer.getDelta(), 0, 0.05);
  const t = timer.getElapsed();

  advance(dt);
  change(dt);
  tour(dt);
  controls.update();
  moveView(dt);
  camera.updateMatrixWorld();

  const sinking = calm ? 0 : smootherstep(rest, LOOP.at, LOOP.at + LOOP.dissolve);
  const dissolve = Math.max(sinking, smootherstep(fade, 0, 1));
  flower.update(clock, bloom, calm ? 0 : t, calm ? 0 : rest, dissolve);
  uniforms.reach.value = Math.hypot(camera.position.x, camera.position.y - uniforms.rise.value, camera.position.z);
  scene.background.copy(NIGHT).lerp(BLUE, smootherstep(bloom, 0, 0.6)).lerp(DAWN, smootherstep(bloom, 0.5, 1));
  if (!calm && drops.update(dt, bloom === 1)) sound.drop();
  if (building() && clock > 0.6 && Math.random() < dt * 7) sound.note();
  mirror.render(renderer, camera);
  renderer.render(scene, camera);
});
