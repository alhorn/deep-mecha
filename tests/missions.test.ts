import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ARENA_HALF,
  ARENA_OBSTACLES,
  MAPS,
  collideArena,
  collideCircle,
  getColliders,
  getDestructibles,
  getMap,
  getSolidBoxes,
  isMapId,
} from '../src/sim/arena.ts';
import { createCombatState } from '../src/sim/combat.ts';
import { createMechState } from '../src/sim/mech.ts';
import { ENEMY_TYPES, createEnemy, stepAi } from '../src/sim/ai.ts';
import type { AiEnemy } from '../src/sim/ai.ts';
import {
  MISSIONS,
  createMissionState,
  creditsFor,
  defaultProgress,
  formatTime,
  getMission,
  isMissionUnlocked,
  loadProgress,
  missionHostileInfo,
  missionTimerInfo,
  nextMissionId,
  rateMission,
  recordVictory,
  saveProgress,
  selectMissionInProgress,
  stepMission,
  validateProgress,
} from '../src/sim/missions.ts';
import type { MissionDef, MissionEvent, MissionState } from '../src/sim/missions.ts';

function runMission(def: MissionDef, seconds: number, dt = 1 / 60): {
  state: MissionState;
  enemies: AiEnemy[];
  events: MissionEvent[];
} {
  const state = createMissionState(def);
  const enemies: AiEnemy[] = [];
  const events: MissionEvent[] = [...stepMission(state, enemies, 0)];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps && !state.done; i++) events.push(...stepMission(state, enemies, dt));
  return { state, enemies, events };
}

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

test('mission catalogue: ten ordered missions with unique ids and a clean unlock chain', () => {
  assert.equal(MISSIONS.length, 10);
  assert.equal(new Set(MISSIONS.map((m) => m.id)).size, 10);
  assert.equal(new Set(MISSIONS.map((m) => m.code)).size, 10);
  assert.equal(new Set(MISSIONS.map((m) => m.objective)).size, 4);
  assert.equal(MISSIONS[0].unlockAfter, null);
  for (let i = 1; i < MISSIONS.length; i++) assert.equal(MISSIONS[i].unlockAfter, MISSIONS[i - 1].id);
  assert.equal(nextMissionId('op01'), 'op02');
  assert.equal(nextMissionId('op05'), 'op06');
  assert.equal(nextMissionId('op06'), 'op07');
  assert.equal(nextMissionId('op08'), 'op09');
  assert.equal(nextMissionId('op09'), 'op10');
  assert.equal(nextMissionId('op10'), null);
  const overlap = (x: number, z: number, r: number, o: { x: number; z: number; w: number; d: number }): boolean =>
    x > o.x - o.w / 2 - r && x < o.x + o.w / 2 + r && z > o.z - o.d / 2 - r && z < o.z + o.d / 2 + r;
  const hitsRound = (x: number, z: number, r: number, c: { x: number; z: number; r: number }): boolean =>
    Math.hypot(x - c.x, z - c.z) < c.r + r;
  for (const m of MISSIONS) {
    assert.ok(m.waves.length > 0, `${m.id} has waves`);
    assert.equal(m.waves[0].at, 0, `${m.id} first wave at 0`);
    assert.ok(m.parTime > 0 && m.parAp > 0 && m.parAp <= 1 && m.reward > 0, `${m.id} par values`);
    assert.ok(isMapId(m.map), `${m.id}: unknown map ${m.map}`);
    const map = getMap(m.map);
    const playerSpawn = map.spawn;
    assert.ok(!map.obstacles.some((o) => overlap(playerSpawn.x, playerSpawn.z, 2.5, o)), `${map.id}: player spawn blocked`);
    for (const w of m.waves) {
      for (const s of w.spawns) {
        const r = ENEMY_TYPES[s.kind].radius;
        assert.ok(ENEMY_TYPES[s.kind], `${m.id}: unknown kind ${s.kind}`);
        assert.ok(
          Math.abs(s.x) < map.half - r && Math.abs(s.z) < map.half - r,
          `${m.id}: ${s.kind} spawn at ${s.x},${s.z} is too close to the wall`,
        );
        for (const o of map.obstacles) {
          assert.ok(!overlap(s.x, s.z, r, o), `${m.id}: ${s.kind} spawn at ${s.x},${s.z} overlaps an obstacle`);
        }
        for (const c of map.cylinders) {
          assert.ok(!hitsRound(s.x, s.z, r, c), `${m.id}: ${s.kind} spawn at ${s.x},${s.z} overlaps a round structure`);
        }
        for (const d of getDestructibles(m.map)) {
          assert.ok(!overlap(s.x, s.z, r, d), `${m.id}: ${s.kind} spawn at ${s.x},${s.z} overlaps a destructible prop`);
        }
        // Every waypoint must also be reachable space (not inside rock/steel or outside the walls).
        for (const p of s.waypoints ?? []) {
          assert.ok(
            Math.abs(p.x) < map.half - r && Math.abs(p.z) < map.half - r,
            `${m.id}: ${s.kind} waypoint at ${p.x},${p.z} is outside the walls`,
          );
          for (const o of map.obstacles) {
            assert.ok(!overlap(p.x, p.z, r, o), `${m.id}: ${s.kind} waypoint at ${p.x},${p.z} overlaps an obstacle`);
          }
          for (const c of map.cylinders) {
            assert.ok(!hitsRound(p.x, p.z, r, c), `${m.id}: ${s.kind} waypoint at ${p.x},${p.z} overlaps a round structure`);
          }
          for (const d of getDestructibles(m.map)) {
            assert.ok(!overlap(p.x, p.z, r, d), `${m.id}: ${s.kind} waypoint at ${p.x},${p.z} overlaps a destructible prop`);
          }
        }
      }
    }
  }
});

