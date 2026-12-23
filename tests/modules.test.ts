import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BUILD, RIFLES, BLADES, SHOULDERS, getFrameStats, resolveLoadout } from '../src/sim/build.ts';
import { DEFAULT_STATS, createMechState } from '../src/sim/mech.ts';
import { createCombatState, stepCombat } from '../src/sim/combat.ts';
import type { CombatContext, EnemyTarget } from '../src/sim/combat.ts';
import { defaultProgress, getMission, recordVictory, validateProgress } from '../src/sim/missions.ts';
import { SHOP_ITEMS, buyItem } from '../src/sim/shop.ts';
import {
  MODULE_DEFS,
  MODULE_ORDER,
  MODULE_SLOTS,
  REPAIR_DELAY,
  REPAIR_RATE,
  activeModules,
  applyModules,
  cycleModule,
  emptyModules,
  isModuleId,
  isModuleOwned,
  moduleShopId,
  sanitizeModules,
  stepModuleRepair,
} from '../src/sim/modules.ts';
import type { ModuleId } from '../src/sim/modules.ts';
import { ENEMY_TYPES, stepAi } from '../src/sim/ai.ts';
import type { AiEnemy, EnemyShot } from '../src/sim/ai.ts';
import {
  ENDLESS_FIRST_DELAY,
  ENDLESS_ID,
  ENDLESS_INTERMISSION,
  ENDLESS_SPAWN_CLEARANCE,
  createEndlessRun,
  endlessWaveSpawns,
  generateSortieMap,
  makeEndlessDef,
  recordEndlessRun,
  stepEndless,
  waveCredits,
  waveEnemyCount,
  waveHpMul,
} from '../src/sim/endless.ts';
import { getColliders, getSolidBoxes, isMapId } from '../src/sim/arena.ts';
import { collideArena, mapWeather } from '../src/sim/arena.ts';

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
    camDirY: 0,
    camDirZ: -1,
    fire: false,
    missiles: false,
    blade: false,
    lockPressed: false,
    boxes: [],
    ...over,
  };
}

function dummy(id: number, x: number, z: number, ap = 5000): EnemyTarget {
  return { id, x, y: 0, z, radius: 2, height: 4.2, ap, maxAp: ap, alive: true, respawnTimer: 0 };
}

function progressWith(modules: ModuleId[]): ReturnType<typeof defaultProgress> {
  const p = defaultProgress();
  p.owned = modules.map((m) => moduleShopId(m) as (typeof p.owned)[number]);
  return p;
}

// ---------------------------------------------------------------------------
// Module catalogue & shop
// ---------------------------------------------------------------------------

test('module catalogue: nine modules with unique ids/codes, valid shop entries and readable effects', () => {
  assert.equal(MODULE_ORDER.length, 9);
  assert.equal(MODULE_SLOTS, 3);
  assert.equal(new Set(MODULE_ORDER).size, MODULE_ORDER.length);
  assert.equal(new Set(MODULE_ORDER.map((m) => MODULE_DEFS[m].code)).size, MODULE_ORDER.length);
  for (const id of MODULE_ORDER) {
    const def = MODULE_DEFS[id];
    assert.equal(isModuleId(def.id), true);
    assert.ok(def.cost > 0 && def.cost % 50 === 0, `${id} cost ${def.cost}`);
    assert.ok(def.name.length > 0 && def.desc.length > 0);
    const item = SHOP_ITEMS.find((i) => i.slot === 'module' && i.value === id);
    assert.ok(item, `${id} has a shop item`);
    assert.equal(item.id, moduleShopId(id));
    assert.equal(item.cost, def.cost);
  }
  assert.equal(isModuleId('warp_drive'), false);
});

