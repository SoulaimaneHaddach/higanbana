import * as THREE from 'three';
import { random, OPENING } from './umbel.js';
import { wordAtlas, WORDS, POEM } from './words.js';

const { clamp, lerp, smootherstep, smoothstep } = THREE.MathUtils;
const ray = new THREE.Raycaster();
const spot = new THREE.Vector3();
const WIDTH = 256;
const SHAPES = 64;
const FLIGHT = 1.7;
const FLOATING = 28;
const SHORT = 0.9;
const RISE_AT = 5.2;
const RISE_FOR = 4.2;
export const BLOOM_AT = 11.4;
export const BLOOM_FOR = OPENING.total;
const WAKE_AT = 10.5;
export const END = BLOOM_AT + 10.8;
export const LOOP = { at: 46, dissolve: 6, gone: 1.2 };
const SHED = { first: 3, every: 14, out: 5, hold: 1.5, back: 6.5 };

const KINDS = {
  stem: { id: 0, rows: 15, tall: 0.035 },
  bract: { id: 1, rows: 8, tall: 0.032, length: 0.62 },
  stalk: { id: 2, rows: 10, tall: 0.033, length: 0.62 },
  tepal: { id: 3, rows: 7, tall: 0.033, length: 1.2 },
  stamen: { id: 4, rows: 1, tall: 0.036, length: 2.4 },
  anther: { id: 5, rows: 5, tall: 0.032, length: 0.17 },
};

export const heightAt = (clock, stem) => SHORT + (stem - SHORT) * smootherstep(clock, RISE_AT, RISE_AT + RISE_FOR);

export function shedding(rest, petals) {
  const t = rest - SHED.first;
  if (t < 0) return { id: -1, amount: 0 };
  const cycle = Math.floor(t / SHED.every);
  const local = t - cycle * SHED.every;
  const hold = SHED.out + SHED.hold;
  const amount = local < SHED.out
    ? smoothstep(local, 0, SHED.out)
    : local < hold
      ? 1
      : 1 - smoothstep(local, hold, hold + SHED.back);
  return { id: (cycle * 13 + 5) % petals, amount };
}