test('maps: ten distinct arenas, one per mission, larger than the old 64m yard', () => {
  assert.equal(MAPS.length, 10);
  assert.equal(new Set(MAPS.map((m) => m.id)).size, 10);
  assert.equal(new Set(MAPS.map((m) => m.name)).size, 10);
  assert.deepEqual(
    MISSIONS.map((m) => m.map),
    ['training', 'yard', 'fortress', 'reactor', 'canyon', 'harbor', 'glacier', 'grid', 'spire', 'crucible'],
  );
  assert.equal(new Set(MISSIONS.map((m) => m.map)).size, 10, 'every mission has its own map');
  assert.equal(getMap('yard').half, ARENA_HALF, 'legacy yard keeps its size');
  const big = MAPS.filter((m) => m.half > 32);
  assert.ok(big.length >= 4, 'most maps are bigger than the original 64m yard');
  assert.ok(Math.max(...MAPS.map((m) => m.half)) >= 70, 'largest map is at least 140m across');
  // The late-campaign arenas escalate in size: every new map is larger than Broken Sky Port.
  for (const id of ['glacier', 'grid', 'spire'] as const) {
    assert.ok(getMap(id).half > getMap('harbor').half, `${id} is bigger than harbor`);
  }
  assert.ok(getMap('glacier').half < getMap('grid').half && getMap('grid').half < getMap('spire').half, 'escalating sizes');

  for (const m of MAPS) {
    assert.ok(m.obstacles.length + m.cylinders.length >= 8, `${m.id} has cover`);
    const spawn = m.spawn;
    assert.ok(Math.abs(spawn.x) < m.half - 3 && Math.abs(spawn.z) < m.half - 3, `${m.id} spawn inside bounds`);
    for (const o of m.obstacles) {
      assert.ok(Math.abs(o.x) + o.w / 2 <= m.half, `${m.id} obstacle ${o.x},${o.z} pokes through a wall`);
      assert.ok(Math.abs(o.z) + o.d / 2 <= m.half, `${m.id} obstacle ${o.x},${o.z} pokes through a wall`);
    }
    for (const c of m.cylinders) {
      assert.ok(Math.abs(c.x) + c.r <= m.half, `${m.id} cylinder ${c.x},${c.z} pokes through a wall`);
      assert.ok(Math.abs(c.z) + c.r <= m.half, `${m.id} cylinder ${c.x},${c.z} pokes through a wall`);
      assert.ok(c.r > 0 && c.h > 0);
    }
    // Colliders and 3D solids match the map's walls + obstacles + round structures + destructible props.
    const props = getDestructibles(m.id);
    for (const d of props) {
      assert.ok(d.hp > 0, `${m.id}: destructible needs hp`);
      assert.ok(Math.abs(d.x) + d.w / 2 <= m.half && Math.abs(d.z) + d.d / 2 <= m.half, `${m.id}: destructible inside walls`);
    }
    const cols = getColliders(m.id);
    const solids = getSolidBoxes(m.id);
    assert.equal(cols.length, 4 + m.obstacles.length + m.cylinders.length + props.length);
    assert.equal(cols.filter((c) => c.round).length, m.cylinders.length, `${m.id}: round colliders`);
    assert.equal(solids.length, 4 + m.obstacles.length + m.cylinders.length + props.length);
    assert.equal(solids[0].maxZ, -m.half, `${m.id}: north wall sits at -half`);
    assert.equal(solids[3].minX, m.half, `${m.id}: east wall sits at +half`);
    for (const s of solids) assert.ok(s.minY === 0 && s.maxY > 0);
    // Overheads are visual-only floating structures: they never enter colliders/solids.
    for (const o of m.overheads) assert.ok(o.y > 0 && o.h > 0 && o.w > 0 && o.d > 0, `${m.id}: overhead sane`);
  }
  // The legacy default helpers still describe the original yard.
  assert.equal(getColliders().length, 4 + ARENA_OBSTACLES.length + getDestructibles('yard').length);
});

