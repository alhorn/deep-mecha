// Pure enemy AI logic (no DOM / Three.js): patrol → alert → attack, per-type behaviours,
// enemy projectiles and player damage. Runs after stepCombat in the fixed update.

import { collideCircle } from './arena.ts';
import type { Box, SolidBox } from './arena.ts';
import { clamp, wrapAngle } from './mech.ts';
import type { MechState } from './mech.ts';
import { lineOfSight } from './combat.ts';
import type { CombatState, EnemyTarget, Vec3 } from './combat.ts';

export type EnemyKind = 'shooter' | 'rusher' | 'heavy' | 'boss' | 'turret' | 'generator' | 'drone' | 'sniper' | 'titan';
export type AiMode = 'patrol' | 'alert' | 'attack' | 'dead';

export interface EnemyTypeDef {
  name: string;
  ap: number;
  /** Cruise speed (m/s). */
  speed: number;
  accel: number;
  radius: number;
  height: number;
  /** Hover altitude above the ground; 0 for ground units. */
  hover: number;
  turnRate: number;
  sight: number;
  rangeMin: number;
  rangeMax: number;
  // shooter
  boltDamage: number;
  boltSpeed: number;
  boltSpread: number;
  burst: number;
  burstGap: number;
  burstCooldown: number;
  /** >0: sniper-style charge-up before firing. */
  chargeTime: number;
  // rusher
  bladeDamage: number;
  bladeRange: number;
  bladeArcCos: number;
  bladeWindup: number;
  bladeLunge: number;
  bladeLungeSpeed: number;
  bladeCooldown: number;
  // heavy
  rocketDamage: number;
  rocketSpeed: number;
  rocketAccel: number;
  rocketTurn: number;
  rocketCooldown: number;
  rocketBlast: number;
}

const DEG = Math.PI / 180;

const BASE_TYPE: EnemyTypeDef = {
  name: '',
  ap: 300,
  speed: 6,
  accel: 22,
  radius: 1.7,
  height: 4.2,
  hover: 0,
  turnRate: 3.5,
  sight: 55,
  rangeMin: 14,
  rangeMax: 26,
  boltDamage: 0,
  boltSpeed: 42,
  boltSpread: 0.035,
  burst: 0,
  burstGap: 0.16,
  burstCooldown: 1.6,
  chargeTime: 0,
  bladeDamage: 0,
  bladeRange: 6.2,
  bladeArcCos: Math.cos(55 * DEG),
  bladeWindup: 0.45,
  bladeLunge: 0.3,
  bladeLungeSpeed: 14,
  bladeCooldown: 2.0,
  rocketDamage: 0,
  rocketSpeed: 17,
  rocketAccel: 20,
  rocketTurn: 1.25,
  rocketCooldown: 2.6,
  rocketBlast: 3.6,
};

export const ENEMY_TYPES: Record<EnemyKind, EnemyTypeDef> = {
  shooter: {
    ...BASE_TYPE,
    name: 'RIFLEMAN',
    ap: 360,
    speed: 6.5,
    accel: 22,
    radius: 1.7,
    height: 4.2,
    turnRate: 3.5,
    sight: 55,
    rangeMin: 13,
    rangeMax: 26,
    boltDamage: 40,
    boltSpeed: 42,
    boltSpread: 0.05,
    burst: 3,
    burstGap: 0.16,
    burstCooldown: 2.2,
  },
  rusher: {
    ...BASE_TYPE,
    name: 'STRIKER',
    ap: 280,
    speed: 13.5,
    accel: 45,
    radius: 1.6,
    height: 3.8,
    turnRate: 6.5,
    sight: 60,
    rangeMin: 6.5,
    rangeMax: 10.5,
    bladeDamage: 130,
    bladeRange: 6.2,
    bladeArcCos: Math.cos(55 * DEG),
    bladeWindup: 0.45,
    bladeLunge: 0.3,
    bladeLungeSpeed: 14,
    bladeCooldown: 2.2,
  },
  heavy: {
    ...BASE_TYPE,
    name: 'HEAVY',
    ap: 820,
    speed: 3.8,
    accel: 12,
    radius: 2.2,
    height: 5.0,
    turnRate: 1.7,
    sight: 60,
    rangeMin: 15,
    rangeMax: 30,
    rocketDamage: 130,
    rocketSpeed: 16,
    rocketAccel: 20,
    rocketTurn: 1.15,
    rocketCooldown: 3.2,
    rocketBlast: 3.6,
  },
  /** Mission ace: an up-armoured, more mobile heavy with a faster rocket lock. */
  boss: {
    ...BASE_TYPE,
    name: 'ACE',
    ap: 2800,
    speed: 4.6,
    accel: 14,
    radius: 2.3,
    height: 5.3,
    turnRate: 2.0,
    sight: 70,
    rangeMin: 12,
    rangeMax: 32,
    boltDamage: 30,
    boltSpeed: 40,
    burstCooldown: 1,
    rocketDamage: 150,
    rocketSpeed: 17,
    rocketAccel: 22,
    rocketTurn: 1.25,
    rocketCooldown: 2.5,
    rocketBlast: 3.8,
  },
  /** COLOSSUS: quadruped siege walker (final boss) — three phases, barrages, salvos, summon and stomp. */
  titan: {
    ...BASE_TYPE,
    name: 'COLOSSUS',
    ap: 9000,
    speed: 3.4,
    accel: 10,
    radius: 4.2,
    height: 7.4,
    turnRate: 0.95,
    sight: 120,
    rangeMin: 8,
    rangeMax: 26,
    boltDamage: 28,
    boltSpeed: 38,
    burstCooldown: 1,
    rocketDamage: 140,
    rocketSpeed: 15,
    rocketAccel: 18,
    rocketTurn: 0.9,
    rocketCooldown: 4.2,
    rocketBlast: 4.6,
  },
  /** Stationary gun emplacement: never moves, tracks the player and fires bursts. */
  turret: {
    ...BASE_TYPE,
    name: 'TURRET',
    ap: 420,
    speed: 0,
    accel: 0,
    radius: 1.8,
    height: 3.2,
    turnRate: 2.4,
    sight: 70,
    rangeMin: 0,
    rangeMax: 70,
    boltDamage: 32,
    boltSpeed: 46,
    boltSpread: 0.035,
    burst: 2,
    burstGap: 0.24,
    burstCooldown: 2.0,
  },
  /** Passive demolition target: a reactor that never moves, alerts or attacks. */
  generator: {
    ...BASE_TYPE,
    name: 'GENERATOR',
    ap: 520,
    speed: 0,
    accel: 0,
    radius: 2.0,
    height: 4.4,
    turnRate: 0,
    sight: 0,
    rangeMin: 0,
    rangeMax: 0,
  },
  /** Hovering attack drone: flies over cover, orbits the player and pecks with short bursts. */
  drone: {
    ...BASE_TYPE,
    name: 'WASP',
    ap: 150,
    speed: 11,
    accel: 34,
    radius: 1.25,
    height: 1.7,
    hover: 5.0,
    turnRate: 6,
    sight: 65,
    rangeMin: 9,
    rangeMax: 18,
    boltDamage: 20,
    boltSpeed: 50,
    boltSpread: 0.055,
    burst: 2,
    burstGap: 0.11,
    burstCooldown: 1.25,
  },
  /** Marksman: keeps its distance, charges up a visible telegraph, then fires a fast rail slug. */
  sniper: {
    ...BASE_TYPE,
    name: 'MARKSMAN',
    ap: 300,
    speed: 4.6,
    accel: 18,
    radius: 1.7,
    height: 4.2,
    turnRate: 2.2,
    sight: 85,
    rangeMin: 24,
    rangeMax: 52,
    boltDamage: 210,
    boltSpeed: 110,
    boltSpread: 0.008,
    burst: 1,
    burstGap: 0,
    burstCooldown: 3.2,
    chargeTime: 1.15,
  },
};

