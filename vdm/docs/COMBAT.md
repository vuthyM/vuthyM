# Combat in vdm: what it counts, and this table's own rules

vdm follows the 2024 rules for what it works out by itself. Everything can be changed by hand and undone (Undo, or Ctrl/Cmd+Z after you clicked or typed in Combat).

## Hit points
- In the box of a creature: `7` or `-7` is damage, `+5` heals, `t5` gives temporary hit points, `7!` is damage from a critical hit. On the map `12` sets the hit points and `-7` is damage.
- Temporary hit points go first and do not add up: the larger number stays.
- **Bloodied** shows at half the hit points or fewer.

## One spell on several, half damage, resistances
- **Hit several:** how much (a number, or dice such as `8d6`), of what, and for each creature Full, Half (it made its save) or None. What it comes to stands beside each before you deal it. One Undo takes all of it back.
- **From the map:** pick an area or several tokens and press **Hit…**; whoever is caught is in the list. Whoever is not in the fight yet has to be added first (Add them, above the fight).
- The order is the rules' own: half on the save, then immunity, resistance (half), vulnerability (double), rounded down each time. 27 fire on a creature that resists fire and made its save: 27, 13, 6.
- For one creature: `27 fire`, `27 half`, `27 fire half` in its box (two letters of the type do). **A number without a type counts as it stands:** nothing is halved that you did not ask for. In Hit several a Petrified creature resists everything, also without a type.
- Monsters bring theirs along. A hero's come from the note (Resistances, Immunities, Vulnerabilities), else from the race where that is certain: dwarves, aasimar, dragonborn with a colour, tieflings with a legacy.
- Click the line on a card, or + and Resistances…, to change it in this fight. A golem that absorbs a type is healed by it.
- What holds only under a condition ("from nonmagical attacks") is shown and not counted. On the map `-27/2` is half; types count only in vdm. Players never see what a creature resists.

## At 0 hit points
- A hero falls Unconscious and Prone. When what is left over of the damage is as much as the hero's maximum, the hero dies at once. A monster at 0 is out.
- **Death saves:** Made, Failed, a natural 1 (counts as two failed) and a natural 20 (back up with 1 hit point). Three made: stable. Three failed: dead.
- Damage at 0 is a failed save, two from a critical hit (`7!`); as much as the maximum kills. A stable hero who is hit is dying again.
- Healing wakes a hero and clears the saves. Prone stays until you take it off.
- The turn list still stops at a dying hero, for the death save, and passes over the dead.

## Conditions
- Paralyzed, Petrified, Stunned and Unconscious bring Incapacitated along, and take it away again. Being Incapacitated ends concentration.
- **Exhaustion** has levels 1 to 6 (− and + beside it); 6 kills. A level is −2 on d20 tests and −1.5 m speed.
- **Concentration:** after damage the DC stands beside the creature (10, or half the damage, at most 30), one for each hit. Kept or Lost.

## Where the fight is kept
- One fight for each campaign, on the server, in the nightly backup. One window at a time runs it; any other shows it and has **Carry on here**.
- Without a server it stays in the browser.
- **The heroes carry over.** Hit points, temporary hit points, death saves, Exhaustion and lasting conditions are kept on the server for each campaign, during the fight and after it. The next fight, on any map, begins with them. Prone, Grappled, Stunned and the like go with the fight, and so does everything with an end set.
- **The party now**, on the Combat panel when no fight runs: change anything by hand. **Long rest** heals everybody, takes one level of Exhaustion and ends concentration; the dead stay dead. **Undo the rest** takes it back. Tokens on the campaign's maps and the phones follow, and a change made on a token comes back here.
- A browser holds a change only until the server has it. Picking up mid-fight on another device: open vdm, **Carry on here**. Players type the code and pick their hero.
- **The hit points in a hero's note are its full hit points and are not changed.** The recap can go into the session note, once for each fight; a second time takes the place of the first.
- Undo after End brings the fight back, and the tokens on the map with it.

