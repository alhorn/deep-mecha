import * as THREE from 'three';
import './style.css';
import { collideArena, getColliders, getMap, getSolidBoxes, mapWeather } from './sim/arena.ts';
import type { ArenaThemeId, Box, MapDef, MapId, SolidBox } from './sim/arena.ts';
import { activeModules, applyModules, cycleModule, stepModuleRepair } from './sim/modules.ts';
import { applyParts } from './sim/parts.ts';
import type { ModuleEffects } from './sim/modules.ts';
import { ENDLESS_ID, createEndlessRun, generateSortieMap, makeEndlessDef, recordEndlessRun, stepEndless } from './sim/endless.ts';
import type { EndlessEvent, EndlessState, SortieId } from './sim/endless.ts';
import { createDestructibles, damagePropsInRadius, propCollider, propSolid, segmentHitProp } from './sim/props.ts';
import type { DestructibleProp } from './sim/props.ts';
import { createMechState, stepMech, wrapAngle } from './sim/mech.ts';
import type { MechStats } from './sim/mech.ts';
import { createCombatState, enemyCenter, stepCombat } from './sim/combat.ts';
import { resolveCamera } from './sim/camera.ts';
import type { CombatContext, CombatEvent, CombatState } from './sim/combat.ts';
import { createEnemy, stepAi } from './sim/ai.ts';
import type { AiEnemy, AiEvent, AiState, EnemyKind } from './sim/ai.ts';
import { BLADES, PAINTS, getFrameStats, loadBuild, resolveLoadout, saveBuild } from './sim/build.ts';
import type { Build } from './sim/build.ts';
import { buyItem, sanitizeOwnedBuild } from './sim/shop.ts';
import type { ShopItemId } from './sim/shop.ts';
import {
  creditText,
  createMissionState,
  formatTime,
  getMission,
  isMissionUnlocked,
  loadProgress,
  missionHostileInfo,
  missionTimerInfo,
  rateMission,
  recordVictory,
  saveProgress,
  selectMissionInProgress,
  stepMission,
} from './sim/missions.ts';
import type { MissionDef, MissionEvent, MissionId, MissionState, Progress } from './sim/missions.ts';
import {
  createMechMesh,
  ENEMY_COLORS,
  HEAVY_COLORS,
  STRIKER_COLORS,
  poseMech,
} from './render/mechMesh.ts';
import type { MechPalette, MechRig, MechVisualOptions } from './render/mechMesh.ts';
import { addScorch, applyWorldTheme, breakWorldProp, buildWorld, disposeWorld, resetWorldProps } from './render/world.ts';
import type { WorldHandle } from './render/world.ts';
import { createDroneProp, createGeneratorProp, createTitanProp, createTurretProp } from './render/props.ts';
import { Effects } from './render/effects.ts';
import { Weather } from './render/weather.ts';
import { Ps1Renderer } from './render/postfx.ts';
import { Input } from './game/input.ts';
import type { ControlState } from './game/input.ts';
import { Hud } from './ui/hud.ts';
import type { HudLock } from './ui/hud.ts';
import { Popups } from './ui/popups.ts';
import { HangarUI } from './ui/hangar.ts';
import { Minimap } from './ui/minimap.ts';

const VIEW_W = 480;
const VIEW_H = 270;
const FIXED_DT = 1 / 60;
const MISSILE_FORWARD = new THREE.Vector3(0, 0, -1);

type MechEnemyKind = Exclude<EnemyKind, 'turret' | 'generator' | 'drone' | 'titan'>;

const BOSS_COLORS: Partial<MechPalette> = {
  armor: 0x7c2d2a,
  armorLight: 0xd9c7a8,
  armorDark: 0x471c1c,
  joint: 0x1d1d22,
  accent: 0xffc857,
  metal: 0x9aa0a8,
  visor: 0xff5a3a,
  flame: 0x7fd8ff,
};

const SNIPER_COLORS: Partial<MechPalette> = {
  armor: 0x3f5a5a,
  armorLight: 0xc9d6d2,
  armorDark: 0x243636,
  joint: 0x1c2226,
  accent: 0x5fe0ff,
  metal: 0x99a8ad,
  visor: 0x5fe0ff,
  flame: 0x5fe0ff,
};

const ENEMY_LOOKS: Record<MechEnemyKind, { colors: Partial<MechPalette>; visual: MechVisualOptions }> = {
  shooter: {
    colors: ENEMY_COLORS,
    visual: { frame: 'medium', right: 'rifle', blade: 'blade', shoulder: 'pod' },
  },
  rusher: {
    colors: STRIKER_COLORS,
    visual: { frame: 'light', right: 'rifle', blade: 'greatblade', shoulder: 'pod' },
  },
  heavy: {
    colors: HEAVY_COLORS,
    visual: { frame: 'heavy', right: 'gatling', blade: 'greatblade', shoulder: 'pod' },
  },
  boss: {
    colors: BOSS_COLORS,
    visual: { frame: 'heavy', right: 'gatling', blade: 'greatblade', shoulder: 'swarm' },
  },
  sniper: {
    colors: SNIPER_COLORS,
    visual: { frame: 'medium', right: 'laser', blade: 'blade', shoulder: 'pod' },
  },
};

interface EnemyVisual {
  root: THREE.Group;
  /** Present for mech-type enemies (shooter / rusher / heavy / boss / sniper). */
  rig?: MechRig;
  /** Turret gun housing. */
  head?: THREE.Group;
  /** Generator reactor core / drone sensor eye material. */
  coreMat?: THREE.MeshBasicMaterial;
  /** Drone rotor groups spun every frame. */
  rotors?: THREE.Object3D[];
  baseScale: number;
}

type GameState = 'hangar' | 'playing' | 'victory' | 'defeat';

function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el;
}

function createRocketMesh(bodyColor: number, noseColor: number, flameColor: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.26, 1.0),
    new THREE.MeshLambertMaterial({ color: bodyColor }),
  );
  g.add(body);
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.45, 5),
    new THREE.MeshLambertMaterial({ color: noseColor }),
  );
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -0.72;
  g.add(nose);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.8, 5),
    new THREE.MeshBasicMaterial({ color: flameColor }),
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.z = 0.9;
  g.add(flame);
  return g;
}

