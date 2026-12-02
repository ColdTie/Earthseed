export type WardType = 'object' | 'elemental' | 'body';
export type Threat = 'object' | 'elemental' | 'body' | 'air';

export interface WardDef {
  type: WardType;
  name: string;
  stops: Threat[];
}

/** Each ward guards one kind of threat. Air pushes get past all of them. */
export const WARDS: Record<WardType, WardDef> = {
  object: { type: 'object', name: 'Object ward', stops: ['object'] },
  elemental: { type: 'elemental', name: 'Elemental ward', stops: ['elemental'] },
  body: { type: 'body', name: 'Body ward', stops: ['body'] },
};