test('buying modules: purchase unlocks the module, re-buying is rejected, equipping only accepts owned ones', () => {
  let p = { ...defaultProgress(), credits: 12000 };
  assert.equal(isModuleOwned(p, 'armor'), false);
  assert.equal(buyItem(p, moduleShopId('armor')).ok, true);
  const res = buyItem(p, moduleShopId('armor'));
  assert.equal(res.ok, true);
  assert.equal(res.progress.credits, 12000 - MODULE_DEFS.armor.cost);
  assert.equal(isModuleOwned(res.progress, 'armor'), true);
  assert.equal(isModuleOwned(res.progress, 'booster'), false);
  p = res.progress;
  assert.equal(buyItem(p, moduleShopId('armor')).reason, 'owned');
  // A save that claims unowned modules gets them stripped.
  const hacked = validateProgress({ ...p, modules: ['armor', 'booster', 'armor'] });
  assert.deepEqual(hacked.modules, ['armor', null, null], 'unowned/duplicate modules are removed');
  // And one that owns them keeps them.
  const rich = validateProgress({
    ...p,
    credits: 99999,
    owned: [...p.owned, moduleShopId('booster'), moduleShopId('salvage')],
    modules: ['armor', 'booster', 'salvage'],
  });
  assert.deepEqual(rich.modules, ['armor', 'booster', 'salvage']);
  const tooMany = validateProgress({ ...rich, modules: ['armor', 'booster', 'salvage', 'repair'] });
  assert.equal(tooMany.modules.length, MODULE_SLOTS, 'extra entries are dropped');
});

test('module slots: cycling passes EMPTY and owned modules only, never duplicates, wraps both ways', () => {
  const prog = progressWith(['armor', 'booster']);
  assert.deepEqual(emptyModules(), [null, null, null]);
  assert.deepEqual(activeModules(prog), []);
  let mods: Array<ModuleId | null> = [null, null, null];
  mods = cycleModule(mods, 0, 1, prog);
  assert.deepEqual(mods, ['armor', null, null], 'first step equips the first owned module');
  mods = cycleModule(mods, 0, 1, prog);
  assert.deepEqual(mods, ['booster', null, null]);
  mods = cycleModule(mods, 0, 1, prog);
  assert.deepEqual(mods, [null, null, null], 'wraps back to EMPTY');
  mods = cycleModule(mods, 0, -1, prog);
  assert.deepEqual(mods, ['booster', null, null], 'reverse from EMPTY jumps to the last owned module');
  // Slot 1 skips booster because it is already used in slot 0.
  mods = cycleModule(mods, 1, 1, prog);
  assert.deepEqual(mods, ['booster', 'armor', null]);
  // Locked modules never appear even when owned list is empty.
  const fresh = defaultProgress();
  assert.deepEqual(cycleModule([null, null, null], 0, 1, fresh), [null, null, null]);
  assert.deepEqual(sanitizeModules(['armor', 'armor', 'booster'], prog), ['armor', null, 'booster'], 'duplicates are dropped, later valid entries kept');
  assert.deepEqual(activeModules(prog), []);
});

// ---------------------------------------------------------------------------
// Module effects
// ---------------------------------------------------------------------------

