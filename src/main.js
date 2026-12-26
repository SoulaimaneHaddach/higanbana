import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Umbel } from './umbel.js';
import { FlowerPoints, BLOOM_AT, BLOOM_FOR, END } from './points.js';
import { Terminal } from './terminal.js';

const { clamp, damp } = THREE.MathUtils;
const STEM = 3.6;
const BLOOM_SECONDS = 3.2;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = (id) => document.getElementById(id);
const canvas = $('scene');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('error').hidden = false;
  $('terminal').hidden = true;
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

// `clock` runs the build from 0 to END. After that, `goal` opens and closes it.
let clock = 0;
let bloom = 0;
let shaped = -1;
let goal = 1;
let logged = 0;
const building = () => clock < END;
const number = (n) => n.toLocaleString('en');

function build() {
  clock = calm ? END : 0;
  bloom = calm ? 1 : 0;
  goal = 1;
  logged = 0;
  uniforms.burst.value = 0;
  uniforms.scan.value = -99;
}
function finish() {
  clock = END;
  bloom = 1;
  logged = flower.log.length;
  terminal.print(`${number(flower.count)} points placed`, 'done');
}
function setOpen(open) {
  if (building()) finish();
  goal = open ? 1 : 0;
  if (calm) bloom = goal;
}
function scatter() {
  if (building()) finish();
  if (!calm) uniforms.burst.value = 1;
}

const commands = {
  open: { about: 'open the flower', run: () => setOpen(true) },
  close: { about: 'fold it back into buds', run: () => setOpen(false) },
  scatter: { about: 'blow the points apart', run: scatter },
  build: { about: 'build it again from nothing', run: build },
  clear: { about: 'clear this text', run: () => terminal.clear() },
  help: {
    about: 'list the commands',
    run: () => Object.entries(commands).forEach(([name, c]) => terminal.print(`  ${name.padEnd(9)}${c.about}`)),
  },
};
const input = $('command');
const terminal = new Terminal({ log: $('log'), form: $('prompt'), input, commands });
$('shortcuts').addEventListener('click', (e) => {
  const name = e.target.closest('button')?.dataset.run;
  if (name) terminal.run(name);
});

const press = () => {
  if (building()) finish();
  else terminal.run(goal ? 'close' : 'open');
};
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('button')) return;
  if (e.code === 'Space' && !input.value) {
    e.preventDefault();
    if (!e.repeat) press();
  } else if (e.key.length === 1) input.focus(); // Typing anywhere goes to the prompt.
});

// A press that does not move is a click; anything else is a drag.
let down = null;
canvas.addEventListener('pointerdown', (e) => {
  down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener('pointerup', (e) => {
  if (down && e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) press();
  down = null;
});

// Moving the pointer pushes the air sideways, as seen from the camera.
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
    const before = clock;
    clock += dt;
    bloom = clamp((clock - BLOOM_AT) / BLOOM_FOR, 0, 1);
    if (before < BLOOM_AT && clock >= BLOOM_AT) uniforms.burst.value = 0.55;
    // The scan line climbs the finished flower once.
    uniforms.scan.value = -STEM + (clock - (END - 1.3)) * 5.2;
    writeLog();
    if (!building()) finish();
  } else {
    bloom += clamp(goal - bloom, -dt / BLOOM_SECONDS, dt / BLOOM_SECONDS);
    uniforms.scan.value = -99;
  }
  uniforms.burst.value = damp(uniforms.burst.value, 0, 2.1, dt);
  if (uniforms.burst.value < 0.002) uniforms.burst.value = 0;
}

// The log shows real points as they land: number, part, and position.
function writeLog() {
  const due = [];
  while (logged < flower.log.length && flower.log[logged].at <= clock) due.push(flower.log[logged++]);
  for (const { n, name } of due.slice(-3)) {
    const xyz = flower.place(n).map((v) => (v < 0 ? '' : ' ') + v.toFixed(3)).join(' ');
    terminal.print(`${n.toString(16).padStart(5, '0')} ${name.padEnd(9)}${xyz}`);
  }
}

function writeStatus() {
  const total = flower.count;
  const done = building() ? flower.landed(clock) : total;
  const cells = 24;
  const full = Math.floor((done / total) * cells);
  const text = `[${'#'.repeat(full)}${'.'.repeat(cells - full)}] ${number(done)}/${number(total)}`;
  if ($('status').textContent !== text) $('status').textContent = text;
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  uniforms.scale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
}
addEventListener('resize', resize);
resize();
// Narrow screens step back so the whole flower fits.
const distance = clamp(11 / Math.min(1, camera.aspect), 11, 23);
camera.position.set(0.3, 0.24, 0.92).normalize().multiplyScalar(distance).add(controls.target);
if (matchMedia('(pointer: fine)').matches) input.focus();

terminal.print('$ build', 'said');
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
  writeStatus();
  controls.update();

  const reach = controls.getDistance();
  // Up close, look at the flower rather than the middle of the plant.
  const lift = THREE.MathUtils.mapLinear(clamp(reach, 4, 10), 4, 10, 0.2, -0.75) - controls.target.y;
  controls.target.y += lift;
  camera.position.y += lift;
  camera.updateMatrixWorld();
  const half = reach * Math.tan((camera.fov * Math.PI) / 360);
  uniforms.view.value.set(half * camera.aspect, half, reach);
  uniforms.clock.value = clock;
  uniforms.time.value = calm ? 0 : t;
  uniforms.bloom.value = bloom;
  uniforms.push.value.set(sway.x, sway.z);
  renderer.render(scene, camera);
});
