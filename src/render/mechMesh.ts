import * as THREE from 'three';
import type { ArmsId, BladeId, CoreId, FrameId, HeadId, LegsId, RightId, ShoulderId } from '../sim/build.ts';

/** Visual configuration of a mech: frame silhouette, body parts plus equipped weapons. */
export interface MechVisualOptions {
  frame: FrameId;
  right: RightId;
  blade: BladeId;
  shoulder: ShoulderId;
  head?: HeadId;
  core?: CoreId;
  arms?: ArmsId;
  legs?: LegsId;
}

export const DEFAULT_VISUAL: MechVisualOptions = {
  frame: 'medium',
  right: 'rifle',
  blade: 'blade',
  shoulder: 'pod',
  head: 'std',
  core: 'std',
  arms: 'std',
  legs: 'std',
};

export interface MechRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  flames: THREE.Mesh[];
}

// Armored Core 1 inspired scheme: dark navy/gunmetal armour, ivory secondary plates, black mechanics.
const BASE_COLORS = {
  armor: 0x2e3a48,
  armorLight: 0xd8d0ba,
  armorDark: 0x1b222b,
  joint: 0x101317,
  accent: 0xd08a32,
  metal: 0x8a929a,
  visor: 0x7fe6ff,
  flame: 0xffb347,
};

export type MechPalette = typeof BASE_COLORS;

export const ENEMY_COLORS: Partial<MechPalette> = {
  armor: 0x6e3a36,
  armorLight: 0xc8b4a4,
  armorDark: 0x381e1d,
  joint: 0x190f12,
  accent: 0xff5a3c,
  metal: 0x948a86,
  visor: 0xff4a4a,
  flame: 0xff5a3c,
};

export const STRIKER_COLORS: Partial<MechPalette> = {
  armor: 0x8a5a2c,
  armorLight: 0xddc898,
  armorDark: 0x442c18,
  joint: 0x1c1610,
  accent: 0xffd23c,
  metal: 0xb0a090,
  visor: 0xffe066,
  flame: 0xffc040,
};

export const HEAVY_COLORS: Partial<MechPalette> = {
  armor: 0x3c4250,
  armorLight: 0x9c9caa,
  armorDark: 0x1e222b,
  joint: 0x111318,
  accent: 0xff4a3a,
  metal: 0x8a8a96,
  visor: 0xff3030,
  flame: 0xff5a3c,
};

interface FrameDims {
  chestW: number;
  chestD: number;
  chestH: number;
  chestY: number;
  hipX: number;
  thighW: number;
  thighD: number;
  shinW: number;
  shinD: number;
  footW: number;
  footScale: number;
  shoulderX: number;
  shoulderY: number;
  armX: number;
  armR: number;
  elbowY: number;
  podX: number;
  podY: number;
  podZ: number;
  podW: number;
  podH: number;
  podD: number;
  packW: number;
  packH: number;
  packD: number;
  packZ: number;
  nozzleR: number;
  nozzles: 2 | 4;
  cannonR: number;
  cannonLen: number;
}

const FRAME_DIMS: Record<FrameId, FrameDims> = {
  light: {
    chestW: 1.74,
    chestD: 1.2,
    chestH: 0.8,
    chestY: 3.04,
    hipX: 0.52,
    thighW: 0.5,
    thighD: 0.56,
    shinW: 0.54,
    shinD: 0.6,
    footW: 0.56,
    footScale: 0.9,
    shoulderX: 1.14,
    shoulderY: 3.28,
    armX: 1.18,
    armR: 0.25,
    elbowY: 2.5,
    podX: 0.76,
    podY: 4.04,
    podZ: 0.14,
    podW: 0.62,
    podH: 0.5,
    podD: 0.84,
    packW: 0.84,
    packH: 0.8,
    packD: 0.5,
    packZ: 0.72,
    nozzleR: 0.22,
    nozzles: 2,
    cannonR: 0.23,
    cannonLen: 1.64,
  },
  medium: {
    chestW: 1.98,
    chestD: 1.34,
    chestH: 0.92,
    chestY: 3.12,
    hipX: 0.62,
    thighW: 0.6,
    thighD: 0.64,
    shinW: 0.64,
    shinD: 0.7,
    footW: 0.66,
    footScale: 1.0,
    shoulderX: 1.32,
    shoulderY: 3.36,
    armX: 1.38,
    armR: 0.3,
    elbowY: 2.56,
    podX: 0.88,
    podY: 4.2,
    podZ: 0.16,
    podW: 0.72,
    podH: 0.58,
    podD: 0.96,
    packW: 0.96,
    packH: 0.9,
    packD: 0.56,
    packZ: 0.82,
    nozzleR: 0.27,
    nozzles: 2,
    cannonR: 0.28,
    cannonLen: 1.95,
  },
  heavy: {
    chestW: 2.36,
    chestD: 1.62,
    chestH: 1.06,
    chestY: 3.24,
    hipX: 0.76,
    thighW: 0.74,
    thighD: 0.78,
    shinW: 0.78,
    shinD: 0.86,
    footW: 0.82,
    footScale: 1.1,
    shoulderX: 1.62,
    shoulderY: 3.5,
    armX: 1.7,
    armR: 0.37,
    elbowY: 2.62,
    podX: 1.08,
    podY: 4.4,
    podZ: 0.18,
    podW: 0.86,
    podH: 0.68,
    podD: 1.06,
    packW: 1.2,
    packH: 1.06,
    packD: 0.66,
    packZ: 0.98,
    nozzleR: 0.33,
    nozzles: 4,
    cannonR: 0.35,
    cannonLen: 2.2,
  },
  vanguard: {
    chestW: 2.12,
    chestD: 1.48,
    chestH: 0.99,
    chestY: 3.18,
    hipX: 0.69,
    thighW: 0.67,
    thighD: 0.71,
    shinW: 0.71,
    shinD: 0.78,
    footW: 0.74,
    footScale: 1.05,
    shoulderX: 1.47,
    shoulderY: 3.43,
    armX: 1.54,
    armR: 0.335,
    elbowY: 2.59,
    podX: 0.98,
    podY: 4.3,
    podZ: 0.17,
    podW: 0.79,
    podH: 0.63,
    podD: 1.0,
    packW: 1.07,
    packH: 0.98,
    packD: 0.6,
    packZ: 0.9,
    nozzleR: 0.3,
    nozzles: 2,
    cannonR: 0.31,
    cannonLen: 2.07,
  },
};

// ---------------------------------------------------------------------------
// Hard-surface geometry helpers
// ---------------------------------------------------------------------------

type Pt = [number, number];

/**
 * Extrude an angular side profile along X with a tight bevel. Profile points are [forward, up]:
 * +forward points toward local -Z (the mech's front), +up stays +Y.
 */
function extrudeProfile(points: Pt[], width: number, bevel = 0.04): THREE.BufferGeometry {
  let pts = points;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    area += x0 * y1 - x1 * y0;
  }
  if (area < 0) pts = [...pts].reverse();
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const depth = Math.max(0.015, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tapered box centred at the origin with flat-shaded faces: bottom wB x dB, top wT x dT, height h.
 * Optional top shift along Z / X makes slanted armour wedges.
 */
function taperBox(
  wB: number,
  dB: number,
  wT: number,
  dT: number,
  h: number,
  shiftZ = 0,
  shiftX = 0,
): THREE.BufferGeometry {
  const hy = h / 2;
  const b = {
    b00: [-wB / 2, -hy, -dB / 2],
    b10: [wB / 2, -hy, -dB / 2],
    b11: [wB / 2, -hy, dB / 2],
    b01: [-wB / 2, -hy, dB / 2],
  } as Record<string, number[]>;
  const xs = shiftX;
  const zs = shiftZ;
  const t = {
    t00: [-wT / 2 + xs, hy, -dT / 2 + zs],
    t10: [wT / 2 + xs, hy, -dT / 2 + zs],
    t11: [wT / 2 + xs, hy, dT / 2 + zs],
    t01: [-wT / 2 + xs, hy, dT / 2 + zs],
  } as Record<string, number[]>;
  const v: number[] = [];
  const quad = (a: number[], bb: number[], c: number[], dd: number[]): void => {
    v.push(a[0], a[1], a[2], bb[0], bb[1], bb[2], c[0], c[1], c[2]);
    v.push(a[0], a[1], a[2], c[0], c[1], c[2], dd[0], dd[1], dd[2]);
  };
  quad(b.b00, b.b10, b.b11, b.b01); // bottom
  quad(t.t00, t.t01, t.t11, t.t10); // top
  quad(b.b00, t.t00, t.t10, b.b10); // front (-Z)
  quad(b.b11, t.t11, t.t01, b.b01); // back (+Z)
  quad(b.b10, t.t10, t.t11, b.b11); // right (+X)
  quad(b.b01, t.t01, t.t00, b.b00); // left (-X)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  geo.computeVertexNormals();
  return geo;
}

/** Faceted cylinder (axis Y). */
function cylGeo(rTop: number, rBot: number, h: number, seg = 8, open = false): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
}

/** Rotate a geometry in place and return it. */
function rot(geo: THREE.BufferGeometry, rx: number, ry = 0, rz = 0): THREE.BufferGeometry {
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  return geo;
}

