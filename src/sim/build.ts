// Pure mech build logic: frames, weapon variants, loadout resolution and persistence.
// No DOM / Three.js.

import { DEFAULT_STATS } from './mech.ts';
import type { MechStats } from './mech.ts';

export type FrameId = 'light' | 'medium' | 'heavy' | 'vanguard';
export type RightId = 'rifle' | 'gatling' | 'laser' | 'railgun';
export type BladeId = 'blade' | 'greatblade' | 'phaseblade';
export type ShoulderId = 'pod' | 'swarm' | 'siege';
export type PaintId = 'olive' | 'crimson' | 'arctic' | 'desert';
// Body-part variants (per-part customisation; see parts.ts for their stats/bonuses).
export type HeadId = 'std' | 'scout' | 'gunner' | 'aegis';
export type CoreId = 'std' | 'bastion' | 'reactor' | 'hunter';
export type ArmsId = 'std' | 'marksman' | 'brawler' | 'hauler';
export type LegsId = 'std' | 'sprinter' | 'strider' | 'anchor';

export interface Build {
  frame: FrameId;
  right: RightId;
  blade: BladeId;
  shoulder: ShoulderId;
  paint: PaintId;
  /** Body-part variants; omitted/undefined means the stock 'std' part. */
  head?: HeadId;
  core?: CoreId;
  arms?: ArmsId;
  legs?: LegsId;
}

export const DEFAULT_BUILD: Build = {
  frame: 'medium',
  right: 'rifle',
  blade: 'blade',
  shoulder: 'pod',
  paint: 'olive',
  head: 'std',
  core: 'std',
  arms: 'std',
  legs: 'std',
};

export const BUILD_SLOTS: Array<keyof Build> = [
  'frame',
  'head',
  'core',
  'arms',
  'legs',
  'right',
  'blade',
  'shoulder',
  'paint',
];
export const FRAME_ORDER: FrameId[] = ['light', 'medium', 'heavy', 'vanguard'];
export const HEAD_ORDER: HeadId[] = ['std', 'scout', 'gunner', 'aegis'];
export const CORE_ORDER: CoreId[] = ['std', 'bastion', 'reactor', 'hunter'];
export const ARMS_ORDER: ArmsId[] = ['std', 'marksman', 'brawler', 'hauler'];
export const LEGS_ORDER: LegsId[] = ['std', 'sprinter', 'strider', 'anchor'];
export const RIGHT_ORDER: RightId[] = ['rifle', 'gatling', 'laser', 'railgun'];
export const BLADE_ORDER: BladeId[] = ['blade', 'greatblade', 'phaseblade'];
export const SHOULDER_ORDER: ShoulderId[] = ['pod', 'swarm', 'siege'];
export const PAINT_ORDER: PaintId[] = ['olive', 'crimson', 'arctic', 'desert'];

export interface FrameDef {
  id: FrameId;
  code: string;
  name: string;
  desc: string;
  ap: number;
  /** Overrides applied on top of DEFAULT_STATS. */
  stats: Partial<MechStats>;
}

export const FRAMES: Record<FrameId, FrameDef> = {
  light: {
    id: 'light',
    code: 'LB-01',
    name: 'SPRINTER',
    desc: 'Light reverse-joint frame. Fast, agile, thin armour.',
    ap: 1500,
    stats: {
      maxSpeed: 15.5,
      strafeSpeed: 11,
      backwardSpeed: 9,
      groundAccel: 27,
      groundBrake: 42,
      groundGrip: 60,
      turnRate: 3.1,
      turnAccel: 16,
      boostSpeed: 28,
      boostAccel: 46,
      jumpSpeed: 11,
      airAccel: 8,
      dodgeSpeed: 25.5,
      dodgeDecel: 32,
      dodgeCooldown: 0.5,
    },
  },
  medium: {
    id: 'medium',
    code: 'MC-02',
    name: 'BALANCE',
    desc: 'Standard biped frame. Even speed and armour.',
    ap: 2000,
    stats: {},
  },
  heavy: {
    id: 'heavy',
    code: 'HV-03',
    name: 'BULWARK',
    desc: 'Heavy assault frame. Thick armour, low mobility.',
    ap: 2900,
    stats: {
      maxSpeed: 10.5,
      strafeSpeed: 7.6,
      backwardSpeed: 5.8,
      groundAccel: 19,
      groundBrake: 34,
      turnRate: 2.4,
      turnAccel: 12,
      boostSpeed: 20,
      boostAccel: 34,
      jumpSpeed: 9.5,
      gravity: 28,
      dodgeSpeed: 19.5,
      dodgeDecel: 38,
      dodgeCooldown: 0.72,
      dodgeDrain: 16,
    },
  },
  vanguard: {
    id: 'vanguard',
    code: 'VX-04',
    name: 'VANGUARD',
    desc: 'Assault frame. Heavy plating with medium mobility.',
    ap: 2400,
    stats: {
      maxSpeed: 12,
      strafeSpeed: 8.4,
      backwardSpeed: 6.4,
      groundAccel: 21,
      groundBrake: 36,
      turnRate: 2.65,
      turnAccel: 13.5,
      boostSpeed: 22,
      boostAccel: 38,
      jumpSpeed: 10,
      airAccel: 7.5,
      dodgeSpeed: 21.5,
      dodgeDecel: 36,
      dodgeCooldown: 0.66,
    },
  },
};

