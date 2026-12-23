import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

/** Floating world-anchored texts (damage numbers). Positioned once at spawn, animated by CSS. */
export class Popups {
  private readonly root: HTMLElement;
  private readonly tmp = new Vector3();

  constructor() {
    const el = document.getElementById('popups');
    if (!el) throw new Error('missing #popups');
    this.root = el;
  }

  clear(): void {
    this.root.replaceChildren();
  }

  spawn(
    text: string,
    wx: number,
    wy: number,
    wz: number,
    camera: PerspectiveCamera,
    cls: 'dmg' | 'kill' | 'hurt' | 'warn',
  ): void {
    if (this.root.childElementCount > 40) return;
    this.tmp.set(wx, wy, wz).project(camera);
    if (this.tmp.z > 1 || this.tmp.z < -1) return;
    const x = (this.tmp.x * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 3.5;
    const y = (-this.tmp.y * 0.5 + 0.5) * 100;

    const el = document.createElement('div');
    el.className = `popup ${cls}`;
    el.textContent = text;
    el.style.left = `${x.toFixed(2)}%`;
    el.style.top = `${y.toFixed(2)}%`;
    this.root.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }
}
