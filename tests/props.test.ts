import test from 'node:test';
import assert from 'node:assert/strict';
import { getDestructibles, getMap } from '../src/sim/arena.ts';
import { createDestructibles, damagePropsInRadius, propSolid, segmentHitProp } from '../src/sim/props.ts';

test('destructibles: maps carry destructible cover; props start alive with full HP', () => {
  const props = createDestructibles(getMap('crucible'));
  assert.ok(props.length >= 8);
  for (const id of ['training', 'yard', 'fortress', 'reactor', 'harbor', 'glacier', 'grid', 'spire', 'crucible'] as const) {
    assert.ok(getDestructibles(id).length >= 1, `${id} has destructible cover`);
  }
  assert.equal(getDestructibles('canyon').length, 0);
  assert.ok(props.every((p) => p.alive && p.hp === p.maxHp && p.hp > 0));
  const s = propSolid(props[0]);
  assert.equal(s.minY, 0);
  assert.ok(s.maxY > 1);
});

test('destructibles: radius blasts damage with falloff and destroy at zero HP', () => {
  const props = createDestructibles(getMap('crucible'));
  const target = props[0];
  const weak = damagePropsInRadius(props, target.x + 1, 1, target.z, 4.5, 40);
  assert.equal(weak.length, 1);
  assert.ok(target.hp < target.maxHp && target.alive, 'damaged but alive');
  const strong = damagePropsInRadius(props, target.x, 1, target.z, 5, 600);
  assert.ok(strong.some((h) => h.prop === target && h.killed));
  assert.equal(target.alive, false);
  assert.equal(target.hp, 0);
  const again = damagePropsInRadius(props, target.x, 1, target.z, 5, 600);
  assert.ok(!again.some((h) => h.prop === target));
  assert.equal(segmentHitProp(props, target.x, 1, target.z + 6, target.x, 1, target.z), null);
});

test('destructibles: hitscan segments find the nearest alive prop along the tracer', () => {
  const props = createDestructibles(getMap('crucible'));
  const a = props[0];
  const b = props[1];
  assert.equal(a.x, -12);
  assert.equal(b.x, 12);
  const hitA = segmentHitProp(props, -20, 1.2, a.z, 0, 1.2, a.z);
  assert.ok(hitA && hitA.prop === a, 'hits the first crate');
  assert.ok(Math.abs(hitA.t - 5.5) < 1e-6, `entry distance ${hitA.t}`);
  assert.equal(segmentHitProp(props, -20, 5, a.z, 20, 5, a.z), null, 'shot above the crates misses');
  damagePropsInRadius(props, a.x, 1, a.z, 4, 999);
  assert.equal(a.alive, false);
  const hitB = segmentHitProp(props, -20, 1.2, a.z, 30, 1.2, a.z);
  assert.ok(hitB && hitB.prop === b, 'second crate becomes the first hit');
});
