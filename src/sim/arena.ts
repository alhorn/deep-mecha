// Map definitions (data-driven arenas) and 2D collision (circle vs AABB / circle). Pure data/logic.

/** Legacy default arena size (the classic Kestrel Yard), kept for older helpers/tests. */
export const ARENA_HALF = 32;
export const WALL_THICKNESS = 2;
export const WALL_HEIGHT = 6;

/** Lighting / atmosphere presets selectable per mission. */
export type ArenaThemeId = 'day' | 'dusk' | 'night';

/** Ambient weather effects (rendered by src/render/weather.ts). */
export type WeatherId = 'clear' | 'snow' | 'rain' | 'dust' | 'embers';

export type MapId =
  | 'yard'
  | 'training'
  | 'fortress'
  | 'reactor'
  | 'canyon'
  | 'harbor'
  | 'glacier'
  | 'grid'
  | 'spire'
  | 'crucible'
  /** Procedurally generated arena used by the endless sortie mode. */
  | 'sortie';

/** How the world renderer should dress a solid block. */
export type ObstacleStyle = 'block' | 'wall' | 'building' | 'container';

export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Round collider: treated as a circle centred in the box with radius (maxX - minX) / 2. */
  round?: boolean;
}

export interface ArenaBoxDef {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: number;
  style?: ObstacleStyle;
}

/** Round solid: rock spire, storage tank, cooling tower, bastion, column... */
export interface CylinderDef {
  x: number;
  z: number;
  r: number;
  h: number;
  color: number;
  /** False for natural rock (no lit window bands / plinth trim). Defaults to true. */
  bands?: boolean;
}

/**
 * Visual-only structure floating above the ground (tunnel roof, canopy, bridge, pipe, crane jib).
 * Not part of colliders or 3D solids: the sim is 2D, so mechs walk and shoot underneath.
 */
export interface OverheadDef {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Underside height. */
  y: number;
  /** Thickness. */
  h: number;
  color: number;
  shape?: 'slab' | 'pipe';
  /** Adds warm strip lights under the slab (canopies, gatehouses, bridges). */
  lit?: boolean;
}

export interface MapDef {
  id: MapId;
  name: string;
  /** Short type label shown in the hangar. */
  kind: string;
  /** Playable half-extent in metres (the map is half*2 square). */
  half: number;
  wallHeight: number;
  theme: ArenaThemeId;
  /** Ambient weather; falls back to MAP_WEATHER[id] when omitted. */
  weather?: WeatherId;
  /** Player insertion point and starting yaw (0 faces -Z). */
  spawn: { x: number; z: number; yaw: number };
  obstacles: ArenaBoxDef[];
  cylinders: CylinderDef[];
  overheads: OverheadDef[];
}

function ob(x: number, z: number, w: number, d: number, h: number, color: number, style: ObstacleStyle = 'block'): ArenaBoxDef {
  return { x, z, w, d, h, color, style };
}

function cy(x: number, z: number, r: number, h: number, color: number, bands = true): CylinderDef {
  return bands ? { x, z, r, h, color } : { x, z, r, h, color, bands: false };
}

function oh(
  x: number,
  z: number,
  w: number,
  d: number,
  y: number,
  h: number,
  color: number,
  shape: 'slab' | 'pipe' = 'slab',
  lit = false,
): OverheadDef {
  return lit ? { x, z, w, d, y, h, color, shape, lit: true } : { x, z, w, d, y, h, color, shape };
}

// --- Kestrel Yard (classic 64x64m layout, originally the only arena) ---------
const YARD_OBSTACLES: ArenaBoxDef[] = [
  ob(0, -18, 7, 7, 4.5, 0x56657d),
  ob(-9, -9, 4, 4, 3.2, 0x5f6f86),
  ob(9, -9, 4, 4, 3.2, 0x5f6f86),
  ob(-17, -17, 2.6, 2.6, 9, 0x3f4d66),
  ob(17, -17, 2.6, 2.6, 9, 0x3f4d66),
  ob(-20, 2, 5, 8, 2.4, 0x4b5a73),
  ob(20, 2, 5, 8, 2.4, 0x4b5a73),
  ob(0, 16, 8, 4, 3.6, 0x56657d),
  ob(-12, 14, 3, 3, 2.2, 0x5f6f86),
  ob(12, 14, 3, 3, 2.2, 0x5f6f86),
];

// --- Proving Ground (52x52m): open training yard with low cover ------------
const TRAINING_OBSTACLES: ArenaBoxDef[] = [
  ob(0, 2, 6, 4, 2.4, 0x56657d),
  ob(-10, -6, 4, 4, 3.0, 0x5f6f86),
  ob(10, -6, 4, 4, 3.0, 0x5f6f86),
  ob(-16, 8, 3, 6, 2.2, 0x4b5a73),
  ob(16, 8, 3, 6, 2.2, 0x4b5a73),
  ob(0, -14, 8, 3, 3.4, 0x56657d),
  ob(-14, -17, 3, 3, 4.5, 0x3f4d66),
  ob(14, -17, 3, 3, 4.5, 0x3f4d66),
];