class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, VIEW_W / VIEW_H, 0.1, 220);
  private readonly ps1: Ps1Renderer;
  private readonly input: Input;
  private readonly hud = new Hud();
  private readonly popups = new Popups();
  private readonly minimap = new Minimap();
  private readonly hangarUi: HangarUI;
  private colliders: Box[] = [];
  private solidBoxes: SolidBox[] = [];
  private readonly effects: Effects;

  private world!: WorldHandle;
  private mapId: MapId | null = null;
  private arenaHalf = 32;
  /** Solid boxes + overhead slabs/pipes the third-person camera must not clip through. */
  private camBlockers: SolidBox[] = [];
  private readonly weather: Weather;
  /** Destructible props of the current arena (alive ones are appended to colliders/solids/camBlockers). */
  private destructibles: DestructibleProp[] = [];
  private baseColliders: Box[] = [];
  private baseSolidBoxes: SolidBox[] = [];
  private baseCamBlockers: SolidBox[] = [];
  /** Chained prop explosions deferred to the next fixed step. */
  private pendingPropBlasts: Array<{ x: number; y: number; z: number; radius: number; damage: number }> = [];
  private readonly hudEl = getEl('hud');
  private readonly hintEl = getEl('lock-hint');
  private readonly hintMissionEl = getEl('hint-mission');
  private readonly hurtEl = getEl('hurt');
  private readonly resultEl = getEl('result');

  // --- build / runtime state
  private build: Build = loadBuild();
  private progress: Progress = loadProgress();
  /** Active passive-module effects for the current build + equipped slots (stats, loadout tweaks, AP regen, credits). */
  private modFx: ModuleEffects = applyModules(getFrameStats(this.build.frame), resolveLoadout(this.build), []);
  private stats: MechStats = this.modFx.stats;
  private missionDef: MissionDef = getMission(this.progress.selected);
  private mission: MissionState | null = null;
  /** Active endless survival run (null during campaign missions / hangar). */
  private endless: EndlessState | null = null;
  private endlessSelected = false;
  /** Arena definition currently built into the world (built-in map or a generated sortie arena). */
  private currentMap: MapDef = getMap('yard');
  private noDamageTimer = 0;
  private mech = createMechState(0, 4);
  private combat: CombatState = createCombatState(this.build);
  private enemies: AiEnemy[] = [];
  private ai: AiState = { shots: [], nextShotId: 1, engageDelay: 0 };
  private gameState: GameState = 'hangar';
  private rig!: MechRig;
  private readonly enemyVisuals = new Map<number, EnemyVisual>();
  private readonly enemyFlash = new Map<number, number>();

  private readonly bladeGroup = new THREE.Group();
  private bladeRing!: THREE.Mesh;
  private readonly missileMeshes = new Map<number, THREE.Group>();
  private readonly shotMeshes = new Map<number, THREE.Object3D>();
  private readonly boltGeo = new THREE.BoxGeometry(0.16, 0.16, 1.6);
  private readonly boltMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
  private readonly railGeo = new THREE.BoxGeometry(0.14, 0.14, 4.2);
  private readonly railMat = new THREE.MeshBasicMaterial({ color: 0x7fe6ff });

  private readonly camPos = new THREE.Vector3();
  private readonly camPivot = new THREE.Vector3();
  private readonly camWanted = new THREE.Vector3();
  private camDist = 9;
  private readonly tmpLook = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();
  private readonly tmpV = new THREE.Vector3();

  private camReady = false;
  private accumulator = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private frameDt = FIXED_DT;
  private aimYaw = 0;
  private aimPitch = 0.22;
  private missionTime = 0;
  private hurtTimer = 0;
  /** After deliberate manual aiming, lock-on tracking waits this long before taking over again. */
  private lookGrace = 0;
  /** Latched boost-tap (quick dodge) request, consumed by the next fixed simulation step. */
  private dodgePending = false;
  private hangarSpin = 0.65;

  constructor() {
    const canvas = document.getElementById('game');
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('canvas #game not found');
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(VIEW_W, VIEW_H, false);
    this.setMap('yard', 'day');
    this.input = new Input(canvas);
    this.ps1 = new Ps1Renderer(this.renderer, VIEW_W, VIEW_H);
    this.effects = new Effects(this.scene);
    this.weather = new Weather(this.scene);

    // Blade swipe visual, parented to the current mech root and swept during a swing.
    this.bladeRing = new THREE.Mesh(
      new THREE.RingGeometry(1.8, 9.5, 10, 1, 0, 1.25),
      new THREE.MeshBasicMaterial({
        color: 0x9be8ff,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.bladeRing.rotation.x = -Math.PI / 2;
    this.bladeGroup.add(this.bladeRing);
    this.bladeGroup.position.y = 2.9;
    this.bladeGroup.visible = false;

    this.applyBuildToRig();
    this.hangarUi = new HangarUI(this.build, this.progress, {
      onChange: (build) => {
        this.build = build;
        this.applyBuildToRig();
      },
      onDeploy: () => this.startMission(),
      onSelectMission: (id) => this.selectSortie(id),
      onBuy: (id) => this.buyShopItem(id),
      onCycleModule: (slot, dir) => this.cycleModuleSlot(slot, dir),
    });
    this.resultEl.addEventListener('click', () => this.backToHangar());
    getEl('abort-btn').addEventListener('click', () => this.abortMission());
    window.addEventListener('keydown', (ev) => {
      if (ev.code === 'Escape' || ev.code === 'Backspace') {
        if (this.gameState === 'playing') {
          ev.preventDefault();
          this.abortMission();
        } else if (this.gameState === 'victory' || this.gameState === 'defeat') {
          ev.preventDefault();
          this.backToHangar();
        }
        return;
      }
      if (ev.code === 'KeyR' || ev.code === 'Enter') this.backToHangar();
    });

    this.enterHangar();
    requestAnimationFrame(this.frame);
  }

  // -------------------------------------------------------------------------
  // Build / mission lifecycle
  // -------------------------------------------------------------------------

  /**
   * Swap in the arena layout for a map (built-in id or a generated MapDef; rebuilds geometry +
   * colliders only when the map actually changes).
   */
  private setMap(mapOrId: MapId | MapDef, theme: ArenaThemeId): void {
    const map = typeof mapOrId === 'string' ? getMap(mapOrId) : mapOrId;
    if (!this.world || this.currentMap !== map || this.mapId !== map.id) {
      if (this.world) disposeWorld(this.scene, this.world);
      this.world = buildWorld(this.scene, map);
      this.baseColliders = getColliders(map);
      this.baseSolidBoxes = getSolidBoxes(map);
      this.baseCamBlockers = [...this.baseSolidBoxes];
      for (const o of map.overheads) {
        this.baseCamBlockers.push({
          minX: o.x - o.w / 2,
          maxX: o.x + o.w / 2,
          minY: o.y,
          maxY: o.y + o.h,
          minZ: o.z - o.d / 2,
          maxZ: o.z + o.d / 2,
        });
      }
      this.destructibles = createDestructibles(map);
      this.refreshDynamicColliders();
      this.currentMap = map;
      this.mapId = map.id;
      this.arenaHalf = map.half;
      // Large maps need a farther far-plane so distant walls are not clipped before the fog hides them.
      this.camera.far = Math.max(220, map.half * 3.8);
      this.camera.updateProjectionMatrix();
      this.minimap.setMap(map);
    }
    applyWorldTheme(this.scene, this.world, theme);
    // Weather is created after the initial setMap() call in the constructor, hence the guard.
    this.weather?.setMode(mapWeather(map), this.camera.position);
  }

  /** Rebuild the collision / raycast / camera lists: static arena data + alive destructible props. */
  private refreshDynamicColliders(): void {
    const alive = this.destructibles.filter((p) => p.alive);
    this.colliders = [...this.baseColliders, ...alive.map(propCollider)];
    this.solidBoxes = [...this.baseSolidBoxes, ...alive.map(propSolid)];
    this.camBlockers = [...this.baseCamBlockers, ...alive.map(propSolid)];
  }

  /** Restore all destructible props and clear rubble/scorches (entering hangar / deploying). */
  private resetProps(): void {
    this.destructibles = createDestructibles(this.currentMap);
    this.refreshDynamicColliders();
    resetWorldProps(this.world);
    this.pendingPropBlasts = [];
  }

  /** Damage destructible props in a blast, upgrading destroyed ones to chain explosions. */
  private applyPropBlast(x: number, y: number, z: number, radius: number, damage: number): void {
    const hits = damagePropsInRadius(this.destructibles, x, y, z, radius, damage);
    let changed = false;
    for (const hit of hits) {
      if (!hit.killed) continue;
      changed = true;
      this.onPropDestroyed(hit.index);
    }
    if (changed) this.refreshDynamicColliders();
  }

  private onPropDestroyed(index: number): void {
    const p = this.destructibles[index];
    if (!p) return;
    breakWorldProp(this.world, index);
    const blast = Math.max(p.w, p.d) * 0.55 + 2.4;
    this.effects.addExplosion({ x: p.x, y: 1.4, z: p.z }, blast * 0.55);
    this.effects.addSpark({ x: p.x, y: 1.3, z: p.z }, 0xffb347, 1.3);
    addScorch(this.world, p.x, p.z, blast * 0.55);
    // The blast hurts nearby hostiles (a well-placed crate can finish a weakened enemy).
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      const reach = blast + e.radius;
      if (d < reach) this.damageEnemy(e, Math.max(1, Math.round(170 * Math.max(0.35, 1 - d / reach))));
    }
    if (this.gameState === 'playing') {
      this.pendingPropBlasts.push({ x: p.x, y: 1.2, z: p.z, radius: blast * 0.9, damage: 170 });
    }
  }

  /** Direct damage applied outside stepCombat (prop explosions, titan adds etc.). */
  private damageEnemy(e: AiEnemy, amount: number): void {
    if (!e.alive) return;
    e.ap = Math.max(0, e.ap - amount);
    this.enemyFlash.set(e.id, 0.12);
    this.popups.spawn(`-${amount}`, e.x, e.y + e.height + 0.4, e.z, this.camera, e.ap <= 0 ? 'kill' : 'dmg');
    if (e.ap <= 0) {
      e.alive = false;
      e.respawnTimer = Number.POSITIVE_INFINITY;
      this.combat.kills += 1;
      this.effects.addSpark({ x: e.x, y: e.y + e.height * 0.55, z: e.z }, 0xff7a3c, 1.0);
    }
  }

  /** Recompute body-part + passive-module effects and the effective stats for the current build. */
  private refreshModStats(): void {
    const parts = applyParts(getFrameStats(this.build.frame), resolveLoadout(this.build), this.build);
    const fx = applyModules(parts.stats, parts.loadout, activeModules(this.progress));
    this.modFx = {
      stats: fx.stats,
      loadout: fx.loadout,
      maxApMul: fx.maxApMul * parts.apMul,
      apRegen: fx.apRegen + parts.apRegen,
      repairDelay: fx.repairDelay,
      creditMul: fx.creditMul,
    };
    this.stats = this.modFx.stats;
  }

  /** Currently highlighted hangar sortie: the endless row or the selected campaign operation. */
  private selectionId(): SortieId {
    return this.endlessSelected ? ENDLESS_ID : this.missionDef.id;
  }

  private applyBuildToRig(): void {
    if (this.rig) this.scene.remove(this.rig.root);
    const visual: MechVisualOptions = {
      frame: this.build.frame,
      right: this.build.right,
      blade: this.build.blade,
      shoulder: this.build.shoulder,
      head: this.build.head,
      core: this.build.core,
      arms: this.build.arms,
      legs: this.build.legs,
    };
    const rig = createMechMesh(PAINTS[this.build.paint].colors, visual);
    rig.root.add(this.bladeGroup);
    this.scene.add(rig.root);
    this.rig = rig;

    const bladeSpec = BLADES[this.build.blade];
    const mat = this.bladeRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(bladeSpec.color);
    this.bladeRing.scale.setScalar(bladeSpec.range / 9.5);
    this.refreshModStats();

    rig.root.position.set(this.mech.x, 0, this.mech.z);
    rig.root.rotation.y = this.gameState === 'hangar' ? this.hangarSpin : this.mech.yaw;
  }

  private clearProjectilesAndFx(): void {
    for (const mesh of this.missileMeshes.values()) this.scene.remove(mesh);
    this.missileMeshes.clear();
    for (const mesh of this.shotMeshes.values()) this.scene.remove(mesh);
    this.shotMeshes.clear();
    this.effects.clear();
    this.popups.clear();
  }

  private clearEnemyVisuals(): void {
    for (const visual of this.enemyVisuals.values()) this.scene.remove(visual.root);
    this.enemyVisuals.clear();
    this.enemyFlash.clear();
  }

  private addEnemyVisual(e: AiEnemy): void {
    let visual: EnemyVisual;
    if (e.kind === 'turret') {
      visual = { ...createTurretProp(), baseScale: 1 };
    } else if (e.kind === 'generator') {
      const prop = createGeneratorProp();
      visual = { root: prop.root, coreMat: prop.coreMat, baseScale: 1 };
    } else if (e.kind === 'drone') {
      const prop = createDroneProp();
      visual = { root: prop.root, coreMat: prop.coreMat, rotors: prop.rotors, baseScale: 1 };
    } else if (e.kind === 'titan') {
      const prop = createTitanProp();
      visual = { root: prop.root, coreMat: prop.coreMat, rotors: prop.rotors, baseScale: 1 };
    } else {
      const look = ENEMY_LOOKS[e.kind];
      const rig = createMechMesh(look.colors, look.visual);
      visual = { root: rig.root, rig, baseScale: e.kind === 'boss' ? 1.06 : 1 };
    }
    const yOff = e.kind === 'drone' ? e.height * 0.55 : 0;
    visual.root.position.set(e.x, e.y + yOff, e.z);
    visual.root.rotation.y = visual.rig ? e.yaw : 0;
    this.scene.add(visual.root);
    this.enemyVisuals.set(e.id, visual);
    this.enemyFlash.set(e.id, 0);
  }

  /** Reset enemies and spawn the mission's opening wave (time 0). */
  private setupMission(def: MissionDef): void {
    this.clearEnemyVisuals();
    this.enemies = [];
    this.ai = { shots: [], nextShotId: 1, engageDelay: def.engageDelay ?? 2 };
    this.mission = createMissionState(def);
    const events = stepMission(this.mission, this.enemies, 0);
    if (events.length > 0) this.handleMissionEvents(events, true);
  }

  private updateMissionTexts(): void {
    const def = this.missionDef;
    this.hintMissionEl.textContent = `MISSION: ${def.code} ${def.name} — ${def.brief}`;
    this.hud.setMission({ code: def.code, name: def.name, objective: def.brief });
  }

  private selectSortie(id: SortieId): void {
    if (this.gameState !== 'hangar') return;
    if (id === ENDLESS_ID) {
      this.selectEndless();
      return;
    }
    this.selectMission(id);
  }

  /** Highlight the endless survival row and show a freshly generated preview arena in the hangar. */
  private selectEndless(): void {
    this.endlessSelected = true;
    const preview = generateSortieMap((Date.now() ^ 0x5bd1e995) >>> 0);
    this.setMap(preview, preview.theme);
    this.resetProps();
    const spawn = preview.spawn;
    this.mech = createMechState(spawn.x, spawn.z);
    this.aimYaw = spawn.yaw;
    this.hangarSpin = 0.65;
    this.hintMissionEl.textContent = 'MISSION: ENDLESS SURVIVAL — SURVIVE THE RANDOM SORTIE';
    this.hud.setMission({ code: 'ENDLESS', name: 'POLYGON SURVIVAL', objective: 'SURVIVE THE ENDLESS SORTIE' });
    this.hangarUi.show(this.build, this.progress, ENDLESS_ID);
  }

  /** Spend credits on a supply-shop unlock; also drops any unowned build choice back to defaults. */
  private buyShopItem(id: ShopItemId): void {
    if (this.gameState !== 'hangar') return;
    const res = buyItem(this.progress, id);
    if (!res.ok) return;
    this.progress = res.progress;
    saveProgress(this.progress);
    this.build = sanitizeOwnedBuild(this.build, this.progress);
    this.refreshModStats();
    this.hangarUi.show(this.build, this.progress, this.selectionId());
  }

  /** Equip / unequip a passive module in one of the three slots. */
  private cycleModuleSlot(slot: number, dir: 1 | -1): void {
    if (this.gameState !== 'hangar') return;
    const next = cycleModule(this.progress.modules, slot, dir, this.progress);
    if (next.every((m, i) => m === this.progress.modules[i])) return;
    this.progress = { ...this.progress, modules: next };
    saveProgress(this.progress);
    this.refreshModStats();
    this.hangarUi.show(this.build, this.progress, this.selectionId());
  }

  private selectMission(id: MissionId): void {
    if (this.gameState !== 'hangar') return;
    const def = getMission(id);
    if (!isMissionUnlocked(def, this.progress)) return;
    const next = selectMissionInProgress(this.progress, id);
    if (next === this.progress && !this.endlessSelected) return;
    this.progress = next;
    this.endlessSelected = false;
    this.missionDef = def;
    saveProgress(this.progress);
    this.setMap(def.map, def.theme);
    const spawn = getMap(def.map).spawn;
    this.mech = createMechState(spawn.x, spawn.z);
    this.aimYaw = spawn.yaw;
    this.hangarSpin = 0.65;
    this.updateMissionTexts();
    this.hangarUi.show(this.build, this.progress, def.id);
  }

  private backToHangar(): void {
    if (this.gameState === 'victory' || this.gameState === 'defeat') this.enterHangar();
  }

  /** Abort the current sortie mid-mission: back to the hangar, no rewards, progress untouched. */
  private abortMission(): void {
    if (this.gameState !== 'playing') return;
    this.enterHangar();
  }

  private enterHangar(): void {
    this.gameState = 'hangar';
    if (document.pointerLockElement) document.exitPointerLock();
    this.clearProjectilesAndFx();
    for (const visual of this.enemyVisuals.values()) visual.root.visible = false;
    this.endless = null;
    this.endlessSelected = false;
    this.mission = null;
    this.missionDef = getMission(this.progress.selected);
    this.build = sanitizeOwnedBuild(this.build, this.progress);
    this.setMap(this.missionDef.map, this.missionDef.theme);
    this.resetProps();
    const spawn = getMap(this.missionDef.map).spawn;
    this.mech = createMechState(spawn.x, spawn.z);
    this.aimYaw = spawn.yaw;
    this.aimPitch = 0.22;
    this.input.setAim(spawn.yaw, 0.22);
    this.hangarSpin = 0.65;
    this.elapsed = 0;
    this.hurtTimer = 0;
    this.hurtEl.style.opacity = '0';
    this.updateMissionTexts();
    this.hangarUi.show(this.build, this.progress, this.missionDef.id);
    this.hudEl.classList.add('hidden');
    this.hintEl.classList.add('hidden');
    this.resultEl.classList.add('hidden');
    this.applyBuildToRig();
    this.lastTime = performance.now();
  }

  private startMission(): void {
    if (this.gameState !== 'hangar') return;
    if (this.endlessSelected) {
      this.startEndless();
      return;
    }
    const def = this.missionDef;
    this.build = sanitizeOwnedBuild(this.build, this.progress);
    saveBuild(this.build);
    this.setMap(def.map, def.theme);
    this.resetProps();
    this.clearProjectilesAndFx();
    this.endless = null;
    this.mission = null;
    this.refreshModStats();
    this.combat = createCombatState(this.build, activeModules(this.progress));
    const spawn = getMap(def.map).spawn;
    this.mech = createMechState(spawn.x, spawn.z);
    this.applyBuildToRig();
    this.setupMission(def);
    this.updateMissionTexts();
    this.aimYaw = spawn.yaw;
    this.aimPitch = 0.22;
    this.input.setAim(spawn.yaw, 0.22);
    this.camPos.set(0, 0, 0);
    this.camReady = false;
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.missionTime = 0;
    this.lookGrace = 0;
    this.dodgePending = false;
    this.hurtTimer = 0;
    this.noDamageTimer = 0;
    this.hurtEl.style.opacity = '0';
    this.hangarUi.hide();
    this.resultEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
    this.gameState = 'playing';
  }

  /** Deploy into the endless survival sortie: fresh random arena, wave 1 incoming shortly. */
  private startEndless(): void {
    this.build = sanitizeOwnedBuild(this.build, this.progress);
    saveBuild(this.build);
    const seed = (((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
    const run = createEndlessRun(seed);
    const map = run.map;
    this.endless = run.state;
    this.endlessSelected = false;
    this.mission = null;
    this.missionDef = makeEndlessDef(map);
    this.setMap(map, map.theme);
    this.resetProps();
    this.clearProjectilesAndFx();
    this.refreshModStats();
    this.combat = createCombatState(this.build, activeModules(this.progress));
    const spawn = map.spawn;
    this.mech = createMechState(spawn.x, spawn.z);
    this.applyBuildToRig();
    this.clearEnemyVisuals();
    this.enemies = [];
    this.ai = { shots: [], nextShotId: 1, engageDelay: 0.8 };
    this.aimYaw = spawn.yaw;
    this.aimPitch = 0.22;
    this.input.setAim(spawn.yaw, 0.22);
    this.camPos.set(0, 0, 0);
    this.camReady = false;
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.missionTime = 0;
    this.lookGrace = 0;
    this.dodgePending = false;
    this.hurtTimer = 0;
    this.noDamageTimer = 0;
    this.hurtEl.style.opacity = '0';
    this.hintMissionEl.textContent = 'MISSION: ENDLESS SURVIVAL — SURVIVE THE RANDOM SORTIE';
    this.hud.setMission({ code: 'ENDLESS', name: 'POLYGON SURVIVAL', objective: 'SURVIVE THE ENDLESS SORTIE' });
    this.hangarUi.hide();
    this.resultEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
    this.gameState = 'playing';
    this.hud.announce(`SORTIE // ${map.name}`);
  }

  private handleEndlessEvents(events: EndlessEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'spawn') {
        for (const e of ev.enemies) {
          this.addEnemyVisual(e);
          this.effects.addSpark({ x: e.x, y: e.y + e.height * 0.55, z: e.z }, 0x7fe6ff, 1.4);
        }
        this.hud.announce(`WAVE ${ev.wave} INBOUND`);
      } else {
        // Wave cleared: small field repair + energy refill, credits banked for the end of the run.
        this.combat.ap = Math.min(this.combat.maxAp, this.combat.ap + this.combat.maxAp * 0.1);
        this.mech.energy = this.stats.energyMax;
        this.popups.spawn(`+${ev.credits} CR`, this.mech.x, this.mech.y + 4.6, this.mech.z, this.camera, 'dmg');
        this.hud.announce(`WAVE ${ev.wave} CLEARED · +${ev.credits} CR`);
      }
    }
  }

  private handleMissionEvents(events: MissionEvent[], silent = false): void {
    for (const ev of events) {
      if (ev.type === 'spawn') {
        for (const e of ev.enemies) {
          this.addEnemyVisual(e);
          if (!silent) {
            this.effects.addSpark({ x: e.x, y: e.y + e.height * 0.55, z: e.z }, 0x7fe6ff, 1.4);
          }
        }
        if (!silent && ev.waveIndex > 0) this.hud.announce(`WAVE ${ev.waveIndex + 1} INBOUND`);
      } else if (ev.type === 'victory') {
        this.finish('victory');
      } else if (ev.type === 'defeat') {
        this.finish('defeat', 'time');
      }
    }
  }

  // -------------------------------------------------------------------------
  // Frame loop
  // -------------------------------------------------------------------------

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);

    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    this.frameDt = dt;

    if (this.gameState === 'hangar') {
      this.frameHangar(dt);
      return;
    }

    const ctrl = this.input.sample(dt);
    this.aimYaw = ctrl.aimYaw;
    this.aimPitch = ctrl.aimPitch;
    let lockPending = ctrl.lockPressed;
    if (ctrl.boostPressed) this.dodgePending = true;

    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 8) {
      const m = this.mech;
      if (this.gameState === 'playing') {
        // Lock-on tracking: always steer toward the locked target; deliberate aiming
        // (mouse / arrows / right stick) gets a short grace window, after which tracking resumes.
        if (ctrl.lookActive) this.lookGrace = 0.4;
        else this.lookGrace = Math.max(0, this.lookGrace - FIXED_DT);
        if (this.combat.lockId != null && this.lookGrace <= 0) {
          const tgt = this.enemies.find((e) => e.id === this.combat.lockId && e.alive);
          if (tgt) {
            const c = enemyCenter(tgt);
            const desired = Math.atan2(-(c.x - m.x), -(c.z - m.z));
            const diff = wrapAngle(desired - this.aimYaw);
            this.aimYaw = wrapAngle(this.aimYaw + diff * Math.min(1, 9 * FIXED_DT));
          }
        }

        const stepEv = stepMech(
          m,
          {
            moveX: ctrl.moveX,
            moveZ: ctrl.moveZ,
            aimYaw: this.aimYaw,
            jump: ctrl.jump,
            boost: ctrl.boost,
            dodge: this.dodgePending,
          },
          this.stats,
          FIXED_DT,
        );
        this.dodgePending = false;
        if (stepEv.dodged) {
          // Dash burst: bright kick sparks at the mech's back and a short speed streak.
          const bx = m.x - m.dodgeDirX * 1.1;
          const bz = m.z - m.dodgeDirZ * 1.1;
          this.effects.addSpark({ x: bx, y: m.y + 1.6, z: bz }, 0xbfeaff, 1.0);
          this.effects.addSpark({ x: bx, y: m.y + 0.3, z: bz }, 0xffb347, 0.65);
          this.effects.addTracer(
            { x: bx - m.dodgeDirX * 0.8, y: m.y + 1.6, z: bz - m.dodgeDirZ * 0.8 },
            { x: bx + m.dodgeDirX * 2.6, y: m.y + 1.6, z: bz + m.dodgeDirZ * 2.6 },
            0x9be8ff,
          );
        }
        collideArena(m, this.colliders, this.stats.radius, this.arenaHalf);
        this.updateCamera(FIXED_DT);

        const ctx: CombatContext = {
          mechX: m.x,
          mechY: m.y,
          mechZ: m.z,
          mechYaw: m.yaw,
          aimYaw: this.aimYaw,
          camX: this.camera.position.x,
          camY: this.camera.position.y,
          camZ: this.camera.position.z,
          camDirX: this.camDir.x,
          camDirY: this.camDir.y,
          camDirZ: this.camDir.z,
          fire: ctrl.fire,
          missiles: ctrl.missiles,
          blade: ctrl.blade,
          lockPressed: lockPending,
          boxes: this.solidBoxes,
        };
        lockPending = false;
        const events = stepCombat(this.combat, ctx, this.enemies, FIXED_DT);
        if (events.length > 0) this.handleCombatEvents(events);

        const firing = ctrl.fire || ctrl.missiles || ctrl.blade;
        const aiEvents = stepAi(
          this.ai,
          this.enemies,
          m,
          this.combat,
          firing,
          this.colliders,
          this.solidBoxes,
          FIXED_DT,
          this.arenaHalf,
        );
        if (aiEvents.length > 0) this.handleAiEvents(aiEvents);

        this.elapsed += FIXED_DT;
        if (this.gameState === 'playing') {
          this.missionTime += FIXED_DT;
          if (this.endless) {
            const endlessEvents = stepEndless(this.endless, this.enemies, FIXED_DT, m);
            if (endlessEvents.length > 0) this.handleEndlessEvents(endlessEvents);
          } else if (this.mission) {
            const missionEvents = stepMission(this.mission, this.enemies, FIXED_DT, m);
            if (missionEvents.length > 0) this.handleMissionEvents(missionEvents);
          }
          // Nano-repair module: slowly restores AP once out of combat.
          if (this.modFx.apRegen > 0) {
            this.noDamageTimer += FIXED_DT;
            this.combat.ap = stepModuleRepair(
              this.combat.ap,
              this.combat.maxAp,
              this.modFx.apRegen,
              FIXED_DT,
              this.noDamageTimer >= this.modFx.repairDelay,
            );
          }
          if (this.pendingPropBlasts.length > 0 && this.gameState === 'playing') {
            const blasts = this.pendingPropBlasts.splice(0);
            for (const b of blasts) this.applyPropBlast(b.x, b.y, b.z, b.radius, b.damage);
          }
        }
      } else {
        this.updateCamera(FIXED_DT);
      }
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === 8) this.accumulator = 0;
    this.input.setAim(this.aimYaw, this.aimPitch);

    this.updateVisuals(ctrl);
    this.ps1.render(this.scene, this.camera);
  };

  /** Hangar turntable: close 3/4 camera on the mech, slow spin, no gameplay simulation. */
  private frameHangar(dt: number): void {
    this.hangarSpin += dt * 0.5;
    this.elapsed += dt;
    const cx = this.mech.x + 4.6;
    const cy = 3.15;
    const cz = this.mech.z - 6.0;
    this.camera.position.set(cx, cy, cz);
    this.camPos.set(cx, cy, cz);
    this.tmpLook.set(this.mech.x, 2.35, this.mech.z);
    this.camera.lookAt(this.tmpLook);

    this.rig.root.position.set(this.mech.x, 0, this.mech.z);
    this.rig.root.rotation.y = this.hangarSpin;
    this.rig.root.scale.setScalar(1);
    poseMech(this.rig, {
      speed: 0,
      boosting: false,
      grounded: true,
      bobPhase: 0,
      throttle: 0,
      time: this.elapsed,
      landSquash: 0,
      yawVel: 0,
    });
    this.bladeGroup.visible = false;
    this.weather.update(dt, this.camera.position, this.elapsed);
    this.effects.update(dt);
    this.ps1.render(this.scene, this.camera);
  }

  private updateCamera(dt: number): void {
    const m = this.mech;

    // Third-person orbit camera driven by aim yaw/pitch, shifted to the mech's right shoulder
    // (over-the-shoulder) so the hull does not cover the crosshair when aiming free.
    const tx = m.x;
    const ty = m.y + 2.8;
    const tz = m.z;
    const dist = 9.0;
    const side = 2.8;
    const cp = Math.cos(this.aimPitch);
    const sp = Math.sin(this.aimPitch);
    const rightX = Math.cos(this.aimYaw);
    const rightZ = -Math.sin(this.aimYaw);
    const desiredX = tx + Math.sin(this.aimYaw) * dist * cp + rightX * side;
    // Camera dips with the landing impact and lags slightly behind heavy movement.
    const desiredY = Math.max(0.8, ty + 1.0 + dist * sp - m.landSquash * 0.8);
    const desiredZ = tz + Math.cos(this.aimYaw) * dist * cp + rightZ * side;

    // Occlusion: pull the camera in front of any wall, building, pillar or overhead slab that
    // sits between the mech and the desired camera spot (tunnels, corners, backing into walls).
    // Pivot sits at the mech's upper torso so it stays under low roofs, gates and pipes.
    this.camPivot.set(tx + rightX * side * 0.45, m.y + 2.1, tz + rightZ * side * 0.45);
    this.camWanted.set(desiredX, desiredY, desiredZ);
    const view = resolveCamera(this.camPivot, this.camWanted, this.camBlockers);

    if (!this.camReady) {
      this.camPos.set(view.x, view.y, view.z);
      this.camDist = view.dist;
      this.camReady = true;
    }
    // Snap in quickly when the view gets blocked; ease back out gently when it clears.
    const pullingIn = view.dist < this.camDist - 1e-3;
    const k = 1 - Math.exp(-(pullingIn ? 48 : 10) * dt);
    this.camPos.x += (view.x - this.camPos.x) * k;
    this.camPos.y += (view.y - this.camPos.y) * k;
    this.camPos.z += (view.z - this.camPos.z) * k;
    if (view.blocked) {
      // Hard guarantee: never leave the camera behind geometry, even for a single frame.
      const ox = this.camPos.x - this.camPivot.x;
      const oy = this.camPos.y - this.camPivot.y;
      const oz = this.camPos.z - this.camPivot.z;
      const cur = Math.hypot(ox, oy, oz);
      if (cur > view.dist && cur > 1e-4) {
        const sc = view.dist / cur;
        this.camPos.set(this.camPivot.x + ox * sc, this.camPivot.y + oy * sc, this.camPivot.z + oz * sc);
      }
    }
    this.camDist = view.dist;
    this.camera.position.copy(this.camPos);
    if (this.hurtTimer > 0) {
      // Camera shake when taking damage.
      const sh = this.hurtTimer * 0.55;
      this.camera.position.x += (Math.random() - 0.5) * sh;
      this.camera.position.y += (Math.random() - 0.5) * sh;
      this.camera.position.z += (Math.random() - 0.5) * sh;
    }

    this.fwd.set(-Math.sin(this.aimYaw), 0, -Math.cos(this.aimYaw));
    // Look along a parallel line shifted by the same side offset, so the camera faces exactly
    // where the mech is aiming while the hull sits left of the crosshair.
    this.tmpLook.set(tx + this.fwd.x * 7 + rightX * side, ty, tz + this.fwd.z * 7 + rightZ * side);
    this.camera.lookAt(this.tmpLook);
    // Subtle roll into turns, proportional to angular velocity.
    this.camera.rotateZ(Math.max(-0.035, Math.min(0.035, -m.yawVel * 0.012)));
    this.camera.getWorldDirection(this.camDir);
  }

  private finish(kind: 'victory' | 'defeat', reason: 'killed' | 'time' = 'killed'): void {
    if (this.gameState !== 'playing') return;
    this.gameState = kind;
    if (document.pointerLockElement) document.exitPointerLock();
    const def = this.missionDef;
    const title = getEl('result-title');
    const sub = getEl('result-sub');
    const missionEl = getEl('result-mission');
    const rankRow = getEl('result-rank-row');
    const rankEl = getEl('result-rank');
    const creditsEl = getEl('result-credits');
    const unlockEl = getEl('result-unlock');

    this.resultEl.classList.remove('hidden');
    this.resultEl.classList.toggle('defeat', kind === 'defeat');
    missionEl.textContent = `${def.code} // ${def.name} — ${def.brief}`;
    const t = this.missionTime;
    const outcomeText =
      kind === 'victory' ? 'MISSION COMPLETE' : reason === 'time' ? 'TIME EXPIRED' : 'SIGNAL LOST';
    sub.textContent = `${outcomeText} · TIME ${formatTime(t)} · AP ${Math.round(this.combat.ap)}/${this.combat.maxAp} · KILLS ${this.combat.kills}`;
    unlockEl.textContent = '';

    if (this.endless) {
      // Endless sortie ended (the mech was destroyed): bank cleared-wave credits and record the best run.
      const run = this.endless;
      this.endless = null;
      const prevBest = this.progress.endlessBest;
      const outcome = recordEndlessRun(this.progress, {
        wave: run.wave,
        cleared: run.clearedWaves,
        time: run.totalTime,
        credits: run.credits,
      });
      this.progress = selectMissionInProgress(outcome.progress, this.progress.selected);
      saveProgress(this.progress);
      title.textContent = 'SIGNAL LOST';
      missionEl.textContent = `ENDLESS // POLYGON SURVIVAL — ${run.map.name}`;
      sub.textContent = `SORTIE OVER · WAVES CLEARED ${run.clearedWaves} · TIME ${formatTime(run.totalTime)} · KILLS ${this.combat.kills}`;
      rankRow.classList.add('hidden');
      creditsEl.textContent = `+${creditText(outcome.earned)} CR`;
      unlockEl.textContent = outcome.isBest ? `NEW BEST: WAVE ${run.clearedWaves}` : `BEST: WAVE ${prevBest?.wave ?? 0}`;
      return;
    }

    if (kind === 'victory') {
      title.textContent = 'AREA SECURED';
      const apFrac = this.combat.maxAp > 0 ? this.combat.ap / this.combat.maxAp : 0;
      const rank = rateMission(def, { time: t, apFrac });
      const outcome = recordVictory(this.progress, def, { rank, time: t, creditMul: this.modFx.creditMul });
      // Jump the hangar selection to the newly unlocked mission (or keep the current one).
      this.progress = selectMissionInProgress(outcome.progress, outcome.unlocked ?? def.id);
      saveProgress(this.progress);
      rankRow.classList.remove('hidden');
      rankEl.textContent = rank;
      rankEl.dataset.rank = rank;
      creditsEl.textContent = `+${creditText(outcome.credits)} CR`;
      if (outcome.unlocked) {
        const next = getMission(outcome.unlocked);
        unlockEl.textContent = `NEW MISSION UNLOCKED: ${next.code} // ${next.name}`;
      } else if (outcome.newBest) {
        unlockEl.textContent = 'NEW BEST RECORD';
      }
    } else {
      title.textContent = reason === 'time' ? 'TIME EXPIRED' : 'MECH DESTROYED';
      rankRow.classList.add('hidden');
      creditsEl.textContent = '';
    }
  }

  private handleCombatEvents(events: CombatEvent[]): void {
    const tracerColor = this.combat.loadout.rifle.tracerColor;
    for (const ev of events) {
      switch (ev.type) {
        case 'shot':
          this.effects.addTracer(ev.origin, ev.end, tracerColor);
          this.effects.addSpark(ev.origin, tracerColor, 0.4);
          if (!ev.hit) this.effects.addSpark(ev.end, tracerColor, 0.28);
          // Shots that did not hit a hostile may have struck a destructible crate.
          if (!ev.hit) {
            const propHit = segmentHitProp(this.destructibles, ev.origin.x, ev.origin.y, ev.origin.z, ev.end.x, ev.end.y, ev.end.z);
            if (propHit) {
              this.effects.addSpark(ev.end, 0xffe08a, 0.5);
              this.applyPropBlast(ev.end.x, ev.end.y, ev.end.z, 1.2, this.combat.loadout.rifle.damage);
            }
          }
          break;
        case 'damage': {
          this.enemyFlash.set(ev.enemyId, 0.12);
          this.effects.addSpark({ x: ev.x, y: ev.y, z: ev.z }, ev.killed ? 0xff7a3c : 0xffe08a, ev.killed ? 0.9 : 0.45);
          this.popups.spawn(`-${ev.amount}`, ev.x, ev.y + 0.6, ev.z, this.camera, ev.killed ? 'kill' : 'dmg');
          break;
        }
        case 'explosion':
          this.effects.addExplosion(ev, ev.radius);
          addScorch(this.world, ev.x, ev.z, Math.min(3.4, ev.radius * 0.6));
          this.applyPropBlast(ev.x, ev.y, ev.z, ev.radius + 0.6, this.combat.loadout.missile.damage);
          break;
        case 'respawn': {
          const e = this.enemies.find((en) => en.id === ev.enemyId);
          if (e) {
            const c = enemyCenter(e);
            this.effects.addSpark(c, 0x7fe6ff, 1.3);
          }
          break;
        }
        case 'missile':
        case 'blade':
        case 'reload':
          break;
      }
    }
  }

  private handleAiEvents(events: AiEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'alert':
          this.effects.addSpark({ x: ev.x, y: ev.y, z: ev.z }, 0xffb347, 0.6);
          break;
        case 'enemyWindup': {
          const src = this.enemies.find((en) => en.id === ev.id);
          if (src && src.kind === 'sniper') {
            // Marksman charge-up: bright cyan tell so the player can break line of sight.
            this.effects.addSpark({ x: ev.x, y: ev.y, z: ev.z }, 0x7fe6ff, 1.3);
            this.popups.spawn('CHARGE', ev.x, ev.y + 0.8, ev.z, this.camera, 'warn');
          } else {
            this.effects.addSpark({ x: ev.x, y: ev.y, z: ev.z }, 0xffb347, 1.1);
          }
          break;
        }
        case 'enemyFire':
          this.effects.addSpark(
            { x: ev.x, y: ev.y, z: ev.z },
            ev.shotKind === 'rocket' ? 0xff8a3c : ev.shotKind === 'rail' ? 0x7fe6ff : 0xffe08a,
            ev.shotKind === 'rocket' ? 0.6 : ev.shotKind === 'rail' ? 1.0 : 0.35,
          );
          break;
        case 'bossPhase': {
          const who = this.enemies.find((en) => en.id === ev.id);
          const titan = who?.kind === 'titan';
          this.effects.addExplosion({ x: ev.x, y: ev.y, z: ev.z }, titan ? 6.2 : 4.2);
          this.enemyFlash.set(ev.id, 0.3);
          this.popups.spawn(`PHASE ${ev.phase}`, ev.x, ev.y + (titan ? 4.2 : 2.6), ev.z, this.camera, 'warn');
          const tag = ev.phase === 2 ? (titan ? 'BARRAGE' : 'ASSAULT') : 'OVERDRIVE';
          this.hud.announce(`${who?.name ?? 'ACE'} — PHASE ${ev.phase} // ${tag}`);
          break;
        }
        case 'summon': {
          // The COLOSSUS calls escorts: spawn them next to the boss with fresh, non-colliding ids.
          let id = this.mission ? this.mission.nextEnemyId : 1;
          for (const en of this.enemies) id = Math.max(id, en.id + 1);
          if (this.mission) this.mission.nextEnemyId = id + 1;
          const add = createEnemy(ev.kind, id, ev.x, ev.z, [{ x: ev.x, z: ev.z }]);
          add.yaw = Math.atan2(-(this.mech.x - ev.x), -(this.mech.z - ev.z));
          this.enemies.push(add);
          this.addEnemyVisual(add);
          this.effects.addSpark({ x: ev.x, y: add.y + 1.8, z: ev.z }, 0xffb347, 1.3);
          break;
        }
        case 'enemySwing':
          if (ev.hit) {
            this.effects.addSpark({ x: this.mech.x, y: this.mech.y + 2.5, z: this.mech.z }, 0xff6a3a, 1.2);
          }
          break;
        case 'enemyDodge': {
          // Boost-dodge tell: kick sparks behind the unit and a short streak along the burst direction.
          this.effects.addSpark({ x: ev.x - ev.dirX * 1.3, y: ev.y, z: ev.z - ev.dirZ * 1.3 }, 0xbfeaff, 1.0);
          this.effects.addSpark({ x: ev.x, y: ev.y, z: ev.z }, 0xffb347, 0.6);
          this.effects.addTracer(
            { x: ev.x - ev.dirX * 1.6, y: ev.y, z: ev.z - ev.dirZ * 1.6 },
            { x: ev.x + ev.dirX * 1.4, y: ev.y, z: ev.z + ev.dirZ * 1.4 },
            0x9be8ff,
          );
          break;
        }
        case 'explosion':
          this.effects.addExplosion(ev, ev.radius);
          addScorch(this.world, ev.x, ev.z, Math.min(4.2, ev.radius * 0.55));
          // Enemy rockets and the COLOSSUS stomp shatter crates and can trigger chain reactions.
          this.applyPropBlast(ev.x, ev.y, ev.z, ev.radius + 0.5, Math.max(90, ev.radius * 26));
          break;
        case 'playerHit':
          this.hurtTimer = 0.35;
          this.noDamageTimer = 0;
          this.effects.addSpark({ x: ev.x, y: ev.y, z: ev.z }, 0xff5a3a, 0.6);
          this.popups.spawn(`-${ev.amount}`, this.mech.x, this.mech.y + 4.4, this.mech.z, this.camera, 'hurt');
          if (ev.killed) this.finish('defeat');
          break;
      }
    }
  }

  private updateVisuals(ctrl: ControlState): void {
    const m = this.mech;
    const dt = Math.min(this.frameDt, 0.1);
    const b = this.combat;
    const loadout = b.loadout;

    this.rig.root.position.set(m.x, m.y, m.z);
    this.rig.root.rotation.y = m.yaw;
    poseMech(this.rig, {
      speed: m.speed,
      boosting: m.boosting || m.dodgeTimer > 0,
      grounded: m.grounded,
      bobPhase: m.bobPhase,
      throttle: ctrl.moveZ,
      time: this.elapsed,
      landSquash: m.landSquash,
      yawVel: m.yawVel,
    });

    // Blade swipe.
    if (b.bladeSwing > 0) {
      const t = 1 - b.bladeSwing / loadout.blade.swingTime;
      this.bladeGroup.visible = true;
      this.bladeGroup.rotation.y = 0.15 + t * 1.5;
      (this.bladeRing.material as THREE.MeshBasicMaterial).opacity = 0.18 + 0.65 * Math.sin(Math.min(1, t) * Math.PI);
    } else {
      this.bladeGroup.visible = false;
    }

    // Enemy visuals: mech rigs animate, props (turrets / generators) track state directly.
    for (const e of this.enemies) {
      const visual = this.enemyVisuals.get(e.id);
      if (!visual) continue;
      visual.root.visible = e.alive;
      if (!e.alive) continue;
      const nf = Math.max(0, (this.enemyFlash.get(e.id) ?? 0) - dt);
      this.enemyFlash.set(e.id, nf);
      if (visual.rig) {
        // Melee telegraph: the rig shudders while winding up.
        const windup = e.bladeWindup > 0 ? 1 + 0.07 * Math.sin(this.elapsed * 46) : 1;
        visual.root.position.set(e.x, e.y, e.z);
        visual.root.rotation.y = e.yaw;
        visual.root.scale.setScalar(visual.baseScale * (1 + nf * 1.1) * windup);
        const sp = Math.hypot(e.vx, e.vz);
        poseMech(visual.rig, {
          speed: sp,
          boosting:
            (e.kind === 'rusher' && (e.bladeLunge > 0 || sp > 11)) ||
            (e.kind === 'boss' && e.bossPhase >= 2) ||
            e.evadeTimer > 0,
          grounded: true,
          bobPhase: e.bobPhase,
          throttle: sp > 0.5 ? 1 : 0,
          time: this.elapsed + e.id * 1.7,
          landSquash: 0,
          yawVel: 0,
        });
      } else {
        visual.root.position.set(e.x, e.y + (e.kind === 'drone' ? e.height * 0.55 : 0), e.z);
        visual.root.rotation.y = visual.head ? 0 : e.yaw;
        if (visual.head) visual.head.rotation.y = e.yaw;
        if (visual.coreMat) {
          // Reactor core / sensor eye fades from amber to ember red as its hull takes damage.
          const frac = Math.max(0, Math.min(1, e.ap / e.maxAp));
          visual.coreMat.color.setRGB(0.35 + 0.65 * frac, 0.12 + 0.55 * frac, 0.08 + 0.22 * frac);
        }
        if (visual.rotors) {
          for (const r of visual.rotors) r.rotation.y = this.elapsed * 28;
        }
        visual.root.scale.setScalar(nf > 0 ? 1 + nf * 0.5 : 1);
      }
    }

    // Player missile meshes.
    for (const ms of b.missiles) {
      let mesh = this.missileMeshes.get(ms.id);
      if (!mesh) {
        mesh = createRocketMesh(0xd8dde6, 0xff5a3c, 0xffb347);
        mesh.scale.setScalar(loadout.missile.id === 'swarm' ? 0.7 : loadout.missile.id === 'siege' ? 1.3 : 1);
        this.scene.add(mesh);
        this.missileMeshes.set(ms.id, mesh);
      }
      mesh.position.set(ms.x, ms.y, ms.z);
      const sp = Math.hypot(ms.vx, ms.vy, ms.vz) || 1;
      this.tmpV.set(ms.vx / sp, ms.vy / sp, ms.vz / sp);
      mesh.quaternion.setFromUnitVectors(MISSILE_FORWARD, this.tmpV);
    }
    for (const [id, mesh] of this.missileMeshes) {
      if (!b.missiles.some((ms) => ms.id === id)) {
        this.scene.remove(mesh);
        this.missileMeshes.delete(id);
      }
    }

    // Enemy projectile meshes (bolts, homing rockets and sniper rail slugs).
    for (const s of this.ai.shots) {
      let mesh = this.shotMeshes.get(s.id);
      if (!mesh) {
        mesh =
          s.kind === 'rocket'
            ? createRocketMesh(0xff5a3c, 0xffe08a, 0xffe6a0)
            : s.kind === 'rail'
              ? new THREE.Mesh(this.railGeo, this.railMat)
              : new THREE.Mesh(this.boltGeo, this.boltMat);
        this.scene.add(mesh);
        this.shotMeshes.set(s.id, mesh);
      }
      mesh.position.set(s.x, s.y, s.z);
      const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
      this.tmpV.set(s.vx / sp, s.vy / sp, s.vz / sp);
      mesh.quaternion.setFromUnitVectors(MISSILE_FORWARD, this.tmpV);
      if (s.kind === 'bolt') mesh.scale.setScalar(Math.min(1.5, 0.9 + sp * 0.008));
    }
    for (const [id, mesh] of this.shotMeshes) {
      if (!this.ai.shots.some((s) => s.id === id)) {
        this.scene.remove(mesh);
        this.shotMeshes.delete(id);
      }
    }

    this.weather.update(dt, this.camera.position, this.elapsed);
    this.effects.update(dt);

    // Hurt vignette fade.
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.hurtEl.style.opacity = String(Math.min(1, this.hurtTimer / 0.35));

    // HUD.
    this.hud.update({
      ap: b.ap,
      apMax: b.maxAp,
      energy: m.energy,
      energyMax: this.stats.energyMax,
      speed: m.speed,
      altitude: m.y,
      boosting: m.boosting,
      dodging: m.dodgeTimer > 0,
      grounded: m.grounded,
    });
    this.hud.updateWeapons({
      rifleAmmo: b.rifleAmmo,
      rifleMag: loadout.rifle.mag,
      rifleReloading: b.rifleReload > 0,
      missileAmmo: b.missileAmmo,
      missileMag: loadout.missile.mag,
      missileReloading: b.missileReload > 0,
      bladeCooldown: b.bladeCooldown,
      bladeCooldownMax: loadout.blade.cooldown,
      rifleName: loadout.rifle.name,
      missileName: loadout.missile.name,
      bladeName: loadout.blade.name,
    });
    if (this.endless) {
      const run = this.endless;
      const alive = this.enemies.filter((e) => e.alive).length;
      const hostiles = run.waveActive
        ? `WAVE ${run.wave} · HOSTILES ${alive}`
        : run.wave === 0
          ? 'HOSTILES INBOUND'
          : `WAVE ${run.wave} CLEARED · NEXT IN ${Math.max(1, Math.ceil(run.intermission))}`;
      this.hud.updateMission({
        timer: formatTime(run.totalTime),
        timerLabel: 'TIME',
        urgent: false,
        hostiles,
        clear: false,
      });
    } else if (this.mission) {
      const timer = missionTimerInfo(this.mission);
      const hostiles = missionHostileInfo(this.mission, this.enemies);
      this.hud.updateMission({
        timer: timer.text,
        timerLabel: timer.label,
        urgent: timer.urgent,
        hostiles: hostiles.text,
        clear: hostiles.clear,
      });
    }
    this.hud.setHit(b.hitMarker > 0);

    let lock: HudLock = { visible: false, xPct: 50, yPct: 50, ap: 0, apMax: 1, dist: 0, label: '' };
    if (b.lockId != null) {
      const e = this.enemies.find((en) => en.id === b.lockId && en.alive);
      if (e) {
        const c = enemyCenter(e);
        this.tmpV.set(c.x, c.y, c.z).project(this.camera);
        if (this.tmpV.z < 1) {
          lock = {
            visible: true,
            xPct: (this.tmpV.x * 0.5 + 0.5) * 100,
            yPct: (-this.tmpV.y * 0.5 + 0.5) * 100,
            ap: e.ap,
            apMax: e.maxAp,
            dist: Math.hypot(c.x - m.x, c.z - m.z),
            label: `${e.name}-${String(e.id).padStart(2, '0')}`,
          };
        }
      }
    }
    this.hud.setLock(lock);
    this.hud.setLocked(ctrl.pointerLocked, ctrl.gamepad);

    // Tactical minimap: player arrow, aim line, hostile blips and the lock-on ring.
    this.minimap.update({ x: m.x, z: m.z, yaw: m.yaw, aimYaw: this.aimYaw }, this.enemies, b.lockId);
  }
}

const game = new Game();
// Debug handle for automated checks from the console / browser tooling.
(window as unknown as { __game: Game }).__game = game;
