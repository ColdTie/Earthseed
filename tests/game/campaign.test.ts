/** The campaign layer (spec 8, 12): chapters, locks, saved wins and rune unlocks. */
import { describe, expect, it } from 'vitest';
import { CAMPAIGN, campaignOrder, chapterOf, runesForAdventure } from '../../src/data/campaign';
import { RUNES, RUNE_REGISTRY, makeRegistry } from '../../src/data/runes';
import { DRIVE_OFF, SCENARIOS, THE_DUEL, THE_LESSON, scenarioById } from '../../src/data/scenarios';
import { CampaignProgress } from '../../src/game/campaign';
import { GameSession } from '../../src/game/session';
import { adventureCards } from '../../src/ui/adventureSelect';
import type { KeyValueStore } from '../../src/ui/sigilStore';

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('campaign data', () => {
  it('names only real adventures, each once, and every rune is introduced somewhere', () => {
    const order = campaignOrder();
    expect(new Set(order.map((a) => a.id)).size).toBe(order.length);
    for (const a of order) expect(scenarioById(a.id), a.id).not.toBeNull();
    const introduced = new Set(order.flatMap((a) => a.runes));
    for (const r of RUNES) expect(introduced.has(r.id), r.id).toBe(true);
    for (const id of introduced) expect(RUNE_REGISTRY.has(id), id).toBe(true);
  });

  it('runes accumulate down the campaign; an unknown adventure gets everything', () => {
    const lesson = runesForAdventure('lesson');
    expect(lesson).toContain('heat');
    expect(lesson).not.toContain('grass');
    const village = runesForAdventure('burning-village');
    expect(village).toEqual(expect.arrayContaining([...lesson, 'grass', 'air', 'fire', 'wide', 'narrow']));
    expect(runesForAdventure('duel').length).toBe(RUNES.length);
    expect(runesForAdventure('nope').length).toBe(RUNES.length);
    expect(chapterOf('drive-off')?.id).toBe('ch2');
    expect(chapterOf('nope')).toBeNull();
  });
});

describe('campaign progress', () => {
  it('opens only the first adventure, then the next after each win, and survives a reload', () => {
    const m = memory();
    const p = new CampaignProgress(m);
    expect(p.isOpen('lesson')).toBe(true);
    expect(p.isOpen('burning-village')).toBe(false);
    expect(p.next()).toBe('lesson');
    p.markWon('lesson');
    p.markWon('lesson');
    expect(p.wonIds()).toEqual(['lesson']);
    expect(p.isOpen('burning-village')).toBe(true);
    expect(p.isOpen('drive-off')).toBe(false);
    const again = new CampaignProgress(m);
    expect(again.hasWon('lesson')).toBe(true);
    expect(again.next()).toBe('burning-village');
    for (const a of campaignOrder()) again.markWon(a.id);
    expect(again.complete).toBe(true);
    again.reset();
    expect(new CampaignProgress(m).wonIds()).toEqual([]);
  });

  it('junk or blocked storage is a fresh campaign, never a crash', () => {
    const m = memory();
    m.data.set('magic-engine.campaign.v1', '{"won": 3}');
    expect(new CampaignProgress(m).wonIds()).toEqual([]);
    const bad: KeyValueStore = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    const p = new CampaignProgress(bad);
    p.markWon('lesson');
    expect(p.hasWon('lesson')).toBe(true);
    expect(new CampaignProgress(null).isOpen('duel')).toBe(false);
  });

  it('cards show locks, wins and the runes an adventure introduces', () => {
    const p = new CampaignProgress(memory());
    p.markWon('lesson');
    const chapters = adventureCards(SCENARIOS, p, RUNE_REGISTRY);
    expect(chapters.map((c) => c.chapter.id)).toEqual(CAMPAIGN.map((c) => c.id));
    const cards = chapters.flatMap((c) => c.cards);
    const lesson = cards.find((c) => c.id === 'lesson')!;
    const village = cards.find((c) => c.id === 'burning-village')!;
    const drive = cards.find((c) => c.id === 'drive-off')!;
    expect(lesson.won).toBe(true);
    expect(village.open).toBe(true);
    expect(village.runes).toEqual(['grass', 'air', 'fire', 'wide', 'narrow']);
    expect(drive.open).toBe(false);
    expect(drive.lockedBy).toContain(scenarioById('burning-village')!.title);
  });
});

describe('campaign in play', () => {
  it('a player win is saved; a loss is not', () => {
    const p = new CampaignProgress(memory());
    const win = new GameSession({ scenario: THE_DUEL, campaign: p });
    for (const c of win.state.casters) if (c.side === 'enemy') c.knockedOut = 'collapse';
    for (let guard = 0; guard < 4 && win.state.phase === 'combat'; guard++) {
      if (win.isPlayersTurn) win.pass();
      else win.stepEnemy();
    }
    expect(win.state.result?.winner).toBe('player');
    expect(p.hasWon('duel')).toBe(true);
    expect(p.hasWon('lesson')).toBe(false);

    const loss = new GameSession({ scenario: DRIVE_OFF, campaign: p });
    loss.state.casters.find((c) => c.id === 'player')!.knockedOut = 'collapse';
    for (let guard = 0; guard < 4 && loss.state.phase === 'combat'; guard++) {
      if (loss.isPlayersTurn) loss.pass();
      else loss.stepEnemy();
    }
    expect(loss.state.phase).toBe('over');
    expect(loss.state.result?.winner).not.toBe('player');
    expect(p.hasWon('drive-off')).toBe(false);
  });

  it('the player casts only unlocked runes while enemies keep the whole language', () => {
    const unlocked = new Set(runesForAdventure('lesson'));
    const registry = makeRegistry(RUNES.filter((r) => unlocked.has(r.id)));
    const session = new GameSession({ scenario: THE_LESSON, registry });
    const r = session.cast(['heat', 'grass'], { power: 0.3, targetIds: ['grass-7'] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain('unknown');
    const ok = session.cast(['cool', 'water'], { power: 0.2, targetIds: ['puddle-1'] });
    expect(ok.ok).toBe(true);
  });
});
