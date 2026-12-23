export interface ControlState {
  moveX: number;
  moveZ: number;
  aimYaw: number;
  aimPitch: number;
  jump: boolean;
  boost: boolean;
  /** True only on the frame boost goes from released to pressed (Shift tap / gamepad trigger tap). */
  boostPressed: boolean;
  fire: boolean;
  missiles: boolean;
  blade: boolean;
  lockPressed: boolean;
  /** True when the player is actively steering the view this frame (mouse/arrows/right stick). */
  lookActive: boolean;
  pointerLocked: boolean;
  gamepad: boolean;
}

const PITCH_MIN = -0.3;
const PITCH_MAX = 0.95;
const MOUSE_SENS = 0.0022;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const deadzone = (v: number): number => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);

/**
 * Keyboard + mouse (pointer lock) + gamepad. Pointer lock is optional: arrows also aim.
 * Rifle: LMB / J · Missiles: RMB / K · Blade: F / L · Lock-cycle: Tab / Q
 * Gamepad: X rifle, Y missiles, B blade, LB lock-cycle.
 */
export class Input {
  private readonly keys = new Set<string>();
  private readonly mouseButtons = new Set<number>();
  private justPressed = new Set<string>();
  private prevPadLock = false;
  private prevBoost = false;
  private mouseDx = 0;
  private mouseDy = 0;
  private yaw = 0;
  private pitch = 0.22;
  private locked = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)
      ) {
        e.preventDefault();
      }
      if (!e.repeat) this.justPressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
      this.justPressed.clear();
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDx += e.movementX;
      this.mouseDy += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0 || e.button === 2) {
        this.mouseButtons.add(e.button);
        this.justPressed.add(`Mouse${e.button}`);
      }
    });
    document.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) this.mouseButtons.clear();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('click', () => {
      if (this.locked) return;
      try {
        const res = this.canvas.requestPointerLock() as unknown;
        if (res instanceof Promise) res.catch(() => undefined);
      } catch {
        // Pointer lock can be rejected (e.g. too soon after exiting); ignore.
      }
    });
  }

  private has(code: string): boolean {
    return this.keys.has(code);
  }

  /** Used by lock-on auto-tracking to steer the view. */
  setAim(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = pitch;
  }

  sample(dt: number): ControlState {
    const pressed = this.justPressed;
    this.justPressed = new Set<string>();

    // --- keyboard
    let moveX = (this.has('KeyD') ? 1 : 0) - (this.has('KeyA') ? 1 : 0);
    let moveZ = (this.has('KeyW') ? 1 : 0) - (this.has('KeyS') ? 1 : 0);
    let jump = this.has('Space');
    let boost = this.has('ShiftLeft') || this.has('ShiftRight');
    let fire = this.has('KeyJ') || (this.locked && this.mouseButtons.has(0));
    let missiles = this.has('KeyK') || (this.locked && this.mouseButtons.has(2));
    let blade = this.has('KeyF') || this.has('KeyL');
    let lockPressed = pressed.has('Tab') || pressed.has('KeyQ') || pressed.has('Mouse1');

    // --- mouse aim (when pointer-locked) + arrow-key fallback
    // Micro-jitter (a resting hand on the mouse) must not count as deliberate steering,
    // otherwise lock-on auto-tracking would constantly disengage.
    const hadMouse = Math.abs(this.mouseDx) + Math.abs(this.mouseDy) > 2;
    const turn = (this.has('ArrowLeft') ? 1 : 0) - (this.has('ArrowRight') ? 1 : 0);
    const tilt = (this.has('ArrowDown') ? 1 : 0) - (this.has('ArrowUp') ? 1 : 0);
    let lookActive = hadMouse || turn !== 0 || tilt !== 0;
    this.yaw += turn * 2.4 * dt - this.mouseDx * MOUSE_SENS;
    this.pitch += tilt * 1.5 * dt + this.mouseDy * MOUSE_SENS;
    this.mouseDx = 0;
    this.mouseDy = 0;

    // --- gamepad (first connected)
    let gamepad = false;
    let padLock = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      gamepad = true;
      const lx = deadzone(pad.axes[0] ?? 0);
      const ly = deadzone(pad.axes[1] ?? 0);
      const rx = deadzone(pad.axes[2] ?? 0);
      const ry = deadzone(pad.axes[3] ?? 0);
      moveX = clamp(moveX + lx, -1, 1);
      moveZ = clamp(moveZ - ly, -1, 1);
      this.yaw -= rx * 2.8 * dt;
      this.pitch += ry * 1.8 * dt;
      if (Math.abs(rx) > 0.2 || Math.abs(ry) > 0.2) lookActive = true;
      const btn = (i: number): boolean => pad.buttons[i]?.pressed === true;
      if (btn(0)) jump = true;
      if (btn(5) || btn(7)) boost = true;
      if (btn(1)) blade = true;
      if (btn(2)) fire = true;
      if (btn(3)) missiles = true;
      if (btn(4)) padLock = true;
      break;
    }
    lockPressed = lockPressed || (padLock && !this.prevPadLock);
    this.prevPadLock = padLock;

    this.pitch = clamp(this.pitch, PITCH_MIN, PITCH_MAX);
    const boostPressed = boost && !this.prevBoost;
    this.prevBoost = boost;
    return {
      moveX: clamp(moveX, -1, 1),
      moveZ: clamp(moveZ, -1, 1),
      aimYaw: this.yaw,
      aimPitch: this.pitch,
      jump,
      boost,
      boostPressed,
      fire,
      missiles,
      blade,
      lockPressed,
      lookActive,
      pointerLocked: this.locked,
      gamepad,
    };
  }
}
