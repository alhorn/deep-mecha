// Pure simulation logic for the player mech. No DOM, no Three.js — unit-testable in Node.
//
// Feel notes (heavy mech, no ice-skating):
//  - thrust adds velocity along the wish direction instead of snapping to a target velocity;
//    full speed takes ~0.9 s, boost is faster,
//  - releasing input decelerates firmly (groundFriction) rather than coasting for seconds,
//  - lateral momentum is scrubbed hard by leg grip so turns/strafes do not drift sideways,
//  - yaw has angular acceleration/velocity instead of snapping to the aim angle,
//  - air control is weak, boost thrust works in any direction (including air-boost).

export interface MechStats {
  maxSpeed: number;
  strafeSpeed: number;
  backwardSpeed: number;
  /** Max yaw rate (rad/s). */
  turnRate: number;
  /** Yaw angular acceleration (rad/s^2). */
  turnAccel: number;
  /** Proportional gain from aim error to desired yaw rate. */
  turnGain: number;
  /** Ground thrust when accelerating with input. */
  groundAccel: number;
  /** Ground deceleration when input opposes current velocity. */
  groundBrake: number;
  /** Coasting deceleration with no input. */
  groundFriction: number;
  /** Scrub deceleration while thrusting. */
  groundFrictionThrust: number;
  /** Sideways momentum scrub relative to the wish direction. */
  groundGrip: number;
  airAccel: number;
  airBrake: number;
  airDrag: number;
  jumpSpeed: number;
  boostSpeed: number;
  boostAccel: number;
  boostDrain: number;
  /** After a full energy depletion, boost unlocks once energy regenerates to this value. */
  boostMinEnergy: number;
  energyMax: number;
  energyRegen: number;
  regenDelay: number;
  gravity: number;
  radius: number;
  airBoostGravityScale: number;
  /** Quick dodge (tap boost): launch speed of the dash impulse. */
  dodgeSpeed: number;
  /** Speed scrubbed per second while the dash impulse glides. */
  dodgeDecel: number;
  /** Seconds before another dodge is allowed. */
  dodgeCooldown: number;
  /** Duration of the dash glide (s). */
  dodgeTime: number;
  /** Energy spent per dodge. */
  dodgeDrain: number;
}

export const DEFAULT_STATS: MechStats = {
  maxSpeed: 13,
  strafeSpeed: 9,
  backwardSpeed: 7,
  turnRate: 2.8,
  turnAccel: 14,
  turnGain: 9,
  groundAccel: 23,
  groundBrake: 38,
  groundFriction: 22,
  groundFrictionThrust: 9,
  groundGrip: 55,
  airAccel: 7,
  airBrake: 14,
  airDrag: 1.5,
  jumpSpeed: 10.5,
  boostSpeed: 24,
  boostAccel: 40,
  boostDrain: 28,
  boostMinEnergy: 20,
  energyMax: 100,
  energyRegen: 22,
  regenDelay: 0.6,
  gravity: 26,
  radius: 1.3,
  airBoostGravityScale: 0.4,
  dodgeSpeed: 23,
  dodgeDecel: 34,
  dodgeCooldown: 0.6,
  dodgeTime: 0.22,
  dodgeDrain: 14,
};

export interface MechState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Body facing (radians). yaw = 0 faces -Z; positive yaw turns left. */
  yaw: number;
  /** Current yaw rate (rad/s), positive = turning left. */
  yawVel: number;
  grounded: boolean;
  jumpHeld: boolean;
  energy: number;
  regenTimer: number;
  boostLocked: boolean;
  boosting: boolean;
  /** 1 right after a hard landing, decays to 0 (used for squash / camera dip). */
  landSquash: number;
  bobPhase: number;
  speed: number;
  /** Remaining dash glide time; > 0 while a quick-dodge impulse carries the mech. */
  dodgeTimer: number;
  /** Seconds until the next quick dodge is allowed. */
  dodgeCooldown: number;
  /** Unit direction of the active (or last) dash impulse. */
  dodgeDirX: number;
  dodgeDirZ: number;
}

export interface MechInput {
  moveX: number;
  moveZ: number;
  aimYaw: number;
  jump: boolean;
  boost: boolean;
  /** True only on the press edge of boost (a quick tap) — fires a dodge impulse. */
  dodge?: boolean;
}

