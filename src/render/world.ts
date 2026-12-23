import * as THREE from 'three';
import { WALL_THICKNESS, getDestructibles, getMap } from '../sim/arena.ts';
import type { ArenaThemeId, DestructibleDef, MapDef } from '../sim/arena.ts';

interface ThemeDef {
  bg: number;
  fogNear: number;
  fogFar: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  groundTint: number;
  wallTint: number;
  trimTint: number;
}

const THEMES: Record<ArenaThemeId, ThemeDef> = {
  day: {
    bg: 0x0e1828,
    fogNear: 36,
    fogFar: 115,
    hemiSky: 0xa9ccff,
    hemiGround: 0x2a2f3c,
    hemiIntensity: 2.0,
    sunColor: 0xffe2bd,
    sunIntensity: 2.9,
    sunPos: [20, 32, 14],
    groundTint: 0xffffff,
    wallTint: 0xffffff,
    trimTint: 0xffffff,
  },
  dusk: {
    bg: 0x231522,
    fogNear: 32,
    fogFar: 108,
    hemiSky: 0xffbf94,
    hemiGround: 0x3a2430,
    hemiIntensity: 1.7,
    sunColor: 0xff9458,
    sunIntensity: 2.8,
    sunPos: [-22, 20, -12],
    groundTint: 0xffd7c2,
    wallTint: 0xe6c8c0,
    trimTint: 0xffd080,
  },
  night: {
    bg: 0x070c16,
    fogNear: 28,
    fogFar: 92,
    hemiSky: 0x7f9ad8,
    hemiGround: 0x141824,
    hemiIntensity: 1.55,
    sunColor: 0xbcd2ff,
    sunIntensity: 2.2,
    sunPos: [14, 30, -20],
    groundTint: 0xb4c4e0,
    wallTint: 0x9fb0cc,
    trimTint: 0xffb060,
  },
};

export interface WorldHandle {
  root: THREE.Group;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  groundMat: THREE.MeshLambertMaterial;
  wallMat: THREE.MeshLambertMaterial;
  trimMat: THREE.MeshLambertMaterial;
  theme: ArenaThemeId;
  /** Playable half-extent of the arena this world was built for. */
  half: number;
  /** Destructible props rendered in this arena (index matches sim/props.ts creation order). */
  propDefs: DestructibleDef[];
  propParts: THREE.Group[];
  /** Rubble / scorch decals spawned by destroyed props and explosions. */
  rubble: THREE.Object3D[];
  scorches: THREE.Object3D[];
}

function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) m.dispose();
    }
  });
}

/** Apply one of the lighting/atmosphere presets (background, fog, lights, material tints). */
export function applyWorldTheme(scene: THREE.Scene, world: WorldHandle, themeId: ArenaThemeId): void {
  const t = THEMES[themeId];
  // Fog distances stretch with the arena so big maps stay readable.
  const scale = Math.max(1, world.half / 32);
  scene.background = new THREE.Color(t.bg);
  scene.fog = new THREE.Fog(t.bg, t.fogNear * scale, t.fogFar * scale);
  world.hemi.color.setHex(t.hemiSky);
  world.hemi.groundColor.setHex(t.hemiGround);
  world.hemi.intensity = t.hemiIntensity;
  world.sun.color.setHex(t.sunColor);
  world.sun.intensity = t.sunIntensity;
  world.sun.position.set(t.sunPos[0], t.sunPos[1], t.sunPos[2]);
  world.groundMat.color.setHex(t.groundTint);
  world.wallMat.color.setHex(0x2c3a50).multiply(new THREE.Color(t.wallTint));
  world.trimMat.color.setHex(0xc96f2e).multiply(new THREE.Color(t.trimTint));
  world.theme = themeId;
}