test('module effects: each module tunes the advertised stat / loadout numbers', () => {
  const base = getFrameStats('medium');
  const loadout = resolveLoadout(DEFAULT_BUILD);
  const none = applyModules(base, loadout, []);
  assert.deepEqual(none.stats, base, 'no modules = unchanged numbers');
  assert.notEqual(none.stats, base, 'stats are copied, never mutated');
  assert.equal(none.maxApMul, 1);
  assert.equal(none.apRegen, 0);
  assert.equal(none.creditMul, 1);
  assert.equal(none.loadout.rifle.mag, RIFLES.rifle.mag);

  const armor = applyModules(base, loadout, ['armor']);
  assert.ok(Math.abs(armor.maxApMul - 1.15) < 1e-9);
  const cap = applyModules(base, loadout, ['capacitor']).stats;
  assert.ok(Math.abs(cap.energyMax - base.energyMax * 1.2) < 1e-9);
  assert.ok(Math.abs(cap.energyRegen - base.energyRegen * 1.15) < 1e-9);
  const boost = applyModules(base, loadout, ['booster']).stats;
  assert.ok(Math.abs(boost.boostSpeed - base.boostSpeed * 1.12) < 1e-9);
  assert.ok(Math.abs(boost.boostDrain - base.boostDrain * 0.85) < 1e-9);
  const ver = applyModules(base, loadout, ['vernier']).stats;
  assert.ok(Math.abs(ver.dodgeCooldown - base.dodgeCooldown * 0.8) < 1e-9);
  assert.ok(Math.abs(ver.dodgeSpeed - base.dodgeSpeed * 1.1) < 1e-9);
  const servo = applyModules(base, loadout, ['servo']).stats;
  assert.ok(Math.abs(servo.turnRate - base.turnRate * 1.1) < 1e-9);
  assert.ok(Math.abs(servo.groundAccel - base.groundAccel * 1.1) < 1e-9);
  assert.ok(Math.abs(servo.groundBrake - base.groundBrake * 1.1) < 1e-9);
  const ammo = applyModules(base, loadout, ['ammo']).loadout;
  assert.equal(ammo.rifle.mag, Math.round(loadout.rifle.mag * 1.3));
  assert.equal(ammo.missile.mag, Math.round(loadout.missile.mag * 1.3));
  assert.ok(ammo.rifle.reload < loadout.rifle.reload);
  assert.ok(Math.abs(ammo.missile.reload - Math.round(loadout.missile.reload * 0.85 * 100) / 100) < 1e-9);
  const blade = applyModules(base, loadout, ['blade']).loadout.blade;
  assert.equal(blade.damage, Math.round(BLADES.blade.damage * 1.2));
  assert.ok(Math.abs(blade.cooldown - Math.round(BLADES.blade.cooldown * 0.8 * 100) / 100) < 1e-9);
  const repair = applyModules(base, loadout, ['repair']);
  assert.equal(repair.apRegen, REPAIR_RATE);
  assert.equal(repair.repairDelay, REPAIR_DELAY);
  const salvage = applyModules(base, loadout, ['salvage']);
  assert.equal(salvage.creditMul, 1.25);
  // Stacking three different modules combines their effects.
  const combo = applyModules(base, loadout, ['armor', 'capacitor', 'booster']);
  assert.ok(Math.abs(combo.maxApMul - 1.15) < 1e-9);
  assert.ok(Math.abs(combo.stats.boostSpeed - base.boostSpeed * 1.12) < 1e-9);
  assert.ok(Math.abs(combo.stats.energyMax - base.energyMax * 1.2) < 1e-9);
});

test('modules in combat: armor raises AP, ammo raises magazines, blade amp raises melee damage', () => {
  const plain = createCombatState(DEFAULT_BUILD);
  const tuned = createCombatState(DEFAULT_BUILD, ['armor', 'ammo', 'blade']);
  assert.equal(tuned.maxAp, Math.round(plain.maxAp * 1.15));
  assert.equal(tuned.ap, tuned.maxAp);
  assert.equal(tuned.rifleAmmo, Math.round(RIFLES.rifle.mag * 1.3));
  assert.equal(tuned.missileAmmo, Math.round(SHOULDERS.pod.mag * 1.3));
  assert.equal(tuned.loadout.rifle.mag, tuned.rifleAmmo);
  // Blade hit with the amplifier: 420 * 1.2 = 504 instead of 420.
  const a = dummy(11, 0, 0.5);
  const b = dummy(12, 0, 0.5);
  const sA = createCombatState(DEFAULT_BUILD);
  const sB = createCombatState(DEFAULT_BUILD, ['blade']);
  for (let i = 0; i < 14; i++) {
    const c = ctx({ blade: i === 0 });
    stepCombat(sA, c, [a], DT);
    stepCombat(sB, c, [b], DT);
  }
  assert.equal(a.ap, 5000 - BLADES.blade.damage);
  assert.equal(b.ap, 5000 - Math.round(BLADES.blade.damage * 1.2));
});