export interface StepEvents {
  jumped: boolean;
  landed: boolean;
  /** Downward speed at the moment of landing (0 if not landed this step). */
  landImpact: number;
  boostStarted: boolean;
  dodged: boolean;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Wrap an angle into (-PI, PI]. */
export function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export function createMechState(x = 0, z = 0): MechState {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    yawVel: 0,
    grounded: true,
    jumpHeld: false,
    energy: DEFAULT_STATS.energyMax,
    regenTimer: 0,
    boostLocked: false,
    boosting: false,
    landSquash: 0,
    bobPhase: 0,
    speed: 0,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeDirX: 0,
    dodgeDirZ: 0,
  };
}

/** Add a velocity delta along a unit direction, never overshooting `remaining`. */
function addAlong(s: MechState, dirx: number, dirz: number, dv: number): void {
  if (dv <= 0) return;
  s.vx += dirx * dv;
  s.vz += dirz * dv;
}

function removeSpeed(s: MechState, amount: number): void {
  const sp = Math.hypot(s.vx, s.vz);
  if (sp < 1e-6) return;
  const drop = Math.min(sp, amount);
  s.vx -= (s.vx / sp) * drop;
  s.vz -= (s.vz / sp) * drop;
}

/**
 * Passive friction/drag. On the ground with input we first scrub sideways momentum
 * (leg grip) and then mildly scrub the remaining velocity; with no input the mech
 * coasts; in the air there is only light drag.
 */
function applyFriction(
  s: MechState,
  stats: MechStats,
  dt: number,
  hasInput: boolean,
  dirx: number,
  dirz: number,
  boosting: boolean,
): void {
  if (boosting) return;
  if (s.grounded) {
    if (!hasInput) {
      removeSpeed(s, stats.groundFriction * dt);
      return;
    }
    const vAlong = s.vx * dirx + s.vz * dirz;
    let latX = s.vx - dirx * vAlong;
    let latZ = s.vz - dirz * vAlong;
    const lat = Math.hypot(latX, latZ);
    if (lat > 1e-6) {
      const drop = Math.min(lat, stats.groundGrip * dt);
      latX -= (latX / lat) * drop;
      latZ -= (latZ / lat) * drop;
    }
    s.vx = dirx * vAlong + latX;
    s.vz = dirz * vAlong + latZ;
    removeSpeed(s, stats.groundFrictionThrust * dt);
  } else {
    removeSpeed(s, stats.airDrag * dt);
  }
}

