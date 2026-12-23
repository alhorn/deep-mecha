import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMBAT,
  createCombatState,
  createEnemies,
  enemyCenter,
  findLockCandidates,
  rayBox,
  raySphere,
  stepCombat,
} from '../src/sim/combat.ts';
import type { CombatContext, CombatEvent, EnemyTarget } from '../src/sim/combat.ts';
import type { SolidBox } from '../src/sim/arena.ts';

const DT = 1 / 60;

function ctx(over: Partial<CombatContext> = {}): CombatContext {
  return {
    mechX: 0,
    mechY: 0,
    mechZ: 4,
    mechYaw: 0,
    aimYaw: 0,
    camX: 0,
    camY: 7,
    camZ: 13,
    camDirX: 0,
    camDirY: -0.2,
    camDirZ: -1,
    fire: false,
    missiles: false,
    blade: false,
    lockPressed: false,
    boxes: [],
    ...over,
  };
}

function enemy(id: number, x: number, z: number): EnemyTarget {
  return { id, x, y: 0, z, radius: 1.9, height: 4.2, ap: COMBAT.maxAp, maxAp: COMBAT.maxAp, alive: true, respawnTimer: 0 };
}

function lockAhead(enemies: EnemyTarget[], q = { mechX: 0, mechY: 0, mechZ: 4, aimYaw: 0, boxes: [] as SolidBox[] }): number | null {
  return findLockCandidates(enemies, q)[0] ?? null;
}

function runCombat(
  state: ReturnType<typeof createCombatState>,
  enemies: EnemyTarget[],
  c: Partial<CombatContext>,
  seconds: number,
): CombatEvent[] {
  const all: CombatEvent[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) all.push(...stepCombat(state, ctx(c), enemies, DT));
  return all;
}

test('ray helpers: sphere and box intersections', () => {
  assert.ok(Math.abs((raySphere(0, 0, 0, 0, 0, -1, 0, 0, -10, 2) ?? 0) - 8) < 1e-9);
  assert.equal(raySphere(0, 0, 0, 0, 0, -1, 50, 0, -10, 2), null);
  assert.equal(raySphere(0, 0, 0, 0, 0, 1, 0, 0, -10, 2), null);

  const box: SolidBox = { minX: -1, maxX: 1, minY: 0, maxY: 4, minZ: -12, maxZ: -8 };
  assert.ok(Math.abs((rayBox(0, 2, 0, 0, 0, -1, box) ?? 0) - 8) < 1e-9);
  assert.equal(rayBox(0, 5, 0, 0, 0, -1, box), null);
  assert.equal(rayBox(5, 2, 0, 0, 0, -1, box), null);
});

test('lock candidates: forward cone only, nearest/best first, blocked by LOS', () => {
  const enemies = [enemy(1, 30, 4), enemy(2, -6, -20), enemy(3, 1, -8)];
  // Enemy 3 is directly ahead and closest, enemy 2 is inside the cone, enemy 1 is to the side (behind the camera).
  const cands = findLockCandidates(enemies, { mechX: 0, mechY: 0, mechZ: 4, aimYaw: 0, boxes: [] });
  assert.deepEqual(cands.slice(0, 2), [3, 2]);
  assert.equal(cands.includes(1), false);

  // A tall box between the mech and the targets blocks line of sight.
  const wall: SolidBox = { minX: -10, maxX: 10, minY: 0, maxY: 8, minZ: -6, maxZ: -5 };
  const blocked = findLockCandidates(enemies, { mechX: 0, mechY: 0, mechZ: 4, aimYaw: 0, boxes: [wall] });
  assert.deepEqual(blocked, []);
});

test('lock press cycles targets: cone first, then the nearest hostile anywhere', () => {
  const enemies = [enemy(1, 4, -20), enemy(2, -8, -22)];
  const state = createCombatState();
  stepCombat(state, ctx({ lockPressed: true }), enemies, DT);
  assert.equal(state.lockId, 1);
  stepCombat(state, ctx({ lockPressed: true }), enemies, DT);
  assert.equal(state.lockId, 2);
  stepCombat(state, ctx({ lockPressed: true }), enemies, DT);
  assert.equal(state.lockId, 1);

  // Enemy 2 is far off to the side (outside the forward cone): Tab still reaches it.
  const mixed = [enemy(1, 4, -20), enemy(2, -28, 5)];
  const s2 = createCombatState();
  stepCombat(s2, ctx({ lockPressed: true }), mixed, DT);
  assert.equal(s2.lockId, 1);
  stepCombat(s2, ctx({ lockPressed: true }), mixed, DT);
  assert.equal(s2.lockId, 2);
  stepCombat(s2, ctx({ lockPressed: true }), mixed, DT);
  assert.equal(s2.lockId, 1);

  // Nobody in front at all: first press locks the nearest hostile behind the mech.
  const behind = [enemy(1, 0, 30)];
  const s3 = createCombatState();
  stepCombat(s3, ctx({ lockPressed: true }), behind, DT);
  assert.equal(s3.lockId, 1);

  // The last remaining target stays locked on repeated presses.
  const single = [enemy(1, 4, -20)];
  const s4 = createCombatState();
  stepCombat(s4, ctx({ lockPressed: true }), single, DT);
  assert.equal(s4.lockId, 1);
  stepCombat(s4, ctx({ lockPressed: true }), single, DT);
  assert.equal(s4.lockId, 1);
});

