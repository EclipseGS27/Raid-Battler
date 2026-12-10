// Global tuning. Distances are metres (world units), times are seconds.
export const ARENA_R = 11;          // walkable radius
export const BOSS_R = 1.9;          // boss body radius (players can't walk through)
export const BEAT = 0.5;            // 120 BPM: mechanic resolves land on beats
export const ENRAGE_AT = 240;       // Final Toll
export const PHASE2_AT = 84;
export const TOLL12_AT = 198;      // the Twelfth Toll: a fake enrage the party must mitigate, then the core burn
export const MOVE_SPEED = 5.2;
export const ROLL_DIST = 3.2;
export const ROLL_TIME = 0.32;
export const ROLL_CD = 3;
export const MAX_PARTY = 4;
export const NET_HZ = 15;

// Class kits. Slot 1 is the weaponskill on the global cooldown (a 3-hit combo for melee);
// slots 2-4 are cooldowns. pot = potency in "seconds of the class's base dps".
export const GCD = 1.5;
export const CLASSES = {
  guard:   { name: 'Guard', role: 'Tank', model: 'knight', hp: 150, dps: 8, range: 3.2, color: '#4da3ff',
             keep: ['1H_Sword', 'Round_Shield', 'Knight_Helmet', 'Knight_Cape'], attack: '1H_Melee_Attack_Chop',
             blurb: 'Holds the Warden\'s attention and soaks its swats. Covers allies from the Stonefist.',
             skills: [
               { id: 'combo', name: 'Bronze Edge', gcd: true, combo: [1.1, 1.3, 1.9], text: '3-hit combo' },
               { id: 'cover', name: 'Cover', cd: 12, text: 'Take the next Stonefist for an ally within 10 m (4 s)' },
               { id: 'rampart', name: 'Rampart', cd: 25, text: 'Take 50% less damage for 8 s' },
               { id: 'rally', name: 'Rally', cd: 40, text: 'Allies within 8 m take 20% less damage for 10 s' },
             ], lb: { name: 'Bronze Wall', text: 'Whole party takes 70% less damage for 8 s' } },
  medic:   { name: 'Medic', role: 'Healer', model: 'mage', hp: 100, dps: 7, range: 9, color: '#3fd08a',
             keep: ['2H_Staff', 'Mage_Hat', 'Mage_Cape'], attack: 'Spellcast_Shoot',
             blurb: 'Keeps everyone alive. Mend the hurt, ward before big hits, raise the fallen.',
             skills: [
               { id: 'bolt', name: 'Bolt', gcd: true, pot: 1.4, text: 'Ranged magic hit' },
               { id: 'mend', name: 'Mend', gcd: true, heal: 42, text: 'Heal the most hurt ally within 14 m' },
               { id: 'ward', name: 'Ward', cd: 15, text: 'Shield allies within 6 m (absorbs 40)' },
               { id: 'raise', name: 'Raise', cd: 30, text: 'Revive the nearest fallen ally within 12 m' },
             ], lb: { name: 'Dawn Chorus', text: 'Revive and fully heal the whole party' } },
  striker: { name: 'Striker', role: 'Melee', model: 'barbarian', hp: 115, dps: 13, range: 3.2, color: '#ff6fb5',
             keep: ['2H_Axe', 'Barbarian_Hat', 'Barbarian_Cape'], attack: '2H_Melee_Attack_Chop',
             blurb: 'Highest damage, up close. Dash in and out between attacks.',
             skills: [
               { id: 'combo', name: 'Cleaver', gcd: true, combo: [1.1, 1.4, 2.1], text: '3-hit combo' },
               { id: 'dash', name: 'Dash', cd: 6, text: 'Long dash the way you move' },
               { id: 'rend', name: 'Rend', cd: 15, pot: 5, text: 'Heavy hit' },
               { id: 'fury', name: 'Fury', cd: 60, text: 'Deal 30% more damage for 12 s' },
             ], lb: { name: 'Bellbreaker', text: 'A huge hit on the Warden' } },
  ranger:  { name: 'Ranger', role: 'Ranged', model: 'rogue', hp: 100, dps: 11, range: 10, color: '#5ee0ff',
             keep: ['1H_Crossbow', 'Knife', 'Rogue_Cape'], attack: '1H_Ranged_Shoot',
             blurb: 'Steady damage from range. Clears skeletons fast with Volley.',
             skills: [
               { id: 'shot', name: 'Shot', gcd: true, pot: 1.45, text: 'Ranged hit' },
               { id: 'volley', name: 'Volley', cd: 10, text: 'Hit every skeleton within 10 m for 45' },
               { id: 'snipe', name: 'Snipe', cd: 15, pot: 4.5, text: 'Heavy ranged hit' },
               { id: 'barrage', name: 'Barrage', cd: 60, text: 'Shots hit twice for 10 s' },
             ], lb: { name: 'Clockstopper', text: 'A huge hit on the Warden' } },
};
export const SECOND_WIND = { cd: 60, heal: 0.3, name: 'Second Wind' };
// which KayKit animation each move plays
export const ANIM = {
  guard: { combo: ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal'], cover: 'Block', rampart: 'Block_Attack', rally: 'Cheer', lb: 'Block' },
  striker: { combo: ['2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', '2H_Melee_Attack_Spin'], rend: '2H_Melee_Attack_Stab', dash: 'Dodge_Forward', fury: 'Cheer', lb: '2H_Melee_Attack_Spinning' },
  medic: { bolt: 'Spellcast_Shoot', mend: 'Spellcast_Raise', ward: 'Spellcasting', raise: 'Spellcast_Long', lb: 'Spellcast_Long' },
  ranger: { shot: '1H_Ranged_Shoot', snipe: '1H_Ranged_Shoot', volley: 'Throw', barrage: '1H_Ranged_Shooting', lb: '1H_Ranged_Shooting' },
};
export const LB_RATE = { perDamage: 0.012, clean: 1.2 };  // gauge per point of damage dealt / per member per clean mechanic
export const LB_DPS = 0.06;                                 // DPS Limit Break: share of boss HP
export const CLASS_IDS = Object.keys(CLASSES);

export const BOT_NAMES = ['Mira', 'Tobin', 'Sefa', 'Rook', 'Nell', 'Juno', 'Pax', 'Odile'];

export const DMG = {
  cleave: 150, inout: 70, spreadOverlap: 55, spreadBase: 10, stackTotal: 150, towerSoak: 20,
  towerMiss: 35, buster: 78, busterTank: 125, busterCovered: 30, addRing: 30, toll12: 135,
};

// Difficulty tiers. dmg scales DMG; lead scales how early the team sees a telegraph;
// hp scales boss HP; hint: the Caller panel pre-fills the right call; twist: reversed sweeps;
// trust: chance a bot keeps following a wrong call after it sees the real telegraph.
// Difficulty tiers. dmg scales attack damage; lead scales cast times (how early telegraphs show);
// hp scales boss HP; twist: Savage's reversed sweeps; react: bot reaction time.
export const DIFFS = {
  story:  { name: 'Story',  dmg: 0.6,  lead: 1.3,  hp: 0.9,  twist: false, react: 0.35, rehearsal: 20 },
  normal: { name: 'Normal', dmg: 0.8,  lead: 1.0,  hp: 1.2,  twist: false, react: 0.5,  rehearsal: 12 },
  savage: { name: 'Savage', dmg: 1.0,  lead: 0.85, hp: 1.45, twist: true,  react: 0.45, rehearsal: 0 },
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

export const COL = {
  danger: 0xff5a1f,
  caller: 0xd9a92b,
  plum: 0x2e1a33,
};
