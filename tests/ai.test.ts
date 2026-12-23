import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEnemy,
  createMission,
  ENEMY_TYPES,
  stepAi,
} from '../src/sim/ai.ts';
import type { AiEnemy, AiEvent, AiState, EnemyShot } from '../src/sim/ai.ts';
import { COMBAT, createCombatState } from '../src/sim/combat.ts';
import { createMechState } from '../src/sim/mech.ts';
import type { Box, SolidBox } from '../src/sim/arena.ts';

const DT = 1 / 60;

function aiState(shots: EnemyShot[] = []): AiState {
  return { shots, nextShotId: 100, engageDelay: 0 };
}

interface RunOpts {
  firing?: boolean;
  colliders?: Box[];
  solids?: SolidBox[];
}

function run(
  ai: AiState,
  enemies: AiEnemy[],
  player: ReturnType<typeof createMechState>,
  combat: ReturnType<typeof createCombatState>,
  seconds: number,
  opts: RunOpts = {},
): AiEvent[] {
  const all: AiEvent[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    all.push(
      ...stepAi(ai, enemies, player, combat, opts.firing === true, opts.colliders ?? [], opts.solids ?? [], DT),
    );
  }
  return all;
}

test('mission has four hostiles: two riflemen, a striker and a heavy', () => {
  const { enemies, ai } = createMission();
  assert.equal(enemies.length, 4);
  assert.equal(enemies.filter((e) => e.kind === 'shooter').length, 2);
  assert.equal(enemies.filter((e) => e.kind === 'rusher').length, 1);
  assert.equal(enemies.filter((e) => e.kind === 'heavy').length, 1);
  for (const e of enemies) {
    assert.equal(e.alive, true);
    assert.equal(e.respawns, false);
    assert.equal(e.ap, ENEMY_TYPES[e.kind].ap);
    assert.equal(e.mode, 'patrol');
    assert.ok(e.waypoints.length >= 1);
  }
  assert.deepEqual(ai.shots, []);
  assert.ok(ai.engageDelay > 0, 'mission starts with a short grace period');
});

test('engage delay keeps patrols calm until it expires', () => {
  const ai = aiState();
  ai.engageDelay = 0.5;
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const e = createEnemy('shooter', 1, 0, -15);
  const enemies = [e];
  run(ai, enemies, player, combat, 0.4);
  assert.equal(e.mode, 'patrol');
  run(ai, enemies, player, combat, 0.2);
  assert.equal(e.mode, 'alert');
});

test('patrol walks between waypoints while the player is out of sight', () => {
  const ai = aiState();
  const player = createMechState(30, 30);
  const combat = createCombatState();
  const e = createEnemy('shooter', 1, 10, -25, [
    { x: 16, z: -25 },
    { x: 22, z: -25 },
  ]);
  const enemies = [e];
  const events = run(ai, enemies, player, combat, 2);
  assert.equal(e.mode, 'patrol');
  assert.ok(e.x > 14.5, `patrol should advance toward waypoint, x=${e.x}`);
  assert.ok(Math.abs(e.z + 25) < 0.5, `should stay on the waypoint lane, z=${e.z}`);
  assert.ok(e.waitTimer > 0, 'patrol should pause at the waypoint');
  assert.equal(events.length, 0);
  assert.equal(ai.shots.length, 0);
});

test('shooter spots the player, alerts, turns, fires bursts and damages a stationary player', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const e = createEnemy('shooter', 1, 0, -15);
  const enemies = [e];

  run(ai, enemies, player, combat, 0.05);
  assert.equal(e.mode, 'alert');

  const events = run(ai, enemies, player, combat, 5);
  assert.equal(e.mode, 'attack');
  assert.ok(events.some((ev) => ev.type === 'enemyFire' && ev.shotKind === 'bolt'), 'should fire bolts');
  assert.ok(events.some((ev) => ev.type === 'playerHit'), 'bolts should hit a stationary player');
  assert.ok(combat.ap < combat.maxAp, `ap=${combat.ap}`);
  assert.ok(combat.ap > 0, 'a single rifleman should not kill the player in 5 s');
});