test('maps: round structures, non-square layouts, tunnels and overheads', () => {
  const fortress = getMap('fortress');
  const reactor = getMap('reactor');
  const canyon = getMap('canyon');
  const harbor = getMap('harbor');

  // Rock canyon has no boxy blocks at all - only round mesas/spires plus a stone arch.
  assert.equal(canyon.obstacles.length, 0);
  assert.ok(canyon.cylinders.length >= 14);
  assert.ok(canyon.overheads.length >= 1, 'canyon has a natural arch overhead');

  // Fortress: gatehouse tunnels (roofs above wall gaps), round keep and corner towers.
  assert.ok(fortress.overheads.length >= 2);
  assert.ok(fortress.cylinders.some((c) => c.r >= 6), 'round keep');
  assert.ok(fortress.overheads.some((o) => o.x === 0 && o.z === 10 && o.y >= 3.5), 'north gatehouse roof');

  // Reactor: domes/tanks in the round, a tunnel hall roof and elevated pipes.
  assert.ok(reactor.cylinders.length >= 8);
  assert.ok(reactor.overheads.some((o) => o.shape === 'pipe'));
  assert.ok(reactor.obstacles.some((o) => o.style === 'building'));

  // Port: canopy warehouses on columns, crane jibs and a conveyor bridge.
  assert.ok(harbor.cylinders.length >= 15);
  assert.ok(harbor.obstacles.filter((o) => o.style === 'container').length >= 5);
  assert.ok(harbor.overheads.filter((o) => o.shape !== 'pipe').length >= 5);

  // Round colliders push bodies radially out of the circle (not out of a square).
  const roundBox = { minX: -2, maxX: 2, minZ: -2, maxZ: 2, round: true };
  const body = { x: 2.8, z: 0, vx: -6, vz: 0 };
  assert.equal(collideCircle(body, roundBox, 1.3), true);
  assert.ok(Math.abs(Math.hypot(body.x, body.z) - 3.3) < 1e-6, 'pushed to radius + body radius');
  assert.equal(body.vx, 0, 'inward velocity removed');
  const diag = { x: 2.2, z: 2.2, vx: -4, vz: -4 };
  assert.equal(collideCircle(diag, roundBox, 1.3), true);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.z) - 3.3) < 1e-6);
  assert.ok(Math.abs(diag.x - diag.z) < 1e-6, 'diagonal push stays radial');
  const clear = { x: 4.5, z: 0, vx: 0, vz: 0 };
  assert.equal(collideCircle(clear, roundBox, 1.3), false);

  // A mech can drive straight through the fortress north gatehouse (under the roof, between the walls).
  const fCols = getColliders('fortress');
  const bike = { x: 0, z: 14, vx: 0, vz: -8 };
  let blocked = false;
  for (let i = 0; i < 120; i++) {
    bike.z += bike.vz * (1 / 60);
    if (collideArena(bike, fCols, 1.3, fortress.half)) blocked = true;
  }
  assert.equal(blocked, false, 'gate passage is open under the overhead roof');
  assert.ok(bike.z < 4, `drove through the gate to z=${bike.z.toFixed(1)}`);
  // ...while the gate wall next to it stops a mech.
  const wall = { x: 10, z: 14, vx: 0, vz: -8 };
  let stopped = false;
  for (let i = 0; i < 120; i++) {
    wall.z += wall.vz * (1 / 60);
    if (collideArena(wall, fCols, 1.3, fortress.half)) stopped = true;
  }
  assert.equal(stopped, true);
  assert.ok(wall.z > 10.5, 'wall blocks the direct path');
});

test('collision respects each map half-extent; AI keeps enemies inside the given arenaHalf', () => {
  // A body pushed far past the wall is clamped to ±(half - radius) of its own map.
  const body = { x: 100, z: -100, vx: 0, vz: 0 };
  collideArena(body, [], 1.5, 54);
  assert.equal(body.x, 52.5);
  assert.equal(body.z, -52.5);
  // Legacy default stays at the 64m yard.
  const legacy = { x: 100, z: 100, vx: 0, vz: 0 };
  collideArena(legacy, [], 1.5);
  assert.equal(legacy.x, ARENA_HALF - 1.5);

  // On a big map a patrolling enemy walks freely beyond the old 32m limit...
  const player = createMechState(0, 40);
  const combat = createCombatState();
  const aiBig = { shots: [], nextShotId: 1, engageDelay: 999 };
  const walker = createEnemy('shooter', 1, 40, 0, [
    { x: 40, z: 0 },
    { x: 46, z: 0 },
  ]);
  for (let i = 0; i < 240; i++) stepAi(aiBig, [walker], player, combat, false, [], [], 1 / 60, 54);
  assert.ok(walker.x > 40, `walker moved on the big map (x=${walker.x.toFixed(1)})`);
  // ...but is still stopped by the map's own wall.
  const aiSmall = { shots: [], nextShotId: 1, engageDelay: 999 };
  const runner = createEnemy('rusher', 1, 25, 0, [{ x: 25, z: 0 }]);
  for (let i = 0; i < 300; i++) stepAi(aiSmall, [runner], player, combat, false, [], [], 1 / 60, 26);
  assert.ok(runner.x <= 26 - ENEMY_TYPES.rusher.radius + 1e-6, `clamped to small map (x=${runner.x.toFixed(2)})`);
});

// ---------------------------------------------------------------------------
// Progression / rating
// ---------------------------------------------------------------------------

