import * as THREE from 'three';
import { random } from './umbel.js';

const FLAKES = 1100;

export class Snow {
  constructor({ clock, time, scale }, stem) {
    const rnd = random(21);
    const spot = [];
    const look = [];
    for (let i = 0; i < FLAKES; i++) {
      spot.push((rnd() - 0.5) * 18, rnd() * 8, (rnd() - 0.5) * 18);
      look.push(0.007 + 0.013 * rnd() ** 2, 0.1 + 0.16 * rnd(), rnd() * 6.2832);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(spot, 3));
    g.setAttribute('look', new THREE.Float32BufferAttribute(look, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { clock, time, scale },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float clock, time, scale;
        attribute vec3 look;
        varying float glow;
        void main() {
          vec3 p = position;
          float h = mod(p.y - time * look.y, 8.0);
          p.y = h - ${stem.toFixed(2)};
          p.x += 0.24 * sin(time * 0.45 + look.z);
          p.z += 0.24 * cos(time * 0.37 + look.z * 1.7);
          vec4 seen = viewMatrix * vec4(p, 1.0);
          float away = -seen.z;
          float size = look.x * scale / max(away, 0.1);
          gl_PointSize = clamp(size * 2.0, 2.0, 18.0);
          glow = min(1.0, size * 2.0 / gl_PointSize) * smoothstep(0.5, 2.2, away) * smoothstep(38.0, 10.0, away);
          glow *= smoothstep(0.0, 0.35, h) * smoothstep(8.0, 7.0, h) * smoothstep(0.4, 3.5, clock);
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: `
        varying float glow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vec3(0.62, 0.70, 0.80) * glow * 0.6 * smoothstep(1.0, 0.15, d), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.object = new THREE.Points(g, m);
    this.object.frustumCulled = false;
    this.object.renderOrder = 1;
  }
}