export interface RifleSpec {
  id: RightId;
  code: string;
  name: string;
  desc: string;
  damage: number;
  cooldown: number;
  mag: number;
  reload: number;
  range: number;
  spreadFree: number;
  tracerColor: number;
}

export const RIFLES: Record<RightId, RifleSpec> = {
  rifle: {
    id: 'rifle',
    code: 'RF-11',
    name: 'RIFLE',
    desc: 'Pulse rifle. Balanced range, accuracy and fire rate.',
    damage: 40,
    cooldown: 0.13,
    mag: 48,
    reload: 1.6,
    range: 130,
    spreadFree: 0.022,
    tracerColor: 0xffe08a,
  },
  gatling: {
    id: 'gatling',
    code: 'CG-40',
    name: 'GATLING',
    desc: 'Rotary cannon. Shreds up close, sprays at range.',
    damage: 22,
    cooldown: 0.055,
    mag: 120,
    reload: 2.4,
    range: 100,
    spreadFree: 0.045,
    tracerColor: 0xffc266,
  },
  laser: {
    id: 'laser',
    code: 'LR-90',
    name: 'LASER',
    desc: 'Precision laser rifle. Slow, heavy hits, pinpoint accuracy.',
    damage: 110,
    cooldown: 0.42,
    mag: 24,
    reload: 2.0,
    range: 150,
    spreadFree: 0.004,
    tracerColor: 0x7fe6ff,
  },
  railgun: {
    id: 'railgun',
    code: 'RG-12',
    name: 'RAILGUN',
    desc: 'Magnetic rail cannon. Massive single hits, extreme range, slow cycle.',
    damage: 260,
    cooldown: 0.95,
    mag: 8,
    reload: 2.4,
    range: 180,
    spreadFree: 0.002,
    tracerColor: 0xff7ae0,
  },
};

export interface BladeSpec {
  id: BladeId;
  code: string;
  name: string;
  desc: string;
  damage: number;
  cooldown: number;
  range: number;
  arcCos: number;
  swingTime: number;
  hitDelay: number;
  vertical: number;
  color: number;
}

export const BLADES: Record<BladeId, BladeSpec> = {
  blade: {
    id: 'blade',
    code: 'LS-02',
    name: 'BLADE',
    desc: 'Laser blade. Fast swing, wide arc.',
    damage: 420,
    cooldown: 1.5,
    range: 9.5,
    arcCos: Math.cos((65 * Math.PI) / 180),
    swingTime: 0.32,
    hitDelay: 0.1,
    vertical: 6,
    color: 0x9be8ff,
  },
  greatblade: {
    id: 'greatblade',
    code: 'GB-07',
    name: 'GBLADE',
    desc: 'Great blade. Devastating slow overhead cleave.',
    damage: 700,
    cooldown: 2.4,
    range: 8.5,
    arcCos: Math.cos((52 * Math.PI) / 180),
    swingTime: 0.5,
    hitDelay: 0.2,
    vertical: 6,
    color: 0xffb347,
  },
  phaseblade: {
    id: 'phaseblade',
    code: 'PB-99',
    name: 'PHASE EDGE',
    desc: 'Phase blade. Colossal cleave with a long reach and slow recovery.',
    damage: 900,
    cooldown: 2.8,
    range: 10.5,
    arcCos: Math.cos((60 * Math.PI) / 180),
    swingTime: 0.42,
    hitDelay: 0.15,
    vertical: 6.5,
    color: 0xc77dff,
  },
};