// --- Iron Fortress (92x92m): two covered gates, bunker buildings, round
// towers, a circular keep and vaulted gatehouses you can walk through -------
const FORTRESS_OBSTACLES: ArenaBoxDef[] = [
  ob(-24, -8, 9, 11, 5.0, 0x4d5870, 'building'),
  ob(24, -8, 9, 11, 5.0, 0x4d5870, 'building'),
  ob(-10, 10, 12, 2.4, 4.0, 0x47536b, 'wall'),
  ob(10, 10, 12, 2.4, 4.0, 0x47536b, 'wall'),
  ob(-30, 14, 2.4, 14, 3.2, 0x47536b, 'wall'),
  ob(30, 14, 2.4, 14, 3.2, 0x47536b, 'wall'),
  ob(-10, 30, 8, 2, 3.0, 0x47536b, 'wall'),
  ob(10, 30, 8, 2, 3.0, 0x47536b, 'wall'),
  ob(0, -34, 10, 3, 3.4, 0x556177),
  ob(-22, 24, 4, 4, 2.2, 0x5b6880, 'container'),
  ob(22, 24, 4, 4, 2.2, 0x5b6880, 'container'),
];
const FORTRESS_CYLINDERS: CylinderDef[] = [
  cy(0, -15, 6.5, 9, 0x4d5870), // round keep
  cy(-38, -38, 3, 11, 0x3f4a5f),
  cy(38, -38, 3, 11, 0x3f4a5f),
  cy(-38, 36, 3, 9, 0x3f4a5f),
  cy(38, 36, 3, 9, 0x3f4a5f),
  cy(-18, -24, 2.2, 8, 0x556177),
  cy(18, -24, 2.2, 8, 0x556177),
  cy(-4.9, 10, 0.55, 3.6, 0x47536b), // gatehouse columns
  cy(4.9, 10, 0.55, 3.6, 0x47536b),
  cy(-6.2, 30, 0.55, 3.2, 0x47536b),
  cy(6.2, 30, 0.55, 3.2, 0x47536b),
];
const FORTRESS_OVERHEADS: OverheadDef[] = [
  oh(0, 10, 10.6, 5.6, 4.0, 0.9, 0x2f3a4c, 'slab', true), // vaulted gatehouse roof (drive-through tunnel)
  oh(0, 30, 13.6, 4.4, 3.0, 0.8, 0x2f3a4c, 'slab', true), // south gate roof over the spawn approach
  oh(-10.5, -10, 10.5, 2.2, 4.3, 0.6, 0x3a465a), // covered link bunker -> keep
  oh(10.5, -10, 10.5, 2.2, 4.3, 0.6, 0x3a465a),
];

// --- Reactor Row (88x88m): containment domes, transformers, stacks, a reactor
// tunnel hall and an elevated pipe rack you can drive under ----------------
const REACTOR_OBSTACLES: ArenaBoxDef[] = [
  ob(-4.6, -35, 3.4, 5.4, 5.0, 0x46546d, 'building'),
  ob(4.6, -35, 3.4, 5.4, 5.0, 0x46546d, 'building'),
  ob(-16, 0, 12, 2, 3.0, 0x5a6a83, 'container'),
  ob(16, 0, 12, 2, 3.0, 0x5a6a83, 'container'),
  ob(-34, 16, 4, 10, 3.6, 0x4a5870, 'building'),
  ob(34, 16, 4, 10, 3.6, 0x4a5870, 'building'),
  ob(-18, 22, 4, 4, 2.2, 0x5f6f86, 'container'),
  ob(18, 22, 4, 4, 2.2, 0x5f6f86, 'container'),
  ob(0, -18, 4, 6, 2.8, 0x4a5870),
];
const REACTOR_CYLINDERS: CylinderDef[] = [
  cy(-26, -24, 6.2, 8, 0x3e4b63), // containment domes
  cy(26, -24, 6.2, 8, 0x3e4b63),
  cy(-12, -12, 2.2, 3.6, 0x4a5870), // transformers
  cy(12, -12, 2.2, 3.6, 0x4a5870),
  cy(-34, -34, 1.8, 13, 0x343f55), // stacks
  cy(34, -34, 1.8, 13, 0x343f55),
  cy(-36, 34, 1.8, 5, 0x343f55),
  cy(36, 34, 1.8, 5, 0x343f55),
  cy(-10, 11, 0.45, 3.3, 0x5a6a83), // pipe supports
  cy(10, 11, 0.45, 3.3, 0x5a6a83),
];
const REACTOR_OVERHEADS: OverheadDef[] = [
  oh(0, -35, 13.8, 6.2, 5.0, 1.5, 0x2e3849, 'slab', true), // reactor hall roof over the central tunnel
  oh(0, 11, 24, 1.0, 3.5, 1.0, 0x6a7a94, 'pipe'),
  oh(0, 12.8, 24, 1.0, 4.4, 0.8, 0x8894a8, 'pipe'),
];