test('wall blocks detection and line of sight, so the shooter neither alerts nor fires', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const e = createEnemy('shooter', 1, 0, -15);
  const enemies = [e];
  const wall: SolidBox = { minX: -10, maxX: 10, minY: 0, maxY: 8, minZ: -8, maxZ: -7 };
  const events = run(ai, enemies, player, combat, 2, { solids: [wall] });
  assert.equal(e.mode, 'patrol');
  assert.equal(ai.shots.length, 0);
  assert.equal(events.length, 0);
  assert.equal(combat.ap, combat.maxAp);
});

test('player gunfire and damage wake up patrols, even without line of sight', () => {
  const wall: SolidBox = { minX: -10, maxX: 10, minY: 0, maxY: 8, minZ: -8, maxZ: -7 };

  const a = createEnemy('shooter', 1, 0, -15);
  const playerA = createMechState(0, 4);
  const cA = createCombatState();
  run(aiState(), [a], playerA, cA, 0.05, { firing: true, solids: [wall] });
  assert.equal(a.mode, 'alert');

  const b = createEnemy('heavy', 2, 0, -15);
  b.ap = b.maxAp - 40;
  const playerB = createMechState(0, 4);
  const cB = createCombatState();
  const events = run(aiState(), [b], playerB, cB, 0.05, { solids: [wall] });
  assert.equal(b.mode, 'alert');
  assert.ok(events.some((ev) => ev.type === 'alert' && ev.id === 2));
});

test('an alerted enemy wakes nearby patrol allies', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const a = createEnemy('shooter', 1, 0, -15);
  const b = createEnemy('shooter', 2, 25, -15, [{ x: 25, z: -15 }]);
  // A wall blocks b's own line of sight to the player, but b is close enough to hear a's alert.
  const wall: SolidBox = { minX: 8, maxX: 9, minY: 0, maxY: 8, minZ: -10, maxZ: 20 };
  run(aiState(), [a, b], player, combat, 0.1, { solids: [wall] });
  assert.equal(a.mode, 'alert');
  assert.equal(b.mode, 'alert');
});

test('rusher closes in, telegraphs and lands a blade hit on a stationary player', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const e = createEnemy('rusher', 1, 0, -20);
  const enemies = [e];
  const events = run(ai, enemies, player, combat, 5);
  assert.ok(events.some((ev) => ev.type === 'enemyWindup'), 'should telegraph before lunging');
  assert.ok(events.some((ev) => ev.type === 'enemySwing' && ev.hit), 'should land a blade hit');
  const hits = events.filter((ev) => ev.type === 'playerHit');
  assert.ok(hits.length >= 1);
  assert.ok(combat.ap <= combat.maxAp - ENEMY_TYPES.rusher.bladeDamage, `ap=${combat.ap}`);
  assert.ok(combat.ap > 0, 'one blade hit should not kill a full-AP player');
});

test('heavy advances, launches homing rockets and damages a stationary player', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const e = createEnemy('heavy', 1, 0, -25);
  e.yaw = Math.PI; // already facing the player
  const enemies = [e];
  const events = run(ai, enemies, player, combat, 7);
  assert.ok(events.some((ev) => ev.type === 'enemyFire' && ev.shotKind === 'rocket'), 'should launch rockets');
  assert.ok(events.some((ev) => ev.type === 'explosion'), 'rockets should explode');
  assert.ok(events.some((ev) => ev.type === 'playerHit'), 'rockets should hurt a stationary player');
  assert.ok(combat.ap < combat.maxAp, `ap=${combat.ap}`);
});

test('enemy bolt flies straight, expires and stops being tracked', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const bolt: EnemyShot = {
    id: 1,
    kind: 'bolt',
    x: 8,
    y: 2.5,
    z: -10,
    vx: 0,
    vy: 0,
    vz: 60,
    damage: 55,
    life: 0.2,
    age: 0,
    blast: 0,
    maxSpeed: 60,
    accel: 0,
    turn: 0,
  };
  ai.shots.push(bolt);
  run(ai, [], player, combat, 0.4);
  assert.equal(ai.shots.length, 0);
  assert.equal(combat.ap, combat.maxAp);
});

