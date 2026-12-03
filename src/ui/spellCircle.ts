import type { RuneDef, RuneRegistry } from '../data/runes';
import { WARD_TYPES, WARDS } from '../data/wards';
import type { WardType } from '../engine/types';
import { vael } from '../engine/log';
import type { CastPreview } from '../engine/preview';
import { clear, svg } from './dom';
import { layoutRing, RING_SIZE, sigilPath, sigilPoints, type RuneSlot } from './ringLayout';
import type { SpellBuilder } from './spellBuilder';

export interface CircleHandlers {
  onRune(id: string): void;
  onWardType(t: WardType): void;
  onCast(): void;
  onUndo(): void;
  onClear(): void;
}

const TYPE_CLASS: Record<RuneDef['type'], string> = { verb: 'verb', target: 'target', modifier: 'modifier' };
/** Ward chips: two rows of short names; the title carries the rule. */
const WARD_CHIPS: { type: WardType; label: string }[] = WARD_TYPES.map((t) => ({ type: t, label: t === 'elemental' ? 'element' : t }));

/** The spell circle: runes on a ring, the sigil drawn through the chosen runes, the cost in the middle. */
export class SpellCircle {
  readonly root: SVGSVGElement;
  private readonly slots: RuneSlot[];
  private readonly runeEls = new Map<string, SVGGElement>();
  private readonly sigil: SVGPathElement;
  private readonly sigilGlow: SVGPathElement;
  private readonly center: SVGGElement;

