import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLADES,
  DEFAULT_BUILD,
  FRAMES,
  RIFLES,
  SHOULDERS,
  cycleBuild,
  getFrameStats,
  loadBuild,
  resolveLoadout,
  saveBuild,
  validateBuild,
} from '../src/sim/build.ts';
import type { Build } from '../src/sim/build.ts';
import { DEFAULT_STATS } from '../src/sim/mech.ts';
import { COMBAT, createCombatState, stepCombat } from '../src/sim/combat.ts';
import type { CombatContext, EnemyTarget } from '../src/sim/combat.ts';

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

function enemy(id: number, x: number, z: number): EnemyTarget {
  return { id, x, y: 0, z, radius: 1.9, height: 4.2, ap: 1000, maxAp: 1000, alive: true, respawnTimer: 0 };
}

function run(
  state: ReturnType<typeof createCombatState>,
  enemies: EnemyTarget[],
  c: Partial<CombatContext>,
  seconds: number,
): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) stepCombat(state, ctx(c), enemies, DT);
}

test('frames trade armour for mobility', () => {
  const light = getFrameStats('light');
  const medium = getFrameStats('medium');
  const heavy = getFrameStats('heavy');
  assert.deepEqual(medium, DEFAULT_STATS);
  assert.ok(light.maxSpeed > medium.maxSpeed && medium.maxSpeed > heavy.maxSpeed);
  assert.ok(light.boostSpeed > medium.boostSpeed && medium.boostSpeed > heavy.boostSpeed);
  assert.ok(light.turnRate > medium.turnRate && medium.turnRate > heavy.turnRate);
  assert.ok(FRAMES.light.ap < FRAMES.medium.ap && FRAMES.medium.ap < FRAMES.heavy.ap);
  // No frame may break the shared defaults it does not override.
  assert.equal(heavy.radius, DEFAULT_STATS.radius);
  assert.equal(light.energyMax, DEFAULT_STATS.energyMax);
});

test('cycleBuild wraps every slot in both directions without mutating the input', () => {
  const base: Build = { ...DEFAULT_BUILD };
  const frameFwd = cycleBuild(base, 'frame', 1);
  assert.equal(frameFwd.frame, 'heavy');
  const frameFwd2 = cycleBuild(frameFwd, 'frame', 1);
  assert.equal(frameFwd2.frame, 'vanguard');
  assert.equal(cycleBuild(frameFwd2, 'frame', 1).frame, 'light');
  assert.equal(cycleBuild(base, 'frame', -1).frame, 'light');
  assert.equal(cycleBuild(base, 'right', 1).right, 'gatling');
  const right2 = cycleBuild(cycleBuild(base, 'right', 1), 'right', 1);
  assert.equal(right2.right, 'laser');
  assert.equal(cycleBuild(right2, 'right', 1).right, 'railgun');
  assert.equal(cycleBuild(right2, 'right', -1).right, 'gatling');
  assert.equal(cycleBuild(base, 'right', -1).right, 'railgun');
  assert.equal(cycleBuild(base, 'blade', 1).blade, 'greatblade');
  assert.equal(cycleBuild(cycleBuild(base, 'blade', 1), 'blade', 1).blade, 'phaseblade');
  assert.equal(cycleBuild(base, 'blade', -1).blade, 'phaseblade');
  assert.equal(cycleBuild(base, 'shoulder', 1).shoulder, 'swarm');
  assert.equal(cycleBuild(cycleBuild(base, 'shoulder', 1), 'shoulder', 1).shoulder, 'siege');
  assert.equal(cycleBuild(base, 'shoulder', -1).shoulder, 'siege');
  assert.equal(cycleBuild(base, 'paint', 1).paint, 'crimson');
  assert.equal(cycleBuild(base, 'paint', -1).paint, 'desert');
  assert.equal(cycleBuild(cycleBuild(cycleBuild(cycleBuild(base, 'paint', 1), 'paint', 1), 'paint', 1), 'paint', 1).paint, 'olive');
  assert.deepEqual(base, DEFAULT_BUILD);
});

test('resolveLoadout returns the selected parts', () => {
  const build: Build = { frame: 'heavy', right: 'laser', blade: 'greatblade', shoulder: 'swarm', paint: 'desert' };
  const l = resolveLoadout(build);
  assert.equal(l.frame, FRAMES.heavy);
  assert.equal(l.rifle, RIFLES.laser);
  assert.equal(l.blade, BLADES.greatblade);
  assert.equal(l.missile, SHOULDERS.swarm);
});

