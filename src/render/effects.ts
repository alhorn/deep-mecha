import * as THREE from 'three';
import type { Vec3 } from '../sim/combat.ts';

type FxKind = 'tracer' | 'explosion' | 'spark';

interface Fx {
  kind: FxKind;
  obj: THREE.Object3D;
  mat: THREE.Material;
  life: number;
  maxLife: number;
  radius: number;
}

/** Short-lived visual effects: tracers, sparks, explosions. Low-poly to match the PS1 look. */
export class Effects {
  private readonly items: Fx[] = [];
  private readonly sphereGeo = new THREE.SphereGeometry(1, 6, 5);

  constructor(private readonly scene: THREE.Scene) {}

  addTracer(from: Vec3, to: Vec3, color = 0xffe08a): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(from.x, from.y, from.z),
      new THREE.Vector3(to.x, to.y, to.z),
    ]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.items.push({ kind: 'tracer', obj: line, mat, life: 0.09, maxLife: 0.09, radius: 0 });
  }

  /** Remove every active effect (used when restarting a mission). */
  clear(): void {
    for (const fx of this.items) {
      this.scene.remove(fx.obj);
      if (fx.kind === 'tracer') (fx.obj as THREE.Line).geometry.dispose();
      fx.mat.dispose();
    }
    this.items.length = 0;
  }

  addSpark(pos: Vec3, color = 0xffe08a, size = 0.4): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false });
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    mesh.position.set(pos.x, pos.y, pos.z);
    mesh.scale.setScalar(size);
    this.scene.add(mesh);
    this.items.push({ kind: 'spark', obj: mesh, mat, life: 0.16, maxLife: 0.16, radius: size });
  }

  addExplosion(pos: Vec3, radius: number): void {
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff8a3c,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(this.sphereGeo, outerMat);
    outer.position.set(pos.x, pos.y, pos.z);
    this.scene.add(outer);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b8,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.sphereGeo, coreMat);
    core.position.set(pos.x, pos.y, pos.z);
    this.scene.add(core);

    const life = 0.38;
    this.items.push({
      kind: 'explosion',
      obj: outer,
      mat: outerMat,
      life,
      maxLife: life,
      radius,
    });
    // Core fades faster with its own material.
    const coreFx: Fx = {
      kind: 'spark',
      obj: core,
      mat: coreMat,
      life: life * 0.55,
      maxLife: life * 0.55,
      radius: radius * 0.5,
    };
    this.items.push(coreFx);
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const fx = this.items[i];
      fx.life -= dt;
      const t = Math.max(0, fx.life / fx.maxLife);
      if (fx.life <= 0) {
        this.scene.remove(fx.obj);
        if (fx.kind === 'tracer') {
          (fx.obj as THREE.Line).geometry.dispose();
        }
        fx.mat.dispose();
        this.items.splice(i, 1);
        continue;
      }
      const m = fx.mat as THREE.MeshBasicMaterial | THREE.LineBasicMaterial;
      if (fx.kind === 'tracer') {
        m.opacity = t;
      } else if (fx.kind === 'explosion') {
        const grow = 1 - t * t;
        const s = fx.radius * (0.35 + 0.65 * grow);
        fx.obj.scale.setScalar(s);
        m.opacity = 0.9 * t;
      } else if (fx.kind === 'spark') {
        const grow = 1 - t;
        fx.obj.scale.setScalar(fx.radius * (1 + grow * 1.4));
        m.opacity = t;
      }
    }
  }
}
