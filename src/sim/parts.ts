// Per-body-part customisation (Armored Core style): separate head, core, arms and legs variants
// layered on top of a frame. Each non-stock part trades bonuses for drawbacks. Pure logic.

import type { ArmsId, Build, CoreId, HeadId, LegsId, Loadout } from './build.ts';
import type { MechStats } from './mech.ts';

export type PartSlot = 'head' | 'core' | 'arms' | 'legs';
export const PART_SLOTS: PartSlot[] = ['head', 'core', 'arms', 'legs'];

export interface PartMods {
  apMul?: number;
  energyMaxMul?: number;
  energyRegenMul?: number;
  boostSpeedMul?: number;
  boostDrainMul?: number;
  jumpMul?: number;
  airAccelMul?: number;
  turnRateMul?: number;
  maxSpeedMul?: number;
  strafeSpeedMul?: number;
  dodgeCooldownMul?: number;
  dodgeSpeedMul?: number;
  /** Weapon spread multiplier (below 1 = more accurate). */
  spreadMul?: number;
  reloadMul?: number;
  magazineMul?: number;
  bladeDamageMul?: number;
  bladeCooldownMul?: number;
  lockRangeMul?: number;
  /** Passive AP repair per second out of combat. */
  apRegen?: number;
}

export interface PartDef<Id extends string = string> {
  id: Id;
  code: string;
  name: string;
  desc: string;
  /** Shop price in credits; 0 = stock part (always owned). */
  cost: number;
  mods: PartMods;
}

export const HEADS: PartDef<HeadId>[] = [
  { id: 'std', code: 'HD-00', name: 'STANDARD', desc: 'Stock sensor head. No modifiers.', cost: 0, mods: {} },
  {
    id: 'scout',
    code: 'HD-14',
    name: 'OBSERVER',
    desc: 'Long-range optics: +35% lock range, -10% spread. -3% max AP.',
    cost: 3500,
    mods: { lockRangeMul: 1.35, spreadMul: 0.9, apMul: 0.97 },
  },
  {
    id: 'gunner',
    code: 'HD-25',
    name: 'GUNNER',
    desc: 'Fire-control computer: -22% spread, -12% reload time. -8% energy regen.',
    cost: 4000,
    mods: { spreadMul: 0.78, reloadMul: 0.88, energyRegenMul: 0.92 },
  },
  {
    id: 'aegis',
    code: 'HD-40',
    name: 'AEGIS',
    desc: 'Hardened command head: +6% max AP and +4 AP/s repair out of combat. +10% spread, -10% lock range.',
    cost: 5500,
    mods: { apMul: 1.06, apRegen: 4, spreadMul: 1.1, lockRangeMul: 0.9 },
  },
];

export const CORES: PartDef<CoreId>[] = [
  { id: 'std', code: 'CO-00', name: 'STANDARD', desc: 'Stock torso block. No modifiers.', cost: 0, mods: {} },
  {
    id: 'bastion',
    code: 'CO-21',
    name: 'BASTION',
    desc: 'Composite siege torso: +14% max AP. -5% speed and boost speed.',
    cost: 7000,
    mods: { apMul: 1.14, maxSpeedMul: 0.95, boostSpeedMul: 0.95 },
  },
  {
    id: 'reactor',
    code: 'CO-33',
    name: 'REACTOR',
    desc: 'High-output reactor: +25% energy capacity, +20% energy regen. -6% max AP.',
    cost: 6500,
    mods: { energyMaxMul: 1.25, energyRegenMul: 1.2, apMul: 0.94 },
  },
  {
    id: 'hunter',
    code: 'CO-45',
    name: 'HUNTER',
    desc: 'Light hunter torso: +8% boost speed and turn rate. -5% max AP.',
    cost: 6000,
    mods: { boostSpeedMul: 1.08, turnRateMul: 1.08, apMul: 0.95 },
  },
];