export function createMechMesh(
  paletteOverrides: Partial<MechPalette> = {},
  options: Partial<MechVisualOptions> = {},
): MechRig {
  const frame: FrameId = options.frame ?? DEFAULT_VISUAL.frame;
  const right: RightId = options.right ?? DEFAULT_VISUAL.right;
  const blade: BladeId = options.blade ?? DEFAULT_VISUAL.blade;
  const shoulder: ShoulderId = options.shoulder ?? DEFAULT_VISUAL.shoulder;
  const headId: HeadId = options.head ?? 'std';
  const coreId: CoreId = options.core ?? 'std';
  const armsId: ArmsId = options.arms ?? 'std';
  const legsId: LegsId = options.legs ?? 'std';
  const d = FRAME_DIMS[frame];
  const cols: MechPalette = { ...BASE_COLORS, ...paletteOverrides };

  // Derived tonal layers so armour reads as layered plates even with a single palette colour.
  const shade = (hex: number, k: number): number => {
    const c = new THREE.Color(hex);
    if (k <= 1) c.multiplyScalar(k);
    else c.lerp(new THREE.Color(0xffffff), k - 1);
    return c.getHex();
  };
  const toneA = cols.armor;
  const toneB = shade(cols.armor, 1.26);
  const toneC = shade(cols.armor, 0.62);
  const steel = cols.armorDark;
  const steelHi = shade(cols.armorDark, 1.3);
  const ivory = cols.armorLight;
  const ivoryDim = shade(cols.armorLight, 0.72);
  const joint = cols.joint;
  const metal = cols.metal;
  const accent = cols.accent;
  const dark = 0x0d1014;

  const matCache = new Map<string, THREE.MeshLambertMaterial>();
  const L = (color: number, doubleSided = false): THREE.MeshLambertMaterial => {
    const key = `${color}:${doubleSided ? 1 : 0}`;
    let m = matCache.get(key);
    if (!m) {
      m = new THREE.MeshLambertMaterial({
        color,
        flatShading: true,
        side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
      matCache.set(key, m);
    }
    return m;
  };
  const basicCache = new Map<number, THREE.MeshBasicMaterial>();
  const B = (color: number): THREE.MeshBasicMaterial => {
    let m = basicCache.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color });
      basicCache.set(color, m);
    }
    return m;
  };
  const visorMat = B(cols.visor);
  const flameMat = B(cols.flame);
  const accentGlow = B(accent);

  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const body = new THREE.Group();
  root.add(body);
  const flames: THREE.Mesh[] = [];

  const add = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const grp = (parent: THREE.Object3D, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.set(rx, ry, rz);
    parent.add(g);
    return g;
  };
  /** Row of small slats (vent grille) facing -Z or rotated by caller. */
  const slats = (
    parent: THREE.Object3D,
    count: number,
    w: number,
    gap: number,
    thick: number,
    depth: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    const g = grp(parent, x, y, z, rx, ry, rz);
    for (let i = 0; i < count; i++) {
      add(g, new THREE.BoxGeometry(w, thick, depth), mat, 0, (i - (count - 1) / 2) * gap, 0);
    }
  };

  const chestY = d.chestY;
  const armX = d.armX;
  const elbowY = d.elbowY;
  const handY = elbowY - 0.78;
  const packR = d.nozzleR;

  // =========================================================================
  // Pelvis & exposed mechanical waist
  // =========================================================================
  // Waist mechanics: central column + stacked rings + side pistons.
  add(body, taperBox(0.52, 0.5, 0.44, 0.44, 0.44), L(joint), 0, 2.42, 0.02);
  add(body, rot(cylGeo(0.31, 0.31, 0.09, 10), Math.PI / 2), L(toneC), 0, 2.33, 0);
  add(body, rot(cylGeo(0.28, 0.28, 0.08, 10), Math.PI / 2), L(metal), 0, 2.5, 0);
  add(body, rot(cylGeo(0.3, 0.3, 0.06, 10), Math.PI / 2), L(accent), 0, 2.42, 0);
  for (const side of [-1, 1]) {
    add(body, cylGeo(0.045, 0.055, 0.5, 6), L(metal), side * 0.31, 2.42, 0.16, 0.1, 0, side * -0.1);
    add(body, cylGeo(0.075, 0.065, 0.2, 6), L(joint), side * 0.33, 2.3, 0.19);
  }
  // Hip block.
  add(body, taperBox(0.86, 0.8, 0.72, 0.68, 0.34, 0, 0), L(steel), 0, 2.22, 0.02);
  add(body, taperBox(0.62, 0.07, 0.5, 0.07, 0.22), L(toneB), 0, 2.24, -0.42);
  // Crotch plate + ivory tip.
  add(body, extrudeProfile([[0.3, 2.36], [0.46, 2.24], [0.48, 2.0], [0.36, 1.82], [0.22, 1.96], [0.2, 2.28]], 0.32, 0.05), L(toneA));
  add(body, extrudeProfile([[0.46, 2.2], [0.5, 2.02], [0.38, 1.84], [0.26, 1.94], [0.32, 2.08]], 0.24, 0.04), L(ivory));
  // Rear skirt plate.
  add(body, extrudeProfile([[-0.32, 2.36], [-0.46, 2.24], [-0.46, 1.96], [-0.34, 1.84], [-0.22, 1.98], [-0.2, 2.28]], 0.62, 0.05), L(steel));
  add(body, new THREE.BoxGeometry(0.36, 0.05, 0.05), L(toneB), 0, 2.2, 0.44);
  // Side hip skirts.
  for (const side of [-1, 1]) {
    const sk = grp(body, side * (d.hipX + 0.34), 0, 0.02, 0, 0, side * 0.16);
    add(sk, extrudeProfile([[-0.32, 2.44], [0.34, 2.44], [0.42, 2.14], [0.32, 1.84], [0.06, 1.78], [-0.1, 1.9], [-0.3, 1.84], [-0.4, 2.12]], 0.13, 0.04), L(toneA));
    add(sk, extrudeProfile([[-0.08, 2.4], [0.16, 2.4], [0.18, 2.0], [0.04, 1.86], [-0.1, 1.92], [-0.12, 2.2]], 0.06, 0.025), L(ivory), side * 0.085);
    add(sk, new THREE.BoxGeometry(0.06, 0.12, 0.16), L(steel), side * 0.09, 2.3, 0.12);
  }

  // =========================================================================
  // Chest: tapered core with layered angular prow, collar guards, vents
  // =========================================================================
  const chest = grp(body, 0, chestY, 0);
  const cw = d.chestW;
  const cd = d.chestD;
  const ch = d.chestH;
  const sy = ch / 0.92;
  const sz = cd / 1.34;
  // Core.
  add(chest, taperBox(cw * 0.56, cd * 0.6, cw * 0.92, cd * 0.92, ch, -0.02), L(toneC), 0, 0, 0);
  // Sloped top deck + ivory shoulder-line strip.
  add(chest, taperBox(cw * 0.94, cd * 0.94, cw * 0.74, cd * 0.76, 0.2, -0.04), L(toneA), 0, ch / 2 + 0.1, 0);
  add(chest, new THREE.BoxGeometry(cw * 0.34, 0.045, cd * 0.42), L(ivory), 0, ch / 2 + 0.215, 0.06);
  // Central prow (layered).
  add(chest, extrudeProfile([[0.3, -0.42], [0.62, -0.34], [0.84, -0.14], [0.88, 0.04], [0.7, 0.14], [0.38, 0.1], [0.26, -0.12]], 0.58 * (cw / 1.98), 0.05), L(toneA), 0, 0, 0).scale.set(1, sy, sz);
  add(chest, extrudeProfile([[0.56, -0.36], [0.8, -0.22], [0.94, -0.02], [0.78, 0.12], [0.56, 0.08], [0.5, -0.14]], 0.36 * (cw / 1.98), 0.035), L(toneB), 0, 0, 0).scale.set(1, sy, sz);
  add(chest, extrudeProfile([[0.9, 0.02], [0.86, -0.08], [0.62, -0.24], [0.57, -0.19], [0.78, -0.04], [0.82, 0.06]], 0.17, 0.02), L(ivory), 0, 0, 0).scale.set(1, sy, sz);
  add(chest, new THREE.BoxGeometry(0.08, 0.05, 0.05), accentGlow, 0, 0.02 * sy, -(0.94 * sz) - 0.015);
  // Angled side breast plates.
  for (const side of [-1, 1]) {
    const plate = grp(chest, side * cw * 0.3, 0.08 * sy, -cd * 0.33, 0.12, -side * 0.45, 0);
    add(plate, extrudeProfile([[-0.32, 0.24], [0.2, 0.3], [0.42, 0.12], [0.36, -0.26], [0.05, -0.4], [-0.26, -0.3], [-0.38, -0.05]], 0.4 * (cw / 1.98), 0.045), L(toneA)).scale.set(1, sy, sz * 0.9);
    add(plate, extrudeProfile([[-0.14, 0.2], [0.16, 0.24], [0.3, 0.1], [0.24, -0.16], [0.0, -0.28], [-0.2, -0.18], [-0.26, 0.02]], 0.22 * (cw / 1.98), 0.03), L(toneB), side * 0.07 * (cw / 1.98), 0, -0.03).scale.set(1, sy, sz * 0.9);
    add(plate, new THREE.BoxGeometry(0.1, 0.035, 0.05), L(ivory), -side * 0.1 * (cw / 1.98), 0.2 * sy, -(0.4 * sz * 0.9));
    // Front chest vents (dark recess + slats).
    const vent = grp(chest, side * cw * 0.2, 0.14 * sy, -cd * 0.47 - 0.015, -0.35, -side * 0.16, 0);
    add(vent, new THREE.BoxGeometry(0.3, 0.24, 0.05), L(dark), 0, 0, 0);
    slats(vent, 3, 0.26, 0.065, 0.032, 0.035, L(toneB), 0, 0, -0.035);
    // Lower rib plates.
    add(chest, taperBox(0.42, 0.5, 0.36, 0.42, 0.26), L(steel), side * cw * 0.25, -0.36 * sy, -cd * 0.26, 0.2, -side * 0.3, 0);
    // Raised collar guards sloping toward the neck.
    const guard = grp(chest, side * cw * 0.35, ch / 2 + 0.02, -0.04, 0, 0, side * 0.24);
    add(guard, extrudeProfile([[-0.36, 0], [0.3, 0], [0.26, 0.22], [0.02, 0.34], [-0.34, 0.2]], 0.44 * (cw / 1.98), 0.04), L(toneA));
    add(guard, extrudeProfile([[-0.3, 0.2], [0.0, 0.33], [0.24, 0.22], [0.12, 0.19], [-0.04, 0.27], [-0.26, 0.16]], 0.46 * (cw / 1.98), 0.025), L(ivory));
    // Side intakes with slats.
    const intake = grp(chest, side * (cw * 0.5 + 0.03), -0.02, 0.04, 0, side * 0.08, side * 0.05);
    add(intake, taperBox(0.2, cd * 0.5, 0.16, cd * 0.42, 0.26), L(steel), 0, 0, 0);
    add(intake, taperBox(0.16, cd * 0.42, 0.2, cd * 0.5, 0.26), L(steel), 0, 0.26, 0);
    slats(intake, 4, 0.05, 0.085, 0.035, cd * 0.36, L(metal), side * 0.1, 0.12, 0);
  }
  // Rear chest radiators.
  for (const side of [-1, 1]) {
    const rr = grp(chest, side * cw * 0.27, 0.06, cd * 0.42);
    add(rr, taperBox(0.34, 0.2, 0.3, 0.16, ch * 0.62), L(steel));
    slats(rr, 4, 0.3, 0.09, 0.04, 0.05, L(ivoryDim), 0, 0, 0.1);
  }
  // Core variant extras (torso styling beyond the stock chest).
  if (coreId === 'bastion') {
    chest.scale.set(1.05, 1, 1.04);
    for (const side of [-1, 1]) {
      add(chest, taperBox(0.3 * (cw / 1.98), 0.52, 0.26, 0.46, 0.52, 0), L(toneB), side * cw * 0.4, 0.02, -cd * 0.26, 0, -side * 0.42, 0);
      add(chest, new THREE.BoxGeometry(0.06, 0.34, 0.06), L(ivory), side * cw * 0.52, 0.04, -cd * 0.2, 0, -side * 0.42, 0);
      add(chest, new THREE.BoxGeometry(0.26, 0.06, 0.06), L(accent), side * cw * 0.32, -0.34 * sy, -cd * 0.44);
    }
    add(chest, extrudeProfile([[0.36, -0.56], [0.6, -0.42], [0.66, -0.2], [0.46, -0.26], [0.3, -0.4]], 0.5 * (cw / 1.98), 0.04), L(toneA), 0, 0, 0).scale.set(1, sy, sz);
    add(chest, new THREE.BoxGeometry(cw * 0.34, 0.05, 0.07), L(ivory), 0, 0.14, -(0.93 * sz) - 0.04);
  } else if (coreId === 'reactor') {
    // Glowing reactor eye in the prow + coolant coils on the upper deck.
    const rz = -(0.93 * sz) - 0.03;
    add(chest, rot(cylGeo(0.26, 0.28, 0.16, 12), Math.PI / 2), L(steel), 0, 0.0, rz + 0.05);
    add(chest, new THREE.TorusGeometry(0.21, 0.055, 6, 12), L(metal), 0, 0.0, rz - 0.02);
    add(chest, rot(cylGeo(0.16, 0.16, 0.06, 12), Math.PI / 2), accentGlow, 0, 0.0, rz - 0.03);
    add(chest, new THREE.TorusGeometry(0.1, 0.03, 5, 10), L(ivory), 0, 0.0, rz - 0.065);
    for (const side of [-1, 1]) {
      add(chest, rot(cylGeo(0.07, 0.07, 0.34, 8), 0, 0, Math.PI / 2), L(metal), side * cw * 0.2, -0.28 * sy, -(0.72 * sz));
      add(chest, new THREE.BoxGeometry(0.16, 0.05, 0.05), accentGlow, side * cw * 0.27, 0.2 * sy, -(0.68 * sz));
      add(chest, cylGeo(0.09, 0.09, 0.5, 8), L(metal), side * cw * 0.27, ch / 2 + 0.24, 0.12, 0, 0, Math.PI / 2);
      add(chest, new THREE.TorusGeometry(0.1, 0.03, 5, 8), L(accent), side * cw * 0.27, ch / 2 + 0.24, 0.03, 0, Math.PI / 2, 0);
    }
  } else if (coreId === 'hunter') {
    chest.scale.set(0.93, 1, 0.95);
    for (const side of [-1, 1]) {
      add(chest, extrudeProfile([[-0.24, 0.28], [0.26, 0.36], [0.54, 0.3], [0.34, 0.2], [-0.12, 0.16]], 0.1, 0.03), L(toneB), side * cw * 0.33, ch / 2 + 0.02, -cd * 0.16, 0, -side * 0.28, side * -0.3);
      add(chest, new THREE.BoxGeometry(0.06, 0.3, 0.08), L(accent), side * cw * 0.47, 0.1, -cd * 0.16);
      add(chest, new THREE.BoxGeometry(0.18, 0.05, 0.3), L(ivory), side * cw * 0.2, ch / 2 + 0.22, 0.1);
    }
    add(chest, cylGeo(0.07, 0.07, 0.9, 6), L(joint), 0, 0.22, cd * 0.44, Math.PI / 2 - 0.3, 0, 0);
  }

  // =========================================================================
  // Radar mast head (ivory sensor housing, fins, red slit, whip antenna)
  // =========================================================================
  const hw = 0.42 * (cw / 1.98);
  add(body, cylGeo(0.13, 0.17, 0.24, 8), L(joint), 0, 3.78, 0.02);
  const head = grp(body, 0, 4.04, 0);
  if (headId === 'std') {
    add(head, taperBox(hw, 0.44, hw * 1.08, 0.48, 0.36, 0.02), L(ivory));
    add(head, taperBox(hw * 1.14, 0.5, hw * 0.72, 0.36, 0.11, -0.02), L(toneA), 0, 0.235, 0);
    add(head, new THREE.BoxGeometry(hw * 0.86, 0.095, 0.06), L(dark), 0, -0.02, -0.235);
    add(head, new THREE.BoxGeometry(0.15, 0.05, 0.04), visorMat, 0, -0.02, -0.265);
    add(head, new THREE.BoxGeometry(0.16, 0.16, 0.2), L(steel), 0, -0.02, 0.24);
    // Flanking cream sensor fins.
    for (const side of [-1, 1]) {
      add(head, extrudeProfile([[-0.18, 0.0], [0.12, 0.0], [0.2, 0.22], [0.1, 0.42], [-0.08, 0.48], [-0.22, 0.26]], 0.07, 0.025), L(ivory), side * (hw / 2 + 0.05), -0.18, 0);
      add(head, new THREE.BoxGeometry(0.085, 0.07, 0.12), L(accent), side * (hw / 2 + 0.05), 0.12, -0.14);
      add(head, new THREE.BoxGeometry(0.08, 0.16, 0.3), L(steel), side * (hw / 2 + 0.0), -0.14, 0.16);
    }
    // Whip antenna + rear dish.
    add(head, cylGeo(0.018, 0.014, 1.0, 5), L(metal), hw * 0.7, 0.62, 0.14, 0.2, 0, -0.07);
    add(head, new THREE.BoxGeometry(0.045, 0.06, 0.045), L(accent), hw * 0.7 + 0.07, 1.12, 0.24);
    add(head, rot(cylGeo(0.17, 0.17, 0.045, 8), Math.PI / 2 + 0.55), L(metal), 0, 0.28, 0.3);
    add(head, rot(cylGeo(0.06, 0.06, 0.07, 6), Math.PI / 2 + 0.55), L(accent), 0, 0.3, 0.335);
  } else if (headId === 'scout') {
    // OBSERVER: narrow head, tall sensor tower with a long single fin, side optics and a big dish.
    const h = hw * 0.78;
    add(head, taperBox(h, 0.4, h * 1.05, 0.44, 0.38, 0.02), L(ivory));
    add(head, taperBox(h * 1.1, 0.46, h * 0.8, 0.36, 0.1, -0.01), L(toneA), 0, 0.24, 0);
    add(head, new THREE.BoxGeometry(h * 0.8, 0.085, 0.06), L(dark), 0, -0.02, -0.205);
    add(head, new THREE.BoxGeometry(0.13, 0.045, 0.04), visorMat, 0, -0.02, -0.235);
    add(head, taperBox(h * 0.62, 0.3, h * 0.44, 0.22, 0.32, 0.03), L(ivory), 0, 0.44, 0.04);
    add(head, new THREE.BoxGeometry(h * 0.5, 0.07, 0.05), L(dark), 0, 0.42, -0.1);
    add(head, new THREE.BoxGeometry(0.1, 0.035, 0.04), accentGlow, 0, 0.42, -0.115);
    add(head, extrudeProfile([[-0.24, 0.0], [0.14, 0.0], [0.24, 0.3], [0.12, 0.62], [-0.06, 0.7], [-0.3, 0.34]], 0.07, 0.025), L(toneB), 0, 0.16, 0.1);
    for (const side of [-1, 1]) {
      add(head, rot(cylGeo(0.1, 0.11, 0.16, 8), 0, 0, Math.PI / 2), L(steel), side * (h / 2 + 0.05), 0.02, 0.0);
      add(head, rot(cylGeo(0.055, 0.055, 0.05, 6), 0, 0, Math.PI / 2), accentGlow, side * (h / 2 + 0.135), 0.02, 0.0);
    }
    add(head, rot(cylGeo(0.22, 0.22, 0.05, 10), Math.PI / 2 + 0.6), L(metal), 0, 0.62, 0.26);
    add(head, rot(cylGeo(0.07, 0.07, 0.08, 6), Math.PI / 2 + 0.6), L(accent), 0, 0.64, 0.3);
    add(head, cylGeo(0.016, 0.012, 1.3, 5), L(metal), h * 0.6, 0.78, 0.12, 0.2, 0, -0.06);
    add(head, new THREE.BoxGeometry(0.04, 0.05, 0.04), L(accent), h * 0.6 + 0.07, 1.39, 0.24);
  } else if (headId === 'gunner') {
    // GUNNER: wide head with a wrap-around dark visor band, twin targeting scopes and a glowing strip.
    const h = hw * 1.26;
    add(head, taperBox(h, 0.48, h * 1.02, 0.52, 0.32, 0.02), L(ivory));
    add(head, taperBox(h * 1.08, 0.56, h * 1.06, 0.56, 0.15), L(dark), 0, 0.0, 0.0);
    add(head, new THREE.BoxGeometry(h * 0.9, 0.06, 0.04), visorMat, 0, 0.0, -0.285);
    add(head, taperBox(h * 1.12, 0.52, h * 0.8, 0.4, 0.1, -0.01), L(toneA), 0, 0.22, 0);
    for (const side of [-1, 1]) {
      add(head, rot(cylGeo(0.075, 0.075, 0.16, 8), Math.PI / 2), L(steel), side * h * 0.3, 0.16, -0.2);
      add(head, rot(cylGeo(0.05, 0.05, 0.03, 8), Math.PI / 2), visorMat, side * h * 0.3, 0.16, -0.29);
      add(head, rot(cylGeo(0.085, 0.085, 0.05, 8), Math.PI / 2), L(accent), side * h * 0.3, 0.16, -0.13);
    }
    add(head, new THREE.BoxGeometry(h * 0.7, 0.06, 0.2), L(accent), 0, 0.27, -0.12);
    add(head, cylGeo(0.016, 0.012, 0.7, 5), L(metal), h * 0.55, 0.52, 0.12, 0.2, 0, -0.08);
  } else {
    // AEGIS: armoured helm — dark brow plate, ivory cheek guards, crest and short antenna.
    add(head, taperBox(hw * 0.98, 0.42, hw * 1.04, 0.46, 0.34, 0.02), L(ivory));
    add(head, taperBox(hw * 1.3, 0.58, hw * 0.96, 0.46, 0.3, -0.02), L(steel), 0, 0.14, 0);
    add(head, new THREE.BoxGeometry(hw * 1.12, 0.07, 0.08), L(toneB), 0, 0.3, -0.18);
    add(head, new THREE.BoxGeometry(hw * 0.74, 0.1, 0.06), L(dark), 0, -0.03, -0.235);
    add(head, new THREE.BoxGeometry(0.14, 0.045, 0.04), visorMat, 0, -0.03, -0.27);
    for (const side of [-1, 1]) {
      add(head, new THREE.BoxGeometry(0.1, 0.3, 0.32), L(ivory), side * (hw * 0.62), -0.1, -0.08);
      add(head, new THREE.BoxGeometry(0.05, 0.07, 0.2), L(accent), side * (hw * 0.62 + 0.04), 0.02, -0.1);
      add(head, extrudeProfile([[-0.14, 0.0], [0.12, 0.0], [0.18, 0.2], [0.04, 0.32], [-0.16, 0.22]], 0.075, 0.025), L(steel), side * (hw * 0.56 + 0.04), 0.0, 0.04);
    }
    add(head, extrudeProfile([[0.1, 0.2], [0.04, 0.38], [-0.1, 0.46], [-0.34, 0.34], [-0.2, 0.24]], 0.08, 0.025), L(accent), 0, 0.18, 0.02);
    add(head, cylGeo(0.017, 0.013, 0.62, 5), L(metal), hw * 0.72, 0.52, 0.14, 0.18, 0, -0.07);
    add(head, rot(cylGeo(0.13, 0.13, 0.04, 8), Math.PI / 2 + 0.55), L(metal), 0, 0.24, 0.26);
  }

  // =========================================================================
  // Shoulder-mounted launcher pods (big angular boxes on brackets)
  // =========================================================================
  if (shoulder !== 'swarm') {
    const turretCols = 2;
    const siege = shoulder === 'siege';
    for (const side of [-1, 1]) {
      const pod = grp(body, side * d.podX, d.podY, d.podZ, 0.03, 0, side * 0.05);
      if (siege) pod.scale.setScalar(1.14);
      const pw = d.podW;
      const ph = d.podH;
      const pd = d.podD;
      // Body: slanted front and rear silhouette.
      add(
        pod,
        extrudeProfile(
          [
            [-pd * 0.46, ph * 0.44],
            [pd * 0.42, ph * 0.38],
            [pd * 0.5, ph * 0.1],
            [pd * 0.48, -ph * 0.34],
            [pd * 0.36, -ph * 0.5],
            [-pd * 0.4, -ph * 0.5],
            [-pd * 0.5, -ph * 0.3],
            [-pd * 0.5, ph * 0.26],
          ],
          pw,
          0.045,
        ),
        L(steel),
      );
      // Raised top cover + ivory stripe + accent marker.
      add(
        pod,
        extrudeProfile(
          [
            [-pd * 0.42, ph * 0.45],
            [pd * 0.38, ph * 0.4],
            [pd * 0.44, ph * 0.54],
            [pd * 0.3, ph * 0.6],
            [-pd * 0.36, ph * 0.6],
            [-pd * 0.46, ph * 0.52],
          ],
          pw + 0.05,
          0.035,
        ),
        L(toneA),
      );
      add(pod, new THREE.BoxGeometry(pw * 0.36, 0.04, pd * 0.5), L(ivory), 0, ph * 0.6 + 0.03, 0.02);
      add(pod, new THREE.BoxGeometry(pw * 0.2, 0.05, pd * 0.16), L(accent), side * pw * 0.26, ph * 0.6 + 0.01, -pd * 0.26);
      // Front tube face.
      const fz = -pd * 0.485;
      add(pod, new THREE.BoxGeometry(pw * 0.84, ph * 0.68, 0.06), L(dark), 0, -0.01, fz + 0.01);
      const spacing = pw * 0.3;
      const tr = pw * 0.12 * (siege ? 1.24 : 1);
      for (let c = 0; c < turretCols; c++) {
        for (const row of [-1, 1]) {
          const tx = (c - (turretCols - 1) / 2) * spacing;
          const ty = row * ph * 0.17 - 0.01;
          add(pod, rot(cylGeo(tr, tr, 0.1, 8), Math.PI / 2), L(joint), tx, ty, fz - 0.02);
          add(pod, rot(cylGeo(tr * 0.7, tr * 0.7, 0.05, 8), Math.PI / 2), L(steelHi), tx, ty, fz - 0.06);
          add(pod, rot(cylGeo(tr * 0.36, tr * 0.36, 0.04, 6), Math.PI / 2), accentGlow, tx, ty, fz - 0.085);
        }
      }
      // Outer side details: ivory strip, dark hatch, accent tab.
      add(pod, extrudeProfile([[-pd * 0.3, ph * 0.2], [pd * 0.26, ph * 0.2], [pd * 0.29, ph * 0.02], [-pd * 0.33, ph * 0.02]], 0.045, 0.02), L(ivory), side * (pw * 0.5 + 0.02), 0, 0);
      add(pod, new THREE.BoxGeometry(0.05, ph * 0.22, pd * 0.3), L(toneB), side * (pw * 0.5 + 0.015), -ph * 0.24, 0.05);
      add(pod, new THREE.BoxGeometry(0.055, ph * 0.12, pd * 0.12), L(accent), side * (pw * 0.5 + 0.02), -ph * 0.24, pd * 0.26);
      // Rear panel + exhaust slots.
      add(pod, new THREE.BoxGeometry(pw * 0.66, ph * 0.28, 0.05), L(toneB), 0, ph * 0.12, pd * 0.5 + 0.005);
      slats(pod, 3, pw * 0.5, 0.07, 0.03, 0.04, L(dark), 0, -ph * 0.2, pd * 0.52 - 0.01);
      // Bracket + hydraulic ram down to the torso deck.
      const br = grp(body, side * (d.podX - 0.12), d.podY - ph / 2 - 0.5, d.podZ + 0.14, 0, 0, side * 0.08);
      add(br, taperBox(pw * 0.42, pd * 0.56, pw * 0.34, pd * 0.46, 0.42, 0, 0), L(steel), 0, 0.22, 0);
      add(br, new THREE.BoxGeometry(pw * 0.46, 0.07, pd * 0.1), L(toneB), 0, 0.36, -pd * 0.2);
      add(br, cylGeo(0.045, 0.06, 0.44, 6), L(metal), -side * 0.06, -0.16, pd * 0.1, 0.15, 0, side * 0.2);
    }
  }

  // =========================================================================
  // Backpack: angular reactor block, cooling fins, tanks, vented grille, boosters
  // =========================================================================
  {
    const p = grp(body, 0, 3.18, d.packZ);
    const pw = d.packW;
    const ph = d.packH;
    const pd = d.packD;
    add(p, tapeBoxSafe(pw * 0.82, pd * 0.84, pw, pd, ph), L(steel), 0, 0, 0);
    add(p, taperBox(pw * 1.04, pd * 1.02, pw * 0.84, pd * 0.8, 0.16, -0.03), L(toneA), 0, ph / 2 + 0.07, 0);
    add(p, new THREE.BoxGeometry(pw * 0.5, 0.05, pd * 0.5), L(ivory), 0, ph / 2 + 0.16, 0.04);
    // Three swept cooling fins.
    for (const i of [-1, 0, 1]) {
      add(
        p,
        extrudeProfile([[-0.1, 0], [0.02, 0.34], [-0.1, 0.44], [-0.36, 0.32], [-0.28, 0.0]], 0.075, 0.025),
        L(i === 0 ? ivory : toneB),
        i * pw * 0.24,
        ph / 2 + 0.1,
        0.06,
      );
    }
    // Propellant tanks on the flanks.
    for (const side of [-1, 1]) {
      add(p, rot(cylGeo(0.11, 0.11, ph * 0.62, 8), Math.PI / 2), L(metal), side * (pw / 2 + 0.1), 0.04, 0.02, 0);
      add(p, new THREE.BoxGeometry(0.07, 0.12, 0.2), L(accent), side * (pw / 2 + 0.21), ph * 0.2, 0.02);
      add(p, new THREE.BoxGeometry(0.1, 0.1, pd * 0.5), L(joint), side * (pw / 2 + 0.03), -ph * 0.24, 0.0);
    }
    // Rear vent grille.
    add(p, new THREE.BoxGeometry(pw * 0.55, 0.26, 0.06), L(dark), 0, -0.02, pd / 2 + 0.015);
    slats(p, 3, pw * 0.48, 0.075, 0.035, 0.05, L(steelHi), 0, -0.02, pd / 2 + 0.03);
    // Thruster pods with flared bells. Pods and bells sit side by side on a booster deck; the
    // spacing is derived from the bell radii plus a fixed gap so neighbouring engines never merge.
    const multi = d.nozzles === 4;
    const bellK = multi ? 1.08 : 1.22; // bell outlet radius = r * bellK
    const podK = multi ? 1.5 : 1.72; // pod housing width = r * podK
    // Clear air gaps between neighbouring bells (wide enough to read at gameplay distance).
    const gap = packR * 0.78;
    const innerGap = Math.max(0.1, gap * 0.7);
    const mainBell = packR * bellK;
    const smallK = 0.62;
    const smallBell = mainBell * smallK;
    // Two bells across for light/medium/vanguard; heavy adds a smaller inner pair next to the mains.
    const xSmall = smallBell + innerGap * 0.5;
    const xMain = multi ? xSmall + smallBell + gap + mainBell : mainBell + gap * 0.5;
    const deckHalf = xMain + packR * podK * 0.5 + 0.07;
    const yPod = -ph / 2 - 0.14;
    const zDeck = pd * 0.3 - 0.05;
    const makeNozzle = (nx: number, k: number): void => {
      const r = packR * k;
      const tilt = 0.2;
      const dy = -Math.sin(tilt);
      const dz = Math.cos(tilt);
      const zStart = pd * 0.3;
      // Angular pod housing, its top plate, ivory tab and side rib strakes.
      add(p, taperBox(r * podK, r * 1.4, r * podK * 0.9, r * 1.2, 0.46), L(steel), nx, yPod, zStart - 0.05);
      add(p, new THREE.BoxGeometry(r * podK * 1.04, 0.05, r * 0.46), L(toneB), nx, yPod + r * 0.81, zStart - 0.05);
      add(p, new THREE.BoxGeometry(r * podK * 0.3, 0.06, r * 0.16), L(ivory), nx, yPod + r * 0.85, zStart - 0.05);
      for (const sx of [-1, 1]) {
        add(p, new THREE.BoxGeometry(0.04, r * 0.7, r * 0.5), L(steelHi), nx + sx * (r * podK * 0.5 + 0.02), yPod, zStart - 0.05);
      }
      const bellTop = r * bellK;
      const bellBot = r * bellK * 0.6;
      const bellLen = r * 1.55;
      const off = r * 0.4 + bellLen * 0.5;
      add(p, rot(cylGeo(bellTop, bellBot, bellLen, 12, true), Math.PI / 2 + tilt), L(metal, true), nx, yPod + dy * off, zStart + dz * off);
      const rimOff = r * 0.4 + bellLen;
      add(p, rot(new THREE.TorusGeometry(bellTop, 0.045, 4, 12), tilt), L(accent), nx, yPod + dy * rimOff, zStart + dz * rimOff);
      add(p, rot(cylGeo(bellTop * 0.94, bellTop * 0.94, 0.08, 10), Math.PI / 2 + tilt), L(dark), nx, yPod + dy * (rimOff - 0.14), zStart + dz * (rimOff - 0.14));
      const fo = rimOff + 0.68;
      const flame = add(p, new THREE.ConeGeometry(bellTop * 0.96, 0.95 + 0.55 * k, 6), flameMat, nx, yPod + dy * fo, zStart + dz * fo, Math.PI / 2 + tilt);
      flame.visible = false;
      flame.userData.dynamic = true;
      flames.push(flame);
    };
    // Booster deck beam tying the pods to the backpack, with hoses from the tanks to each pod.
    add(p, taperBox(deckHalf * 2, packR * 1.25, deckHalf * 2 * 0.94, packR * 1.1, 0.15), L(steel), 0, yPod + packR * 0.42, zDeck);
    add(p, new THREE.BoxGeometry(deckHalf * 1.7, 0.04, packR * 0.3), L(toneB), 0, yPod + packR * 0.42 + 0.095, zDeck - 0.03);
    for (const side of [-1, 1]) {
      add(p, cylGeo(0.032, 0.032, 0.24, 6), L(joint), side * deckHalf * 0.55, yPod + packR * 0.42 + 0.16, zDeck + 0.02, 0.35);
      add(p, cylGeo(0.02, 0.02, 0.3, 5), L(accent), side * (pw / 2 + 0.1), -ph * 0.12, pd * 0.2, 0.55);
    }
    if (multi) {
      makeNozzle(-xMain, 1);
      makeNozzle(xMain, 1);
      makeNozzle(-xSmall, smallK);
      makeNozzle(xSmall, smallK);
    } else {
      makeNozzle(-xMain, 1);
      makeNozzle(xMain, 1);
    }
  }

  // =========================================================================
  // Arms: shoulder joints, upper arms, elbows (shared), then per-side forearms
  // =========================================================================
  for (const side of [-1, 1]) {
    const ax = side * armX;
    const shY = d.shoulderY;
    const ar = d.armR;
    // Shoulder hinge.
    add(body, rot(cylGeo(ar * 0.86, ar * 0.86, 0.42, 8), 0, 0, Math.PI / 2), L(joint), side * (d.shoulderX - 0.14), shY, 0);
    add(body, rot(cylGeo(ar * 0.5, ar * 0.5, 0.06, 8), 0, 0, Math.PI / 2), L(metal), side * (d.shoulderX + 0.1), shY, 0);
    // Shoulder cap below the launcher bracket — silhouette depends on the equipped arms type.
    if (armsId === 'std' || armsId === 'hauler') {
      add(body, extrudeProfile([[-0.34, -0.02], [-0.26, 0.24], [0.2, 0.26], [0.36, 0.04], [0.28, -0.12], [-0.26, -0.14]], 0.5 * (ar / 0.3), 0.045), L(toneA), ax, shY + 0.2, 0, 0, 0, side * 0.14);
      add(body, new THREE.BoxGeometry(0.36 * (ar / 0.3), 0.04, 0.2), L(ivory), ax, shY + 0.47, 0.02, 0, 0, side * 0.14);
    } else if (armsId === 'marksman') {
      // Flat stabiliser plate with twin sensor rods.
      add(body, taperBox(0.6 * (ar / 0.3), 0.58, 0.46 * (ar / 0.3), 0.42, 0.12, 0), L(toneB), ax, shY + 0.44, 0, 0, 0, side * 0.1);
      add(body, new THREE.BoxGeometry(0.42 * (ar / 0.3), 0.045, 0.2), L(ivory), ax, shY + 0.5, 0, 0, 0, side * 0.1);
      add(body, cylGeo(0.022, 0.016, 0.5, 5), L(metal), ax + side * 0.1, shY + 0.74, 0.1, 0, 0, side * 0.08);
      add(body, cylGeo(0.022, 0.016, 0.38, 5), L(metal), ax - side * 0.08, shY + 0.68, 0.12, 0, 0, side * 0.08);
      add(body, new THREE.BoxGeometry(0.12, 0.05, 0.12), L(accent), ax + side * 0.1, shY + 0.98, 0.1);
    } else {
      // Brawler: bulky cap with a forward spike and accent stripe.
      add(body, extrudeProfile([[-0.42, -0.04], [-0.34, 0.28], [0.24, 0.36], [0.46, 0.12], [0.36, -0.14], [-0.3, -0.18]], 0.64 * (ar / 0.3), 0.05), L(toneA), ax, shY + 0.22, -0.02, 0, 0, side * 0.16);
      add(body, new THREE.BoxGeometry(0.1, 0.07, 0.3), L(accent), ax, shY + 0.56, -0.08, 0.15, 0, side * 0.16);
      add(body, taperBox(0.16, 0.2, 0.03, 0.05, 0.28), L(ivory), ax + side * 0.12, shY + 0.5, -0.24, 0.9, 0, side * 0.2);
    }
    // Upper arm: tapered block + outer plate.
    add(body, taperBox(ar * 1.2, ar * 1.3, ar * 1.36, ar * 1.44, 0.5, 0), L(steel), ax, shY - 0.42, 0);
    add(body, extrudeProfile([[-0.2, 0.24], [0.2, 0.22], [0.24, -0.14], [0.12, -0.28], [-0.2, -0.24], [-0.26, 0.0]], 0.095, 0.03), L(toneA), ax + side * ar * 0.72, shY - 0.42, 0);
    add(body, new THREE.BoxGeometry(0.05, 0.08, 0.26), L(ivory), ax + side * (ar * 0.72 + 0.05), shY - 0.33, -0.04);
    if (armsId === 'marksman') {
      // Forearm stabiliser rails.
      add(body, rot(cylGeo(0.035, 0.035, 0.72, 6), Math.PI / 2), L(metal), ax + side * ar * 0.98, elbowY - 0.34, -0.02);
      add(body, rot(cylGeo(0.05, 0.05, 0.1, 6), Math.PI / 2), L(accent), ax + side * ar * 0.98, elbowY - 0.34, 0.26);
      add(body, rot(cylGeo(0.05, 0.05, 0.1, 6), Math.PI / 2), L(accent), ax + side * ar * 0.98, elbowY - 0.34, -0.3);
    } else if (armsId === 'hauler') {
      // Ammo crate strapped to the outer upper arm.
      add(body, taperBox(0.24, 0.46, 0.22, 0.4, 0.46), L(toneA), ax + side * (ar * 0.72 + 0.16), shY - 0.42, 0.02);
      add(body, new THREE.BoxGeometry(0.26, 0.07, 0.42), L(ivory), ax + side * (ar * 0.72 + 0.16), shY - 0.24, 0.02);
      add(body, new THREE.BoxGeometry(0.05, 0.16, 0.12), L(accent), ax + side * (ar * 0.72 + 0.3), shY - 0.46, -0.06);
    }
    // Elbow hinge block + axle discs.
    add(body, taperBox(ar * 1.0, ar * 1.1, ar * 1.06, ar * 1.16, 0.24), L(joint), ax, elbowY, 0.01);
    add(body, rot(cylGeo(ar * 0.68, ar * 0.68, ar * 2.0, 8), 0, 0, Math.PI / 2), L(steel), ax, elbowY, 0);
    add(body, rot(cylGeo(ar * 0.3, ar * 0.3, ar * 2.1, 6), 0, 0, Math.PI / 2), L(accent), ax, elbowY, 0);
  }

  // --- Right arm: angular gauntlet + fist; hand weapon group
  {
    const ax = armX;
    const ar = d.armR;
    const fy = elbowY - 0.35;
    add(body, taperBox(ar * 1.36, ar * 1.44, ar * 1.78, ar * 1.86, 0.62, 0), L(toneA), ax, fy, 0);
    // Front gauntlet plate (lighter) + ivory wrist trim.
    add(body, extrudeProfile([[0.26, -0.26], [0.42, -0.14], [0.44, 0.12], [0.32, 0.28], [0.24, 0.22], [0.26, -0.04]], 0.34 * (ar / 0.3), 0.03), L(toneB), ax, fy, 0);
    add(body, new THREE.BoxGeometry(0.34 * (ar / 0.3), 0.08, 0.06), L(ivory), ax, fy - 0.24, -0.39 * (ar / 0.3));
    // Outer plates + vents.
    add(body, extrudeProfile([[-0.24, 0.24], [0.2, 0.26], [0.28, 0.0], [0.2, -0.26], [-0.2, -0.24], [-0.28, 0.0]], 0.09, 0.03), L(steel), ax + ar * 0.86, fy, 0);
    slats(body, 3, 0.07, 0.07, 0.035, 0.05, L(metal), ax + ar * 0.93, fy + 0.02, 0.04, 0, Math.PI / 2, 0);
    // Wrist + fist with knuckle plate and thumb.
    add(body, rot(cylGeo(ar * 0.58, ar * 0.58, 0.14, 8), Math.PI / 2), L(joint), ax, elbowY - 0.7, 0);
    add(body, taperBox(ar * 1.56, ar * 1.5, ar * 1.3, ar * 1.24, 0.34), L(steel), ax, handY, 0);
    add(body, new THREE.BoxGeometry(ar * 1.36, 0.2, 0.1), L(toneA), ax, handY + 0.02, -ar * 0.78);
    add(body, new THREE.BoxGeometry(ar * 0.44, 0.26, 0.2), L(joint), ax - ar * 0.84, handY - 0.04, -0.1);
  }

  // --- Right hand weapon
  {
    const w = grp(body, armX, handY - 0.02, -0.08);
    if (right === 'rifle') {
      // Receiver silhouette.
      add(w, extrudeProfile([[-0.24, 0.26], [0.36, 0.3], [0.5, 0.2], [0.5, 0.0], [0.34, -0.06], [0.12, -0.08], [-0.08, -0.04], [-0.22, 0.06]], 0.22, 0.03), L(toneA), 0, 0.14, 0);
      add(w, taperBox(0.14, 0.46, 0.12, 0.4, 0.07), L(steel), 0, 0.46, -0.08);
      // Scope + glowing lens.
      add(w, rot(cylGeo(0.062, 0.074, 0.36, 8), Math.PI / 2), L(metal), 0, 0.54, -0.08);
      add(w, rot(cylGeo(0.05, 0.05, 0.03, 8), Math.PI / 2), visorMat, 0, 0.54, -0.27);
      add(w, rot(cylGeo(0.08, 0.08, 0.05, 8), Math.PI / 2), L(accent), 0, 0.54, 0.11);
      // Barrel with rings, handguard, muzzle brake.
      add(w, rot(cylGeo(0.054, 0.054, 1.05, 8), Math.PI / 2), L(metal), 0, 0.2, -0.98);
      add(w, taperBox(0.19, 0.52, 0.16, 0.46, 0.17), L(toneB), 0, 0.2, -0.74);
      slats(w, 3, 0.13, 0.085, 0.03, 0.04, L(dark), 0, 0.2, -0.99);
      add(w, rot(cylGeo(0.092, 0.086, 0.28, 8), Math.PI / 2), L(steel), 0, 0.2, -1.5);
      add(w, new THREE.BoxGeometry(0.26, 0.045, 0.14), L(dark), 0, 0.2, -1.55);
      add(w, new THREE.BoxGeometry(0.05, 0.12, 0.16), L(accent), 0, 0.2, -1.38);
      // Magazine, foregrip.
      add(w, taperBox(0.13, 0.27, 0.12, 0.21, 0.36), L(steel), 0, -0.11, -0.1, 0.28);
      add(w, new THREE.BoxGeometry(0.135, 0.06, 0.12), L(accent), 0, -0.24, -0.16, 0.28);
      add(w, new THREE.BoxGeometry(0.085, 0.2, 0.1), L(joint), 0, -0.06, -0.58);
      // Stock + ivory butt + cheek riser.
      add(w, extrudeProfile([[-0.18, 0.3], [-0.5, 0.3], [-0.66, 0.2], [-0.68, 0.04], [-0.52, -0.04], [-0.22, 0.04]], 0.2, 0.03), L(toneB), 0, 0.14, 0);
      add(w, new THREE.BoxGeometry(0.2, 0.28, 0.05), L(ivory), 0, 0.28, 0.66);
      add(w, new THREE.BoxGeometry(0.1, 0.05, 0.3), L(ivoryDim), 0, 0.47, 0.32);
    } else if (right === 'gatling') {
      // Housing.
      add(w, taperBox(0.42, 0.62, 0.36, 0.52, 0.4), L(steel), 0, 0.16, -0.04);
      add(w, taperBox(0.3, 0.5, 0.26, 0.42, 0.07), L(toneA), 0, 0.4, -0.06);
      add(w, new THREE.BoxGeometry(0.08, 0.04, 0.34), L(ivory), 0, 0.445, -0.06);
      // Rotor cluster: six barrels around a hub.
      add(w, rot(cylGeo(0.215, 0.215, 0.3, 10), Math.PI / 2), L(joint), 0, 0.16, -0.38);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.26;
        const bx = Math.cos(a) * 0.125;
        const by = 0.16 + Math.sin(a) * 0.125;
        add(w, rot(cylGeo(0.046, 0.05, 1.2, 6), Math.PI / 2), L(metal), bx, by, -0.98);
        add(w, rot(cylGeo(0.055, 0.055, 0.08, 6), Math.PI / 2), L(joint), bx, by, -1.56);
      }
      add(w, rot(cylGeo(0.2, 0.2, 0.08, 10), Math.PI / 2), L(steel), 0, 0.16, -0.62);
      add(w, rot(cylGeo(0.2, 0.2, 0.08, 10), Math.PI / 2), L(steel), 0, 0.16, -1.02);
      add(w, rot(cylGeo(0.205, 0.205, 0.07, 10), Math.PI / 2), L(accent), 0, 0.16, -0.82);
      add(w, rot(cylGeo(0.2, 0.2, 0.08, 10), Math.PI / 2), L(steel), 0, 0.16, -1.36);
      // Ammo box on the outer side with accent stripe and feed chute.
      add(w, taperBox(0.26, 0.52, 0.24, 0.46, 0.46), L(toneA), 0.31, -0.08, -0.02);
      add(w, new THREE.BoxGeometry(0.265, 0.07, 0.4), L(accent), 0.31, 0.02, -0.02);
      add(w, new THREE.BoxGeometry(0.27, 0.06, 0.3), L(ivory), 0.31, -0.2, 0.0);
      add(w, rot(cylGeo(0.075, 0.075, 0.3, 6), 0, 0, Math.PI / 2), L(metal), 0.2, 0.24, 0.02);
      // Rear receiver block.
      add(w, taperBox(0.28, 0.3, 0.24, 0.26, 0.34), L(steel), 0, 0.12, 0.36);
      add(w, new THREE.BoxGeometry(0.26, 0.07, 0.12), L(toneB), 0, 0.32, 0.34);
    } else if (right === 'laser') {
      // Laser rifle: slim angular chassis, coils, capacitors, flared emitter.
      add(w, extrudeProfile([[-0.2, 0.3], [0.42, 0.32], [0.56, 0.2], [0.56, 0.02], [0.3, -0.04], [-0.1, -0.02], [-0.24, 0.08]], 0.22, 0.03), L(toneA), 0, 0.14, 0);
      add(w, taperBox(0.2, 0.92, 0.16, 0.6, 0.15), L(steel), 0, 0.17, -1.0, 0.02);
      add(w, rot(cylGeo(0.07, 0.07, 0.56, 8), Math.PI / 2), L(metal), 0, 0.17, -1.08);
      for (const z of [-0.72, -0.96, -1.2]) {
        add(w, rot(cylGeo(0.135, 0.135, 0.08, 8), Math.PI / 2), L(toneB), 0, 0.17, z);
      }
      add(w, rot(cylGeo(0.125, 0.125, 0.05, 8), Math.PI / 2), L(accent), 0, 0.17, -0.84);
      // Twin capacitor bottles.
      for (const side of [-1, 1]) {
        add(w, rot(cylGeo(0.058, 0.058, 0.46, 6), Math.PI / 2), L(metal), side * 0.115, 0.4, -0.28);
        add(w, rot(cylGeo(0.068, 0.068, 0.05, 6), Math.PI / 2), L(accent), side * 0.115, 0.4, -0.42);
        add(w, rot(cylGeo(0.068, 0.068, 0.05, 6), Math.PI / 2), L(accent), side * 0.115, 0.4, -0.14);
        add(w, new THREE.BoxGeometry(0.05, 0.2, 0.3), L(toneB), side * 0.125, 0.24, -0.36);
      }
      // Emitter + lens + prongs.
      add(w, rot(cylGeo(0.19, 0.12, 0.34, 8), Math.PI / 2), L(toneA), 0, 0.17, -1.56);
      add(w, rot(cylGeo(0.135, 0.135, 0.05, 8), Math.PI / 2), visorMat, 0, 0.17, -1.745);
      for (const a of [Math.PI / 2, Math.PI * 1.17, Math.PI * 1.83]) {
        add(w, new THREE.BoxGeometry(0.05, 0.05, 0.34), L(metal), Math.cos(a) * 0.19, 0.17 + Math.sin(a) * 0.19, -1.62);
      }
      add(w, rot(cylGeo(0.07, 0.07, 0.24, 6), Math.PI / 2), L(accent), 0, 0.17, -0.58);
      add(w, taperBox(0.26, 0.3, 0.22, 0.26, 0.28), L(toneB), 0, 0.12, 0.42);
      add(w, new THREE.BoxGeometry(0.22, 0.3, 0.05), L(ivory), 0, 0.12, 0.58);
      add(w, new THREE.BoxGeometry(0.085, 0.18, 0.1), L(joint), 0, -0.06, -0.08);
    } else {
      // Railgun: angular twin-rail cannon with accelerator coils and a magenta plasma glow.
      const arcGlow = B(0xff7ae0);
      const arcCore = B(0xffd6f6);
      add(w, extrudeProfile([[-0.22, 0.3], [0.3, 0.32], [0.46, 0.22], [0.46, 0.0], [0.28, -0.06], [0.06, -0.06], [-0.14, 0.02], [-0.26, 0.12]], 0.22, 0.03), L(toneA), 0, 0.14, 0);
      add(w, taperBox(0.15, 0.4, 0.12, 0.34, 0.07), L(steel), 0, 0.46, -0.06);
      add(w, rot(cylGeo(0.06, 0.07, 0.3, 8), Math.PI / 2), L(metal), 0, 0.54, -0.06);
      add(w, rot(cylGeo(0.05, 0.05, 0.03, 8), Math.PI / 2), arcCore, 0, 0.54, -0.225);
      add(w, rot(cylGeo(0.085, 0.085, 0.05, 8), Math.PI / 2), L(accent), 0, 0.54, 0.11);
      // Main housing spine + capacitor bottle.
      add(w, taperBox(0.21, 0.9, 0.17, 0.82, 0.16), L(steel), 0, 0.23, -0.84);
      add(w, rot(cylGeo(0.085, 0.085, 0.6, 8), Math.PI / 2), L(metal), 0, 0.35, -0.78);
      add(w, rot(cylGeo(0.095, 0.095, 0.06, 8), Math.PI / 2), L(accent), 0, 0.35, -0.52);
      add(w, rot(cylGeo(0.095, 0.095, 0.06, 8), Math.PI / 2), L(accent), 0, 0.35, -1.04);
      // Twin rails with an energy channel between them.
      for (const side of [-1, 1]) {
        add(w, new THREE.BoxGeometry(0.055, 0.1, 1.25), L(metal), side * 0.085, 0.2, -1.18);
        add(w, new THREE.BoxGeometry(0.07, 0.125, 0.12), L(toneB), side * 0.085, 0.2, -0.72);
        add(w, new THREE.BoxGeometry(0.07, 0.125, 0.12), L(toneB), side * 0.085, 0.2, -1.66);
        for (const z of [-0.9, -1.14, -1.38, -1.58]) {
          add(w, rot(cylGeo(0.085, 0.085, 0.07, 8), Math.PI / 2), z === -1.38 ? L(accent) : L(toneB), side * 0.085, 0.2, z);
        }
      }
      add(w, new THREE.BoxGeometry(0.07, 0.035, 1.15), arcGlow, 0, 0.2, -1.16);
      for (const z of [-0.7, -1.64]) {
        add(w, rot(cylGeo(0.03, 0.03, 0.03, 6), Math.PI / 2), arcCore, 0, 0.2, z);
      }
      // Muzzle prongs.
      for (const side of [-1, 1]) {
        add(w, rot(cylGeo(0.05, 0.07, 0.24, 6), Math.PI / 2), L(steel), side * 0.115, 0.2, -1.86, 0, 0, side * -0.08);
        add(w, new THREE.BoxGeometry(0.03, 0.06, 0.16), L(accent), side * 0.125, 0.2, -1.96);
      }
      // Magazine block, foregrip, stock with ivory butt.
      add(w, taperBox(0.14, 0.28, 0.13, 0.22, 0.36), L(steel), 0, -0.12, -0.08, 0.26);
      add(w, new THREE.BoxGeometry(0.145, 0.06, 0.12), L(accent), 0, -0.25, -0.14, 0.26);
      add(w, new THREE.BoxGeometry(0.085, 0.2, 0.1), L(joint), 0, -0.06, -0.6);
      add(w, extrudeProfile([[-0.18, 0.3], [-0.52, 0.3], [-0.7, 0.2], [-0.72, 0.04], [-0.54, -0.04], [-0.22, 0.04]], 0.2, 0.03), L(toneB), 0, 0.14, 0);
      add(w, new THREE.BoxGeometry(0.2, 0.3, 0.05), L(ivory), 0, 0.26, 0.7);
      add(w, new THREE.BoxGeometry(0.11, 0.05, 0.34), L(ivoryDim), 0, 0.47, 0.3);
    }
  }

  // --- Left arm: heavy cylindrical cannon housing that carries the blade emitter
  {
    const side = -1;
    const r = d.cannonR;
    const Lc = d.cannonLen;
    const cg = grp(body, side * armX, elbowY - 0.04, 0.04, -0.03, 0, 0);
    // Rear breech block + feed box.
    add(cg, taperBox(r * 1.9, r * 2.0, r * 1.6, r * 1.7, 0.46), L(steel), 0, -0.02, 0.02);
    add(cg, taperBox(r * 1.5, 0.52, r * 1.3, 0.46, 0.26), L(toneA), 0, -r * 1.12, -0.28);
    add(cg, new THREE.BoxGeometry(r * 1.54, 0.06, 0.16), L(accent), 0, -r * 1.12, -0.46);
    // Main tube.
    const tubeZ = -(Lc / 2 + 0.12);
    add(cg, rot(cylGeo(r * 0.94, r, Lc, 10), Math.PI / 2), L(steel), 0, -0.04, tubeZ);
    // Barrel bands.
    const bandZ = [0.16, 0.38, 0.62, 0.84];
    const bandCol = [toneB, metal, toneB, accent];
    for (let i = 0; i < bandZ.length; i++) {
      add(cg, rot(cylGeo(r * 1.12, r * 1.12, i === 3 ? 0.09 : 0.12, 10), Math.PI / 2), L(bandCol[i]), 0, -0.04, -0.12 - bandZ[i] * Lc);
    }
    // Upper sight housing with ivory strip and vent slats.
    add(cg, taperBox(r * 1.15, Lc * 0.5, r * 0.95, Lc * 0.44, 0.2, 0), L(toneA), 0, r * 0.92, -0.3 - Lc * 0.24);
    add(cg, new THREE.BoxGeometry(r * 0.4, 0.045, Lc * 0.4), L(ivory), 0, r * 0.92 + 0.115, -0.3 - Lc * 0.24);
    slats(cg, 3, 0.14, 0.075, 0.03, 0.04, L(dark), r * 0.55, r * 0.92, -0.3 - Lc * 0.24, 0, Math.PI / 2, 0);
    // Muzzle collar with recessed face, main bore ring and a secondary lower port.
    add(cg, rot(cylGeo(r * 1.24, r * 1.14, 0.34, 10), Math.PI / 2), L(toneB), 0, -0.04, -(Lc + 0.26));
    add(cg, rot(cylGeo(r * 1.02, r * 1.02, 0.05, 10), Math.PI / 2), L(dark), 0, -0.04, -(Lc + 0.45));
    add(cg, new THREE.TorusGeometry(r * 0.64, 0.045, 4, 10), L(metal), 0, -0.04, -(Lc + 0.48));
    add(cg, rot(cylGeo(r * 0.3, r * 0.3, 0.14, 8), Math.PI / 2), L(joint), 0, -r * 0.68, -(Lc + 0.42));
    add(cg, new THREE.TorusGeometry(r * 0.34, 0.03, 4, 8), L(metal), 0, -r * 0.68, -(Lc + 0.49));
    add(cg, new THREE.BoxGeometry(r * 0.5, 0.08, 0.1), L(accent), 0, r * 0.96, -(Lc + 0.26));
    // Glowing blade projecting from the main bore.
    const bladeLen = blade === 'phaseblade' ? 1.72 : blade === 'greatblade' ? 1.85 : 1.35;
    const bladeR = blade === 'phaseblade' ? 0.23 : blade === 'greatblade' ? 0.25 : 0.17;
    const glow = blade === 'phaseblade' ? 0xc77dff : blade === 'greatblade' ? 0xffb347 : 0x9be8ff;
    const glowCore = blade === 'phaseblade' ? 0xf3e6ff : blade === 'greatblade' ? 0xfff0c8 : 0xeffcff;
    const bg = grp(cg, 0, -0.04, -(Lc + 0.46), -Math.PI / 2 + 0.1, 0, 0);
    add(bg, new THREE.ConeGeometry(bladeR, bladeLen, 4), B(glow), 0, bladeLen * 0.5 + 0.04, 0);
    add(bg, new THREE.ConeGeometry(bladeR * 0.45, bladeLen * 0.86, 4), B(glowCore), 0, bladeLen * 0.5 + 0.04, 0);
    add(bg, rot(cylGeo(bladeR * 0.95, bladeR * 0.95, 0.1, 6), 0), L(metal), 0, 0.02, 0);
  }

  // =========================================================================
  // Legs: layered skirts over angular thighs, flared shins, heavy armoured feet
  // =========================================================================
  const makeLeg = (side: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * d.hipX, 1.85, 0);
    const tw = d.thighW * (legsId === 'anchor' ? 1.06 : legsId === 'sprinter' ? 0.94 : 1);
    const sw = d.shinW * (legsId === 'anchor' ? 1.08 : legsId === 'sprinter' ? 0.93 : 1);
    const k = tw / 0.6; // thickness scaling for profiles
    const fk = d.footScale * (legsId === 'strider' ? 1.1 : legsId === 'anchor' ? 1.1 : legsId === 'sprinter' ? 0.95 : 1);
    const fw = d.footW * (legsId === 'anchor' ? 1.12 : legsId === 'sprinter' ? 0.95 : 1);

    // Hip hinge.
    add(leg, rot(cylGeo(0.25 * k, 0.25 * k, tw * 0.92, 8), 0, 0, Math.PI / 2), L(joint), 0, 0, 0);
    add(leg, rot(cylGeo(0.13 * k, 0.13 * k, tw * 0.96, 6), 0, 0, Math.PI / 2), L(metal), 0, 0, 0);

    // Thigh core block.
    add(leg, taperBox(tw * 0.72, d.thighD * 0.76, tw * 0.84, d.thighD * 0.86, 0.76), L(steel), 0, -0.4, 0.02);

    // Big front thigh skirt plate (layered, lighter rib + ivory inlay).
    add(leg, extrudeProfile([[0.3 * k, 0.14], [0.46 * k, 0.0], [0.52 * k, -0.48], [0.46 * k, -0.84], [0.34 * k, -0.88], [0.3 * k, -0.55], [0.26 * k, -0.1]], tw * 0.9, 0.05), L(toneA));
    add(leg, extrudeProfile([[0.44 * k, 0.02], [0.53 * k, -0.06], [0.55 * k, -0.46], [0.5 * k, -0.8], [0.43 * k, -0.82], [0.43 * k, -0.5], [0.39 * k, -0.1]], tw * 0.42, 0.03), L(toneB));
    add(leg, extrudeProfile([[0.47 * k, 0.14], [0.54 * k, 0.1], [0.56 * k, -0.02], [0.5 * k, -0.06], [0.46 * k, 0.02]], tw * 0.6, 0.025), L(ivory));
    add(leg, new THREE.BoxGeometry(tw * 0.2, 0.07, 0.05), L(accent), side * tw * 0.26, -0.42, -(0.55 * k));
    slats(leg, 3, tw * 0.26, 0.075, 0.03, 0.04, L(dark), -side * tw * 0.2, -0.22, -(0.51 * k));
    // Outer thigh slab with ivory stripe + dark hatch.
    const ox = side * (tw * 0.5 + 0.06);
    add(leg, extrudeProfile([[-0.34 * k, 0.1], [0.3 * k, 0.12], [0.38 * k, -0.24], [0.32 * k, -0.8], [0.0, -0.95], [-0.3 * k, -0.82], [-0.4 * k, -0.3]], 0.11, 0.035), L(toneA), ox);
    add(leg, extrudeProfile([[-0.06 * k, 0.06], [0.1 * k, 0.06], [0.12 * k, -0.3], [0.08 * k, -0.76], [-0.08 * k, -0.8], [-0.1 * k, -0.3]], 0.055, 0.02), L(ivory), ox + side * 0.075);
    add(leg, new THREE.BoxGeometry(0.05, 0.16, 0.22), L(steel), ox + side * 0.065, -0.3, 0.16 * k);
    add(leg, new THREE.BoxGeometry(0.055, 0.06, 0.1), L(accent), ox + side * 0.07, -0.14, 0.24 * k);
    // Back thigh plate.
    add(leg, extrudeProfile([[-0.3 * k, 0.06], [-0.46 * k, -0.1], [-0.44 * k, -0.55], [-0.32 * k, -0.8], [-0.2 * k, -0.74], [-0.24 * k, -0.4], [-0.2 * k, -0.1]], tw * 0.64, 0.04), L(steel));

    // Knee hinge + angular knee guard.
    add(leg, rot(cylGeo(0.19 * k, 0.19 * k, tw * 0.86, 8), 0, 0, Math.PI / 2), L(joint), 0, -0.86, 0);
    add(leg, rot(cylGeo(0.1 * k, 0.1 * k, tw * 0.92, 6), 0, 0, Math.PI / 2), L(metal), 0, -0.86, 0);
    add(leg, extrudeProfile([[0.2 * k, -0.86], [0.42 * k, -0.9], [0.52 * k, -1.06], [0.48 * k, -1.24], [0.36 * k, -1.3], [0.24 * k, -1.16], [0.2 * k, -1.0]], tw * 0.72, 0.045), L(toneB));
    add(leg, extrudeProfile([[0.44 * k, -0.98], [0.52 * k, -1.08], [0.5 * k, -1.24], [0.42 * k, -1.28], [0.42 * k, -1.1]], tw * 0.34, 0.025), L(ivory));
    add(leg, new THREE.BoxGeometry(tw * 0.16, 0.1, 0.05), L(accent), 0, -1.05, -(0.52 * k));

    // Shin core.
    add(leg, taperBox(sw * 0.7, d.shinD * 0.74, sw * 0.82, d.shinD * 0.86, 0.68), L(steel), 0, -1.26, 0.02);
    // Front greave with raised ridge.
    const sk = sw / 0.64;
    add(leg, extrudeProfile([[0.24 * sk, -0.98], [0.4 * sk, -1.06], [0.52 * sk, -1.26], [0.5 * sk, -1.54], [0.36 * sk, -1.68], [0.22 * sk, -1.56], [0.2 * sk, -1.2]], sw * 0.88, 0.05), L(toneA));
    add(leg, extrudeProfile([[0.4 * sk, -1.08], [0.54 * sk, -1.24], [0.54 * sk, -1.5], [0.42 * sk, -1.62], [0.36 * sk, -1.56], [0.38 * sk, -1.32], [0.32 * sk, -1.14]], sw * 0.4, 0.03), L(toneB));
    slats(leg, 3, sw * 0.24, 0.075, 0.03, 0.04, L(dark), 0, -1.26, -(0.55 * sk));
    add(leg, new THREE.BoxGeometry(sw * 0.14, 0.08, 0.05), L(accent), 0, -1.42, -(0.545 * sk));
    // Flared outer shin wing.
    const wing = grp(leg, side * (sw * 0.5 + 0.02), 0, -0.02, 0, 0, side * 0.13);
    add(wing, extrudeProfile([[-0.32 * sk, -1.0], [0.2 * sk, -0.98], [0.32 * sk, -1.3], [0.36 * sk, -1.62], [0.1 * sk, -1.74], [-0.3 * sk, -1.62], [-0.42 * sk, -1.22]], 0.12, 0.04), L(toneA));
    add(wing, extrudeProfile([[0.04 * sk, -1.12], [0.16 * sk, -1.12], [0.22 * sk, -1.36], [0.22 * sk, -1.58], [0.08 * sk, -1.64], [0.04 * sk, -1.4]], 0.05, 0.02), L(ivory), side * 0.085);
    add(wing, new THREE.BoxGeometry(0.06, 0.22, 0.3), L(steel), side * 0.07, -1.28, 0.22 * sk);
    slats(wing, 3, 0.06, 0.07, 0.03, 0.26, L(metal), side * 0.1, -1.3, 0.22 * sk, 0, Math.PI / 2, 0);
    // Ivory ankle guard (inner/outer lower plate like the reference).
    add(leg, extrudeProfile([[-0.04 * sk, -1.5], [0.26 * sk, -1.54], [0.42 * sk, -1.68], [0.38 * sk, -1.82], [0.14 * sk, -1.78], [-0.08 * sk, -1.64]], 0.16, 0.045), L(ivory), side * (sw * 0.5 + 0.085));
    // Calf armour, pistons, braces.
    add(leg, extrudeProfile([[-0.3 * sk, -1.0], [-0.5 * sk, -1.12], [-0.54 * sk, -1.38], [-0.4 * sk, -1.62], [-0.24 * sk, -1.56], [-0.28 * sk, -1.3], [-0.22 * sk, -1.08]], sw * 0.72, 0.05), L(steel));
    add(leg, new THREE.BoxGeometry(sw * 0.72, 0.1, 0.16), L(toneB), 0, -1.22, 0.42 * sk);
    for (const px of [-0.17 * sk, 0.17 * sk]) {
      add(leg, cylGeo(0.04, 0.052, 0.56, 6), L(metal), px, -1.1, 0.45 * sk, -0.14);
      add(leg, cylGeo(0.08, 0.07, 0.2, 6), L(joint), px, -1.3, 0.48 * sk, -0.14);
      add(leg, rot(cylGeo(0.09, 0.06, 0.22, 8, true), Math.PI / 2 + 0.3), L(metal, true), px, -1.46, 0.44 * sk);
    }

    // Ankle hinge.
    add(leg, rot(cylGeo(0.15, 0.15, fw * 1.0, 8), 0, 0, Math.PI / 2), L(joint), 0, -1.7, 0.04);
    add(leg, rot(cylGeo(0.07, 0.07, fw * 1.04, 6), 0, 0, Math.PI / 2), L(accent), 0, -1.7, 0.04);

    // Foot: angular armoured boot, dark sole, ivory toe cap, instep plate, heel guard.
    add(leg, extrudeProfile([[-0.44 * fk, -1.86], [-0.5 * fk, -1.72], [-0.38 * fk, -1.52], [-0.06 * fk, -1.46], [0.3 * fk, -1.52], [0.62 * fk, -1.64], [0.86 * fk, -1.84], [0.88 * fk, -1.86]], fw, 0.055), L(toneA));
    add(leg, extrudeProfile([[-0.48 * fk, -1.88], [-0.5 * fk, -1.77], [0.88 * fk, -1.77], [0.92 * fk, -1.88]], fw + 0.05, 0.03), L(joint));
    add(leg, extrudeProfile([[0.3 * fk, -1.5], [0.56 * fk, -1.58], [0.78 * fk, -1.74], [0.88 * fk, -1.87], [0.56 * fk, -1.87], [0.34 * fk, -1.7]], fw * 0.84, 0.045), L(ivory));
    add(leg, extrudeProfile([[0.72 * fk, -1.68], [0.86 * fk, -1.8], [0.88 * fk, -1.87], [0.74 * fk, -1.87], [0.66 * fk, -1.76]], fw * 0.5, 0.03), L(toneB));
    add(leg, extrudeProfile([[-0.02 * fk, -1.48], [0.26 * fk, -1.53], [0.36 * fk, -1.62], [0.1 * fk, -1.59], [-0.1 * fk, -1.53]], fw * 0.6, 0.035), L(steel));
    add(leg, extrudeProfile([[-0.46 * fk, -1.85], [-0.5 * fk, -1.72], [-0.38 * fk, -1.56], [-0.24 * fk, -1.62], [-0.3 * fk, -1.72], [-0.3 * fk, -1.85]], fw * 0.6, 0.045), L(ivoryDim));
    add(leg, new THREE.BoxGeometry(fw * 0.18, 0.1, 0.3 * fk), L(accent), 0, -1.66, -0.14 * fk);

    // Leg variant extras (silhouette changes on top of the stock leg).
    if (legsId === 'sprinter') {
      leg.scale.set(0.9, 1, 0.94);
      // Swept calf fins + thigh accent.
      for (const sx of [-1, 1]) {
        add(leg, extrudeProfile([[-0.36, -0.98], [-0.74, -0.9], [-0.86, -1.12], [-0.7, -1.36], [-0.52, -1.3]], 0.06, 0.025), L(toneB), sx * sw * 0.34, 0, 0);
      }
      add(leg, new THREE.BoxGeometry(sw * 0.44, 0.06, 0.14), L(accent), 0, -0.56, -(0.55 * k));
    } else if (legsId === 'strider') {
      // Oversized jump bells + thigh vernier pods.
      for (const sx of [-1, 1]) {
        add(leg, rot(cylGeo(0.14, 0.085, 0.42, 8, true), Math.PI / 2 + 0.3), L(metal, true), sx * sw * 0.42, -1.42, 0.56 * k);
        add(leg, rot(new THREE.TorusGeometry(0.14, 0.035, 4, 8), 0.3), L(accent), sx * sw * 0.42, -1.475, 0.645 * k);
        add(leg, cylGeo(0.08, 0.065, 0.3, 6), L(steel), sx * (tw * 0.56 + 0.06), -0.3, 0.14, 0.25, 0, 0);
        add(leg, new THREE.BoxGeometry(0.06, 0.2, 0.08), L(accent), sx * (tw * 0.56 + 0.11), -0.3, 0.12);
      }
      add(leg, new THREE.BoxGeometry(0.3 * fk, 0.05, 0.3 * k), L(ivory), 0, -1.62, -(0.52 * k));
    } else if (legsId === 'anchor') {
      leg.scale.set(1.05, 1, 1.06);
      for (const sx of [-1, 1]) {
        // Outrigger foot pads with ivory tops and reinforced shin slabs.
        add(leg, taperBox(fw * 0.42, 0.62 * fk, fw * 0.34, 0.5 * fk, 0.2), L(steel), sx * fw * 0.62, -1.74, -0.1 * fk);
        add(leg, new THREE.BoxGeometry(fw * 0.36, 0.05, 0.44 * fk), L(ivory), sx * fw * 0.62, -1.615, -0.1 * fk);
        add(leg, new THREE.BoxGeometry(0.07, 0.08, 0.3 * fk), L(accent), sx * fw * 0.62, -1.72, -0.1 * fk);
        add(leg, extrudeProfile([[0.34 * (sw / 0.64), -1.1], [0.5 * (sw / 0.64), -1.2], [0.52 * (sw / 0.64), -1.44], [0.4 * (sw / 0.64), -1.56], [0.34 * (sw / 0.64), -1.4], [0.34 * (sw / 0.64), -1.2]], 0.3 * (sw / 0.64), 0.03), L(toneB), sx * sw * 0.2, 0, 0);
      }
    }

    root.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Collapse every rigid part (body, each leg) into one mesh per material. This keeps the
  // detailed silhouette but cuts draw calls per mech from hundreds to a couple of dozen.
  const mergeGroup = (group: THREE.Group): void => {
    group.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const buckets = new Map<THREE.Material, number[]>();
    const baked: THREE.Mesh[] = [];
    const v = new THREE.Vector3();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.dynamic) return;
      baked.push(mesh);
      const rel = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
      const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const pos = src.getAttribute('position') as THREE.BufferAttribute;
      const mat = mesh.material as THREE.Material;
      let arr = buckets.get(mat);
      if (!arr) {
        arr = [];
        buckets.set(mat, arr);
      }
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(rel);
        arr.push(v.x, v.y, v.z);
      }
      if (src !== mesh.geometry) src.dispose();
      mesh.geometry.dispose();
    });
    for (const mesh of baked) mesh.parent?.remove(mesh);
    for (const [mat, arr] of buckets) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arr), 3));
      geo.computeVertexNormals();
      group.add(new THREE.Mesh(geo, mat));
    }
  };
  mergeGroup(body);
  mergeGroup(leftLeg);
  mergeGroup(rightLeg);

  return { root, body, leftLeg, rightLeg, flames };
}

