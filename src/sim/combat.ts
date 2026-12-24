// Pure combat logic: lock-on, weapons, missiles, damage, respawn. No DOM / Three.js.
// The renderer consumes the events emitted by stepCombat to spawn visual effects.

import type { SolidBox } from './arena.ts';
import { BLADES, DEFAULT_BUILD, FRAMES, RIFLES, SHOULDERS, getFrameStats, resolveLoadout } from './build.ts';
import type { Build, Loadout } from './build.ts';
import { applyModules } from './modules.ts';
import type { ModuleId } from './modules.ts';
import { applyParts } from './parts.ts';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface EnemyTarget {
  id: number;
  /** Feet position. */
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  ap: number;
  maxAp: number;
  alive: boolean;
  respawnTimer: number;
  /** When false, destroyed targets stay down (mission enemies). Defaults to true. */
  respawns?: boolean;
}

export interface Missile {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetId: number | null;
  life: number;
  age: number;
}

export interface CombatState {
  ap: number;
  maxAp: number;
  lockId: number | null;
  rifleAmmo: number;
  /** Remaining reload time; 0 when not reloading. */
  rifleReload: number;
  rifleCooldown: number;
  missileAmmo: number;
  missileReload: number;
  missileCooldown: number;
  bladeCooldown: number;
  /** Remaining time of the current swing; 0 when idle. */
  bladeSwing: number;
  bladeHitDone: boolean;
  missiles: Missile[];
  nextMissileId: number;
  kills: number;
  /** >0 briefly after a successful hit (HUD hit marker). */
  hitMarker: number;
  /** Resolved weapons + frame of the current build. */
  loadout: Loadout;
  /** Lock-on range multiplier (head parts). */
  lockRangeMul: number;
}

export const COMBAT = {
  maxAp: 1000,
  /** Default player hull points (each frame in build.ts overrides this). */
  playerAp: FRAMES.medium.ap,
  respawnTime: 5,
  lockRange: 90,
  lockConeCos: Math.cos((24 * Math.PI) / 180),
  lockMinDotY: -0.6,
  lockMaxDotY: 0.8,
  // Baseline (medium frame + standard weapons) specs, shared with tests and the default build.
  rifle: RIFLES.rifle,
  blade: BLADES.blade,
  missile: SHOULDERS.pod,
};

const ENEMY_DEFS: Array<{ x: number; z: number }> = [
  { x: -9, z: -27 },
  { x: 10, z: -28 },
  { x: 25, z: 12 },
  { x: -25, z: -6 },
];

export function createEnemies(): EnemyTarget[] {
  return ENEMY_DEFS.map((d, i) => ({
    id: i + 1,
    x: d.x,
    y: 0,
    z: d.z,
    radius: 1.9,
    height: 4.2,
    ap: COMBAT.maxAp,
    maxAp: COMBAT.maxAp,
    alive: true,
    respawnTimer: 0,
  }));
}

export function enemyCenter(e: EnemyTarget): Vec3 {
  return { x: e.x, y: e.y + e.height * 0.55, z: e.z };
}

export function createCombatState(build: Build = DEFAULT_BUILD, modules: ModuleId[] = []): CombatState {
  const base = resolveLoadout(build);
  // Body parts tune stats + loadout first, then passive modules layer on top.
  const parts = applyParts(getFrameStats(build.frame), base, build);
  const fx = modules.length > 0 ? applyModules(parts.stats, parts.loadout, modules) : null;
  const loadout = fx ? fx.loadout : parts.loadout;
  const maxAp = Math.round(loadout.frame.ap * parts.apMul * (fx ? fx.maxApMul : 1));
  return {
    ap: maxAp,
    maxAp,
    lockRangeMul: parts.lockRangeMul,
    lockId: null,
    rifleAmmo: loadout.rifle.mag,
    rifleReload: 0,
    rifleCooldown: 0,
    missileAmmo: loadout.missile.mag,
    missileReload: 0,
    missileCooldown: 0,
    bladeCooldown: 0,
    bladeSwing: 0,
    bladeHitDone: true,
    missiles: [],
    nextMissileId: 1,
    kills: 0,
    hitMarker: 0,
    loadout,
  };
}

