// Per-body-part customisation: head / core / arms / legs variants, shop unlocks and stat layering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARMS_ORDER,
  CORE_ORDER,
  DEFAULT_BUILD,
  FRAMES,
  HEAD_ORDER,
  LEGS_ORDER,
  cycleBuild,
  getFrameStats,
  resolveLoadout,
  validateBuild,
} from '../src/sim/build.ts';
import type { Build } from '../src/sim/build.ts';
import { ARMS, CORES, HEADS, LEGS, PARTS, PART_SLOTS, applyParts, getPart, partShopId } from '../src/sim/parts.ts';
import type { PartSlot } from '../src/sim/parts.ts';
import {
  SHOP_ITEMS,
  buyItem,
  cycleOwnedBuild,
  findShopItemFor,
  isChoiceOwned,
  ownedChoices,
  sanitizeOwnedBuild,
  shopItemExists,
} from '../src/sim/shop.ts';
import type { ShopItemId } from '../src/sim/shop.ts';
import { applyModules } from '../src/sim/modules.ts';
import { defaultProgress, recordVictory, getMission, validateProgress } from '../src/sim/missions.ts';
import { COMBAT, createCombatState, findLockCandidates } from '../src/sim/combat.ts';

test('part catalogue: four body slots with four variants each, distinct codes and effects', () => {
  assert.deepEqual(PART_SLOTS, ['head', 'core', 'arms', 'legs']);
  const allCodes = new Set<string>();
  for (const slot of PART_SLOTS) {
    const list = PARTS[slot];
    assert.equal(list.length, 4, `${slot} has 4 variants`);
    assert.deepEqual(list.map((p) => p.id), (slot === 'head' ? HEAD_ORDER : slot === 'core' ? CORE_ORDER : slot === 'arms' ? ARMS_ORDER : LEGS_ORDER) as string[]);
    assert.equal(list[0].id, 'std');
    assert.equal(list[0].cost, 0, 'stock part is free');
    assert.deepEqual(list[0].mods, {}, 'stock part has no modifiers');
    for (const p of list) {
      assert.ok(!allCodes.has(p.code), `duplicate part code ${p.code}`);
      allCodes.add(p.code);
      assert.ok(p.name.length > 0 && p.desc.length > 0, `${slot}/${p.id} has text`);
      if (p.id === 'std') continue;
      assert.ok(p.cost > 0 && Object.keys(p.mods).length > 0, `${slot}/${p.id} is a real premium part`);
      const item = findShopItemFor(slot, p.id);
      assert.ok(item, `${slot}/${p.id} is sold in the shop`);
      assert.equal(item.id, partShopId(slot, p.id));
      assert.equal(item.cost, p.cost);
      assert.equal(shopItemExists(item), true);
      assert.equal(item.name, `${p.code} ${p.name}`);
    }
    assert.equal(getPart(slot, 'bogus'), undefined);
  }
  // Every listed part actually appears on the shop shelf.
  const partItems = SHOP_ITEMS.filter((i) => PART_SLOTS.includes(i.slot as PartSlot));
  assert.equal(partItems.length, 12);
  assert.equal(HEADS.length + CORES.length + ARMS.length + LEGS.length, 16);
});

test('part build slots: validateBuild sanitises unknown ids and cycleBuild wraps all four slots', () => {
  assert.deepEqual(
    [DEFAULT_BUILD.head, DEFAULT_BUILD.core, DEFAULT_BUILD.arms, DEFAULT_BUILD.legs],
    ['std', 'std', 'std', 'std'],
  );
  const tuned = validateBuild({ head: 'scout', core: 'bastion', arms: 'brawler', legs: 'anchor' });
  assert.equal(tuned.head, 'scout');
  assert.equal(tuned.core, 'bastion');
  assert.equal(tuned.arms, 'brawler');
  assert.equal(tuned.legs, 'anchor');
  const bad = validateBuild({ head: 'mega', core: 42, arms: null, legs: 'tracks' });
  assert.deepEqual([bad.head, bad.core, bad.arms, bad.legs], ['std', 'std', 'std', 'std']);
  // Legacy saves without part slots fill in the stock parts.
  const legacy = validateBuild({ frame: 'heavy', right: 'laser' });
  assert.deepEqual([legacy.head, legacy.core, legacy.arms, legacy.legs], ['std', 'std', 'std', 'std']);
  assert.equal(cycleBuild(DEFAULT_BUILD, 'head', 1).head, 'scout');
  assert.equal(cycleBuild(DEFAULT_BUILD, 'head', -1).head, 'aegis');
  assert.equal(cycleBuild(DEFAULT_BUILD, 'core', 1).core, 'bastion');
  assert.equal(cycleBuild(DEFAULT_BUILD, 'arms', 1).arms, 'marksman');
  assert.equal(cycleBuild(DEFAULT_BUILD, 'legs', 1).legs, 'sprinter');
});

