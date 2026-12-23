// Mission definitions, objective runtime, S/A/B/C rating, credits and meta-progression.
// Pure logic (no DOM / Three.js): the game loop feeds in enemies and dt, and consumes events.

import { createEnemy, ENEMY_TYPES } from './ai.ts';
import type { AiEnemy, EnemyKind } from './ai.ts';
import { getMap } from './arena.ts';
import type { ArenaThemeId, MapDef, MapId } from './arena.ts';
import { isShopItemId } from './shop.ts';
import type { ShopItemId } from './shop.ts';
import { emptyModules, sanitizeModules } from './modules.ts';
import type { ModuleId } from './modules.ts';

export type ObjectiveKind = 'eliminate' | 'assassinate' | 'survive' | 'demolition';
export type MissionId =
  | 'op01'
  | 'op02'
  | 'op03'
  | 'op04'
  | 'op05'
  | 'op06'
  | 'op07'
  | 'op08'
  | 'op09'
  | 'op10';
export type Rank = 'S' | 'A' | 'B' | 'C';

export interface SpawnPoint {
  x: number;
  z: number;
}

export interface EnemySpawnDef {
  kind: EnemyKind;
  x: number;
  z: number;
  name?: string;
  ap?: number;
  /** 'target' = assassination objective, 'generator' = demolition objective. */
  role?: 'target' | 'generator';
  waypoints?: SpawnPoint[];
}

export interface WaveDef {
  /** Mission time (seconds) at which the wave enters the arena. */
  at: number;
  spawns: EnemySpawnDef[];
}

export interface MissionDef {
  id: MissionId;
  code: string;
  name: string;
  objective: ObjectiveKind;
  /** One-line objective shown in the hangar and on the HUD. */
  brief: string;
  intel: string;
  /** Arena this mission takes place in (see MAPS in arena.ts). */
  map: MapId;
  waves: WaveDef[];
  /** Survive objective: stay alive for this many seconds. */
  surviveTime?: number;
  /** Optional failure timer for any objective (seconds). */
  timeLimit?: number;
  /** Grace period before patrols start spotting the player. */
  engageDelay?: number;
  /** Base credit payout at rank B. */
  reward: number;
  /** Par time (seconds) for rank S; longer times drop the rank. */
  parTime: number;
  /** Fraction of AP that must remain for rank S. */
  parAp: number;
  theme: ArenaThemeId;
  unlockAfter: MissionId | null;
}

function wp(...pts: Array<[number, number]>): SpawnPoint[] {
  return pts.map(([x, z]) => ({ x, z }));
}

