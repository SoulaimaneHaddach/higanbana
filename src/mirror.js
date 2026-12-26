import * as THREE from 'three';

const SHARPNESS = 0.33;

export class Mirror {
  constructor(reflection) {
    this.scene = new THREE.Scene();
    this.scene.add(reflection);
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.surface = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { image: { value: this.target.texture }, aspect: { value: 1 } },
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
          varying vec2 at;
          void main() {
            vec3 sum = vec3(0.0);
            for (int i = 0; i < 12; i++) {
              float r = sqrt((float(i) + 0.5) / 12.0) * 0.0058;
              float a = float(i) * 2.39996;
              sum += texture2D(image, at + vec2(cos(a) / aspect, sin(a)) * r).rgb;
            }
            vec3 c = min(sum / 12.0, vec3(1.5)) * 0.2;
            gl_FragColor = vec4(c, 1.0);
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
    this.surface.material.uniforms.aspect.value = width / height;
  }

  render(renderer, camera) {
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
  }
}