// --- Echo Canyon (84x84m): everything is rock - cylindrical mesas, pillars and
// spires, plus a natural stone arch bridging the central pass --------------
const CANYON_CYLINDERS: CylinderDef[] = [
  cy(-19, -13, 4.2, 7.5, 0x6b564c, false),
  cy(-19, -1, 3.6, 6.5, 0x6b564c, false),
  cy(19, -13, 4.2, 7.5, 0x6b564c, false),
  cy(19, -1, 3.6, 6.5, 0x6b564c, false),
  cy(0, -23, 4.8, 7, 0x5d4c46, false),
  cy(-31, 19, 4.6, 5.5, 0x7a6357, false),
  cy(31, 19, 4.6, 5.5, 0x7a6357, false),
  cy(-8, 10, 1.9, 8.2, 0x7d695e, false),
  cy(8, 10, 1.9, 8.2, 0x7d695e, false),
  cy(-34, -30, 2.6, 10, 0x54453f, false),
  cy(34, -30, 2.6, 10, 0x54453f, false),
  cy(0, -4, 2.0, 3.4, 0x7d695e, false),
  cy(-14, -33, 2.6, 6.5, 0x5d4c46, false),
  cy(14, -33, 2.6, 6.5, 0x5d4c46, false),
  cy(-6.5, 20, 1.7, 2.6, 0x7a6357, false),
  cy(6.5, 20, 1.7, 2.6, 0x7a6357, false),
  cy(-16, 8.6, 2.2, 6.8, 0x6b564c, false), // stone arch supports
  cy(16, 8.6, 2.2, 6.8, 0x6b564c, false),
];
const CANYON_OVERHEADS: OverheadDef[] = [oh(0, 8.6, 38, 5.2, 6.9, 2.2, 0x6b564c)];

// --- Broken Sky Port (108x108m): drive-through canopy warehouses, control
// tower, fuel tanks, gantry cranes and a conveyor bridge between the sheds ----
const HARBOR_OBSTACLES: ArenaBoxDef[] = [
  ob(-38, 10, 12, 4, 3.2, 0x8a4b3a, 'container'),
  ob(-36, 18, 12, 4, 3.2, 0x3f6170, 'container'),
  ob(36, 8, 4, 16, 3.6, 0x6b6f4a, 'container'),
  ob(10, 6, 10, 4, 3.2, 0x8a4b3a, 'container'),
  ob(10, 12, 10, 4, 3.2, 0x3f6170, 'container'),
  ob(-8, -2, 4, 12, 3.4, 0x6b6f4a, 'container'),
  ob(-16, 24, 10, 2.4, 2.4, 0x4a5870, 'wall'),
  ob(14, 24, 10, 2.4, 2.4, 0x4a5870, 'wall'),
  ob(-48, 12, 3, 24, 4.0, 0x4a5870, 'wall'),
  ob(48, 12, 3, 24, 4.0, 0x4a5870, 'wall'),
  ob(-24, 2, 4, 4, 2.4, 0x5f6f86, 'container'),
  ob(24, 34, 4, 4, 2.6, 0x5f6f86, 'container'),
];
const HARBOR_CYLINDERS: CylinderDef[] = [
  cy(0, -17, 5.0, 7.5, 0x505f78), // control tower
  // warehouse A canopy columns (open-sided shed)
  cy(-38, -23.5, 0.8, 5.2, 0x5a6677),
  cy(-30, -23.5, 0.8, 5.2, 0x5a6677),
  cy(-22, -23.5, 0.8, 5.2, 0x5a6677),
  cy(-38, -12.5, 0.8, 5.2, 0x5a6677),
  cy(-22, -12.5, 0.8, 5.2, 0x5a6677),
  // warehouse B canopy columns
  cy(21, -28, 0.8, 4.8, 0x5a6677),
  cy(28, -28, 0.8, 4.8, 0x5a6677),
  cy(35, -28, 0.8, 4.8, 0x5a6677),
  cy(21, -20, 0.8, 4.8, 0x5a6677),
  cy(35, -20, 0.8, 4.8, 0x5a6677),
  // fuel tanks / silos
  cy(-20, -37, 2.6, 7, 0x4d5a70),
  cy(20, -38, 2.4, 8, 0x4d5a70),
  cy(26, -37, 1.8, 6.5, 0x4d5a70),
  cy(-40, 36, 2.8, 6, 0x4d5a70),
  cy(40, 38, 2.8, 6, 0x4d5a70),
  // gantry crane towers
  cy(0, -42, 1.5, 13, 0x3a465c),
  cy(-46, -42, 1.5, 13, 0x3a465c),
  cy(46, -42, 1.5, 13, 0x3a465c),
];
const HARBOR_OVERHEADS: OverheadDef[] = [
  oh(-30, -18, 19, 13, 5.2, 0.9, 0x3b475b, 'slab', true), // warehouse A canopy roof
  oh(28, -24, 17, 11, 4.8, 0.9, 0x3b475b, 'slab', true), // warehouse B canopy roof
  oh(0, -24, 50, 2.6, 5.4, 1.0, 0x46546b, 'slab', true), // conveyor bridge linking both sheds
  oh(0, -34, 1.6, 18, 11.6, 1.2, 0x4c5a70), // crane N boom + jib
  oh(0, -30, 22, 1.4, 12.7, 0.9, 0xb8742e),
  oh(-39, -42, 16, 1.6, 11.8, 1.2, 0x4c5a70),
  oh(39, -42, 16, 1.6, 11.8, 1.2, 0x4c5a70),
];

