// Endless survival sortie: a procedurally generated arena plus an endless stream of escalating waves.
// Pure logic (no DOM / Three.js): the game loop feeds dt and the player position, and consumes events.

import { ENEMY_TYPES, createEnemy } from './ai.ts';
import type { AiEnemy, EnemyKind } from './ai.ts';
import { resolveSpawnPoint } from './missions.ts';
import type { EnemySpawnDef, MissionDef, MissionId, Progress, SpawnAvoid } from './missions.ts';
import type { ArenaBoxDef, ArenaThemeId, CylinderDef, MapDef, OverheadDef, WeatherId } from './arena.ts';

export const ENDLESS_ID = 'endless' as const;
export type SortieId = MissionId | typeof ENDLESS_ID;

/** Seconds before the next wave drops in (after the previous one is cleared). */
export const ENDLESS_INTERMISSION = 3.0;
/** Delay before wave 1 of a fresh sortie. */
export const ENDLESS_FIRST_DELAY = 1.2;
/** Minimum distance between a freshly spawned wave enemy and the player. */
export const ENDLESS_SPAWN_CLEARANCE = 15;

/** Small deterministic PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SORTIE_NAMES = [
  'SECTOR K-7',
  'DRIFT YARD',
  'ASH BASIN',
  'RELAY 12',
  'DUST BOWL',
  'COLD STACK',
  'FOUNDRY 9',
  'SCRAP RING',
  'TALUS DEPOT',
  'VOID WORKS',
];
const BUILDING_COLORS = [0x47556c, 0x4d5870, 0x505f78, 0x3e4b63, 0x55657d];
const CONTAINER_COLORS = [0x8a4b3a, 0x3f6170, 0x6b6f4a, 0x7a5a3c];
const STRUCT_COLORS = [0x4d5870, 0x4a5870, 0x3e4b63, 0x3d4759, 0x4b5a73];
const ROCK_COLORS = [0x6b564c, 0x5d4c46, 0x7a6357, 0x54453f];

const WEATHER_POOL: Record<ArenaThemeId, WeatherId[]> = {
  day: ['clear', 'clear', 'snow', 'dust'],
  dusk: ['clear', 'dust', 'embers'],
  night: ['rain', 'rain', 'snow', 'embers', 'clear'],
};

/**
 * Procedurally generate an endless-sortie arena from a seed: 80-124 m square, random theme/weather,
 * buildings, container stacks, walls, round structures/rocks and overheads (canopies, bridges, pipes).
 * The insertion lane around the player spawn (south side) is always kept clear.
 */