function sp(
  kind: EnemyKind,
  x: number,
  z: number,
  waypoints?: SpawnPoint[],
  extra: Partial<Pick<EnemySpawnDef, 'name' | 'ap' | 'role'>> = {},
): EnemySpawnDef {
  const out: EnemySpawnDef = { kind, x, z, ...extra };
  if (waypoints && waypoints.length > 0) out.waypoints = waypoints;
  return out;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'op01',
    code: 'OP-01',
    name: 'TRAINING GROUND',
    objective: 'eliminate',
    map: 'training',
    brief: 'DESTROY ALL HOSTILES',
    intel: 'Five light hostiles in two waves on a quiet proving ground. Warm up the frame, the boost and the lock-on.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('shooter', -10, -20, wp([-10, -20], [-16, -12], [-10, -20])),
          sp('shooter', 10, -20, wp([10, -20], [16, -12], [10, -20])),
          sp('rusher', 18, 2, wp([18, 2], [12, 6], [18, 2])),
        ],
      },
      {
        at: 22,
        spawns: [
          sp('shooter', 0, -21, wp([0, -21], [8, -18], [0, -21])),
          sp('rusher', -18, 2, wp([-18, 2], [-12, 6], [-18, 2])),
        ],
      },
    ],
    engageDelay: 1.5,
    reward: 2500,
    parTime: 75,
    parAp: 0.6,
    theme: 'day',
    unlockAfter: null,
  },
  {
    id: 'op02',
    code: 'OP-02',
    name: 'INTERCEPT',
    objective: 'eliminate',
    map: 'yard',
    brief: 'DESTROY ALL HOSTILES',
    intel: 'A full patrol lance holds Kestrel Yard, with a second column inbound. Break them apart before they regroup.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('shooter', -9, -27, wp([-9, -27], [-16, -25], [-22, -18], [-16, -25])),
          sp('shooter', 10, -28, wp([10, -28], [20, -25], [23, -11], [20, -25])),
          sp('rusher', 25, 12, wp([25, 12], [20, 21], [8, 24], [20, 21])),
          sp('heavy', -25, -6, wp([-25, -6], [-24, -16], [-12, -25], [-24, -16])),
          sp('shooter', -28, 22, wp([-28, 22], [-24, 12], [-28, 22])),
        ],
      },
      {
        at: 35,
        spawns: [
          sp('rusher', 27, 24, wp([27, 24], [14, 26], [27, 24])),
          sp('heavy', 0, -28, wp([0, -28], [12, -25], [0, -28])),
        ],
      },
    ],
    engageDelay: 2,
    reward: 6000,
    parTime: 150,
    parAp: 0.5,
    theme: 'day',
    unlockAfter: 'op01',
  },
  {
    id: 'op03',
    code: 'OP-03',
    name: 'HOLD THE LINE',
    objective: 'survive',
    map: 'fortress',
    brief: 'SURVIVE 75 SECONDS',
    intel: 'Reinforcements drop into Iron Fortress in five waves. Stay alive for 75 seconds — kills are optional.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('shooter', -30, -30, wp([-30, -30], [-22, -28], [-30, -30])),
          sp('shooter', 30, -30, wp([30, -30], [22, -28], [30, -30])),
          sp('rusher', 34, 4, wp([34, 4], [24, 10], [34, 4])),
          sp('rusher', -34, 4, wp([-34, 4], [-24, 10], [-34, 4])),
        ],
      },
      {
        at: 15,
        spawns: [
          sp('rusher', -12, -38, wp([-12, -38], [-16, -30], [-12, -38])),
          sp('shooter', -12, 16, wp([-12, 16], [-4, 24], [-12, 16])),
          sp('shooter', 12, 16, wp([12, 16], [4, 24], [12, 16])),
        ],
      },
      {
        at: 28,
        spawns: [
          sp('heavy', -36, -24, wp([-36, -24], [-20, -32], [-36, -24])),
          sp('drone', 36, -20, wp([36, -20], [20, -28], [36, -20])),
          sp('rusher', 36, 24, wp([36, 24], [20, 28], [36, 24])),
        ],
      },
      {
        at: 42,
        spawns: [
          sp('shooter', 0, -38, wp([0, -38], [6, -30], [0, -38])),
          sp('shooter', -34, -6, wp([-34, -6], [-30, -22], [-34, -6])),
          sp('heavy', 32, -6, wp([32, -6], [24, -22], [32, -6])),
          sp('sniper', 0, -42, wp([0, -42], [8, -40], [0, -42])),
        ],
      },
      {
        at: 56,
        spawns: [
          sp('rusher', -36, 26, wp([-36, 26], [-28, 34], [-36, 26])),
          sp('drone', 0, -6, wp([0, -6], [14, -6], [0, -6])),
          sp('shooter', 26, -32, wp([26, -32], [26, -24], [26, -32])),
        ],
      },
    ],
    surviveTime: 75,
    engageDelay: 1.2,
    reward: 9000,
    parTime: 80,
    parAp: 0.7,
    theme: 'dusk',
    unlockAfter: 'op02',
  },
  {
    id: 'op04',
    code: 'OP-04',
    name: 'BLACKOUT',
    objective: 'demolition',
    map: 'reactor',
    brief: 'DESTROY 4 GENERATORS BEFORE TIME EXPIRES',
    intel: 'Four reactors power the sector grid at Reactor Row. Collapse them before the countdown ends — guards are expendable.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('generator', -26, -8, undefined, { role: 'generator' }),
          sp('generator', 26, -8, undefined, { role: 'generator' }),
          sp('generator', 0, -24, undefined, { role: 'generator' }),
          sp('generator', -28, 28, undefined, { role: 'generator' }),
          sp('turret', -26, -13),
          sp('turret', 26, -13),
          sp('turret', 0, -11),
          sp('shooter', -14, -34, wp([-14, -34], [-18, -28], [-14, -34])),
          sp('shooter', 14, -34, wp([14, -34], [18, -28], [14, -34])),
          sp('rusher', -30, 20, wp([-30, 20], [-22, 28], [-30, 20])),
          sp('rusher', 30, 20, wp([30, 20], [22, 28], [30, 20])),
        ],
      },
      {
        at: 30,
        spawns: [
          sp('rusher', -24, 32, wp([-24, 32], [-34, 28], [-24, 32])),
          sp('heavy', 28, 30, wp([28, 30], [36, 28], [28, 30])),
          sp('shooter', 0, 20, wp([0, 20], [6, 24], [0, 20])),
        ],
      },
    ],
    timeLimit: 110,
    engageDelay: 1.2,
    reward: 10000,
    parTime: 90,
    parAp: 0.55,
    theme: 'night',
    unlockAfter: 'op03',
  },
  {
    id: 'op05',
    code: 'OP-05',
    name: 'ACE ELIMINATION',
    objective: 'assassinate',
    map: 'canyon',
    brief: 'DESTROY THE ENEMY ACE',
    intel: 'An elite ace and its escort hold Echo Canyon. Escorts do not matter — put the ace down and the lance folds.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('boss', -10, -18, wp([-10, -18], [-28, -8], [-10, -18]), { role: 'target' }),
          sp('shooter', 12, 4, wp([12, 4], [10, -8], [12, 4])),
          sp('shooter', -28, 6, wp([-28, 6], [-30, 12], [-28, 6])),
          sp('rusher', 28, 10, wp([28, 10], [14, 14], [28, 10])),
          sp('sniper', -8, -35, wp([-8, -35], [8, -35], [-8, -35])),
        ],
      },
      {
        at: 35,
        spawns: [
          sp('rusher', 0, -34, wp([0, -34], [0, -31], [0, -34])),
          sp('shooter', 32, -12, wp([32, -12], [28, -24], [32, -12])),
        ],
      },
    ],
    engageDelay: 2,
    reward: 15000,
    parTime: 115,
    parAp: 0.5,
    theme: 'dusk',
    unlockAfter: 'op04',
  },
  {
    id: 'op06',
    code: 'OP-06',
    name: 'BROKEN SKY',
    objective: 'eliminate',
    map: 'harbor',
    brief: 'DESTROY ALL HOSTILES',
    intel: 'WASP drones and marksman snipers screen a heavy column across Broken Sky Port. Watch for the charge glow and break line of sight.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('drone', -14, -28, wp([-14, -28], [-26, -34], [-14, -28])),
          sp('drone', 14, -28, wp([14, -28], [28, -32], [14, -28])),
          sp('sniper', 0, -38, wp([0, -38], [0, -30], [0, -38])),
        ],
      },
      {
        at: 18,
        spawns: [
          sp('shooter', -34, -4, wp([-34, -4], [-32, 4], [-34, -4])),
          sp('shooter', 34, -6, wp([34, -6], [30, -4], [34, -6])),
          sp('rusher', -44, 28, wp([-44, 28], [-32, 32], [-44, 28])),
          sp('rusher', 44, 28, wp([44, 28], [32, 32], [44, 28])),
          sp('drone', 0, -30, wp([0, -30], [12, -32], [0, -30])),
        ],
      },
      {
        at: 36,
        spawns: [
          sp('heavy', -30, -2, wp([-30, -2], [-18, -4], [-30, -2])),
          sp('heavy', 26, -2, wp([26, -2], [16, -2], [26, -2])),
          sp('shooter', 0, 20, wp([0, 20], [-4, 28], [0, 20])),
          sp('sniper', 42, 26, wp([42, 26], [42, 30], [42, 26])),
        ],
      },
      {
        at: 54,
        spawns: [
          sp('rusher', -2, -34, wp([-2, -34], [-8, -30], [-2, -34])),
          sp('rusher', 8, -34, wp([8, -34], [14, -28], [8, -34])),
          sp('drone', -30, -30, wp([-30, -30], [-28, -36], [-30, -30])),
        ],
      },
      {
        at: 70,
        spawns: [
          sp('heavy', 40, 28, wp([40, 28], [30, 32], [40, 28])),
          sp('heavy', -30, 28, wp([-30, 28], [-32, 32], [-30, 28])),
          sp('shooter', 0, -6, wp([0, -6], [4, -2], [0, -6])),
          sp('shooter', 18, 16, wp([18, 16], [24, 20], [18, 16])),
        ],
      },
    ],
    engageDelay: 1.8,
    reward: 25000,
    parTime: 200,
    parAp: 0.5,
    theme: 'night',
    unlockAfter: 'op05',
  },
  {
    id: 'op07',
    code: 'OP-07',
    name: 'FROZEN FRONT',
    objective: 'eliminate',
    map: 'glacier',
    brief: 'DESTROY ALL HOSTILES',
    intel: 'A WASP screen and a heavy column hold Glacier Base across the ice field. Rock spires give cover from both sides — use them.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('drone', -14, -20, wp([-14, -20], [-30, -22], [-14, -20])),
          sp('drone', 14, -20, wp([14, -20], [30, -22], [14, -20])),
          sp('shooter', -8, -2, wp([-8, -2], [-14, -4], [-8, -2])),
          sp('shooter', 10, -4, wp([10, -4], [16, -8], [10, -4])),
          sp('rusher', 40, 20, wp([40, 20], [44, 26], [40, 20])),
          sp('rusher', -40, 22, wp([-40, 22], [-44, 26], [-40, 22])),
        ],
      },
      {
        at: 30,
        spawns: [
          sp('heavy', -30, 4, wp([-30, 4], [-18, 2], [-30, 4])),
          sp('heavy', 28, 2, wp([28, 2], [18, 4], [28, 2])),
          sp('sniper', 0, -22, wp([0, -22], [0, -30], [0, -22])),
          sp('shooter', -48, 10, wp([-48, 10], [-50, 20], [-48, 10])),
          sp('shooter', 48, 12, wp([48, 12], [50, 22], [48, 12])),
        ],
      },
      {
        at: 60,
        spawns: [
          sp('rusher', -14, 34, wp([-14, 34], [-8, 40], [-14, 34])),
          sp('rusher', 14, 36, wp([14, 36], [8, 42], [14, 36])),
          sp('drone', 0, -34, wp([0, -34], [7, -34], [0, -34])),
          sp('shooter', -4, 38, wp([-4, 38], [4, 34], [-4, 38])),
        ],
      },
    ],
    engageDelay: 1.6,
    reward: 28000,
    parTime: 160,
    parAp: 0.5,
    theme: 'day',
    unlockAfter: 'op06',
  },
  {
    id: 'op08',
    code: 'OP-08',
    name: 'GRID BREAKER',
    objective: 'demolition',
    map: 'grid',
    brief: 'DESTROY 5 GENERATORS BEFORE TIME EXPIRES',
    intel: 'Five substation reactors feed the whole sector from The Grid. Four batteries and a relief column guard them — cut the power before the clock runs out.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('generator', -44, 14, undefined, { role: 'generator' }),
          sp('generator', 44, 14, undefined, { role: 'generator' }),
          sp('generator', -30, -30, undefined, { role: 'generator' }),
          sp('generator', 30, -30, undefined, { role: 'generator' }),
          sp('generator', 0, -32, undefined, { role: 'generator' }),
          sp('turret', -38, 14),
          sp('turret', 38, 14),
          sp('turret', -24, -30),
          sp('turret', 24, -30),
          sp('shooter', -16, 24, wp([-16, 24], [-10, 32], [-16, 24])),
          sp('shooter', 16, 24, wp([16, 24], [10, 32], [16, 24])),
          sp('rusher', -40, 28, wp([-40, 28], [-36, 40], [-40, 28])),
          sp('rusher', 40, 28, wp([40, 28], [36, 40], [40, 28])),
        ],
      },
      {
        at: 40,
        spawns: [
          sp('shooter', -52, 50, wp([-52, 50], [-40, 52], [-52, 50])),
          sp('shooter', 52, 50, wp([52, 50], [40, 52], [52, 50])),
          sp('heavy', 0, -54, wp([0, -54], [14, -52], [0, -54])),
          sp('drone', -20, -52, wp([-20, -52], [-32, -48], [-20, -52])),
          sp('drone', 20, -52, wp([20, -52], [32, -48], [20, -52])),
        ],
      },
    ],
    timeLimit: 130,
    engageDelay: 1.5,
    reward: 32000,
    parTime: 115,
    parAp: 0.5,
    theme: 'night',
    unlockAfter: 'op07',
  },
  {
    id: 'op09',
    code: 'OP-09',
    name: 'IRON ZENITH',
    objective: 'assassinate',
    map: 'spire',
    brief: 'DESTROY THE ENEMY WARLORD',
    intel: 'The Warlord — an over-armoured siege ace — rules from Zenith Spire behind two curtain walls. Break through the gates and put it down; the escort does not matter.',
    waves: [
      {
        at: 0,
        spawns: [
          sp('boss', 0, -2, wp([0, -2], [-20, 2], [0, -2]), { role: 'target', ap: 4200, name: 'WARLORD' }),
          sp('sniper', -38, -34, wp([-38, -34], [-24, -36], [-38, -34])),
          sp('sniper', 38, -34, wp([38, -34], [24, -36], [38, -34])),
          sp('heavy', -30, 26, wp([-30, 26], [-34, 34], [-30, 26])),
          sp('heavy', 30, 26, wp([30, 26], [34, 34], [30, 26])),
          sp('rusher', -10, 30, wp([-10, 30], [-6, 24], [-10, 30])),
          sp('drone', 24, 8, wp([24, 8], [24, -2], [24, 8])),
          sp('drone', -24, 8, wp([-24, 8], [-24, -2], [-24, 8])),
        ],
      },
      {
        at: 45,
        spawns: [
          sp('shooter', -44, 30, wp([-44, 30], [-40, 34], [-44, 30])),
          sp('shooter', 44, 30, wp([44, 30], [40, 34], [44, 30])),
          sp('rusher', -26, 50, wp([-26, 50], [-18, 44], [-26, 50])),
          sp('rusher', 26, 50, wp([26, 50], [18, 44], [26, 50])),
          sp('drone', 0, 30, wp([0, 30], [0, 22], [0, 30])),
        ],
      },
      {
        at: 80,
        spawns: [
          sp('heavy', -50, -20, wp([-50, -20], [-46, -30], [-50, -20])),
          sp('heavy', 50, -20, wp([50, -20], [46, -30], [50, -20])),
          sp('sniper', 0, -40, wp([0, -40], [8, -40], [0, -40])),
          sp('rusher', -10, 46, wp([-10, 46], [-4, 44], [-10, 46])),
        ],
      },
    ],
    engageDelay: 1.8,
    reward: 50000,
    parTime: 170,
    parAp: 0.45,
    theme: 'dusk',
    unlockAfter: 'op08',
  },
  {
    id: 'op10',
    code: 'OP-10',
    name: 'THE CRUCIBLE',
    objective: 'assassinate',
    map: 'crucible',
    brief: 'DESTROY THE COLOSSUS',
    intel: 'The COLOSSUS siege walker guards the Obsidian Crucible. Break its armour, dodge the rings and stomps, and bring the reactor core down.',
    waves: [
      {
        at: 0,
        spawns: [sp('titan', 0, -14, wp([0, -14], [0, -4], [0, -14]), { role: 'target' })],
      },
      {
        at: 45,
        spawns: [
          sp('shooter', -44, 30, wp([-44, 30], [-34, 20], [-44, 30])),
          sp('rusher', 44, 30, wp([44, 30], [34, 22], [44, 30])),
        ],
      },
      {
        at: 90,
        spawns: [
          sp('sniper', 40, -40, wp([40, -40], [30, -36], [40, -40])),
          sp('drone', -38, -38, wp([-38, -38], [-26, -30], [-38, -38])),
        ],
      },
    ],
    engageDelay: 1.6,
    reward: 80000,
    parTime: 210,
    parAp: 0.45,
    theme: 'dusk',
    unlockAfter: 'op09',
  },
];