test('default build matches the baseline combat state', () => {
  const s = createCombatState();
  assert.equal(s.ap, FRAMES.medium.ap);
  assert.equal(s.maxAp, FRAMES.medium.ap);
  assert.equal(s.rifleAmmo, COMBAT.rifle.mag);
  assert.equal(s.missileAmmo, COMBAT.missile.mag);
  assert.equal(s.loadout.rifle, RIFLES.rifle);
});

test('build parts drive AP, ammunition and weapon damage in combat', () => {
  // Heavy + laser rifle: heavy AP, 24 laser rounds, 110 damage per locked shot.
  const heavyLaser = createCombatState({ ...DEFAULT_BUILD, frame: 'heavy', right: 'laser' });
  assert.equal(heavyLaser.ap, FRAMES.heavy.ap);
  assert.equal(heavyLaser.rifleAmmo, RIFLES.laser.mag);
  assert.equal(heavyLaser.missileAmmo, SHOULDERS.pod.mag);
  const enemies = [enemy(1, 0, -20)];
  heavyLaser.lockId = 1;
  run(heavyLaser, enemies, { fire: true }, 0.1);
  assert.equal(enemies[0].ap, 1000 - RIFLES.laser.damage);
  assert.equal(heavyLaser.rifleAmmo, RIFLES.laser.mag - 1);
  // Next laser shot only comes after the longer cooldown.
  run(heavyLaser, enemies, { fire: true }, 0.2);
  assert.equal(enemies[0].ap, 1000 - RIFLES.laser.damage);
  run(heavyLaser, enemies, { fire: true }, 0.25);
  assert.equal(enemies[0].ap, 1000 - 2 * RIFLES.laser.damage);

  // Gatling: big magazine, faster cadence.
  const gatling = createCombatState({ ...DEFAULT_BUILD, frame: 'light', right: 'gatling' });
  assert.equal(gatling.ap, FRAMES.light.ap);
  assert.equal(gatling.rifleAmmo, RIFLES.gatling.mag);
  const e2 = [enemy(1, 0, -15)];
  gatling.lockId = 1;
  run(gatling, e2, { fire: true }, 1);
  assert.ok(gatling.rifleAmmo <= RIFLES.gatling.mag - 15, `ammo=${gatling.rifleAmmo}`);
  assert.ok(e2[0].ap < 1000 - 15 * RIFLES.gatling.damage + 1, `ap=${e2[0].ap}`);

  // Great blade: 700 per swing.
  const great = createCombatState({ ...DEFAULT_BUILD, blade: 'greatblade' });
  const e3 = [enemy(1, 0, -2)];
  run(great, e3, { blade: true }, 0.3);
  assert.equal(e3[0].ap, 1000 - BLADES.greatblade.damage);

  // Swarm: rapid micro-missiles from the bigger magazine, 85 per direct hit.
  const swarm = createCombatState({ ...DEFAULT_BUILD, shoulder: 'swarm' });
  assert.equal(swarm.missileAmmo, SHOULDERS.swarm.mag);
  const e4 = [enemy(1, 0, -15)];
  swarm.lockId = 1;
  run(swarm, e4, { missiles: true }, 1.2);
  assert.ok(swarm.missileAmmo <= SHOULDERS.swarm.mag - 2, `ammo=${swarm.missileAmmo}`);
  assert.ok(e4[0].ap < 1000, `ap=${e4[0].ap}`);
  assert.equal((1000 - e4[0].ap) % SHOULDERS.swarm.damage, 0, 'damage should come in 85-point swarm hits');
});

test('validateBuild sanitizes corrupt storage and fills missing slots', () => {
  assert.deepEqual(validateBuild(null), DEFAULT_BUILD);
  assert.deepEqual(validateBuild({ frame: 'hover', right: 42 }), DEFAULT_BUILD);
  assert.deepEqual(validateBuild({ frame: 'heavy', right: 'laser' }), {
    frame: 'heavy',
    right: 'laser',
    blade: 'blade',
    shoulder: 'pod',
    paint: 'olive',
    head: 'std',
    core: 'std',
    arms: 'std',
    legs: 'std',
  });
  const full: Build = { frame: 'light', right: 'gatling', blade: 'greatblade', shoulder: 'swarm', paint: 'desert' };
  assert.deepEqual(validateBuild(full), { ...DEFAULT_BUILD, ...full });
  assert.equal(validateBuild({ paint: 'camouflage' }).paint, 'olive');
});

test('loadBuild / saveBuild are safe without localStorage', () => {
  assert.deepEqual(loadBuild(), DEFAULT_BUILD);
  saveBuild({ frame: 'heavy', right: 'laser', blade: 'greatblade', shoulder: 'swarm', paint: 'olive' });
});
