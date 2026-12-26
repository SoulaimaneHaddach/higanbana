import * as THREE from 'three';
import { random } from './umbel.js';

// Dim to bright, as a terminal would shade with characters.
const GLYPHS = ".:-=+*x%#0123456789abcdef";
const SHADES = 9; // The first nine shade the flower; the rest only fly.
const WIDTH = 256; // of the textures that hold the surface
const FLIGHT = 1.35;

// Points for one part of each kind, and when they set off, in seconds.
// `sweep` is how long a part takes to go from its base to its tip.
const KINDS = {
  stem: { id: 0, count: 7000, start: 1.0, sweep: 2.6 },
  bract: { id: 1, count: 700, start: 3.3, sweep: 0.5 },
  stalk: { id: 2, count: 420, start: 3.5, sweep: 0.5 },
  tepal: { id: 3, count: 2000, start: 3.9, sweep: 3.0 },
  stamen: { id: 4, count: 420, start: 9.0, sweep: 1.9 },
  anther: { id: 5, count: 110, start: 11.0, sweep: 0.5 },
};
export const BLOOM_AT = 9;
export const BLOOM_FOR = 3.6;
export const END = 13.6;

function glyphAtlas() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size * GLYPHS.length;
  canvas.height = size;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${size}px ui-monospace, Menlo, Consolas, monospace`;
  [...GLYPHS].forEach((g, i) => {
    // Centre each character on its own ink, so points sit where they should.
    const m = c.measureText(g);
    c.fillText(g, (i + 0.5) * size, size / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

/**
 * The flower as points pinned to the umbel's surface. The surface goes to the
 * GPU as two small textures, and each point finds its own place on it there.
 */
export class FlowerPoints {
  constructor(umbel) {
    this.umbel = umbel;
    const rnd = random(3);
    const total = umbel.parts.reduce((n, p) => n + KINDS[p.kind].count, 0);
    this.count = total;

    const corner = new Float32Array(total * 4);
    const spot = new Float32Array(total * 4); // place in the cell, along, across
    const life = new Float32Array(total * 4); // take-off, kind, random, on the wall?
    const wall = new Float32Array(total * 2);
    this.names = [];
    this.log = [];

    let n = 0;
    for (const part of umbel.parts) {
      const kind = KINDS[part.kind];
      const { first, rows, cols, closed } = part;
      const spans = closed ? cols : cols - 1;
      const name = part.floret < 0 ? part.kind : `${part.kind === 'tepal' ? 'petal' : part.kind}.${part.floret + 1}`;
      const late = part.floret < 0 ? 0 : part.floret * 0.07;
      for (let i = 0; i < kind.count; i++, n++) {
        const s = Math.min(0.9999, (i + rnd()) / kind.count);
        let t = (i * 0.618034 + rnd() * 0.02) % 1;
        // Extra points along the margins and midrib keep petals crisp.
        if (part.kind === 'tepal') {
          const pick = rnd();
          if (pick < 0.14) t = rnd() < 0.5 ? 0 : 0.99999;
          else if (pick < 0.19) t = 0.5;
        }
        const along = s * (rows - 1);
        const across = t * spans;
        const row = Math.floor(along);
        const col = Math.min(spans - 1, Math.floor(across));
        const a = first + row * cols + col;
        const b = first + row * cols + ((col + 1) % cols);
        corner.set([a, b, a + cols, b + cols], n * 4);
        spot.set([across - col, along - row, part.kind === 'anther' ? 1 : s, t * 2 - 1], n * 4);
        life.set([kind.start + late + s * kind.sweep + rnd() * 0.35, kind.id, rnd(), n % 9 === 0 ? 1 : 0], n * 4);
        wall.set([Math.floor(rnd() * 170) / 85 - 1, Math.floor(rnd() * 60) / 30 - 1], n * 2);
        if (n % 60 === 0) this.log.push({ at: life[n * 4] + FLIGHT, n, name });
      }
    }
    this.corner = corner;
    this.spot = spot;
    this.log.sort((a, b) => a.at - b.at);
    this.landings = Float32Array.from({ length: total }, (_, i) => life[i * 4] + FLIGHT).sort();

    const g = new THREE.BufferGeometry();
    // Three.js sizes the draw from `position`; the shader ignores it.
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute('corner', new THREE.BufferAttribute(corner, 4));
    g.setAttribute('spot', new THREE.BufferAttribute(spot, 4));
    g.setAttribute('life', new THREE.BufferAttribute(life, 4));
    g.setAttribute('wall', new THREE.BufferAttribute(wall, 2));

    const height = Math.ceil(umbel.positions.length / 3 / WIDTH);
    const surface = () => {
      const t = new THREE.DataTexture(new Float32Array(WIDTH * height * 4), WIDTH, height, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      return t;
    };
    this.places = surface();
    this.facings = surface();

    this.uniforms = {
      places: { value: this.places },
      facings: { value: this.facings },
      glyphs: { value: glyphAtlas() },
      clock: { value: 0 },
      time: { value: 0 },
      bloom: { value: 0 },
      burst: { value: 0 },
      scan: { value: -99 },
      push: { value: new THREE.Vector2() },
      scale: { value: 1 },
      view: { value: new THREE.Vector3(1, 1, 10) },
      stem: { value: umbel.stem },
    };
    this.object = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader }));
    this.object.frustumCulled = false;
  }

  /** Sends the umbel's current shape to the GPU. */
  reshape() {
    const { positions } = this.umbel;
    const normals = this.umbel.geometry.attributes.normal.array;
    const a = this.places.image.data;
    const b = this.facings.image.data;
    for (let i = 0, j = 0; i < positions.length; i += 3, j += 4) {
      a[j] = positions[i];
      a[j + 1] = positions[i + 1];
      a[j + 2] = positions[i + 2];
      b[j] = normals[i];
      b[j + 1] = normals[i + 1];
      b[j + 2] = normals[i + 2];
    }
    this.places.needsUpdate = this.facings.needsUpdate = true;
  }

  /** Where point `n` belongs right now. */
  place(n) {
    const p = this.umbel.positions;
    const u = this.spot[n * 4];
    const v = this.spot[n * 4 + 1];
    const w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
    return [0, 1, 2].map((axis) => w.reduce((sum, k, i) => sum + k * p[this.corner[n * 4 + i] * 3 + axis], 0));
  }

  /** How many points have landed by `clock`. */
  landed(clock) {
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.landings[mid] <= clock) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

const vertexShader = `
  precision highp float;
  uniform highp sampler2D places, facings;
  uniform float clock, time, bloom, burst, scan, scale, stem;
  uniform vec2 push;
  uniform vec3 view; // half width and height of the screen at the flower, and its distance
  attribute vec4 corner, spot, life;
  attribute vec2 wall;
  varying vec3 tint;
  varying float glyph, dots;

  vec3 at(highp sampler2D t, float i) {
    int n = int(i + 0.5);
    return texelFetch(t, ivec2(n % ${WIDTH}, n / ${WIDTH}), 0).xyz;
  }
  vec3 onSurface(highp sampler2D t) {
    return mix(mix(at(t, corner.x), at(t, corner.y), spot.x), mix(at(t, corner.z), at(t, corner.w), spot.x), spot.y);
  }
  float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }

  vec3 paint(float kind, float s, float u) {
    vec3 leaf = vec3(0.10, 0.34, 0.09);
    if (kind < 0.5) return mix(vec3(0.05, 0.22, 0.06), vec3(0.20, 0.42, 0.11), s);
    if (kind < 1.5) return mix(leaf, vec3(0.42, 0.32, 0.13), s);
    if (kind < 2.5) return mix(vec3(0.20, 0.42, 0.11), vec3(0.45, 0.10, 0.05), s * s);
    if (kind < 3.5) {
      vec3 c = mix(vec3(0.45, 0.0, 0.02), vec3(1.0, 0.012, 0.03), smoothstep(0.0, 0.35, s));
      // Fine veins run the length of the petal, with a pale midrib and rim.
      c *= 0.72 + 0.28 * cos(u * 22.0);
      c = mix(c, vec3(1.0, 0.13, 0.11), 0.55 * smoothstep(0.07, 0.0, abs(u)) * (1.0 - s));
      c = mix(c, vec3(1.0, 0.12, 0.10), 0.6 * smoothstep(0.97, 1.0, abs(u)));
      vec3 bud = mix(leaf, vec3(0.75, 0.05, 0.04), smoothstep(0.0, 0.5, s)) * (0.75 + 0.25 * cos(u * 22.0));
      return mix(bud, c, smoothstep(0.0, 0.45, bloom));
    }
    if (kind < 4.5) return mix(vec3(0.8, 0.01, 0.03), vec3(1.0, 0.08, 0.07), s);
    return vec3(1.0, 0.55, 0.14);
  }

  void main() {
    float age = clock - life.x;
    float fly = clamp(age / ${FLIGHT.toFixed(2)}, 0.0, 1.0);
    float go = fly * fly * (3.0 - 2.0 * fly);
    go = go * go * (3.0 - 2.0 * go);
    float kind = life.y;
    float r = life.z;

    // Where the point belongs: the surface, bent by the wind.
    vec3 p = onSurface(places);
    float h = max(0.0, p.y / stem + 1.0);
    p.xz += push * 0.45 * h * h;
    p.x += sin(min(1.0, h) * 3.14159) * 0.12;
    if (kind > 3.5) {
      float loose = spot.z * spot.z * smoothstep(0.3, 1.0, bloom);
      p.xz += (push * 0.7 + 0.035 * vec2(sin(time * 2.1 + corner.x), cos(time * 1.7 + corner.x)) * 0.6) * loose;
    }
    // A burst throws points off the surface, some much further than others.
    vec3 away = normalize(vec3(hash(r + 0.1), hash(r + 0.2), hash(r + 0.3)) - 0.5);
    float throwing = burst * (0.15 + 2.6 * pow(r, 5.0)) * (kind < 0.5 ? 0.35 : 1.0);
    p += (away + normalize(p + vec3(0.0, 0.001, 0.0))) * throwing;

    vec4 home = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * onSurface(facings));

    // Before that: a cell in a wall of text behind the flower, then a vortex.
    vec3 start = vec3(wall * view.xy * 1.3, -view.z * 1.3);
    vec3 pos = mix(start, home.xyz, go);
    float turn = sin(go * 3.14159) * (1.6 + 1.8 * r);
    vec2 arm = vec2(pos.x, pos.z + view.z);
    arm = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * arm;
    pos.x = arm.x;
    pos.z = arm.y - view.z;
    gl_Position = projectionMatrix * vec4(pos, 1.0);

    float light = abs(dot(n, normalize(vec3(-0.35, 0.6, 0.72))));
    float shine = pow(max(0.0, abs(dot(n, normalize(vec3(-0.2, 0.35, 0.92))))), 24.0);
    float depth = smoothstep(view.z + 2.8, view.z - 2.0, -pos.z);
    float level = mix(0.3, 1.0, depth) * mix(0.14, 1.0, light);
    vec3 settled = paint(kind, spot.z, spot.w) * (level * 1.7) + vec3(0.16, 0.03, 0.03) * shine * depth;

    // Points land white hot, and light up again as the scan line passes.
    float landing = clamp((age - ${FLIGHT.toFixed(2)}) / 0.55, 0.0, 1.0);
    float heat = fly < 1.0 ? smoothstep(0.55, 1.0, go) : (1.0 - landing) * (1.0 - landing);
    heat = max(heat, 0.85 * exp(-abs(p.y - scan) * 14.0));
    heat = max(heat, min(0.7, throwing * 0.8));
    vec3 idle = vec3(0.012, 0.075, 0.03) * (0.6 + 1.6 * step(0.93, hash(r + floor(time * 5.0 + r * 9.0))));
    vec3 flying = mix(vec3(0.05, 0.5, 0.16), vec3(1.0, 0.72, 0.6), go);
    vec3 moving = mix(idle, flying, smoothstep(0.0, 0.12, fly));
    tint = fly < 1.0 ? moving : settled;
    tint = mix(tint, vec3(1.0, 0.86, 0.78), heat * 0.85);

    // Characters are readable in the air and shrink to a pin prick on landing.
    float size = mix(0.105, 0.021, smoothstep(0.1, 0.95, go));
    if (kind > 3.5) size = mix(size, 0.016, go);
    size *= 1.0 + heat * (fly < 1.0 ? 0.3 : 0.7);
    gl_PointSize = max(1.5, scale * size / -pos.z);
    dots = step(gl_PointSize, 9.0);

    float shade = floor(clamp(level * 1.2 + heat, 0.0, 0.999) * ${SHADES}.0);
    float scramble = floor(hash(r + floor(time * 14.0 + r * 40.0) * 0.137) * ${GLYPHS.length}.0);
    float still = floor(hash(r + floor(time * 1.5 + r * 60.0) * 0.137) * ${GLYPHS.length}.0);
    glyph = fly <= 0.0 ? still : fly < 1.0 ? scramble : shade;

    // The wall types itself out from the top; everything else waits unseen.
    bool onWall = life.w > 0.5 && clock * 1.8 > 1.0 - wall.y + wall.x * 0.03;
    if (age <= 0.0 && !onWall) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;

const fragmentShader = `
  uniform sampler2D glyphs;
  varying vec3 tint;
  varying float glyph, dots;
  void main() {
    if (dots > 0.5) {
      vec2 d = gl_PointCoord - 0.5;
      if (dot(d, d) > 0.25) discard;
    } else {
      vec2 uv = vec2((glyph + gl_PointCoord.x) / ${GLYPHS.length}.0, 1.0 - gl_PointCoord.y);
      if (texture2D(glyphs, uv).a < 0.45) discard;
    }
    gl_FragColor = vec4(tint, 1.0);
    #include <colorspace_fragment>
  }`;
