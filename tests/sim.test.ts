import test from 'node:test';
import assert from 'node:assert/strict';
import { createMechState, DEFAULT_STATS, stepMech, wrapAngle } from '../src/sim/mech.ts';
import type { MechInput, MechState } from '../src/sim/mech.ts';
import { ARENA_HALF, collideArena, collideCircle, getColliders } from '../src/sim/arena.ts';
import type { Box, SolidBox } from '../src/sim/arena.ts';
import { resolveCamera } from '../src/sim/camera.ts';

const DT = 1 / 60;

function input(over: Partial<MechInput> = {}): MechInput {
  return { moveX: 0, moveZ: 0, aimYaw: 0, jump: false, boost: false, ...over };
}

function run(s: MechState, inp: MechInput, seconds: number): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) stepMech(s, inp, DEFAULT_STATS, DT);
}

test('wrapAngle normalizes into (-PI, PI]', () => {
  assert.ok(Math.abs(wrapAngle(0)) < 1e-9);
  assert.ok(Math.abs(wrapAngle(Math.PI * 2 + 0.1) - 0.1) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-Math.PI * 2 - 0.1) + 0.1) < 1e-9);
  assert.ok(Math.abs(Math.abs(wrapAngle(Math.PI + 0.2)) - (Math.PI - 0.2)) < 1e-9);
});

test('forward thrust reaches max speed in about one second', () => {
  const s = createMechState(0, 0);
  run(s, input({ moveZ: 1 }), 1);
  assert.ok(Math.abs(s.speed - DEFAULT_STATS.maxSpeed) < 0.4, `speed@1s=${s.speed}`);

  run(s, input({ moveZ: 1 }), 2);
  assert.ok(Math.abs(s.vz + DEFAULT_STATS.maxSpeed) < 0.3, `vz=${s.vz}`);
  assert.ok(Math.abs(s.vx) < 1e-6);
  assert.ok(s.z < -20, `z=${s.z}`);
});

test('acceleration is gradual and releasing input decelerates without instant stop', () => {
  const s = createMechState(0, 0);
  run(s, input({ moveZ: 1 }), 0.5);
  assert.ok(s.speed > 2 && s.speed < DEFAULT_STATS.maxSpeed - 2, `speed@0.5s=${s.speed}`);

  run(s, input({ moveZ: 1 }), 2.5);
  assert.ok(Math.abs(s.speed - DEFAULT_STATS.maxSpeed) < 0.3, `cruise=${s.speed}`);

  const zAtRelease = s.z;
  run(s, input(), 0.25);
  assert.ok(s.speed > DEFAULT_STATS.maxSpeed * 0.45, `speed 0.25s after release=${s.speed}`);
  run(s, input(), 0.9);
  assert.ok(s.speed < 0.05, `expected to be stopped soon after release, speed=${s.speed}`);
  const coast = zAtRelease - s.z;
  assert.ok(coast > 3 && coast < 6, `coast distance=${coast}`);
});

test('counter-thrust brakes faster than releasing input', () => {
  const coast = createMechState(0, 0);
  run(coast, input({ moveZ: 1 }), 3);
  run(coast, input(), 0.25);

  const brake = createMechState(0, 0);
  run(brake, input({ moveZ: 1 }), 3);
  run(brake, input({ moveZ: -1 }), 0.25);

  assert.ok(brake.speed < coast.speed - 3, `coast=${coast.speed} brake=${brake.speed}`);
});

test('boost drains energy, exceeds normal speed, then momentum carries after release', () => {
  const s = createMechState();
  run(s, input({ moveZ: 1, boost: true }), 2);
  assert.equal(s.boosting, true);
  assert.ok(Math.abs(s.vz + DEFAULT_STATS.boostSpeed) < 0.5, `vz=${s.vz}`);
  assert.ok(s.energy < DEFAULT_STATS.energyMax - 30, `energy=${s.energy}`);

  const e = s.energy;
  run(s, input({ moveZ: 1 }), 0.3);
  assert.ok(s.energy <= e + 1e-9, 'no regen during delay');
  assert.equal(s.boosting, false);
  assert.ok(s.speed > DEFAULT_STATS.maxSpeed + 3.5, `post-boost momentum=${s.speed}`);

  run(s, input({ moveZ: 1 }), 1.5);
  assert.ok(s.energy > e + 10, `energy=${s.energy}`);
});