test('part ownership: buying unlocks cycling, unowned variants are skipped and sanitized away', () => {
  const base = defaultProgress();
  for (const slot of PART_SLOTS) {
    assert.deepEqual(ownedChoices(base, slot), ['std'], `${slot}: only stock part owned`);
    assert.equal(isChoiceOwned(base, slot, 'std'), true);
  }
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'head', 1, base).head, 'std', 'locked parts are skipped');
  const poor = buyItem({ ...base, credits: 100 }, 'head_scout');
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'credits');
  let p = { ...base, credits: 20000 };
  const b1 = buyItem(p, 'head_scout');
  assert.equal(b1.ok, true);
  p = b1.progress;
  assert.ok(p.owned.includes('head_scout' as ShopItemId));
  assert.equal(p.credits, 20000 - getPart('head', 'scout')!.cost);
  const b2 = buyItem(p, 'core_reactor');
  assert.equal(b2.ok, true);
  p = b2.progress;
  assert.deepEqual(ownedChoices(p, 'head'), ['std', 'scout']);
  assert.deepEqual(ownedChoices(p, 'core'), ['std', 'reactor']);
  // Cycling wraps through owned options only.
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'head', 1, p).head, 'scout');
  assert.equal(cycleOwnedBuild({ ...DEFAULT_BUILD, head: 'scout' }, 'head', 1, p).head, 'std');
  assert.equal(cycleOwnedBuild({ ...DEFAULT_BUILD, head: 'scout' }, 'head', -1, p).head, 'std');
  assert.equal(cycleOwnedBuild(DEFAULT_BUILD, 'core', -1, p).core, 'reactor');
  // A save with unowned variants falls back to the stock part per slot, keeping owned ones.
  const hacked: Build = { ...DEFAULT_BUILD, head: 'scout', core: 'bastion', arms: 'hauler', legs: 'anchor' };
  const clean = sanitizeOwnedBuild(hacked, p);
  assert.equal(clean.head, 'scout');
  assert.equal(clean.core, 'std', 'bastion was not bought');
  assert.equal(clean.arms, 'std');
  assert.equal(clean.legs, 'std');
  // Purchased parts survive validation and mission payouts.
  const v = validateProgress({ credits: 500, owned: ['head_scout', 'bogus', 'legs_anchor', 'head_scout'] });
  assert.deepEqual(v.owned, ['head_scout', 'legs_anchor']);
  const win = recordVictory(p, getMission('op01'), { rank: 'B', time: 50 });
  assert.ok(win.progress.owned.includes('head_scout' as ShopItemId));
});