function makeGroundTexture(repeat: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d context unavailable');

  g.fillStyle = '#3a4658';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#333e4f';
  g.fillRect(0, 0, 32, 32);
  g.fillRect(32, 32, 32, 32);
  g.strokeStyle = '#202837';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 62, 62);
  g.beginPath();
  g.moveTo(32, 0);
  g.lineTo(32, 64);
  g.moveTo(0, 32);
  g.lineTo(64, 32);
  g.stroke();
  g.fillStyle = '#56657d';
  for (const [x, y] of [
    [6, 6],
    [26, 6],
    [6, 26],
    [26, 26],
    [38, 38],
    [58, 38],
    [38, 58],
    [58, 58],
  ]) {
    g.fillRect(x, y, 2, 2);
  }
  g.fillStyle = '#2a3342';
  g.fillRect(40, 6, 16, 4);
  g.fillRect(8, 40, 16, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Remove a previously built arena from the scene and release its GPU resources. */
export function disposeWorld(scene: THREE.Scene, world: WorldHandle): void {
  scene.remove(world.root);
  world.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const lambert = m as THREE.MeshLambertMaterial;
        if (lambert.map) lambert.map.dispose();
        m.dispose();
      }
    }
  });
}

export function buildWorld(scene: THREE.Scene, map: MapDef = getMap()): WorldHandle {
  const root = new THREE.Group();
  scene.add(root);

  const hemi = new THREE.HemisphereLight(0xa9ccff, 0x2a2f3c, 2.0);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2bd, 2.9);
  sun.position.set(20, 32, 14);
  root.add(sun);

  const half = map.half;
  const H = map.wallHeight;
  const groundMat = new THREE.MeshLambertMaterial({ map: makeGroundTexture(half) });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), groundMat);
  ground.rotation.x = -Math.PI / 2;
  root.add(ground);

  const addBoxMesh = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };

  // Perimeter walls, sitting just outside the playable area.
  const wallMat = new THREE.MeshLambertMaterial({ color: 0x2c3a50, flatShading: true });
  const trimMat = new THREE.MeshLambertMaterial({ color: 0xc96f2e, flatShading: true });
  const t = WALL_THICKNESS;
  addBoxMesh(t, H, half * 2 + t * 2, -half - t / 2, H / 2, 0, wallMat);
  addBoxMesh(t, H, half * 2 + t * 2, half + t / 2, H / 2, 0, wallMat);
  addBoxMesh(half * 2 + t * 2, H, t, 0, H / 2, -half - t / 2, wallMat);
  addBoxMesh(half * 2 + t * 2, H, t, 0, H / 2, half + t / 2, wallMat);

  // Orange trim stripes on the inner wall faces.
  addBoxMesh(0.12, 0.35, half * 2, -half + 0.06, H - 1.1, 0, trimMat);
  addBoxMesh(0.12, 0.35, half * 2, half - 0.06, H - 1.1, 0, trimMat);
  addBoxMesh(half * 2, 0.35, 0.12, 0, H - 1.1, -half + 0.06, trimMat);
  addBoxMesh(half * 2, 0.35, 0.12, 0, H - 1.1, half - 0.06, trimMat);

  const flat = (color: number | THREE.Color): THREE.MeshLambertMaterial =>
    new THREE.MeshLambertMaterial({ color, flatShading: true });
  const litWindow = new THREE.MeshBasicMaterial({ color: 0xffd88a });
  const litWindowCool = new THREE.MeshBasicMaterial({ color: 0x8fd4f2 });
  const litStreak = new THREE.MeshBasicMaterial({ color: 0xffb24a });

  // Solid blocks, dressed by style: plain blocks, walls, lit-window buildings, ribbed containers.
  for (const o of map.obstacles) {
    const style = o.style ?? 'block';
    const body = flat(o.color);
    addBoxMesh(o.w, o.h, o.d, o.x, o.h / 2, o.z, body);
    const capColor = new THREE.Color(o.color).multiplyScalar(style === 'building' ? 0.62 : 1.4);
    const cap = flat(capColor);
    if (style === 'building') {
      // Overhanging dark roof + two rows of glowing window bands.
      addBoxMesh(o.w + 0.5, 0.26, o.d + 0.5, o.x, o.h + 0.13, o.z, cap);
      addBoxMesh(o.w * 0.5, 0.12, o.d * 0.5, o.x, o.h + 0.32, o.z, flat(new THREE.Color(o.color).multiplyScalar(0.42)));
      const rows = [0.64, 0.34];
      rows.forEach((f, ri) => {
        const mat = ri === 0 ? litWindow : litWindowCool;
        const y = o.h * f;
        addBoxMesh(o.w * 0.78, 0.16, 0.06, o.x, y, o.z - o.d / 2 - 0.035, mat);
        addBoxMesh(o.w * 0.78, 0.16, 0.06, o.x, y, o.z + o.d / 2 + 0.035, mat);
        addBoxMesh(0.06, 0.16, o.d * 0.74, o.x - o.w / 2 - 0.035, y, o.z, mat);
        addBoxMesh(0.06, 0.16, o.d * 0.74, o.x + o.w / 2 + 0.035, y, o.z, mat);
      });
      // Corner pilasters + accent strip over the door side.
      const dark = flat(new THREE.Color(o.color).multiplyScalar(0.58));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBoxMesh(0.28, o.h * 0.96, 0.28, o.x + sx * (o.w / 2 - 0.12), (o.h * 0.96) / 2, o.z + sz * (o.d / 2 - 0.12), dark);
        }
      }
      addBoxMesh(o.w * 0.2, 0.5, 0.08, o.x, 0.5, o.z + o.d / 2 + 0.04, litStreak);
      addBoxMesh(o.w + 0.55, 0.08, 0.08, o.x, o.h + 0.3, o.z - o.d / 2 - 0.24, litStreak);
    } else if (style === 'container') {
      addBoxMesh(o.w + 0.15, 0.16, o.d + 0.15, o.x, o.h + 0.08, o.z, cap);
      const rib = flat(new THREE.Color(o.color).multiplyScalar(0.66));
      if (o.w >= o.d) {
        for (let i = 0; i < 5; i++) {
          const rx = o.x + (i - 2) * o.w * 0.17;
          addBoxMesh(0.1, o.h * 0.84, 0.06, rx, o.h * 0.5, o.z - o.d / 2 - 0.03, rib);
          addBoxMesh(0.1, o.h * 0.84, 0.06, rx, o.h * 0.5, o.z + o.d / 2 + 0.03, rib);
        }
        addBoxMesh(0.14, o.h * 0.88, 0.1, o.x - o.w / 2 + 0.07, o.h * 0.5, o.z, rib);
      } else {
        for (let i = 0; i < 5; i++) {
          const rz = o.z + (i - 2) * o.d * 0.17;
          addBoxMesh(0.06, o.h * 0.84, 0.1, o.x - o.w / 2 - 0.03, o.h * 0.5, rz, rib);
          addBoxMesh(0.06, o.h * 0.84, 0.1, o.x + o.w / 2 + 0.03, o.h * 0.5, rz, rib);
        }
        addBoxMesh(0.1, o.h * 0.88, 0.14, o.x, o.h * 0.5, o.z - o.d / 2 + 0.07, rib);
      }
    } else if (style === 'wall') {
      addBoxMesh(o.w + 0.2, 0.14, o.d + 0.2, o.x, o.h + 0.07, o.z, cap);
      // Crenellation blocks along the wall top.
      const along = o.w >= o.d;
      const len = along ? o.w : o.d;
      const n = Math.max(2, Math.round(len / 2.4));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n - 0.5;
        const bx = along ? o.x + t * o.w : o.x;
        const bz = along ? o.z : o.z + t * o.d;
        addBoxMesh(along ? 0.7 : o.w * 0.8, 0.42, along ? o.d * 0.8 : 0.7, bx, o.h + 0.34, bz, flat(new THREE.Color(o.color).multiplyScalar(1.12)));
      }
    } else {
      addBoxMesh(o.w + 0.15, 0.18, o.d + 0.15, o.x, o.h + 0.09, o.z, cap);
    }
  }

  // Round structures: towers, tanks, cooling domes, rock spires, columns.
  for (const c of map.cylinders) {
    const seg = c.r >= 3 ? 14 : c.r >= 1.2 ? 10 : 7;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r * 1.07, c.h, seg), flat(c.color));
    body.position.set(c.x, c.h / 2, c.z);
    root.add(body);
    const capCol = new THREE.Color(c.color).multiplyScalar(1.35);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(c.r * 1.1, c.r * 1.08, 0.22, seg), flat(capCol));
    cap.position.set(c.x, c.h + 0.1, c.z);
    root.add(cap);
    const lit = c.bands !== false;
    if (lit) {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(c.r * 1.16, c.r * 1.2, 0.36, seg), flat(new THREE.Color(c.color).multiplyScalar(0.6)));
      plinth.position.set(c.x, 0.18, c.z);
      root.add(plinth);
    }
    // Lit window / warning band around the upper third (structures only, not natural rock).
    if (lit && c.h >= 2.6) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(c.r * 1.02, c.r * 1.02, 0.2, seg, 1, true), c.r >= 2.5 ? litWindow : litStreak);
      band.position.set(c.x, c.h * 0.68, c.z);
      root.add(band);
    }
    if (lit && c.h >= 6) {
      const band2 = new THREE.Mesh(new THREE.CylinderGeometry(c.r * 1.05, c.r * 1.05, 0.26, seg, 1, true), litStreak);
      band2.position.set(c.x, c.h * 0.86, c.z);
      root.add(band2);
    }
  }

  // Overheads: non-colliding roofs, bridges, pipes and crane jibs.
  for (const o of map.overheads) {
    if (o.shape === 'pipe') {
      const r = Math.max(0.2, o.h / 2);
      const alongX = o.w >= o.d;
      const len = alongX ? o.w : o.d;
      const geo = new THREE.CylinderGeometry(r, r, len, 10);
      if (alongX) geo.rotateZ(Math.PI / 2);
      else geo.rotateX(Math.PI / 2);
      const pipe = new THREE.Mesh(geo, flat(o.color));
      pipe.position.set(o.x, o.y + r, o.z);
      root.add(pipe);
      // Flanges along the pipe.
      const n = Math.max(2, Math.round(len / 8));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n - 0.5;
        const fg = new THREE.CylinderGeometry(r * 1.3, r * 1.3, 0.34, 10);
        if (alongX) fg.rotateZ(Math.PI / 2);
        else fg.rotateX(Math.PI / 2);
        const flange = new THREE.Mesh(fg, flat(new THREE.Color(o.color).multiplyScalar(0.7)));
        flange.position.set(o.x + (alongX ? t * len : 0), o.y + r, o.z + (alongX ? 0 : t * len));
        root.add(flange);
      }
    } else {
      addBoxMesh(o.w, o.h, o.d, o.x, o.y + o.h / 2, o.z, flat(o.color));
      const topCol = new THREE.Color(o.color).multiplyScalar(1.3);
      addBoxMesh(o.w + 0.24, 0.12, o.d + 0.24, o.x, o.y + o.h + 0.06, o.z, flat(topCol));
      // Edge fascia along the long sides.
      const alongX = o.w >= o.d;
      const edge = new THREE.MeshBasicMaterial({ color: 0x141a22 });
      if (alongX) {
        addBoxMesh(o.w * 0.94, 0.1, 0.07, o.x, o.y + o.h * 0.5, o.z - o.d / 2 - 0.04, edge);
        addBoxMesh(o.w * 0.94, 0.1, 0.07, o.x, o.y + o.h * 0.5, o.z + o.d / 2 + 0.04, edge);
      } else {
        addBoxMesh(0.07, 0.1, o.d * 0.94, o.x - o.w / 2 - 0.04, o.y + o.h * 0.5, o.z, edge);
        addBoxMesh(0.07, 0.1, o.d * 0.94, o.x + o.w / 2 + 0.04, o.y + o.h * 0.5, o.z, edge);
      }
      if (o.lit) {
        // Warm strip lights under the slab so canopies and gatehouses read in the dark.
        if (alongX) {
          for (const sz of [-1, 1]) {
            addBoxMesh(o.w * 0.8, 0.09, 0.16, o.x, o.y - 0.03, o.z + sz * (o.d / 2 - 0.55), litStreak);
          }
        } else {
          for (const sx of [-1, 1]) {
            addBoxMesh(0.16, 0.09, o.d * 0.8, o.x + sx * (o.w / 2 - 0.55), o.y - 0.03, o.z, litStreak);
          }
        }
      }
    }
  }

  // Destructible props: crates / barricades with hazard stripes. Each prop is its own group so it can
  // be hidden and replaced by rubble + a scorch decal when it is destroyed.
  const propDefs = getDestructibles(map.id);
  const propParts: THREE.Group[] = [];
  for (const o of propDefs) {
    const g = new THREE.Group();
    g.position.set(o.x, 0, o.z);
    const body = flat(o.color);
    const cap = flat(new THREE.Color(o.color).multiplyScalar(1.42));
    const addLocal = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): void => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      g.add(mesh);
    };
    addLocal(o.w, o.h, o.d, 0, o.h / 2, 0, body);
    addLocal(o.w + 0.14, 0.16, o.d + 0.14, 0, o.h + 0.08, 0, cap);
    addLocal(o.w * 0.96, 0.26, o.d * 0.96, 0, o.h * 0.72, 0, flat(0xd8d0ba));
    addLocal(o.w * 0.22, o.h * 0.9, 0.06, 0, o.h * 0.46, -o.d / 2 - 0.035, flat(0x1b222b));
    addLocal(o.w * 0.22, o.h * 0.9, 0.06, 0, o.h * 0.46, o.d / 2 + 0.035, flat(0x1b222b));
    addLocal(o.w * 0.2, 0.2, o.d * 0.24, 0, o.h * 0.34, -o.d / 2 - 0.06, flat(0xff7a3c));
    root.add(g);
    propParts.push(g);
  }

  const world: WorldHandle = {
    root,
    hemi,
    sun,
    groundMat,
    wallMat,
    trimMat,
    theme: 'day',
    half,
    propDefs,
    propParts,
    rubble: [],
    scorches: [],
  };
  applyWorldTheme(scene, world, map.theme);
  return world;
}