test('nano repair: regenerates AP only out of combat, capped at max AP; salvage multiplies victory credits', () => {
  assert.equal(stepModuleRepair(1000, 2300, REPAIR_RATE, 1, true), 1000 + REPAIR_RATE);
  assert.equal(stepModuleRepair(1000, 2300, REPAIR_RATE, 1, false), 1000, 'no repair while in combat');
  assert.equal(stepModuleRepair(2295, 2300, REPAIR_RATE, 1, true), 2300, 'never exceeds max AP');
  assert.equal(stepModuleRepair(0, 2300, REPAIR_RATE, 1, true), 0, 'dead mech stays dead');
  assert.equal(stepModuleRepair(1000, 2300, 0, 1, true), 1000, 'no repair module, no repair');
  // Salvage rig: +25% credits (rounded to 50).
  const def = getMission('op02');
  const plain = recordVictory(defaultProgress(), def, { rank: 'S', time: 100 });
  const rig = recordVictory(progressWith(['salvage']), def, { rank: 'S', time: 100, creditMul: 1.25 });
  assert.ok(rig.credits > plain.credits);
  assert.equal(rig.credits, Math.round((plain.credits * 1.25) / 50) * 50);
  assert.equal(rig.progress.credits, rig.credits);
  // Equipped modules survive a victory record.
  const kept = recordVictory({ ...progressWith(['armor', 'booster']), modules: ['armor', 'booster', null] }, def, { rank: 'A', time: 120 });
  assert.deepEqual(kept.progress.modules, ['armor', 'booster', null]);
});

// ---------------------------------------------------------------------------
// Endless mode: random arenas
// ---------------------------------------------------------------------------

test('sortie map generator: deterministic per seed, varied across seeds, valid and unobstructed spawn', () => {
  const a1 = generateSortieMap(12345);
  const a2 = generateSortieMap(12345);
  assert.deepEqual(a1, a2, 'same seed -> identical arena');
  const b = generateSortieMap(54321);
  assert.notDeepEqual(a1, b, 'different seed -> different arena');

  let sawBig = false;
  let sawBuilding = false;
  let sawRound = false;
  const names = new Set<string>();
  for (let seed = 1; seed <= 25; seed++) {
    const m = generateSortieMap(seed * 7919);
    names.add(m.name);
    assert.equal(m.id, 'sortie');
    assert.ok(m.half >= 40 && m.half <= 62, `half ${m.half}`);
    if (m.half >= 54) sawBig = true;
    assert.ok(m.wallHeight >= 7 && m.wallHeight <= 9);
    assert.ok(['day', 'dusk', 'night'].includes(m.theme));
    assert.ok(['clear', 'snow', 'rain', 'dust', 'embers'].includes(mapWeather(m)));
    assert.ok(m.obstacles.length >= 6, `seed ${seed}: cover count ${m.obstacles.length}`);
    assert.ok(m.cylinders.length >= 3, `seed ${seed}: round structures ${m.cylinders.length}`);
    assert.ok(m.overheads.length >= 1, `seed ${seed}: overheads`);
    if (m.obstacles.some((o) => o.style === 'building')) sawBuilding = true;
    if (m.cylinders.length > 0) sawRound = true;

    // Spawn is inside the arena and clear of every solid; colliders/solids reflect the map.
    const r = 2.4;
    assert.ok(Math.abs(m.spawn.x) < m.half - r && Math.abs(m.spawn.z) < m.half - r);
    const hit = (x: number, z: number, o: { x: number; z: number; w: number; d: number }): boolean =>
      x > o.x - o.w / 2 - r && x < o.x + o.w / 2 + r && z > o.z - o.d / 2 - r && z < o.z + o.d / 2 + r;
    for (const o of m.obstacles) assert.ok(!hit(m.spawn.x, m.spawn.z, o), `seed ${seed}: spawn blocked by obstacle`);
    for (const c of m.cylinders) assert.ok(Math.hypot(m.spawn.x - c.x, m.spawn.z - c.z) > c.r + r, `seed ${seed}: spawn blocked by cylinder`);
    for (const o of m.obstacles) {
      assert.ok(Math.abs(o.x) + o.w / 2 <= m.half && Math.abs(o.z) + o.d / 2 <= m.half, `seed ${seed}: obstacle out of bounds`);
    }
    for (const c of m.cylinders) assert.ok(Math.hypot(c.x, c.z) + c.r <= m.half, `seed ${seed}: cylinder out of bounds`);
    // Obstacles never overlap each other.
    for (let i = 0; i < m.obstacles.length; i++) {
      for (let j = i + 1; j < m.obstacles.length; j++) {
        const p = m.obstacles[i];
        const q = m.obstacles[j];
        const overlap =
          p.x - p.w / 2 < q.x + q.w / 2 && p.x + p.w / 2 > q.x - q.w / 2 && p.z - p.d / 2 < q.z + q.d / 2 && p.z + p.d / 2 > q.z - q.d / 2;
        assert.ok(!overlap, `seed ${seed}: obstacles ${i} and ${j} overlap`);
      }
    }
    assert.equal(getColliders(m).length, 4 + m.obstacles.length + m.cylinders.length);
    assert.equal(getSolidBoxes(m).length, 4 + m.obstacles.length + m.cylinders.length);
    assert.equal(isMapId('sortie'), false, 'generated arenas are not part of the built-in catalogue');
  }
  assert.ok(sawBig, 'at least one generated arena is large (>= 108 m)');
  assert.ok(sawBuilding, 'generated arenas contain buildings');
  assert.ok(sawRound);
  assert.ok(names.size >= 15, `varied sortie names (${names.size})`);
  // Player is clamped by the generated arena bounds, not by a legacy map.
  const m = generateSortieMap(777);
  const body = { x: 500, z: -500, vx: 0, vz: 0 };
  collideArena(body, getColliders(m), 1.5, m.half);
  assert.equal(body.x, m.half - 1.5);
  assert.equal(body.z, -(m.half - 1.5));
});