test('victories unlock the next mission in order and pay credits', () => {
  let p = defaultProgress();
  assert.equal(isMissionUnlocked(getMission('op01'), p), true);
  assert.equal(isMissionUnlocked(getMission('op02'), p), false);
  assert.equal(selectMissionInProgress(p, 'op02'), p, 'locked missions cannot be selected');

  const r1 = recordVictory(p, getMission('op01'), { rank: 'B', time: 50 });
  assert.equal(r1.unlocked, 'op02');
  assert.equal(r1.credits, 2500);
  assert.equal(r1.firstClear, true);
  assert.equal(r1.newBest, true);
  p = r1.progress;
  assert.equal(p.credits, 2500);
  assert.deepEqual(p.completed, ['op01']);
  assert.equal(isMissionUnlocked(getMission('op02'), p), true);
  assert.equal(isMissionUnlocked(getMission('op03'), p), false);

  const r2 = recordVictory(p, getMission('op02'), { rank: 'A', time: 100 });
  assert.equal(r2.unlocked, 'op03');
  assert.equal(r2.credits, creditsFor(getMission('op02'), 'A'));
  p = r2.progress;

  // Replaying op01 pays again but unlocks nothing new and does not regress the best record.
  const r3 = recordVictory(p, getMission('op01'), { rank: 'C', time: 120 });
  assert.equal(r3.unlocked, null);
  assert.equal(r3.newBest, false);
  assert.equal(r3.firstClear, false);
  assert.equal(r3.credits, creditsFor(getMission('op01'), 'C'));
  assert.deepEqual(r3.progress.best.op01, { rank: 'B', time: 50 });
  assert.equal(r3.progress.credits, p.credits + r3.credits);

  // A better rank (or same rank with a faster time) replaces the best record.
  const r4 = recordVictory(p, getMission('op01'), { rank: 'S', time: 61 });
  assert.equal(r4.newBest, true);
  assert.deepEqual(r4.progress.best.op01, { rank: 'S', time: 61 });
  const r5 = recordVictory(r4.progress, getMission('op01'), { rank: 'S', time: 58.5 });
  assert.equal(r5.newBest, true);
  assert.deepEqual(r5.progress.best.op01, { rank: 'S', time: 58.5 });
  const r6 = recordVictory(r5.progress, getMission('op01'), { rank: 'S', time: 59 });
  assert.equal(r6.newBest, false);
  assert.deepEqual(r6.progress.best.op01, { rank: 'S', time: 58.5 });
});

test('rating: S needs par time and par AP; slower or more damaged runs drop to A/B/C', () => {
  const def = getMission('op02');
  assert.equal(rateMission(def, { time: def.parTime, apFrac: def.parAp }), 'S');
  assert.equal(rateMission(def, { time: def.parTime * 1.2, apFrac: 0.9 }), 'A');
  assert.equal(rateMission(def, { time: def.parTime * 0.8, apFrac: def.parAp * 0.6 }), 'A');
  assert.equal(rateMission(def, { time: def.parTime * 1.6, apFrac: 0.5 }), 'B');
  assert.equal(rateMission(def, { time: def.parTime * 0.5, apFrac: 0.05 }), 'C');

  // Survive missions are rated purely by remaining AP: time is fixed by the timer.
  const survive = getMission('op03');
  assert.equal(rateMission(survive, { time: 60.05, apFrac: 0.8 }), 'S');
  assert.equal(rateMission(survive, { time: 60.05, apFrac: 0.45 }), 'A');
  assert.equal(rateMission(survive, { time: 60.05, apFrac: 0.1 }), 'C');

  // Credits scale with rank and are rounded to 50 CR.
  assert.equal(creditsFor(def, 'S'), 9000);
  assert.equal(creditsFor(def, 'A') % 50, 0);
  assert.ok(
    creditsFor(def, 'S') > creditsFor(def, 'A') &&
      creditsFor(def, 'A') > creditsFor(def, 'B') &&
      creditsFor(def, 'B') > creditsFor(def, 'C'),
  );
});

test('progress validation sanitizes corrupt saves and never selects a locked mission', () => {
  assert.deepEqual(validateProgress(null), defaultProgress());
  assert.deepEqual(validateProgress('junk'), defaultProgress());
  const p = validateProgress({
    credits: -500,
    completed: ['op01', 'op99', 'op01'],
    best: {
      op01: { rank: 'Z', time: 10 },
      op02: { rank: 'A', time: 90 },
      op03: { rank: 'S', time: -1 },
    },
    selected: 'op05',
  });
  assert.equal(p.credits, 0);
  assert.deepEqual(p.completed, ['op01']);
  assert.equal(p.best.op01, undefined);
  assert.deepEqual(p.best.op02, { rank: 'A', time: 90 });
  assert.equal(p.best.op03, undefined);
  assert.equal(p.selected, 'op01', 'a locked selection falls back to the first mission');

  const q = validateProgress({ completed: ['op01', 'op02'], selected: 'op03', credits: 1234.9 });
  assert.equal(q.selected, 'op03');
  assert.equal(q.credits, 1234);

  // Saving / loading is safe with or without localStorage (node has none).
  assert.deepEqual(loadProgress(), defaultProgress());
  saveProgress(q);
  assert.equal(selectMissionInProgress(q, 'op03').selected, 'op03');
  assert.equal(selectMissionInProgress(q, 'op04'), q, 'locked missions are ignored');
  assert.equal(formatTime(65.9), '01:05');
  assert.equal(formatTime(-3), '00:00');
});

// ---------------------------------------------------------------------------
// Objectives
// ---------------------------------------------------------------------------