export function stepMech(s: MechState, input: MechInput, stats: MechStats, dt: number): StepEvents {
  const events: StepEvents = { jumped: false, landed: false, landImpact: 0, boostStarted: false, dodged: false };

  // --- facing: angular inertia, limited acceleration and max rate
  const dyaw = wrapAngle(input.aimYaw - s.yaw);
  const desiredYawVel = clamp(dyaw * stats.turnGain, -stats.turnRate, stats.turnRate);
  const maxTurnDv = stats.turnAccel * dt;
  s.yawVel += clamp(desiredYawVel - s.yawVel, -maxTurnDv, maxTurnDv);
  s.yaw = wrapAngle(s.yaw + s.yawVel * dt);

  // --- wish direction in world space, relative to aim yaw
  // forward = (-sin, -cos), right = (cos, -sin)
  const sin = Math.sin(input.aimYaw);
  const cos = Math.cos(input.aimYaw);
  let wx = -sin * input.moveZ + cos * input.moveX;
  let wz = -cos * input.moveZ - sin * input.moveX;
  let wlen = Math.hypot(wx, wz);
  if (wlen > 1) {
    wx /= wlen;
    wz /= wlen;
    wlen = 1;
  }
  const hasInput = wlen > 1e-3;
  const dirx = hasInput ? wx / wlen : 0;
  const dirz = hasInput ? wz / wlen : 0;

  // --- quick dodge: a boost TAP fires a short impulse in the move direction
  // (backwards when standing still). Holding boost does not trigger it.
  if (s.dodgeCooldown > 0) s.dodgeCooldown = Math.max(0, s.dodgeCooldown - dt);
  if (input.dodge && s.dodgeCooldown <= 1e-6 && s.energy >= stats.dodgeDrain) {
    const ddx = hasInput ? dirx : sin;
    const ddz = hasInput ? dirz : cos;
    s.dodgeTimer = stats.dodgeTime;
    s.dodgeCooldown = stats.dodgeCooldown;
    s.dodgeDirX = ddx;
    s.dodgeDirZ = ddz;
    s.energy -= stats.dodgeDrain;
    s.regenTimer = Math.max(s.regenTimer, stats.regenDelay);
    if (s.energy <= 0) {
      s.energy = 0;
      s.boostLocked = true;
    }
    s.vx = ddx * stats.dodgeSpeed;
    s.vz = ddz * stats.dodgeSpeed;
    events.dodged = true;
  }
  const dodging = s.dodgeTimer > 0;

  // --- boost / energy (the dodge glide replaces normal thrust for its short duration)
  if (s.boostLocked && s.energy >= stats.boostMinEnergy) s.boostLocked = false;
  const wasBoosting = s.boosting;
  const boosting = input.boost && !s.boostLocked && s.energy > 0 && !dodging;
  s.boosting = boosting;
  if (boosting && !wasBoosting) events.boostStarted = true;
  if (boosting) {
    s.energy -= stats.boostDrain * dt;
    s.regenTimer = stats.regenDelay;
    if (s.energy <= 0) {
      s.energy = 0;
      s.boostLocked = true;
    }
  } else {
    s.regenTimer -= dt;
    if (s.regenTimer <= 0) s.energy = Math.min(stats.energyMax, s.energy + stats.energyRegen * dt);
  }

  if (dodging) {
    // Dash glide: the impulse carries in its locked direction while braking linearly;
    // leg grip and normal thrust are suspended so the burst reads as a sharp sidestep.
    removeSpeed(s, stats.dodgeDecel * dt);
    s.dodgeTimer = Math.max(0, s.dodgeTimer - dt);
  } else {
    // --- decide thrust along the wish direction before friction
    let thrustCap = 0;
    let thrustAccel = 0;
    if (hasInput) {
      const vAlong = s.vx * dirx + s.vz * dirz;
      if (boosting) {
        thrustCap = stats.boostSpeed * wlen;
        thrustAccel = stats.boostAccel;
      } else {
        let cap = stats.maxSpeed;
        if (input.moveZ < -0.01) cap = stats.backwardSpeed;
        else if (Math.abs(input.moveZ) <= 0.01) cap = stats.strafeSpeed;
        thrustCap = cap * wlen;
        const opposing = vAlong < -0.5;
        if (s.grounded) thrustAccel = opposing ? stats.groundBrake : stats.groundAccel;
        else thrustAccel = opposing ? stats.airBrake : stats.airAccel;
      }
      // Clearly overspeed along the wish direction (e.g. right after boost/dodge): no thrust, full friction.
      if (vAlong >= thrustCap + 0.25) thrustAccel = 0;
    }
    const thrusting = hasInput && thrustAccel > 0;

    // --- friction (leg grip only while actively thrusting, full ground friction otherwise), then thrust
    applyFriction(s, stats, dt, thrusting, dirx, dirz, boosting);
    if (thrusting) {
      const vAlong = s.vx * dirx + s.vz * dirz;
      if (vAlong < thrustCap) addAlong(s, dirx, dirz, Math.min(thrustAccel * dt, thrustCap - vAlong));
    }
  }

  // --- vertical
  if (s.grounded && input.jump && !s.jumpHeld) {
    s.vy = stats.jumpSpeed;
    s.grounded = false;
    events.jumped = true;
  }
  s.jumpHeld = input.jump;
  if (!s.grounded) {
    const g = boosting ? stats.gravity * stats.airBoostGravityScale : stats.gravity;
    s.vy -= g * dt;
  }

  // --- integrate
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.y += s.vy * dt;
  if (s.y <= 0) {
    const impact = -s.vy;
    s.y = 0;
    s.vy = 0;
    if (!s.grounded) {
      s.grounded = true;
      events.landed = true;
      events.landImpact = impact;
      s.landSquash = Math.min(1, impact / 18);
    }
  }

  s.landSquash *= Math.exp(-9 * dt);
  if (s.landSquash < 1e-4) s.landSquash = 0;

  s.speed = Math.hypot(s.vx, s.vz);
  s.bobPhase += s.speed * dt * 0.45;
  return events;
}
