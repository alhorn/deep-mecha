import test from 'node:test';
import assert from 'node:assert/strict';
import { BLADES, DEFAULT_BUILD, FRAMES, PAINTS, RIFLES, SHOULDERS, getFrameStats } from '../src/sim/build.ts';
import {
  SHOP_ITEMS,
  buyItem,
  cycleOwnedBuild,
  findShopItemFor,
  isChoiceOwned,
  isItemOwned,
  isShopItemId,
  ownedChoices,
  sanitizeOwnedBuild,
  shopItemExists,
} from '../src/sim/shop.ts';
import type { ShopItemId } from '../src/sim/shop.ts';
import { MODULE_ORDER } from '../src/sim/modules.ts';
import { PARTS, PART_SLOTS } from '../src/sim/parts.ts';
import { defaultProgress, getMission, recordVictory, validateProgress } from '../src/sim/missions.ts';
import { createCombatState, stepCombat } from '../src/sim/combat.ts';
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

function run(state: ReturnType<typeof createCombatState>, enemies: EnemyTarget[], c: Partial<CombatContext>, seconds: number): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) stepCombat(state, ctx(c), enemies, DT);
}

test('shop catalogue: part/paint unlocks plus passive modules with unique ids, sensible costs and real targets', () => {
  const moduleCount = MODULE_ORDER.length;
  const partCount = PART_SLOTS.reduce((n, slot) => n + PARTS[slot].filter((p) => p.cost > 0).length, 0);
  assert.equal(SHOP_ITEMS.length, 7 + moduleCount + partCount);
  assert.equal(SHOP_ITEMS.filter((i) => i.slot === 'module').length, moduleCount);
  assert.equal(partCount, 12, 'three premium variants per body-part slot');
  assert.equal(new Set(SHOP_ITEMS.map((i) => i.id)).size, SHOP_ITEMS.length);
  assert.equal(new Set(SHOP_ITEMS.map((i) => `${i.slot}:${i.value}`)).size, SHOP_ITEMS.length);
  for (const item of SHOP_ITEMS) {
    assert.ok(item.cost > 0 && item.cost % 50 === 0, `${item.id} cost ${item.cost}`);
    assert.ok(item.name.length > 0 && item.desc.length > 0);
    assert.equal(shopItemExists(item), true, `${item.id} points at a real part/paint`);
    assert.equal(findShopItemFor(item.slot, item.value), item);
    assert.equal(isShopItemId(item.id), true);
  }
  assert.equal(isShopItemId('bogus'), false);
  // The starting build only uses free choices.
  const p = defaultProgress();
  for (const slot of ['frame', 'right', 'blade', 'shoulder', 'paint'] as const) {
    assert.equal(isChoiceOwned(p, slot, DEFAULT_BUILD[slot]), true, `${slot} default is free`);
    assert.equal(findShopItemFor(slot, DEFAULT_BUILD[slot]), undefined);
  }
});

test('buying: credits are deducted, the item becomes owned, and invalid purchases are rejected', () => {
  const start = { ...defaultProgress(), credits: 20000 };
  const ok = buyItem(start, 'right_railgun');
  assert.equal(ok.ok, true);
  assert.equal(ok.progress.credits, 11000);
  assert.deepEqual(ok.progress.owned, ['right_railgun']);
  assert.equal(isItemOwned(ok.progress, 'right_railgun'), true);
  // Input progress is untouched (immutable update).
  assert.equal(start.credits, 20000);
  assert.deepEqual(start.owned, []);

  // Already owned: rejected, nothing charged.
  const again = buyItem(ok.progress, 'right_railgun');
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'owned');
  assert.equal(again.progress, ok.progress);

  // Not enough credits: rejected, nothing charged.
  const poor = buyItem(ok.progress, 'frame_vanguard'); // costs 18000, only 11000 left
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'credits');
  assert.equal(poor.progress, ok.progress);

  // Unknown item.
  const unknown = buyItem(start, 'laser_cannon_deluxe');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.reason, 'unknown');

  // Buying everything with enough credits leaves no purchasable item behind.
  let wallet = { ...defaultProgress(), credits: 250000 };
  for (const item of SHOP_ITEMS) {
    const res = buyItem(wallet, item.id);
    assert.equal(res.ok, true, `can buy ${item.id}`);
    wallet = res.progress;
  }
  assert.equal(wallet.owned.length, SHOP_ITEMS.length);
  assert.equal(wallet.credits, 250000 - SHOP_ITEMS.reduce((n, i) => n + i.cost, 0));
  for (const item of SHOP_ITEMS) assert.equal(buyItem(wallet, item.id).ok, false);
});

