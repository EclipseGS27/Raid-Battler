// Global tuning. Distances are metres (world units), times are seconds.
export const ARENA_R = 11;          // walkable radius
export const BOSS_R = 1.9;          // boss body radius (players can't walk through)
export const BEAT = 0.5;            // 120 BPM: mechanic resolves land on beats
export const ENRAGE_AT = 240;       // Final Toll
export const PHASE2_AT = 84;
export const MOVE_SPEED = 5.2;
export const ROLL_DIST = 3.2;
export const ROLL_TIME = 0.32;
export const ROLL_CD = 3;
export const CALLER_LEAD_DEFAULT = 3;
export const MAX_PARTY = 4;
export const NET_HZ = 15;

export const CLASSES = {
  guard:   { name: 'Guard',   model: 'knight',    hp: 130, dps: 8,  range: 3.2, color: '#4da3ff',
             ability: 'Cover', abilityCd: 12, abilityText: 'Take the next buster for a nearby ally',
             keep: ['1H_Sword', 'Round_Shield', 'Knight_Helmet', 'Knight_Cape'], attack: '1H_Melee_Attack_Chop' },
  medic:   { name: 'Medic',   model: 'mage',      hp: 95,  dps: 7,  range: 9,   color: '#3fd08a',
             ability: 'Ward', abilityCd: 15, abilityText: 'Shield allies near you (absorbs 40). Passive: allies within 8 m heal faster',
             keep: ['2H_Staff', 'Mage_Hat', 'Mage_Cape'], attack: 'Spellcast_Shoot' },
  striker: { name: 'Striker', model: 'barbarian', hp: 110, dps: 13, range: 3.2, color: '#ff6fb5',
             ability: 'Dash', abilityCd: 6, abilityText: 'Long dash in the direction you move',
             keep: ['2H_Axe', 'Barbarian_Hat', 'Barbarian_Cape'], attack: '2H_Melee_Attack_Chop' },
  ranger:  { name: 'Ranger',  model: 'rogue',     hp: 95,  dps: 11, range: 10,  color: '#5ee0ff',
             ability: 'Volley', abilityCd: 10, abilityText: 'Hit every add within 9 m for 45',
             keep: ['1H_Crossbow', 'Knife', 'Rogue_Cape'], attack: '1H_Ranged_Shoot' },
};
export const CLASS_IDS = Object.keys(CLASSES);

export const BOT_NAMES = ['Mira', 'Tobin', 'Sefa', 'Rook', 'Nell', 'Juno', 'Pax', 'Odile'];

export const DMG = {
  cleave: 150, inout: 70, spreadOverlap: 55, spreadBase: 10, stackTotal: 150, towerSoak: 20,
  towerMiss: 35, buster: 78, busterCovered: 30, addRing: 30,
};

// Difficulty tiers. dmg scales DMG; lead scales how early the team sees a telegraph;
// hp scales boss HP; hint: the Caller panel pre-fills the right call; twist: reversed sweeps;
// trust: chance a bot keeps following a wrong call after it sees the real telegraph.
export const DIFFS = {
  story:  { name: 'Story',  dmg: 0.45, lead: 1.8,  hp: 0.75,  hint: true,  twist: false, trust: 0,   callerLeadAdd: 1,    rehearsal: 30 },
  normal: { name: 'Normal', dmg: 0.6,  lead: 1.35, hp: 1.0,  hint: false, twist: false, trust: 0.5, callerLeadAdd: 0,    rehearsal: 25 },
  savage: { name: 'Savage', dmg: 1.0,  lead: 0.85, hp: 1.0, hint: false, twist: true,  trust: 1,   callerLeadAdd: 0, rehearsal: 0 },
};
export const DIFF_IDS = Object.keys(DIFFS);

// FFXIV-style waymarks: letters on the cardinals, numbers on the diagonals.
export const WAYMARK_R = 9.2;
export const WAYMARKS = [
  { id: 'A', dir: 'N', a: -Math.PI / 2, color: '#ff5d5d' }, { id: 'B', dir: 'E', a: 0, color: '#ffd04d' },
  { id: 'C', dir: 'S', a: Math.PI / 2, color: '#4da3ff' }, { id: 'D', dir: 'W', a: Math.PI, color: '#c77dff' },
  { id: '1', dir: 'NE', a: -Math.PI / 4, color: '#ff5d5d' }, { id: '2', dir: 'SE', a: Math.PI / 4, color: '#ffd04d' },
  { id: '3', dir: 'SW', a: Math.PI * 0.75, color: '#4da3ff' }, { id: '4', dir: 'NW', a: -Math.PI * 0.75, color: '#c77dff' },
];
export const LETTER_OF = { N: 'A', E: 'B', S: 'C', W: 'D' };
export const DIR_OF = { A: 'N', B: 'E', C: 'S', D: 'W' };

// rhythm strikes: on-beat presses (window in seconds) deal bonus damage, in "seconds of dps"
export const STRIKE = { perfect: 0.1, good: 0.2, perfectDmg: 0.55, goodDmg: 0.3, offDmg: 0.1, autoMul: 0.55, moveMul: 0.25, lbPerfect: 0.12, lbGood: 0.05, lbClean: 1.5 };
export const RING_FRACTION = 0.025; // boss HP per player who rings the bell on the Limit Break beat

export const COL = {
  danger: 0xff5a1f,
  caller: 0xd9a92b,
  plum: 0x2e1a33,
};