test('locked rifle fires at a fixed cadence, damages, kills, and auto-acquires next target', () => {
  const enemies = [enemy(1, 0, -20), enemy(2, 10, -24)];
  const state = createCombatState();
  stepCombat(state, ctx({ lockPressed: true }), enemies, DT);
  assert.equal(state.lockId, 1);

  const events = runCombat(state, enemies, { fire: true }, 1);
  const shots = events.filter((e) => e.type === 'shot');
  // cooldown 0.13 s at 60 Hz → shots every 8 frames → 8 shots in 1 second.
  assert.equal(shots.length, 8);
  assert.ok(shots.every((s) => s.type === 'shot' && s.hit));
  assert.equal(state.rifleAmmo, COMBAT.rifle.mag - 8);
  assert.equal(enemies[0].ap, COMBAT.maxAp - 8 * COMBAT.rifle.damage);
  assert.equal(state.hitMarker > 0, true);

  // Keep firing until the first target dies (25 hits total).
  const more = runCombat(state, enemies, { fire: true }, 2.6);
  const kill = more.find((e) => e.type === 'damage' && e.killed);
  assert.ok(kill, 'target should die');
  assert.equal(enemies[0].alive, false);
  assert.equal(state.kills, 1);
  // Lock was lost by the kill, then auto-acquired the only remaining target in the cone.
  assert.equal(state.lockId, 2);
});

test('rifle reloads automatically when empty and refills after reload time', () => {
  const enemies = [enemy(1, 0, -20)];
  const state = createCombatState();
  state.rifleAmmo = 2;
  const events = runCombat(state, enemies, { fire: true }, 0.5);
  assert.ok(events.some((e) => e.type === 'reload' && e.weapon === 'rifle'));
  assert.equal(state.rifleAmmo, 0);
  assert.ok(state.rifleReload > 0);
  runCombat(state, enemies, {}, COMBAT.rifle.reload + 0.05);
  assert.equal(state.rifleReload, 0);
  assert.equal(state.rifleAmmo, COMBAT.rifle.mag);
});

test('rifle shots are blocked by walls even when locked', () => {
  const enemies = [enemy(1, 0, -20)];
  const state = createCombatState();
  state.lockId = 1;
  // A box right in front of the muzzle (mech at z=4, firing toward -Z).
  const wall: SolidBox = { minX: -3, maxX: 3, minY: 0, maxY: 6, minZ: 0, maxZ: 1 };
  const events = runCombat(state, enemies, { fire: true, boxes: [wall] }, 0.1);
  const shots = events.filter((e) => e.type === 'shot');
  assert.ok(shots.length > 0);
  assert.ok(shots.every((s) => s.type === 'shot' && !s.hit));
  assert.equal(enemies[0].ap, COMBAT.maxAp);
});

test('rifle still fires when the muzzle is pressed against cover on one side', () => {
  const enemies = [enemy(1, 0, -20)];
  const state = createCombatState();
  state.lockId = 1;
  // Cover right next to the rifle muzzle (muzzle sits at x=1.35, z=2.4 when the mech at z=4 faces -Z).
  const cover: SolidBox = { minX: 1.2, maxX: 2.2, minY: 0, maxY: 6, minZ: 0, maxZ: 5 };
  const events = runCombat(state, enemies, { fire: true, boxes: [cover] }, 0.1);
  assert.ok(events.some((e) => e.type === 'shot' && e.hit));
  assert.ok(enemies[0].ap < COMBAT.maxAp);
});

test('blade hits only enemies inside its short forward arc', () => {
  const state = createCombatState();
  // Enemy 1 in front at 6 m (hit), enemy 2 to the right at 5 m (outside 65° arc), enemy 3 in front at 20 m (too far).
  const enemies = [enemy(1, 0, -2), enemy(2, 9, 4), enemy(3, 0, -16)];
  const events = runCombat(state, enemies, { blade: true }, 0.4);
  const hits = events.filter((e) => e.type === 'damage');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].type === 'damage' && hits[0].enemyId, 1);
  assert.equal(enemies[0].ap, COMBAT.maxAp - COMBAT.blade.damage);
  assert.equal(enemies[1].ap, COMBAT.maxAp);
  assert.equal(enemies[2].ap, COMBAT.maxAp);
  assert.equal(state.bladeSwing, 0);
  assert.ok(state.bladeCooldown > 0);
  assert.ok(events.some((e) => e.type === 'blade' && e.hit));

  // Holding the button during cooldown does not swing again yet.
  const again = runCombat(state, enemies, { blade: true }, 0.5);
  assert.equal(again.filter((e) => e.type === 'blade').length, 0);
  // After the cooldown expires, the swing repeats.
  const later = runCombat(state, enemies, { blade: true }, COMBAT.blade.cooldown);
  assert.ok(later.some((e) => e.type === 'blade'));
});