export interface MissileSpec {
  id: ShoulderId;
  code: string;
  name: string;
  desc: string;
  damage: number;
  cooldown: number;
  mag: number;
  reload: number;
  speed: number;
  accel: number;
  turnRate: number;
  life: number;
  radius: number;
  blastRadius: number;
  minSplash: number;
}

export const SHOULDERS: Record<ShoulderId, MissileSpec> = {
  pod: {
    id: 'pod',
    code: 'MP-08',
    name: 'POD',
    desc: 'Missile pod. Heavy homing rockets with splash damage.',
    damage: 140,
    cooldown: 1.1,
    mag: 8,
    reload: 2.6,
    speed: 28,
    accel: 55,
    turnRate: 3.2,
    life: 6,
    radius: 0.55,
    blastRadius: 3.4,
    minSplash: 0.35,
  },
  swarm: {
    id: 'swarm',
    code: 'SW-24',
    name: 'SWARM',
    desc: 'Micro-missile rack. Rapid light rockets, big magazine.',
    damage: 85,
    cooldown: 0.5,
    mag: 16,
    reload: 3.0,
    speed: 26,
    accel: 50,
    turnRate: 3.6,
    life: 5,
    radius: 0.5,
    blastRadius: 2.8,
    minSplash: 0.3,
  },
  siege: {
    id: 'siege',
    code: 'SG-30',
    name: 'SIEGE',
    desc: 'Siege rockets. Few heavy warheads with a huge blast radius.',
    damage: 320,
    cooldown: 2.4,
    mag: 4,
    reload: 3.4,
    speed: 22,
    accel: 42,
    turnRate: 2.4,
    life: 7,
    radius: 0.7,
    blastRadius: 4.6,
    minSplash: 0.4,
  },
};

// --- Paint schemes (shop unlocks): palette overrides applied on top of the base palette --------

export interface PaintPalette {
  armor?: number;
  armorLight?: number;
  armorDark?: number;
  joint?: number;
  accent?: number;
  metal?: number;
  visor?: number;
  flame?: number;
}

export interface PaintDef {
  id: PaintId;
  code: string;
  name: string;
  desc: string;
  colors: PaintPalette;
}

export const PAINTS: Record<PaintId, PaintDef> = {
  olive: {
    id: 'olive',
    code: 'PT-00',
    name: 'STANDARD',
    desc: 'Factory navy and ivory finish.',
    colors: {},
  },
  crimson: {
    id: 'crimson',
    code: 'PT-01',
    name: 'CRIMSON ACE',
    desc: 'Blood-red armour with cream plates and gold trim.',
    colors: {
      armor: 0x6a1f24,
      armorLight: 0xe6d9bf,
      armorDark: 0x34131a,
      joint: 0x1a1012,
      accent: 0xffc857,
      metal: 0xa89a94,
      visor: 0xff6a4a,
      flame: 0xff7a4a,
    },
  },
  arctic: {
    id: 'arctic',
    code: 'PT-02',
    name: 'ARCTIC GHOST',
    desc: 'Pale ice camouflage for night operations.',
    colors: {
      armor: 0x93a6b6,
      armorLight: 0xf2f4f2,
      armorDark: 0x4f6072,
      joint: 0x1c232b,
      accent: 0x49c6e8,
      metal: 0xcfd8de,
      visor: 0x7fe6ff,
      flame: 0x9be8ff,
    },
  },
  desert: {
    id: 'desert',
    code: 'PT-03',
    name: 'DESERT RAT',
    desc: 'Sun-baked sand and rust camouflage.',
    colors: {
      armor: 0x9b7b4a,
      armorLight: 0xe8dbb8,
      armorDark: 0x5a4526,
      joint: 0x241d14,
      accent: 0xd8582e,
      metal: 0xb5a585,
      visor: 0xffd27a,
      flame: 0xffb347,
    },
  },
};