test('enemy rocket exploding on a wall does not hurt the player far away', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  ai.shots.push({
    id: 1,
    kind: 'rocket',
    x: 0,
    y: 2.5,
    z: -12,
    vx: 0,
    vy: 0,
    vz: 16,
    damage: 170,
    life: 5,
    age: 0,
    blast: 3.6,
    maxSpeed: 16,
    accel: 0,
    turn: 0,
  });
  const wall: SolidBox = { minX: -6, maxX: 6, minY: 0, maxY: 8, minZ: -9, maxZ: -8 };
  const events = run(ai, [], player, combat, 0.4, { solids: [wall] });
  assert.ok(events.some((ev) => ev.type === 'explosion'));
  assert.equal(events.some((ev) => ev.type === 'playerHit'), false);
  assert.equal(combat.ap, combat.maxAp);
  assert.equal(ai.shots.length, 0);
});

test('player is pushed out of an enemy hull and cannot pass through', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const e = createEnemy('shooter', 1, 0, 4);
  e.mode = 'attack';
  e.yaw = Math.PI;
  // Keep the enemy in place: single waypoint, and stop its AI movement by placing it at a non-patrol state
  // (attack will back off, but the push check happens on the same step).
  const enemies = [e];
  stepAi(ai, enemies, player, combat, false, [], [], DT);
  const d = Math.hypot(player.x - e.x, player.z - e.z);
  assert.ok(d >= e.radius + 1.25 - 1e-6, `distance=${d}`);
});

test('enemies stop attacking after the player is destroyed', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  combat.ap = 10;
  const e = createEnemy('rusher', 1, 0, -1);
  e.mode = 'alert';
  e.alertTimer = 0;
  e.yaw = Math.PI;
  const events = run(ai, [e], player, combat, 3);
  assert.equal(combat.ap, 0);
  assert.ok(events.some((ev) => ev.type === 'playerHit' && ev.killed));
  assert.equal(e.mode, 'patrol');
  const apAfter = combat.ap;
  run(ai, [e], player, combat, 2);
  assert.equal(combat.ap, apAfter);
});

// ---------------------------------------------------------------------------
// M6: drones, marksman snipers and the ace's phases
// ---------------------------------------------------------------------------

test('drone hovers above the ground, closes in, orbits and pecks the player with bolts', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const drone = createEnemy('drone', 1, 0, -14);
  assert.equal(drone.y, ENEMY_TYPES.drone.hover, 'spawns at hover altitude');
  let minY = Infinity;
  let moved = 0;
  const startX = drone.x;
  const startZ = drone.z;
  const events: AiEvent[] = [];
  for (let i = 0; i < 4 * 60; i++) {
    events.push(...stepAi(ai, [drone], player, combat, false, [], [], DT));
    minY = Math.min(minY, drone.y);
    moved = Math.max(moved, Math.hypot(drone.x - startX, drone.z - startZ));
    assert.ok(Math.abs(drone.x) <= 32 && Math.abs(drone.z) <= 32, 'stays inside the arena');
  }
  assert.ok(minY > 3.5, `drone stays airborne (min y=${minY.toFixed(2)})`);
  assert.ok(moved > 2, `drone repositioned by ${moved.toFixed(1)}m`);
  const fires = events.filter((ev) => ev.type === 'enemyFire' && ev.shotKind === 'bolt');
  assert.ok(fires.length >= 2, `drone fired ${fires.length} bolts`);
  assert.ok(events.some((ev) => ev.type === 'enemyFire' && ev.y > 4), 'bolts originate from hover height');
  assert.ok(combat.ap < combat.maxAp, 'drone bursts can damage the player');
});

test('sniper charges up (telegraph) before firing a fast rail slug at long range', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const sniper = createEnemy('sniper', 1, 14, -28);
  const events: AiEvent[] = [];
  let railSeen = false;
  let windupBeforeRail = false;
  let windupAt = -1;
  for (let i = 0; i < 5 * 60; i++) {
    const evs = stepAi(ai, [sniper], player, combat, false, [], [], DT);
    for (const ev of evs) {
      if (ev.type === 'enemyWindup' && windupAt < 0) windupAt = i;
      if (ev.type === 'enemyFire' && ev.shotKind === 'rail') {
        if (!railSeen) windupBeforeRail = windupAt >= 0 && windupAt < i;
        railSeen = true;
      }
    }
    events.push(...evs);
    const rail = ai.shots.find((s) => s.kind === 'rail');
    if (rail) {
      assert.equal(rail.maxSpeed, ENEMY_TYPES.sniper.boltSpeed);
      assert.ok(rail.damage > 100, 'rail slug hits hard');
      break;
    }
  }
  assert.ok(windupAt >= 0, 'sniper emits a charge telegraph');
  assert.ok(railSeen, 'sniper eventually fires a rail shot');
  assert.ok(windupBeforeRail, 'telegraph precedes the shot');
  // Charge time is roughly the configured delay: windup happens at least burstCooldown/fireCooldown later.
  const fired = events.filter((ev) => ev.type === 'enemyFire' && ev.shotKind === 'rail').length;
  assert.ok(fired >= 1);
  const dist = Math.hypot(sniper.x - player.x, sniper.z - player.z);
  assert.ok(dist >= ENEMY_TYPES.sniper.rangeMin - 4, `sniper keeps its distance (${dist.toFixed(1)}m)`);
});