test('eliminate mission spawns wave 0 on start and completes when every hostile is down', () => {
  const def = getMission('op01');
  const state = createMissionState(def);
  const enemies: AiEnemy[] = [];
  const first = stepMission(state, enemies, 0);
  assert.equal(first.length, 1);
  const spawn = first[0];
  assert.equal(spawn.type, 'spawn');
  if (spawn.type !== 'spawn') return;
  assert.equal(spawn.waveIndex, 0);
  assert.equal(spawn.enemies.length, 3);
  assert.equal(enemies.length, 3);
  assert.deepEqual(enemies.map((e) => e.kind).sort(), ['rusher', 'shooter', 'shooter']);
  assert.ok(enemies.every((e) => e.alive && e.respawns === false));
  assert.equal(missionHostileInfo(state, enemies).text, 'HOSTILES 3/3');

  // Nothing completes while hostiles live.
  assert.deepEqual(stepMission(state, enemies, 0.1), []);
  assert.equal(state.done, false);

  enemies[0].alive = false;
  enemies[0].ap = 0;
  assert.deepEqual(stepMission(state, enemies, 0.1), []);
  assert.equal(missionHostileInfo(state, enemies).text, 'HOSTILES 2/3');

  // Clearing wave 0 early is not enough: the second wave is still inbound.
  enemies[1].alive = false;
  enemies[2].alive = false;
  for (let i = 0; i < 300; i++) stepMission(state, enemies, 0.1);
  assert.equal(enemies.length, 5, 'second wave arrived');
  assert.equal(state.done, false, 'wave 1 still alive');

  for (const e of enemies) {
    e.alive = false;
    e.ap = 0;
  }
  assert.deepEqual(stepMission(state, enemies, 0.1), [{ type: 'victory' }]);
  assert.equal(state.outcome, 'victory');
  assert.equal(state.done, true);
  assert.equal(missionHostileInfo(state, enemies).clear, true);
  assert.deepEqual(stepMission(state, enemies, 1), [], 'a finished mission emits nothing more');
});

test('assassinate mission (op05): destroying the ace ends the mission even with escorts alive', () => {
  const def = getMission('op05');
  const { state, enemies } = runMission(def, 1);
  const target = enemies.find((e) => e.kind === 'boss');
  assert.ok(target, 'op05 spawns a boss');
  assert.equal(target.name, 'ACE');
  assert.equal(target.maxAp, ENEMY_TYPES.boss.ap);
  assert.ok(target.maxAp > ENEMY_TYPES.heavy.ap, 'ace is tougher than a line heavy');
  assert.equal(state.targetIds.length, 1);
  assert.equal(enemies.length, 5);
  assert.ok(missionHostileInfo(state, enemies).text.startsWith('TARGET AP '));

  // Once the ace enters phase 2+ the HUD reports its phase alongside remaining AP.
  target.bossPhase = 2;
  target.ap = 1400;
  assert.equal(missionHostileInfo(state, enemies).text, 'PHASE 2 · TARGET AP 1400 · ESCORTS 4');
  target.bossPhase = 1;
  target.ap = target.maxAp;

  target.alive = false;
  target.ap = 0;
  const evs = stepMission(state, enemies, 0.016);
  assert.deepEqual(evs, [{ type: 'victory' }]);
  assert.equal(state.outcome, 'victory');
  assert.equal(enemies.filter((e) => e.alive).length, 4, 'escorts are still alive');
  assert.equal(missionHostileInfo(state, enemies).text, 'TARGET DOWN');
});

test('demolition mission (op04): generators are tracked, victory only when all four are destroyed', () => {
  const def = getMission('op04');
  assert.equal(def.map, 'reactor');
  const { state, enemies } = runMission(def, 1);
  assert.equal(state.generatorIds.length, 4);
  const gens = enemies.filter((e) => e.kind === 'generator');
  assert.equal(gens.length, 4);
  assert.equal(missionHostileInfo(state, enemies).text, 'GENERATORS 4/4');

  gens[0].alive = false;
  gens[1].alive = false;
  assert.deepEqual(stepMission(state, enemies, 0.016), []);
  assert.equal(missionHostileInfo(state, enemies).text, 'GENERATORS 2/4');
  const t = missionTimerInfo(state);
  assert.equal(t.label, 'TIME LEFT');
  assert.equal(t.text, formatTime(Math.ceil(def.timeLimit! - state.time - 1e-6)));
  assert.equal(t.urgent, false);

  gens[2].alive = false;
  assert.deepEqual(stepMission(state, enemies, 0.016), [], 'one reactor still powers the grid');
  gens[3].alive = false;
  assert.deepEqual(stepMission(state, enemies, 0.016), [{ type: 'victory' }]);
  assert.equal(missionHostileInfo(state, enemies).clear, true);
});

test('survive mission (op03): waves arrive on schedule and the mission ends when the timer expires', () => {
  const def = getMission('op03');
  assert.equal(def.objective, 'survive');
  const survive = def.surviveTime!;
  const state = createMissionState(def);
  const enemies: AiEnemy[] = [];
  const events: MissionEvent[] = [...stepMission(state, enemies, 0)];
  assert.equal(enemies.length, 4);
  assert.equal(missionTimerInfo(state).text, formatTime(survive));

  // Wave 2 (at 15s) has not arrived at t=14s but has by t=16s.
  const s2 = createMissionState(def);
  const e2: AiEnemy[] = [];
  stepMission(s2, e2, 0);
  for (let i = 0; i < 14 * 60; i++) stepMission(s2, e2, 1 / 60);
  assert.equal(e2.length, 4);
  for (let i = 0; i < 2 * 60; i++) stepMission(s2, e2, 1 / 60);
  assert.equal(e2.length, 7);
  assert.ok(e2[4].kind === 'rusher');

  // Run the full timer (nobody kills anyone: the player just has to stay alive).
  let t = 0;
  const dt = 1 / 60;
  while (!state.done && t < survive + 5) {
    events.push(...stepMission(state, enemies, dt));
    t += dt;
  }
  const spawns = events.filter((e) => e.type === 'spawn');
  assert.equal(spawns.length, 5, 'all five waves spawned');
  assert.deepEqual(
    spawns.map((e) => (e.type === 'spawn' ? e.waveIndex : -1)),
    [0, 1, 2, 3, 4],
  );
  const totalSpawned = def.waves.reduce((n, w) => n + w.spawns.length, 0);
  assert.equal(enemies.length, totalSpawned);
  assert.equal(state.outcome, 'victory');
  assert.ok(Math.abs(state.time - survive) < 0.05, `ended at ${state.time}`);
  assert.ok(events.some((e) => e.type === 'victory'));

  // Timer urgency: the last 10 seconds turn red.
  const late = createMissionState(def);
  late.time = survive - 8;
  const info = missionTimerInfo(late);
  assert.equal(info.urgent, true);
  assert.equal(info.text, '00:08');
});

