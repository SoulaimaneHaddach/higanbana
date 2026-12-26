import * as THREE from 'three';
import { random } from './umbel.js';
import { wordAtlas } from './words.js';

const { smootherstep } = THREE.MathUtils;
const WIDTH = 256;
const SHAPES = 56;
const FLIGHT = 1.75;
const FLOATING = 28;
const SHORT = 0.9;
const RISE_AT = 5;
const RISE_FOR = 4.2;
export const BLOOM_AT = 10.2;
export const BLOOM_FOR = 8.6;
const WAKE_AT = 9.3;
export const END = BLOOM_AT + BLOOM_FOR;

const KINDS = {
  stem: { id: 0, rows: 15, tall: 0.035 },
  bract: { id: 1, rows: 8, tall: 0.032, length: 0.62 },
  stalk: { id: 2, rows: 10, tall: 0.033, length: 0.62 },
  tepal: { id: 3, rows: 9, tall: 0.0215, length: 1.2 },
  stamen: { id: 4, rows: 1, tall: 0.036, length: 2.4 },
  anther: { id: 5, rows: 5, tall: 0.032, length: 0.17 },
};

export const heightAt = (clock, stem) => SHORT + (stem - SHORT) * smootherstep(clock, RISE_AT, RISE_AT + RISE_FOR);