export const ARMS: PartDef<ArmsId>[] = [
  { id: 'std', code: 'AR-00', name: 'STANDARD', desc: 'Stock manipulator arms. No modifiers.', cost: 0, mods: {} },
  {
    id: 'marksman',
    code: 'AR-17',
    name: 'MARKSMAN',
    desc: 'Stabilised arms: -20% weapon spread, -8% reload time. -10% blade damage.',
    cost: 4500,
    mods: { spreadMul: 0.8, reloadMul: 0.92, bladeDamageMul: 0.9 },
  },
  {
    id: 'brawler',
    code: 'AR-29',
    name: 'BRAWLER',
    desc: 'Melee-spec arms: +30% blade damage, -12% blade cooldown. +12% weapon spread.',
    cost: 5500,
    mods: { bladeDamageMul: 1.3, bladeCooldownMul: 0.88, spreadMul: 1.12 },
  },
  {
    id: 'hauler',
    code: 'AR-36',
    name: 'HAULER',
    desc: 'Ammo-hauler arms: +25% magazine size. +15% reload time, +8% boost drain.',
    cost: 5000,
    mods: { magazineMul: 1.25, reloadMul: 1.15, boostDrainMul: 1.08 },
  },
];

export const LEGS: PartDef<LegsId>[] = [
  { id: 'std', code: 'LG-00', name: 'STANDARD', desc: 'Stock biped legs. No modifiers.', cost: 0, mods: {} },
  {
    id: 'sprinter',
    code: 'LG-14',
    name: 'SPRINTER',
    desc: 'Light racing legs: +12% ground speed, +10% strafe speed. -7% max AP.',
    cost: 5000,
    mods: { maxSpeedMul: 1.12, strafeSpeedMul: 1.1, apMul: 0.93 },
  },
  {
    id: 'strider',
    code: 'LG-27',
    name: 'STRIDER',
    desc: 'Jump-spec legs: +18% jump power, +25% air control, +8% dodge speed. -4% max AP.',
    cost: 5000,
    mods: { jumpMul: 1.18, airAccelMul: 1.25, dodgeSpeedMul: 1.08, apMul: 0.96 },
  },
  {
    id: 'anchor',
    code: 'LG-39',
    name: 'ANCHOR',
    desc: 'Anchored combat legs: +10% max AP, +12% turn rate, -15% dodge cooldown. -7% ground speed.',
    cost: 6000,
    mods: { apMul: 1.1, turnRateMul: 1.12, dodgeCooldownMul: 0.85, maxSpeedMul: 0.93 },
  },
];

export const PARTS: Record<PartSlot, PartDef[]> = { head: HEADS, core: CORES, arms: ARMS, legs: LEGS };

/** Shop item id for a non-stock part, e.g. head + scout -> "head_scout". */
export function partShopId(slot: PartSlot, id: string): string {
  return `${slot}_${id}`;
}

export function getPart<Slot extends PartSlot>(slot: Slot, id: string): PartDef<Slot extends 'head' ? HeadId : Slot extends 'core' ? CoreId : Slot extends 'arms' ? ArmsId : LegsId> | undefined {
  return PARTS[slot].find((p) => p.id === id) as PartDef<Slot extends 'head' ? HeadId : Slot extends 'core' ? CoreId : Slot extends 'arms' ? ArmsId : LegsId> | undefined;
}

export function isPartChoice(slot: PartSlot, value: unknown): value is string {
  return typeof value === 'string' && PARTS[slot].some((p) => p.id === value);
}