/** Add a dark scorch decal on the ground (kept bounded so long fights stay cheap). */
export function addScorch(world: WorldHandle, x: number, z: number, radius: number): void {
  const geo = new THREE.CircleGeometry(Math.max(0.7, radius), 10);
  const mat = new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.55, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = (x * 1.7 + z * 0.9) % Math.PI;
  m.position.set(x, 0.045 + world.scorches.length * 0.0008, z);
  world.root.add(m);
  world.scorches.push(m);
  if (world.scorches.length > 30) {
    const old = world.scorches.shift();
    if (old) {
      world.root.remove(old);
      disposeObject(old);
    }
  }
}

/** Hide a destroyed prop, leave a rubble pile and a scorch mark. */
export function breakWorldProp(world: WorldHandle, index: number): void {
  const g = world.propParts[index];
  const d = world.propDefs[index];
  if (!g || !d) return;
  g.visible = false;
  const rubble = new THREE.Group();
  rubble.position.set(d.x, 0, d.z);
  const dark = new THREE.MeshLambertMaterial({ color: 0x1b222b, flatShading: true });
  const grey = new THREE.MeshLambertMaterial({ color: d.color, flatShading: true });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(d.w * 0.82, 0.22, d.d * 0.82), grey);
  slab.position.y = 0.11;
  rubble.add(slab);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + d.x;
    const chunk = new THREE.Mesh(new THREE.BoxGeometry(d.w * 0.3, 0.2, d.d * 0.24), dark);
    chunk.position.set(Math.cos(a) * d.w * 0.3, 0.3, Math.sin(a) * d.d * 0.3);
    chunk.rotation.set(Math.sin(a) * 0.35, a, Math.cos(a) * 0.3);
    rubble.add(chunk);
  }
  world.root.add(rubble);
  world.rubble.push(rubble);
  addScorch(world, d.x, d.z, Math.max(d.w, d.d) * 0.55);
}

/** Restore every prop and clear rubble/scorch decals (between missions). */
export function resetWorldProps(world: WorldHandle): void {
  for (const g of world.propParts) g.visible = true;
  for (const o of [...world.rubble, ...world.scorches]) {
    world.root.remove(o);
    disposeObject(o);
  }
  world.rubble.length = 0;
  world.scorches.length = 0;
}
