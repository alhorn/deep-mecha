// Supply shop: spend mission credits on new frames, weapons and paint schemes.
// Pure logic (no DOM): purchased item ids live in Progress.owned.

import {
  BLADES,
  BLADE_ORDER,
  DEFAULT_BUILD,
  FRAMES,
  FRAME_ORDER,
  PAINTS,
  PAINT_ORDER,
  RIFLES,
  RIGHT_ORDER,
  SHOULDERS,
  SHOULDER_ORDER,
} from './build.ts';
import type { Build } from './build.ts';
import type { Progress } from './missions.ts';
import { MODULE_DEFS, MODULE_ORDER, isModuleId, moduleShopId } from './modules.ts';
import type { ModuleId } from './modules.ts';
import { PARTS, PART_SLOTS } from './parts.ts';
import type { PartSlot } from './parts.ts';
import {
  ARMS_ORDER,
  CORE_ORDER,
  HEAD_ORDER,
  LEGS_ORDER,
} from './build.ts';

export type ShopSlot = 'frame' | 'head' | 'core' | 'arms' | 'legs' | 'right' | 'blade' | 'shoulder' | 'paint' | 'module';
export type PartShopItemId =
  | 'head_scout'
  | 'head_gunner'
  | 'head_aegis'
  | 'core_bastion'
  | 'core_reactor'
  | 'core_hunter'
  | 'arms_marksman'
  | 'arms_brawler'
  | 'arms_hauler'
  | 'legs_sprinter'
  | 'legs_strider'
  | 'legs_anchor';
export type ShopItemId =
  | 'frame_vanguard'
  | 'right_railgun'
  | 'blade_phase'
  | 'shoulder_siege'
  | 'paint_crimson'
  | 'paint_arctic'
  | 'paint_desert'
  | PartShopItemId
  | `mod_${ModuleId}`;

export interface ShopItem {
  id: ShopItemId;
  slot: ShopSlot;
  /** Value unlocked in the corresponding build slot. */
  value: string;
  name: string;
  desc: string;
  cost: number;
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'frame_vanguard',
    slot: 'frame',
    value: 'vanguard',
    name: 'VX-04 VANGUARD',
    desc: 'Assault frame: 2400 AP, thick plating, medium mobility.',
    cost: 18000,
  },
  {
    id: 'right_railgun',
    slot: 'right',
    value: 'railgun',
    name: 'RG-12 RAILGUN',
    desc: 'Rail cannon: 260 dmg per shot, 180m range, 8-round mag.',
    cost: 9000,
  },
  {
    id: 'blade_phase',
    slot: 'blade',
    value: 'phaseblade',
    name: 'PB-99 PHASE EDGE',
    desc: 'Phase blade: 900 dmg cleave, 10.5m reach.',
    cost: 11000,
  },
  {
    id: 'shoulder_siege',
    slot: 'shoulder',
    value: 'siege',
    name: 'SG-30 SIEGE',
    desc: 'Siege rockets: 320 dmg, 4.6m blast, 4 rockets.',
    cost: 12000,
  },
  {
    id: 'paint_crimson',
    slot: 'paint',
    value: 'crimson',
    name: 'PAINT: CRIMSON ACE',
    desc: 'Blood-red armour with cream plates and gold trim.',
    cost: 2500,
  },
  {
    id: 'paint_arctic',
    slot: 'paint',
    value: 'arctic',
    name: 'PAINT: ARCTIC GHOST',
    desc: 'Pale ice camouflage for night operations.',
    cost: 2500,
  },
  {
    id: 'paint_desert',
    slot: 'paint',
    value: 'desert',
    name: 'PAINT: DESERT RAT',
    desc: 'Sun-baked sand and rust camouflage.',
    cost: 2500,
  },
  // Passive modules: buying one unlocks it for the three module slots in the hangar.
  ...MODULE_ORDER.map((m: ModuleId): ShopItem => {
    const def = MODULE_DEFS[m];
    return {
      id: moduleShopId(m) as ShopItemId,
      slot: 'module',
      value: m,
      name: `${def.code} ${def.name}`,
      desc: def.desc,
      cost: def.cost,
    };
  }),
  // Body-part variants (head / core / arms / legs): stock 'std' part is always free.
  ...(PART_SLOTS.flatMap((slot: PartSlot): ShopItem[] =>
    PARTS[slot]
      .filter((p) => p.cost > 0)
      .map((p) => ({
        id: `${slot}_${p.id}` as ShopItemId,
        slot,
        value: p.id,
        name: `${p.code} ${p.name}`,
        desc: p.desc,
        cost: p.cost,
      })),
  ) as ShopItem[]),
];

const ITEM_INDEX = new Map<string, ShopItem>(SHOP_ITEMS.map((i) => [i.id, i]));

export function isShopItemId(v: unknown): v is ShopItemId {
  return typeof v === 'string' && ITEM_INDEX.has(v);
}

export function getShopItem(id: ShopItemId): ShopItem {
  const it = ITEM_INDEX.get(id);
  if (!it) throw new Error(`unknown shop item ${id}`);
  return it;
}