export class Flower {
  constructor(umbel, renderer) {
    const { stem } = umbel;
    const { atlas, words } = wordAtlas(renderer);
    const { places, facings } = recordShapes(umbel);
    this.stem = stem;
    this.uniforms = {
      places: { value: places },
      facings: { value: facings },
      atlas: { value: atlas },
      clock: { value: 0 },
      time: { value: 0 },
      bloom: { value: 0 },
      rise: { value: 0 },
      push: { value: new THREE.Vector2() },
      scale: { value: 1 },
      reach: { value: 10 },
      stem: { value: stem },
    };

    const geometry = writeWords(umbel, words);
    const layer = (defines, options) => {
      const material = new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        defines,
        side: THREE.DoubleSide,
        ...options,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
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
  }

  update(clock, bloom, time) {
    this.uniforms.clock.value = clock;
    this.uniforms.bloom.value = bloom;
    this.uniforms.time.value = time;
    for (const { children } of [this.object, this.reflection]) children.slice(1).forEach((c) => (c.visible = clock < END));
    this.uniforms.rise.value = heightAt(clock, this.stem) - this.stem;
  }
}

function writeWords(umbel, words) {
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

  for (const part of umbel.parts) {
    const kind = KINDS[part.kind];
    const length = kind.length ?? stem;
    const arm = part.floret < 0 ? 0 : umbel.florets[part.floret].azimuth;
    for (let row = 0; row < kind.rows; row++) {
      const line = [];
      let total = 0;
      while (total < length - kind.tall) {
        const word = words[Math.floor(rnd() * words.length)];
        line.push(word);
        total += word.aspect * kind.tall;
      }
      let s = 0;
      for (const word of line) {
        const end = s + (word.aspect * kind.tall) / total;
        const middle = (s + end) / 2;
        grid.push(part.first, part.rows, part.cols, part.closed ? 1 : 0);
        cell.push(s, end, row / kind.rows, (row + 1) / kind.rows);
        glyph.push(...word.rect);
        const depth = (1 - middle) * stem;
        life.push(takeOff(part.kind, middle, depth, rnd, emerges), kind.id, rnd(), arm);
        from.push(...origin(part.kind, depth, floor, rnd), 0);
        s = end;
      }
    }
  }

  const count = life.length / 4;
  const used = new Set();
  const name = (i) => `${glyph[i * 4]} ${glyph[i * 4 + 1]}`;
  const pick = (id, amount) => {
    const all = [];
    for (let i = 0; i < count; i++) if (life[i * 4 + 1] === id) all.push(i);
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
    for (let k = 0; k < 60; k++) {
      const z = 1.6 - rnd() * 4.2;
      const wide = 2.9 - z * 0.42;
      const spot = [(rnd() - 0.5) * 2 * wide, floor + 0.2 + rnd() * (2.7 - z * 0.2), z];
      const seen = [spot[0] / (7.4 - z), (spot[1] + 1.4) / (7.4 - z)];
      const gap = Math.min(9, ...taken.map((o) => Math.hypot((o[0] - seen[0]) * 0.32, o[1] - seen[1])));
      if (gap > room) {
        room = gap;
        best = { spot, seen };
      }
    }
    taken.push(best.seen);
    from.splice(i * 4, 4, ...best.spot, 0.12 + 0.13 * rnd() ** 1.6);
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
  g.instanceCount = count;
  return g;
}

function takeOff(kind, s, depth, rnd, emerges) {
  if (kind === 'stem') {
    if (depth < SHORT) return 2.7 + depth * 1.1 + rnd() * 0.8;
    return emerges(depth) - FLIGHT + 0.1 + rnd() * 0.35;
  }
  const start = { bract: 2.5, stalk: 2.1, tepal: 1.9, stamen: 2.5, anther: 3.3 }[kind];
  return start + s * (kind === 'tepal' ? 2 : 1.2) + rnd() * 1.1;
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
  uniform float clock, time, bloom, rise, scale, stem, reach;
  uniform vec2 push;
  attribute vec4 grid, cell, life, from, glyph;
  varying vec3 inkColor, backColor;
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
    float h = max(0.0, (p.y + rise + stem) / stem);
    float bent = clamp(p.y / stem + 1.0, 0.0, 1.0);
    p.x += bent * bent * (1.0 - bent) * 0.7;
    p.xz += push * 0.42 * h * h;
    if (kind > 3.5) {
      float tip = kind > 4.5 ? 1.0 : su.x;
      float slack = tip * tip * smoothstep(0.35, 1.0, bloom);
      p.xz += (push * 0.65 + 0.02 * vec2(sin(time * 2.1 + life.w), cos(time * 1.7 + life.w))) * slack;
    }
    p.y += rise;
    return p;
  }

  vec3 fibre(vec2 su) {
    vec3 p = place(vec2(su.x, 0.0));
    float ahead = su.x > 0.97 ? -0.02 : 0.02;
    vec3 along = (place(vec2(su.x + ahead, 0.0)) - p) * sign(ahead);
    vec3 side = normalize(cross(along, cameraPosition - p) + vec3(0.0, 1e-6, 0.0));
    return p - side * (su.y - 0.5) * mix(0.040, 0.032, su.x) * mix(0.4, 1.0, smoothstep(0.1, 0.7, bloom));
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
    if (kind < 0.5) return mix(vec3(0.07, 0.30, 0.10), vec3(0.22, 0.46, 0.14), s);
    if (kind < 1.5) return mix(leaf, vec3(0.50, 0.38, 0.17), s);
    if (kind < 2.5) return mix(vec3(0.22, 0.46, 0.14), vec3(0.55, 0.14, 0.07), s * s);
    if (kind < 3.5) {
      vec3 c = mix(vec3(0.55, 0.005, 0.02), vec3(1.0, 0.02, 0.035), smoothstep(0.0, 0.4, s));
      c = mix(c, vec3(1.0, 0.09, 0.03), 0.6 * smoothstep(0.35, 0.0, abs(u)));
      c = mix(c, vec3(1.0, 0.22, 0.19), 0.8 * smoothstep(0.7, 0.95, abs(u)));
      vec3 bud = mix(vec3(0.40, 0.30, 0.10), vec3(1.0, 0.07, 0.05), smoothstep(0.0, 0.38, s));
      bud = mix(bud, vec3(1.0, 0.30, 0.17), 0.6 * smoothstep(0.7, 0.95, abs(u)));
      return mix(bud, c, smoothstep(0.1, 0.7, bloom));
    }
    if (kind < 4.5) return mix(vec3(0.85, 0.02, 0.03), vec3(1.0, 0.09, 0.08), s);
    return vec3(1.0, 0.60, 0.17);
  }

  void main() {
    kind = life.y;
    uv0 = vec2(position.x, position.y * 1.1 - 0.05);
    rect = glyph;
    inkColor = backColor = vec3(0.0);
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
    vec3 hot = kind < 2.5 ? vec3(0.62, 0.80, 0.42) : kind > 4.5 ? vec3(1.0, 0.66, 0.22) : vec3(1.0, 0.27, 0.10);
    vec3 color = paint(middle.x, middle.y * 2.0 - 1.0);
    vec3 q;

    #ifdef TRAIL
      vec3 home = place(middle);
      float back = fly - position.x * 0.085;
      q = path(home, back);
      vec3 along = path(home, back + 0.01) - path(home, back - 0.01);
      vec3 side = normalize(cross(along, cameraPosition - q) + vec3(0.0, 1e-6, 0.0));
      float speed = smoothstep(0.004, 0.05, length(along));
      q += side * (position.y - 0.5) * (floats ? 0.055 : 0.026);
      strength = speed * smoothstep(0.02, 0.25, fly) * smoothstep(1.0, 0.55, back);
      inkColor = mix(hot, color, smoothstep(0.4, 0.9, fly)) * 0.36;
    #else
      vec2 su = vec2(mix(cell.x, cell.y, position.x), clamp(mix(cell.z, cell.w, uv0.y), 0.0, 1.0));
      vec3 home = fibrous ? fibre(vec2(su.x, position.y)) : place(su);
      float go = ease(clamp(fly, 0.0, 1.0));
      float aspect = glyph.z / glyph.w * 2.0;
      float tall = floats ? mix(from.w, 0.04, go) : 0.030 + 0.022 * life.z;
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
        float level = mix(0.34, 1.0, depth) * mix(0.26, 1.0, light) * (0.78 + 0.4 * life.z);
        float crest = -stem + (clock - ${WAKE_AT.toFixed(1)}) * 1.8;
        float wake = exp(-pow((q.y - crest) * 1.3, 2.0)) * smoothstep(3.0, 0.4, crest);
        float heat = exp(-max(0.0, age - ${FLIGHT.toFixed(2)}) * 0.8);
        float row = kind > 2.5 && kind < 3.5 ? 0.0215 : 0.04;
        float near = smoothstep(7.0, 26.0, scale * row / away);
        thread = fibrous ? 2.0 - near : 0.0;
        vec3 lit = color * level * (1.0 + 0.8 * wake) + vec3(0.12, 0.05, 0.045) * shine * depth;
        lit += hot * heat * 0.8 * mix(0.5, 1.0, light);
        inkColor = lit * mix(2.5, 1.6, near) + 0.02 * near;
        backColor = lit * mix(0.62, 0.085, near);
      #endif
    #endif

    height = q.y + stem;
    #ifdef MIRROR
      q.y = -2.0 * stem - q.y;
      strength *= smoothstep(-0.02, 0.05, height);
      float fade = 1.7 * exp(-0.28 * max(0.0, height));
      inkColor *= fade;
      backColor *= fade;
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
  }`;

const fragmentShader = `
  uniform sampler2D atlas;
  varying vec3 inkColor, backColor;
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
      float ink = texture2D(atlas, rect.xy + uv * rect.zw).a;
      #ifdef FLYING
        gl_FragColor = vec4(inkColor * ink * strength, 1.0);
      #else
        float fibrous = min(1.0, thread);
        float far = max(0.0, thread - 1.0);
        float line = max(smoothstep(0.10, 0.04, abs(uv.y - 0.78)), far * smoothstep(0.38, 0.22, abs(uv.y - 0.55)));
        float cover = mix(1.0, max(smoothstep(0.1, 0.5, ink), line), fibrous);
        vec3 c = mix(mix(backColor, inkColor * mix(0.45, 0.62, far), fibrous), inkColor, ink);
        gl_FragColor = vec4(c, cover * strength);
        if (gl_FragColor.a < 0.02) discard;
      #endif
    #endif
    #include <colorspace_fragment>
  }`;