test('full depletion locks boost until energy recovers to boostMinEnergy', () => {
  const s = createMechState();
  s.energy = 5;
  const boost = input({ moveZ: 1, boost: true });
  run(s, boost, 1);
  assert.equal(s.energy > 0, true, 'regen started');
  assert.equal(s.boostLocked, true);
  assert.equal(s.boosting, false);
  assert.ok(s.speed < DEFAULT_STATS.boostSpeed - 3, `speed=${s.speed}`);
  assert.ok(s.energy < DEFAULT_STATS.boostMinEnergy);

  run(s, boost, 1.2);
  assert.equal(s.boostLocked, false);
  assert.equal(s.boosting, true);
});

test('jump leaves the ground and lands back; holding does not re-jump', () => {
  const s = createMechState();
  run(s, input({ jump: true }), 0.1);
  assert.equal(s.grounded, false);
  assert.ok(s.vy > 0 && s.y > 0.5, `y=${s.y} vy=${s.vy}`);
  run(s, input({ jump: true }), 2);
  assert.equal(s.grounded, true);
  assert.equal(s.y, 0);
  run(s, input({ jump: false }), 0.1);
  run(s, input({ jump: true }), 0.1);
  assert.equal(s.grounded, false, 're-press jumps again');
});

test('landing reports an impact and the squash decays to zero', () => {
  const s = createMechState();
  stepMech(s, input({ jump: true }), DEFAULT_STATS, DT);
  let impact = 0;
  for (let i = 0; i < 120; i++) {
    const ev = stepMech(s, input({ jump: true }), DEFAULT_STATS, DT);
    if (ev.landed) impact = ev.landImpact;
  }
  assert.ok(impact > 9, `impact=${impact}`);
  assert.equal(s.grounded, true);
  run(s, input({ jump: true }), 1);
  assert.ok(s.landSquash < 0.01, `squash=${s.landSquash}`);
});

test('yaw has angular inertia and settles on the aim angle', () => {
  const s = createMechState();
  stepMech(s, input({ aimYaw: Math.PI / 2 }), DEFAULT_STATS, DT);
  // First step: angular velocity ramps up from zero instead of snapping.
  assert.ok(Math.abs(s.yawVel - DEFAULT_STATS.turnAccel * DT) < 1e-9, `yawVel=${s.yawVel}`);
  assert.ok(Math.abs(s.yaw - s.yawVel * DT) < 1e-12, `yaw=${s.yaw}`);

  // Never exceeds the max turn rate while turning.
  let peak = 0;
  for (let i = 0; i < 180; i++) {
    stepMech(s, input({ aimYaw: Math.PI / 2 }), DEFAULT_STATS, DT);
    peak = Math.max(peak, Math.abs(s.yawVel));
  }
  assert.ok(peak <= DEFAULT_STATS.turnRate + 1e-9, `peak yawVel=${peak}`);
  assert.ok(Math.abs(wrapAngle(s.yaw - Math.PI / 2)) < 0.01, `yaw=${s.yaw}`);
  assert.ok(Math.abs(s.yawVel) < 0.05, `yawVel=${s.yawVel}`);
});

test('sidestep grips the ground and does not drift sideways for long', () => {
  const s = createMechState();
  run(s, input({ moveZ: 1 }), 3); // full forward speed along -Z
  run(s, input({ moveX: 1 }), 0.2); // strafe right: legs grip, momentum transfers instead of sliding on
  assert.ok(s.speed > 2.5, `speed shortly after sidestep=${s.speed}`);
  assert.ok(s.vz > -8, `forward slide still too strong: vz=${s.vz}`);
  run(s, input({ moveX: 1 }), 3);
  assert.ok(Math.abs(s.vx - DEFAULT_STATS.strafeSpeed) < 0.3, `vx=${s.vx}`);
  assert.ok(Math.abs(s.vz) < 0.05, `vz=${s.vz}`);
});

test('circle resolves against an AABB face and from inside the box', () => {
  const box: Box = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };

  const a = { x: 1.4, z: 0, vx: -5, vz: 0 };
  assert.equal(collideCircle(a, box, 1), true);
  assert.ok(Math.abs(a.x - 2) < 1e-9, `x=${a.x}`);
  assert.equal(a.vx, 0);

  const b = { x: 0.2, z: 0.1, vx: 0, vz: 0 };
  assert.equal(collideCircle(b, box, 1), true);
  assert.ok(Math.abs(b.x - 2) < 1e-9, `x=${b.x}`);

  const c = { x: 5, z: 5, vx: 1, vz: 1 };
  assert.equal(collideCircle(c, box, 1), false);
});