test('locked missile homes, explodes on target and splashes a nearby second enemy', () => {
  const state = createCombatState();
  const enemies = [enemy(1, 0, -20), enemy(2, 3, -20)];
  state.lockId = 1;
  // Two launches (t=0 and t=1.1), both hit before 2.1 s.
  const events = runCombat(state, enemies, { missiles: true }, 2.1);
  assert.equal(events.filter((e) => e.type === 'missile').length, 2);
  assert.ok(events.some((e) => e.type === 'explosion'));
  assert.equal(state.missiles.length, 0);
  assert.ok(enemies[0].ap < COMBAT.maxAp, `target ap=${enemies[0].ap}`);
  assert.ok(enemies[1].ap < COMBAT.maxAp, `splash ap=${enemies[1].ap}`);
  assert.ok(enemies[1].ap > enemies[0].ap, 'splash damage must be lower than a direct hit');
  assert.equal(state.missileAmmo, COMBAT.missile.mag - 2);
});

test('missiles auto-reload when the magazine is empty', () => {
  const state = createCombatState();
  state.missileAmmo = 1;
  const events = runCombat(state, [enemy(1, 0, -30)], { missiles: true }, 0.3);
  assert.ok(events.some((e) => e.type === 'reload' && e.weapon === 'missile'));
  assert.equal(state.missileAmmo, 0);
  runCombat(state, [], {}, COMBAT.missile.reload + 0.1);
  assert.equal(state.missileAmmo, COMBAT.missile.mag);
});

test('destroyed targets respawn after the respawn delay with full AP', () => {
  const enemies = [enemy(1, 0, -10)];
  enemies[0].ap = 10;
  const state = createCombatState();
  state.lockId = 1;
  runCombat(state, enemies, { fire: true }, 0.1);
  assert.equal(enemies[0].alive, false);

  const events = runCombat(state, enemies, {}, COMBAT.respawnTime - 0.2);
  assert.equal(enemies[0].alive, false);
  const later = runCombat(state, enemies, {}, 0.5);
  assert.equal(enemies[0].alive, true);
  assert.equal(enemies[0].ap, COMBAT.maxAp);
  assert.ok(later.some((e) => e.type === 'respawn' && e.enemyId === 1));
});

test('unguided missile flies toward the crosshair point, not upwards', () => {
  const state = createCombatState();
  // Level camera: aim point = cam + (0, 0, -1) * 45.
  const flat = { camX: 0, camY: 7, camZ: 13, camDirX: 0, camDirY: 0, camDirZ: -1 };
  runCombat(state, [], { missiles: true, ...flat }, 0.05);
  assert.equal(state.missiles.length, 1);
  const m = state.missiles[0];
  // Heading: up toward the aim height and straight ahead, never hard-coded skyward.
  assert.ok(m.vz < -8, `vz=${m.vz}`);
  assert.ok(m.vy > 0 && m.vy < 2, `vy=${m.vy}`);
  // The velocity must point from the launch point toward the aim point.
  const ox = -1.3;
  const oy = 3.7;
  const oz = 3.4;
  const lx = flat.camX - ox;
  const ly = flat.camY - oy;
  const lz = flat.camZ - 45 - oz;
  const ll = Math.hypot(lx, ly, lz);
  const sp = Math.hypot(m.vx, m.vy, m.vz);
  assert.ok(Math.abs(m.vx / sp - lx / ll) < 0.05, `dir x mismatch: ${m.vx / sp} vs ${lx / ll}`);
  assert.ok(Math.abs(m.vy / sp - ly / ll) < 0.05, `dir y mismatch: ${m.vy / sp} vs ${ly / ll}`);
  assert.ok(Math.abs(m.vz / sp - lz / ll) < 0.05, `dir z mismatch: ${m.vz / sp} vs ${lz / ll}`);

  // With no target it keeps flying, runs out of fuel and explodes.
  const mid = runCombat(state, [], {}, 1.5);
  assert.equal(mid.some((e) => e.type === 'explosion'), false);
  assert.equal(state.missiles.length, 1);
  const late = runCombat(state, [], {}, COMBAT.missile.life);
  assert.ok(late.some((e) => e.type === 'explosion'));
  assert.equal(state.missiles.length, 0);
});

test('unguided missile fired with the crosshair on the ground dives instead of climbing', () => {
  const state = createCombatState();
  const down = { camX: 0, camY: 7, camZ: 13, camDirX: 0, camDirY: -0.45, camDirZ: -0.89 };
  runCombat(state, [], { missiles: true, ...down }, 0.05);
  assert.equal(state.missiles.length, 1);
  const m = state.missiles[0];
  assert.ok(m.vy < 0, `missile should head down toward the ground aim point, vy=${m.vy}`);
  assert.ok(m.vz < -8, `vz=${m.vz}`);
});

test('createEnemies returns alive dummies; enemyCenter is above the feet', () => {
  const list = createEnemies();
  assert.equal(list.length, 4);
  for (const e of list) {
    assert.equal(e.alive, true);
    assert.equal(e.ap, COMBAT.maxAp);
    assert.ok(enemyCenter(e).y > 1.5);
  }
});