export const FIRST_MISSION: MissionId = 'op01';
const MISSION_MAP = new Map<MissionId, MissionDef>(MISSIONS.map((m) => [m.id, m]));

export function getMission(id: MissionId): MissionDef {
  const m = MISSION_MAP.get(id);
  if (!m) throw new Error(`unknown mission ${id}`);
  return m;
}

export function isMissionId(v: unknown): v is MissionId {
  return typeof v === 'string' && MISSION_MAP.has(v as MissionId);
}

export function nextMissionId(id: MissionId): MissionId | null {
  const i = MISSIONS.findIndex((m) => m.id === id);
  return i >= 0 && i + 1 < MISSIONS.length ? MISSIONS[i + 1].id : null;
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

export interface MissionState {
  def: MissionDef;
  time: number;
  nextWave: number;
  nextEnemyId: number;
  targetIds: number[];
  generatorIds: number[];
  done: boolean;
  outcome: 'victory' | 'defeat' | null;
  failReason: 'time' | null;
}

export type MissionEvent =
  | { type: 'spawn'; waveIndex: number; enemies: AiEnemy[] }
  | { type: 'victory' }
  | { type: 'defeat'; reason: 'time' };

export function createMissionState(def: MissionDef): MissionState {
  return {
    def,
    time: 0,
    nextWave: 0,
    nextEnemyId: 1,
    targetIds: [],
    generatorIds: [],
    done: false,
    outcome: null,
    failReason: null,
  };
}

/** New waves never materialise closer than this to the player (metres). */
export const SPAWN_CLEARANCE = 14;

export interface SpawnAvoid {
  x: number;
  z: number;
}

function spawnPointFree(
  map: MapDef,
  x: number,
  z: number,
  radius: number,
  player: SpawnAvoid,
  minDist: number,
): boolean {
  const edge = map.half - radius - 0.4;
  if (Math.abs(x) > edge || Math.abs(z) > edge) return false;
  if (Math.hypot(x - player.x, z - player.z) < minDist) return false;
  for (const o of map.obstacles) {
    if (
      x > o.x - o.w / 2 - radius - 0.4 &&
      x < o.x + o.w / 2 + radius + 0.4 &&
      z > o.z - o.d / 2 - radius - 0.4 &&
      z < o.z + o.d / 2 + radius + 0.4
    ) {
      return false;
    }
  }
  for (const c of map.cylinders) {
    if (Math.hypot(x - c.x, z - c.z) < c.r + radius + 0.4) return false;
  }
  return true;
}

/**
 * Pick where a wave enemy actually appears. Authored spawn points are used as-is while they are
 * safely away from the player; otherwise the spawn slides along the same bearing from the player
 * to the nearest free spot outside the clearance radius (never inside walls, cover or the player).
 */
export function resolveSpawnPoint(
  map: MapDef,
  x: number,
  z: number,
  radius: number,
  player?: SpawnAvoid,
  minDist: number = SPAWN_CLEARANCE,
): { x: number; z: number; moved: boolean } {
  if (!player) return { x, z, moved: false };
  if (spawnPointFree(map, x, z, radius, player, minDist)) return { x, z, moved: false };
  const baseAng = Math.hypot(x - player.x, z - player.z) > 0.5 ? Math.atan2(z - player.z, x - player.x) : 0;
  let best: { x: number; z: number; score: number } | null = null;
  for (let d = minDist + 0.5; d <= minDist + 28 && !best; d += 2) {
    for (let k = 0; k < 24; k++) {
      const da = (k === 0 ? 0 : (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2)) * (Math.PI / 12);
      const a = baseAng + da;
      const cx = player.x + Math.cos(a) * d;
      const cz = player.z + Math.sin(a) * d;
      if (!spawnPointFree(map, cx, cz, radius, player, minDist)) continue;
      const score = Math.hypot(cx - x, cz - z) + Math.abs(da) * 3;
      if (!best || score < best.score) best = { x: cx, z: cz, score };
    }
  }
  if (best) return { x: best.x, z: best.z, moved: true };
  return { x, z, moved: false };
}

/**
 * Advance mission timers, spawn due waves into `enemies` and evaluate the objective.
 * Call once per fixed tick (and once with dt=0 right after createMissionState to spawn wave 0).
 * Pass the player's current position so reinforcements never appear on top of them.
 */
export function stepMission(state: MissionState, enemies: AiEnemy[], dt: number, player?: SpawnAvoid): MissionEvent[] {
  const events: MissionEvent[] = [];
  if (state.done) return events;
  const def = state.def;
  const map = getMap(def.map);
  if (dt > 0) state.time += dt;

  while (state.nextWave < def.waves.length && def.waves[state.nextWave].at <= state.time + 1e-6) {
    const waveIndex = state.nextWave;
    const wave = def.waves[waveIndex];
    state.nextWave++;
    const spawned: AiEnemy[] = [];
    for (const s of wave.spawns) {
      // Never drop reinforcements on top of the player: slide the spawn to the nearest free spot outside the clearance radius.
      const pt = resolveSpawnPoint(map, s.x, s.z, ENEMY_TYPES[s.kind].radius, player);
      const e = createEnemy(s.kind, state.nextEnemyId++, pt.x, pt.z, s.waypoints ?? [{ x: s.x, z: s.z }], {
        name: s.name,
        ap: s.ap,
      });
      // Arrive facing the player insertion point of this mission's map.
      const spawn = map.spawn;
      e.yaw = Math.atan2(e.x - spawn.x, spawn.z - e.z);
      if (s.role === 'target') state.targetIds.push(e.id);
      if (s.role === 'generator') state.generatorIds.push(e.id);
      enemies.push(e);
      spawned.push(e);
    }
    events.push({ type: 'spawn', waveIndex, enemies: spawned });
  }

  const allWavesSpawned = state.nextWave >= def.waves.length;
  const aliveById = (id: number): boolean => enemies.some((e) => e.id === id && e.alive);
  let won = false;
  if (def.objective === 'eliminate') {
    won = allWavesSpawned && enemies.every((e) => !e.alive);
  } else if (def.objective === 'assassinate') {
    won = state.targetIds.length > 0 && state.targetIds.every((id) => !aliveById(id));
  } else if (def.objective === 'demolition') {
    won = state.generatorIds.length > 0 && state.generatorIds.every((id) => !aliveById(id));
  } else {
    won = state.time >= (def.surviveTime ?? 0) - 1e-6;
  }

  if (won) {
    state.done = true;
    state.outcome = 'victory';
    events.push({ type: 'victory' });
  } else if (def.timeLimit != null && state.time >= def.timeLimit) {
    state.done = true;
    state.outcome = 'defeat';
    state.failReason = 'time';
    events.push({ type: 'defeat', reason: 'time' });
  }
  return events;
}

// ---------------------------------------------------------------------------
// HUD helpers
// ---------------------------------------------------------------------------

export function formatTime(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds + 1e-6));
  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(t % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export interface MissionTimerInfo {
  text: string;
  urgent: boolean;
  label: string;
}

/** Timer readout: elapsed for normal missions, remaining time for countdowns. */
export function missionTimerInfo(state: MissionState): MissionTimerInfo {
  const def = state.def;
  if (def.objective === 'survive') {
    const left = Math.max(0, (def.surviveTime ?? 0) - state.time);
    return { text: formatTime(Math.ceil(left - 1e-6)), urgent: left <= 10, label: 'HOLD' };
  }
  if (def.timeLimit != null) {
    const left = Math.max(0, def.timeLimit - state.time);
    return { text: formatTime(Math.ceil(left - 1e-6)), urgent: left <= 15, label: 'TIME LEFT' };
  }
  return { text: formatTime(state.time), urgent: false, label: 'TIME' };
}

export interface MissionHostileInfo {
  text: string;
  clear: boolean;
}

/** Top-right counter text for the active objective ("HOSTILES 3/4", "GENERATORS 1/3", ...). */
export function missionHostileInfo(state: MissionState, enemies: AiEnemy[]): MissionHostileInfo {
  const def = state.def;
  if (def.objective === 'demolition') {
    const total = state.generatorIds.length;
    const alive = enemies.filter((e) => e.alive && state.generatorIds.includes(e.id)).length;
    return { text: `GENERATORS ${alive}/${total}`, clear: total > 0 && alive === 0 };
  }
  if (def.objective === 'assassinate') {
    const target = enemies.find((e) => state.targetIds.includes(e.id));
    if (!target) return { text: 'TARGET INBOUND', clear: false };
    if (!target.alive) return { text: 'TARGET DOWN', clear: true };
    const escorts = enemies.filter((e) => e.alive && !state.targetIds.includes(e.id)).length;
    const phase =
      (target.kind === 'boss' || target.kind === 'titan') && target.bossPhase > 1 ? `PHASE ${target.bossPhase} · ` : '';
    return {
      text: `${phase}TARGET AP ${Math.ceil(target.ap)}${escorts > 0 ? ` · ESCORTS ${escorts}` : ''}`,
      clear: false,
    };
  }
  const alive = enemies.filter((e) => e.alive).length;
  if (def.objective === 'survive') {
    const clear = state.time >= (def.surviveTime ?? 0) - 1e-6;
    if (state.nextWave < def.waves.length) {
      return { text: `WAVE ${state.nextWave}/${def.waves.length} · HOSTILES ${alive}`, clear: false };
    }
    return { text: `HOSTILES ${alive}`, clear };
  }
  return { text: `HOSTILES ${alive}/${enemies.length}`, clear: enemies.length > 0 && alive === 0 };
}

// ---------------------------------------------------------------------------
// Rating and credits
// ---------------------------------------------------------------------------

export const RANKS: Rank[] = ['C', 'B', 'A', 'S'];

export function rankScore(rank: Rank): number {
  return RANKS.indexOf(rank);
}

export function isRank(v: unknown): v is Rank {
  return v === 'S' || v === 'A' || v === 'B' || v === 'C';
}

export interface MissionResultInput {
  time: number;
  /** Remaining AP as a fraction of max AP (0..1). */
  apFrac: number;
}

/** S/A/B/C rating from clear time and remaining AP relative to the mission's par values. */
export function rateMission(def: MissionDef, r: MissionResultInput): Rank {
  const ap = Math.max(0, Math.min(1, r.apFrac));
  const time = Math.max(0, r.time);
  if (ap >= def.parAp && time <= def.parTime) return 'S';
  if (ap >= def.parAp * 0.6 && time <= def.parTime * 1.35) return 'A';
  if (ap >= def.parAp * 0.25 && time <= def.parTime * 2.0) return 'B';
  return 'C';
}

const RANK_MULT: Record<Rank, number> = { S: 1.5, A: 1.25, B: 1.0, C: 0.75 };

/** Credits paid for a victory, scaled by rank and rounded to 50 CR. */
export function creditsFor(def: MissionDef, rank: Rank): number {
  return Math.round((def.reward * RANK_MULT[rank]) / 50) * 50;
}

// ---------------------------------------------------------------------------
// Meta-progression (localStorage)
// ---------------------------------------------------------------------------

export interface MissionRecord {
  rank: Rank;
  time: number;
}

/** Personal best for the endless random-arena survival mode (waves cleared). */
export interface EndlessBest {
  wave: number;
  time: number;
  credits: number;
}

export interface Progress {
  credits: number;
  completed: MissionId[];
  best: Partial<Record<MissionId, MissionRecord>>;
  selected: MissionId;
  /** Shop items purchased with credits (see SHOP_ITEMS in shop.ts). */
  owned: ShopItemId[];
  /** Equipped passive modules (three slots, see MODULES in modules.ts). */
  modules: Array<ModuleId | null>;
  /** Endless survival best run, or null when never played. */
  endlessBest: EndlessBest | null;
}

const PROGRESS_KEY = 'mechcore.progress.v1';

export function defaultProgress(): Progress {
  return { credits: 0, completed: [], best: {}, selected: FIRST_MISSION, owned: [], modules: emptyModules(), endlessBest: null };
}

export function isMissionUnlocked(def: MissionDef, progress: Progress): boolean {
  return def.unlockAfter == null || progress.completed.includes(def.unlockAfter);
}

/** "12500" -> "12 500" */
export function creditText(n: number): string {
  return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function validateProgress(raw: unknown): Progress {
  const p = defaultProgress();
  if (!raw || typeof raw !== 'object') return p;
  const r = raw as Record<string, unknown>;
  if (typeof r.credits === 'number' && Number.isFinite(r.credits) && r.credits > 0) p.credits = Math.floor(r.credits);
  if (Array.isArray(r.completed)) {
    const done = r.completed as unknown[];
    for (const m of MISSIONS) if (done.includes(m.id)) p.completed.push(m.id);
  }
  if (Array.isArray(r.owned)) {
    for (const id of r.owned as unknown[]) {
      if (isShopItemId(id) && !p.owned.includes(id)) p.owned.push(id);
    }
  }
  if (r.best && typeof r.best === 'object') {
    const src = r.best as Record<string, unknown>;
    for (const m of MISSIONS) {
      const rec = src[m.id];
      if (!rec || typeof rec !== 'object') continue;
      const rr = rec as Record<string, unknown>;
      if (isRank(rr.rank) && typeof rr.time === 'number' && Number.isFinite(rr.time) && rr.time >= 0) {
        p.best[m.id] = { rank: rr.rank, time: rr.time };
      }
    }
  }
  p.modules = sanitizeModules(r.modules, p);
  if (r.endlessBest && typeof r.endlessBest === 'object') {
    const eb = r.endlessBest as Record<string, unknown>;
    if (
      typeof eb.wave === 'number' &&
      Number.isFinite(eb.wave) &&
      eb.wave >= 0 &&
      typeof eb.time === 'number' &&
      Number.isFinite(eb.time) &&
      eb.time >= 0
    ) {
      const cr = typeof eb.credits === 'number' && Number.isFinite(eb.credits) && eb.credits > 0 ? Math.floor(eb.credits) : 0;
      p.endlessBest = { wave: Math.floor(eb.wave), time: eb.time, credits: cr };
    }
  }
  let selected: MissionId = isMissionId(r.selected) ? r.selected : FIRST_MISSION;
  if (!isMissionUnlocked(getMission(selected), p)) selected = FIRST_MISSION;
  p.selected = selected;
  return p;
}

export function loadProgress(): Progress {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return defaultProgress();
    const raw = storage.getItem(PROGRESS_KEY);
    if (!raw) return defaultProgress();
    return validateProgress(JSON.parse(raw));
  } catch {
    return defaultProgress();
  }
}

export function saveProgress(progress: Progress): void {
  try {
    globalThis.localStorage?.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // storage unavailable (private mode / tests)
  }
}

export function selectMissionInProgress(progress: Progress, id: MissionId): Progress {
  if (!isMissionUnlocked(getMission(id), progress)) return progress;
  return progress.selected === id ? progress : { ...progress, selected: id };
}

export interface VictoryOutcome {
  progress: Progress;
  credits: number;
  /** Mission id that became unlocked because of this victory, if any. */
  unlocked: MissionId | null;
  newBest: boolean;
  firstClear: boolean;
}

export interface VictoryRecord extends MissionRecord {
  /** Optional payout multiplier from passive modules (SALVAGE RIG); defaults to 1. */
  creditMul?: number;
}

export function recordVictory(progress: Progress, def: MissionDef, result: VictoryRecord): VictoryOutcome {
  const mul = result.creditMul != null && Number.isFinite(result.creditMul) && result.creditMul > 0 ? result.creditMul : 1;
  const credits = Math.round((creditsFor(def, result.rank) * mul) / 50) * 50;
  const firstClear = !progress.completed.includes(def.id);
  const prevBest = progress.best[def.id];
  const newBest =
    !prevBest ||
    rankScore(result.rank) > rankScore(prevBest.rank) ||
    (result.rank === prevBest.rank && result.time < prevBest.time);
  const completed = firstClear ? [...progress.completed, def.id] : [...progress.completed];

  let unlocked: MissionId | null = null;
  const nextId = nextMissionId(def.id);
  if (nextId) {
    const nextDef = getMission(nextId);
    const wasUnlocked = isMissionUnlocked(nextDef, progress);
    const nowUnlocked = nextDef.unlockAfter == null || completed.includes(nextDef.unlockAfter);
    if (!wasUnlocked && nowUnlocked) unlocked = nextId;
  }

  const updated: Progress = {
    credits: progress.credits + credits,
    completed,
    best: newBest ? { ...progress.best, [def.id]: { rank: result.rank, time: result.time } } : { ...progress.best },
    selected: progress.selected,
    owned: [...progress.owned],
    modules: [...progress.modules],
    endlessBest: progress.endlessBest,
  };
  return { progress: updated, credits, unlocked, newBest, firstClear };
}