test('sniper cancels its charge when line of sight is broken', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const sniper = createEnemy('sniper', 1, 0, -20);
  sniper.ap = sniper.maxAp - 1; // damaged → alert even without sight
  // A full-width wall between the sniper and the player blocks every sight line (and the hull cannot cross it).
  const wall: SolidBox = { minX: -40, maxX: 40, minY: 0, maxY: 12, minZ: 0.5, maxZ: 1.5 };
  const wallBox: Box = { minX: -40, maxX: 40, minZ: 0.5, maxZ: 1.5 };
  const events = run(ai, [sniper], player, combat, 500 * DT, { solids: [wall], colliders: [wallBox] });
  assert.equal(sniper.mode, 'attack');
  assert.equal(sniper.chargeTimer, 0);
  assert.ok(!events.some((ev) => ev.type === 'enemyFire'), 'no rail shot without line of sight');
  assert.equal(combat.ap, combat.maxAp);
});

test('ace escalates phases as its AP drops and announces each phase change', () => {
  const ai = aiState();
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const boss = createEnemy('boss', 1, 0, -20);
  assert.equal(boss.bossPhase, 1);
  boss.ap = boss.maxAp - 1;
  const early = run(ai, [boss], player, combat, 2);
  assert.equal(boss.mode, 'attack');
  assert.equal(boss.bossPhase, 1);
  assert.ok(!early.some((ev) => ev.type === 'bossPhase'));

  boss.ap = boss.maxAp * 0.6;
  const mid = run(ai, [boss], player, combat, 0.05);
  assert.equal(boss.bossPhase, 2);
  assert.ok(mid.some((ev) => ev.type === 'bossPhase' && ev.phase === 2 && ev.id === boss.id));

  boss.ap = boss.maxAp * 0.3;
  const late = run(ai, [boss], player, combat, 0.05);
  assert.equal(boss.bossPhase, 3);
  assert.ok(late.some((ev) => ev.type === 'bossPhase' && ev.phase === 3));
  // Phase only ever moves forward.
  boss.ap = boss.maxAp;
  run(ai, [boss], player, combat, 0.05);
  assert.equal(boss.bossPhase, 3);
});

test('phase 2 ace fires two-rocket salvos and a five-bolt fan; phase 3 upgrades to three rockets and seven bolts', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const boss = createEnemy('boss', 1, 0, -20);
  // Jump straight into phase 2 (60% AP).
  boss.ap = boss.maxAp * 0.6;
  let rockets = 0;
  let fans = 0;
  let fanBolts = 0;
  let boltFanOrigin = false;
  let sawPhase2 = false;
  for (let i = 0; i < 3.6 * 60; i++) {
    const before = new Set(ai.shots.map((s) => s.id));
    const evs = stepAi(ai, [boss], player, combat, false, [], [], DT);
    const newBolts = ai.shots.filter((s) => s.kind === 'bolt' && !before.has(s.id)).length;
    for (const ev of evs) {
      if (ev.type === 'bossPhase' && ev.phase === 2) sawPhase2 = true;
      if (ev.type === 'enemyFire' && ev.shotKind === 'rocket') rockets++;
      if (ev.type === 'enemyFire' && ev.shotKind === 'bolt') {
        fans++;
        fanBolts = Math.max(fanBolts, newBolts);
        if (ev.y > 3.2) boltFanOrigin = true;
      }
    }
    if (sawPhase2 && rockets >= 2 && fans >= 1) break;
  }
  assert.ok(sawPhase2, 'phase 2 announced');
  assert.ok(rockets >= 2, `salvo of at least two rockets (fired ${rockets})`);
  assert.ok(fans >= 1, 'fan attack fired');
  assert.equal(fanBolts, 5, `fan contains five bolts (observed ${fanBolts})`);
  assert.ok(boltFanOrigin, 'fan originates from upper torso');

  // Phase 3 window: three-rocket salvo and seven-bolt fan.
  boss.ap = boss.maxAp * 0.3;
  let rockets3 = 0;
  let fans3 = 0;
  let fanBolts3 = 0;
  for (let i = 0; i < 3.4 * 60; i++) {
    const before = new Set(ai.shots.map((s) => s.id));
    const evs = stepAi(ai, [boss], player, combat, false, [], [], DT);
    const newBolts = ai.shots.filter((s) => s.kind === 'bolt' && !before.has(s.id)).length;
    for (const ev of evs) {
      if (ev.type === 'enemyFire' && ev.shotKind === 'rocket') rockets3++;
      if (ev.type === 'enemyFire' && ev.shotKind === 'bolt' && ev.y > 3.2) {
        fans3++;
        fanBolts3 = Math.max(fanBolts3, newBolts);
      }
    }
  }
  assert.equal(boss.bossPhase, 3);
  assert.ok(rockets3 >= 3, `phase 3 fires a three-rocket salvo (fired ${rockets3})`);
  assert.ok(fans3 >= 1, 'phase 3 fires its fan');
  assert.equal(fanBolts3, 7, `phase 3 fan contains seven bolts (observed ${fanBolts3})`);
});