export class Flower {
  constructor(umbel, renderer) {
    const { stem } = umbel;
    const { places, facings } = recordShapes(umbel);
    this.stem = stem;
    this.umbel = umbel;
    this.renderer = renderer;
    this.petals = umbel.florets.length * 6;
    this.shapes = places.image.data;
    this.tips = findTips(umbel);
    this.solid = new THREE.Mesh(umbel.geometry.clone(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.uniforms = {
      places: { value: places },
      facings: { value: facings },
      atlas: { value: null },
      clock: { value: 0 },
      time: { value: 0 },
      bloom: { value: 0 },
      rise: { value: 0 },
      scale: { value: 1 },
      reach: { value: 10 },
      stem: { value: stem },
      shed: { value: new THREE.Vector2(-1, 0) },
      dissolve: { value: 0 },
    };

    this.geometry = new THREE.BufferGeometry();
    this.meshes = [];
    const layer = (defines, options) => {
      const material = new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        defines,
        side: THREE.DoubleSide,
        ...options,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      return mesh;
    };
    const light = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    const layers = (defines) => {
      const group = new THREE.Group();
      group.add(layer({ ...defines, SOLID: 1 }, { alphaToCoverage: true }));
      group.add(layer({ ...defines, FLYING: 1 }, light));
      if (!defines.MIRROR) group.add(layer({ TRAIL: 1 }, light));
      return group;
    };
    this.object = layers({});
    this.reflection = layers({ MIRROR: 1 });
    this.setWords(null);
  }

  setWords(typed) {
    const { atlas, entries } = wordAtlas(this.renderer, typed ?? [...WORDS, ...POEM]);
    this.words = typed ? entries : entries.slice(0, WORDS.length);
    const lines = typed ? null : entries.slice(WORDS.length);
    this.uniforms.atlas.value?.dispose();
    this.uniforms.atlas.value = atlas;
    const geometry = writeWords(this.umbel, this.words, lines);
    this.geometry.dispose();
    this.geometry = geometry;
    for (const mesh of this.meshes) mesh.geometry = geometry;
  }

  update(clock, bloom, time, rest, dissolve) {
    const { uniforms } = this;
    uniforms.clock.value = clock;
    uniforms.bloom.value = bloom;
    uniforms.time.value = time;
    uniforms.dissolve.value = dissolve;
    const { id, amount } = shedding(rest, this.petals);
    uniforms.shed.value.set(amount > 0 ? id : -1, amount);
    uniforms.rise.value = heightAt(clock, this.stem) - this.stem;
    for (const { children } of [this.object, this.reflection]) children.slice(1).forEach((c) => (c.visible = clock < END));
  }

  pose() {
    const { stem, shapes, uniforms } = this;
    const { array } = this.solid.geometry.attributes.position;
    const layer = shapes.length / SHAPES;
    const k = uniforms.bloom.value * (SHAPES - 1);
    const low = Math.floor(k);
    const high = Math.min(SHAPES - 1, low + 1);
    for (let i = 0, j = 0; i < array.length; i += 3, j += 4) {
      const [x, y, z] = [0, 1, 2].map((c) => lerp(shapes[low * layer + j + c], shapes[high * layer + j + c], k - low));
      const bent = clamp(y / stem + 1, 0, 1);
      array[i] = x + bent * bent * (1 - bent) * 0.7;
      array[i + 1] = y;
      array[i + 2] = z;
    }
    this.solid.geometry.computeBoundingSphere();
  }

  pick(pointer, camera, slack) {
    this.pose();
    ray.setFromCamera(pointer, camera);
    ray.far = Infinity;
    const [hit] = ray.intersectObject(this.solid);
    if (hit) return { point: hit.point, normal: hit.face.normal.clone() };
    const { array } = this.solid.geometry.attributes.position;
    let best = slack;
    let point = null;
    for (let i = 0; i < array.length; i += 3) {
      spot.fromArray(array, i).project(camera);
      if (spot.z > 1) continue;
      const gap = Math.hypot((spot.x - pointer.x) * camera.aspect, spot.y - pointer.y);
      if (gap >= best) continue;
      best = gap;
      point = new THREE.Vector3().fromArray(array, i);
    }
    return point && { point, normal: null };
  }

  clear(point, from) {
    const way = spot.subVectors(point, from);
    ray.far = way.length() - 0.04;
    ray.set(from, way.normalize());
    return !ray.intersectObject(this.solid).length;
  }
}

function findTips(umbel) {
  return umbel.parts
    .filter(({ kind }) => kind === 'tepal' || kind === 'anther')
    .map(({ kind, first, rows, cols }) => {
      const row = kind === 'tepal' ? rows - 3 : 2;
      return new THREE.Vector3().fromArray(umbel.positions, (first + row * cols + (cols >> 1)) * 3);
    });
}

function writeWords(umbel, words, lines) {
  const rnd = random(3);
  const { stem } = umbel;
  const floor = -stem;
  const emerges = (depth) => {
    let t = RISE_AT;
    while (heightAt(t, stem) < depth && t < RISE_AT + RISE_FOR) t += 0.02;
    return t;
  };
  const grid = [];
  const cell = [];
  const life = [];
  const from = [];
  const glyph = [];
  const petal = [];

  for (const piece of umbel.parts) {
    const kind = KINDS[piece.kind];
    const length = kind.length ?? stem;
    const arm = piece.floret < 0 ? 0 : umbel.florets[piece.floret].azimuth;
    const owner = piece.kind === 'tepal' ? piece.floret * 6 + piece.item : -1;
    for (let row = 0; row < kind.rows; row++) {
      const line = [];
      const gaps = [];
      let total = 0;
      while (total < length - kind.tall) {
        const word = lines && piece.kind === 'tepal' ? lines[piece.item % lines.length] : words[Math.floor(rnd() * words.length)];
        const gap = piece.kind === 'stem' && rnd() < 0.34 ? 0.02 + 0.07 * rnd() : 0;
        line.push(word);
        gaps.push(gap);
        total += word.aspect * kind.tall + gap;
      }
      let s = 0;
      for (const [i, word] of line.entries()) {
        const end = s + (word.aspect * kind.tall) / total;
        const middle = (s + end) / 2;
        grid.push(piece.first, piece.rows, piece.cols, piece.closed ? 1 : 0);
        cell.push(s, end, row / kind.rows, (row + 1) / kind.rows);
        glyph.push(...word.rect);
        const depth = (1 - middle) * stem;
        const edge = Math.abs(((row + 0.5) / kind.rows) * 2 - 1);
        const order = piece.floret < 0 ? 0 : umbel.florets[piece.floret].order;
        const late = piece.kind === 'stamen' || piece.kind === 'anther' || (piece.kind === 'tepal' && piece.item % 2 === 1);
        const start = late
          ? BLOOM_AT + order * OPENING.gap + unfold(piece, middle, edge) + rnd() * 0.3 - FLIGHT
          : takeOff(piece, middle, edge, depth, rnd, emerges);
        life.push(start, kind.id, rnd(), arm);
        from.push(...(late ? around(arm, rnd) : origin(piece.kind, depth, floor, rnd)), 0);
        petal.push(owner);
        s = end + gaps[i] / total;
      }
    }
  }

  const count = life.length / 4;
  const used = new Set();
  const name = (i) => `${glyph[i * 4]} ${glyph[i * 4 + 1]}`;
  const pick = (id, amount) => {
    const all = [];
    for (let i = 0; i < count; i++) if (life[i * 4 + 1] === id && life[i * 4] < BLOOM_AT - 2) all.push(i);
    return Array.from({ length: amount }, (_, k) => {
      let i = Math.floor(((k + rnd() * 0.6) / amount) * all.length);
      for (let tries = 0; tries < 40 && used.has(name(all[i])); tries++) i = (i + 1) % all.length;
      used.add(name(all[i]));
      return all[i];
    });
  };
  const floating = [...pick(0, FLOATING - 11), ...pick(3, 11)];
  const taken = [];
  for (const i of floating) {
    let best = null;
    let room = -1;
    for (let k = 0; k < 240; k++) {
      const z = 1.6 - rnd() * 4.2;
      const wide = 2.9 - z * 0.42;
      const spot = [(rnd() - 0.5) * 2 * wide, floor + 0.2 + rnd() * (2.7 - z * 0.2), z];
      const seen = [(spot[0] - z * 0.2) / (6.9 - z), (spot[1] + 0.9) / (6.9 - z)];
      const gap = Math.min(9, ...taken.map((o) => Math.hypot((o[0] - seen[0]) * 0.26, o[1] - seen[1])));
      if (gap > room) {
        room = gap;
        best = { spot, seen };
      }
    }
    taken.push(best.seen);
    from.splice(i * 4, 4, ...best.spot, 0.10 + 0.09 * rnd() ** 1.6);
  }

  const g = new THREE.InstancedBufferGeometry();
  const segments = 3;
  const strip = [];
  const index = [];
  for (let i = 0; i <= segments; i++) strip.push(i / segments, 0, 0, i / segments, 1, 0);
  for (let i = 0; i < segments; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3));
  g.setIndex(index);
  for (const [name, data] of Object.entries({ grid, cell, life, from, glyph })) {
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
  }
  g.setAttribute('petal', new THREE.InstancedBufferAttribute(new Float32Array(petal), 1));
  g.instanceCount = count;
  return g;
}

function unfold({ kind, item }, s, edge) {
  if (kind === 'tepal') return 1.3 + (item >> 1) * 0.35 + s * 1.9 + (1 - edge) * 0.7;
  if (kind === 'stamen') return 2.1 + item * 0.2 + s * 1.7;
  return 3.9 + item * 0.2;
}

function around(arm, rnd) {
  const angle = arm + (rnd() - 0.5) * 3.4;
  const far = 1.2 + 2.1 * rnd();
  return [Math.cos(angle) * far, -0.9 + 2.9 * rnd(), Math.sin(angle) * far];
}

function takeOff({ kind, item }, s, edge, depth, rnd, emerges) {
  if (kind === 'stem') {
    if (depth < SHORT) return 2.7 + depth * 1.1 + rnd() * 0.8;
    return emerges(depth) - FLIGHT + 0.1 + rnd() * 0.35;
  }
  if (kind === 'tepal') return 1.8 + s * 2.7 + (1 - edge) * 0.8 + rnd() * 0.35;
  return (kind === 'bract' ? 2.5 : 2.1) + s * 1.2 + rnd() * 0.9;
}

function origin(kind, depth, floor, rnd) {
  const angle = rnd() * Math.PI * 2;
  const up = rnd() * 2 - 1;
  const flat = Math.sqrt(1 - up * up);
  if (kind === 'stem') {
    const far = 0.6 + 1.9 * rnd();
    return [Math.cos(angle) * far, floor + 0.1 + (depth < SHORT ? 1.1 : 2) * rnd(), Math.sin(angle) * far];
  }
  const far = 0.75 + 2.7 * rnd() ** 1.5;
  const y = floor + SHORT + 0.65 + up * far * 0.85;
  return [Math.cos(angle) * flat * far * 1.25, floor + 0.05 + Math.abs(y - floor), Math.sin(angle) * flat * far * 1.25];
}

function recordShapes(umbel) {
  const height = Math.ceil(umbel.positions.length / 3 / WIDTH);
  const layer = WIDTH * height * 4;
  const record = () => {
    const t = new THREE.DataArrayTexture(new Float32Array(layer * SHAPES), WIDTH, height, SHAPES);
    t.format = THREE.RGBAFormat;
    t.type = THREE.FloatType;
    t.needsUpdate = true;
    return t;
  };
  const places = record();
  const facings = record();
  for (let k = 0; k < SHAPES; k++) {
    umbel.update(k / (SHAPES - 1));
    const { positions } = umbel;
    const normals = umbel.geometry.attributes.normal.array;
    for (let i = 0, j = k * layer; i < positions.length; i += 3, j += 4) {
      places.image.data.set([positions[i], positions[i + 1], positions[i + 2]], j);
      facings.image.data.set([normals[i], normals[i + 1], normals[i + 2]], j);
    }
  }
  return { places, facings };
}

const vertexShader = `
  precision highp float;
  uniform highp sampler2DArray places, facings;
  uniform float clock, time, bloom, rise, scale, stem, reach, dissolve;
  uniform vec2 shed;
  attribute vec4 grid, cell, life, from, glyph;
  attribute float petal;
  varying vec3 inkColor;
  varying vec2 uv0;
  varying vec4 rect;
  varying float strength, height, thread;

  float kind;

  vec3 at(highp sampler2DArray t, int i, int k) {
    return texelFetch(t, ivec3(i % ${WIDTH}, i / ${WIDTH}, k), 0).xyz;
  }
  vec3 corners(highp sampler2DArray t, ivec4 id, vec2 f, int k) {
    return mix(mix(at(t, id.x, k), at(t, id.y, k), f.x), mix(at(t, id.z, k), at(t, id.w, k), f.x), f.y);
  }
  vec3 surface(highp sampler2DArray t, vec2 su) {
    int first = int(grid.x + 0.5);
    int cols = int(grid.z + 0.5);
    int spans = grid.w > 0.5 ? cols : cols - 1;
    float along = clamp(su.x, 0.0, 1.0) * (grid.y - 1.0);
    float across = su.y * float(spans);
    int r = min(int(along), int(grid.y) - 2);
    int c = min(int(across), spans - 1);
    int a = first + r * cols;
    int next = (c + 1) % cols;
    ivec4 id = ivec4(a + c, a + next, a + cols + c, a + cols + next);
    vec2 f = vec2(across - float(c), along - float(r));
    float k = bloom * ${SHAPES - 1}.0;
    int low = int(k);
    vec3 p = corners(t, id, f, low);
    return k > float(low) ? mix(p, corners(t, id, f, low + 1), k - float(low)) : p;
  }
  float ease(float x) { return x * x * x * (x * (x * 6.0 - 15.0) + 10.0); }

  vec3 place(vec2 su) {
    vec3 p = surface(places, su);
    float bent = clamp(p.y / stem + 1.0, 0.0, 1.0);
    p.x += bent * bent * (1.0 - bent) * 0.7;
    if (kind < 0.5) p.xz += 0.026 * bent * (1.0 - bent) * 4.0 * vec2(sin(bent * 13.0) + 0.6 * sin(bent * 31.0), cos(bent * 11.0 + 1.0));
    if (kind > 3.5 && kind < 5.5) {
      float tip = kind > 4.5 ? 1.0 : su.x;
      float slack = tip * tip * smoothstep(0.35, 1.0, bloom);
      p.xz += 0.014 * vec2(sin(time * 1.3 + life.w), cos(time * 1.1 + life.w)) * slack;
    }
    p.y += rise * clamp((p.y + stem) / stem, 0.0, 1.0);
    return p;
  }

  vec3 fibre(vec2 su) {
    vec3 p = place(vec2(su.x, 0.0));
    float ahead = su.x > 0.97 ? -0.02 : 0.02;
    vec3 along = (place(vec2(su.x + ahead, 0.0)) - p) * sign(ahead);
    vec3 side = normalize(cross(along, cameraPosition - p) + vec3(0.0, 1e-6, 0.0));
    float wide = mix(0.040, 0.032, su.x) * mix(0.4, 1.0, smoothstep(0.0, 0.3, bloom));
    return p - side * (su.y - 0.5) * wide;
  }

  vec3 path(vec3 home, float fly) {
    float go = ease(clamp(fly, 0.0, 1.0));
    vec3 start = from.xyz;
    float n = life.z * 6.2832;
    float calm = from.w > 0.0 ? 0.07 : 0.03;
    start += calm * vec3(sin(time * 0.5 + n), sin(time * 0.62 + n * 1.7), cos(time * 0.45 + n * 0.6));
    vec3 q = mix(start, home, go);
    vec3 away = start - home;
    q += normalize(vec3(-away.z, 0.15, away.x)) * sin(go * 3.14159) * (life.z - 0.5) * 0.9;
    return q;
  }

  vec3 paint(float s, float u) {
    vec3 leaf = vec3(0.13, 0.42, 0.13);
    if (kind < 0.5) return mix(vec3(0.62, 0.02, 0.03), mix(vec3(0.07, 0.30, 0.10), vec3(0.22, 0.46, 0.14), s), smoothstep(0.08, 0.24, s));
    if (kind < 1.5) return mix(leaf, vec3(0.50, 0.38, 0.17), s);
    if (kind < 2.5) return mix(vec3(0.22, 0.46, 0.14), vec3(0.55, 0.14, 0.07), s * s);
    if (kind < 3.5) {
      vec3 c = mix(vec3(0.60, 0.0, 0.01), vec3(1.0, 0.0, 0.02), smoothstep(0.0, 0.4, s));
      c = mix(c, vec3(1.0, 0.03, 0.02), 0.6 * smoothstep(0.35, 0.0, abs(u)));
      c = mix(c, vec3(1.0, 0.10, 0.08), 0.9 * smoothstep(0.7, 0.95, abs(u)));
      vec3 bud = mix(vec3(0.40, 0.08, 0.03), vec3(1.0, 0.05, 0.03), smoothstep(0.0, 0.38, s));
      bud = mix(bud, vec3(1.0, 0.14, 0.10), 0.6 * smoothstep(0.7, 0.95, abs(u)));
      return mix(bud, c, smoothstep(0.1, 0.7, bloom));
    }
    if (kind < 4.5) return mix(vec3(0.85, 0.02, 0.03), vec3(1.0, 0.09, 0.08), s);
    return vec3(1.0, 0.60, 0.17);
  }

  void main() {
    kind = life.y;
    uv0 = position.xy;
    rect = glyph;
    inkColor = vec3(0.0);
    strength = 1.0;
    height = 1.0;
    thread = 0.0;
    float age = clock - life.x;
    float fly = age / ${FLIGHT.toFixed(2)};
    float landed = smoothstep(0.84, 1.0, fly);
    bool floats = from.w > 0.0;
    #ifdef TRAIL
      bool idle = fly <= 0.0 || fly >= 1.0 || (life.z < 0.5 && !floats);
    #endif
    #ifdef FLYING
      bool idle = landed >= 1.0 || (fly <= 0.0 && !floats);
    #endif
    #ifdef SOLID
      bool idle = landed <= 0.0;
    #endif
    if (idle) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec2 middle = vec2((cell.x + cell.y) * 0.5, (cell.z + cell.w) * 0.5);
    bool fibrous = kind > 3.5 && kind < 4.5;
    vec3 hot = kind < 2.5 ? vec3(0.62, 0.80, 0.42) : kind > 4.5 && kind < 5.5 ? vec3(1.0, 0.66, 0.22) : vec3(1.0, 0.08, 0.05);
    vec3 color = paint(middle.x, middle.y * 2.0 - 1.0);
    vec3 q;

    #ifdef TRAIL
      vec3 home = place(middle);
      float back = fly - position.x * 0.065;
      q = path(home, back);
      vec3 along = path(home, back + 0.01) - path(home, back - 0.01);
      vec3 side = normalize(cross(along, cameraPosition - q) + vec3(0.0, 1e-6, 0.0));
      float speed = smoothstep(0.004, 0.05, length(along));
      q += side * (position.y - 0.5) * (floats ? 0.055 : 0.026);
      strength = speed * smoothstep(0.02, 0.25, fly) * smoothstep(1.0, 0.55, back);
      inkColor = mix(hot, color, smoothstep(0.4, 0.9, fly)) * 0.36;
    #else
      vec2 su = vec2(mix(cell.x, cell.y, position.x), clamp(mix(cell.z, cell.w, uv0.y), 0.0, 1.0));
      vec3 home;
      if (fibrous) home = fibre(vec2(su.x, position.y));
      else if (kind < 0.5) {
        float loose = smoothstep(0.72, 1.0, fract(life.z * 17.3)) * smoothstep(0.22, 0.30, cell.x);
        float out0 = fract(life.z * 31.7) < 0.5 ? position.x : 1.0 - position.x;
        su.y += (fract(life.z * 53.1) - 0.5) * (0.022 + 0.07 * loose * out0);
        su.y = fract(su.y + 1.0);
        home = place(su);
        vec3 core = (home + place(vec2(su.x, fract(su.y + 0.5)))) * 0.5;
        home += normalize(home - core) * (0.010 * fract(life.z * 91.0) * smoothstep(0.22, 0.30, cell.x) + loose * (0.012 + 0.066 * out0 * out0));
      } else home = place(su);
      float go = ease(clamp(fly, 0.0, 1.0));
      float aspect = glyph.z / glyph.w * 2.0;
      float tall = floats ? mix(from.w, 0.04, go) : 0.036 + 0.020 * life.z;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      q = path(home, fly) + (right * (position.x - 0.5) * aspect + up * (0.5 - position.y)) * tall * (1.0 - go);

      #ifdef FLYING
        float appear = floats ? smoothstep(0.0, 1.0, clock - 0.45 - 0.9 * life.z) : smoothstep(0.0, 0.22, fly);
        strength = appear * (1.0 - landed) * mix(1.0, floats ? 0.8 : 0.3, smoothstep(0.4, 0.75, fly));
        vec3 rest = floats ? mix(vec3(0.80, 0.74, 0.66), vec3(0.95, 0.60, 0.26), step(0.72, life.z)) : hot * 0.95;
        inkColor = mix(mix(rest, hot, smoothstep(0.0, 0.4, go)), color + hot * 0.2, smoothstep(0.4, 0.9, go));
      #else
        strength = landed;
        vec3 n = normalize(mat3(viewMatrix) * surface(facings, fibrous ? vec2(su.x, 0.0) : su));
        float light = abs(dot(n, normalize(vec3(-0.35, 0.6, 0.72))));
        float shine = pow(abs(dot(n, normalize(vec3(-0.2, 0.35, 0.92)))), 20.0);
        float away = length(cameraPosition - q);
        float depth = smoothstep(reach + 2.8, reach - 2.2, away);
        float level = mix(0.34, 1.0, depth) * mix(0.26, 1.0, light) * (0.68 + 0.6 * life.z);
        float crest = -stem + (clock - ${WAKE_AT.toFixed(1)}) * 1.8;
        float wake = exp(-pow((q.y - crest) * 1.3, 2.0)) * smoothstep(3.0, 0.4, crest);
        float heat = exp(-max(0.0, age - ${FLIGHT.toFixed(2)}) * 0.8);
        float row = kind > 2.5 && kind < 3.5 ? 0.033 : 0.04;
        float near = smoothstep(7.0, 26.0, scale * row / away);
        thread = fibrous ? 1.0 - near : 0.0;
        vec3 lit = color * level * (1.0 + 0.8 * wake) + vec3(0.12, 0.01, 0.01) * shine * depth;
        lit += hot * heat * 0.8 * mix(0.5, 1.0, light);
        inkColor = lit * mix(fibrous ? 1.7 : 3.4, 1.7, near) + 0.02 * near;
        float front = mix(-stem, 1.5, fract(time * 0.28));
        float wave = exp(-pow((q.y - front) * 2.2, 2.0));
        float thump = pow(0.5 + 0.5 * cos(time * 5.2), 8.0);
        inkColor *= 1.0 + 0.9 * wave * (0.45 + 0.55 * thump) * smoothstep(${BLOOM_AT.toFixed(2)}, ${(BLOOM_AT + 4).toFixed(2)}, clock);
      #endif
    #endif

    #ifdef SOLID
      float mine = step(0.0, petal) * step(abs(petal - shed.x), 0.5);
      float drift = ease(clamp((shed.y - fract(life.z * 13.7) * 0.4) / 0.6, 0.0, 1.0)) * mine;
      q = mix(q, vec3(q.x * 1.9, -stem + 0.05, q.z * 1.9), drift);
      q.y += drift * (1.0 - drift) * (0.6 + 0.4 * life.z) + 0.03 * sin(time * 1.3 + life.z * 6.28) * drift;
      strength *= 1.0 - smoothstep(0.55, 0.95, drift) * mine;
      float lift = dissolve * dissolve;
      q += lift * vec3(0.8 * sin(life.z * 40.0), 1.0 + 2.2 * life.z, 0.8 * cos(life.z * 31.0));
      strength *= 1.0 - smoothstep(0.15, 1.0, dissolve);
    #endif

    height = q.y + stem;
    #ifdef SOLID
      if (kind < 0.5) height -= 0.10;
    #endif
    #ifdef MIRROR
      q.y = -2.0 * stem - q.y;
      strength *= smoothstep(-0.02, 0.05, height);
      float fade = 1.7 * exp(-0.28 * max(0.0, height));
      inkColor *= fade;
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
  }`;

const fragmentShader = `
  uniform sampler2D atlas;
  varying vec3 inkColor;
  varying vec2 uv0;
  varying vec4 rect;
  varying float strength, height, thread;
  void main() {
    if (height < 0.0) discard;
    #ifdef TRAIL
      float x = 1.0 - uv0.x;
      float y = (uv0.y - 0.5) * 2.0;
      float glow = x * x * (exp(-y * y * 24.0) + 0.25 * exp(-y * y * 4.0) * (1.0 - y * y));
      gl_FragColor = vec4(inkColor * glow * strength, 1.0);
    #else
      vec2 dx = dFdx(uv0);
      vec2 dy = dFdy(uv0);
      vec2 uv = vec2(uv0.x, clamp(uv0.y, 0.01, 0.99));
      if (dx.x * dy.y - dx.y * dy.x > 0.0) uv.x = 1.0 - uv.x;
      float ink = texture2D(atlas, rect.xy + uv * rect.zw, -0.5).a;
      #ifdef FLYING
        gl_FragColor = vec4(inkColor * ink * strength, 1.0);
      #else
        float line = thread * 0.6 * smoothstep(0.32, 0.18, abs(uv.y - 0.55));
        float body = max(smoothstep(0.04, 0.42, ink), line);
        if (body < 0.03) discard;
        gl_FragColor = vec4(mix(vec3(0.00243, 0.00273, 0.00304), inkColor, body), strength);
        if (gl_FragColor.a < 0.02) discard;
      #endif
    #endif
    #include <colorspace_fragment>
  }`;