// --- Glacier Base (124x124m): research station buildings, fuel line, ice spires ---
const GLACIER_OBSTACLES: ArenaBoxDef[] = [
  ob(-20, -30, 16, 10, 6, 0x46546a, 'building'),
  ob(16, -34, 14, 10, 5.5, 0x4b5a70, 'building'),
  ob(0, -10, 12, 8, 5, 0x505f78, 'building'),
  ob(-36, 14, 12, 4, 3.2, 0x3f6170, 'container'),
  ob(-32, 22, 12, 4, 3.2, 0x8a4b3a, 'container'),
  ob(34, 8, 4, 14, 3.4, 0x6b6f4a, 'container'),
  ob(30, 26, 12, 4, 3.2, 0x8a4b3a, 'container'),
  ob(-14, 26, 10, 2.2, 2.4, 0x4a5870, 'wall'),
  ob(14, 30, 10, 2.2, 2.4, 0x4a5870, 'wall'),
  ob(-24, 38, 4, 4, 2.4, 0x5f6f86),
  ob(24, 42, 4, 4, 2.4, 0x5f6f86),
];

const GLACIER_CYLINDERS: CylinderDef[] = [
  cy(-44, -16, 4.5, 9, 0x8fa9bd, false),
  cy(-40, -40, 5.5, 11, 0x7d98ad, false),
  cy(42, -44, 6, 12, 0x8fa9bd, false),
  cy(46, -6, 4.2, 8.5, 0x7d98ad, false),
  cy(-46, 34, 5, 8, 0x8fa9bd, false),
  cy(48, 36, 4.6, 9, 0x7d98ad, false),
  cy(-10, 8, 3, 6.5, 0x8fa9bd, false),
  cy(12, 6, 2.6, 5.5, 0x7d98ad, false),
  cy(-20, -4, 2.2, 4.5, 0x8fa9bd, false),
  cy(26, -12, 3.2, 7, 0x7d98ad, false),
  cy(-34, -30, 2.2, 5, 0x8a929a),
  cy(28, -30, 2.2, 5, 0x8a929a),
  cy(0, -44, 1.4, 13, 0x3a465c),
  cy(-34, 18, 0.5, 4.2, 0x8a929a),
];

const GLACIER_OVERHEADS: OverheadDef[] = [
  oh(0, -10, 13.4, 9, 5.0, 0.8, 0x46546a, 'slab', true),
  oh(-2, -32, 26, 2.2, 5.6, 1.0, 0x4a5870, 'slab', true),
  oh(-34, 8, 1.2, 26, 4.2, 1.0, 0x8a929a, 'pipe'),
];

// --- The Grid (132x132m): substation halls, cooling towers, transformer rows, pipe racks ---
const GRID_OBSTACLES: ArenaBoxDef[] = [
  ob(-36, -10, 12, 18, 6, 0x47556c, 'building'),
  ob(36, -10, 12, 18, 6, 0x47556c, 'building'),
  ob(0, -44, 22, 10, 6, 0x46546d, 'building'),
  ob(-22, 14, 12, 4, 3.2, 0x6b6f4a, 'container'),
  ob(22, 14, 12, 4, 3.2, 0x3f6170, 'container'),
  ob(0, 30, 10, 3, 2.6, 0x5a6a83, 'wall'),
  ob(-18, 46, 11, 2.4, 2.6, 0x4a5870, 'wall'),
  ob(18, 46, 11, 2.4, 2.6, 0x4a5870, 'wall'),
];