test('arena walls stop the mech', () => {
  const s = createMechState(13, 0); // clear lane along -Z
  const cols = getColliders();
  for (let i = 0; i < 600; i++) {
    stepMech(s, input({ moveZ: 1 }), DEFAULT_STATS, DT);
    collideArena(s, cols, DEFAULT_STATS.radius);
  }
  const expected = -ARENA_HALF + DEFAULT_STATS.radius;
  assert.ok(s.z >= expected - 1e-6, `z=${s.z}`);
  assert.ok(s.z < expected + 0.5, `z=${s.z}`);
  assert.ok(Math.abs(s.vz) < 0.5, `vz=${s.vz}`);
});


// ---------------------------------------------------------------------------
// Quick dodge (boost tap impulse)
// ---------------------------------------------------------------------------

test('dodge: a tap launches a quick impulse in the move direction, costs energy and locks direction during the glide', () => {
  const s = createMechState(0, 0);
  const ev = stepMech(s, input({ moveZ: 1, dodge: true }), DEFAULT_STATS, DT);
  assert.equal(ev.dodged, true);
  assert.ok(Math.abs(s.vz + DEFAULT_STATS.dodgeSpeed) < 1.2, `vz after dash=${s.vz}`);
  assert.ok(Math.abs(s.vx) < 0.5);
  assert.ok(s.dodgeTimer > 0);
  assert.ok(Math.abs(s.energy - (DEFAULT_STATS.energyMax - DEFAULT_STATS.dodgeDrain)) < 0.5);
  // Direction is locked during the glide: reversing the stick does not cancel the impulse.
  run(s, input({ moveZ: -1 }), 0.1);
  assert.ok(s.vz < -8, `glide keeps the original direction (vz=${s.vz})`);
  assert.ok(s.z < -1.4, `mech travelled forward (z=${s.z.toFixed(2)})`);
});

test('dodge: neutral input side-steps backwards relative to aim; diagonal input is normalized', () => {
  const s = createMechState(0, 0);
  const ev = stepMech(s, input({ dodge: true }), DEFAULT_STATS, DT);
  assert.equal(ev.dodged, true);
  assert.ok(s.vz > DEFAULT_STATS.dodgeSpeed * 0.9, 'neutral dodge goes backwards (+Z at yaw 0)');
  assert.ok(Math.abs(s.vx) < 0.3);

  const d = createMechState(0, 0);
  stepMech(d, input({ moveX: 1, moveZ: 1, dodge: true }), DEFAULT_STATS, DT);
  const sp = Math.hypot(d.vx, d.vz);
  assert.ok(Math.abs(sp - DEFAULT_STATS.dodgeSpeed) < 1.2, `diagonal dash speed=${sp}`);
  assert.ok(Math.abs(d.vx + d.vz) < 0.8, 'diagonal dash is 45 degrees');

  const yawed = createMechState(0, 0);
  stepMech(yawed, input({ moveZ: 1, aimYaw: Math.PI / 2, dodge: true }), DEFAULT_STATS, DT);
  assert.ok(yawed.vx < -DEFAULT_STATS.dodgeSpeed * 0.9, 'forward at aimYaw=+90deg is -X');
});

