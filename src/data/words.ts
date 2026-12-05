/**
 * The old tongue. Spells are cast with intention and a word: the gem teaches each word when Abel
 * needs it, the menu shows it, and Abel says it as he casts. Every word is a root and "-eth", which
 * makes it "do it now". The tongue is Earthseed's own: no word comes from any book. Rename freely;
 * every line, menu and spoken word reads from here.
 */
export const WORDS = {
  sleep: { word: 'huleth', meaning: 'sleep' },
  push: { word: 'voreth', meaning: 'drive' },
  release: { word: 'ileth', meaning: 'let go' },
} as const;

export type WordId = keyof typeof WORDS;
