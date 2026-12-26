import * as THREE from 'three';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const ROUND = 10;
const THIN = 5;
const UP = new THREE.Vector3(0, 1, 0);


export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The flower head: a ring of florets on one stem. Each floret has six narrow
 * tepals that curl right back, six long stamens and a style.
 *
 * Lengths are in tepal lengths. The origin is where the florets join the stem.
 */
export class Umbel {
  constructor({ seed = 1, florets = 7, stem = 0 } = {}) {
    const rnd = random(seed);
    const vary = (amount) => (rnd() - 0.5) * 2 * amount;

    this.stem = stem;
    this.along = 42;
    this.across = 6;

    this.florets = Array.from({ length: florets }, (_, i) => ({
      index: i,
      azimuth: (i / florets) * Math.PI * 2 + vary(0.13),
      rise: 0.2 + vary(0.13),
      delay: rnd(),
      size: 1 + vary(0.07),
      tepals: Array.from({ length: 6 }, (_, j) => ({
        angle: (j / 6) * Math.PI * 2 + vary(0.08),
        curl: 3.7 + vary(0.55),
        flare: 0.42 + vary(0.1),
        phase: rnd() * 6.28,
        length: 1.2 + vary(0.08),
        inner: j % 2,
      })),
      // The seventh is the style: a little longer, with no anther.
      stamens: Array.from({ length: 7 }, (_, j) => ({
        angle: (j / 6) * Math.PI * 2 + vary(0.25),
        spread: j === 6 ? 0.03 : 0.25 + vary(0.07),
        lift: 0.86 + vary(0.12),
        length: (j === 6 ? 2.65 : 2.35) + vary(0.14),
        style: j === 6,
        phase: rnd() * 6.28,
      })),
    }));

    this.allocate();
    this.update(0);
  }

  allocate() {
    this.positions = [];
    this.indices = [];
    this.cursor = 0;
    this.parts = [];
    this.building = true;
    this.write(0);
    this.building = false;

    const g = (this.geometry = new THREE.BufferGeometry());
    this.positions = new Float32Array(this.positions);
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    g.setIndex(this.indices);
  }

  update(bloom) {
    this.cursor = 0;
    this.write(bloom);
    this.geometry.computeVertexNormals();
  }

  vertex(p) {
    const i = this.cursor++ * 3;
    this.positions[i] = p.x;
    this.positions[i + 1] = p.y;
    this.positions[i + 2] = p.z;
  }