test('dodge: cooldown and energy gate further dashes; holding boost never dashes', () => {
  const s = createMechState(0, 0);
  const first = stepMech(s, input({ moveZ: 1, dodge: true }), DEFAULT_STATS, DT);
  assert.equal(first.dodged, true);
  const energyAfter = s.energy;
  // Immediate second tap is ignored (cooldown) and costs nothing.
  const second = stepMech(s, input({ moveZ: 1, dodge: true }), DEFAULT_STATS, DT);
  assert.equal(second.dodged, false);
  assert.equal(s.energy, energyAfter);
  // Wait out the cooldown: the next tap works again.
  run(s, input(), DEFAULT_STATS.dodgeCooldown + 0.05);
  const third = stepMech(s, input({ moveX: 1, dodge: true }), DEFAULT_STATS, DT);
  assert.equal(third.dodged, true);
  assert.ok(s.energy < energyAfter);
  // Too little energy: no dash, no drain.
  const low = createMechState(0, 0);
  low.energy = DEFAULT_STATS.dodgeDrain - 1;
  low.regenTimer = 1; // keep regen out of this single step
  const ev = stepMech(low, input({ dodge: true }), DEFAULT_STATS, DT);
  assert.equal(ev.dodged, false);
  assert.equal(low.energy, DEFAULT_STATS.dodgeDrain - 1);
  // Holding boost (no dodge edge) is plain thrust, never a dash.
  const holder = createMechState(0, 0);
  let dashed = false;
  for (let i = 0; i < 60; i++) {
    const e = stepMech(holder, input({ moveZ: 1, boost: true }), DEFAULT_STATS, DT);
    dashed = dashed || e.dodged;
  }
  assert.equal(dashed, false);
  assert.equal(holder.boosting, true);
});

test('dodge: boost press fires the dash instead of boost thrust, and the dash covers a short bounded distance', () => {
  const s = createMechState(0, 0);
  const ev = stepMech(s, input({ moveX: 1, boost: true, dodge: true }), DEFAULT_STATS, DT);
  assert.equal(ev.dodged, true);
  assert.equal(ev.boostStarted, false);
  assert.equal(s.boosting, false, 'dodge takes priority over boost on the press frame');
  // Glide + coast: run to a full stop with no further input.
  let peak = s.speed;
  for (let i = 0; i < 180; i++) {
    stepMech(s, input(), DEFAULT_STATS, DT);
    peak = Math.max(peak, s.speed);
  }
  assert.equal(s.speed, 0);
  const dist = Math.abs(s.x);
  assert.ok(peak > DEFAULT_STATS.strafeSpeed + 8, `dash peak speed ${peak}`);
  assert.ok(dist > 8 && dist < 12.5, `dash distance ${dist.toFixed(2)}m`);
  assert.ok(Math.abs(s.z) < 0.05, 'strafe dash stays on its axis');
});


test('camera pull-in: occluders between pivot and desired position pull the camera in front of them', () => {
  const wall: SolidBox = { minX: -5, maxX: 5, minY: 0, maxY: 8, minZ: 10, maxZ: 12 };
  const pivot = { x: 0, y: 3, z: 0 };
  // Nothing between pivot and the desired spot: untouched.
  const free = resolveCamera(pivot, { x: 0, y: 5, z: 9 }, [wall]);
  assert.equal(free.blocked, false);
  assert.deepEqual([free.x, free.y, free.z], [0, 5, 9]);
  // Desired spot inside the wall: camera stops in front of the padded wall face (10 - 0.3 - 0.25).
  const hit = resolveCamera(pivot, { x: 0, y: 3, z: 12 }, [wall], 0.3, 0.7, 0.25);
  assert.equal(hit.blocked, true);
  assert.ok(Math.abs(hit.z - 9.45) < 1e-6, `camera pulled in front of the wall (z=${hit.z})`);
  assert.ok(Math.abs(hit.x) < 1e-9 && Math.abs(hit.y - 3) < 1e-9, 'pulled point stays on the pivot->desired ray');
  assert.ok(Math.abs(hit.dist - hit.z) < 1e-6);
  // A wall further behind still stops the camera before it, not at a fixed closest distance.
  const far = resolveCamera(pivot, { x: 0, y: 3, z: 20 }, [wall]);
  assert.equal(far.blocked, true);
  assert.ok(Math.abs(far.z - 9.45) < 1e-6);
  // Blockers off to the side do not interfere.
  assert.equal(resolveCamera(pivot, { x: 12, y: 3, z: 12 }, [wall]).blocked, false);
  // A low tunnel roof above the pivot keeps the camera underneath it instead of popping through.
  const roof: SolidBox = { minX: -6, maxX: 6, minY: 3.0, maxY: 3.9, minZ: -10, maxZ: 0 };
  const up = resolveCamera({ x: 0, y: 2.1, z: 0 }, { x: 0, y: 7.7, z: -9 }, [roof], 0.3, 0.7, 0.25);
  assert.equal(up.blocked, true);
  assert.ok(up.y < 3.0, `camera stays under the roof (y=${up.y.toFixed(2)})`);
  assert.ok(up.dist < 9.5);
});
