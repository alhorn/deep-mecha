export interface HudData {
  ap: number;
  apMax: number;
  energy: number;
  energyMax: number;
  speed: number;
  altitude: number;
  boosting: boolean;
  /** True during a quick-dodge dash impulse. */
  dodging?: boolean;
  grounded: boolean;
}

export interface HudWeapons {
  rifleAmmo: number;
  rifleMag: number;
  rifleReloading: boolean;
  missileAmmo: number;
  missileMag: number;
  missileReloading: boolean;
  bladeCooldown: number;
  bladeCooldownMax: number;
  rifleName: string;
  missileName: string;
  bladeName: string;
}

export interface HudLock {
  visible: boolean;
  xPct: number;
  yPct: number;
  ap: number;
  apMax: number;
  dist: number;
  label: string;
}

export interface HudMission {
  code: string;
  name: string;
  objective: string;
}

export interface HudMissionStatus {
  timer: string;
  timerLabel: string;
  urgent: boolean;
  hostiles: string;
  clear: boolean;
}

function el(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`missing #${id}`);
  return e;
}

export class Hud {
  private readonly apFill = el('ap-fill');
  private readonly apVal = el('ap-val');
  private readonly energyFill = el('energy-fill');
  private readonly energyVal = el('energy-val');
  private readonly speedEl = el('speed');
  private readonly altEl = el('alt');
  private readonly stateEl = el('state-chip');
  private readonly hostilesEl = el('hostiles');
  private readonly hint = el('lock-hint');
  private readonly crosshair = el('crosshair');

  private readonly wRifle = el('w-rifle');
  private readonly wRifleName = el('w-rifle-name');
  private readonly wRifleAmmo = el('w-rifle-ammo');
  private readonly wMissile = el('w-missile');
  private readonly wMissileName = el('w-missile-name');
  private readonly wMissileAmmo = el('w-missile-ammo');
  private readonly wBlade = el('w-blade');
  private readonly wBladeName = el('w-blade-name');
  private readonly wBladeState = el('w-blade-state');

  private readonly reticle = el('lock-reticle');
  private readonly targetFill = el('target-ap-fill');
  private readonly targetName = el('target-name');
  private readonly targetDist = el('target-dist');

  private readonly missionCode = el('mission-code');
  private readonly missionName = el('mission-name');
  private readonly missionObjective = el('mission-objective');
  private readonly missionTimer = el('mission-timer');
  private readonly missionAnnounce = el('mission-announce');

  update(d: HudData): void {
    const apPct = Math.max(0, Math.min(1, d.ap / d.apMax)) * 100;
    this.apFill.style.width = `${apPct.toFixed(1)}%`;
    this.apVal.textContent = String(Math.round(d.ap));
    const pct = Math.max(0, Math.min(1, d.energy / d.energyMax)) * 100;
    this.energyFill.style.width = `${pct.toFixed(1)}%`;
    this.energyFill.classList.toggle('low', pct < 25);
    this.energyVal.textContent = String(Math.round(d.energy));
    this.speedEl.textContent = String(Math.round(d.speed * 3.6)).padStart(3, '0');
    this.altEl.textContent = d.altitude.toFixed(1);
    const state = d.dodging ? 'DODGE' : d.boosting ? 'BOOST' : !d.grounded ? 'AIR' : 'GROUND';
    this.stateEl.textContent = state;
    this.stateEl.dataset.state = state;
  }

  updateWeapons(w: HudWeapons): void {
    this.wRifleName.textContent = w.rifleName;
    this.wMissileName.textContent = w.missileName;
    this.wBladeName.textContent = w.bladeName;
    this.wRifleAmmo.textContent = w.rifleReloading ? 'RELOAD' : `${w.rifleAmmo}/${w.rifleMag}`;
    this.wRifle.classList.toggle('reloading', w.rifleReloading);
    this.wRifle.classList.toggle('empty', w.rifleAmmo === 0 && !w.rifleReloading);

    this.wMissileAmmo.textContent = w.missileReloading ? 'RELOAD' : `${w.missileAmmo}/${w.missileMag}`;
    this.wMissile.classList.toggle('reloading', w.missileReloading);
    this.wMissile.classList.toggle('empty', w.missileAmmo === 0 && !w.missileReloading);

    if (w.bladeCooldown > 0) {
      this.wBladeState.textContent = `${w.bladeCooldown.toFixed(1)}s`;
      this.wBlade.classList.add('reloading');
    } else {
      this.wBladeState.textContent = 'READY';
      this.wBlade.classList.remove('reloading');
    }
  }

  setMission(m: HudMission): void {
    this.missionCode.textContent = m.code;
    this.missionName.textContent = m.name;
    this.missionObjective.textContent = m.objective;
    // Drop any wave banner still animating from the previous sortie.
    this.missionAnnounce.classList.remove('show');
    this.missionAnnounce.textContent = '';
  }

  updateMission(s: HudMissionStatus): void {
    this.missionTimer.textContent = s.timer;
    this.missionTimer.dataset.label = s.timerLabel;
    this.missionTimer.classList.toggle('urgent', s.urgent);
    this.hostilesEl.textContent = s.hostiles;
    this.hostilesEl.classList.toggle('clear', s.clear);
  }

  /** Big transient banner under the mission bar (wave inbound, etc.). */
  announce(text: string): void {
    this.missionAnnounce.textContent = text;
    this.missionAnnounce.classList.remove('show');
    void this.missionAnnounce.offsetWidth; // restart the CSS animation
    this.missionAnnounce.classList.add('show');
  }

  setHit(hit: boolean): void {
    this.crosshair.classList.toggle('hit', hit);
  }

  setLock(lock: HudLock): void {
    this.reticle.classList.toggle('hidden', !lock.visible);
    this.crosshair.classList.toggle('locked', lock.visible);
    if (!lock.visible) return;
    this.reticle.style.left = `${lock.xPct.toFixed(2)}%`;
    this.reticle.style.top = `${lock.yPct.toFixed(2)}%`;
    const pct = Math.max(0, Math.min(1, lock.ap / lock.apMax)) * 100;
    this.targetFill.style.width = `${pct.toFixed(1)}%`;
    this.targetName.textContent = lock.label;
    this.targetDist.textContent = `${Math.round(lock.dist)}m`;
  }

  setLocked(locked: boolean, gamepad: boolean): void {
    this.hint.classList.toggle('hidden', locked || gamepad);
  }
}