test('timed missions fail when the clock runs out', () => {
  const def = getMission('op04');
  const state = createMissionState(def);
  const enemies: AiEnemy[] = [];
  stepMission(state, enemies, 0);
  const events: MissionEvent[] = [];
  const dt = 1 / 30;
  let t = 0;
  while (!state.done && t < 200) {
    events.push(...stepMission(state, enemies, dt));
    t += dt;
  }
  assert.equal(state.outcome, 'defeat');
  assert.equal(state.failReason, 'time');
  assert.ok(events.some((e) => e.type === 'defeat' && e.reason === 'time'));
  assert.ok(!events.some((e) => e.type === 'victory'));
  assert.ok(Math.abs(state.time - def.timeLimit!) < 0.05);
  const tInfo = missionTimerInfo(state);
  assert.equal(tInfo.text, '00:00');
  assert.equal(tInfo.urgent, true);
});

// ---------------------------------------------------------------------------
// New enemy kinds
// ---------------------------------------------------------------------------

test('turret: stationary emplacement turns and fires bursts without moving', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const colliders = getColliders();
  const solids = getSolidBoxes();
  const ai = { shots: [], nextShotId: 1, engageDelay: 0 };
  const turret = createEnemy('turret', 1, 0, -10);
  let fired = 0;
  for (let i = 0; i < 180; i++) {
    const evs = stepAi(ai, [turret], player, combat, false, colliders, solids, 1 / 60);
    fired += evs.filter((e) => e.type === 'enemyFire').length;
  }
  assert.ok(fired >= 2, `turret fired ${fired} shots`);
  assert.equal(turret.mode, 'attack');
  assert.equal(turret.x, 0);
  assert.equal(turret.z, -10);
  assert.equal(turret.vx, 0);
  assert.equal(turret.vz, 0);
});

test('generator: passive reactor never moves, alerts or fires even when the player shoots nearby', () => {
  const player = createMechState(0, 4);
  const combat = createCombatState();
  const colliders = getColliders();
  const solids = getSolidBoxes();
  const ai = { shots: [], nextShotId: 1, engageDelay: 0 };
  const gen = createEnemy('generator', 1, 0, -10);
  for (let i = 0; i < 300; i++) {
    const evs = stepAi(ai, [gen], player, combat, true, colliders, solids, 1 / 60);
    assert.equal(evs.length, 0);
  }
  assert.equal(ai.shots.length, 0);
  assert.equal(gen.mode, 'patrol');
  assert.equal(gen.x, 0);
  assert.equal(gen.z, -10);
  assert.equal(combat.ap, combat.maxAp, 'generator never damages the player');
});

// ---------------------------------------------------------------------------
// M6: OP-06 / new enemy kinds
// ---------------------------------------------------------------------------

test('op06 BROKEN SKY: four waves mixing drones, snipers, firearms, rushers and a heavy', () => {
  const def = getMission('op06');
  assert.equal(def.objective, 'eliminate');
  assert.equal(def.unlockAfter, 'op05');
  assert.equal(def.theme, 'night');
  assert.deepEqual(
    def.waves.map((w) => w.at),
    [0, 18, 36, 54, 70],
  );
  const kinds = new Set(def.waves.flatMap((w) => w.spawns.map((s) => s.kind)));
  for (const k of ['drone', 'sniper', 'shooter', 'rusher', 'heavy'] as const) {
    assert.ok(kinds.has(k), `op06 includes ${k}`);
  }
  assert.equal(def.waves.reduce((n, w) => n + w.spawns.length, 0), 19);

  const { state, enemies, events } = runMission(def, 1);
  assert.equal(enemies.length, 3, 'wave 0 = 2 drones + 1 sniper');
  assert.equal(enemies.filter((e) => e.kind === 'drone').length, 2);
  assert.equal(enemies.filter((e) => e.kind === 'sniper').length, 1);
  assert.ok(enemies.every((e) => e.y > 3.5 || e.kind !== 'drone'), 'drones spawn at hover altitude');
  assert.ok(missionHostileInfo(state, enemies).text.startsWith('HOSTILES 3/'));
  assert.equal(events.filter((e) => e.type === 'spawn').length, 1);

  // Killing the opening wave alone does not end the mission: later waves are still inbound.
  for (const e of enemies) e.alive = false;
  assert.deepEqual(stepMission(state, enemies, 0.016), []);
  assert.equal(state.done, false);

  // Full run through all waves (all spawned, nobody killed): still active until everyone is down.
  const full = runMission(def, 72);
  assert.equal(full.enemies.length, 19);
  assert.equal(full.state.done, false);
  for (const e of full.enemies) e.alive = false;
  assert.deepEqual(stepMission(full.state, full.enemies, 0.016), [{ type: 'victory' }]);
});


