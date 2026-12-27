import * as THREE from 'three';
import { random } from './umbel.js';

const GRAVITY = 3.2;
const HANG = 1.4;
const RINGS = 5;

export class Drops {
  constructor({ words, uniforms, tips, stem }) {
    this.words = words;
    this.tips = tips;
    this.stem = stem;
    this.rnd = random(77);
    this.place = new THREE.Vector4();
    this.glyph = new THREE.Vector4(0, 0, 1, 1);
    this.ring = new THREE.Vector3(0, 0, -1);
    this.from = new THREE.Vector3();

    const mesh = (defines) => {
      const m = new THREE.ShaderMaterial({
        uniforms: { atlas: uniforms.atlas, place: { value: this.place }, glyph: { value: this.glyph } },
        defines: { ...defines, FLOOR: (-stem).toFixed(3) },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const drop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      drop.frustumCulled = false;
      drop.renderOrder = 2;
      return drop;
    };
    this.object = mesh({});
    this.reflection = mesh({ MIRROR: 1 });
    this.reset();
  }

  reset() {
    this.age = -1.2;
    this.ready = false;
    this.splashed = false;
    this.place.w = 0;
    this.ring.z = -1;
  }

  update(dt, open) {
    if (!this.ready) {
      if (!open) return false;
      this.from.copy(this.tips[Math.floor(this.rnd() * this.tips.length)]);
      this.glyph.set(...this.words[Math.floor(this.rnd() * this.words.length)].rect);
      this.ready = true;
    }
    this.age += dt;
    const { from, age } = this;
    const fall = Math.sqrt((2 * (from.y + this.stem)) / GRAVITY);
    const t = Math.max(0, age - HANG);
    const wet = t - fall;
    const deep = Math.max(0, wet);
    const shown = THREE.MathUtils.smoothstep(age, 0, HANG) * Math.max(0, 1 - deep * 5);
    this.place.set(from.x, from.y - 0.5 * GRAVITY * Math.min(t, fall) ** 2 - deep * 1.5, from.z, shown);
    this.ring.set(from.x, from.z, wet > 0 ? wet : -1);
    const splash = wet > 0 && !this.splashed;
    this.splashed ||= wet > 0;
    if (wet > RINGS) this.reset();
    return splash;
  }
}

const vertexShader = `
  uniform vec4 place, glyph;
  varying vec2 at;
  varying float glow, height;
  void main() {
    at = position.xy + 0.5;
    glow = place.w;
    float tall = 0.085 * mix(0.3, 1.0, place.w);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 p = place.xyz + (right * position.x * glyph.z / glyph.w * 2.0 + up * position.y) * tall;
    height = p.y - FLOOR;
    #ifdef MIRROR
      p.y = 2.0 * FLOOR - p.y;
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;

const fragmentShader = `
  uniform sampler2D atlas;
  uniform vec4 glyph;
  varying vec2 at;
  varying float glow, height;
  void main() {
    if (height < 0.0 || glow <= 0.0) discard;
    float ink = texture2D(atlas, glyph.xy + vec2(at.x, clamp(1.0 - at.y, 0.02, 0.98)) * glyph.zw, 1.6).a;
    gl_FragColor = vec4(vec3(0.62, 0.13, 0.11) * ink * glow, 1.0);
    #include <colorspace_fragment>
  }`;