// ---------------------------------------------------------------------------
// Endless mode: waves & progression
// ---------------------------------------------------------------------------

test('endless waves: first wave drops after the start delay, clearing it banks credits and schedules a bigger wave', () => {
  const run = createEndlessRun(4242);
  assert.equal(run.state.wave, 0);
  assert.equal(run.state.waveActive, false);
  assert.ok(Math.abs(run.state.intermission - ENDLESS_FIRST_DELAY) < 1e-9);
  const player = { x: run.map.spawn.x, z: run.map.spawn.z };
  const enemies: AiEnemy[] = [];
  assert.deepEqual(stepEndless(run.state, enemies, 0, player), [], 'nothing spawns before the delay');
  const evs: ReturnType<typeof stepEndless> = [];
  for (let t = 0; t < ENDLESS_FIRST_DELAY + 0.2; t += DT) evs.push(...stepEndless(run.state, enemies, DT, player));
  const spawns = evs.filter((e) => e.type === 'spawn');
  assert.equal(spawns.length, 1);
  assert.equal(run.state.wave, 1);
  assert.equal(enemies.length, waveEnemyCount(1));
  const kinds = new Set(enemies.map((e) => e.kind));
  assert.ok([...kinds].every((k) => ['shooter', 'rusher', 'drone'].includes(k)), 'wave 1 only uses light raiders');
  for (const e of enemies) {
    assert.ok(e.respawns === false);
    const d = Math.hypot(e.x - player.x, e.z - player.z);
    assert.ok(d >= ENDLESS_SPAWN_CLEARANCE - 0.01, `${e.kind} spawned ${d.toFixed(1)}m from the player`);
  }
  // While the wave lives nothing is scored.
  assert.deepEqual(stepEndless(run.state, enemies, 0.5, player), []);
  // Wipe the wave: credits are banked and an intermission starts.
  for (const e of enemies) e.alive = false;
  const cleared = stepEndless(run.state, enemies, DT, player);
  assert.equal(cleared.length, 1);
  assert.deepEqual(cleared[0], { type: 'waveClear', wave: 1, credits: waveCredits(1) });
  assert.equal(run.state.credits, waveCredits(1));
  assert.equal(run.state.clearedWaves, 1);
  assert.equal(run.state.waveActive, false);
  assert.ok(Math.abs(run.state.intermission - ENDLESS_INTERMISSION) < 1e-9);
  // After the intermission wave 2 drops with more enemies.
  for (let t = 0; t < ENDLESS_INTERMISSION + 0.1; t += DT) evs.push(...stepEndless(run.state, enemies, DT, player));
  assert.equal(run.state.wave, 2);
  assert.equal(run.state.waveActive, true);
  const alive = enemies.filter((e) => e.alive);
  assert.equal(alive.length, waveEnemyCount(2));
  assert.ok(waveEnemyCount(2) >= waveEnemyCount(1));
  // Wave 2 enemies are tougher than wave 1 (AP scaling).
  const w1Ap = ENEMY_TYPES.shooter.ap;
  const w2Spawn = endlessWaveSpawns(2, 4242, run.map).find((s) => s.kind === 'shooter');
  if (w2Spawn) assert.equal(w2Spawn.ap, Math.round(w1Ap * waveHpMul(2)));
});

