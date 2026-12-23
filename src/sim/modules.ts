// Passive modules (chips): bought in the supply shop, slotted into three hangar slots.
// Pure logic (no DOM): every module tweaks frame stats, weapon loadout numbers or run-level effects.

import type { Loadout } from './build.ts';
import type { MechStats } from './mech.ts';
import type { Progress } from './missions.ts';

export type ModuleId =
  | 'armor'
  | 'capacitor'
  | 'booster'
  | 'vernier'
  | 'servo'
  | 'ammo'
  | 'blade'
  | 'repair'
  | 'salvage';

export interface ModuleDef {
  id: ModuleId;
  code: string;
  name: string;
  desc: string;
  /** Shop price in credits. */
  cost: number;
}

export const MODULE_ORDER: ModuleId[] = [
  'armor',
  'capacitor',
  'booster',
  'vernier',
  'servo',
  'ammo',
  'blade',
  'repair',
  'salvage',
];

export const MODULE_SLOTS = 3;
/** Nano repair: AP per second once out of combat. */
export const REPAIR_RATE = 8;
/** Nano repair: seconds without taking damage before repairs start. */
export const REPAIR_DELAY = 5;

export const MODULE_DEFS: Record<ModuleId, ModuleDef> = {
  armor: { id: 'armor', code: 'M-01', name: 'ARMOR PLATING', desc: 'Ablative plating: +15% maximum AP.', cost: 5000 },
  capacitor: { id: 'capacitor', code: 'M-02', name: 'EN CAPACITOR', desc: 'Larger cells: +20% energy capacity, +15% regen.', cost: 4500 },
  booster: { id: 'booster', code: 'M-03', name: 'BOOST TUNER', desc: 'Boost tuning: +12% boost speed, -15% boost drain.', cost: 4500 },
  vernier: { id: 'vernier', code: 'M-04', name: 'VERNIER KIT', desc: 'Dodge kit: -20% dodge cooldown, +10% dodge distance.', cost: 4000 },
  servo: { id: 'servo', code: 'M-05', name: 'SERVO ASSIST', desc: 'Actuator tuning: +10% turn rate, +10% ground accel and brake.', cost: 4500 },
  ammo: { id: 'ammo', code: 'M-06', name: 'AMMO DRUMS', desc: 'Larger drums: +30% magazines, -15% reload time.', cost: 4000 },
  blade: { id: 'blade', code: 'M-07', name: 'BLADE AMPLIFIER', desc: 'Amplified edge: +20% blade damage, -20% blade cooldown.', cost: 5000 },
  repair: { id: 'repair', code: 'M-08', name: 'NANO REPAIR', desc: `Repairs ${REPAIR_RATE} AP/s after ${REPAIR_DELAY}s without taking damage.`, cost: 6000 },
  salvage: { id: 'salvage', code: 'M-09', name: 'SALVAGE RIG', desc: 'Battle salvage: +25% credits from victories.', cost: 4000 },
};

export function isModuleId(v: unknown): v is ModuleId {
  return typeof v === 'string' && v in MODULE_DEFS;
}

/** Shop item id that unlocks a module (see SHOP_ITEMS in shop.ts). */
export function moduleShopId(id: ModuleId): string {
  return `mod_${id}`;
}

/** True when the module's shop item is in Progress.owned. */
export function isModuleOwned(progress: Progress, id: ModuleId): boolean {
  return Array.isArray(progress.owned) && (progress.owned as string[]).includes(moduleShopId(id));
}

export type ModuleSlots = Array<ModuleId | null>;

export function emptyModules(): ModuleSlots {
  return new Array<ModuleId | null>(MODULE_SLOTS).fill(null);
}

/** Normalize any raw slot array: exactly MODULE_SLOTS entries, only owned, valid, non-duplicate modules. */
export function sanitizeModules(raw: unknown, progress: Progress): ModuleSlots {
  const out = emptyModules();
  const arr = Array.isArray(raw) ? raw : [];
  const used = new Set<ModuleId>();
  for (let i = 0; i < MODULE_SLOTS; i++) {
    const v = arr[i];
    if (isModuleId(v) && !used.has(v) && isModuleOwned(progress, v)) {
      out[i] = v;
      used.add(v);
    }
  }
  return out;
}