// ---------------------------------------------------------------------------
// M-ai: suppression sidestep, rusher hit-and-run, sniper relocation
// ---------------------------------------------------------------------------

test('suppression: shooters aimed at and fired upon break sideways, but ignore fire from elsewhere', () => {
  const player = createMechState(0, 4); // yaw 0 faces -Z, straight at the shooter
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('shooter', 1, 0, -14);
  const enemies = [e];
  run(ai, enemies, player, combat, 1.6);
  assert.equal(e.mode, 'attack');
  assert.equal(e.evadeTimer, 0);
  // Player fires toward the shooter: suppression sidestep triggers.
  e.strafeTimer = 5;
  e.evadeCooldown = 0;
  const dirBefore = e.strafeDir;
  run(ai, enemies, player, combat, 0.05, { firing: true });
  assert.ok(e.evadeTimer > 0, 'evade triggered');
  assert.equal(e.strafeDir, -dirBefore, 'strafe direction flips on the juke');
  assert.ok(e.evadeCooldown > 1.5, 'evasion has a cooldown');
  run(ai, enemies, player, combat, 0.2, { firing: true });
  assert.ok(Math.abs(e.vx) > 5, `lateral burst velocity (vx=${e.vx.toFixed(2)})`);

  // Player turned away (fire not aimed at the enemy): no juke.
  const p2 = createMechState(0, 4);
  p2.yaw = Math.PI;
  const ai2 = aiState();
  const e2 = createEnemy('shooter', 2, 0, -14);
  run(ai2, [e2], p2, combat, 1.6);
  e2.evadeCooldown = 0;
  e2.evadeTimer = 0;
  run(ai2, [e2], p2, combat, 0.1, { firing: true });
  assert.equal(e2.evadeTimer, 0, 'suppression only reacts to fire aimed at the unit');
});

test('rusher hit-and-run: backs off briefly after a lunge before re-engaging', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('rusher', 1, 0, 8); // behind-right of the player, yaw 0 faces the player
  e.mode = 'attack';
  e.yaw = 0;
  e.bladeCooldown = 0;
  const enemies = [e];
  // windup 0.45s + lunge 0.3s -> hit, then the retreat timer starts.
  const events = run(ai, enemies, player, combat, 0.85);
  assert.ok(events.some((ev) => ev.type === 'enemySwing' && ev.hit), 'lunge connects');
  assert.ok(e.retreatTimer > 0.3, `retreat armed after the lunge (${e.retreatTimer.toFixed(2)})`);
  const d0 = Math.hypot(e.x - player.x, e.z - player.z);
  run(ai, enemies, player, combat, 0.5);
  const d1 = Math.hypot(e.x - player.x, e.z - player.z);
  assert.ok(d1 > d0 + 0.9, `rusher backs away after the swing (${d0.toFixed(1)} -> ${d1.toFixed(1)})`);
});