export function generateSortieMap(seed: number): MapDef {
  const rnd = mulberry32(((seed >>> 0) ^ 0x9e3779b9) >>> 0);
  const pick = <T>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const half = 40 + Math.floor(rnd() * 23); // 40..62 (80..124 m)
  const theme = pick<ArenaThemeId>(['day', 'dusk', 'night']);
  const weather = pick(WEATHER_POOL[theme]);
  const wallHeight = 7 + Math.floor(rnd() * 3);
  const spawn = { x: (Math.floor(rnd() * 3) - 1) * 4, z: half - 10, yaw: 0 };
  const name = `${pick(SORTIE_NAMES)}-${String(Math.floor(rnd() * 90) + 10)}`;
  const obstacles: ArenaBoxDef[] = [];
  const cylinders: CylinderDef[] = [];
  const overheads: OverheadDef[] = [];

  // Keep the insertion lane (behind/around the player spawn) free of solid obstacles.
  const zone = { x0: spawn.x - 9, x1: spawn.x + 9, z0: spawn.z - 10, z1: half + 2 };
  const rectFits = (x: number, z: number, w: number, d: number, margin: number): boolean => {
    if (Math.abs(x) + w / 2 > half - 3 || Math.abs(z) + d / 2 > half - 3) return false;
    const x0 = x - w / 2 - margin;
    const x1 = x + w / 2 + margin;
    const z0 = z - d / 2 - margin;
    const z1 = z + d / 2 + margin;
    if (x1 > zone.x0 && x0 < zone.x1 && z1 > zone.z0 && z0 < zone.z1) return false;
    for (const o of obstacles) {
      if (x1 > o.x - o.w / 2 && x0 < o.x + o.w / 2 && z1 > o.z - o.d / 2 && z0 < o.z + o.d / 2) return false;
    }
    for (const c of cylinders) {
      const cx = Math.max(x0, Math.min(c.x, x1));
      const cz = Math.max(z0, Math.min(c.z, z1));
      if (Math.hypot(c.x - cx, c.z - cz) < c.r) return false;
    }
    return true;
  };
  const circleFits = (x: number, z: number, r: number, margin: number): boolean => {
    if (Math.hypot(x, z) > half - 3 - r) return false;
    if (x + r + margin > zone.x0 && x - r - margin < zone.x1 && z + r + margin > zone.z0 && z - r - margin < zone.z1) return false;
    for (const o of obstacles) {
      const cx = Math.max(o.x - o.w / 2, Math.min(x, o.x + o.w / 2));
      const cz = Math.max(o.z - o.d / 2, Math.min(z, o.z + o.d / 2));
      if (Math.hypot(x - cx, z - cz) < r + margin) return false;
    }
    for (const c of cylinders) {
      if (Math.hypot(x - c.x, z - c.z) < r + c.r + margin) return false;
    }
    return true;
  };
  const placeRect = (w: number, d: number, tries: number, cb: (x: number, z: number) => void): void => {
    for (let t = 0; t < tries; t++) {
      const x = (rnd() * 2 - 1) * (half - 6);
      const z = (rnd() * 2 - 1) * (half - 6);
      if (rectFits(x, z, w, d, 2.2)) {
        cb(x, z);
        return;
      }
    }
  };

  // Buildings (first one gets a lit canopy brim overhead).
  let buildingOne: { x: number; z: number; w: number; d: number; h: number } | null = null;
  const bCount = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < bCount; i++) {
    const w = 10 + Math.round(rnd() * 6);
    const d = 8 + Math.round(rnd() * 4);
    const h = 4.6 + rnd() * 1.8;
    placeRect(w, d, 24, (x, z) => {
      obstacles.push({ x, z, w, d, h, color: pick(BUILDING_COLORS), style: 'building' });
      if (!buildingOne) buildingOne = { x, z, w, d, h };
    });
  }
  // Container stacks.
  const cCount = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < cCount; i++) {
    const horiz = rnd() < 0.5;
    const w = horiz ? 10 + Math.round(rnd() * 3) : 4;
    const d = horiz ? 4 : 10 + Math.round(rnd() * 3);
    placeRect(w, d, 20, (x, z) => obstacles.push({ x, z, w, d, h: 3.2, color: pick(CONTAINER_COLORS), style: 'container' }));
  }
  // Low walls.
  const wCount = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < wCount; i++) {
    const horiz = rnd() < 0.5;
    const len = 8 + Math.round(rnd() * 4);
    const w = horiz ? len : 2.2;
    const d = horiz ? 2.2 : len;
    placeRect(w, d, 16, (x, z) => obstacles.push({ x, z, w, d, h: 2.4 + rnd() * 0.6, color: 0x47536b, style: 'wall' }));
  }
  // Round structures and rock formations.
  const cyCount = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < cyCount; i++) {
    const roll = rnd();
    const rock = roll < 0.28;
    const r = rock ? 1.8 + rnd() * 2.8 : roll < 0.55 ? 0.7 + rnd() * 0.7 : 2.2 + rnd() * 2.6;
    const h = rock ? 3 + rnd() * 4.5 : r < 1.6 ? 4.5 + rnd() * 3 : 6 + rnd() * 5;
    for (let t = 0; t < 24; t++) {
      const x = (rnd() * 2 - 1) * (half - 4);
      const z = (rnd() * 2 - 1) * (half - 4);
      if (circleFits(x, z, r, 2.0)) {
        cylinders.push({ x, z, r, h, color: pick(rock ? ROCK_COLORS : STRUCT_COLORS), bands: !rock });
        break;
      }
    }
  }
  // Overheads: canopy brim on the first building, an industrial pipe and sometimes a lit gantry.
  if (buildingOne) {
    const b: { x: number; z: number; w: number; d: number; h: number } = buildingOne;
    overheads.push({ x: b.x, z: b.z, w: b.w + 1.8, d: b.d + 1.8, y: b.h + 0.12, h: 0.8, color: 0x2c3a50, shape: 'slab', lit: true });
  }
  if (rnd() < 0.85) {
    const alongZ = rnd() < 0.5;
    const len = 18 + Math.round(rnd() * 10);
    overheads.push({
      x: (rnd() * 2 - 1) * (half - 9),
      z: (rnd() * 2 - 1) * (half - 9),
      w: alongZ ? 1.2 : len,
      d: alongZ ? len : 1.2,
      y: 4.6 + rnd() * 1.2,
      h: 1.0,
      color: 0x4a5870,
      shape: 'pipe',
    });
  }
  if (rnd() < 0.6) {
    overheads.push({
      x: (rnd() * 2 - 1) * (half - 10),
      z: (rnd() * 2 - 1) * (half - 10),
      w: 10 + Math.round(rnd() * 4),
      d: 2.4,
      y: 4.8 + rnd() * 0.8,
      h: 0.8,
      color: 0x2c3a50,
      shape: 'slab',
      lit: true,
    });
  }

  return { id: 'sortie', name, kind: 'SORTIE', half, wallHeight, theme, weather, spawn, obstacles, cylinders, overheads };
}