const GRID_CYLINDERS: CylinderDef[] = [
  cy(-46, 34, 5, 10, 0x4a5870),
  cy(46, 34, 5, 10, 0x4a5870),
  cy(-48, -40, 5.5, 11, 0x3e4b63),
  cy(48, -40, 5.5, 11, 0x3e4b63),
  cy(-22, -14, 2.4, 4, 0x4a5870),
  cy(22, -14, 2.4, 4, 0x4a5870),
  cy(-14, -30, 2.0, 3.6, 0x4a5870),
  cy(14, -30, 2.0, 3.6, 0x4a5870),
  cy(-56, -56, 2.2, 14, 0x343f55),
  cy(56, -56, 2.2, 14, 0x343f55),
  cy(-56, 2, 2.0, 12, 0x343f55),
  cy(56, 2, 2.0, 12, 0x343f55),
  cy(-30, 30, 0.9, 9, 0x3a465c),
  cy(30, 30, 0.9, 9, 0x3a465c),
  cy(-32, 20, 0.5, 4.8, 0x8a929a),
  cy(32, 20, 0.5, 4.8, 0x8a929a),
  cy(0, -19.5, 0.5, 5.4, 0x8a929a),
];

const GRID_OVERHEADS: OverheadDef[] = [
  oh(0, -38.5, 23, 3.5, 6.0, 0.7, 0x46546d, 'slab', true),
  oh(-32, 24, 1.2, 20, 4.8, 1.0, 0x8a929a, 'pipe'),
  oh(32, 24, 1.2, 20, 4.8, 1.0, 0x8a929a, 'pipe'),
  oh(0, -30, 1.4, 26, 5.4, 1.1, 0x8a929a, 'pipe'),
];

// --- Zenith Spire (140x140m): two gated curtain walls, citadel halls, central keep, bridges ---
const SPIRE_OBSTACLES: ArenaBoxDef[] = [
  ob(-22, 40, 18, 2.6, 4.0, 0x47536b, 'wall'),
  ob(22, 40, 18, 2.6, 4.0, 0x47536b, 'wall'),
  ob(-16, 14, 12, 2.4, 4.2, 0x47536b, 'wall'),
  ob(16, 14, 12, 2.4, 4.2, 0x47536b, 'wall'),
  ob(-34, -10, 14, 24, 7, 0x4d5870, 'building'),
  ob(34, -10, 14, 24, 7, 0x4d5870, 'building'),
  ob(0, -48, 26, 10, 8, 0x46546d, 'building'),
  ob(-40, 52, 4, 4, 2.4, 0x5f6f86),
  ob(40, 52, 4, 4, 2.4, 0x5f6f86),
  ob(-54, 20, 8, 8, 4, 0x55617d, 'building'),
  ob(54, 20, 8, 8, 4, 0x55617d, 'building'),
];

const SPIRE_CYLINDERS: CylinderDef[] = [
  cy(0, -24, 8, 12, 0x4d5870),
  cy(-11.5, 14, 2.6, 9, 0x3f4a5f),
  cy(11.5, 14, 2.6, 9, 0x3f4a5f),
  cy(-14, 40, 2.4, 8, 0x3f4a5f),
  cy(14, 40, 2.4, 8, 0x3f4a5f),
  cy(-56, -56, 5, 12, 0x3f4a5f),
  cy(56, -56, 5, 12, 0x3f4a5f),
  cy(-56, 56, 4.2, 9, 0x3f4a5f),
  cy(56, 56, 4.2, 9, 0x3f4a5f),
  cy(-18, -30, 3, 8, 0x55617d),
  cy(18, -30, 3, 8, 0x55617d),
  cy(-58, 0, 2.2, 13, 0x343f55),
  cy(58, 0, 2.2, 13, 0x343f55),
  cy(-14, -8, 2, 6, 0x55617d),
  cy(14, -8, 2, 6, 0x55617d),
];

const SPIRE_OVERHEADS: OverheadDef[] = [
  oh(0, 14, 17.8, 4.0, 4.4, 1.0, 0x47536b, 'slab', true),
  oh(0, 40, 23.2, 4.2, 4.2, 0.9, 0x47536b, 'slab', true),
  oh(0, -6, 2.4, 32, 7.6, 1.2, 0x4a5870, 'slab', true),
  oh(-17.5, -14, 19, 1.6, 8.0, 1.0, 0x4a5870, 'pipe'),
  oh(17.5, -14, 19, 1.6, 8.0, 1.0, 0x4a5870, 'pipe'),
];

export const DEFAULT_MAP: MapId = 'yard';

