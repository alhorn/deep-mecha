import {
  BLADES,
  FRAMES,
  PAINTS,
  RIFLES,
  SHOULDERS,
  getFrameStats,
  resolveLoadout,
} from '../sim/build.ts';
import type { Build } from '../sim/build.ts';
import { getMap } from '../sim/arena.ts';
import { MISSIONS, creditText, isMissionUnlocked } from '../sim/missions.ts';
import type { MissionId, Progress } from '../sim/missions.ts';
import { SHOP_ITEMS, cycleOwnedBuild, isItemOwned } from '../sim/shop.ts';
import type { ShopItemId } from '../sim/shop.ts';

function el(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`missing #${id}`);
  return e;
}

function setText(id: string, text: string): void {
  el(id).textContent = text;
}

export interface HangarCallbacks {
  onChange: (build: Build) => void;
  onDeploy: () => void;
  onSelectMission: (id: MissionId) => void;
  /** Purchase a supply-shop item with credits. */
  onBuy: (id: ShopItemId) => void;
}

/** Hangar overlay: mission select + part selectors on the left, spec sheet on the right, deploy at the bottom. */
export class HangarUI {
  private build: Build;
  private progress: Progress;
  private selectedMission: MissionId;
  private readonly root = el('hangar');
  private readonly cb: HangarCallbacks;
  private readonly missionRows = new Map<MissionId, HTMLButtonElement>();
  private readonly shopRows = new Map<ShopItemId, HTMLButtonElement>();

  constructor(initial: Build, progress: Progress, cb: HangarCallbacks) {
    this.build = initial;
    this.progress = progress;
    this.selectedMission = progress.selected;
    this.cb = cb;

    const wire = (slot: keyof Build, prevId: string, nextId: string): void => {
      el(prevId).addEventListener('click', () => this.cycle(slot, -1));
      el(nextId).addEventListener('click', () => this.cycle(slot, 1));
    };
    wire('frame', 'h-frame-prev', 'h-frame-next');
    wire('right', 'h-right-prev', 'h-right-next');
    wire('blade', 'h-blade-prev', 'h-blade-next');
    wire('shoulder', 'h-shoulder-prev', 'h-shoulder-next');
    wire('paint', 'h-paint-prev', 'h-paint-next');
    el('deploy-btn').addEventListener('click', () => this.cb.onDeploy());

    // Supply shop rows: click to buy (disabled when owned or unaffordable).
    const shopList = el('shop-list');
    for (const item of SHOP_ITEMS) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'shop-row';
      row.dataset.item = item.id;
      const name = document.createElement('span');
      name.className = 'shop-name';
      const cost = document.createElement('span');
      cost.className = 'shop-cost';
      row.appendChild(name);
      row.appendChild(cost);
      row.addEventListener('click', () => {
        if (!row.disabled) this.cb.onBuy(item.id);
      });
      shopList.appendChild(row);
      this.shopRows.set(item.id, row);
    }