// ---------------------------------------------------------------------------
// Wave generation
// ---------------------------------------------------------------------------

/** Enemies per wave: 3 at wave 1, +1 roughly every wave, capped at 10 for performance. */
export function waveEnemyCount(wave: number): number {
  return Math.min(10, 3 + Math.floor(wave * 0.9));
}

/** Enemy AP scaling per wave. */
export function waveHpMul(wave: number): number {
  return 1 + 0.07 * Math.max(0, wave - 1);
}

/** Credits banked for clearing a wave. */
export function waveCredits(wave: number): number {
  return 300 + 90 * wave;
}

/** Deterministic wave composition (count, kinds, AP scaling, boss every 5th wave, COLOSSUS every 10th). */
export function endlessWaveSpawns(wave: number, seed: number, map: MapDef): EnemySpawnDef[] {
  const rnd = mulberry32(((seed >>> 0) ^ Math.imul(wave, 2654435761)) >>> 0);
  const spawns: EnemySpawnDef[] = [];
  const hpMul = waveHpMul(wave);
  const count = waveEnemyCount(wave);

  const add = (kind: EnemyKind, opts: { name?: string; apMul?: number } = {}): void => {
    const ang = rnd() * Math.PI * 2;
    const rad = map.half * (0.38 + rnd() * 0.3);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const wp2 = { x: (rnd() * 2 - 1) * map.half * 0.5, z: (rnd() * 2 - 1) * map.half * 0.45 };
    const ap = Math.max(1, Math.round(ENEMY_TYPES[kind].ap * hpMul * (opts.apMul ?? 1)));
    const def: EnemySpawnDef = { kind, x, z, ap, waypoints: [{ x, z }, wp2] };
    if (opts.name) def.name = opts.name;
    spawns.push(def);
  };

  let regular = count;
  if (wave % 5 === 0) {
    regular -= 1;
    if (wave % 10 === 0) add('titan', { name: 'COLOSSUS' });
    else add('boss', { name: 'ACE' });
  }
  for (let i = 0; i < regular; i++) {
    const roll = rnd();
    let kind: EnemyKind;
    if (wave <= 1) {
      kind = roll < 0.4 ? 'shooter' : roll < 0.75 ? 'rusher' : 'drone';
    } else if (wave === 2) {
      kind = roll < 0.3 ? 'shooter' : roll < 0.55 ? 'rusher' : roll < 0.78 ? 'drone' : 'sniper';
    } else {
      kind =
        roll < 0.22 ? 'shooter' : roll < 0.42 ? 'rusher' : roll < 0.58 ? 'drone' : roll < 0.72 ? 'sniper' : roll < 0.86 ? 'heavy' : 'turret';
    }
    add(kind);
  }
  return spawns;
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

export interface EndlessState {
  seed: number;
  map: MapDef;
  /** Current wave number (0 before wave 1 drops in). */
  wave: number;
  waveActive: boolean;
  /** Waves fully cleared so far. */
  clearedWaves: number;
  /** Seconds until the next wave when no wave is active. */
  intermission: number;
  totalTime: number;
  nextEnemyId: number;
  /** Credits banked for cleared waves (paid out when the sortie ends). */
  credits: number;
}

export type EndlessEvent =
  | { type: 'spawn'; wave: number; enemies: AiEnemy[] }
  | { type: 'waveClear'; wave: number; credits: number };

export function createEndlessRun(seed: number): { state: EndlessState; map: MapDef } {
  const map = generateSortieMap(seed);
  const state: EndlessState = {
    seed: seed >>> 0,
    map,
    wave: 0,
    waveActive: false,
    clearedWaves: 0,
    intermission: ENDLESS_FIRST_DELAY,
    totalTime: 0,
    nextEnemyId: 1,
    credits: 0,
  };
  return { state, map };
}

/**
 * Advance the endless run: spawn the next wave when the intermission ends, or score the current wave
 * once every hostile is down and schedule the next one. Call once per fixed tick.
 */
export function stepEndless(state: EndlessState, enemies: AiEnemy[], dt: number, player?: SpawnAvoid): EndlessEvent[] {
  const events: EndlessEvent[] = [];
  if (dt > 0) state.totalTime += dt;
  if (!state.waveActive) {
    state.intermission -= dt;
    if (state.intermission <= 0) {
      state.wave += 1;
      state.waveActive = true;
      const spawned: AiEnemy[] = [];
      for (const s of endlessWaveSpawns(state.wave, state.seed, state.map)) {
        const r = ENEMY_TYPES[s.kind].radius;
        const pt = resolveSpawnPoint(state.map, s.x, s.z, r, player, ENDLESS_SPAWN_CLEARANCE);
        const e = createEnemy(s.kind, state.nextEnemyId++, pt.x, pt.z, s.waypoints ?? [{ x: pt.x, z: pt.z }], {
          name: s.name,
          ap: s.ap,
        });
        e.yaw = Math.atan2(e.x - state.map.spawn.x, state.map.spawn.z - e.z);
        enemies.push(e);
        spawned.push(e);
      }
      events.push({ type: 'spawn', wave: state.wave, enemies: spawned });
    }
  } else if (enemies.every((e) => !e.alive)) {
    state.waveActive = false;
    state.clearedWaves = state.wave;
    const credits = waveCredits(state.wave);
    state.credits += credits;
    state.intermission = ENDLESS_INTERMISSION;
    events.push({ type: 'waveClear', wave: state.wave, credits });
  }
  return events;
}

/** Synthetic mission definition used for HUD/lock texts while an endless sortie runs. */
export function makeEndlessDef(map: MapDef): MissionDef {
  return {
    id: 'endless' as MissionId,
    code: 'ENDLESS',
    name: 'POLYGON SURVIVAL',
    objective: 'survive',
    brief: 'SURVIVE THE ENDLESS SORTIE',
    intel: 'Random arenas, endless waves, escalating firepower. Credits bank for every wave you clear.',
    map: map.id,
    waves: [],
    engageDelay: 0.8,
    reward: 0,
    parTime: 1,
    parAp: 1,
    theme: map.theme,
    unlockAfter: null,
  };
}

export interface EndlessRunResult {
  /** Wave reached when the run ended. */
  wave: number;
  /** Waves fully cleared. */
  cleared: number;
  time: number;
  credits: number;
}

export interface EndlessOutcome {
  progress: Progress;
  isBest: boolean;
  earned: number;
}

/** Bank the credits of a finished endless run and update the personal best (waves cleared, then time). */
export function recordEndlessRun(progress: Progress, result: EndlessRunResult): EndlessOutcome {
  const earned = Math.max(0, Math.round(result.credits));
  const cleared = Math.max(0, Math.floor(result.cleared));
  const prev = progress.endlessBest;
  const isBest = !prev || cleared > prev.wave || (cleared === prev.wave && result.time > prev.time);
  const updated: Progress = {
    ...progress,
    credits: progress.credits + earned,
    owned: [...progress.owned],
    modules: [...progress.modules],
    endlessBest: isBest ? { wave: cleared, time: result.time, credits: earned } : prev,
  };
  return { progress: updated, isBest, earned };
}
