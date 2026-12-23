// Small translucent tactical minimap: static map layer (pre-rendered once per arena) plus live blips.

import { getDestructibles } from '../sim/arena.ts';
import type { MapDef } from '../sim/arena.ts';

export interface MinimapPlayer {
  x: number;
  z: number;
  /** Body facing (radians); 0 faces -Z (up on the map). */
  yaw: number;
  aimYaw: number;
}

export interface MinimapBlip {
  id: number;
  x: number;
  z: number;
  kind: string;
  alive: boolean;
}

const SIZE = 160;
const PAD = 8;

export class Minimap {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D;
  private half = 32;

  constructor() {
    const el = document.getElementById('minimap');
    if (!(el instanceof HTMLCanvasElement)) throw new Error('missing #minimap');
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable (minimap)');
    this.ctx = ctx;
    this.base = document.createElement('canvas');
    this.base.width = SIZE;
    this.base.height = SIZE;
    const bctx = this.base.getContext('2d');
    if (!bctx) throw new Error('2d context unavailable (minimap base)');
    this.baseCtx = bctx;
  }

  private scale(): number {
    return (SIZE / 2 - PAD) / this.half;
  }

  /** Pre-render the static arena layer (bounds, grid, overheads, obstacles, round structures). */
  setMap(map: MapDef): void {
    this.half = map.half;
    const g = this.baseCtx;
    const s = this.scale();
    const cx = SIZE / 2;
    const cy = SIZE / 2;
    g.clearRect(0, 0, SIZE, SIZE);

    // Translucent backdrop + soft grid.
    g.fillStyle = 'rgba(5, 12, 20, 0.52)';
    g.fillRect(0, 0, SIZE, SIZE);
    g.strokeStyle = 'rgba(120, 170, 220, 0.14)';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < 4; i++) {
      const p = Math.round((SIZE * i) / 4) + 0.5;
      g.moveTo(p, 0);
      g.lineTo(p, SIZE);
      g.moveTo(0, p);
      g.lineTo(SIZE, p);
    }
    g.stroke();

    // Playable bounds.
    const b = this.half * s;
    g.strokeStyle = 'rgba(140, 200, 255, 0.55)';
    g.strokeRect(Math.round(cx - b) + 0.5, Math.round(cy - b) + 0.5, Math.round(b * 2), Math.round(b * 2));

    // Overheads (roofs, pipes, bridges, crane booms) as faint footprints.
    g.fillStyle = 'rgba(140, 190, 240, 0.16)';
    for (const o of map.overheads) {
      g.fillRect(cx + (o.x - o.w / 2) * s, cy + (o.z - o.d / 2) * s, o.w * s, o.d * s);
    }

    // Box obstacles.
    for (const o of map.obstacles) {
      g.fillStyle = 'rgba(120, 160, 210, 0.42)';
      g.fillRect(cx + (o.x - o.w / 2) * s, cy + (o.z - o.d / 2) * s, o.w * s, o.d * s);
    }
    g.strokeStyle = 'rgba(175, 215, 250, 0.55)';
    g.lineWidth = 1;
    for (const o of map.obstacles) {
      g.strokeRect(
        Math.round(cx + (o.x - o.w / 2) * s) + 0.5,
        Math.round(cy + (o.z - o.d / 2) * s) + 0.5,
        Math.max(1, Math.round(o.w * s) - 1),
        Math.max(1, Math.round(o.d * s) - 1),
      );
    }

    // Destructible crates / barricades (amber tint).
    g.fillStyle = 'rgba(230, 160, 90, 0.5)';
    for (const o of getDestructibles(map.id)) {
      g.fillRect(cx + (o.x - o.w / 2) * s, cy + (o.z - o.d / 2) * s, o.w * s, o.d * s);
    }

    // Round structures (towers, tanks, mesas, rock pillars).
    for (const c of map.cylinders) {
      g.beginPath();
      g.arc(cx + c.x * s, cy + c.z * s, Math.max(1.5, c.r * s), 0, Math.PI * 2);
      g.fillStyle = 'rgba(130, 175, 220, 0.45)';
      g.fill();
      g.strokeStyle = 'rgba(175, 215, 250, 0.6)';
      g.stroke();
    }
  }

  update(player: MinimapPlayer, blips: MinimapBlip[], lockId: number | null): void {
    const g = this.ctx;
    const s = this.scale();
    const cx = SIZE / 2;
    const cy = SIZE / 2;
    g.clearRect(0, 0, SIZE, SIZE);
    g.drawImage(this.base, 0, 0);

    // Hostile blips.
    for (const e of blips) {
      if (!e.alive) continue;
      const x = cx + e.x * s;
      const y = cy + e.z * s;
      if (e.kind === 'generator') {
        g.fillStyle = '#ffb347';
        g.fillRect(Math.round(x - 3), Math.round(y - 3), 6, 6);
        g.strokeStyle = 'rgba(0, 0, 0, 0.75)';
        g.lineWidth = 1;
        g.strokeRect(Math.round(x - 3) + 0.5, Math.round(y - 3) + 0.5, 5, 5);
        continue;
      }
      const r = e.kind === 'boss' ? 4 : e.kind === 'heavy' ? 3.2 : e.kind === 'turret' ? 3 : 2.4;
      const col =
        e.kind === 'boss' ? '#ffd24a' : e.kind === 'drone' ? '#7fe6ff' : e.kind === 'turret' ? '#ff9a6c' : '#ff5a4a';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.strokeStyle = 'rgba(0, 0, 0, 0.7)';
      g.lineWidth = 1;
      g.stroke();
    }

    // Lock-on marker.
    if (lockId != null) {
      const locked = blips.find((e) => e.alive && e.id === lockId);
      if (locked) {
        g.strokeStyle = '#ffe08a';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(cx + locked.x * s, cy + locked.z * s, 7, 0, Math.PI * 2);
        g.stroke();
      }
    }

    // Player arrow (body facing) + thin aim line.
    const px = cx + player.x * s;
    const py = cy + player.z * s;
    const ax = -Math.sin(player.aimYaw);
    const az = -Math.cos(player.aimYaw);
    g.strokeStyle = 'rgba(155, 232, 255, 0.5)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(px + ax * 16, py + az * 16);
    g.stroke();

    g.save();
    g.translate(px, py);
    g.rotate(-player.yaw);
    g.fillStyle = '#e8fbff';
    g.strokeStyle = '#0a1018';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5, 5.5);
    g.lineTo(0, 3);
    g.lineTo(-5, 5.5);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