// ---------------------------------------------------------------------------
// Reinforcement spawns never land on the player
// ---------------------------------------------------------------------------
import { resolveSpawnPoint, SPAWN_CLEARANCE } from '../src/sim/missions.ts';

test('resolveSpawnPoint keeps far authored points and slides unsafe ones to a free spot outside the clearance radius', () => {
  const map = getMap('fortress');
  const far = resolveSpawnPoint(map, 30, -30, 1.7, { x: 0, z: 36 });
  assert.deepEqual(far, { x: 30, z: -30, moved: false });
  const player = { x: 0, z: -30 };
  for (const r of [1.25, 1.7, 2.3]) {
    const res = resolveSpawnPoint(map, 0, -30, r, player); // exactly on top of the player
    assert.equal(res.moved, true);
    const d = Math.hypot(res.x - player.x, res.z - player.z);
    assert.ok(d >= SPAWN_CLEARANCE - 1e-6, `spawn moved outside clearance (d=${d.toFixed(1)})`);
    assert.ok(Math.abs(res.x) <= map.half - r && Math.abs(res.z) <= map.half - r, 'inside the arena');
    for (const o of map.obstacles) {
      const hit = res.x > o.x - o.w / 2 - r && res.x < o.x + o.w / 2 + r && res.z > o.z - o.d / 2 - r && res.z < o.z + o.d / 2 + r;
      assert.ok(!hit, 'not inside a building or cover');
    }
    for (const c of map.cylinders) assert.ok(Math.hypot(res.x - c.x, res.z - c.z) >= c.r + r, 'not inside a round structure');
  }
  // Player squeezed into a corner: the search still finds a free spot instead of pushing through a wall.
  const corner = resolveSpawnPoint(map, 44, 44, 1.7, { x: 45, z: 45 });
  assert.equal(corner.moved, true);
  assert.ok(Math.hypot(corner.x - 45, corner.z - 45) >= SPAWN_CLEARANCE - 1e-6);
  assert.ok(Math.abs(corner.x) <= map.half - 1.7 && Math.abs(corner.z) <= map.half - 1.7);
});

test('later waves never materialise on top of the player (OP-01 wave 2 and OP-06 wave 5)', () => {
  const def = getMission('op01');
  const map = getMap(def.map);
  const state = createMissionState(def);
  const enemies: AiEnemy[] = [];
  stepMission(state, enemies, 0);
  // Player camps exactly on the authored wave-2 shooter spawn (0, -21).
  const shooterSpawn = def.waves[1].spawns.find((s) => s.kind === 'shooter')!;
  const player = { x: shooterSpawn.x, z: shooterSpawn.z };
  state.time = 21.9;
  const evs = stepMission(state, enemies, 0.2, player);
  const spawn = evs.find((e) => e.type === 'spawn' && e.waveIndex === 1);
  assert.ok(spawn && spawn.type === 'spawn');
  for (const e of spawn.enemies) {
    const r = ENEMY_TYPES[e.kind].radius;
    const d = Math.hypot(e.x - player.x, e.z - player.z);
    assert.ok(d >= SPAWN_CLEARANCE - 1e-6, `${e.kind} spawned ${d.toFixed(1)}m from the player`);
    assert.ok(Math.abs(e.x) < map.half - r && Math.abs(e.z) < map.half - r, 'inside the arena');
    for (const o of map.obstacles) {
      const hit = e.x > o.x - o.w / 2 - r && e.x < o.x + o.w / 2 + r && e.z > o.z - o.d / 2 - r && e.z < o.z + o.d / 2 + r;
      assert.ok(!hit, `${e.kind} spawned inside an obstacle`);
    }
  }
  // The far authored spawn (rusher at -18, 2) is untouched.
  const untouched = spawn.enemies.find((e) => e.kind === 'rusher');
  assert.ok(untouched && Math.hypot(untouched.x - -18, untouched.z - 2) < 1e-6, 'far spawn stays at its authored spot');

  // OP-06: player on the wave-5 heavy spawn (40, 28); the whole wave must appear elsewhere.
  const def6 = getMission('op06');
  const map6 = getMap(def6.map);
  const s6 = createMissionState(def6);
  const en6: AiEnemy[] = [];
  stepMission(s6, en6, 0, { x: map6.spawn.x, z: map6.spawn.z });
  s6.time = 69.9;
  const p6 = { x: 40, z: 28 };
  const ev6 = stepMission(s6, en6, 0.2, p6);
  const sp6 = ev6.find((e) => e.type === 'spawn' && e.waveIndex === 4);
  assert.ok(sp6 && sp6.type === 'spawn' && sp6.enemies.length === 4);
  for (const e of sp6.enemies) {
    const r = ENEMY_TYPES[e.kind].radius;
    const d = Math.hypot(e.x - p6.x, e.z - p6.z);
    assert.ok(d >= SPAWN_CLEARANCE - 1e-6, `${e.kind} spawned ${d.toFixed(1)}m from the camping player`);
    assert.ok(Math.abs(e.x) < map6.half - r && Math.abs(e.z) < map6.half - r);
  }
});


// ---------------------------------------------------------------------------
// Late campaign: OP-07..OP-09 on the large arenas
// ---------------------------------------------------------------------------

