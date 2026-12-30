/* What each condition does (2024 rules, in our own words, metres), short enough to read at the table */
export const DOES = {
  Blinded: ['Cannot see; fails checks that need sight.', 'Attacks against it have advantage, its own have disadvantage.'],
  Charmed: ['Cannot attack the charmer or harm them with abilities or magic.', 'The charmer has advantage on social checks with it.'],
  Deafened: ['Cannot hear; fails checks that need hearing.'],
  Exhaustion: ['Every d20 roll is 2 lower for each level, and speed 1.5 m less.', 'The sixth level is death. A long rest takes one level off.'],
  Frightened: ['Disadvantage on checks and attacks while it can see what it fears.', 'Cannot willingly move closer to that.'],
  Grappled: ['Speed 0.', 'Disadvantage on attacks against anyone but the grappler, who can drag it along.'],
  Incapacitated: ['No action, bonus action or reaction, and no speech.', 'Concentration ends. Disadvantage on initiative.'],
  Invisible: ['Not touched by what needs to see it.', 'Attacks against it have disadvantage, its own have advantage, except with somebody who can see it. Advantage on initiative.'],
  Paralyzed: ['Incapacitated, speed 0. Fails Strength and Dexterity saves.', 'Attacks against it have advantage; a hit from within 1.5 m is a critical hit.'],
  Petrified: ['Stone: Incapacitated, speed 0. Fails Strength and Dexterity saves.', 'Attacks against it have advantage. Resists all damage, cannot be Poisoned.'],
  Poisoned: ['Disadvantage on attacks and ability checks.'],
  Prone: ['Can only crawl, or stand up for half its speed. Disadvantage on its attacks.', 'Attacks from within 1.5 m have advantage, from farther away disadvantage.'],
  Restrained: ['Speed 0. Disadvantage on its attacks and on Dexterity saves.', 'Attacks against it have advantage.'],
  Stunned: ['Incapacitated. Fails Strength and Dexterity saves.', 'Attacks against it have advantage.'],
  Unconscious: ['Incapacitated and Prone, speed 0, drops what it holds. Fails Strength and Dexterity saves.', 'Attacks against it have advantage; a hit from within 1.5 m is a critical hit.'],
  Concentrating: ['One spell at a time: a new one that needs concentration ends this one.', 'After damage a Constitution save, DC 10 or half the damage (30 at most).'],
};
/* speed 0 as long as it lasts */
export const HELD = ['Grappled', 'Paralyzed', 'Petrified', 'Restrained', 'Unconscious'];
/* a hit from within 1.5 m is a critical hit */
export const HELPLESS = ['Paralyzed', 'Unconscious'];
