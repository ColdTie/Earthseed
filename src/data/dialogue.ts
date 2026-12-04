/** Story lines. The engine only names a line; the UI shows it. */
export type Speaker = 'abel' | 'gem' | 'sergeant' | 'youngSoldier' | 'family' | 'narrator';

export interface Line {
  speaker: Speaker;
  text: string;
}

export const LINES = {
  intro1: { speaker: 'narrator', text: 'The river. Mother, Father and Mira, backed against the water. Three soldiers closing in.' },
  intro2: { speaker: 'abel', text: 'No. Not them.' },
  introBranch: { speaker: 'narrator', text: 'A fallen branch lies at your feet.' },
  pickedUp: { speaker: 'narrator', text: 'Heavy, green ash. It will have to do.' },

  shellForms: { speaker: 'narrator', text: 'Something tears loose in your chest. The gem burns. The branch is suddenly wrapped in something hard and invisible.' },
  firstKill: { speaker: 'abel', text: 'I… I only meant to stop him.' },
  riderSeen: { speaker: 'youngSoldier', text: 'That branch is warded. He’s a Rider! A Rider!' },
  runnerGone: { speaker: 'narrator', text: 'The young soldier turns and runs. In a moment he is gone into the trees.' },
  sergeantCalls: { speaker: 'sergeant', text: 'Come back, you coward! The Riders are dead and gone!' },

  gemRelease1: { speaker: 'gem', text: 'Breathe, boy. Keep the branch, but feel what you wrapped around it. A ward, and it is drinking you.' },
  gemRelease2: { speaker: 'gem', text: 'You can turn it off. Find its thread in your chest and cut it. Click yourself.' },
  released: { speaker: 'gem', text: 'Good. The branch is only wood again, and the ward no longer drinks from you.' },

  rushCall: { speaker: 'sergeant', text: 'Rider or not, boy, you bleed like anyone.' },
  gemPush1: { speaker: 'gem', text: 'He is coming. Wood is too slow for this.' },
  gemPush2: { speaker: 'gem', text: 'Push the air itself at him. Pressure, not muscle. Hard enough, and he stays down. Click him.' },
  firstPush: { speaker: 'gem', text: 'There. Spend only what the push needs.' },

  low: { speaker: 'gem', text: 'You are running dry. Careful, or you will fall where you stand.' },
  shellLow: { speaker: 'gem', text: 'The ward is still drinking. Turn it off!' },

  won1: { speaker: 'family', text: 'Abel! Abel, you came back for us.' },
  won2: { speaker: 'abel', text: 'There is a voice in the stone, Mira. I will tell you on the road.' },
  lost: { speaker: 'narrator', text: 'Your knees fold. The world goes grey.' },
} as const satisfies Record<string, Line>;

export type LineId = keyof typeof LINES;
