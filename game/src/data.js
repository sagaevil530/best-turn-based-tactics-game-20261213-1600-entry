// Emberfall Tactics — static game data: terrain, unit classes and the three campaign maps.
// Everything the rules and the renderer need to agree on lives here, and nowhere else.

export const COLS = 11;
export const ROWS = 8;
export const TILE = 72;
export const BOARD_X = 24;
export const BOARD_Y = 128;

// Terrain keyed by the single character used in the map strings below.
// cost: movement points to enter (Infinity = impassable). evade: % subtracted from an
// attacker's hit chance when the defender stands here. def: flat damage soaked.
// rangeBonus applies to ranged units standing here. burn: damage taken at activation end.
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, evade: 0, def: 0, blurb: 'Open ground. No bonus.' },
  '=': { name: 'Lantern Road', cost: 1, evade: 0, def: 0, blurb: 'The old road. Fast and exposed.' },
  'F': { name: 'Pinewood', cost: 2, evade: 20, def: 1, blocksSight: true, blurb: '+20 evade, +1 def. Blocks arrows. Costs 2 to enter.' },
  'H': { name: 'High Hill', cost: 2, evade: 10, def: 1, rangeBonus: 1, highGround: true, blurb: 'High ground: +10 hit, +2 dmg, +1 range. Costs 2.' },
  'R': { name: 'Broken Ruin', cost: 2, evade: 15, def: 2, blocksSight: true, blurb: 'Stone cover: +15 evade, +2 def. Blocks arrows.' },
  'E': { name: 'Ember Vent', cost: 1, evade: 0, def: 0, ember: true, blurb: 'Attacking from here: +3 dmg, but you take 2 burn.' },
  '~': { name: 'River', cost: Infinity, evade: 0, def: 0, blurb: 'Too deep to cross. Use the bridge.' },
  'B': { name: 'Stone Bridge', cost: 1, evade: 0, def: 0, blurb: 'The only way over the river.' },
};

// Unit classes. Heroes first, then the Ashen Court they fight. `shape` picks the
// silhouette the renderer draws, so every class reads at a glance on the grid.
export const CLASSES = {
  warden: {
    name: 'Warden', team: 'hero', shape: 'warden', color: '#3fa7d6', accent: '#d9f2ff',
    hp: 36, move: 4, atk: 9, def: 4, minRange: 1, maxRange: 1, speed: 5,
    ability: { name: 'Aegis Slam', cooldown: 3, kind: 'stun', blurb: 'Slam an adjacent foe: damage + Stun (skips its next turn).' },
    blurb: 'Shield-wall anchor. Soaks hits, stuns brutes.',
  },
  lancer: {
    name: 'Lancer', team: 'hero', shape: 'lancer', color: '#f2b134', accent: '#fff3d6',
    hp: 28, move: 6, atk: 10, def: 2, minRange: 1, maxRange: 1, speed: 9,
    ability: { name: 'Piercing Charge', cooldown: 3, kind: 'pierce', blurb: 'Thrust through a foe: hits it and the enemy directly behind it.' },
    blurb: 'Fastest hero. Flanks for bonus damage, pierces lines.',
  },
  archer: {
    name: 'Archer', team: 'hero', shape: 'archer', color: '#7bc96f', accent: '#eaffea',
    hp: 23, move: 5, atk: 9, def: 1, minRange: 2, maxRange: 3, speed: 7,
    ability: { name: 'Sky Volley', cooldown: 3, kind: 'volley', blurb: 'Arcing shot at range 2-4 that ignores forest and ruin cover.' },
    blurb: 'Long bow. Deadly from hills, helpless up close.',
  },
  pyreling: {
    name: 'Pyreling', team: 'hero', shape: 'pyreling', color: '#ef6461', accent: '#ffe3d3',
    hp: 22, move: 5, atk: 11, def: 0, minRange: 2, maxRange: 2, speed: 6,
    ability: { name: 'Ember Nova', cooldown: 3, kind: 'nova', blurb: 'Blast a 3x3 area at range 3: damage + Burn. Friendly fire!' },
    blurb: 'Glass cannon. Area fire that sets foes burning.',
  },
  mender: {
    name: 'Mender', team: 'hero', shape: 'mender', color: '#c792ea', accent: '#f6e8ff',
    hp: 25, move: 5, atk: 6, def: 1, minRange: 1, maxRange: 1, speed: 6,
    ability: { name: 'Lantern Mend', cooldown: 2, kind: 'mend', blurb: 'Heal an ally within 3 tiles for 13 HP and cleanse Burn/Stun.' },
    blurb: 'Keeps the line alive. Heal, cleanse, bonk when needed.',
  },
  husk: {
    name: 'Husk', team: 'enemy', shape: 'husk', color: '#8d99ae', accent: '#e8ecf4',
    hp: 20, move: 4, atk: 8, def: 1, minRange: 1, maxRange: 1, speed: 4,
    ability: null, blurb: 'Ashen foot-soldier. Slow, numerous, stubborn.',
  },
  stinger: {
    name: 'Stinger', team: 'enemy', shape: 'stinger', color: '#e0aaff', accent: '#fbeaff',
    hp: 16, move: 6, atk: 9, def: 0, minRange: 1, maxRange: 1, speed: 10,
    ability: null, blurb: 'Wasp-thing. Acts first, dives on your back line.',
  },
  brute: {
    name: 'Cinder Brute', team: 'enemy', shape: 'brute', color: '#bc4749', accent: '#ffd9d9',
    hp: 40, move: 3, atk: 12, def: 3, minRange: 1, maxRange: 1, speed: 3,
    ability: null, blurb: 'A walking furnace door. Stun it or kite it.',
  },
  spitter: {
    name: 'Spitter', team: 'enemy', shape: 'spitter', color: '#6a994e', accent: '#e9f5db',
    hp: 18, move: 4, atk: 8, def: 0, minRange: 2, maxRange: 3, speed: 5,
    ability: null, blurb: 'Lobs acid from behind the front line.',
  },
  wraith: {
    name: 'Wraith King', team: 'enemy', shape: 'wraith', color: '#5a189a', accent: '#e0aaff',
    hp: 64, move: 5, atk: 13, def: 2, minRange: 1, maxRange: 2, speed: 8, boss: true,
    ability: null, blurb: 'Lord of the Ashen Court. His blows drain life.',
  },
};