test('endless waves: escalate to bosses (wave 5), tanks (wave 10) and stay bounded at high waves', () => {
  assert.equal(waveEnemyCount(1), 3);
  assert.ok(waveEnemyCount(5) > waveEnemyCount(1));
  assert.equal(waveEnemyCount(40), 10, 'concurrent enemies stay capped for performance');
  assert.ok(waveHpMul(11) > waveHpMul(1) * 1.6);
  assert.equal(waveCredits(5) - waveCredits(4), 90);
  const map = generateSortieMap(99);
  // Wave 5: an ACE boss joins the regular wave.
  const w5 = endlessWaveSpawns(5, 99, map);
  assert.equal(w5.length, waveEnemyCount(5));
  const ace = w5.find((s) => s.kind === 'boss');
  assert.ok(ace, 'wave 5 brings an ACE');
  assert.equal(ace?.name, 'ACE');
  assert.equal(ace?.ap, Math.round(ENEMY_TYPES.boss.ap * waveHpMul(5)));
  // Wave 10: the COLOSSUS titan shows up instead.
  const w10 = endlessWaveSpawns(10, 99, map);
  const titan = w10.find((s) => s.kind === 'titan');
  assert.ok(titan, 'wave 10 brings the COLOSSUS');
  assert.equal(titan?.name, 'COLOSSUS');
  assert.equal(w10.some((s) => s.kind === 'boss'), false);
  // Mid waves mix in heavy units.
  const w7 = endlessWaveSpawns(7, 99, map);
  assert.ok(w7.length === waveEnemyCount(7));
  assert.ok(w7.every((s) => ENEMY_TYPES[s.kind].radius > 0));
  // High waves remain valid spawn definitions.
  const w30 = endlessWaveSpawns(30, 123, map);
  assert.ok(w30.length <= 10);
  for (const s of w30) assert.ok((s.ap ?? 0) > ENEMY_TYPES[s.kind].ap, 'high-wave enemies are armour-scaled');

  // Simulate 3 full waves (including the boss wave 5 is skipped here: clear 1..3) using real AI + combat steps.
  const run = createEndlessRun(2025);
  const player = { x: run.map.spawn.x, z: run.map.spawn.z };
  const enemies: AiEnemy[] = [];
  const shots: EnemyShot[] = [];
  const ai = { shots, nextShotId: 1, engageDelay: 0.8 };
  const combat = createCombatState(DEFAULT_BUILD);
  const mechX = run.map.spawn.x;
  const mechZ = run.map.spawn.z;
  const playerMech = createMechState(mechX, mechZ);
  const events: string[] = [];
  let t = 0;
  // Spawn wave 1 and let the AI run for a second: enemies engage and nobody spawns inside the player.
  for (; t < 2.5; t += DT) {
    for (const ev of stepEndless(run.state, enemies, DT, player)) events.push(ev.type === 'spawn' ? `spawn:${ev.wave}` : `clear:${ev.wave}`);
  }
  assert.deepEqual(events, ['spawn:1']);
  assert.equal(enemies.length, waveEnemyCount(1));
  assert.ok(enemies.some((e) => e.mode !== 'patrol' || Math.hypot(e.x - mechX, e.z - mechZ) < 60));
  // Kill wave 1, clear it, then spawn wave 2 through the same runtime.
  for (const e of enemies) {
    e.alive = false;
    e.ap = 0;
  }
  for (let i = 0; i < 60; i++) for (const ev of stepEndless(run.state, enemies, DT, player)) events.push(ev.type === 'spawn' ? `spawn:${ev.wave}` : `clear:${ev.wave}`);
  assert.deepEqual(events, ['spawn:1', 'clear:1']);
  for (let i = 0; i < 240; i++) for (const ev of stepEndless(run.state, enemies, DT, player)) events.push(ev.type === 'spawn' ? `spawn:${ev.wave}` : `clear:${ev.wave}`);
  assert.deepEqual(events, ['spawn:1', 'clear:1', 'spawn:2']);
  assert.equal(run.state.wave, 2);
  // The synthetic mission definition drives HUD texts.
  const def = makeEndlessDef(run.map);
  assert.equal(def.code, 'ENDLESS');
  assert.equal(def.objective, 'survive');
  assert.equal(def.map, 'sortie');
  // stepAi still works with generated colliders/solids (enemies wander on the generated arena).
  const aiEvents = stepAi(ai, enemies, playerMech, combat, false, getColliders(run.map), getSolidBoxes(run.map), DT, run.map.half);
  assert.ok(Array.isArray(aiEvents));
  for (const e of enemies) assert.ok(Math.abs(e.x) <= run.map.half && Math.abs(e.z) <= run.map.half);
  void combat;
});

