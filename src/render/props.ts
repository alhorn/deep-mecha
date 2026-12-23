// Low-poly static enemy props (no gameplay logic): stationary turrets and demolition generators.

import * as THREE from 'three';

export interface EnemyProp {
  root: THREE.Group;
  /** Rotating gun housing (turret only); local forward is -Z. */
  head?: THREE.Group;
  /** Glowing reactor core (generator only); tinted by remaining HP. */
  coreMat?: THREE.MeshBasicMaterial;
}

type Mat = THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;

function part(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: Mat,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** Stationary twin-barrel gun emplacement. Origin at feet, barrel faces -Z. */
export function createTurretProp(): EnemyProp {
  const root = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x252b33, flatShading: true });
  const armor = new THREE.MeshLambertMaterial({ color: 0x596370, flatShading: true });
  const armorLight = new THREE.MeshLambertMaterial({ color: 0x7c8794, flatShading: true });
  const accent = new THREE.MeshLambertMaterial({ color: 0xb85a2e, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: 0xff6a3c });

  // Pedestal and pivot.
  part(root, new THREE.BoxGeometry(3.0, 0.5, 3.0), dark, 0, 0.25, 0);
  part(root, new THREE.BoxGeometry(2.4, 0.22, 2.4), armor, 0, 0.61, 0);
  part(root, new THREE.CylinderGeometry(1.0, 1.35, 0.95, 8), armor, 0, 1.15, 0);
  part(root, new THREE.CylinderGeometry(1.08, 1.08, 0.16, 8), accent, 0, 0.78, 0);

  const head = new THREE.Group();
  head.position.y = 1.95;
  root.add(head);

  // Housing.
  part(head, new THREE.BoxGeometry(2.1, 1.2, 1.9), armor, 0, 0, 0.1);
  part(head, new THREE.BoxGeometry(2.3, 0.26, 1.3), armorLight, 0, 0.72, -0.05);
  part(head, new THREE.BoxGeometry(2.2, 0.2, 0.3), accent, 0, 0.52, 0.82);
  part(head, new THREE.BoxGeometry(0.95, 0.32, 0.14), glow, 0, 0.16, -0.88);
  part(head, new THREE.BoxGeometry(1.7, 0.5, 0.5), dark, 0, -0.82, 0.2);

  // Side ammo drums.
  part(head, new THREE.CylinderGeometry(0.42, 0.42, 0.5, 8), dark, 1.3, 0, 0.3, 0, 0, Math.PI / 2);
  part(head, new THREE.CylinderGeometry(0.42, 0.42, 0.5, 8), dark, -1.3, 0, 0.3, 0, 0, Math.PI / 2);

  // Twin barrels pointing forward (-Z).
  for (const bx of [-0.5, 0.5]) {
    part(head, new THREE.CylinderGeometry(0.17, 0.17, 2.0, 6), dark, bx, -0.05, -1.75, Math.PI / 2);
    part(head, new THREE.CylinderGeometry(0.25, 0.25, 0.36, 6), armorLight, bx, -0.05, -2.6, Math.PI / 2);
  }
  part(head, new THREE.BoxGeometry(1.5, 0.62, 0.3), armor, 0, -0.05, -0.95);

  return { root, head };
}

