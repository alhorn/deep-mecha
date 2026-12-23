// Pure destructible-prop logic (crates, barricades, fuel tanks): no DOM / Three.js.

import { rayBox } from './combat.ts';
import { getDestructibles } from './arena.ts';
import type { Box, MapDef, SolidBox } from './arena.ts';

export interface DestructibleProp {
  id: number;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export function createDestructibles(map: MapDef): DestructibleProp[] {
  return getDestructibles(map.id).map((o, i) => ({
    id: i + 1,
    x: o.x,
    z: o.z,
    w: o.w,
    d: o.d,
    h: o.h,
    color: o.color,
    hp: o.hp,
    maxHp: o.hp,
    alive: true,
  }));
}

export function propCollider(p: DestructibleProp): Box {
  return { minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2 };
}

export function propSolid(p: DestructibleProp): SolidBox {
  return { minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minY: 0, maxY: p.h, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2 };
}

export interface PropDamage {
  prop: DestructibleProp;
  index: number;
  amount: number;
  killed: boolean;
}

/**
 * Splash damage: every alive prop whose box is within `radius` of the blast loses HP with
 * linear falloff down to `minFactor`. Props that reach 0 HP become destroyed (alive = false).
 */
export function damagePropsInRadius(
  props: DestructibleProp[],
  bx: number,
  by: number,
  bz: number,
  radius: number,
  damage: number,
  minFactor = 0.35,
): PropDamage[] {
  const out: PropDamage[] = [];
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (!p.alive) continue;
    const cx = Math.max(p.x - p.w / 2, Math.min(p.x + p.w / 2, bx));
    const cy = Math.max(0, Math.min(p.h, by));
    const cz = Math.max(p.z - p.d / 2, Math.min(p.z + p.d / 2, bz));
    const dist = Math.hypot(cx - bx, cy - by, cz - bz);
    if (dist > radius) continue;
    const factor = Math.max(minFactor, Math.min(1, 1 - dist / radius));
    const amount = Math.max(1, Math.round(damage * factor));
    p.hp = Math.max(0, p.hp - amount);
    const killed = p.hp <= 0;
    if (killed) p.alive = false;
    out.push({ prop: p, index: i, amount, killed });
  }
  return out;
}

export interface PropSegmentHit {
  prop: DestructibleProp;
  index: number;
  /** Distance from the segment start to the entry point. */
  t: number;
}

/** Nearest alive prop hit by a finite segment (player hitscan tracer). */
export function segmentHitProp(
  props: DestructibleProp[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): PropSegmentHit | null {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;
  let best: PropSegmentHit | null = null;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (!p.alive) continue;
    const t = rayBox(ax, ay, az, nx, ny, nz, propSolid(p));
    if (t != null && t <= len && (best == null || t < best.t)) best = { prop: p, index: i, t };
  }
  return best;
}