  constructor(private readonly registry: RuneRegistry, private readonly handlers: CircleHandlers) {
    const runes = [...registry.values()];
    this.slots = layoutRing(runes);
    this.root = svg('svg', { viewBox: `0 0 ${RING_SIZE} ${RING_SIZE}`, class: 'spell-circle', role: 'group', 'aria-label': 'Spell circle' });

    const c = RING_SIZE / 2;
    this.root.append(
      svg('circle', { cx: c, cy: c, r: 186, class: 'ring-plate' }),
      svg('circle', { cx: c, cy: c, r: 150, class: 'ring-track' }),
      svg('circle', { cx: c, cy: c, r: 104, class: 'ring-inner' }),
    );
    this.sigilGlow = svg('path', { class: 'sigil-glow', d: '' });
    this.sigil = svg('path', { class: 'sigil', d: '' });
    this.root.append(this.sigilGlow, this.sigil);

    for (const slot of this.slots) {
      const rune = registry.get(slot.id)!;
      const g = svg('g', { class: `rune ${TYPE_CLASS[rune.type]}`, transform: `translate(${slot.x} ${slot.y}) scale(${slot.scale.toFixed(3)})`, tabindex: 0, role: 'button', 'aria-label': rune.word });
      g.append(
        svg('circle', { r: 24, class: 'rune-disc' }),
        svg('path', { d: rune.glyph, transform: 'translate(-12 -17)', class: 'rune-glyph' }),
        svg('text', { y: 19, class: 'rune-word', text: rune.word }),
      );
      g.addEventListener('click', () => handlers.onRune(slot.id));
      g.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Enter') handlers.onRune(slot.id);
      });
      this.runeEls.set(slot.id, g);
      this.root.append(g);
    }

    this.center = svg('g', { class: 'ring-center' });
    this.root.append(this.center);
  }

  update(builder: SpellBuilder, preview: CastPreview | null, wardType: WardType | null, canCast: boolean, time: number, hint: string | null = null): void {
    const allowed = new Set(builder.allowed);
    const chosen = new Set(builder.runes);
    for (const [id, g] of this.runeEls) {
      g.classList.toggle('dim', !allowed.has(id) && !chosen.has(id));
      g.classList.toggle('chosen', chosen.has(id));
    }
    const d = sigilPath(sigilPoints(builder.runes, this.slots));
    this.sigil.setAttribute('d', builder.isEmpty ? '' : d);
    this.sigilGlow.setAttribute('d', builder.isEmpty ? '' : d);

    clear(this.center);
    const c = RING_SIZE / 2;
    if (builder.isEmpty) {
      this.center.append(svg('text', { x: c, y: c - 10, class: 'center-hint', text: 'pick a verb' }));
      this.center.append(svg('text', { x: c, y: c + 12, class: 'center-sub', text: 'or click the ground' }));
      this.center.append(svg('text', { x: c, y: c + 28, class: 'center-sub', text: 'to move' }));
      return;
    }
    // Undo the last rune / clear the spell.
    const mini = (x: number, label: string, title: string, on: () => void) => {
      const b = svg('g', { class: 'mini-btn', transform: `translate(${x} ${c - 74})`, role: 'button', 'aria-label': title });
      b.append(svg('circle', { r: 13 }), svg('text', { y: 5, text: label }));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        on();
      });
      this.center.append(b);
    };
    mini(c - 20, '↶', 'Undo last rune (Backspace)', () => this.handlers.onUndo());
    mini(c + 20, '×', 'Clear spell (Esc or right-click)', () => this.handlers.onClear());
    this.center.append(svg('text', { x: c, y: c - 40, class: 'center-label', text: builder.label }));

    if (builder.needsWardType) {
      const perRow = 4;
      WARD_CHIPS.forEach((w, k) => {
        const row = Math.floor(k / perRow);
        const inRow = row === 0 ? perRow : WARD_CHIPS.length - perRow;
        const x = c + (k % perRow - (inRow - 1) / 2) * 52;
        const chip = svg('g', { class: `ward-chip${wardType === w.type ? ' on' : ''}`, transform: `translate(${x} ${c - 28 + row * 24})`, role: 'button' });
        chip.append(svg('title', { text: WARDS[w.type].rule }), svg('rect', { x: -24, y: -11, width: 48, height: 22, rx: 11 }), svg('text', { y: 4, text: w.label }));
        chip.addEventListener('click', () => this.handlers.onWardType(w.type));
        this.center.append(chip);
      });
      if (wardType) this.center.append(svg('text', { x: c, y: c + 14, class: 'center-sub rule', text: `“${WARDS[wardType].rule}”` }));
    }

    const y = builder.needsWardType ? c + 42 : c + 2;
    if (preview?.ok) {
      const flicker = 0.65 + 0.35 * Math.sin(time * Math.PI * 6);
      this.center.append(svg('text', { x: c, y, class: 'center-cost', 'fill-opacity': flicker.toFixed(2), text: `−${vael(preview.payNow)}` }));
      const sub = preview.price.spread
        ? `then ${vael(preview.price.spread.perTurn)} × ${preview.price.spread.turns - 1} turns`
        : preview.refund > 0 ? `+${vael(preview.refund)} back` : '';
      if (sub) this.center.append(svg('text', { x: c, y: y + 20, class: 'center-sub refund', text: sub }));
    } else if (preview && !preview.ok && !hint) {
      this.center.append(svg('text', { x: c, y, class: 'center-sub warn', text: shortError(preview.error) }));
    } else if (!builder.isValid) {
      this.center.append(svg('text', { x: c, y, class: 'center-sub', text: builder.needsWardType ? 'choose a ward' : 'add a target' }));
    }

    if (hint) {
      const danger = hint.endsWith('!');
      this.center.append(svg('text', { x: c, y: y + (preview?.ok ? 40 : 0) + (builder.needsWardType ? 0 : 0), class: `center-sub ${danger ? 'warn' : 'hint'}`, text: hint }));
    }
    if (canCast) {
      const btn = svg('g', { class: 'cast-btn', transform: `translate(${c} ${c + 66})`, role: 'button', 'aria-label': 'Cast' });
      btn.append(svg('rect', { x: -44, y: -15, width: 88, height: 30, rx: 15 }), svg('text', { y: 5, text: 'cast · space' }));
      btn.addEventListener('click', () => this.handlers.onCast());
      this.center.append(btn);
    }
  }

  get layout(): readonly RuneSlot[] {
    return this.slots;
  }
}

function shortError(e: string): string {
  if (e.startsWith('No ')) return e.replace(/\.$/, '');
  if (e.startsWith('Grammar')) return 'not a spell yet';
  return e.length > 26 ? `${e.slice(0, 25)}…` : e;
}
