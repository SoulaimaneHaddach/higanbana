import * as THREE from 'three';
import { random } from './umbel.js';

const WIDTH = 256;
const FLIGHT = 2.3;
const GOLDEN = 0.6180339887;

const KINDS = {
  stem: { id: 0, count: 15000, start: 0, sweep: 1.8 },
  bract: { id: 1, count: 1600, start: 1.5, sweep: 0.5 },
  stalk: { id: 2, count: 1000, start: 1.7, sweep: 0.5 },
  tepal: { id: 3, count: 3800, start: 2.1, sweep: 3 },
  stamen: { id: 4, count: 1300, start: 6.9, sweep: 2.6 },
  anther: { id: 5, count: 320, start: 9.6, sweep: 0.5 },
};
export const BLOOM_AT = 7.4;
export const BLOOM_FOR = 4;
export const END = 13;

export class FlowerPoints {
  constructor(umbel) {
    this.umbel = umbel;
    const rnd = random(3);
    const total = umbel.parts.reduce((n, p) => n + KINDS[p.kind].count, 0);
    const corner = new Float32Array(total * 4);
    const spot = new Float32Array(total * 4);
    const life = new Float32Array(total * 4);

    let n = 0;
    for (const part of umbel.parts) {
      const kind = KINDS[part.kind];
      const { first, rows, cols, closed, floret } = part;
      const spans = closed ? cols : cols - 1;
      const petal = part.kind === 'tepal';
      for (let i = 0; i < kind.count; i++, n++) {
        const s = (i + 0.5) / kind.count;
        let t = (i * GOLDEN) % 1;
        if (petal && i % 9 === 0) t = i % 2 ? 0 : 0.99999;
        const along = s * (rows - 1);
        const across = t * spans;
        const row = Math.floor(along);
        const col = Math.min(spans - 1, Math.floor(across));
        const a = first + row * cols + col;
        const b = first + row * cols + ((col + 1) % cols);
        corner.set([a, b, a + cols, b + cols], n * 4);
        spot.set([across - col, along - row, part.kind === 'anther' ? 1 : s, t * 2 - 1], n * 4);
        const arm = floret < 0 ? ((i % 3) / 3) * Math.PI * 2 : umbel.florets[floret].azimuth;
        life.set([kind.start + s * kind.sweep + rnd() * 0.12, kind.id, rnd(), arm], n * 4);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute('corner', new THREE.BufferAttribute(corner, 4));
    g.setAttribute('spot', new THREE.BufferAttribute(spot, 4));
    g.setAttribute('life', new THREE.BufferAttribute(life, 4));

    const height = Math.ceil(umbel.positions.length / 3 / WIDTH);
    const surface = () =>
      new THREE.DataTexture(new Float32Array(WIDTH * height * 4), WIDTH, height, THREE.RGBAFormat, THREE.FloatType);
    this.places = surface();
    this.facings = surface();

    this.uniforms = {
      places: { value: this.places },
      facings: { value: this.facings },
      clock: { value: 0 },
      time: { value: 0 },
      bloom: { value: 0 },
      push: { value: new THREE.Vector2() },
      scale: { value: 1 },
      reach: { value: 10 },
      stem: { value: umbel.stem },
    };
    this.object = new THREE.Points(
      g,
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader, alphaToCoverage: true }),
    );
    this.object.frustumCulled = false;
  }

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
}

const vertexShader = `
  precision highp float;
  uniform highp sampler2D places, facings;
  uniform float clock, time, bloom, scale, stem, reach;
  uniform vec2 push;
  attribute vec4 corner, spot, life;
  varying vec3 tint;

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
      vec3 c = mix(vec3(0.30, 0.0, 0.015), vec3(1.0, 0.012, 0.03), smoothstep(0.0, 0.42, s));
      c *= 0.82 + 0.18 * cos(u * 18.0);
      c *= 1.0 - 0.45 * smoothstep(0.10, 0.0, abs(u)) * (1.0 - s);
      c = mix(c, vec3(1.0, 0.20, 0.17), 0.75 * smoothstep(0.93, 1.0, abs(u)));
      vec3 bud = mix(leaf, vec3(0.75, 0.05, 0.04), smoothstep(0.0, 0.5, s));
      bud = mix(bud, bud * 1.7, smoothstep(0.9, 1.0, abs(u)));
      return mix(bud, c, smoothstep(0.0, 0.45, bloom));
    }
    if (kind < 4.5) return mix(vec3(0.7, 0.01, 0.03), vec3(1.0, 0.08, 0.07), s);
    return vec3(1.0, 0.55, 0.14);
  }

  void main() {
    float age = clock - life.x;
    float fly = clamp(age / ${FLIGHT.toFixed(2)}, 0.0, 1.0);
    float go = 1.0 - pow(1.0 - fly, 3.0);
    go = mix(fly * fly * (3.0 - 2.0 * fly), go, 0.45);
    float kind = life.y;
    float r = life.z;

    vec3 p = onSurface(places);
    float h = max(0.0, p.y / stem + 1.0);
    p.xz += push * 0.45 * h * h;
    p.x += sin(min(1.0, h) * 3.14159) * 0.12;
    if (kind > 3.5) {
      float slack = spot.z * spot.z * smoothstep(0.3, 1.0, bloom);
      p.xz += (push * 0.7 + 0.021 * vec2(sin(time * 2.1 + life.w), cos(time * 1.7 + life.w))) * slack;
    }

    float away = 1.0 - go;
    vec3 spread = vec3(hash(r + 0.1), hash(r + 0.2), hash(r + 0.3)) - 0.5;
    float lift = kind < 0.5 ? -2.6 : 0.2 + 2.0 * fract(life.w * 0.8913);
    vec3 far = vec3(cos(life.w) * 3.7, lift, sin(life.w) * 3.7) + spread * 0.45;
    vec3 q = mix(far, p, go);
    float turn = away * 1.9;
    q.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q.xz;
    vec4 pos = modelViewMatrix * vec4(q, 1.0);
    gl_Position = projectionMatrix * pos;

    vec3 n = normalize(normalMatrix * onSurface(facings));
    float light = abs(dot(n, normalize(vec3(-0.35, 0.6, 0.72))));
    float shine = pow(abs(dot(n, normalize(vec3(-0.2, 0.35, 0.92)))), 24.0);
    float depth = smoothstep(reach + 2.8, reach - 2.0, -pos.z);
    float level = mix(0.28, 1.0, depth) * mix(0.10, 1.0, light * light * 0.5 + light * 0.5);
    vec3 color = paint(kind, spot.z, spot.w);
    vec3 settled = color * level * 1.8 + vec3(0.14, 0.03, 0.03) * shine * depth;
    float landed = smoothstep(0.75, 1.0, fly);
    float glow = landed * (1.0 - smoothstep(0.0, 0.6, age - ${FLIGHT.toFixed(2)}));
    tint = mix(color * 0.9, settled, landed) * (1.0 + 0.7 * glow);

    float size = kind > 3.5 ? 0.0115 : kind > 2.5 ? 0.0155 : 0.0165;
    size *= smoothstep(0.0, 0.3, fly) * mix(0.5, 1.0, landed);
    gl_PointSize = max(1.0, scale * size / -pos.z);
    if (age <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;

const fragmentShader = `
  varying vec3 tint;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float alpha = clamp((1.0 - d) / max(fwidth(d), 0.001) + 0.5, 0.0, 1.0);
    if (alpha < 0.05) discard;
    gl_FragColor = vec4(tint, alpha);
    #include <colorspace_fragment>
  }`;