  // Joins `rows` rows of `cols` vertices that start at the vertex `first`.
  grid(first, rows, cols, closed, kind, floret = -1) {
    if (!this.building) return;
    this.parts.push({ first, rows, cols, closed, kind, floret });
    const spans = closed ? cols : cols - 1;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < spans; c++) {
        const a = first + r * cols + c;
        const b = first + r * cols + ((c + 1) % cols);
        this.indices.push(a, a + cols, b, b, a + cols, b + cols);
      }
    }
  }

  ring(p, tangent, side, radius, sides) {
    n1.copy(side).addScaledVector(tangent, -side.dot(tangent)).normalize();
    n2.crossVectors(tangent, n1);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      v.copy(p).addScaledVector(n1, Math.cos(a) * radius).addScaledVector(n2, Math.sin(a) * radius);
      this.vertex(v);
    }
  }

  write(bloom) {
    if (this.stem) this.writeStem();
    for (const f of this.florets) {
      const open = smoothstep(clamp(bloom * 1.45 - f.delay * 0.45, 0, 1), 0, 1);
      this.writeFloret(f, open);
    }
    this.writeBracts(bloom);
  }

  writeStem() {
    const first = this.cursor;
    side.set(1, 0, 0);
    for (let i = 0; i <= 4; i++) {
      p.set(0, -this.stem * (1 - i / 4), 0);
      this.ring(p, UP, side, lerp(0.1, 0.07, i / 4), ROUND);
    }
    this.grid(first, 5, ROUND, true, 'stem');
  }

  writeFloret(f, open) {
    // Buds stand together, then lean out until they face sideways.
    const rise = lerp(1.3, f.rise, smoothstep(open, 0, 0.75));
    axis.set(Math.cos(f.azimuth) * Math.cos(rise), Math.sin(rise), Math.sin(f.azimuth) * Math.cos(rise));
    e1.set(-Math.sin(f.azimuth), 0, Math.cos(f.azimuth));
    e2.crossVectors(axis, e1);

    const stalk = lerp(0.38, 0.62, open) * f.size;
    const first = this.cursor;
    for (let i = 0; i <= 4; i++) {
      const s = i / 4;
      p.copy(axis).multiplyScalar(s * stalk);
      p.y += Math.sin(s * Math.PI) * 0.05;
      this.ring(p, axis, e1, lerp(0.045, 0.062, s * s), ROUND);
    }
    this.grid(first, 5, ROUND, true, 'stalk', f.index);
    base.copy(axis).multiplyScalar(stalk);

    for (const t of f.tepals) this.writeTepal(t, f, open);
    for (const s of f.stamens) this.writeStamen(s, f, open);
  }

  writeTepal(t, f, open) {
    const length = lerp(0.74, t.length, smoothstep(open, 0, 0.8)) * f.size;
    const step = length / this.along;
    const width = lerp(0.085, 0.098, open) * (t.inner ? 0.9 : 1);
    const cup = lerp(0.75, 0.22, open);
    const curl = open ** 1.25;

    radial.copy(e1).multiplyScalar(Math.cos(t.angle)).addScaledVector(e2, Math.sin(t.angle));
    binormal.crossVectors(axis, radial);
    const first = this.cursor;
    let r = 0.035 + t.inner * 0.004;
    let y = -0.01;

    for (let i = 0; i <= this.along; i++) {
      const s = i / this.along;
      const closedAngle = 0.24 * Math.cos(Math.PI * s) - 0.045; // meets in a point
      const openAngle = t.flare + t.curl * s ** 1.35;
      const a = lerp(closedAngle, openAngle, curl);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      if (i) {
        r += sin * step;
        y += cos * step;
      }
      normal.copy(radial).multiplyScalar(cos).addScaledVector(axis, -sin);
      p.copy(base).addScaledVector(axis, y).addScaledVector(radial, r);

      const budShape = Math.sin(Math.PI * (0.2 + 0.8 * s)) ** 0.85;
      const openShape = Math.min(1, 0.42 + s * 2.1) * (1 - s ** 3.2) ** 0.75;
      const half = width * Math.max(0.02, lerp(budShape || 0, openShape, open));
      for (let j = 0; j <= this.across; j++) {
        const u = (j / this.across) * 2 - 1;
        // Crinkled margins, only once the tepal has unrolled.
        const ripple = Math.sin(s * 30 + t.phase + u * 1.4) * Math.abs(u) * 0.036 * open * Math.sin(Math.PI * Math.min(1, s * 1.1));
        v.copy(p)
          .addScaledVector(binormal, u * half)
          .addScaledVector(normal, -cup * u * u * half + ripple);
        this.vertex(v);
      }
    }
    this.grid(first, this.along + 1, this.across + 1, false, 'tepal', f.index);
  }

  writeStamen(m, f, open) {
    const out = smoothstep(open, 0.12, 1);
    const length = lerp(0.45, m.length, out) * f.size;
    const step = length / this.along;
    const spread = m.spread * out;

    d0.copy(axis).multiplyScalar(Math.cos(spread))
      .addScaledVector(e1, Math.cos(m.angle) * Math.sin(spread))
      .addScaledVector(e2, Math.sin(m.angle) * Math.sin(spread));
    d0.y -= 0.2 * out;

    const first = this.cursor;
    p.copy(base);
    for (let i = 0; i <= this.along; i++) {
      const s = i / this.along;
      // They leave sideways and sweep up, which gives the head its crown.
      const k = m.lift * out * s ** 1.5;
      tangent.copy(d0).multiplyScalar(1 - k);
      tangent.y += k;
      tangent.normalize();
      if (i) p.addScaledVector(tangent, step);
      this.ring(p, tangent, e1, lerp(0.0165, 0.0095, s), THIN);
    }
    this.grid(first, this.along + 1, THIN, true, 'stamen', f.index);

    if (m.style) return;
    // The anther balances across the tip of the filament.
    n1.copy(e1).addScaledVector(tangent, -e1.dot(tangent)).normalize();
    n2.crossVectors(tangent, n1);
    lean.copy(n2).multiplyScalar(Math.cos(m.phase)).addScaledVector(n1, Math.sin(m.phase)).addScaledVector(tangent, 0.3).normalize();
    side.copy(tangent);
    tip.copy(p);
    const start = this.cursor;
    const size = lerp(0.35, 1, out);
    for (let i = 0; i <= 5; i++) {
      const s = (i / 5) * 2 - 1;
      p.copy(tip).addScaledVector(lean, s * 0.085 * size).addScaledVector(side, -s * s * 0.018);
      this.ring(p, lean, side, Math.sqrt(Math.max(0.01, 1 - s * s)) * 0.026 * size, ROUND);
    }
    this.grid(start, 6, ROUND, true, 'anther', f.index);
  }

  // Two papery bracts that wrapped the buds, and hang back as they open.
  writeBracts(bloom) {
    for (let b = 0; b < 2; b++) {
      const az = b * Math.PI + 0.5;
      radial.set(Math.cos(az), 0, Math.sin(az));
      binormal.set(-Math.sin(az), 0, Math.cos(az));
      const first = this.cursor;
      let r = 0.07;
      let y = -0.05;
      for (let i = 0; i <= 8; i++) {
        const s = i / 8;
        const a = lerp(0.38 - 0.4 * s, 1.1 + 1.7 * s, smoothstep(bloom, 0.05, 0.8));
        if (i) {
          r += (Math.sin(a) * 0.62) / 8;
          y += (Math.cos(a) * 0.62) / 8;
        }
        const half = 0.13 * (1 - s ** 1.6) + 0.004;
        for (let j = 0; j <= 2; j++) {
          const u = j - 1;
          v.set(0, y, 0).addScaledVector(radial, r - Math.abs(u) * half * 0.5).addScaledVector(binormal, u * half);
          this.vertex(v);
        }
      }
      this.grid(first, 9, 3, false, 'bract');
    }
  }
}

const vec = () => new THREE.Vector3();
const v = vec(), p = vec(), n1 = vec(), n2 = vec(), side = vec(), axis = vec(), e1 = vec(), e2 = vec();
const base = vec(), radial = vec(), binormal = vec(), normal = vec(), d0 = vec(), tangent = vec(), lean = vec(), tip = vec();
