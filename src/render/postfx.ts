import * as THREE from 'three';

// 4x4 Bayer ordered-dither matrix.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * PS1-style present pass: render the scene into a low-res target, then quantize color
 * with ordered dithering. Vertex jitter / affine texture warping can be layered on later.
 */
export class Ps1Renderer {
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly postScene = new THREE.Scene();
  private readonly postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    width: number,
    height: number,
    levels = 22,
  ) {
    this.rt = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    const data = new Uint8Array(16);
    for (let i = 0; i < 16; i++) data[i] = Math.round(((BAYER[i] + 0.5) / 16) * 255);
    const dither = new THREE.DataTexture(data, 4, 4, THREE.RedFormat, THREE.UnsignedByteType);
    dither.minFilter = THREE.NearestFilter;
    dither.magFilter = THREE.NearestFilter;
    dither.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        tDither: { value: dither },
        resolution: { value: new THREE.Vector2(width, height) },
        levels: { value: levels },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDither;
        uniform vec2 resolution;
        uniform float levels;
        varying vec2 vUv;

        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          // Render target holds linear light; move to display (gamma) space before quantizing.
          c = pow(max(c, 0.0), vec3(1.0 / 2.2));
          vec2 px = floor(vUv * resolution);
          float d = texture2D(tDither, (mod(px, 4.0) + 0.5) / 4.0).r - 0.5;
          c = floor(c * levels + d + 0.5) / levels;
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }
      `,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.postScene.add(quad);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }
}
