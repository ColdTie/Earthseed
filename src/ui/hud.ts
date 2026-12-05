import { LINES, type LineId, type Speaker } from '../data/dialogue';
import { LOOK } from '../data/look';
import { TUNING } from '../data/tuning';
import './styles.css';

const SPEAKER_NAME: Record<Speaker, string> = {
  abel: 'Abel',
  gem: 'A voice, from the stone',
  dragon: 'The dragon, in the stone',
  sergeant: 'The sergeant',
  youngSoldier: 'The young soldier',
  mage: 'The mage',
  family: 'Mira',
  narrator: '',
};

export const pct = (share: number): string => `${Math.round(share * 100)}%`;

export interface MenuItem {
  id: string;
  verb: string;
  line: string;
  cost?: number; // share
  enabled: boolean;
  isNew?: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** All the DOM around the scene. Knows nothing about rules: main.ts feeds it text and numbers. */
export class Hud {
  private readonly root: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly costBar: HTMLElement;
  private readonly pctLabel: HTMLElement;
  /** What the last drains cost, summed, shown beside the percentage for a moment. */
  private readonly delta: HTMLElement;
  private deltaSum = 0;
  private deltaTimer = 0;
  /** The top row: strength, turn banner and key help, laid out so they never overlap. */
  private readonly topBar: HTMLElement;
  private readonly strengthBox: HTMLElement;
  private readonly chip: HTMLElement;
  private readonly turnLabel: HTMLElement;
  readonly endTurn: HTMLButtonElement;
  private readonly tip: HTMLElement;
  private voice: HTMLElement | null = null;
  private menu: HTMLElement | null = null;
  private cast: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  onRelease: () => void = () => {};
  onEndTurn: () => void = () => {};
  /** Seconds a line stays before moving on by itself (0 means wait for a click). */
  autoLineScale = 1;

  constructor(root: HTMLElement) {
    this.root = root;
    this.strengthBox = el('div', 'strength');
    const who = el('div', 'who');
    who.append(el('b', '', 'Abel'), el('span', '', 'strength'));
    this.delta = el('span', 'delta');
    this.pctLabel = el('span', 'pct', '100%');
    who.append(this.delta, this.pctLabel);
    const bar = el('div', 'bar');
    this.fill = el('div', 'fill');
    this.costBar = el('div', 'cost');
    const low = el('div', 'low');
    low.style.left = pct(TUNING.body.lowShare);
    low.title = 'Below this line you are close to collapse';
    bar.append(this.fill, this.costBar, low);
    this.chip = el('div', 'chip');
    this.chip.style.display = 'none';
    this.strengthBox.append(who, bar, this.chip);
    this.turnLabel = el('div', 'turn', '');
    this.turnLabel.style.display = 'none';
    this.endTurn = el('button', 'endturn');
    this.endTurn.innerHTML = 'End turn<small>let them come</small>';
    this.endTurn.addEventListener('click', () => this.onEndTurn());
    this.tip = el('div', 'tip');
    this.tip.style.display = 'none';
    const keys = el('div', 'helpkeys');
    keys.innerHTML = 'Q / E rotate · wheel zoom';
    this.topBar = el('div', 'top');
    this.topBar.append(this.strengthBox, this.turnLabel, keys);
    root.append(this.topBar, this.endTurn, this.tip);
    this.setStrength(1, 0);
  }

  // ---------- strength ----------

  setStrength(share: number, previewCost: number): void {
    const s = Math.max(0, Math.min(1, share));
    this.fill.style.width = pct(s);
    const c = Math.max(0, Math.min(s, previewCost));
    this.costBar.style.display = c > 0 ? 'block' : 'none';
    this.costBar.style.left = pct(s - c);
    this.costBar.style.width = pct(c);
    this.pctLabel.textContent = c > 0 ? `${pct(s)} → ${pct(Math.max(0, s - c))}` : pct(s);
    this.strengthBox.classList.toggle('drained', s < TUNING.body.lowShare);
  }

  setShell(on: boolean, canRelease: boolean): void {
    this.chip.style.display = on ? 'flex' : 'none';
    this.chip.innerHTML = '';
    if (!on) return;
    this.chip.append(el('span', 'dot'), el('span', '', `Warded branch: −${pct(TUNING.branch.shellUpkeep / TUNING.body.abelMax)} each turn`));
    if (canRelease) {
      const b = el('button', '', 'Turn it off');
      b.addEventListener('click', () => this.onRelease());
      this.chip.append(b);
    }
  }