test('sniper relocation: after a rail shot the marksman dashes sideways to a new firing spot', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('sniper', 1, 0, -24);
  e.mode = 'attack';
  e.yaw = Math.PI; // player stands at +Z from the sniper
  e.fireCooldown = 0;
  const enemies = [e];
  const events = run(ai, enemies, player, combat, 1.2);
  assert.ok(events.some((ev) => ev.type === 'enemyFire' && ev.shotKind === 'rail'), 'rail shot fired');
  assert.ok(e.repositionTimer > 0.5, `repositioning after the shot (${e.repositionTimer.toFixed(2)})`);
  const x0 = e.x;
  run(ai, enemies, player, combat, 0.6);
  assert.ok(Math.abs(e.x - x0) > 2.0, `sniper dashed to a new spot (dx=${(e.x - x0).toFixed(2)})`);
});


// ---------------------------------------------------------------------------
// Final boss: COLOSSUS (titan) on the Obsidian Crucible
// ---------------------------------------------------------------------------

test('titan (COLOSSUS): three phases at 70% / 40% AP, summoning drone then rusher escorts', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('titan', 1, 0, -16);
  assert.equal(e.name, 'COLOSSUS');
  assert.equal(e.maxAp, ENEMY_TYPES.titan.ap);
  assert.equal(e.bossPhase, 1);
  e.mode = 'attack';
  e.yaw = Math.PI;
  const enemies = [e];
  run(ai, enemies, player, combat, 0.1);
  assert.equal(e.bossPhase, 1);
  e.ap = e.maxAp * 0.65;
  const ev2 = run(ai, enemies, player, combat, 0.05);
  assert.equal(e.bossPhase, 2);
  assert.ok(ev2.some((ev) => ev.type === 'bossPhase' && ev.phase === 2));
  const summons2 = ev2.filter((ev) => ev.type === 'summon');
  assert.equal(summons2.length, 2);
  assert.ok(summons2.every((s) => s.type === 'summon' && s.kind === 'drone'));
  e.ap = e.maxAp * 0.3;
  const ev3 = run(ai, enemies, player, combat, 0.05);
  assert.equal(e.bossPhase, 3);
  assert.ok(ev3.some((ev) => ev.type === 'bossPhase' && ev.phase === 3));
  const summons3 = ev3.filter((ev) => ev.type === 'summon');
  assert.equal(summons3.length, 2);
  assert.ok(summons3.every((s) => s.type === 'summon' && s.kind === 'rusher'));
});

test('titan phase 2/3: radial bolt rings of 12 then 16 bolts around the walker', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('titan', 1, 0, -16);
  e.mode = 'attack';
  e.yaw = Math.PI;
  e.ap = e.maxAp * 0.6;
  const enemies = [e];
  run(ai, enemies, player, combat, 1.95);
  assert.equal(e.bossPhase, 2);
  const ring2 = ai.shots.filter((s) => s.kind === 'bolt' && Math.abs(s.vy) < 1e-6 && Math.abs(s.y - e.height * 0.5) < 0.05);
  assert.ok(ring2.length >= 12, `phase 2 ring bolts: ${ring2.length}`);
  // Phase 3 launches a denser ring.
  e.ap = e.maxAp * 0.3;
  run(ai, enemies, player, combat, 0.05);
  assert.equal(e.bossPhase, 3);
  ai.shots.length = 0;
  run(ai, enemies, player, combat, 1.8);
  const ring3 = ai.shots.filter((s) => s.kind === 'bolt' && Math.abs(s.vy) < 1e-6 && Math.abs(s.y - e.height * 0.5) < 0.05);
  assert.ok(ring3.length >= 16, `phase 3 ring bolts: ${ring3.length}`);
});

test('titan stomp: a telegraphed shockwave hits a hugging player with an explosion event', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('titan', 1, 0, 0);
  e.mode = 'attack';
  e.yaw = Math.PI;
  const enemies = [e];
  const events = run(ai, enemies, player, combat, 0.75);
  assert.ok(events.some((ev) => ev.type === 'enemyWindup' && ev.id === 1), 'stomp telegraphed');
  const boom = events.filter((ev) => ev.type === 'explosion');
  assert.ok(boom.some((ev) => ev.radius >= 11), 'stomp shockwave emitted (big explosion)');
  assert.ok(combat.ap < combat.maxAp, 'player caught by the stomp');
  const more = run(ai, enemies, player, combat, 0.7);
  assert.ok(!more.some((ev) => ev.type === 'explosion' && ev.radius >= 11), 'stomp respects its cooldown');
});