/** Cycle one slot through [EMPTY, ...owned modules in catalogue order], skipping modules used elsewhere. */
export function cycleModule(modules: ModuleSlots, slot: number, dir: 1 | -1, progress: Progress): ModuleSlots {
  if (!Number.isInteger(slot) || slot < 0 || slot >= MODULE_SLOTS) return modules;
  const base = sanitizeModules(modules, progress);
  const owned = MODULE_ORDER.filter((m) => isModuleOwned(progress, m));
  const choices: Array<ModuleId | null> = [null, ...owned];
  const cur = choices.indexOf(base[slot]);
  const usedElsewhere = new Set(base.filter((m, i) => i !== slot && m != null));
  let idx = cur < 0 ? 0 : cur;
  for (let step = 0; step < choices.length; step++) {
    idx = (idx + dir + choices.length) % choices.length;
    const cand = choices[idx];
    if (cand == null || !usedElsewhere.has(cand)) {
      return base.map((m, i) => (i === slot ? cand : m));
    }
  }
  return base;
}

/** Modules currently equipped (sanitized, non-null). */
export function activeModules(progress: Progress): ModuleId[] {
  return sanitizeModules(progress.modules, progress).filter((m): m is ModuleId => m != null);
}

export interface ModuleEffects {
  /** Frame stats after module tweaks. */
  stats: MechStats;
  /** Weapon loadout after module tweaks (magazines, reload, blade damage/cooldown). */
  loadout: Loadout;
  /** Maximum AP multiplier (applied to the frame's AP). */
  maxApMul: number;
  /** Passive AP regeneration per second out of combat (0 = none). */
  apRegen: number;
  /** Seconds without taking damage before apRegen starts. */
  repairDelay: number;
  /** Credits payout multiplier for victories. */
  creditMul: number;
}

/** Apply a set of passive modules to frame stats and the resolved loadout. Pure, inputs are not mutated. */
export function applyModules(stats: MechStats, loadout: Loadout, modules: ModuleId[]): ModuleEffects {
  const s: MechStats = { ...stats };
  const has = (id: ModuleId): boolean => modules.includes(id);
  const rifle = { ...loadout.rifle };
  const missile = { ...loadout.missile };
  const blade = { ...loadout.blade };
  let maxApMul = 1;
  let apRegen = 0;
  const repairDelay = REPAIR_DELAY;
  let creditMul = 1;

  if (has('armor')) maxApMul *= 1.15;
  if (has('capacitor')) {
    s.energyMax *= 1.2;
    s.energyRegen *= 1.15;
  }
  if (has('booster')) {
    s.boostSpeed *= 1.12;
    s.boostDrain *= 0.85;
  }
  if (has('vernier')) {
    s.dodgeCooldown *= 0.8;
    s.dodgeSpeed *= 1.1;
  }
  if (has('servo')) {
    s.turnRate *= 1.1;
    s.groundAccel *= 1.1;
    s.groundBrake *= 1.1;
  }
  if (has('ammo')) {
    rifle.mag = Math.round(rifle.mag * 1.3);
    rifle.reload = Math.round(rifle.reload * 0.85 * 100) / 100;
    missile.mag = Math.round(missile.mag * 1.3);
    missile.reload = Math.round(missile.reload * 0.85 * 100) / 100;
  }
  if (has('blade')) {
    blade.damage = Math.round(blade.damage * 1.2);
    blade.cooldown = Math.round(blade.cooldown * 0.8 * 100) / 100;
  }
  if (has('repair')) apRegen = REPAIR_RATE;
  if (has('salvage')) creditMul = 1.25;

  return { stats: s, loadout: { ...loadout, rifle, missile, blade }, maxApMul, apRegen, repairDelay, creditMul };
}

/** Nano repair step: regenerates AP while out of combat; returns the new AP value. */
export function stepModuleRepair(ap: number, maxAp: number, apRegen: number, dt: number, outOfCombat: boolean): number {
  if (apRegen <= 0 || !outOfCombat || ap <= 0 || ap >= maxAp) return ap;
  return Math.min(maxAp, ap + apRegen * dt);
}