/** Shop item that unlocks a given build choice, or undefined when the choice is free. */
export function findShopItemFor(slot: ShopSlot, value: string): ShopItem | undefined {
  return SHOP_ITEMS.find((i) => i.slot === slot && i.value === value);
}

/** True when the item has been bought. Free/unlisted ids count as owned. */
export function isItemOwned(progress: Progress, id: string): boolean {
  const it = ITEM_INDEX.get(id);
  if (!it) return true;
  return it.cost <= 0 || progress.owned.includes(it.id);
}

/** True when a build choice (frame/right/blade/shoulder/paint value) is available to the player. */
export function isChoiceOwned(progress: Progress, slot: ShopSlot, value: string): boolean {
  const it = findShopItemFor(slot, value);
  return !it || isItemOwned(progress, it.id);
}

export type BuyFail = 'unknown' | 'owned' | 'credits';

export interface BuyResult {
  progress: Progress;
  ok: boolean;
  reason?: BuyFail;
}

/** Attempt to purchase a shop item. Returns a new Progress; the input is not mutated. */
export function buyItem(progress: Progress, id: string): BuyResult {
  const it = ITEM_INDEX.get(id);
  if (!it) return { progress, ok: false, reason: 'unknown' };
  if (isItemOwned(progress, id)) return { progress, ok: false, reason: 'owned' };
  if (progress.credits < it.cost) return { progress, ok: false, reason: 'credits' };
  return {
    progress: {
      ...progress,
      credits: progress.credits - it.cost,
      owned: [...progress.owned, it.id],
    },
    ok: true,
  };
}

/** Ordered build choices for a slot that the player owns (for hangar ⮜ ⮞ cycling). */
export function ownedChoices(progress: Progress, slot: ShopSlot): string[] {
  if (slot === 'module') return MODULE_ORDER.filter((m) => isChoiceOwned(progress, 'module', m));
  const all: readonly string[] =
    slot === 'frame'
      ? FRAME_ORDER
      : slot === 'head'
        ? HEAD_ORDER
        : slot === 'core'
          ? CORE_ORDER
          : slot === 'arms'
            ? ARMS_ORDER
            : slot === 'legs'
              ? LEGS_ORDER
              : slot === 'right'
                ? RIGHT_ORDER
                : slot === 'blade'
                  ? BLADE_ORDER
                  : slot === 'shoulder'
                    ? SHOULDER_ORDER
                    : PAINT_ORDER;
  return all.filter((v) => isChoiceOwned(progress, slot, v));
}

/** Cycle one build slot using only owned options (locked shop items are skipped). */
export function cycleOwnedBuild(build: Build, slot: keyof Build, dir: 1 | -1, progress: Progress): Build {
  const opts = ownedChoices(progress, slot);
  if (opts.length === 0) return build;
  const cur = opts.indexOf((build[slot] ?? 'std') as string);
  const nextIdx = cur < 0 ? (dir > 0 ? 0 : opts.length - 1) : (cur + dir + opts.length) % opts.length;
  return { ...build, [slot]: opts[nextIdx] };
}

/** Replace any build choice the player does not own (e.g. from an old or edited save) with the default. */
export function sanitizeOwnedBuild(build: Build, progress: Progress): Build {
  return {
    frame: isChoiceOwned(progress, 'frame', build.frame) ? build.frame : DEFAULT_BUILD.frame,
    right: isChoiceOwned(progress, 'right', build.right) ? build.right : DEFAULT_BUILD.right,
    blade: isChoiceOwned(progress, 'blade', build.blade) ? build.blade : DEFAULT_BUILD.blade,
    shoulder: isChoiceOwned(progress, 'shoulder', build.shoulder) ? build.shoulder : DEFAULT_BUILD.shoulder,
    paint: isChoiceOwned(progress, 'paint', build.paint) ? build.paint : DEFAULT_BUILD.paint,
    head: isChoiceOwned(progress, 'head', build.head ?? 'std') ? (build.head ?? 'std') : 'std',
    core: isChoiceOwned(progress, 'core', build.core ?? 'std') ? (build.core ?? 'std') : 'std',
    arms: isChoiceOwned(progress, 'arms', build.arms ?? 'std') ? (build.arms ?? 'std') : 'std',
    legs: isChoiceOwned(progress, 'legs', build.legs ?? 'std') ? (build.legs ?? 'std') : 'std',
  };
}

/** Guard used by tests/tools: every shop item must point at a real part/paint value. */
export function shopItemExists(item: ShopItem): boolean {
  switch (item.slot) {
    case 'frame':
      return item.value in FRAMES;
    case 'right':
      return item.value in RIFLES;
    case 'blade':
      return item.value in BLADES;
    case 'shoulder':
      return item.value in SHOULDERS;
    case 'paint':
      return item.value in PAINTS;
    case 'module':
      return isModuleId(item.value);
    case 'head':
    case 'core':
    case 'arms':
    case 'legs':
      return PARTS[item.slot].some((p) => p.id === item.value && p.cost > 0);
  }
}
