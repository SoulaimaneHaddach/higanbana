import * as THREE from 'three';

const SHARPNESS = 0.33;

export class Mirror {
  constructor(ring, floor, ...reflections) {
    this.scene = new THREE.Scene();
    this.scene.add(...reflections);
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.uniforms = {
      image: { value: this.target.texture },
      aspect: { value: 1 },
      ring: { value: ring },
      eye: { value: new THREE.Vector3() },
      unproject: { value: new THREE.Matrix4() },
    };
    this.surface = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        defines: { FLOOR: floor.toFixed(3) },
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying vec2 at;
          void main() {
            at = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }`,
        fragmentShader: `
          uniform sampler2D image;
          uniform float aspect;
          uniform vec3 ring;
          uniform vec3 eye;
          uniform mat4 unproject;
          varying vec2 at;

          vec3 water(vec2 p, vec2 ahead) {
            if (ring.z < 0.0) return vec3(0.0);
            vec2 d = p - ring.xy;
            float l = length(d) + 0.0001;
            float x = l - ring.z * 0.62;
            float packet = exp(-x * x * 11.0 - ring.z * 0.6) * smoothstep(5.0, 3.5, ring.z);
            float facing = dot(d / l, ahead);
            float light = max(0.0, cos(x * 30.0)) * packet * (0.35 + 0.65 * facing * facing);
            return vec3(d / l * sin(x * 30.0) * packet, light + 1.2 * exp(-l * l * 160.0 - ring.z * 9.0));
          }

          void main() {
            vec4 end = unproject * vec4(at * 2.0 - 1.0, 1.0, 1.0);
            vec3 ray = normalize(end.xyz / end.w - eye);
            if (ray.y > -0.001) discard;
            float away = (FLOOR - eye.y) / ray.y;
            vec2 ahead = normalize(ray.xz + vec2(0.00001));
            vec3 w = water(eye.xz + ray.xz * away, ahead);
            float seen = smoothstep(46.0, 14.0, away);
            float light = w.z * seen;
            vec2 from = at + vec2(dot(w.xy, vec2(-ahead.y, ahead.x)) / aspect, dot(w.xy, ahead)) * 0.30 / max(away, 1.0) * seen;
            vec3 sum = vec3(0.0);
            for (int i = 0; i < 9; i++) {
              float r = sqrt((float(i) + 0.5) / 9.0) * 0.0058;
              float a = float(i) * 2.39996;
              sum += texture2D(image, from + vec2(cos(a) / aspect, sin(a)) * r).rgb;
            }
            vec3 c = min(sum / 9.0, vec3(1.5)) * 0.2 * (1.0 + 2.0 * light);
            gl_FragColor = vec4(c + vec3(0.13, 0.15, 0.19) * light, 1.0);
            #include <colorspace_fragment>
            gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
          }`,
      }),
    );
    this.surface.frustumCulled = false;
    this.surface.renderOrder = -1;
  }

  resize(width, height) {
    this.target.setSize(Math.ceil(width * SHARPNESS), Math.ceil(height * SHARPNESS));
    this.uniforms.aspect.value = width / height;
  }

  render(renderer, camera) {
    this.uniforms.eye.value.copy(camera.position);
    this.uniforms.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
  }
}