  /**
   * Show what a drain cost beside the percentage. Drains that land close together add up in the
   * same spot, so numbers never pile on top of each other or the percentage.
   */
  floatDrain(amountShare: number, kind: string): void {
    this.deltaSum += amountShare;
    this.delta.textContent = `−${pct(this.deltaSum)}`;
    this.delta.className = 'delta';
    void this.delta.offsetWidth; // restart the pop
    // Prefixed, so a reason such as 'cast' never picks up another element's styles.
    this.delta.className = `delta show from-${kind}`;
    clearTimeout(this.deltaTimer);
    this.deltaTimer = window.setTimeout(() => {
      // Fade out in the same colour.
      this.delta.classList.remove('show');
      this.deltaSum = 0;
    }, LOOK.anim.drainShowSeconds * 1000);
  }

  // ---------- turn ----------

  setTurn(text: string | null, enemy = false): void {
    this.turnLabel.style.display = text ? 'block' : 'none';
    this.turnLabel.textContent = text ?? '';
    this.turnLabel.classList.toggle('enemy', enemy);
  }

  setEndTurn(enabled: boolean): void {
    this.endTurn.disabled = !enabled;
  }

  // ---------- tooltip ----------

  showTip(x: number, y: number, text: string | null): void {
    if (!text) {
      this.tip.style.display = 'none';
      return;
    }
    this.tip.style.display = 'block';
    this.tip.style.left = `${x}px`;
    this.tip.style.top = `${y}px`;
    this.tip.textContent = text;
  }

  // ---------- voice ----------