/** Local alias kept for readability inside the backpack builder. */
function tapeBoxSafe(wB: number, dB: number, wT: number, dT: number, h: number): THREE.BufferGeometry {
  return taperBox(wB, dB, wT, dT, h);
}

export interface MechPose {
  speed: number;
  boosting: boolean;
  grounded: boolean;
  bobPhase: number;
  throttle: number;
  time: number;
  /** 0..1 landing impact, drives the body squat. */
  landSquash: number;
  /** Current yaw rate (rad/s), drives banking into turns. */
  yawVel: number;
}

export function poseMech(rig: MechRig, pose: MechPose): void {
  const amt = Math.min(1, pose.speed / 13);
  const swing = Math.sin(pose.bobPhase * 2) * 0.5 * amt;
  if (pose.grounded) {
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
  } else {
    rig.leftLeg.rotation.x = -0.35;
    rig.rightLeg.rotation.x = 0.3;
  }

  const bob = pose.grounded ? Math.abs(Math.sin(pose.bobPhase * 2)) * 0.09 * amt : 0;
  const lean = pose.boosting ? -0.22 : pose.throttle > 0 ? -0.07 : pose.throttle < 0 ? 0.05 : 0;
  // Heavy body: knees absorb the landing, torso banks into turns.
  rig.body.position.y = bob - pose.landSquash * 0.42;
  rig.body.rotation.x = lean + pose.landSquash * 0.08;
  rig.body.rotation.z = Math.max(-0.1, Math.min(0.1, -pose.yawVel * 0.05));

  for (const f of rig.flames) {
    f.visible = pose.boosting;
    if (pose.boosting) {
      const flick = 0.85 + 0.3 * Math.abs(Math.sin(pose.time * 42 + f.position.x * 7));
      f.scale.set(1, flick, 1);
    }
  }
}