/** Reactor core in a steel cradle with four corner pylons. Origin at feet. */
export function createGeneratorProp(): EnemyProp {
  const root = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x262c35, flatShading: true });
  const body = new THREE.MeshLambertMaterial({ color: 0x3d4856, flatShading: true });
  const armor = new THREE.MeshLambertMaterial({ color: 0x5a6677, flatShading: true });
  const accent = new THREE.MeshLambertMaterial({ color: 0xc9852e, flatShading: true });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });

  // Base slab and hazard stripes.
  part(root, new THREE.BoxGeometry(3.2, 0.5, 3.2), dark, 0, 0.25, 0);
  part(root, new THREE.BoxGeometry(2.6, 0.3, 2.6), armor, 0, 0.65, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      part(root, new THREE.BoxGeometry(0.42, 0.12, 0.42), accent, sx * 1.38, 0.56, sz * 1.38);
      // Corner pylons with caps.
      part(root, new THREE.BoxGeometry(0.42, 2.9, 0.42), body, sx * 1.0, 2.2, sz * 1.0);
      part(root, new THREE.BoxGeometry(0.54, 0.24, 0.54), accent, sx * 1.0, 3.72, sz * 1.0);
    }
  }

  // Glowing reactor core between the pylons.
  part(root, new THREE.CylinderGeometry(0.58, 0.58, 2.5, 6), coreMat, 0, 2.05, 0);
  part(root, new THREE.CylinderGeometry(0.82, 0.82, 0.22, 6), body, 0, 1.12, 0);
  part(root, new THREE.CylinderGeometry(0.82, 0.82, 0.22, 6), body, 0, 2.98, 0);

  // Top cap, mast and beacon.
  part(root, new THREE.CylinderGeometry(0.68, 1.08, 0.5, 6), armor, 0, 3.55, 0);
  part(root, new THREE.CylinderGeometry(0.08, 0.08, 1.4, 5), dark, 0.45, 4.3, -0.3);
  part(root, new THREE.SphereGeometry(0.15, 6, 4), coreMat, 0.45, 5.02, -0.3);

  return { root, coreMat };
}

/** Hovering WASP drone. Origin at the centre of the hull (main.ts lifts it to hover altitude). */
export function createDroneProp(): EnemyProp & { rotors: THREE.Object3D[] } {
  const root = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x252b33, flatShading: true });
  const armor = new THREE.MeshLambertMaterial({ color: 0x5a6672, flatShading: true });
  const armorLight = new THREE.MeshLambertMaterial({ color: 0x8894a0, flatShading: true });
  const accent = new THREE.MeshLambertMaterial({ color: 0xc9852e, flatShading: true });
  const metal = new THREE.MeshLambertMaterial({ color: 0x9aa8b4, flatShading: true });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xff5a3a });
  const thrusterGlow = new THREE.MeshBasicMaterial({ color: 0x9be8ff });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });

  // Hull.
  part(root, new THREE.BoxGeometry(1.5, 0.62, 1.7), armor, 0, 0, 0);
  part(root, new THREE.BoxGeometry(1.1, 0.18, 1.2), armorLight, 0, 0.4, 0.08);
  part(root, new THREE.BoxGeometry(1.2, 0.25, 1.3), dark, 0, -0.4, 0.1);
  part(root, new THREE.BoxGeometry(1.54, 0.12, 0.5), accent, 0, 0.02, 0.45);
  // Sensor eye and chin gun.
  part(root, new THREE.BoxGeometry(0.62, 0.18, 0.1), coreMat, 0, 0.04, -0.87);
  part(root, new THREE.BoxGeometry(0.34, 0.3, 1.1), dark, 0, -0.35, -1.0);
  part(root, new THREE.CylinderGeometry(0.09, 0.09, 0.34, 6), accent, 0, -0.35, -1.65, Math.PI / 2);
  // Tail fin, antenna, beacon and lift glow.
  part(root, new THREE.BoxGeometry(0.12, 0.5, 0.5), dark, 0, 0.42, 0.8, -0.25);
  part(root, new THREE.CylinderGeometry(0.035, 0.035, 0.7, 5), metal, 0.45, 0.62, 0.5);
  part(root, new THREE.SphereGeometry(0.09, 6, 4), beaconMat, 0.45, 1.0, 0.5);
  part(root, new THREE.CylinderGeometry(0.3, 0.18, 0.5, 6), thrusterGlow, 0, -0.72, 0.1);

  // Twin rotor pods with open shrouds.
  const rotors: THREE.Object3D[] = [];
  const shroudGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.28, 8, 1, true);
  for (const sx of [-1, 1]) {
    part(root, new THREE.BoxGeometry(0.5, 0.14, 0.3), dark, sx * 0.95, 0.08, 0.1);
    part(root, shroudGeo, dark, sx * 1.32, 0.12, 0.1);
    const rotor = new THREE.Group();
    rotor.position.set(sx * 1.32, 0.18, 0.1);
    part(rotor, new THREE.BoxGeometry(1.0, 0.04, 0.14), metal, 0, 0, 0);
    part(rotor, new THREE.BoxGeometry(0.14, 0.04, 1.0), metal, 0, 0, 0);
    part(rotor, new THREE.CylinderGeometry(0.1, 0.1, 0.12, 6), dark, 0, 0, 0);
    root.add(rotor);
    rotors.push(rotor);
  }

  // Landing skids.
  for (const sx of [-0.5, 0.5]) {
    part(root, new THREE.BoxGeometry(0.12, 0.12, 1.3), dark, sx, -0.5, 0);
  }

  return { root, coreMat, rotors };
}