export const MAPS: MapDef[] = [
  {
    id: 'yard',
    name: 'KESTREL YARD',
    kind: 'YARD',
    half: 32,
    wallHeight: WALL_HEIGHT,
    theme: 'day',
    spawn: { x: 0, z: 4, yaw: 0 },
    obstacles: YARD_OBSTACLES,
    cylinders: [],
    overheads: [],
  },
  {
    id: 'training',
    name: 'PROVING GROUND',
    kind: 'RANGE',
    half: 26,
    wallHeight: 5,
    theme: 'day',
    spawn: { x: 0, z: 16, yaw: 0 },
    obstacles: TRAINING_OBSTACLES,
    cylinders: [],
    overheads: [],
  },
  {
    id: 'fortress',
    name: 'IRON FORTRESS',
    kind: 'FORTRESS',
    half: 46,
    wallHeight: 8,
    theme: 'dusk',
    spawn: { x: 0, z: 36, yaw: 0 },
    obstacles: FORTRESS_OBSTACLES,
    cylinders: FORTRESS_CYLINDERS,
    overheads: FORTRESS_OVERHEADS,
  },
  {
    id: 'reactor',
    name: 'REACTOR ROW',
    kind: 'REACTOR',
    half: 44,
    wallHeight: 7,
    theme: 'night',
    spawn: { x: 0, z: 34, yaw: 0 },
    obstacles: REACTOR_OBSTACLES,
    cylinders: REACTOR_CYLINDERS,
    overheads: REACTOR_OVERHEADS,
  },
  {
    id: 'canyon',
    name: 'ECHO CANYON',
    kind: 'CANYON',
    half: 42,
    wallHeight: 8,
    theme: 'dusk',
    spawn: { x: 0, z: 32, yaw: 0 },
    obstacles: [],
    cylinders: CANYON_CYLINDERS,
    overheads: CANYON_OVERHEADS,
  },
  {
    id: 'harbor',
    name: 'BROKEN SKY PORT',
    kind: 'PORT',
    half: 54,
    wallHeight: 8,
    theme: 'night',
    spawn: { x: -4, z: 42, yaw: 0 },
    obstacles: HARBOR_OBSTACLES,
    cylinders: HARBOR_CYLINDERS,
    overheads: HARBOR_OVERHEADS,
  },
  {
    id: 'glacier',
    name: 'GLACIER BASE',
    kind: 'GLACIER',
    half: 62,
    wallHeight: 8,
    theme: 'day',
    spawn: { x: 0, z: 54, yaw: 0 },
    obstacles: GLACIER_OBSTACLES,
    cylinders: GLACIER_CYLINDERS,
    overheads: GLACIER_OVERHEADS,
  },
  {
    id: 'grid',
    name: 'THE GRID',
    kind: 'SUBSTATION',
    half: 66,
    wallHeight: 8,
    theme: 'night',
    spawn: { x: 0, z: 58, yaw: 0 },
    obstacles: GRID_OBSTACLES,
    cylinders: GRID_CYLINDERS,
    overheads: GRID_OVERHEADS,
  },
  {
    id: 'spire',
    name: 'ZENITH SPIRE',
    kind: 'CITADEL',
    half: 70,
    wallHeight: 9,
    theme: 'dusk',
    spawn: { x: 0, z: 60, yaw: 0 },
    obstacles: SPIRE_OBSTACLES,
    cylinders: SPIRE_CYLINDERS,
    overheads: SPIRE_OVERHEADS,
  },
  {
    id: 'crucible',
    name: 'OBSIDIAN CRUCIBLE',
    kind: 'FORGE',
    half: 68,
    wallHeight: 10,
    theme: 'dusk',
    spawn: { x: 0, z: 56, yaw: 0 },
    obstacles: [
      ob(-10, 44, 8, 2.2, 2.6, 0x4a5870, 'wall'),
      ob(10, 44, 8, 2.2, 2.6, 0x4a5870, 'wall'),
    ],
    cylinders: [
      cy(-38.8, -16.1, 2.4, 11, 0x3d4759),
      cy(38.8, -16.1, 2.4, 11, 0x3d4759),
      cy(-38.8, 16.1, 2.4, 11, 0x3d4759),
      cy(38.8, 16.1, 2.4, 11, 0x3d4759),
      cy(-16.1, -38.8, 2.4, 11, 0x3d4759),
      cy(16.1, -38.8, 2.4, 11, 0x3d4759),
      cy(-16.1, 38.8, 2.4, 11, 0x3d4759),
      cy(16.1, 38.8, 2.4, 11, 0x3d4759),
    ],
    overheads: [
      oh(0, -22, 64, 2.4, 12.5, 1.0, 0x2a3340, 'slab', true),
      oh(0, 6, 2.4, 56, 12.8, 1.0, 0x2a3340, 'slab', true),
    ],
  },
];