// The hero roster, in spawn order, with the names the battle log uses.
export const HERO_ROSTER = [
  { cls: 'warden', name: 'Bram' },
  { cls: 'lancer', name: 'Sable' },
  { cls: 'archer', name: 'Wren' },
  { cls: 'pyreling', name: 'Pip' },
  { cls: 'mender', name: 'Odile' },
];

// Three hand-built maps. Rows are strings of terrain characters; spawns are [col, row].
export const MAPS = [
  {
    id: 'ford',
    name: 'Map 1 · The Lantern Ford',
    objective: 'Defeat every Ashen Court unit',
    intro: 'The Ashen Court holds the bridge. Cross the river, use the pinewood, and break them.',
    rows: [
      '..F....F...',
      '.F..H...F..',
      '....~~..R..',
      '==..~~..=..',
      '====BB=====', 
      '..R.~~..F..',
      '.F..~~...H.',
      '....~~..F..',
    ],
    heroes: [[1, 3], [0, 4], [1, 5], [2, 4], [0, 6]],
    enemies: [
      { cls: 'husk', name: 'Husk', at: [7, 3] },
      { cls: 'husk', name: 'Husk', at: [7, 5] },
      { cls: 'stinger', name: 'Stinger', at: [8, 4] },
      { cls: 'spitter', name: 'Spitter', at: [9, 2] },
      { cls: 'brute', name: 'Cinder Brute', at: [9, 6] },
    ],
    reinforcements: null,
  },
  {
    id: 'grove',
    name: 'Map 2 · The Ashen Grove',
    objective: 'Defeat every foe — reinforcements arrive in Round 3',
    intro: 'Ember vents supercharge attacks but burn the attacker. Hills extend bow range. Hold the grove.',
    rows: [
      '.F..E...F..',
      '..F...R....',
      'H...FF...H.',
      '...F..E....',
      '.R...FF..R.',
      '....E...F..',
      '..H...F....',
      '.F..R...E..',
    ],
    heroes: [[1, 2], [0, 4], [1, 5], [2, 3], [0, 6]],
    enemies: [
      { cls: 'stinger', name: 'Stinger', at: [8, 1] },
      { cls: 'husk', name: 'Husk', at: [7, 3] },
      { cls: 'brute', name: 'Cinder Brute', at: [8, 4] },
      { cls: 'spitter', name: 'Spitter', at: [9, 5] },
      { cls: 'husk', name: 'Husk', at: [7, 6] },
      { cls: 'stinger', name: 'Stinger', at: [9, 2] },
    ],
    reinforcements: {
      round: 3,
      units: [
        { cls: 'husk', name: 'Husk', at: [10, 0] },
        { cls: 'spitter', name: 'Spitter', at: [10, 7] },
        { cls: 'stinger', name: 'Stinger', at: [10, 4] },
      ],
      note: 'Ashen reinforcements pour in from the east!',
    },
  },
  {
    id: 'throne',
    name: 'Map 3 · The Cinder Throne',
    objective: 'Defeat the Wraith King',
    intro: 'The Wraith King drains life with every blow. Stun him, burn him, and do not let him reach Odile.',
    rows: [
      'R...E...R..',
      '..F.....F..',
      '.H..RRR..H.',
      '....RER....',
      '..F.RRR.F..',
      '....E......',
      '.H...F...H.',
      'R....=....R',
    ],
    heroes: [[1, 3], [0, 4], [1, 5], [2, 4], [0, 6]],
    enemies: [
      { cls: 'wraith', name: 'Wraith King', at: [8, 3] },
      { cls: 'brute', name: 'Cinder Brute', at: [7, 5] },
      { cls: 'spitter', name: 'Spitter', at: [9, 1] },
      { cls: 'stinger', name: 'Stinger', at: [8, 6] },
      { cls: 'husk', name: 'Husk', at: [7, 2] },
      { cls: 'husk', name: 'Husk', at: [9, 5] },
    ],
    reinforcements: null,
    bossObjective: true,
  },
];

// Difficulty scales enemy bodies and blades; chosen on the title screen.
export const DIFFICULTIES = [
  { id: 'story', name: 'Story', hpMul: 0.85, atkBonus: -1, blurb: 'A gentler road. Learn the ropes.' },
  { id: 'tactician', name: 'Tactician', hpMul: 1, atkBonus: 0, blurb: 'The intended fight. Positioning matters.' },
  { id: 'emberlord', name: 'Emberlord', hpMul: 1.2, atkBonus: 2, blurb: 'For commanders who flank in their sleep.' },
];