export interface Loadout {
  frame: FrameDef;
  rifle: RifleSpec;
  blade: BladeSpec;
  missile: MissileSpec;
}

export function resolveLoadout(build: Build): Loadout {
  return {
    frame: FRAMES[build.frame],
    rifle: RIFLES[build.right],
    blade: BLADES[build.blade],
    missile: SHOULDERS[build.shoulder],
  };
}

export function getFrameStats(frame: FrameId): MechStats {
  return { ...DEFAULT_STATS, ...FRAMES[frame].stats };
}

/** Cycle one build slot forward/backward, wrapping around. Returns a new build. */
export function cycleBuild(build: Build, slot: keyof Build, dir: 1 | -1): Build {
  const next = { ...build };
  const step = (len: number, cur: number): number => (cur + dir + len) % len;
  switch (slot) {
    case 'frame':
      next.frame = FRAME_ORDER[step(FRAME_ORDER.length, FRAME_ORDER.indexOf(build.frame))];
      break;
    case 'head':
      next.head = HEAD_ORDER[step(HEAD_ORDER.length, HEAD_ORDER.indexOf(build.head ?? 'std'))];
      break;
    case 'core':
      next.core = CORE_ORDER[step(CORE_ORDER.length, CORE_ORDER.indexOf(build.core ?? 'std'))];
      break;
    case 'arms':
      next.arms = ARMS_ORDER[step(ARMS_ORDER.length, ARMS_ORDER.indexOf(build.arms ?? 'std'))];
      break;
    case 'legs':
      next.legs = LEGS_ORDER[step(LEGS_ORDER.length, LEGS_ORDER.indexOf(build.legs ?? 'std'))];
      break;
    case 'right':
      next.right = RIGHT_ORDER[step(RIGHT_ORDER.length, RIGHT_ORDER.indexOf(build.right))];
      break;
    case 'blade':
      next.blade = BLADE_ORDER[step(BLADE_ORDER.length, BLADE_ORDER.indexOf(build.blade))];
      break;
    case 'shoulder':
      next.shoulder = SHOULDER_ORDER[step(SHOULDER_ORDER.length, SHOULDER_ORDER.indexOf(build.shoulder))];
      break;
    case 'paint':
      next.paint = PAINT_ORDER[step(PAINT_ORDER.length, PAINT_ORDER.indexOf(build.paint))];
      break;
  }
  return next;
}

// ---------------------------------------------------------------------------
// Persistence (localStorage; safe in non-browser / private environments)
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'mechcore.build.v1';

export function validateBuild(raw: unknown): Build {
  const b = (raw ?? {}) as Partial<Record<keyof Build, unknown>>;
  return {
    frame: typeof b.frame === 'string' && b.frame in FRAMES ? (b.frame as FrameId) : DEFAULT_BUILD.frame,
    right: typeof b.right === 'string' && b.right in RIFLES ? (b.right as RightId) : DEFAULT_BUILD.right,
    blade: typeof b.blade === 'string' && b.blade in BLADES ? (b.blade as BladeId) : DEFAULT_BUILD.blade,
    shoulder:
      typeof b.shoulder === 'string' && b.shoulder in SHOULDERS
        ? (b.shoulder as ShoulderId)
        : DEFAULT_BUILD.shoulder,
    paint: typeof b.paint === 'string' && b.paint in PAINTS ? (b.paint as PaintId) : DEFAULT_BUILD.paint,
    head: typeof b.head === 'string' && HEAD_ORDER.includes(b.head as HeadId) ? (b.head as HeadId) : 'std',
    core: typeof b.core === 'string' && CORE_ORDER.includes(b.core as CoreId) ? (b.core as CoreId) : 'std',
    arms: typeof b.arms === 'string' && ARMS_ORDER.includes(b.arms as ArmsId) ? (b.arms as ArmsId) : 'std',
    legs: typeof b.legs === 'string' && LEGS_ORDER.includes(b.legs as LegsId) ? (b.legs as LegsId) : 'std',
  };
}

export function loadBuild(): Build {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BUILD };
    return validateBuild(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_BUILD };
  }
}

export function saveBuild(build: Build): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(build));
  } catch {
    // Storage unavailable (private mode etc.): keep running with the in-memory build.
  }
}