test('late campaign: OP-07..OP-09 run on the three largest maps with distinct objectives', () => {
  const op07 = getMission('op07');
  const op08 = getMission('op08');
  const op09 = getMission('op09');
  assert.deepEqual([op07.objective, op08.objective, op09.objective], ['eliminate', 'demolition', 'assassinate']);
  assert.deepEqual([op07.map, op08.map, op09.map], ['glacier', 'grid', 'spire']);
  assert.deepEqual([getMap('glacier').half, getMap('grid').half, getMap('spire').half], [62, 66, 70]);
  for (const def of [op07, op08, op09]) {
    assert.equal(def.theme, getMap(def.map).theme);
    assert.ok(def.parTime >= 110 && def.reward >= 28000);
    assert.ok(def.waves[0].at === 0 && def.waves.length >= 2);
    // Wave 0 never drops a mobile hostile on top of the player insertion point.
    for (const s of def.waves[0].spawns) {
      if (s.kind === 'turret' || s.kind === 'generator') continue;
      const d = Math.hypot(s.x - getMap(def.map).spawn.x, s.z - getMap(def.map).spawn.z);
      assert.ok(d >= 14, `${def.id}: wave 0 ${s.kind} at ${s.x},${s.z} is ${d.toFixed(1)}m from the player spawn`);
    }
  }

  // OP-07: three waves, 15 hostiles including a WASP screen and two heavies.
  assert.equal(op07.waves.reduce((n, w) => n + w.spawns.length, 0), 15);
  const r7 = runMission(op07, 61);
  assert.equal(r7.enemies.length, 15);
  assert.equal(r7.state.done, false);
  for (const e of r7.enemies) e.alive = false;
  assert.deepEqual(stepMission(r7.state, r7.enemies, 0.016), [{ type: 'victory' }]);

  // OP-08: five reactors, four turrets, timed; generators alone decide the outcome.
  const r8 = runMission(op08, 1);
  assert.equal(r8.state.generatorIds.length, 5);
  assert.equal(r8.enemies.filter((e) => e.kind === 'generator').length, 5);
  assert.equal(r8.enemies.filter((e) => e.kind === 'turret').length, 4);
  assert.equal(missionHostileInfo(r8.state, r8.enemies).text, 'GENERATORS 5/5');
  assert.equal(op08.timeLimit, 130);
  for (const e of r8.enemies) if (e.kind === 'generator') e.alive = false;
  assert.deepEqual(stepMission(r8.state, r8.enemies, 0.016), [{ type: 'victory' }]);

  // OP-09: the Warlord is a boosted boss (4200 AP) and the only assassination target.
  const r9 = runMission(op09, 1);
  const boss = r9.enemies.find((e) => e.kind === 'boss');
  assert.ok(boss, 'op09 spawns a boss');
  assert.equal(boss.name, 'WARLORD');
  assert.equal(boss.maxAp, 4200);
  assert.equal(r9.state.targetIds.length, 1);
  assert.equal(r9.enemies.length, 8);
  assert.equal(missionHostileInfo(r9.state, r9.enemies).text.startsWith('TARGET AP 4200'), true);
  boss.alive = false;
  boss.ap = 0;
  assert.deepEqual(stepMission(r9.state, r9.enemies, 0.016), [{ type: 'victory' }]);

  // The progression keeps paying for the new operations and unlocks the next one in order.
  let p = defaultProgress();
  for (const def of MISSIONS) {
    p = recordVictory(p, def, { rank: 'B', time: 60 }).progress;
  }
  assert.deepEqual(p.completed, MISSIONS.map((m) => m.id));
  assert.ok(p.credits >= 2500 + 6000 + 9000 + 10000 + 15000 + 25000 + 28000 + 32000 + 50000);
});


// ---------------------------------------------------------------------------
// OP-10 THE CRUCIBLE: COLOSSUS final boss
// ---------------------------------------------------------------------------

test('op10 THE CRUCIBLE: COLOSSUS titan boss on its own arena; killing it wins with escorts alive', () => {
  const def = getMission('op10');
  assert.equal(def.code, 'OP-10');
  assert.equal(def.objective, 'assassinate');
  assert.equal(def.map, 'crucible');
  assert.equal(def.unlockAfter, 'op09');
  assert.equal(getMap('crucible').half, 68);
  assert.deepEqual(def.waves.map((w) => w.at), [0, 45, 90]);
  const { state, enemies } = runMission(def, 1);
  assert.equal(enemies.length, 1);
  const boss = enemies[0];
  assert.equal(boss.kind, 'titan');
  assert.equal(boss.name, 'COLOSSUS');
  assert.equal(boss.maxAp, 9000);
  assert.equal(state.targetIds.length, 1);
  assert.ok(missionHostileInfo(state, enemies).text.startsWith('TARGET AP 9000'));
  boss.bossPhase = 2;
  boss.ap = 5000;
  assert.equal(missionHostileInfo(state, enemies).text, 'PHASE 2 · TARGET AP 5000');
  boss.alive = false;
  boss.ap = 0;
  assert.deepEqual(stepMission(state, enemies, 0.016), [{ type: 'victory' }]);
  // The reinforcement waves are still authored even when the boss dies early.
  const full = runMission(def, 91);
  assert.equal(full.enemies.length, 5);
  assert.deepEqual(
    full.enemies.map((e) => e.kind).filter((k) => k !== 'titan').sort(),
    ['drone', 'rusher', 'shooter', 'sniper'],
  );
});
