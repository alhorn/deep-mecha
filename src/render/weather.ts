// Ambient weather particle system (snow / rain / dust / embers). A single THREE.Points cloud that
// wraps around the camera, so it is cheap and works on any map size.

import * as THREE from 'three';
import type { WeatherId } from '../sim/arena.ts';

const MAX = 650;

interface Preset {
  count: number;
  color: number;
  size: number;
  opacity: number;
  vy: [number, number];
  vx: number;
  vz: number;
  swirl: number;
}

const PRESETS: Record<Exclude<WeatherId, 'clear'>, Preset> = {
  snow: { count: 620, color: 0xffffff, size: 0.36, opacity: 0.88, vy: [-3.4, -2.1], vx: 0.9, vz: 0.4, swirl: 1.3 },
  rain: { count: 650, color: 0xa8cdee, size: 0.24, opacity: 0.5, vy: [-34, -26], vx: 5.0, vz: 2.0, swirl: 0 },
  dust: { count: 460, color: 0xd9b98a, size: 0.44, opacity: 0.32, vy: [-0.7, -0.1], vx: 8.5, vz: 2.6, swirl: 1.0 },
  embers: { count: 460, color: 0xffa03c, size: 0.25, opacity: 0.9, vy: [1.6, 3.4], vx: 1.2, vz: 0.6, swirl: 1.8 },
};

const BOX = { x: 30, yLo: -12, yHi: 18, z: 30 };

export class Weather {
  private readonly pts: THREE.Points;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly phase = new Float32Array(MAX);
  private readonly mat: THREE.PointsMaterial;
  private mode: WeatherId = 'clear';
  private count = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.PointsMaterial({
      size: 0.34,
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.pts = new THREE.Points(geo, this.mat);
    this.pts.frustumCulled = false;
    this.pts.visible = false;
    this.pts.renderOrder = 5;
    scene.add(this.pts);
  }

  setMode(mode: WeatherId, cam: THREE.Vector3): void {
    this.mode = mode;
    if (mode === 'clear') {
      this.count = 0;
      this.pts.visible = false;
      return;
    }
    const p = PRESETS[mode];
    this.count = Math.min(MAX, p.count);
    this.mat.color.setHex(p.color);
    this.mat.size = p.size;
    this.mat.opacity = p.opacity;
    this.pts.visible = true;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      this.pos[k] = cam.x + (Math.random() * 2 - 1) * BOX.x;
      this.pos[k + 1] = cam.y + BOX.yLo + Math.random() * (BOX.yHi - BOX.yLo);
      this.pos[k + 2] = cam.z + (Math.random() * 2 - 1) * BOX.z;
      this.vel[k] = p.vx * (0.7 + Math.random() * 0.6);
      this.vel[k + 1] = p.vy[0] + Math.random() * (p.vy[1] - p.vy[0]);
      this.vel[k + 2] = p.vz * (0.7 + Math.random() * 0.6);
      this.phase[i] = Math.random() * Math.PI * 2;
    }
  }

  update(dt: number, cam: THREE.Vector3, time: number): void {
    if (this.count === 0) return;
    const p = PRESETS[this.mode as Exclude<WeatherId, 'clear'>];
    const d = Math.min(dt, 0.1);
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      this.pos[k] += (this.vel[k] + Math.sin(time * 1.3 + this.phase[i]) * p.swirl) * d;
      this.pos[k + 1] += this.vel[k + 1] * d;
      this.pos[k + 2] += (this.vel[k + 2] + Math.cos(time * 1.1 + this.phase[i]) * p.swirl) * d;
      const dx = this.pos[k] - cam.x;
      if (dx > BOX.x) this.pos[k] -= BOX.x * 2;
      else if (dx < -BOX.x) this.pos[k] += BOX.x * 2;
      const dy = this.pos[k + 1] - cam.y;
      if (dy < BOX.yLo) this.pos[k + 1] += BOX.yHi - BOX.yLo;
      else if (dy > BOX.yHi) this.pos[k + 1] -= BOX.yHi - BOX.yLo;
      const dz = this.pos[k + 2] - cam.z;
      if (dz > BOX.z) this.pos[k + 2] -= BOX.z * 2;
      else if (dz < -BOX.z) this.pos[k + 2] += BOX.z * 2;
    }
    (this.pts.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