    const list = el('mission-list');
    for (const def of MISSIONS) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'mission-row';
      row.dataset.mission = def.id;
      for (const cls of ['mrow-code', 'mrow-name', 'mrow-rank']) {
        const span = document.createElement('span');
        span.className = cls;
        row.appendChild(span);
      }
      row.addEventListener('click', () => {
        if (!row.disabled) this.cb.onSelectMission(def.id);
      });
      list.appendChild(row);
      this.missionRows.set(def.id, row);
    }
    this.render();
  }

  private cycle(slot: keyof Build, dir: 1 | -1): void {
    // Only owned options are cycled; locked shop parts are skipped.
    this.build = cycleOwnedBuild(this.build, slot, dir, this.progress);
    this.render();
    this.cb.onChange(this.build);
  }

  show(build: Build, progress: Progress, missionId: MissionId): void {
    this.build = build;
    this.progress = progress;
    this.selectedMission = missionId;
    this.render();
    this.root.classList.remove('hidden');
    // With nine operations the list scrolls: keep the selected row visible.
    this.missionRows.get(this.selectedMission)?.scrollIntoView?.({ block: 'nearest' });
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  private renderMissions(): void {
    const p = this.progress;
    for (const def of MISSIONS) {
      const row = this.missionRows.get(def.id);
      if (!row) continue;
      const unlocked = isMissionUnlocked(def, p);
      const best = p.best[def.id];
      row.disabled = !unlocked;
      row.classList.toggle('locked', !unlocked);
      row.classList.toggle('active', def.id === this.selectedMission);
      row.title = unlocked ? def.intel : `LOCKED — clear ${def.unlockAfter?.toUpperCase() ?? 'previous mission'} first`;
      const code = row.children[0] as HTMLElement;
      const name = row.children[1] as HTMLElement;
      const rank = row.children[2] as HTMLElement;
      code.textContent = def.code;
      name.textContent = def.name;
      rank.textContent = unlocked ? best?.rank ?? '—' : 'LOCKED';
      rank.dataset.rank = unlocked && best ? best.rank : '';
    }

    setText('credits-val', creditText(p.credits));
    const def = MISSIONS.find((m) => m.id === this.selectedMission) ?? MISSIONS[0];
    const best = p.best[def.id];
    const info = el('mission-info');
    info.replaceChildren();
    const line = document.createElement('span');
    const code = document.createElement('b');
    code.textContent = `${def.code} // ${def.name}`;
    line.appendChild(code);
    line.appendChild(document.createTextNode(` — ${def.brief} · `));
    const reward = document.createElement('span');
    reward.className = 'mi-reward';
    reward.textContent = `REWARD ${creditText(def.reward)} CR`;
    line.appendChild(reward);
    if (best) line.appendChild(document.createTextNode(` · BEST ${best.rank} (${best.time.toFixed(1)}s)`));
    const intel = document.createElement('span');
    intel.className = 'mi-intel';
    const map = getMap(def.map);
    intel.textContent = `AREA: ${map.name} (${map.half * 2}m) — ${def.intel}`;
    info.appendChild(line);
    info.appendChild(intel);
  }

  private render(): void {
    this.renderMissions();
    const b = this.build;
    const f = FRAMES[b.frame];
    const r = RIFLES[b.right];
    const bl = BLADES[b.blade];
    const ms = SHOULDERS[b.shoulder];

    setText('h-frame-code', f.code);
    setText('h-frame-name', f.name);
    setText('h-frame-desc', f.desc);
    setText('h-right-code', r.code);
    setText('h-right-name', r.name);
    setText('h-right-desc', r.desc);
    setText('h-blade-code', bl.code);
    setText('h-blade-name', bl.name);
    setText('h-blade-desc', bl.desc);
    setText('h-shoulder-code', ms.code);
    setText('h-shoulder-name', ms.name);
    setText('h-shoulder-desc', ms.desc);
    const pt = PAINTS[b.paint];
    setText('h-paint-code', pt.code);
    setText('h-paint-name', pt.name);
    setText('h-paint-desc', pt.desc);

    const st = getFrameStats(b.frame);
    const bar = (id: string, pct: number): void => {
      el(id).style.width = `${Math.max(4, Math.min(100, pct)).toFixed(0)}%`;
    };
    bar('s-ap', (f.ap / 3000) * 100);
    bar('s-spd', (st.maxSpeed * 3.6 / 60) * 100);
    bar('s-bst', (st.boostSpeed * 3.6 / 105) * 100);
    bar('s-trn', (st.turnRate / 3.3) * 100);
    setText('v-ap', String(f.ap));
    setText('v-spd', String(Math.round(st.maxSpeed * 3.6)));
    setText('v-bst', String(Math.round(st.boostSpeed * 3.6)));
    setText('v-trn', st.turnRate.toFixed(1));

    const loadout = resolveLoadout(b);
    setText('ws-rifle-tag', loadout.rifle.code);
    setText(
      'ws-rifle-stats',
      `DMG ${loadout.rifle.damage} · ${(1 / loadout.rifle.cooldown).toFixed(1)}/s · MAG ${loadout.rifle.mag} · RNG ${loadout.rifle.range}m`,
    );
    setText('ws-blade-tag', loadout.blade.code);
    setText(
      'ws-blade-stats',
      `DMG ${loadout.blade.damage} · RNG ${loadout.blade.range}m · CD ${loadout.blade.cooldown}s`,
    );
    setText('ws-msl-tag', loadout.missile.code);
    setText(
      'ws-msl-stats',
      `DMG ${loadout.missile.damage} · BLAST ${loadout.missile.blastRadius}m · MAG ${loadout.missile.mag} · CD ${loadout.missile.cooldown}s`,
    );

    // Supply shop: OWNED / price / BUY state for every unlock.
    for (const item of SHOP_ITEMS) {
      const row = this.shopRows.get(item.id);
      if (!row) continue;
      const owned = isItemOwned(this.progress, item.id);
      const affordable = this.progress.credits >= item.cost;
      row.disabled = owned || !affordable;
      row.classList.toggle('owned', owned);
      row.classList.toggle('cant', !owned && !affordable);
      row.title = item.desc;
      const name = row.children[0] as HTMLElement;
      const cost = row.children[1] as HTMLElement;
      name.textContent = item.name;
      cost.textContent = owned ? 'OWNED' : affordable ? `BUY ${creditText(item.cost)}` : `${creditText(item.cost)} CR`;
    }
  }
}