  /** Show a story line. Resolves on a click, or after a reading time. */
  say(id: LineId | string): Promise<void> {
    const line = LINES[id as LineId];
    if (!line) return Promise.resolve();
    this.voice?.remove();
    const v = el('div', `voice ${line.speaker}`);
    v.setAttribute('role', 'button');
    v.dataset.line = id;
    const name = SPEAKER_NAME[line.speaker];
    if (name) v.append(el('div', 'who', name));
    v.append(el('div', 'text', line.text), el('button', 'next', 'click ▸'));
    this.root.append(v);
    this.voice = v;
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      v.addEventListener('click', finish);
      this.advanceLine = finish;
      if (this.autoLineScale > 0) {
        const secs = (LOOK.anim.lineBaseSeconds + line.text.length * LOOK.anim.lineSecondsPerChar) * this.autoLineScale;
        setTimeout(finish, secs * 1000);
      }
    });
  }

  /** Move past the line on screen (Enter or Space). */
  advanceLine: () => void = () => {};

  clearVoice(): void {
    this.voice?.remove();
    this.voice = null;
    this.advanceLine = () => {};
  }

  // ---------- menu ----------

  openMenu(x: number, y: number, title: string, items: MenuItem[], onPick: (id: string) => void, onHover: (id: string | null) => void): void {
    this.closeMenu();
    const m = el('div', 'menu');
    m.style.left = `${Math.max(140, Math.min(innerWidth - 140, x))}px`;
    m.style.top = `${Math.max(150, y)}px`;
    m.append(el('div', 'title', title));
    for (const it of items) {
      const b = el('button');
      b.disabled = !it.enabled;
      b.dataset.action = it.id;
      const verb = el('div', 'verb', it.verb);
      if (it.isNew) verb.append(el('span', 'new', 'new'));
      if (it.cost !== undefined && it.cost > 0) verb.append(el('span', 'cost', `−${pct(it.cost)}`));
      b.append(verb, el('div', 'line', it.line));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onPick(it.id);
      });
      b.addEventListener('mouseenter', () => onHover(it.id));
      b.addEventListener('mouseleave', () => onHover(null));
      m.append(b);
    }
    m.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(m);
    this.menu = m;
  }

  closeMenu(): void {
    this.menu?.remove();
    this.menu = null;
  }

  get menuOpen(): boolean {
    return this.menu !== null;
  }

  // ---------- cast panel ----------

  /**
   * The strength slider. `mark` notes a point on it, such as where a push starts to knock a man out;
   * `ends` names its two ends.
   */
  openCast(
    title: string,
    force: number,
    onForce: (f: number) => void,
    onCast: () => void,
    onCancel: () => void,
    mark?: { at: number; label: string },
    ends: [string, string] = ['gentle', 'hard'],
  ): void {
    this.closeCast();
    const c = el('div', 'cast');
    const head = el('div', 'head');
    head.append(el('b', '', title), el('span', 'cost', ''));
    const line = el('div', 'line', '');
    const slider = el('div', 'slider');
    const input = el('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.value = String(Math.round(force * 100));
    input.setAttribute('aria-label', 'Strength');
    input.addEventListener('input', () => onForce(Number(input.value) / 100));
    const track = el('div', 'track');
    track.append(input);
    if (mark) {
      const tick = el('div', 'mark');
      tick.style.left = `calc(8px + (100% - 16px) * ${mark.at})`;
      tick.append(el('span', '', mark.label));
      track.append(tick);
      slider.classList.add('marked');
    }
    slider.append(el('span', '', ends[0]), track, el('span', '', ends[1]));
    const buttons = el('div', 'buttons');
    const cancel = el('button', '', 'Cancel');
    cancel.addEventListener('click', onCancel);
    const go = el('button', 'go', 'Cast');
    go.addEventListener('click', onCast);
    buttons.append(cancel, go);
    c.append(head, line, slider, buttons);
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(c);
    this.cast = c;
  }

  updateCast(line: string, cost: number, ok: boolean): void {
    if (!this.cast) return;
    this.cast.querySelector('.line')!.textContent = line;
    this.cast.querySelector('.head .cost')!.textContent = `−${pct(cost)} of your strength`;
    (this.cast.querySelector('.go') as HTMLButtonElement).disabled = !ok;
  }

  /**
   * Keep the force slider off the push it previews: if the target or the landing spot sits under
   * the panel at the bottom, move the panel up under the top row instead.
   */
  avoidWithCast(points: { x: number; y: number }[]): void {
    const c = this.cast;
    if (!c) return;
    const pad = 18;
    const w = c.offsetWidth;
    const h = c.offsetHeight;
    const left = (innerWidth - w) / 2 - pad;
    const right = (innerWidth + w) / 2 + pad;
    const topY = this.topBar.getBoundingClientRect().bottom + 12;
    const under = (y0: number, y1: number) => points.some((p) => p.x >= left && p.x <= right && p.y >= y0 && p.y <= y1);
    const hidesBottom = under(innerHeight - LOOK.hud.castBottom - h - pad, innerHeight);
    const hidesTop = under(topY - pad, topY + h + pad);
    const up = hidesBottom && !hidesTop;
    c.classList.toggle('docked-top', up);
    c.style.top = up ? `${topY}px` : '';
  }

  closeCast(): void {
    this.cast?.remove();
    this.cast = null;
  }

  get casting(): boolean {
    return this.cast !== null;
  }

  // ---------- cards ----------

  showCard(opts: { title: string; sub?: string; body?: string[]; stats?: [string, string][]; button: string; alt?: string }): Promise<'main' | 'alt'> {
    this.card?.remove();
    const wrap = el('div', 'card-wrap');
    const c = el('div', 'card');
    c.append(el('h1', '', opts.title));
    if (opts.sub) c.append(el('h2', '', opts.sub));
    for (const p of opts.body ?? []) c.append(el('p', '', p));
    if (opts.stats) {
      const s = el('div', 'stats');
      for (const [k, v] of opts.stats) {
        const d = el('div');
        d.append(el('b', '', v), document.createTextNode(k));
        s.append(d);
      }
      c.append(s);
    }
    const b = el('button', '', opts.button);
    c.append(b);
    let alt: HTMLButtonElement | null = null;
    if (opts.alt) {
      alt = el('button', 'alt', opts.alt);
      c.append(alt);
    }
    wrap.append(c);
    this.root.append(wrap);
    this.card = wrap;
    return new Promise((resolve) => {
      b.addEventListener('click', () => {
        wrap.remove();
        this.card = null;
        resolve('main');
      });
      alt?.addEventListener('click', () => {
        wrap.remove();
        this.card = null;
        resolve('alt');
      });
    });
  }
}