export interface PartEffects {
  /** Frame stats after part modifiers. */
  stats: MechStats;
  /** Weapon loadout after part modifiers (spread, reload, magazines, blade). */
  loadout: Loadout;
  /** Maximum AP multiplier from parts (core / legs / head). */
  apMul: number;
  /** Passive AP repair per second out of combat from parts (0 = none). */
  apRegen: number;
  /** Lock-on range multiplier. */
  lockRangeMul: number;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Apply the equipped head/core/arms/legs variants to frame stats and the resolved loadout.
 * Pure: inputs are not mutated, stock parts are a no-op.
 */
export function applyParts(
  stats: MechStats,
  loadout: Loadout,
  parts: Pick<Build, 'head' | 'core' | 'arms' | 'legs'>,
): PartEffects {
  const equipped: PartMods[] = [];
  for (const slot of PART_SLOTS) {
    const id = parts[slot] ?? 'std';
    const def = PARTS[slot].find((p) => p.id === id);
    if (def && def.id !== 'std') equipped.push(def.mods);
  }

  // Stock parts are a true no-op: keep the original stats/loadout references untouched.
  if (equipped.length === 0) return { stats, loadout, apMul: 1, apRegen: 0, lockRangeMul: 1 };

  let apMul = 1;
  let energyMaxMul = 1;
  let energyRegenMul = 1;
  let boostSpeedMul = 1;
  let boostDrainMul = 1;
  let jumpMul = 1;
  let airAccelMul = 1;
  let turnRateMul = 1;
  let maxSpeedMul = 1;
  let strafeSpeedMul = 1;
  let dodgeCooldownMul = 1;
  let dodgeSpeedMul = 1;
  let spreadMul = 1;
  let reloadMul = 1;
  let magazineMul = 1;
  let bladeDamageMul = 1;
  let bladeCooldownMul = 1;
  let lockRangeMul = 1;
  let apRegen = 0;

  for (const m of equipped) {
    apMul *= m.apMul ?? 1;
    energyMaxMul *= m.energyMaxMul ?? 1;
    energyRegenMul *= m.energyRegenMul ?? 1;
    boostSpeedMul *= m.boostSpeedMul ?? 1;
    boostDrainMul *= m.boostDrainMul ?? 1;
    jumpMul *= m.jumpMul ?? 1;
    airAccelMul *= m.airAccelMul ?? 1;
    turnRateMul *= m.turnRateMul ?? 1;
    maxSpeedMul *= m.maxSpeedMul ?? 1;
    strafeSpeedMul *= m.strafeSpeedMul ?? 1;
    dodgeCooldownMul *= m.dodgeCooldownMul ?? 1;
    dodgeSpeedMul *= m.dodgeSpeedMul ?? 1;
    spreadMul *= m.spreadMul ?? 1;
    reloadMul *= m.reloadMul ?? 1;
    magazineMul *= m.magazineMul ?? 1;
    bladeDamageMul *= m.bladeDamageMul ?? 1;
    bladeCooldownMul *= m.bladeCooldownMul ?? 1;
    lockRangeMul *= m.lockRangeMul ?? 1;
    apRegen += m.apRegen ?? 0;
  }

  const s: MechStats = { ...stats };
  s.energyMax *= energyMaxMul;
  s.energyRegen *= energyRegenMul;
  s.boostSpeed *= boostSpeedMul;
  s.boostDrain *= boostDrainMul;
  s.jumpSpeed *= jumpMul;
  s.airAccel *= airAccelMul;
  s.turnRate *= turnRateMul;
  s.maxSpeed *= maxSpeedMul;
  s.strafeSpeed *= strafeSpeedMul;
  s.dodgeCooldown *= dodgeCooldownMul;
  s.dodgeSpeed *= dodgeSpeedMul;

  const rifle = { ...loadout.rifle };
  const missile = { ...loadout.missile };
  const blade = { ...loadout.blade };
  if (magazineMul !== 1) {
    rifle.mag = Math.max(1, Math.round(rifle.mag * magazineMul));
    missile.mag = Math.max(1, Math.round(missile.mag * magazineMul));
  }
  if (reloadMul !== 1) {
    rifle.reload = round2(rifle.reload * reloadMul);
    missile.reload = round2(missile.reload * reloadMul);
  }
  if (spreadMul !== 1) rifle.spreadFree = Math.round(rifle.spreadFree * spreadMul * 10000) / 10000;
  if (bladeDamageMul !== 1) blade.damage = Math.round(blade.damage * bladeDamageMul);
  if (bladeCooldownMul !== 1) blade.cooldown = round2(blade.cooldown * bladeCooldownMul);

  return {
    stats: s,
    loadout: { ...loadout, rifle, missile, blade },
    apMul,
    apRegen,
    lockRangeMul,
  };
}