test('owned choices drive hangar cycling and unowned parts fall back to defaults', () => {
  const base = defaultProgress();
  // Without purchases the premium parts are locked and skipped by the hangar cycler.
  assert.deepEqual(ownedChoices(base, 'right'), ['rifle', 'gatling', 'laser']);
  assert.equal(ownedChoices(base, 'frame').includes('vanguard'), false);
  assert.deepEqual(ownedChoices(base, 'paint'), ['olive']);
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'right', -1, base).right, 'laser');
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'right', 1, base).right, 'gatling');
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'paint', 1, base).paint, 'olive', 'only one owned paint');
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'frame', 1, base).frame, 'heavy');

  // After buying, the new option joins the cycle.
  const rich = { ...base, owned: ['frame_vanguard', 'right_railgun', 'blade_phase', 'shoulder_siege', 'paint_crimson'] as ShopItemId[] };
  assert.deepEqual(ownedChoices(rich, 'right'), ['rifle', 'gatling', 'laser', 'railgun']);
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'right', -1, rich).right, 'railgun');
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'frame', -1, rich).frame, 'light');
  assert.equal(cycleOwnedBuild(cycleOwnedBuild(cycleOwnedBuild(DEFAULT_BUILD, 'frame', 1, rich), 'frame', 1, rich), 'frame', -1, rich).frame, 'heavy');
  assert.equal(cycleOwnedBuild({ ...DEFAULT_BUILD, frame: 'vanguard' }, 'frame', 1, rich).frame, 'light');
  assert.deepEqual(ownedChoices(rich, 'paint'), ['olive', 'crimson']);
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'paint', 1, rich).paint, 'crimson');
  assert.equal(cycleOwnedBuild({ ...DEFAULT_BUILD, paint: 'crimson' }, 'paint', 1, rich).paint, 'olive');

  // A save that references unowned premium parts is sanitized back to the defaults.
  const hacked = { frame: 'vanguard', right: 'railgun', blade: 'phaseblade', shoulder: 'siege', paint: 'crimson' } as const;
  assert.deepEqual(sanitizeOwnedBuild({ ...hacked }, base), DEFAULT_BUILD);
  assert.deepEqual(sanitizeOwnedBuild({ ...hacked }, rich), { ...DEFAULT_BUILD, ...hacked });
});

test('progress validation keeps purchased items and defaults them to empty', () => {
  assert.deepEqual(defaultProgress().owned, []);
  const p = validateProgress({ credits: 500, owned: ['right_railgun', 'bogus', 'right_railgun', 42, 'paint_arctic'] });
  assert.deepEqual(p.owned, ['right_railgun', 'paint_arctic']);
  assert.deepEqual(validateProgress({ credits: 10 }).owned, []);
  assert.deepEqual(validateProgress({ credits: 10, owned: 'everything' }).owned, []);
  // Mission payouts keep the purchased items.
  const rich = { ...defaultProgress(), credits: 1000, owned: ['paint_desert'] as ShopItemId[] };
  const win = recordVictory(rich, getMission('op01'), { rank: 'B', time: 40 });
  assert.deepEqual(win.progress.owned, ['paint_desert']);
  assert.ok(win.progress.credits > 1000);
});

test('premium parts work in combat and the vanguard frame sits between medium and heavy', () => {
  // Railgun: 8 rounds, 260 per locked shot, slow 0.95s cycle.
  const rail = createCombatState({ ...DEFAULT_BUILD, right: 'railgun' });
  assert.equal(rail.rifleAmmo, RIFLES.railgun.mag);
  const e1 = [enemy(1, 0, -20)];
  rail.lockId = 1;
  run(rail, e1, { fire: true }, 0.1);
  assert.equal(e1[0].ap, 1000 - RIFLES.railgun.damage);
  run(rail, e1, { fire: true }, 0.3);
  assert.equal(e1[0].ap, 1000 - RIFLES.railgun.damage, 'second shot waits for the railgun cycle');
  run(rail, e1, { fire: true }, 0.7);
  assert.equal(e1[0].ap, 1000 - 2 * RIFLES.railgun.damage);

  // Siege rockets: 4 warheads, heavy hit.
  const siege = createCombatState({ ...DEFAULT_BUILD, shoulder: 'siege' });
  assert.equal(siege.missileAmmo, SHOULDERS.siege.mag);
  const e2 = [enemy(1, 0, -20)];
  siege.lockId = 1;
  run(siege, e2, { missiles: true }, 1.4);
  assert.ok(siege.missileAmmo < SHOULDERS.siege.mag, 'siege rocket launched');
  assert.ok(e2[0].ap <= 1000 - SHOULDERS.siege.damage, `siege rocket hit (ap=${e2[0].ap})`);

  // Phase blade: 900 damage cleave at 6m.
  const phase = createCombatState({ ...DEFAULT_BUILD, blade: 'phaseblade' });
  const e3 = [enemy(1, 0, -2)];
  run(phase, e3, { blade: true }, 0.4);
  assert.equal(e3[0].ap, 1000 - BLADES.phaseblade.damage);

  // Vanguard: AP between medium and heavy, speed between medium and heavy.
  const medium = getFrameStats('medium');
  const vanguard = getFrameStats('vanguard');
  const heavy = getFrameStats('heavy');
  assert.ok(FRAMES.medium.ap < FRAMES.vanguard.ap && FRAMES.vanguard.ap < FRAMES.heavy.ap);
  assert.ok(medium.maxSpeed > vanguard.maxSpeed && vanguard.maxSpeed > heavy.maxSpeed);
  assert.ok(medium.boostSpeed > vanguard.boostSpeed && vanguard.boostSpeed > heavy.boostSpeed);
  assert.ok(vanguard.dodgeSpeed > heavy.dodgeSpeed && vanguard.dodgeSpeed < medium.dodgeSpeed);
  assert.equal(createCombatState({ ...DEFAULT_BUILD, frame: 'vanguard' }).ap, FRAMES.vanguard.ap);

  // Paint schemes: the standard paint is empty, premium paints override the full palette.
  assert.deepEqual(PAINTS.olive.colors, {});
  for (const id of ['crimson', 'arctic', 'desert'] as const) {
    assert.equal(Object.keys(PAINTS[id].colors).length, 8, `${id} overrides all palette keys`);
  }
});