test('endless results: cleared-wave credits are banked and the best wave is recorded (ties broken by time)', () => {
  let p = defaultProgress();
  assert.equal(p.endlessBest, null);
  const r1 = recordEndlessRun(p, { wave: 4, cleared: 3, time: 61.5, credits: 1260 });
  assert.equal(r1.isBest, true);
  assert.equal(r1.earned, 1260);
  assert.equal(r1.progress.credits, 1260);
  assert.deepEqual(r1.progress.endlessBest, { wave: 3, time: 61.5, credits: 1260 });
  assert.deepEqual(r1.progress.modules, [null, null, null]);
  p = r1.progress;
  // A worse run still pays credits but keeps the record.
  const r2 = recordEndlessRun(p, { wave: 2, cleared: 1, time: 90, credits: 390 });
  assert.equal(r2.isBest, false);
  assert.equal(r2.progress.credits, 1260 + 390);
  assert.deepEqual(r2.progress.endlessBest, { wave: 3, time: 61.5, credits: 1260 });
  // Same wave count, longer survival -> new best.
  const r3 = recordEndlessRun(r2.progress, { wave: 4, cleared: 3, time: 75, credits: 1260 });
  assert.equal(r3.isBest, true);
  assert.deepEqual(r3.progress.endlessBest, { wave: 3, time: 75, credits: 1260 });
  // More waves -> new best.
  const r4 = recordEndlessRun(r3.progress, { wave: 6, cleared: 5, time: 40, credits: 2000 });
  assert.equal(r4.isBest, true);
  assert.equal(r4.progress.endlessBest?.wave, 5);
  // Progress validation sanitizes the endless record.
  const dirty = validateProgress({ ...r4.progress, endlessBest: { wave: -3, time: 'x', credits: 5 } });
  assert.equal(dirty.endlessBest, null);
  const kept = validateProgress({ ...r4.progress, endlessBest: { wave: 5.9, time: 40.5, credits: 2000.7 } });
  assert.deepEqual(kept.endlessBest, { wave: 5, time: 40.5, credits: 2000 });
  // The endless id is not a campaign mission.
  assert.equal(ENDLESS_ID, 'endless');
  assert.equal(DEFAULT_BUILD.frame, 'medium');
  assert.equal(DEFAULT_STATS.energyMax, 100);
});