test('stock parts are a strict no-op; each variant applies its stats and trade-offs', () => {
  const baseStats = getFrameStats('medium');
  const baseLoadout = resolveLoadout(DEFAULT_BUILD);
  const stock = applyParts(baseStats, baseLoadout, DEFAULT_BUILD);
  assert.equal(stock.stats, baseStats, 'stock parts keep the same stats object');
  assert.equal(stock.loadout, baseLoadout, 'stock parts keep the same loadout object');
  assert.equal(stock.apMul, 1);
  assert.equal(stock.apRegen, 0);
  assert.equal(stock.lockRangeMul, 1);

  const fx = (parts: Partial<Build>) => applyParts(baseStats, baseLoadout, { ...DEFAULT_BUILD, ...parts });
  // Core variants.
  const bastion = fx({ core: 'bastion' });
  assert.ok(Math.abs(bastion.apMul - 1.14) < 1e-9);
  assert.ok(Math.abs(bastion.stats.maxSpeed - baseStats.maxSpeed * 0.95) < 1e-9);
  assert.ok(Math.abs(bastion.stats.boostSpeed - baseStats.boostSpeed * 0.95) < 1e-9);
  const reactor = fx({ core: 'reactor' });
  assert.ok(Math.abs(reactor.stats.energyMax - baseStats.energyMax * 1.25) < 1e-9);
  assert.ok(Math.abs(reactor.stats.energyRegen - baseStats.energyRegen * 1.2) < 1e-9);
  assert.ok(Math.abs(reactor.apMul - 0.94) < 1e-9);
  const hunter = fx({ core: 'hunter' });
  assert.ok(Math.abs(hunter.stats.boostSpeed - baseStats.boostSpeed * 1.08) < 1e-9);
  assert.ok(Math.abs(hunter.stats.turnRate - baseStats.turnRate * 1.08) < 1e-9);
  // Head variants.
  const scout = fx({ head: 'scout' });
  assert.ok(Math.abs(scout.lockRangeMul - 1.35) < 1e-9);
  assert.ok(Math.abs(scout.apMul - 0.97) < 1e-9);
  const gunner = fx({ head: 'gunner' });
  assert.ok(Math.abs(gunner.stats.energyRegen - baseStats.energyRegen * 0.92) < 1e-9);
  const aegis = fx({ head: 'aegis' });
  assert.equal(aegis.apRegen, 4);
  assert.ok(Math.abs(aegis.apMul - 1.06) < 1e-9);
  // Leg variants.
  const sprinter = fx({ legs: 'sprinter' });
  assert.ok(Math.abs(sprinter.stats.maxSpeed - baseStats.maxSpeed * 1.12) < 1e-9);
  assert.ok(Math.abs(sprinter.stats.strafeSpeed - baseStats.strafeSpeed * 1.1) < 1e-9);
  assert.ok(Math.abs(sprinter.apMul - 0.93) < 1e-9);
  const strider = fx({ legs: 'strider' });
  assert.ok(Math.abs(strider.stats.jumpSpeed - baseStats.jumpSpeed * 1.18) < 1e-9);
  assert.ok(Math.abs(strider.stats.airAccel - baseStats.airAccel * 1.25) < 1e-9);
  assert.ok(Math.abs(strider.stats.dodgeSpeed - baseStats.dodgeSpeed * 1.08) < 1e-9);
  const anchor = fx({ legs: 'anchor' });
  assert.ok(Math.abs(anchor.stats.turnRate - baseStats.turnRate * 1.12) < 1e-9);
  assert.ok(Math.abs(anchor.stats.dodgeCooldown - baseStats.dodgeCooldown * 0.85) < 1e-9);
  assert.ok(Math.abs(anchor.apMul - 1.1) < 1e-9);
  // Multipliers from several slots stack; inputs are never mutated.
  const combo = fx({ head: 'aegis', core: 'hunter', legs: 'sprinter' });
  assert.ok(Math.abs(combo.apMul - 1.06 * 0.95 * 0.93) < 1e-9);
  assert.equal(baseStats.maxSpeed, getFrameStats('medium').maxSpeed, 'input stats untouched');
  assert.equal(baseLoadout.rifle.damage, resolveLoadout(DEFAULT_BUILD).rifle.damage);
});

test('arms and heads tune the weapon loadout (spread, reload, magazine, blade)', () => {
  const base = resolveLoadout(DEFAULT_BUILD);
  const fx = (parts: Partial<Build>) => applyParts(getFrameStats('medium'), base, { ...DEFAULT_BUILD, ...parts }).loadout;

  const marksman = fx({ arms: 'marksman' });
  assert.ok(Math.abs(marksman.rifle.spreadFree - base.rifle.spreadFree * 0.8) < 1e-9);
  assert.ok(Math.abs(marksman.rifle.reload - Math.round(base.rifle.reload * 0.92 * 100) / 100) < 1e-9);
  assert.equal(marksman.blade.damage, Math.round(base.blade.damage * 0.9));

  const brawler = fx({ arms: 'brawler' });
  assert.equal(brawler.blade.damage, Math.round(base.blade.damage * 1.3), '420 -> 546');
  assert.ok(Math.abs(brawler.blade.cooldown - Math.round(base.blade.cooldown * 0.88 * 100) / 100) < 1e-9);
  assert.ok(brawler.rifle.spreadFree > base.rifle.spreadFree, 'wider spread drawback');

  const hauler = fx({ arms: 'hauler' });
  assert.equal(hauler.rifle.mag, 60, '48 * 1.25');
  assert.equal(hauler.missile.mag, 10, '8 * 1.25');
  assert.ok(hauler.missile.reload > base.missile.reload);

  // Gunner head tightens spread and shortens reloads on top of arms.
  const combo = applyParts(getFrameStats('medium'), base, { ...DEFAULT_BUILD, head: 'gunner', arms: 'marksman' });
  assert.ok(Math.abs(combo.loadout.rifle.spreadFree - base.rifle.spreadFree * 0.78 * 0.8) < 1e-3);
  assert.ok(Math.abs(combo.loadout.rifle.reload - Math.round(base.rifle.reload * 0.88 * 0.92 * 100) / 100) < 1e-9);
  assert.ok(Math.abs(combo.stats.boostDrain - getFrameStats('medium').boostDrain) < 1e-9);
  assert.ok(Math.abs(fx({ arms: 'hauler' }).rifle.reload - Math.round(base.rifle.reload * 1.15 * 100) / 100) < 1e-9);
  assert.ok(Math.abs(fx({ arms: 'hauler' }).missile.reload - Math.round(base.missile.reload * 1.15 * 100) / 100) < 1e-9);
});