// ---------------------------------------------------------------------------
// Boost-dodge: mechs kick out a lateral boost burst to evade incoming fire
// ---------------------------------------------------------------------------

test('boost-dodge: mechs launch sideways on a burst of speed when aimed fire comes in', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('shooter', 1, 0, -14);
  const enemies = [e];
  run(ai, enemies, player, combat, 1.6);
  assert.equal(e.mode, 'attack');
  assert.equal(e.evadeTimer, 0, 'no dodge without incoming fire');
  // Freeze the regular strafing so only the dodge burst moves the unit.
  e.vx = 0;
  e.vz = 0;
  e.strafeTimer = 5;
  e.evadeCooldown = 0;
  const x0 = e.x;
  const evs = stepAi(ai, enemies, player, combat, true, [], [], DT);
  const dodge = evs.find((v) => v.type === 'enemyDodge');
  assert.ok(dodge, 'enemyDodge event emitted');
  assert.ok(dodge.type === 'enemyDodge' && Math.abs(dodge.dirX) > 0.9, 'burst is lateral to the player');
  const launch = Math.hypot(e.vx, e.vz);
  assert.ok(launch > ENEMY_TYPES.shooter.speed * 2.2, `launch speed ${launch.toFixed(1)} vs normal ${ENEMY_TYPES.shooter.speed}`);
  assert.ok(e.evadeCooldown > 1.5, 'dodge cooldown armed');
  // The burst carries the mech several metres sideways during the glide.
  run(ai, enemies, player, combat, 0.4, { firing: true });
  assert.ok(Math.abs(e.x - x0) > 3, `dodged sideways by ${Math.abs(e.x - x0).toFixed(1)}m`);
});

test('boost-dodge: an incoming homing missile also triggers the evasive burst without gunfire', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const e = createEnemy('sniper', 2, 0, -24);
  e.mode = 'attack';
  e.yaw = Math.PI;
  e.fireCooldown = 5;
  e.vx = 0;
  e.vz = 0;
  const enemies = [e];
  run(ai, enemies, player, combat, 0.1);
  assert.equal(e.evadeTimer, 0, 'calm without incoming fire');
  combat.missiles.push({ id: 1, x: 0, y: 3, z: 0, vx: 0, vy: 0, vz: -10, targetId: e.id, life: 3, age: 0 });
  const evs = stepAi(ai, enemies, player, combat, false, [], [], DT);
  assert.ok(evs.some((v) => v.type === 'enemyDodge' && v.id === e.id), 'dodge triggered by the incoming missile');
  const launch = Math.hypot(e.vx, e.vz);
  assert.ok(launch > ENEMY_TYPES.sniper.speed * 1.9, `sniper launch speed ${launch.toFixed(1)}`);
  combat.missiles.length = 0;
});

test('boost-dodge: heavies dodge slower and the cooldown blocks chaining', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const ai = aiState();
  const heavy = createEnemy('heavy', 1, 0, -14);
  const enemies = [heavy];
  run(ai, enemies, player, combat, 1.8);
  assert.equal(heavy.mode, 'attack');
  heavy.vx = 0;
  heavy.vz = 0;
  heavy.strafeTimer = 5;
  heavy.evadeCooldown = 0;
  const evs = stepAi(ai, enemies, player, combat, true, [], [], DT);
  assert.ok(evs.some((v) => v.type === 'enemyDodge'));
  const launch = Math.hypot(heavy.vx, heavy.vz);
  assert.ok(launch > ENEMY_TYPES.heavy.speed * 1.7, `heavy launch ${launch.toFixed(1)}`);
  assert.ok(launch < ENEMY_TYPES.shooter.speed * 2.5, 'slower than a rifleman burst');
  assert.ok(heavy.evadeCooldown > 2.0);
  // While on cooldown, sustained aimed fire cannot chain another dodge.
  heavy.evadeTimer = 0;
  const evs2 = stepAi(ai, enemies, player, combat, true, [], [], DT);
  assert.equal(evs2.some((v) => v.type === 'enemyDodge'), false);
  assert.equal(heavy.evadeTimer, 0);
});