export type CombatEvent =
  | { type: 'shot'; origin: Vec3; end: Vec3; hit: boolean }
  | { type: 'blade'; hit: boolean }
  | { type: 'missile'; id: number }
  | { type: 'explosion'; x: number; y: number; z: number; radius: number }
  | { type: 'damage'; enemyId: number; amount: number; x: number; y: number; z: number; killed: boolean }
  | { type: 'reload'; weapon: 'rifle' | 'missile' }
  | { type: 'respawn'; enemyId: number };

export interface CombatContext {
  mechX: number;
  mechY: number;
  mechZ: number;
  mechYaw: number;
  /** Aim yaw used for the blade arc. */
  aimYaw: number;
  camX: number;
  camY: number;
  camZ: number;
  camDirX: number;
  camDirY: number;
  camDirZ: number;
  fire: boolean;
  missiles: boolean;
  blade: boolean;
  lockPressed: boolean;
  boxes: SolidBox[];
}

export interface LockQuery {
  mechX: number;
  mechY: number;
  mechZ: number;
  aimYaw: number;
  boxes: SolidBox[];
  /** Effective lock range (defaults to COMBAT.lockRange). */
  lockRange?: number;
}

// ---------------------------------------------------------------------------
// Raycasting helpers
// ---------------------------------------------------------------------------

/** Ray vs sphere: returns hit distance along the ray, or null. */
export function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  r: number,
): number | null {
  const mx = ox - cx;
  const my = oy - cy;
  const mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - r * r;
  if (c > 0 && b > 0) return null;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : c <= 0 ? 0 : null;
}

/** Ray vs AABB (slab test): returns entry distance, or null. */
export function rayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  b: SolidBox,
): number | null {
  let tmin = -Infinity;
  let tmax = Infinity;
  const slab = (o: number, d: number, lo: number, hi: number): boolean => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    return tmin <= tmax;
  };
  if (!slab(ox, dx, b.minX, b.maxX)) return null;
  if (!slab(oy, dy, b.minY, b.maxY)) return null;
  if (!slab(oz, dz, b.minZ, b.maxZ)) return null;
  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : 0;
}

/** Nearest solid hit along the ray within maxDist. */
export function rayArena(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  boxes: SolidBox[],
): number | null {
  let best: number | null = null;
  for (const b of boxes) {
    const t = rayBox(ox, oy, oz, dx, dy, dz, b);
    if (t != null && t <= maxDist && (best == null || t < best)) best = t;
  }
  return best;
}

/** Clear 3D line between two points (no solid geometry in between). */
export function lineOfSight(from: Vec3, to: Vec3, boxes: SolidBox[]): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return true;
  const t = rayArena(from.x, from.y, from.z, dx / len, dy / len, dz / len, len - 0.2, boxes);
  return t == null;
}

// ---------------------------------------------------------------------------
// Lock-on
// ---------------------------------------------------------------------------