test('combat state layers parts and modules: AP, magazines, blade damage and lock range', () => {
  const plain = createCombatState();
  assert.equal(plain.ap, FRAMES.medium.ap);
  assert.equal(plain.lockRangeMul, 1);

  const bastion = createCombatState({ ...DEFAULT_BUILD, core: 'bastion' });
  assert.equal(bastion.ap, Math.round(FRAMES.medium.ap * 1.14), '2000 -> 2280');
  assert.equal(bastion.maxAp, bastion.ap);
  const vanguardBastion = createCombatState({ ...DEFAULT_BUILD, frame: 'vanguard', core: 'bastion' });
  assert.equal(vanguardBastion.ap, Math.round(FRAMES.vanguard.ap * 1.14));
  // Armor module (x1.15) stacks with the bastion core (x1.14).
  const tank = createCombatState({ ...DEFAULT_BUILD, core: 'bastion' }, ['armor']);
  assert.equal(tank.ap, Math.round(FRAMES.medium.ap * 1.14 * 1.15));
  // Modules apply after parts: hauler arms + ammo drums both grow the magazine.
  const loaded = createCombatState({ ...DEFAULT_BUILD, arms: 'hauler' }, ['ammo']);
  assert.equal(loaded.rifleAmmo, Math.round(Math.round(48 * 1.25) * 1.3));
  assert.equal(loaded.loadout.missile.mag, Math.round(Math.round(8 * 1.25) * 1.3));
  // Brawler arms + blade amplifier stack on blade damage and cooldown (420 * 1.3 * 1.2).
  const blade = createCombatState({ ...DEFAULT_BUILD, arms: 'brawler' }, ['blade']);
  assert.equal(blade.loadout.blade.damage, Math.round(420 * 1.3 * 1.2));
  assert.equal(blade.loadout.blade.cooldown, Math.round(Math.round(1.5 * 0.88 * 100) / 100 * 0.8 * 100) / 100);

  // Observer head extends lock-on range past the base 90 m; stock head cannot reach 100 m.
  const farEnemy = [{ id: 7, x: 0, y: 0, z: -100, radius: 1.5, height: 4, ap: 100, maxAp: 100, alive: true, respawnTimer: 0 }];
  const query = { mechX: 0, mechY: 0, mechZ: 0, aimYaw: 0, boxes: [] };
  assert.deepEqual(findLockCandidates(farEnemy, { ...query, lockRange: COMBAT.lockRange * plain.lockRangeMul }), []);
  const scout = createCombatState({ ...DEFAULT_BUILD, head: 'scout' });
  assert.ok(Math.abs(scout.lockRangeMul - 1.35) < 1e-9);
  assert.deepEqual(findLockCandidates(farEnemy, { ...query, lockRange: COMBAT.lockRange * scout.lockRangeMul }), [7]);
  // Aegis gives up some lock range (0.9x): 100 m stays outside 81 m.
  const aegis = createCombatState({ ...DEFAULT_BUILD, head: 'aegis' });
  assert.deepEqual(findLockCandidates(farEnemy, { ...query, lockRange: COMBAT.lockRange * aegis.lockRangeMul }), []);

  // Parts also reach the stat layer used by the game loop (modules.applyModules receives tuned stats).
  const strider = applyParts(getFrameStats('medium'), resolveLoadout(DEFAULT_BUILD), { ...DEFAULT_BUILD, legs: 'strider' });
  const withCap = applyModules(strider.stats, strider.loadout, ['capacitor']);
  assert.ok(Math.abs(withCap.stats.jumpSpeed - getFrameStats('medium').jumpSpeed * 1.18) < 1e-9);
  assert.ok(Math.abs(withCap.stats.energyMax - getFrameStats('medium').energyMax * 1.2) < 1e-9);
});