/** Ambient weather played on each map. */
export const MAP_WEATHER: Record<MapId, WeatherId> = {
  yard: 'clear',
  training: 'clear',
  fortress: 'dust',
  reactor: 'rain',
  canyon: 'dust',
  harbor: 'rain',
  glacier: 'snow',
  grid: 'rain',
  spire: 'embers',
  crucible: 'embers',
  sortie: 'clear',
};

/** Ambient weather for any map definition (built-in or procedurally generated). */
export function mapWeather(map: MapDef): WeatherId {
  return map.weather ?? MAP_WEATHER[map.id] ?? 'clear';
}

/** A destructible prop: an obstacle box with hit points that can be blasted into rubble. */
export interface DestructibleDef extends ArenaBoxDef {
  hp: number;
}

const D = (x: number, z: number, w: number, d: number, h: number, color: number, hp: number): DestructibleDef => ({
  x,
  z,
  w,
  d,
  h,
  color,
  hp,
});

/** Per-map destructible props (crates, fuel tanks, barricades); loaded into colliders/solids while alive. */
export const MAP_DESTRUCTIBLES: Partial<Record<MapId, DestructibleDef[]>> = {
  training: [D(-5.5, 4, 3, 3, 2.2, 0x5f6f86, 130), D(5.5, 4, 3, 3, 2.2, 0x5f6f86, 130)],
  yard: [D(-8, 20, 3, 3, 2.2, 0x5f6f86, 120), D(8, 20, 3, 3, 2.2, 0x5f6f86, 120)],
  fortress: [D(-16, 20, 3, 3, 2.4, 0x5b6880, 150), D(16, 20, 3, 3, 2.4, 0x5b6880, 150)],
  reactor: [D(-10, 30, 3, 3, 2.4, 0x5f6f86, 150), D(10, 30, 3, 3, 2.4, 0x5f6f86, 150)],
  canyon: [],
  harbor: [D(14, -10, 6, 4, 3.2, 0x8a4b3a, 300), D(-14, 10, 6, 4, 3.2, 0x3f6170, 300)],
  glacier: [D(-10, 18, 5, 4, 3.0, 0x6d8ea3, 200), D(10, 18, 5, 4, 3.0, 0x6d8ea3, 200)],
  grid: [D(0, 12, 8, 4, 3.0, 0x6b6f4a, 260)],
  spire: [D(-5, 34, 4, 4, 3.0, 0x556177, 220), D(5, 34, 4, 4, 3.0, 0x556177, 220)],
  crucible: [
    D(-12, -18, 5, 3, 3.0, 0x5a6677, 260),
    D(12, -18, 5, 3, 3.0, 0x5a6677, 260),
    D(-22, -4, 3, 6, 3.0, 0x5a6677, 260),
    D(22, -4, 3, 6, 3.0, 0x5a6677, 260),
    D(-22, 12, 3, 6, 3.0, 0x5a6677, 260),
    D(22, 12, 3, 6, 3.0, 0x5a6677, 260),
    D(-12, 28, 5, 3, 3.0, 0x5a6677, 260),
    D(12, 28, 5, 3, 3.0, 0x5a6677, 260),
  ],
};

export function getDestructibles(map: MapId | MapDef = DEFAULT_MAP): DestructibleDef[] {
  const id = typeof map === 'string' ? map : map.id;
  return MAP_DESTRUCTIBLES[id] ?? [];
}

const MAP_INDEX = new Map<MapId, MapDef>(MAPS.map((m) => [m.id, m]));

/** Built-in maps are looked up by id; generated maps (endless sorties) are passed as definitions. */
function resolveMap(map: MapId | MapDef = DEFAULT_MAP): MapDef {
  return typeof map === 'string' ? getMap(map) : map;
}

export function isMapId(v: unknown): v is MapId {
  return typeof v === 'string' && MAP_INDEX.has(v as MapId);
}

export function getMap(id: MapId = DEFAULT_MAP): MapDef {
  const m = MAP_INDEX.get(id);
  if (!m) throw new Error(`unknown map ${id}`);
  return m;
}

/** Classic Kestrel Yard obstacles (kept as a stable export for older tests/tools). */
export const ARENA_OBSTACLES: ArenaBoxDef[] = YARD_OBSTACLES;

export function getColliders(mapRef: MapId | MapDef = DEFAULT_MAP): Box[] {
  const def = resolveMap(mapRef);
  const h = def.half;
  const t = WALL_THICKNESS;
  const boxes: Box[] = [
    { minX: -h - t, maxX: h + t, minZ: -h - t, maxZ: -h },
    { minX: -h - t, maxX: h + t, minZ: h, maxZ: h + t },
    { minX: -h - t, maxX: -h, minZ: -h - t, maxZ: h + t },
    { minX: h, maxX: h + t, minZ: -h - t, maxZ: h + t },
  ];
  for (const o of def.obstacles) {
    boxes.push({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2 });
  }
  for (const c of def.cylinders) {
    boxes.push({ minX: c.x - c.r, maxX: c.x + c.r, minZ: c.z - c.r, maxZ: c.z + c.r, round: true });
  }
  for (const o of getDestructibles(def)) {
    boxes.push({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2 });
  }
  return boxes;
}