/** Alive enemies inside the forward lock cone with clear line of sight, best first. */
export function findLockCandidates(enemies: EnemyTarget[], q: LockQuery): number[] {
  const dirX = -Math.sin(q.aimYaw);
  const dirZ = -Math.cos(q.aimYaw);
  const chestY = q.mechY + 3.1;
  const maxRange = q.lockRange ?? COMBAT.lockRange;
  const scored: Array<{ id: number; score: number }> = [];
  for (const e of enemies) {
    if (!e.alive) continue;
    const c = enemyCenter(e);
    const dx = c.x - q.mechX;
    const dy = c.y - chestY;
    const dz = c.z - q.mechZ;
    const distH = Math.hypot(dx, dz);
    if (distH > maxRange) continue;
    if (dy < COMBAT.lockMinDotY * distH - 6 || dy > COMBAT.lockMaxDotY * distH + 10) continue;
    const dot = distH < 1e-6 ? 1 : (dx * dirX + dz * dirZ) / distH;
    if (dot < COMBAT.lockConeCos) continue;
    if (!lineOfSight({ x: q.mechX, y: chestY, z: q.mechZ }, c, q.boxes)) continue;
    scored.push({ id: e.id, score: Math.acos(Math.max(-1, Math.min(1, dot))) + distH * 0.002 });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored.map((s) => s.id);
}

/** Nearest alive enemy anywhere around the mech (line-of-sight targets preferred). */
function nearestAlive(
  enemies: EnemyTarget[],
  mechX: number,
  mechY: number,
  mechZ: number,
  excludeId: number | null,
  boxes: SolidBox[],
): number | null {
  const chestY = mechY + 3.1;
  let bestLos: { id: number; d: number } | null = null;
  let bestAny: { id: number; d: number } | null = null;
  for (const e of enemies) {
    if (!e.alive || e.id === excludeId) continue;
    const c = enemyCenter(e);
    const d = Math.hypot(c.x - mechX, c.y - chestY, c.z - mechZ);
    if (bestAny == null || d < bestAny.d) bestAny = { id: e.id, d };
    if (lineOfSight({ x: mechX, y: chestY, z: mechZ }, c, boxes) && (bestLos == null || d < bestLos.d)) {
      bestLos = { id: e.id, d };
    }
  }
  return (bestLos ?? bestAny)?.id ?? null;
}

// ---------------------------------------------------------------------------
// Step
// ---------------------------------------------------------------------------

export function stepCombat(
  state: CombatState,
  ctx: CombatContext,
  enemies: EnemyTarget[],
  dt: number,
): CombatEvent[] {
  const events: CombatEvent[] = [];
  let lostLock = false;
  const W = state.loadout;

  const hitEnemy = (enemy: EnemyTarget, amount: number, hx: number, hy: number, hz: number): void => {
    if (!enemy.alive) return;
    const dmg = Math.max(1, Math.round(amount));
    enemy.ap = Math.max(0, enemy.ap - dmg);
    state.hitMarker = 0.14;
    const killed = enemy.ap <= 0;
    if (killed) {
      enemy.alive = false;
      enemy.respawnTimer = enemy.respawns === false ? Number.POSITIVE_INFINITY : COMBAT.respawnTime;
      state.kills++;
      if (state.lockId === enemy.id) {
        state.lockId = null;
        lostLock = true;
      }
    }
    events.push({ type: 'damage', enemyId: enemy.id, amount: dmg, x: hx, y: hy, z: hz, killed });
  };

  const explode = (x: number, y: number, z: number, radius: number, baseDamage: number): void => {
    events.push({ type: 'explosion', x, y, z, radius });
    for (const e of enemies) {
      if (!e.alive) continue;
      const c = enemyCenter(e);
      const d = Math.hypot(c.x - x, c.y - y, c.z - z);
      if (d > e.radius + radius) continue;
      const f = Math.max(W.missile.minSplash, 1 - Math.max(0, d - e.radius) / radius);
      hitEnemy(e, baseDamage * f, c.x, c.y, c.z);
    }
  };

  // --- timers / respawn / hit marker
  state.hitMarker = Math.max(0, state.hitMarker - dt);
  for (const e of enemies) {
    if (e.alive) continue;
    e.respawnTimer -= dt;
    if (e.respawnTimer <= 0) {
      e.alive = true;
      e.ap = e.maxAp;
      e.respawnTimer = 0;
      events.push({ type: 'respawn', enemyId: e.id });
    }
  }
  if (state.rifleCooldown > 0) state.rifleCooldown = Math.max(0, state.rifleCooldown - dt);
  if (state.missileCooldown > 0) state.missileCooldown = Math.max(0, state.missileCooldown - dt);
  if (state.bladeCooldown > 0) state.bladeCooldown = Math.max(0, state.bladeCooldown - dt);
  if (state.rifleReload > 0) {
    state.rifleReload -= dt;
    if (state.rifleReload <= 0) {
      state.rifleReload = 0;
      state.rifleAmmo = W.rifle.mag;
    }
  }
  if (state.missileReload > 0) {
    state.missileReload -= dt;
    if (state.missileReload <= 0) {
      state.missileReload = 0;
      state.missileAmmo = W.missile.mag;
    }
  }

  const fwdX = -Math.sin(ctx.mechYaw);
  const fwdZ = -Math.cos(ctx.mechYaw);
  const rightX = Math.cos(ctx.mechYaw);
  const rightZ = -Math.sin(ctx.mechYaw);

  // --- lock-on: press cycles through candidates in the cone (single target toggles off)
  if (ctx.lockPressed) {
    const cands = findLockCandidates(enemies, {
      mechX: ctx.mechX,
      mechY: ctx.mechY,
      mechZ: ctx.mechZ,
      aimYaw: ctx.aimYaw,
      boxes: ctx.boxes,
      lockRange: COMBAT.lockRange * (state.lockRangeMul ?? 1),
    });
    const cur = state.lockId;
    if (cands.length === 0) {
      // Nobody in the forward cone: snap to the nearest alive hostile anywhere around.
      state.lockId = nearestAlive(enemies, ctx.mechX, ctx.mechY, ctx.mechZ, null, ctx.boxes);
    } else if (cur != null && cands.includes(cur)) {
      // Current target is in the cone: switch to the next cone target, or (if it is the only
      // one there) to the nearest other hostile; stay on it if it is the last one alive.
      state.lockId =
        cands.length > 1
          ? cands[(cands.indexOf(cur) + 1) % cands.length]
          : nearestAlive(enemies, ctx.mechX, ctx.mechY, ctx.mechZ, cur, ctx.boxes) ?? cur;
    } else {
      state.lockId = cands[0];
    }
  }

  const currentLock = (): EnemyTarget | null => {
    if (state.lockId == null) return null;
    const e = enemies.find((en) => en.id === state.lockId && en.alive);
    return e ?? null;
  };

  // --- blade
  if (ctx.blade && state.bladeCooldown <= 0) {
    state.bladeCooldown = W.blade.cooldown;
    state.bladeSwing = W.blade.swingTime;
    state.bladeHitDone = false;
  }
  if (state.bladeSwing > 0) {
    const elapsed = W.blade.swingTime - state.bladeSwing;
    if (!state.bladeHitDone && elapsed >= W.blade.hitDelay) {
      state.bladeHitDone = true;
      const ax = -Math.sin(ctx.aimYaw);
      const az = -Math.cos(ctx.aimYaw);
      let hit = false;
      for (const e of enemies) {
        if (!e.alive) continue;
        const dx = e.x - ctx.mechX;
        const dz = e.z - ctx.mechZ;
        const dist = Math.hypot(dx, dz);
        if (dist - e.radius > W.blade.range) continue;
        const cy = e.y + e.height * 0.5;
        if (Math.abs(cy - (ctx.mechY + 2.8)) > W.blade.vertical) continue;
        if (dist > 0.5) {
          const dot = (dx * ax + dz * az) / dist;
          if (dot < W.blade.arcCos) continue;
        }
        const c = enemyCenter(e);
        hitEnemy(e, W.blade.damage, c.x, c.y, c.z);
        hit = true;
      }
      events.push({ type: 'blade', hit });
    }
    state.bladeSwing = Math.max(0, state.bladeSwing - dt);
  }

  // --- rifle (hitscan)
  if (ctx.fire && state.rifleReload <= 0 && state.rifleCooldown <= 0) {
    if (state.rifleAmmo <= 0) {
      state.rifleReload = W.rifle.reload;
      events.push({ type: 'reload', weapon: 'rifle' });
    } else {
      state.rifleAmmo--;
      state.rifleCooldown = W.rifle.cooldown;
      const ox = ctx.mechX + fwdX * 1.6 + rightX * 1.35;
      const oy = ctx.mechY + 3.0;
      const oz = ctx.mechZ + fwdZ * 1.6 + rightZ * 1.35;
      const locked = currentLock();
      let tx: number;
      let ty: number;
      let tz: number;
      if (locked) {
        const c = enemyCenter(locked);
        tx = c.x;
        ty = c.y;
        tz = c.z;
      } else {
        const aimDist = 45;
        tx = ctx.camX + ctx.camDirX * aimDist;
        ty = ctx.camY + ctx.camDirY * aimDist;
        tz = ctx.camZ + ctx.camDirZ * aimDist;
      }
      let dx = tx - ox;
      let dy = ty - oy;
      let dz = tz - oz;
      let dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      if (!locked) {
        // Free-aim spread: jitter inside a small cone around the shot direction.
        const spread = W.rifle.spreadFree;
        const a = (Math.random() * 2 - 1) * spread;
        const b = (Math.random() * 2 - 1) * spread;
        // Orthonormal basis around (dx, dy, dz).
        let rx = -dz;
        let rz = dx;
        const rl = Math.hypot(rx, rz) || 1;
        rx /= rl;
        rz /= rl;
        const ux = dy * rz;
        const uy = dz * rx - dx * rz;
        const uz = -dy * rx;
        dx += rx * a + ux * b;
        dy += uy * b;
        dz += rz * a + uz * b;
        dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
      }

      const range = W.rifle.range;
      let hitEnemyT: number | null = null;
      let hitEnemyRef: EnemyTarget | null = null;
      for (const e of enemies) {
        if (!e.alive) continue;
        const c = enemyCenter(e);
        const t = raySphere(ox, oy, oz, dx, dy, dz, c.x, c.y, c.z, e.radius);
        if (t != null && t <= range && (hitEnemyT == null || t < hitEnemyT)) {
          hitEnemyT = t;
          hitEnemyRef = e;
        }
      }
      let wallT = rayArena(ox, oy, oz, dx, dy, dz, range, ctx.boxes);
      // Ignore geometry hugging the muzzle (the rifle sticks out to the side, so shooting while
      // pressed against cover must not eat the shot at point-blank range).
      if (wallT != null && wallT <= 1.0) wallT = null;
      let ex: number;
      let ey: number;
      let ez: number;
      let hit = false;
      if (hitEnemyRef && hitEnemyT != null && (wallT == null || hitEnemyT < wallT)) {
        ex = ox + dx * hitEnemyT;
        ey = oy + dy * hitEnemyT;
        ez = oz + dz * hitEnemyT;
        hitEnemy(hitEnemyRef, W.rifle.damage, ex, ey, ez);
        hit = true;
      } else if (wallT != null) {
        ex = ox + dx * wallT;
        ey = oy + dy * wallT;
        ez = oz + dz * wallT;
      } else {
        ex = ox + dx * range;
        ey = oy + dy * range;
        ez = oz + dz * range;
      }
      events.push({ type: 'shot', origin: { x: ox, y: oy, z: oz }, end: { x: ex, y: ey, z: ez }, hit });
    }
  }

  // --- missile launch
  if (ctx.missiles && state.missileReload <= 0 && state.missileCooldown <= 0) {
    if (state.missileAmmo > 0) {
      state.missileAmmo--;
      state.missileCooldown = W.missile.cooldown;
      const locked = currentLock();
      const ox = ctx.mechX + fwdX * 0.6 - rightX * 1.3;
      const oy = ctx.mechY + 3.7;
      const oz = ctx.mechZ + fwdZ * 0.6 - rightZ * 1.3;
      let vx: number;
      let vy: number;
      let vz: number;
      if (locked) {
        const c = enemyCenter(locked);
        const lx = c.x - ox;
        const ly = c.y - oy;
        const lz = c.z - oz;
        const ll = Math.hypot(lx, ly, lz) || 1;
        vx = (lx / ll) * 10;
        vy = (ly / ll) * 10;
        vz = (lz / ll) * 10;
      } else {
        // Free-aim launch: head toward the crosshair point (camPos + camDir * distance),
        // the same convergence point the rifle uses, instead of flying blindly upwards.
        const aimDist = 45;
        const lx = ctx.camX + ctx.camDirX * aimDist - ox;
        const ly = ctx.camY + ctx.camDirY * aimDist - oy;
        const lz = ctx.camZ + ctx.camDirZ * aimDist - oz;
        const ll = Math.hypot(lx, ly, lz) || 1;
        vx = (lx / ll) * 10;
        vy = (ly / ll) * 10;
        vz = (lz / ll) * 10;
      }
      const m: Missile = {
        id: state.nextMissileId++,
        x: ox,
        y: oy,
        z: oz,
        vx,
        vy,
        vz,
        targetId: locked ? locked.id : null,
        life: W.missile.life,
        age: 0,
      };
      state.missiles.push(m);
      events.push({ type: 'missile', id: m.id });
      if (state.missileAmmo === 0) {
        state.missileReload = W.missile.reload;
        events.push({ type: 'reload', weapon: 'missile' });
      }
    } else {
      state.missileReload = W.missile.reload;
      events.push({ type: 'reload', weapon: 'missile' });
    }
  }

  // --- missiles update
  if (state.missiles.length > 0) {
    const remaining: Missile[] = [];
    for (const m of state.missiles) {
      m.life -= dt;
      m.age += dt;
      const tgt = m.targetId != null ? enemies.find((e) => e.id === m.targetId && e.alive) : undefined;
      let speed = Math.hypot(m.vx, m.vy, m.vz);
      if (speed < 1e-6) speed = 1;
      let dx = m.vx / speed;
      let dy = m.vy / speed;
      let dz = m.vz / speed;
      if (tgt) {
        const c = enemyCenter(tgt);
        let tox = c.x - m.x;
        let toy = c.y - m.y;
        let toz = c.z - m.z;
        const tl = Math.hypot(tox, toy, toz) || 1;
        tox /= tl;
        toy /= tl;
        toz /= tl;
        const k = Math.min(1, W.missile.turnRate * dt);
        dx += (tox - dx) * k;
        dy += (toy - dy) * k;
        dz += (toz - dz) * k;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
      }
      speed = Math.min(W.missile.speed, speed + W.missile.accel * dt);
      m.vx = dx * speed;
      m.vy = dy * speed;
      m.vz = dz * speed;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;

      // Contact with any enemy → direct hit explosion at its center.
      let contact: EnemyTarget | null = null;
      for (const e of enemies) {
        if (!e.alive) continue;
        const c = enemyCenter(e);
        if (Math.hypot(c.x - m.x, c.y - m.y, c.z - m.z) < e.radius + W.missile.radius) {
          contact = e;
          break;
        }
      }
      if (contact) {
        const c = enemyCenter(contact);
        explode(c.x, c.y, c.z, W.missile.blastRadius, W.missile.damage);
        continue;
      }
      // Ground or solid geometry.
      let hitSolid = m.y <= 0.15 || m.life <= 0;
      if (!hitSolid && m.age > 0.08) {
        for (const b of ctx.boxes) {
          if (m.x >= b.minX && m.x <= b.maxX && m.y >= b.minY && m.y <= b.maxY && m.z >= b.minZ && m.z <= b.maxZ) {
            hitSolid = true;
            break;
          }
        }
      }
      if (hitSolid) {
        explode(m.x, Math.max(0.2, m.y), m.z, W.missile.blastRadius, W.missile.damage);
        continue;
      }
      remaining.push(m);
    }
    state.missiles = remaining;
  }

  // --- if a kill broke the lock, auto-acquire the next best target in the cone
  if (lostLock && state.lockId == null) {
    const cands = findLockCandidates(enemies, {
      mechX: ctx.mechX,
      mechY: ctx.mechY,
      mechZ: ctx.mechZ,
      aimYaw: ctx.aimYaw,
      boxes: ctx.boxes,
      lockRange: COMBAT.lockRange * (state.lockRangeMul ?? 1),
    });
    state.lockId = cands[0] ?? nearestAlive(enemies, ctx.mechX, ctx.mechY, ctx.mechZ, null, ctx.boxes);
  }

  return events;
}