/** Boss combat phases, driven by remaining AP: index 0 = phase 1 (100–66%), 1 = phase 2, 2 = phase 3. */
export interface BossPhaseDef {
  /** Rockets fired per salvo. */
  rocketSalvo: number;
  rocketCooldownMul: number;
  speedMul: number;
  /** Bolt fan: 0 = none. */
  fanCount: number;
  fanSpread: number;
  fanCooldown: number;
  fanDamage: number;
  fanSpeed: number;
}

export interface TitanPhaseDef {
  speedMul: number;
  cannonCd: number;
  cannonBurst: number;
  cannonCount: number;
  cannonSpread: number;
  cannonDamage: number;
  cannonSpeed: number;
  rocketSalvo: number;
  rocketMul: number;
  radialCount: number;
  radialCd: number;
  radialDamage: number;
  radialSpeed: number;
  stompCd: number;
  stompDamage: number;
  stompRadius: number;
}

/** COLOSSUS phases: 1 = siege guns, 2 = radial barrages + drone escort, 3 = overdrive + rusher escort. */
export const TITAN_PHASES: TitanPhaseDef[] = [
  { speedMul: 1.0, cannonCd: 2.6, cannonBurst: 3, cannonCount: 1, cannonSpread: 0, cannonDamage: 28, cannonSpeed: 38, rocketSalvo: 2, rocketMul: 1.0, radialCount: 0, radialCd: 0, radialDamage: 0, radialSpeed: 0, stompCd: 5.0, stompDamage: 130, stompRadius: 11 },
  { speedMul: 1.2, cannonCd: 2.0, cannonBurst: 4, cannonCount: 3, cannonSpread: 0.34, cannonDamage: 30, cannonSpeed: 42, rocketSalvo: 4, rocketMul: 0.8, radialCount: 12, radialCd: 5.5, radialDamage: 26, radialSpeed: 24, stompCd: 4.2, stompDamage: 160, stompRadius: 12 },
  { speedMul: 1.4, cannonCd: 1.5, cannonBurst: 5, cannonCount: 5, cannonSpread: 0.5, cannonDamage: 34, cannonSpeed: 46, rocketSalvo: 6, rocketMul: 0.65, radialCount: 16, radialCd: 4.2, radialDamage: 30, radialSpeed: 27, stompCd: 3.4, stompDamage: 200, stompRadius: 13 },
];

export const BOSS_PHASES: BossPhaseDef[] = [
  { rocketSalvo: 1, rocketCooldownMul: 1.0, speedMul: 1.0, fanCount: 0, fanSpread: 0, fanCooldown: 0, fanDamage: 0, fanSpeed: 0 },
  { rocketSalvo: 2, rocketCooldownMul: 0.8, speedMul: 1.3, fanCount: 5, fanSpread: 0.5, fanCooldown: 4.5, fanDamage: 30, fanSpeed: 40 },
  { rocketSalvo: 3, rocketCooldownMul: 0.62, speedMul: 1.55, fanCount: 7, fanSpread: 0.72, fanCooldown: 3.4, fanDamage: 34, fanSpeed: 44 },
];

export interface AiEnemy extends EnemyTarget {
  kind: EnemyKind;
  name: string;
  yaw: number;
  vx: number;
  vz: number;
  mode: AiMode;
  waypoints: Array<{ x: number; z: number }>;
  wpIndex: number;
  waitTimer: number;
  alertTimer: number;
  fireCooldown: number;
  burstLeft: number;
  burstTimer: number;
  strafeDir: number;
  strafeTimer: number;
  bladeCooldown: number;
  /** >0 while telegraphing a melee strike. */
  bladeWindup: number;
  /** >0 while lunging. */
  bladeLunge: number;
  bladeHitDone: boolean;
  bobPhase: number;
  stuckTimer: number;
  /** Boss only: current phase 1..3 (0 for other kinds). */
  bossPhase: number;
  /** Rockets still queued in the current salvo. */
  salvoLeft: number;
  salvoTimer: number;
  fanCooldown: number;
  /** Sniper only: remaining charge time before the rail shot fires. */
  chargeTimer: number;
  /** Quick evasive sidestep while the player is firing at this unit. */
  evadeTimer: number;
  evadeCooldown: number;
  evadeDir: number;
  /** Rusher: brief hit-and-run back-off after a lunge. */
  retreatTimer: number;
  /** Sniper: relocate to a new firing spot after taking a shot. */
  repositionTimer: number;
  /** Titan: stomp shockwave timers and radial barrage timer. */
  stompCooldown: number;
  stompWindup: number;
  radialCooldown: number;
}

export interface EnemyShot {
  id: number;
  kind: 'bolt' | 'rocket' | 'rail';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  life: number;
  age: number;
  blast: number;
  /** Rocket only: max speed, acceleration, homing turn rate (rad/s). */
  maxSpeed: number;
  accel: number;
  turn: number;
}

export interface AiState {
  shots: EnemyShot[];
  nextShotId: number;
  /** Grace period before patrols start spotting the player (seconds). */
  engageDelay: number;
}

export type AiEvent =
  | { type: 'alert'; id: number; x: number; y: number; z: number }
  | { type: 'enemyFire'; id: number; shotKind: 'bolt' | 'rocket' | 'rail'; x: number; y: number; z: number }
  | { type: 'enemyWindup'; id: number; x: number; y: number; z: number }
  | { type: 'enemySwing'; id: number; hit: boolean; x: number; y: number; z: number }
  | { type: 'enemyDodge'; id: number; x: number; y: number; z: number; dirX: number; dirZ: number }
  | { type: 'explosion'; x: number; y: number; z: number; radius: number }
  | { type: 'bossPhase'; id: number; phase: number; x: number; y: number; z: number }
  | { type: 'summon'; id: number; kind: EnemyKind; x: number; z: number }
  | { type: 'playerHit'; amount: number; x: number; y: number; z: number; killed: boolean };

const PLAYER_HIT_RADIUS = 1.8;
const PLAYER_HIT_CENTER_Y = 2.4;
const PLAYER_RADIUS = 1.25;
const RAIL_HIT_RADIUS = 1.7;
const SALVO_GAP = 0.35;
const SIDE_AGGRO_RADIUS = 48;
const ALLY_ALERT_RADIUS = 32;
const ARENA_LIMIT = 32;
/** Suppression sidestep: how long it lasts, at what range it reacts and how tight the player's aim cone must be. */
const EVADE_TIME = 0.42;
const EVADE_RANGE = 42;
const EVADE_AIM_COS = Math.cos(0.62);

/**
 * Boost-dodge profiles for mech-type units: an incoming aimed shot or homing missile triggers a
 * quick lateral boost burst (`impulse` × unit speed, instant launch speed carried by the glide),
 * settling to `cruise` × speed for the rest of the evade window, then `cooldown` seconds before the
 * next dodge. Drones keep the lighter sidestep (no launch impulse).
 */
