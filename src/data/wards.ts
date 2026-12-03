/**
 * Wards are rules (spec 5). A hit carries tags; a ward's rule is the list of tags it
 * stops and the tags it excepts. Every rule has a hole, and the hole is a line here.
 */

/** What a hit is made of. A rock is `thrown` and `solid`; dropped water is `dropped` and `liquid`. */
export type HitTag =
  | 'thrown' // flung by a push
  | 'falling' // a toppling tree
  | 'dropped' // let go from a lift
  | 'strike' // a blade at close range
  | 'heat'
  | 'cold'
  | 'body' // lift, push, stop cast straight on the mage
  | 'air' // a gust
  | 'solid'
  | 'liquid'
  | 'ground' // fire underfoot or beside: what an ordinary heat ward lets through
  | 'near'; // a spell on something near the mage, not on the mage (ward specialists, spec 8.2)

export type WardType = 'thrown' | 'solid' | 'heat' | 'cold' | 'elemental' | 'body' | 'wind' | 'hearth' | 'keep';

export interface WardDef {
  type: WardType;
  name: string;
  /** The rule, as the mage would say it. The log quotes it when the ward holds. */
  rule: string;
  /** A hit with any of these tags meets the ward… */
  stops: readonly HitTag[];
  /** …unless it also carries one of these. */
  except: readonly HitTag[];
  /** What this ward weighs on its caster: physical wards slow regen, elemental wards lower Guard. */
  weight: 'physical' | 'elemental';
  /** The hole, in words, for the ward panel. */
  holes: string;
  /** A ward specialist's rule reaches past the body (spec 8.2): it guards things within this many metres. */
  reach?: number;
}

export const WARDS: Record<WardType, WardDef> = {
  thrown: {
    type: 'thrown', name: 'Thrown ward', rule: 'Nothing thrown touches me.',
    stops: ['thrown'], except: ['liquid'], weight: 'physical',
    holes: 'things that fall or are dropped, a blade, water',
  },
  solid: {
    type: 'solid', name: 'Solid ward', rule: 'Nothing solid strikes me.',
    stops: ['thrown', 'falling', 'dropped', 'strike'], except: ['liquid'], weight: 'physical',
    holes: 'water, heat, wind',
  },
  heat: {
    type: 'heat', name: 'Heat ward', rule: 'No heat touches my skin.',
    stops: ['heat'], except: ['ground'], weight: 'elemental',
    holes: 'cold, fire underfoot, steam, smoke',
  },
  cold: {
    type: 'cold', name: 'Cold ward', rule: 'No cold touches my skin.',
    stops: ['cold'], except: [], weight: 'elemental',
    holes: 'heat',
  },
  elemental: {
    type: 'elemental', name: 'Elemental ward', rule: 'Neither heat nor cold touches my skin.',
    stops: ['heat', 'cold'], except: ['ground'], weight: 'elemental',
    holes: 'fire underfoot, the ground, the air',
  },
  body: {
    type: 'body', name: 'Body ward', rule: 'No spell takes hold of my body.',
    stops: ['body'], except: [], weight: 'physical',
    holes: 'the ground moving, the air, things thrown',
  },
  wind: {
    type: 'wind', name: 'Wind ward', rule: 'No wind moves me.',
    stops: ['air'], except: [], weight: 'physical',
    holes: 'everything that is not air',
  },
  // Ward specialists (spec 8.2): longer rules that also cover the ground and nearby things.
  hearth: {
    type: 'hearth', name: 'Hearth ward', rule: 'No heat touches me, nor the ground beneath me.',
    stops: ['heat', 'ground'], except: [], weight: 'elemental',
    holes: 'cold, the air, anything thrown or dropped',
  },
  keep: {
    type: 'keep', name: 'Keeping ward', rule: 'No spell takes hold of what stands near me.',
    stops: ['near'], except: [], weight: 'physical', reach: 3,
    holes: 'the mage, things already flying, anything beyond arm\u2019s length and a step',
  },
};

/** The ward types the player can raise with `block`, in the order the spell circle shows them. Specialist rules are enemies' (for now). */
export const WARD_TYPES: readonly WardType[] = ['thrown', 'solid', 'heat', 'cold', 'elemental', 'body', 'wind'];

/** Whether a ward of this type stops a hit carrying these tags. */
export function ruleStops(def: WardDef, tags: readonly HitTag[]): boolean {
  return tags.some((t) => def.stops.includes(t)) && !tags.some((t) => def.except.includes(t));
}