/** COLOSSUS: quadruped siege walker (final boss). Origin at feet, front faces -Z. */
export function createTitanProp(): EnemyProp & { rotors: THREE.Object3D[] } {
  const root = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x1e242c, flatShading: true });
  const armor = new THREE.MeshLambertMaterial({ color: 0x343d4a, flatShading: true });
  const armorLight = new THREE.MeshLambertMaterial({ color: 0x596574, flatShading: true });
  const ivory = new THREE.MeshLambertMaterial({ color: 0xd8d0ba, flatShading: true });
  const accent = new THREE.MeshLambertMaterial({ color: 0xff7a3c, flatShading: true });
  const metal = new THREE.MeshLambertMaterial({ color: 0x8a929a, flatShading: true });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xff7a3c });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });

  // Four articulated legs: hip -> knee (outward) -> foot pad.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const hipX = sx * 2.0;
      const hipY = 3.5;
      const hipZ = sz * 1.7;
      const kneeX = sx * 4.0;
      const kneeY = 2.2;
      const kneeZ = sz * 2.3;
      const footX = sx * 4.4;
      const footZ = sz * 2.7;
      part(root, new THREE.SphereGeometry(0.55, 7, 5), dark, hipX, hipY, hipZ);
      const ul = Math.hypot(kneeX - hipX, kneeY - hipY, kneeZ - hipZ);
      const upper = part(root, new THREE.BoxGeometry(0.75, ul, 0.95), armor, (hipX + kneeX) / 2, (hipY + kneeY) / 2, (hipZ + kneeZ) / 2);
      upper.lookAt(kneeX, kneeY, kneeZ);
      upper.rotateX(Math.PI / 2);
      part(root, new THREE.BoxGeometry(0.5, ul * 0.7, 0.4), ivory, (hipX + kneeX) / 2, (hipY + kneeY) / 2 + 0.2, (hipZ + kneeZ) / 2);
      part(root, new THREE.SphereGeometry(0.58, 7, 5), dark, kneeX, kneeY, kneeZ);
      part(root, new THREE.CylinderGeometry(0.3, 0.3, 1.15, 6), metal, kneeX, kneeY, kneeZ, 0, 0, Math.PI / 2);
      part(root, new THREE.BoxGeometry(0.3, 1.0, 0.55), accent, kneeX + sx * 0.2, kneeY + 0.35, kneeZ);
      const fl = Math.hypot(footX - kneeX, 0.35 - kneeY, footZ - kneeZ);
      const shin = part(root, new THREE.BoxGeometry(0.6, fl, 0.75), armorLight, (kneeX + footX) / 2, (kneeY + 0.35) / 2, (kneeZ + footZ) / 2);
      shin.lookAt(footX, 0.35, footZ);
      shin.rotateX(Math.PI / 2);
      part(root, new THREE.BoxGeometry(1.6, 0.5, 2.0), dark, footX, 0.25, footZ);
      part(root, new THREE.BoxGeometry(1.8, 0.16, 2.2), armorLight, footX, 0.08, footZ);
      part(root, new THREE.BoxGeometry(0.9, 0.5, 1.0), armor, footX - sx * 0.3, 0.55, footZ - sz * 0.3);
    }
  }

  // Hull, top deck, front cockpit block with visor.
  part(root, new THREE.BoxGeometry(4.6, 1.9, 3.8), armor, 0, 4.3, 0);
  part(root, new THREE.BoxGeometry(3.6, 0.5, 3.0), armorLight, 0, 5.45, 0.1);
  part(root, new THREE.BoxGeometry(4.9, 0.35, 4.1), dark, 0, 3.32, 0);
  part(root, new THREE.BoxGeometry(2.7, 0.85, 0.55), ivory, 0, 4.72, -2.0);
  part(root, new THREE.BoxGeometry(0.8, 0.55, 0.36), dark, 0, 4.5, -2.2);
  part(root, new THREE.BoxGeometry(2.2, 0.22, 0.16), glowMat, 0, 4.58, -2.36);
  // Reactor core in a rib cage on the lower front hull (the glowing weak point).
  part(root, new THREE.CylinderGeometry(1.08, 1.08, 0.5, 8), dark, 0, 3.7, -1.95, Math.PI / 2);
  part(root, new THREE.SphereGeometry(0.86, 8, 5), coreMat, 0, 3.7, -2.12);
  for (const bx of [-0.62, 0, 0.62]) part(root, new THREE.BoxGeometry(0.18, 1.55, 0.22), dark, bx, 3.7, -2.58);

  // Twin siege cannons on the shoulders.
  for (const sx of [-1.55, 1.55]) {
    part(root, new THREE.BoxGeometry(1.15, 1.05, 2.4), dark, sx, 5.3, -0.4);
    part(root, new THREE.CylinderGeometry(0.36, 0.4, 3.4, 8), armorLight, sx, 5.25, -2.6, Math.PI / 2);
    part(root, new THREE.CylinderGeometry(0.48, 0.48, 0.5, 8), armor, sx, 5.25, -1.2, Math.PI / 2);
    part(root, new THREE.CylinderGeometry(0.54, 0.46, 0.72, 8), dark, sx, 5.3, -4.35, Math.PI / 2);
    part(root, new THREE.CylinderGeometry(0.4, 0.4, 0.16, 8), accent, sx, 5.3, -4.74, Math.PI / 2);
  }
  // Flank missile pods (2x2 tubes facing forward).
  for (const sx of [-1, 1]) {
    part(root, new THREE.BoxGeometry(1.0, 1.15, 2.6), armor, sx * 2.75, 4.6, 0.3);
    part(root, new THREE.BoxGeometry(1.06, 0.2, 2.0), ivory, sx * 2.75, 5.24, 0.3);
    for (const oy of [-0.26, 0.26]) {
      for (const ox of [-0.22, 0.22]) {
        part(root, new THREE.CylinderGeometry(0.16, 0.16, 0.22, 6), dark, sx * 2.75 + ox, 4.6 + oy, -1.07, Math.PI / 2);
        part(root, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 6), accent, sx * 2.75 + ox, 4.6 + oy, -1.2, Math.PI / 2);
      }
    }
  }
  // Engine deck and exhaust stacks.
  part(root, new THREE.BoxGeometry(3.6, 0.9, 1.6), dark, 0, 4.9, 1.7);
  for (const sx of [-1.2, 1.2]) {
    part(root, new THREE.CylinderGeometry(0.36, 0.42, 2.2, 7), armor, sx, 5.4, 2.3);
    part(root, new THREE.CylinderGeometry(0.3, 0.3, 0.2, 7), accent, sx, 6.55, 2.3);
    part(root, new THREE.CylinderGeometry(0.2, 0.25, 0.5, 6), glowMat, sx, 6.85, 2.3);
  }
  for (const sx of [-0.55, 0.55]) part(root, new THREE.BoxGeometry(0.12, 0.7, 1.2), armorLight, sx, 6.2, 1.35);

  // Rotating radar mast + dish.
  const radar = new THREE.Group();
  radar.position.set(0, 5.7, 0.9);
  part(radar, new THREE.CylinderGeometry(0.14, 0.2, 1.2, 6), dark, 0, 0.6, 0);
  part(radar, new THREE.CylinderGeometry(0.95, 0.95, 0.22, 10), armorLight, 0, 1.35, 0, 0.35);
  part(radar, new THREE.CylinderGeometry(0.14, 0.14, 0.5, 6), accent, 0, 1.62, 0, 0.35);
  part(radar, new THREE.BoxGeometry(1.7, 0.14, 0.2), armor, 0, 1.35, -0.55, 0.35);
  root.add(radar);

  return { root, coreMat, rotors: [radar] };
}