const EVADE_PROFILE: Partial<Record<EnemyKind, { impulse: number; cruise: number; cooldown: number }>> = {
  shooter: { impulse: 2.5, cruise: 1.55, cooldown: 1.6 },
  rusher: { impulse: 1.5, cruise: 1.25, cooldown: 1.5 },
  sniper: { impulse: 2.2, cruise: 1.5, cooldown: 2.0 },
  heavy: { impulse: 1.9, cruise: 1.25, cooldown: 2.4 },
  boss: { impulse: 1.8, cruise: 1.2, cooldown: 1.25 },
  drone: { impulse: 0, cruise: 1.55, cooldown: 2.2 },
};

/** True when the probe point `dist` away along (lx, lz) is clear of every collider for this unit. */
function lateralClear(e: AiEnemy, lx: number, lz: number, dist: number, colliders: Box[]): boolean {
  const px = e.x + lx * dist;
  const pz = e.z + lz * dist;
  for (const b of colliders) {
    if (px > b.minX - e.radius && px < b.maxX + e.radius && pz > b.minZ - e.radius && pz < b.maxZ + e.radius) return false;
  }
  return true;
}

export function createEnemy(
  kind: EnemyKind,
  id: number,
  x: number,
  z: number,
  waypoints: Array<{ x: number; z: number }> = [{ x, z }],
  opts: { name?: string; ap?: number } = {},
): AiEnemy {
  const t = ENEMY_TYPES[kind];
  const maxAp = opts.ap ?? t.ap;
  return {
    id,
    kind,
    name: opts.name ?? t.name,
    x,
    y: t.hover,
    z,
    radius: t.radius,
    height: t.height,
    ap: maxAp,
    maxAp,
    alive: true,
    respawnTimer: 0,
    respawns: false,
    yaw: 0,
    vx: 0,
    vz: 0,
    mode: 'patrol',
    waypoints,
    wpIndex: 0,
    waitTimer: 0,
    alertTimer: 0,
    fireCooldown: 0,
    burstLeft: 0,
    burstTimer: 0,
    strafeDir: id % 2 === 0 ? 1 : -1,
    strafeTimer: 0,
    bladeCooldown: 0,
    bladeWindup: 0,
    bladeLunge: 0,
    bladeHitDone: true,
    bobPhase: id * 1.3,
    stuckTimer: 0,
    bossPhase: kind === 'boss' || kind === 'titan' ? 1 : 0,
    salvoLeft: 0,
    salvoTimer: 0,
    fanCooldown: kind === 'boss' ? 1.5 : 0,
    chargeTimer: 0,
    evadeTimer: 0,
    evadeCooldown: 0,
    evadeDir: 1,
    retreatTimer: 0,
    repositionTimer: 0,
    stompCooldown: 0,
    stompWindup: 0,
    radialCooldown: 0,
  };
}

/** Closest distance from point P to segment AB. */
function distPointSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const len2 = abx * abx + aby * aby + abz * abz;
  let u = 0;
  if (len2 > 1e-9) u = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / len2));
  return Math.hypot(px - (ax + abx * u), py - (ay + aby * u), pz - (az + abz * u));
}

function faceYawTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

/** Four hostiles patrolling the arena: two riflemen, a blade rusher and a rocket heavy. */
export function createMission(): { enemies: AiEnemy[]; ai: AiState } {
  const enemies: AiEnemy[] = [
    createEnemy('shooter', 1, -9, -27, [
      { x: -9, z: -27 },
      { x: -16, z: -25 },
      { x: -22, z: -18 },
      { x: -23, z: -10 },
      { x: -16, z: -25 },
    ]),
    createEnemy('shooter', 2, 10, -28, [
      { x: 10, z: -28 },
      { x: 20, z: -25 },
      { x: 23, z: -11 },
      { x: 20, z: -25 },
    ]),
    createEnemy('rusher', 3, 25, 12, [
      { x: 25, z: 12 },
      { x: 20, z: 21 },
      { x: 8, z: 24 },
      { x: 20, z: 21 },
    ]),
    createEnemy('heavy', 4, -25, -6, [
      { x: -25, z: -6 },
      { x: -24, z: -16 },
      { x: -12, z: -25 },
      { x: -24, z: -16 },
    ]),
  ];
  for (const e of enemies) e.yaw = faceYawTo(e.x, e.z, 0, 4);
  // Short grace period so the player has time to lock the mouse before hostiles open fire.
  return { enemies, ai: { shots: [], nextShotId: 1, engageDelay: 2 } };
}