## Present and the turn
- The eye beside **Present** on the map chooses what the players' screen shows: the party's view, the view of the hero whose turn it is, or one hero. Next turn in vdm moves it on. It needs Party's sight on the map; without it Present only goes to the hero.

## House rules
- **Sight in good light ends at 18 m.** The rules set no such limit. Decided by the owner on 30 December 2026. Change it for a map ("Sees 18 m") or for one hero; a lit place in the dark is seen from farther away.
- **Diagonals** count as one square, as in the rules' own basic way.

## Bosses, and what is counted
- **Legendary actions** stand by name above the fight while others have their turn; those that can be taken once until its next turn are greyed after that. They are back when its own turn starts. The dots on the card work too: a full one uses, an empty one gives back.
- **Legendary Resistance and uses a day**, spells of the stat block included, are dots as well. **In its lair** adds one legendary action and one Legendary Resistance.
- **Recharge:** used up, it is rolled for when its turn starts, and the number is shown. Ready / Used can be changed by hand.
- Anything else: + on the card, *Attacks and uses...*, then `Fire Breath 5-6`, `Misty Step 3` or `Legendary actions 3`. The same is read from the text of your own monster notes.
- **Attacks** are on the card on its turn (else under *Attacks and uses...*). Roll the d20 or type the number from the table; with a natural 20 the dice are rolled twice. Damage that only comes with advantage is added by a button.

## Conditions
- Tap the name: what it does, and *Remind me when it ends*. "Its next turn" or the turn of whoever is up now. Nothing is taken off by itself: when it is time, you are asked.
- *Something else* takes any text, such as Blessed.
- **Concentrating:** write the spell beside it. *New spell* ends the one before.
- **Surprised** (before Begin): monsters are rolled again and keep the lower number; players roll twice.
- **Knocked out, not dead** is on a monster that has just fallen: Unconscious at 1 hit point.

## Moving on the map
- **Players stop at their speed:** on its turn a hero that a player moves goes no farther than its speed, 9 m (30 ft) unless the character's note says otherwise. Moves earlier in the turn count; undone ones do not. *Heroes stop when their speed is used up* in Players' phones turns this off.
- **You are never stopped.** Drag a token: the label says how far, how far it counts, and turns red when it is more than is left (needs Dash) or too far. It also names whose reach is left without Disengage, and says why somebody's speed is 0. Hold Alt while dragging to place somebody without counting it.
- Crawling (Prone) costs double, standing up half the speed, and each level of Exhaustion takes 1.5 m off.
- Rubble, mud, swamp, snow, ice and water count twice. Play, Rough ground changes that for a map; an area can be rough too. Flying creatures are not slowed.
- Speeds, reach and senses come from the stat block, and from Speed and Other senses in a character's note. Type others in the token's box.

## Actions
- **Players:** *Actions* on their phone, on their turn: Dash, Disengage, Dodge and the others, as an action, a bonus action or an extra one (Action Surge). Dash adds the speed once more; a tap farther away offers *Dash and walk*. Tap an action again to take it back. The reaction can be used at any time. On Present and the 3D table the button is there when players may touch the screen.
- **You:** *Actions* on the card in Combat, or under Next turn beside the map. What somebody did stands on the card until their next turn; the × takes it back. *Moved 6 m ×* gives the movement back.
- vdm only notes what was done. Whether somebody may use a bonus action for it is up to the table.

## Darkness, fog and other senses
- An area can be Darkness or Fog: nobody sees into it or through it, darkvision neither. Choosing the look Shadow or Mist sets it for you; Seen through turns it off.
- Truesight sees through darkness, blindsight through both, but not through walls. Tremorsense feels who stands on the ground. For Devil's Sight, give the token Truesight.
- Concentration… on an area names who keeps it there. It goes when their concentration ends or they begin another such spell.

## What vdm leaves to the DM
Traits such as Evasion (use None in Hit several) and abilities no stat block line describes.