export interface SolidBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** 3D solids for line-of-sight and bullet/missile raycasts (walls + obstacles + round structures). */
export function getSolidBoxes(mapRef: MapId | MapDef = DEFAULT_MAP): SolidBox[] {
  const def = resolveMap(mapRef);
  const h = def.half;
  const t = WALL_THICKNESS;
  const H = def.wallHeight;
  const boxes: SolidBox[] = [
    { minX: -h - t, maxX: h + t, minY: 0, maxY: H, minZ: -h - t, maxZ: -h },
    { minX: -h - t, maxX: h + t, minY: 0, maxY: H, minZ: h, maxZ: h + t },
    { minX: -h - t, maxX: -h, minY: 0, maxY: H, minZ: -h - t, maxZ: h + t },
    { minX: h, maxX: h + t, minY: 0, maxY: H, minZ: -h - t, maxZ: h + t },
  ];
  for (const o of def.obstacles) {
    boxes.push({
      minX: o.x - o.w / 2,
      maxX: o.x + o.w / 2,
      minY: 0,
      maxY: o.h,
      minZ: o.z - o.d / 2,
      maxZ: o.z + o.d / 2,
    });
  }
  // Round structures use an inscribed square for hitscan/LOS tests.
  for (const c of def.cylinders) {
    const s = c.r * 0.86;
    boxes.push({ minX: c.x - s, maxX: c.x + s, minY: 0, maxY: c.h, minZ: c.z - s, maxZ: c.z + s });
  }
  for (const o of getDestructibles(def)) {
    boxes.push({
      minX: o.x - o.w / 2,
      maxX: o.x + o.w / 2,
      minY: 0,
      maxY: o.h,
      minZ: o.z - o.d / 2,
      maxZ: o.z + o.d / 2,
    });
  }
  return boxes;
}

export interface CircleBody {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/** Push a circle out of an AABB (or out of a round collider) and remove the inward velocity. */
export function collideCircle(s: CircleBody, box: Box, radius: number): boolean {
  if (box.round) {
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;
    const R = (box.maxX - box.minX) / 2;
    const dx = s.x - cx;
    const dz = s.z - cz;
    const minD = radius + R;
    const d2 = dx * dx + dz * dz;
    if (d2 > minD * minD) return false;
    const d = Math.sqrt(d2);
    let nx: number;
    let nz: number;
    if (d > 1e-6) {
      nx = dx / d;
      nz = dz / d;
    } else {
      nx = 1;
      nz = 0;
    }
    s.x = cx + nx * minD;
    s.z = cz + nz * minD;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) {
      s.vx -= vn * nx;
      s.vz -= vn * nz;
    }
    return true;
  }

  const cx = Math.max(box.minX, Math.min(box.maxX, s.x));
  const cz = Math.max(box.minZ, Math.min(box.maxZ, s.z));
  const dx = s.x - cx;
  const dz = s.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 > radius * radius) return false;

  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const nz = dz / d;
    const push = radius - d;
    s.x += nx * push;
    s.z += nz * push;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) {
      s.vx -= vn * nx;
      s.vz -= vn * nz;
    }
  } else {
    // Center is inside the box: eject along the axis of least penetration.
    const left = s.x - box.minX;
    const right = box.maxX - s.x;
    const top = s.z - box.minZ;
    const bottom = box.maxZ - s.z;
    const m = Math.min(left, right, top, bottom);
    if (m === left) {
      s.x = box.minX - radius;
      if (s.vx > 0) s.vx = 0;
    } else if (m === right) {
      s.x = box.maxX + radius;
      if (s.vx < 0) s.vx = 0;
    } else if (m === top) {
      s.z = box.minZ - radius;
      if (s.vz > 0) s.vz = 0;
    } else {
      s.z = box.maxZ + radius;
      if (s.vz < 0) s.vz = 0;
    }
  }
  return true;
}

export function collideArena(
  s: CircleBody,
  colliders: Box[],
  radius: number,
  half: number = ARENA_HALF,
): boolean {
  let hit = false;
  for (const b of colliders) {
    if (collideCircle(s, b, radius)) hit = true;
  }
  // Safety clamp inside the playable area.
  s.x = Math.max(-half + radius, Math.min(half - radius, s.x));
  s.z = Math.max(-half + radius, Math.min(half - radius, s.z));
  return hit;
}