/** Advance enemy AI, movement, projectiles and player damage by one fixed step. */
export function stepAi(
  ai: AiState,
  enemies: AiEnemy[],
  player: MechState,
  combat: CombatState,
  playerFiring: boolean,
  colliders: Box[],
  solids: SolidBox[],
  dt: number,
  /** Playable half-extent of the current map; enemies and projectiles stay inside ±arenaHalf. */
  arenaHalf: number = ARENA_LIMIT,
): AiEvent[] {
  const events: AiEvent[] = [];
  const pCx = player.x;
  const pCy = player.y + PLAYER_HIT_CENTER_Y;
  const pCz = player.z;
  const playerDead = combat.ap <= 0;
  if (ai.engageDelay > 0) ai.engageDelay = Math.max(0, ai.engageDelay - dt);

  const hitPlayer = (amount: number, x: number, y: number, z: number): void => {
    if (combat.ap <= 0) return;
    const dmg = Math.max(1, Math.round(amount));
    combat.ap = Math.max(0, combat.ap - dmg);
    events.push({ type: 'playerHit', amount: dmg, x, y, z, killed: combat.ap <= 0 });
  };

  const alertEnemy = (e: AiEnemy): void => {
    if (!e.alive || e.mode !== 'patrol' || e.kind === 'generator') return;
    e.mode = 'alert';
    e.alertTimer = 0.45 + ((e.id * 13) % 4) * 0.1;
    e.waitTimer = 0;
    events.push({ type: 'alert', id: e.id, x: e.x, y: e.y + e.height * 0.8, z: e.z });
  };

  /** Fire one aimed bolt from the enemy's muzzle (spread inside the type's cone). */
  const spawnBolt = (e: AiEnemy, t: EnemyTypeDef): void => {
    const fwX = -Math.sin(e.yaw);
    const fwZ = -Math.cos(e.yaw);
    const fwdOff = t.hover > 0 ? 1.1 : 1.8;
    const ox = e.x + fwX * fwdOff;
    const oy = e.y + (t.hover > 0 ? 0.85 : 2.9);
    const oz = e.z + fwZ * fwdOff;
    let ax = pCx - ox;
    let ay = pCy - oy;
    let az = pCz - oz;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al;
    ay /= al;
    az /= al;
    const s1 = (Math.random() * 2 - 1) * t.boltSpread;
    const s2 = (Math.random() * 2 - 1) * t.boltSpread;
    ax += Math.cos(e.yaw) * s1;
    az += -Math.sin(e.yaw) * s1;
    ay += s2;
    const l2 = Math.hypot(ax, ay, az) || 1;
    ax /= l2;
    ay /= l2;
    az /= l2;
    ai.shots.push({
      id: ai.nextShotId++,
      kind: 'bolt',
      x: ox,
      y: oy,
      z: oz,
      vx: ax * t.boltSpeed,
      vy: ay * t.boltSpeed,
      vz: az * t.boltSpeed,
      damage: t.boltDamage,
      life: 2.5,
      age: 0,
      blast: 0,
      maxSpeed: t.boltSpeed,
      accel: 0,
      turn: 0,
    });
    events.push({ type: 'enemyFire', id: e.id, shotKind: 'bolt', x: ox, y: oy, z: oz });
  };

  /** Launch one homing rocket from the heavy/ace shoulder rack. */
  const launchRocket = (e: AiEnemy, t: EnemyTypeDef): void => {
    const fwX = -Math.sin(e.yaw);
    const fwZ = -Math.cos(e.yaw);
    const rx = Math.cos(e.yaw);
    const rz = -Math.sin(e.yaw);
    const ox = e.x + fwX * 0.8 - rx * 1.2;
    const oy = e.y + e.height * 0.72;
    const oz = e.z + fwZ * 0.8 - rz * 1.2;
    let ax = pCx - ox;
    let ay = pCy - oy;
    let az = pCz - oz;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al;
    ay /= al;
    az /= al;
    ai.shots.push({
      id: ai.nextShotId++,
      kind: 'rocket',
      x: ox,
      y: oy,
      z: oz,
      vx: ax * 9,
      vy: ay * 9 + 2,
      vz: az * 9,
      damage: t.rocketDamage,
      life: 6,
      age: 0,
      blast: t.rocketBlast,
      maxSpeed: t.rocketSpeed,
      accel: t.rocketAccel,
      turn: t.rocketTurn,
    });
    events.push({ type: 'enemyFire', id: e.id, shotKind: 'rocket', x: ox, y: oy, z: oz });
  };

  /** Marksman rail slug: fast, nearly accurate, checked against a swept segment. */
  const spawnRail = (e: AiEnemy, t: EnemyTypeDef): void => {
    const fwX = -Math.sin(e.yaw);
    const fwZ = -Math.cos(e.yaw);
    const ox = e.x + fwX * 2.4;
    const oy = e.y + e.height * 0.62;
    const oz = e.z + fwZ * 2.4;
    let ax = pCx - ox;
    let ay = pCy - oy;
    let az = pCz - oz;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al;
    ay /= al;
    az /= al;
    const s1 = (Math.random() * 2 - 1) * t.boltSpread;
    const s2 = (Math.random() * 2 - 1) * t.boltSpread;
    ax += Math.cos(e.yaw) * s1;
    az += -Math.sin(e.yaw) * s1;
    ay += s2;
    const l2 = Math.hypot(ax, ay, az) || 1;
    ax /= l2;
    ay /= l2;
    az /= l2;
    ai.shots.push({
      id: ai.nextShotId++,
      kind: 'rail',
      x: ox,
      y: oy,
      z: oz,
      vx: ax * t.boltSpeed,
      vy: ay * t.boltSpeed,
      vz: az * t.boltSpeed,
      damage: t.boltDamage,
      life: 1.6,
      age: 0,
      blast: 0,
      maxSpeed: t.boltSpeed,
      accel: 0,
      turn: 0,
    });
    events.push({ type: 'enemyFire', id: e.id, shotKind: 'rail', x: ox, y: oy, z: oz });
  };

  /** Titan radial barrage: `count` bolts in a full ring around the walker with a slowly rotating offset. */
  const spawnRing = (e: AiEnemy, count: number, damage: number, speed: number): void => {
    const ox = e.x;
    const oy = e.y + e.height * 0.5;
    const oz = e.z;
    const off = e.bobPhase * 1.7;
    for (let i = 0; i < count; i++) {
      const a = off + (i / count) * Math.PI * 2;
      ai.shots.push({
        id: ai.nextShotId++,
        kind: 'bolt',
        x: ox + Math.sin(a) * 3.6,
        y: oy,
        z: oz + Math.cos(a) * 3.6,
        vx: Math.sin(a) * speed,
        vy: 0,
        vz: Math.cos(a) * speed,
        damage,
        life: 3.4,
        age: 0,
        blast: 0,
        maxSpeed: speed,
        accel: 0,
        turn: 0,
      });
    }
    events.push({ type: 'enemyFire', id: e.id, shotKind: 'bolt', x: ox, y: oy, z: oz });
  };

  /** Boss bolt fan: count bolts spread horizontally across `spread` radians, aimed at the player. */
  const spawnFan = (e: AiEnemy, count: number, spread: number, damage: number, speed: number): void => {
    const fwX = -Math.sin(e.yaw);
    const fwZ = -Math.cos(e.yaw);
    const ox = e.x + fwX * 1.6;
    const oy = e.y + e.height * 0.62;
    const oz = e.z + fwZ * 1.6;
    const dx = pCx - ox;
    const dy = pCy - oy;
    const dz = pCz - oz;
    const baseAng = Math.atan2(dx, dz);
    const horiz = Math.hypot(dx, dz) || 1;
    for (let i = 0; i < count; i++) {
      const off = count > 1 ? (i / (count - 1) - 0.5) * spread : 0;
      const ang = baseAng + off;
      const hx = Math.sin(ang) * horiz;
      const hz = Math.cos(ang) * horiz;
      const l = Math.hypot(hx, dy, hz) || 1;
      ai.shots.push({
        id: ai.nextShotId++,
        kind: 'bolt',
        x: ox,
        y: oy,
        z: oz,
        vx: (hx / l) * speed,
        vy: (dy / l) * speed,
        vz: (hz / l) * speed,
        damage,
        life: 2.5,
        age: 0,
        blast: 0,
        maxSpeed: speed,
        accel: 0,
        turn: 0,
      });
    }
    events.push({ type: 'enemyFire', id: e.id, shotKind: 'bolt', x: ox, y: oy, z: oz });
  };

  // --- alerts: taking damage or hearing player gunfire wakes patrols up
  for (const e of enemies) {
    if (e.alive && e.mode === 'patrol' && e.ap < e.maxAp) alertEnemy(e);
  }
  if (playerFiring && !playerDead) {
    for (const e of enemies) {
      if (!e.alive || e.mode !== 'patrol') continue;
      const dx = e.x - player.x;
      const dz = e.z - player.z;
      if (dx * dx + dz * dz < SIDE_AGGRO_RADIUS * SIDE_AGGRO_RADIUS) alertEnemy(e);
    }
  }

  for (const e of enemies) {
    if (!e.alive) {
      e.mode = 'dead';
      continue;
    }
    const t = ENEMY_TYPES[e.kind];
    const isStatic = e.kind === 'turret' || e.kind === 'generator';
    if (t.hover > 0) {
      e.bobPhase += dt * 2.2;
      e.y = t.hover + Math.sin(e.bobPhase) * 0.3;
    } else {
      e.bobPhase += Math.hypot(e.vx, e.vz) * dt * 0.45;
    }
    if (e.kind === 'boss' || e.kind === 'titan') {
      const frac = e.ap / e.maxAp;
      const isTitan = e.kind === 'titan';
      const phase = isTitan ? (frac > 0.7 ? 1 : frac > 0.4 ? 2 : 3) : frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
      if (e.bossPhase === 0) e.bossPhase = 1;
      if (phase > e.bossPhase) {
        e.bossPhase = phase;
        e.fanCooldown = isTitan ? 1.4 : Math.min(e.fanCooldown, 0.8);
        if (isTitan) {
          e.radialCooldown = 1.6;
          e.salvoLeft = 0;
          e.burstLeft = 0;
          e.stompWindup = 0;
          const add: EnemyKind = phase === 2 ? 'drone' : 'rusher';
          events.push(
            { type: 'summon', id: e.id, kind: add, x: e.x + 8, z: e.z + 4 },
            { type: 'summon', id: e.id, kind: add, x: e.x - 8, z: e.z + 4 },
          );
        }
        events.push({ type: 'bossPhase', id: e.id, phase, x: e.x, y: e.y + e.height * 0.6, z: e.z });
      }
    }

    const dxP = player.x - e.x;
    const dzP = player.z - e.z;
    const distP = Math.hypot(dxP, dzP);
    const dirPx = distP > 1e-6 ? dxP / distP : 0;
    const dirPz = distP > 1e-6 ? dzP / distP : 1;

    const chest: Vec3 = { x: e.x, y: e.y + e.height * 0.6, z: e.z };
    const pChest: Vec3 = { x: player.x, y: player.y + 2.6, z: player.z };
    const los = !playerDead && lineOfSight(chest, pChest, solids);

    let dvx = 0;
    let dvz = 0;
    let faceYaw: number | null = null;
    let wantsMove = false;

    if (playerDead && e.mode !== 'patrol') {
      e.mode = 'patrol';
      e.bladeWindup = 0;
      e.bladeLunge = 0;
      e.burstLeft = 0;
      e.chargeTimer = 0;
      e.salvoLeft = 0;
      e.evadeTimer = 0;
      e.retreatTimer = 0;
      e.repositionTimer = 0;
      e.stompWindup = 0;
    }

    // --- patrol: walk between waypoints, detect the player by sight
    if (e.mode === 'patrol') {
      if (e.kind !== 'generator' && !playerDead && ai.engageDelay <= 0 && distP < t.sight && lineOfSight(chest, pChest, solids)) {
        alertEnemy(e);
      } else if (isStatic) {
        // Emplacements and reactors hold their position until alerted (or forever).
      } else if (e.waitTimer > 0) {
        e.waitTimer -= dt;
      } else {
        const wp = e.waypoints[e.wpIndex % e.waypoints.length];
        const wx = wp.x - e.x;
        const wz = wp.z - e.z;
        const wd = Math.hypot(wx, wz);
        if (wd < 1.4) {
          e.wpIndex = (e.wpIndex + 1) % e.waypoints.length;
          e.waitTimer = 1.5;
        } else {
          const ps = t.speed * 0.55;
          dvx = (wx / wd) * ps;
          dvz = (wz / wd) * ps;
          faceYaw = faceYawTo(e.x, e.z, wp.x, wp.z);
          wantsMove = true;
        }
      }
    }

    // --- alert: short reaction delay while turning toward the player
    if (e.mode === 'alert') {
      faceYaw = faceYawTo(e.x, e.z, player.x, player.z);
      e.alertTimer -= dt;
      if (e.alertTimer <= 0) {
        e.mode = 'attack';
        e.strafeTimer = 0;
      }
    }

    // --- attack: type-specific behaviour
    if (e.mode === 'attack') {
      faceYaw = faceYawTo(e.x, e.z, player.x, player.z);
      const fwX = -Math.sin(e.yaw);
      const fwZ = -Math.cos(e.yaw);

      // --- suppression / boost-dodge: aimed gunfire or an incoming homing missile makes the unit
      // break sideways on a burst of boost, like the player's quick dodge.
      if (e.evadeCooldown > 0) e.evadeCooldown -= dt;
      if (e.evadeTimer > 0) e.evadeTimer -= dt;
      if (e.retreatTimer > 0) e.retreatTimer -= dt;
      if (e.repositionTimer > 0) e.repositionTimer -= dt;
      const evadeProf = EVADE_PROFILE[e.kind];
      if (evadeProf && e.evadeTimer <= 0 && e.evadeCooldown <= 0 && !playerDead && e.chargeTimer <= 0) {
        let aimedFire = false;
        if (playerFiring && los && distP < EVADE_RANGE) {
          const pfX = -Math.sin(player.yaw);
          const pfZ = -Math.cos(player.yaw);
          const toEx = e.x - pCx;
          const toEz = e.z - pCz;
          const dE = Math.hypot(toEx, toEz);
          aimedFire = dE > 1e-3 && (toEx * pfX + toEz * pfZ) / dE > EVADE_AIM_COS;
        }
        const incomingMissile = combat.missiles.some((m) => m.targetId === e.id);
        const rusherBusy = e.kind === 'rusher' && (e.bladeWindup > 0 || e.bladeLunge > 0);
        if ((aimedFire || incomingMissile) && !rusherBusy) {
          // Pick the side that has free space ahead (fall back to the id-based side).
          let dir = e.id % 2 === 0 ? 1 : -1;
          if (evadeProf.impulse > 0) {
            const probe = Math.max(2.5, t.speed * evadeProf.impulse * 0.25);
            if (!lateralClear(e, -dirPz * dir, dirPx * dir, probe, colliders) && lateralClear(e, dirPz * dir, -dirPx * dir, probe, colliders)) {
              dir = -dir;
            }
          }
          e.evadeTimer = EVADE_TIME;
          e.evadeDir = dir;
          e.strafeDir *= -1;
          e.strafeTimer = Math.max(e.strafeTimer, 1.4);
          e.evadeCooldown = evadeProf.cooldown + ((e.id * 11) % 7) * 0.1;
          if (evadeProf.impulse > 0) {
            // Boost-dodge launch: instant lateral burst that the glide then carries.
            e.vx = -dirPz * dir * t.speed * evadeProf.impulse;
            e.vz = dirPx * dir * t.speed * evadeProf.impulse;
          }
          events.push({
            type: 'enemyDodge',
            id: e.id,
            x: e.x,
            y: e.y + e.height * 0.6,
            z: e.z,
            dirX: -dirPz * dir,
            dirZ: dirPx * dir,
          });
        }
      }

      if (e.kind === 'shooter') {
        if (!los || distP > t.rangeMax) {
          dvx = dirPx * t.speed;
          dvz = dirPz * t.speed;
          wantsMove = true;
        } else if (distP < t.rangeMin) {
          dvx = -dirPx * t.speed * 0.9;
          dvz = -dirPz * t.speed * 0.9;
          wantsMove = true;
        } else {
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeDir *= -1;
            e.strafeTimer = 1.6 + (((e.id * 7 + Math.floor(Math.abs(e.x))) % 15) * 0.1);
          }
          const sx = -dirPz * e.strafeDir;
          const sz = dirPx * e.strafeDir;
          const mid = (t.rangeMin + t.rangeMax) * 0.5;
          const pull = clamp((mid - distP) * 0.25, -1, 1);
          dvx = (sx + dirPx * pull) * t.speed * 0.75;
          dvz = (sz + dirPz * pull) * t.speed * 0.75;
          wantsMove = true;
        }

        if (e.burstLeft > 0) {
          e.burstTimer -= dt;
          if (e.burstTimer <= 0) {
            e.burstLeft--;
            e.burstTimer = t.burstGap;
            spawnBolt(e, t);
          }
        } else {
          if (e.fireCooldown > 0) e.fireCooldown -= dt;
          const facing = Math.abs(wrapAngle(faceYaw - e.yaw));
          if (e.fireCooldown <= 0 && los && distP < 55 && facing < 0.5 && !playerDead) {
            e.burstLeft = t.burst;
            e.burstTimer = 0;
            e.fireCooldown = t.burstCooldown + t.burst * t.burstGap;
          }
        }
      } else if (e.kind === 'rusher') {
        if (e.bladeLunge > 0) {
          e.bladeLunge -= dt;
          dvx = fwX * t.bladeLungeSpeed;
          dvz = fwZ * t.bladeLungeSpeed;
          wantsMove = true;
          faceYaw = null;
          if (!e.bladeHitDone && !playerDead) {
            const hx = player.x - e.x;
            const hz = player.z - e.z;
            const hd = Math.hypot(hx, hz);
            const inRange = hd < t.bladeRange + PLAYER_RADIUS;
            const inArc = hd < 1.2 || (hx * fwX + hz * fwZ) / hd > t.bladeArcCos;
            if (inRange && inArc) {
              e.bladeHitDone = true;
              hitPlayer(t.bladeDamage, pCx, pCy, pCz);
              events.push({ type: 'enemySwing', id: e.id, hit: true, x: e.x, y: e.y + 2.4, z: e.z });
            }
          }
          if (e.bladeLunge <= 0) {
            // Hit-and-run: after every lunge the rusher backs off briefly before re-engaging.
            e.retreatTimer = 0.5;
            if (!e.bladeHitDone) {
              e.bladeHitDone = true;
              events.push({ type: 'enemySwing', id: e.id, hit: false, x: e.x, y: e.y + 2.4, z: e.z });
            }
          }
        } else if (e.bladeWindup > 0) {
          e.bladeWindup -= dt;
          if (e.bladeWindup <= 0) {
            e.bladeLunge = t.bladeLunge;
            e.bladeHitDone = false;
          }
        } else {
          if (e.bladeCooldown > 0) e.bladeCooldown -= dt;
          if (e.retreatTimer > 0 && distP < 11) {
            dvx = -dirPx * t.speed * 0.95;
            dvz = -dirPz * t.speed * 0.95;
            wantsMove = true;
          } else if (distP > t.rangeMax) {
            dvx = dirPx * t.speed;
            dvz = dirPz * t.speed;
            wantsMove = true;
          } else if (los && e.bladeCooldown <= 0 && !playerDead) {
            e.bladeWindup = t.bladeWindup;
            e.bladeCooldown = t.bladeCooldown;
            events.push({ type: 'enemyWindup', id: e.id, x: e.x, y: e.y + 2.6, z: e.z });
          } else {
            e.strafeTimer -= dt;
            if (e.strafeTimer <= 0) {
              e.strafeDir *= -1;
              e.strafeTimer = 1.2 + ((e.id * 5 + Math.floor(Math.abs(e.z))) % 9) * 0.1;
            }
            const sx = -dirPz * e.strafeDir;
            const sz = dirPx * e.strafeDir;
            const radial = distP < t.rangeMin ? -0.8 : 0.15;
            dvx = (sx + dirPx * radial) * t.speed * 0.55;
            dvz = (sz + dirPz * radial) * t.speed * 0.55;
            wantsMove = true;
          }
        }
      } else if (e.kind === 'drone') {
        // hovering drone: closes to burst range, then orbits while pecking with short bursts
        if (!los || distP > t.rangeMax) {
          dvx = dirPx * t.speed;
          dvz = dirPz * t.speed;
          wantsMove = true;
        } else if (distP < t.rangeMin) {
          dvx = -dirPx * t.speed * 0.8;
          dvz = -dirPz * t.speed * 0.8;
          wantsMove = true;
        } else {
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeDir *= -1;
            e.strafeTimer = 1.2 + (((e.id * 7 + Math.floor(Math.abs(e.x))) % 9) * 0.1);
          }
          const sx = -dirPz * e.strafeDir;
          const sz = dirPx * e.strafeDir;
          const mid = (t.rangeMin + t.rangeMax) * 0.5;
          const pull = clamp((mid - distP) * 0.2, -1, 1);
          dvx = (sx + dirPx * pull * 0.5) * t.speed * 0.85;
          dvz = (sz + dirPz * pull * 0.5) * t.speed * 0.85;
          wantsMove = true;
        }
        if (e.burstLeft > 0) {
          e.burstTimer -= dt;
          if (e.burstTimer <= 0) {
            e.burstLeft--;
            e.burstTimer = t.burstGap;
            spawnBolt(e, t);
          }
        } else {
          if (e.fireCooldown > 0) e.fireCooldown -= dt;
          const facing = Math.abs(wrapAngle(faceYaw - e.yaw));
          if (e.fireCooldown <= 0 && los && distP < 50 && facing < 0.6 && !playerDead) {
            e.burstLeft = t.burst;
            e.burstTimer = 0;
            e.fireCooldown = t.burstCooldown + t.burst * t.burstGap;
          }
        }
      } else if (e.kind === 'sniper') {
        // marksman: holds range, braces during a charge-up, then fires a rail slug
        if (e.chargeTimer > 0) {
          // braced while charging: no movement
        } else if (e.repositionTimer > 0) {
          // relocate to a fresh firing spot after a shot
          dvx = -dirPz * e.strafeDir * t.speed * 1.7;
          dvz = dirPx * e.strafeDir * t.speed * 1.7;
          wantsMove = true;
        } else if (!los || distP > t.rangeMax) {
          dvx = dirPx * t.speed;
          dvz = dirPz * t.speed;
          wantsMove = true;
        } else if (distP < t.rangeMin) {
          dvx = -dirPx * t.speed * 0.9;
          dvz = -dirPz * t.speed * 0.9;
          wantsMove = true;
        } else {
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeDir *= -1;
            e.strafeTimer = 1.8 + (((e.id * 5 + Math.floor(Math.abs(e.x))) % 9) * 0.1);
          }
          dvx = -dirPz * e.strafeDir * t.speed * 0.35;
          dvz = dirPx * e.strafeDir * t.speed * 0.35;
          wantsMove = true;
        }
        if (e.chargeTimer > 0) {
          e.chargeTimer -= dt;
          if (!los || playerDead) {
            e.chargeTimer = 0;
            e.fireCooldown = 0.6;
          } else if (e.chargeTimer <= 0) {
            e.chargeTimer = 0;
            spawnRail(e, t);
            e.fireCooldown = t.burstCooldown;
            e.repositionTimer = 0.9;
            e.strafeDir *= -1;
          }
        } else {
          if (e.fireCooldown > 0) e.fireCooldown -= dt;
          const facing = Math.abs(wrapAngle(faceYaw - e.yaw));
          if (e.fireCooldown <= 0 && los && !playerDead && distP < t.rangeMax + 12 && facing < 0.12) {
            e.chargeTimer = t.chargeTime;
            events.push({
              type: 'enemyWindup',
              id: e.id,
              x: e.x + fwX * 2.2,
              y: e.y + e.height * 0.62,
              z: e.z + fwZ * 2.2,
            });
          }
        }
      } else if (e.kind === 'heavy' || e.kind === 'boss') {
        // heavy / ace: slow advance, slow strafe, homing rocket salvos (the ace escalates by phase)
        const ph = e.kind === 'boss' ? BOSS_PHASES[clamp(e.bossPhase - 1, 0, 2)] : null;
        const mspd = t.speed * (ph ? ph.speedMul : 1);
        if (!los || distP > t.rangeMax) {
          dvx = dirPx * mspd;
          dvz = dirPz * mspd;
          wantsMove = true;
        } else if (distP < t.rangeMin) {
          dvx = -dirPx * mspd * 0.8;
          dvz = -dirPz * mspd * 0.8;
          wantsMove = true;
        } else {
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeDir *= -1;
            e.strafeTimer = 2.4 + (((e.id * 3 + Math.floor(Math.abs(e.x))) % 9) * 0.1);
          }
          dvx = -dirPz * e.strafeDir * mspd * 0.4;
          dvz = dirPx * e.strafeDir * mspd * 0.4;
          wantsMove = true;
        }
        if (e.fireCooldown > 0) e.fireCooldown -= dt;
        if (ph && e.fanCooldown > 0) e.fanCooldown -= dt;
        const facing = Math.abs(wrapAngle(faceYaw - e.yaw));

        // queued rockets of the current salvo
        if (e.salvoLeft > 0) {
          if (playerDead) {
            e.salvoLeft = 0;
          } else {
            e.salvoTimer -= dt;
            if (e.salvoTimer <= 0) {
              e.salvoLeft--;
              e.salvoTimer = SALVO_GAP;
              launchRocket(e, t);
            }
          }
        }
        if (e.fireCooldown <= 0 && los && !playerDead && distP < 65 && facing < 0.35 && e.salvoLeft <= 0) {
          const salvo = ph ? ph.rocketSalvo : 1;
          e.fireCooldown =
            t.rocketCooldown * (ph ? ph.rocketCooldownMul : 1) + ((e.id * 7) % 5) * 0.12 + (salvo - 1) * SALVO_GAP;
          launchRocket(e, t);
          e.salvoLeft = salvo - 1;
          e.salvoTimer = SALVO_GAP;
        }
        // phase 2+: defensive bolt fan
        if (ph && ph.fanCount > 0 && e.fanCooldown <= 0 && los && !playerDead && distP < 55 && facing < 0.5) {
          e.fanCooldown = ph.fanCooldown;
          spawnFan(e, ph.fanCount, ph.fanSpread, ph.fanDamage, ph.fanSpeed);
        }
      } else if (e.kind === 'titan') {
        // COLOSSUS: walking siege platform. Phases escalate cannons, radial barrages, rocket salvos,
        // a close-range stomp shockwave and summon escorts (drones in phase 2, rushers in phase 3).
        const tp = TITAN_PHASES[clamp(e.bossPhase - 1, 0, 2)];
        const mspd = t.speed * tp.speedMul;
        if (!los || distP > t.rangeMax) {
          dvx = dirPx * mspd;
          dvz = dirPz * mspd;
          wantsMove = true;
        } else if (distP < t.rangeMin) {
          dvx = -dirPx * mspd * 0.7;
          dvz = -dirPz * mspd * 0.7;
          wantsMove = true;
        } else {
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeDir *= -1;
            e.strafeTimer = 3.2 + ((e.id * 3) % 5) * 0.2;
          }
          dvx = -dirPz * e.strafeDir * mspd * 0.5;
          dvz = dirPx * e.strafeDir * mspd * 0.5;
          wantsMove = true;
        }
        if (e.fireCooldown > 0) e.fireCooldown -= dt;
        if (e.fanCooldown > 0) e.fanCooldown -= dt;
        if (e.radialCooldown > 0) e.radialCooldown -= dt;
        if (e.stompCooldown > 0) e.stompCooldown -= dt;
        const facing = Math.abs(wrapAngle(faceYaw - e.yaw));
        // queued rockets of the current salvo
        if (e.salvoLeft > 0) {
          if (playerDead) {
            e.salvoLeft = 0;
          } else {
            e.salvoTimer -= dt;
            if (e.salvoTimer <= 0) {
              e.salvoLeft--;
              e.salvoTimer = 0.28;
              launchRocket(e, t);
            }
          }
        }
        // twin-cannon bursts (fan widens with every phase)
        if (e.burstLeft > 0) {
          e.burstTimer -= dt;
          if (e.burstTimer <= 0) {
            e.burstLeft--;
            e.burstTimer = 0.22;
            spawnFan(e, tp.cannonCount, tp.cannonSpread, tp.cannonDamage, tp.cannonSpeed);
          }
        } else if (e.fireCooldown <= 0 && los && !playerDead && distP < 70 && facing < 0.4) {
          e.burstLeft = tp.cannonBurst;
          e.burstTimer = 0;
          e.fireCooldown = tp.cannonCd;
        }
        // rocket salvos
        if (e.fanCooldown <= 0 && e.salvoLeft <= 0 && los && !playerDead && distP < 75 && facing < 0.55) {
          e.fanCooldown = t.rocketCooldown * tp.rocketMul;
          launchRocket(e, t);
          e.salvoLeft = tp.rocketSalvo - 1;
          e.salvoTimer = 0.28;
        }
        // phase 2+: radial bolt rings
        if (tp.radialCount > 0 && e.radialCooldown <= 0 && los && !playerDead && distP < 65) {
          e.radialCooldown = tp.radialCd;
          spawnRing(e, tp.radialCount, tp.radialDamage, tp.radialSpeed);
        }
        // stomp shockwave when the player hugs the hull
        if (e.stompWindup > 0) {
          e.stompWindup -= dt;
          if (e.stompWindup <= 0) {
            const rad = tp.stompRadius;
            events.push({ type: 'explosion', x: e.x, y: 1.0, z: e.z, radius: rad });
            if (!playerDead && distP < rad) {
              const k = clamp(1 - distP / rad, 0.3, 1);
              hitPlayer(tp.stompDamage * k, e.x, e.y + 1, e.z);
            }
          }
        } else if (e.stompCooldown <= 0 && !playerDead && distP < tp.stompRadius * 0.85) {
          e.stompWindup = 0.6;
          e.stompCooldown = tp.stompCd;
          events.push({ type: 'enemyWindup', id: e.id, x: e.x, y: e.y + 1.2, z: e.z });
        }
      } else if (e.kind === 'turret') {
        // turret: stationary; turns toward the player and fires bursts once on target
        if (e.burstLeft > 0) {
          e.burstTimer -= dt;
          if (e.burstTimer <= 0) {
            e.burstLeft--;
            e.burstTimer = t.burstGap;
            spawnBolt(e, t);
          }
        } else {
          if (e.fireCooldown > 0) e.fireCooldown -= dt;
          const facing = faceYaw != null ? Math.abs(wrapAngle(faceYaw - e.yaw)) : 1;
          if (e.fireCooldown <= 0 && los && distP < t.rangeMax && facing < 0.5 && !playerDead) {
            e.burstLeft = t.burst;
            e.burstTimer = 0;
            e.fireCooldown = t.burstCooldown + t.burst * t.burstGap;
          }
        }
      }
    }

    // --- evasive sidestep / boost-dodge overrides normal movement (still facing the player)
    const evadeKindProf = EVADE_PROFILE[e.kind];
    if (e.mode === 'attack' && evadeKindProf && e.evadeTimer > 0 && e.bladeLunge <= 0 && e.chargeTimer <= 0) {
      const cruise = evadeKindProf.cruise;
      dvx = -dirPz * e.evadeDir * t.speed * cruise;
      dvz = dirPx * e.evadeDir * t.speed * cruise;
      wantsMove = true;
    }

    // --- turning, acceleration, integration and collisions
    if (faceYaw != null) {
      const diff = wrapAngle(faceYaw - e.yaw);
      const maxTurn = t.turnRate * dt;
      e.yaw = wrapAngle(e.yaw + clamp(diff, -maxTurn, maxTurn));
    }
    const phaseDef =
      e.kind === 'boss'
        ? BOSS_PHASES[clamp(e.bossPhase - 1, 0, 2)]
        : e.kind === 'titan'
          ? TITAN_PHASES[clamp(e.bossPhase - 1, 0, 2)]
          : null;
    // Evasive sidesteps accelerate much harder so the juke reads as a sharp, sudden break.
    const evadeAcc = e.evadeTimer > 0 ? 2.4 : 1;
    const acc = t.accel * (phaseDef ? phaseDef.speedMul : 1) * evadeAcc * dt;
    const ddx = dvx - e.vx;
    const ddz = dvz - e.vz;
    const dl = Math.hypot(ddx, ddz);
    if (dl <= acc) {
      e.vx = dvx;
      e.vz = dvz;
    } else {
      e.vx += (ddx / dl) * acc;
      e.vz += (ddz / dl) * acc;
    }
    const x0 = e.x;
    const z0 = e.z;
    e.x += e.vx * dt;
    e.z += e.vz * dt;
    for (const b of colliders) collideCircle(e, b, t.radius);
    e.x = clamp(e.x, -arenaHalf + t.radius, arenaHalf - t.radius);
    e.z = clamp(e.z, -arenaHalf + t.radius, arenaHalf - t.radius);

    const moved = Math.hypot(e.x - x0, e.z - z0);
    const stuck = wantsMove && moved < t.speed * 0.2 * dt;
    if (stuck) {
      e.stuckTimer += dt;
      if (e.stuckTimer > 0.7) {
        e.stuckTimer = 0;
        if (e.mode === 'patrol') {
          e.wpIndex = (e.wpIndex + 1) % e.waypoints.length;
          e.waitTimer = 0.3;
        } else {
          e.strafeDir *= -1;
          e.strafeTimer = Math.max(e.strafeTimer, 1.2);
        }
      }
    } else {
      e.stuckTimer = 0;
    }
  }

  // --- squad alert: patrols near an alerted ally join the fight
  for (const e of enemies) {
    if (!e.alive || e.mode === 'patrol') continue;
    for (const other of enemies) {
      if (!other.alive || other.mode !== 'patrol') continue;
      const dx = other.x - e.x;
      const dz = other.z - e.z;
      if (dx * dx + dz * dz < ALLY_ALERT_RADIUS * ALLY_ALERT_RADIUS) alertEnemy(other);
    }
  }

  // --- keep enemies from stacking on top of each other
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j];
      if (!b.alive) continue;
      // Static emplacements / reactors are bolted to the ground and never pushed around.
      if (a.kind === 'turret' || a.kind === 'generator' || b.kind === 'turret' || b.kind === 'generator') continue;
      // Ground units and flyers do not collide with each other.
      if ((ENEMY_TYPES[a.kind].hover > 0) !== (ENEMY_TYPES[b.kind].hover > 0)) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const minD = a.radius + b.radius + 0.4;
      if (d < minD && d > 1e-4) {
        const push = (minD - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x = clamp(a.x - nx * push, -arenaHalf + a.radius, arenaHalf - a.radius);
        a.z = clamp(a.z - nz * push, -arenaHalf + a.radius, arenaHalf - a.radius);
        b.x = clamp(b.x + nx * push, -arenaHalf + b.radius, arenaHalf - b.radius);
        b.z = clamp(b.z + nz * push, -arenaHalf + b.radius, arenaHalf - b.radius);
      }
    }
  }

  // --- the player cannot walk through enemy hulls (flyers pass overhead)
  for (const e of enemies) {
    if (!e.alive || ENEMY_TYPES[e.kind].hover > 0) continue;
    const dx = player.x - e.x;
    const dz = player.z - e.z;
    const d = Math.hypot(dx, dz);
    const minD = e.radius + PLAYER_RADIUS;
    if (d < minD) {
      const nx = d > 1e-4 ? dx / d : 1;
      const nz = d > 1e-4 ? dz / d : 0;
      player.x = e.x + nx * minD;
      player.z = e.z + nz * minD;
      const vn = player.vx * nx + player.vz * nz;
      if (vn < 0) {
        player.vx -= vn * nx;
        player.vz -= vn * nz;
      }
    }
  }

  // --- enemy projectiles
  if (ai.shots.length > 0) {
    const explodeShot = (s: EnemyShot): void => {
      const ex = s.x;
      const ey = Math.max(0.3, s.y);
      const ez = s.z;
      events.push({ type: 'explosion', x: ex, y: ey, z: ez, radius: s.blast });
      const d = Math.hypot(pCx - ex, pCy - ey, pCz - ez);
      if (!playerDead && d < s.blast + PLAYER_RADIUS) {
        const f = clamp(1 - Math.max(0, d - 1.5) / s.blast, 0.4, 1);
        hitPlayer(s.damage * f, pCx, pCy, pCz);
      }
    };
    const keep: EnemyShot[] = [];
    for (const s of ai.shots) {
      s.life -= dt;
      s.age += dt;
      if (s.kind === 'rocket' && !playerDead) {
        let sp = Math.hypot(s.vx, s.vy, s.vz);
        if (sp < 1e-6) sp = 1;
        let ux = s.vx / sp;
        let uy = s.vy / sp;
        let uz = s.vz / sp;
        let tx = pCx - s.x;
        let ty = pCy - s.y;
        let tz = pCz - s.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const k = Math.min(1, s.turn * dt);
        ux += (tx - ux) * k;
        uy += (ty - uy) * k;
        uz += (tz - uz) * k;
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul;
        uy /= ul;
        uz /= ul;
        sp = Math.min(s.maxSpeed, sp + s.accel * dt);
        s.vx = ux * sp;
        s.vy = uy * sp;
        s.vz = uz * sp;
      }
      const px = s.x;
      const py = s.y;
      const pz = s.z;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const pd = Math.hypot(s.x - pCx, s.y - pCy, s.z - pCz);
      const sweptRail =
        s.kind === 'rail' && distPointSegment(pCx, pCy, pCz, px, py, pz, s.x, s.y, s.z) < RAIL_HIT_RADIUS;
      if (!playerDead && (pd < PLAYER_HIT_RADIUS || sweptRail)) {
        if (s.kind === 'rocket') {
          explodeShot(s);
        } else {
          hitPlayer(s.damage, s.x, s.y, s.z);
        }
        continue;
      }

      let dead = s.life <= 0;
      if (!dead && (s.y <= 0.15 || s.x < -arenaHalf || s.x > arenaHalf || s.z < -arenaHalf || s.z > arenaHalf)) {
        dead = true;
      }
      if (!dead && s.age > 0.08) {
        for (const b of solids) {
          if (s.x >= b.minX && s.x <= b.maxX && s.y >= b.minY && s.y <= b.maxY && s.z >= b.minZ && s.z <= b.maxZ) {
            dead = true;
            break;
          }
        }
      }
      if (dead) {
        if (s.kind === 'rocket') explodeShot(s);
        continue;
      }
      keep.push(s);
    }
    ai.shots = keep;
  }

  return events;
}
