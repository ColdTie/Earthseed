export type WardType = 'object' | 'elemental' | 'body';
/** What a hit is, for the wards' rules. Nothing is written against 'air' or 'falling'. */
export type Threat = 'object' | 'elemental' | 'body' | 'air' | 'falling';

export interface WardDef {
  type: WardType;
  name: string;
  /** The ward's rule, as its caster spoke it. Everything it doesn't say gets through. */
  rule: string;
  stops: Threat[];
}

/**
 * Each ward is a rule that guards one kind of threat. Rules have holes: air isn't
 * thrown, and a thing that falls wasn't thrown either.
 */
export const WARDS: Record<WardType, WardDef> = {
  object: { type: 'object', name: 'Object ward', rule: 'Nothing thrown at me may touch me.', stops: ['object'] },
  elemental: { type: 'elemental', name: 'Elemental ward', rule: 'No heat or cold sent at me may touch me.', stops: ['elemental'] },
  body: { type: 'body', name: 'Body ward', rule: 'No spell may take hold of my body.', stops: ['body'] },
};
