# Rule decisions

How the RQG system and the wiki module read the rules where the books leave a choice: the rules are
silent, unclear or contradict each other, or we differ from them on purpose. Rules that are clear
aren't listed; the code cites their page instead.

These are our readings, not official rulings. Your table may play it differently.

**Sources:** Core = _RuneQuest: Roleplaying in Glorantha_, RBM = _Red Book of Magic_, Q&A = Chaosium's
answers on the Well of Daliath. RBM wins over Core on magic.

**Adding a decision:** add it in the same PR as the code, with the release it ships in. Cite the page
and paraphrase the rule rather than quoting it at length. If a decision changes, edit its entry; if
Chaosium settles the question, follow that and remove the entry.

## Combat

### A magic missile's critical does the maximum normal damage

_6.2.0, [#1421](https://github.com/sun-dragon-cult/fvtt-system-rqg/pull/1421)_

- **Rules:** Multimissile's extra missiles can't impale or crush but can still do critical damage. No amount is given (RBM p.117). A critical usually does maximum special damage (Core p.206).
- **Decision:** the weapon's maximum once, ignoring armor.
- **Why:** the second maximum comes from the impale, which these missiles can't do.
- **Other readings:** maximum special damage, or rolled damage as for Firearrow (Q&A).

### Parrying a magic missile doesn't damage the thrown weapon

_6.2.0, [#1421](https://github.com/sun-dragon-cult/fvtt-system-rqg/pull/1421)_

- **Rules:** a parry can damage a thrown weapon, but not a bow (Core p.199). Multimissile isn't mentioned.
- **Decision:** only parrying the real thrown weapon can damage it.
- **Why:** the magic missile is a separate thing from the weapon it copies.

### Halving a chance comes after all other modifiers

_6.2.0, [#1459](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1459)_

- **Rules:** an aimed blow is half the skill plus other modifiers (Core p.197), but the Q&A says half after all modifiers. Prone and long range halve the "chance" (Core p.147, p.212), and too low STR or DEX or a broken weapon the "skill" (Core p.200, p.207). Several halvings each halve what is left (Core p.214).
- **Decision:** add up all other modifiers, then halve, once for each thing that halves. 70% with a +20% augment and an aimed blow is 45%. Only the reduction for an opponent above 100% comes after the halving.
- **Why:** it follows the latest text on aimed blows and gives one rule for everything that halves.
- **Other reading:** halve the skill and add the other modifiers in full, giving 55% in the example.

### Damage past a parry goes to the parrying arm

_6.2.0, [#1458](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1458)_

- **Rules:** the Attack & Parry Results table sends it to the "affected" or the "adjacent" hit location (Core p.199), and special parries to the adjacent one, "likely the arm" (Core p.198). The Q&A changes "affected" to "adjacent" in the table, and for shields "hit location originally rolled" to "arm holding the shield" (Core p.218). The GM Screen Pack still has both words.
- **Decision:** adjacent means next to the parrying weapon, not next to the location rolled. The damage goes to the arm that holds the weapon or shield. Whoever applies it picks the arm, since the system doesn't know which one it is.
- **Why:** it is what the correction for shields says, and it fits "likely the arm".
- **Other reading:** a location next to the one rolled.

### A natural weapon takes parry damage in its hit location

_6.2.0_

- **Rules:** the Attack & Parry Results table only covers weapons with hit points (Core p.199). In the Q&A, a parried bite takes all the rolled damage in the head, less the head's armor, where a weapon would lose 1 hit point.
- **Decision:** the same goes for every result in the table that damages a natural weapon, and for natural weapons that parry: nothing is stopped by the weapon, and its hit location takes all the damage. Armor counts unless the table says otherwise.
- **Why:** the Q&A treats the location as the weapon, "as it's a living being not an object with just HP".

### Dullblade also lowers the chance to hit that Bladesharp gives

_6.2.0, [#1079](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1079). Differs from the rules._

- **Rules:** with both on a weapon, Dullblade reduces Bladesharp's damage but not its improved chance to hit (RBM p.110).
- **Decision:** the two are added together. Bladesharp 4 and Dullblade 3 give +5% and +1 damage.
- **Why:** each spell keeps one simple effect that doesn't depend on the other.

### Bladesharp and Bludgeon don't work on natural weapons

_6.2.0, [#1392](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1392)_

- **Rules:** they work on any cutting or crushing weapon (RBM p.110). Whether claws and fists count isn't said.
- **Decision:** natural weapons are excluded. A cestus isn't a natural weapon, so Bludgeon works on it.
- **Why:** Ironhand is the spell for natural weapons (RBM p.116).

### True Sword works on daggers

_6.2.0, [#1392](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1392)_

- **Rules:** True Sword is the version of the spell for swords (RBM p.100). The Q&A counts daggers as swords for Sword Trance, but doesn't mention True Sword.
- **Decision:** daggers count as swords for both spells. Sickles don't.

## Casting and resisting spells

### A stronger casting replaces a weaker one of the same spell

_6.2.0, [#1332](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1332). World setting "Recast Spells Take Effect"._

- **Rules:** casting a spell that is already active has no effect (Q&A on Core p.255). That answer is about refreshing the duration and doesn't mention a stronger casting.
- **Decision:** by default a stronger casting replaces a weaker one, and an equal or weaker one has no effect.
- **Other readings:** the setting also has "Never", which is the Q&A read literally, and "Always", a house rule where every casting replaces the last.

### Winning as the resisting side can also improve POW

_6.2.0, [#1071](https://github.com/sun-dragon-cult/fvtt-system-rqg/pull/1071). House rule._

- **Rules:** a successful POW vs. POW resistance roll can lead to a POW gain roll, unless the chance was 95% (Core p.418). The active side is the one that rolls.
- **Decision:** a target that resists with POW gets the same chance, with the same 95% limit.

### Inviolable reads the resistance table like Harmony

_6.2.0, [#1204](https://github.com/sun-dragon-cult/fvtt-system-rqg/pull/1204). Differs from the rules._

- **Rules:** Inviolable's text reads the table the other way round, so a higher roll affects more people, and it doesn't match its own example (RBM p.61). The Q&A on whether the caster is affected follows that text.
- **Decision:** a low roll is good, as for Harmony (RBM p.56) and every other resistance roll.
- **Why:** the two spells do nearly the same thing, and Harmony's text and example agree.

## Single spells

### Absorption lasts its whole duration

_6.2.0, [#1347](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1347)_

- **Rules:** each point soaks up 1 point of Rune magic or 2 of other magic, and a spell too strong for it takes effect (RBM p.10). Whether the points are used up isn't said.
- **Decision:** it isn't used up. Until it ends, it soaks up every spell it is strong enough for.
- **Other reading:** each soaked spell uses up points until none are left.

### Absorption gives 1 magic point per point of spirit magic or sorcery

_6.2.0, [#1347](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1347)_

- **Rules:** 1 point of Rune magic becomes 2 magic points. Nothing is said about other magic (RBM p.10).
- **Decision:** other magic becomes 1 magic point per point.
- **Why:** it keeps 1 Rune point worth 2 points of other magic, as in the rest of the spell.

### Absorption's extra magic points are cut to the maximum

_6.2.0, [#1347](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1347). Differs from the rules._

- **Rules:** when the spell ends, magic points above the caster's current POW are lost (RBM p.10).
- **Decision:** magic points above the caster's _maximum_ are lost.
- **Why:** the maximum can differ from POW, through effects or for creatures without POW.

### Combined Disruptions meet defenses as one spell

_6.2.0, [#1227](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1227)_

- **Rules:** Multispell can combine Disruptions into one attack (RBM p.66). How that meets Countermagic isn't said.
- **Decision:** it counts as one spell with the combined points, so three Disruptions count as 3 points.
- **Other reading:** each Disruption meets Countermagic as its own 1-point spell.

### Bear's Skin adds to worn armor until it is taken off

_6.2.0, [#1384](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1384)_

- **Rules:** the fur can't be layered with armor unless the armor is built for the extra SIZ (RBM p.15).
- **Decision:** the fur and worn armor are added together. A note on the effect says to take off armor that doesn't fit.
- **Why:** the system can't know which armor is built for it.
- **Other readings:** the fur only counts on locations without armor.

### A 3-point Create Market is as strong as Warding 1

_6.2.0, [#1378](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1378)_

- **Rules:** each point gives 1 Countermagic, 2 Spirit Screen and 1D3 damage (RBM p.36), but six Create Markets combined do 6D3 (Create Great Market, RBM p.35). Core p.324 calls the spell mostly identical to Warding 1.
- **Decision:** the 3 points it costs give Countermagic 1 and 1D3 damage. Each extra point adds the same again, or area.
- **Other readings:** every point counts, so 3 points give Countermagic 3 and 3D3.

### The GM says who enters a Create Market with hostile intent

_6.2.0, [#1378](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1378)_

- **Rules:** the market reacts to anyone entering with hostile intent, whichever side they are on (RBM p.36). Intending to steal from the caster counts (Q&A).
- **Decision:** the GM is told who enters and picks those with hostile intent. Only they set off the alarm and take damage.
- **Why:** a hostile token may only want to trade, and a friendly one may plan a theft.
- **Other readings:** going by whether the token is hostile to the caster, as we do for Warding, which reacts to the caster's enemies.

### Create Market protects everyone inside

_6.2.0, [#1378](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1378)_

- **Rules:** its Countermagic works against spells cast in from outside (RBM p.36). Whether it leaves out the caster's enemies isn't said.
- **Decision:** everyone in the market is protected. Warding leaves out the caster's enemies.
- **Why:** the market is neutral ground.

### Create Market's extra points are split when it is placed

_6.2.0, [#1378](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1378)_

- **Rules:** each point beyond the third adds strength or another 100 square meters (RBM p.36). When the caster chooses isn't said.
- **Decision:** the caster chooses when placing the market, and can put some points in each. The choice is then fixed.

### Coordination gives Dodge and Jump only the flat bonus

_6.2.0, [#1383](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1383)_

- **Rules:** +3 DEX, −1 strike rank and +5% to Agility, Manipulation and Stealth skills (RBM p.111). The Q&A says these are flat and don't follow from the new DEX.
- **Decision:** the chances of Dodge and Jump that come from DEX don't rise with the 3 DEX. They get the +5% like other Agility skills.

### Dispel Magic and Dismiss Magic take spells that protect their target first

_6.2.0, [wiki #62](https://github.com/sun-dragon-cult/fvtt-module-wiki-rqg-private/issues/62)_

- **Rules:** without a named target, defensive spells go first (RBM p.44, p.112). Which spells are defensive isn't listed.
- **Decision:** spells that protect their target from attacks, spells or spirits: Absorption, Bear's Skin, Countermagic, Earth Shield, Fearless, Protection, Reflection, Shield, Shimmer, Spirit Block and Spirit Screen. Each effect has a "Defensive Spell" checkbox, so other modules and GMs can mark theirs.
- **Other readings:** Berserker gives Countermagic, but is mainly an attack spell, so it isn't included.

### Earthpower's POW stays, but only replaces lost POW

_6.2.0, [wiki #61](https://github.com/sun-dragon-cult/fvtt-module-wiki-rqg-private/issues/61)_

- **Rules:** the POW disappears at the end of the spell's duration (Core p.327), but the spell is Instant and the Red Book leaves that sentence out (RBM p.44). POW that hasn't been depleted doesn't increase (Q&A).
- **Decision:** the POW stays. The caster says how much lost POW to restore, up to 1 for the first 3 Rune points and 1 for each extra one. The magic points can go above the maximum.
- **Why:** the Red Book wins over Core on magic, and the limit to lost POW stops it from being used to gain POW.
- **Other readings:** the POW goes away after 15 minutes or when the danger is over.

### Extension leaves the timing to the GM

_6.2.0, [#1379](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1379)_

- **Rules:** Extension and the spell it extends are cast by the same person in the same melee round (RBM p.49).
- **Decision:** only 15-minute Rune spells by the same caster can be extended. The round isn't checked.
- **Why:** applying the spells takes a few clicks, so a strict limit could refuse a valid cast.

### Fearless takes away Demoralize

_6.2.0, [#1387](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1387)_

- **Rules:** Fearless gives immunity to fear, including Demoralize (RBM p.51). What happens to a Demoralize that is already there isn't said, but the Q&A lets Fearless counter a creature's Demoralize effect.
- **Decision:** casting Fearless removes a Demoralize spell on the target, and new ones are stopped.

### Fireblade can't be cast on a weapon with True Sword

_6.2.0, [#1388](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1388)_

- **Rules:** the Q&A says True Sword would probably end a Fireblade. It doesn't cover the opposite order.
- **Decision:** True Sword replaces Fireblade, and Fireblade has no effect on a weapon that has True Sword.

### Harmony and Inviolable remove weaker emotion spells

_6.2.0, [#1206](https://github.com/sun-dragon-cult/fvtt-system-rqg/pull/1206)_

- **Rules:** they counteract emotion-affecting spells that are weaker than they are (RBM p.56, p.61). Asked whether an equal spell counts, the Q&A only says that the spell isn't dispelled, but its effects are removed.
- **Decision:** an equal spell isn't counteracted, so Harmony 1 doesn't stop a Demoralize, which is also worth 2 points of spirit magic. A weaker spell is removed for good.
- **Why:** the text says weaker. Removing the spell is simpler than holding it back, and it rarely matters, since most of these spells don't outlast Harmony's 15 minutes.
- **Other readings:** the weaker spell is only held back, and returns if Harmony ends first.

### Light and Lantern fade beyond their range

_6.2.0, [#1407](https://github.com/sun-dragon-cult/fvtt-system-rqg/pull/1407)_

- **Rules:** Light and Lantern light an area of 10 m (RBM p.117) and 12 m (RBM p.116). Outside the light to read by, Search drops 5% per meter (Core p.152).
- **Decision:** the printed area is bright light, and dim light reaches 14 m further.
- **Why:** after 14 m the drop reaches the −70% of night, so the light no longer helps.

### Lock and Detect Honor aren't stackable

_6.2.0, [#1385](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1385). Differs from the rules._

- **Rules:** both are printed as Stackable (Lock: RBM p.63), but nothing says what more Rune points would do.
- **Decision:** they can't be stacked.
- **Why:** stacking would only waste Rune points. Lock gets its strength from magic points.

### Sleep ends for spells that are resisted

_6.2.0, [#1391](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1391)_

- **Rules:** the sleeper wakes if injured or if a hostile spell is targeted on them (RBM p.119). Which spells are hostile isn't said.
- **Decision:** a hostile spell is one the target gets a resistance roll against, even if they resist it. Fanaticism, Flight, Teleportation and Sleep don't count. A spell stopped by a defense like Countermagic doesn't wake the sleeper.

### Visibility can't be dispelled

_6.2.0, [#1381](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1381)_

- **Rules:** Visibility isn't subject to the normal rules for Dispel, Neutralize or Dismiss Magic (RBM p.122). What applies instead isn't said.
- **Decision:** Dispel Magic and Dismiss Magic don't offer it, like Lock (RBM p.63) and Ban (Q&A), which can't be dispelled at all.

### Mindblast stops its victim from acting

_6.2.0, [wiki #61](https://github.com/sun-dragon-cult/fvtt-module-wiki-rqg-private/issues/61)_

- **Rules:** INT is 0 and the victim is in a vegetative state (RBM p.64). What that prevents isn't said.
- **Decision:** they can't attack, defend or cast spells, as with Sleep. On a target without a head, the damage of a special success strikes a random location.

### Morale ends at 06:00 or 18:00

_6.2.0, [#1390](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1390)_

- **Rules:** it lasts until sunrise or sunset, whichever comes first (RBM p.66). The time of day isn't given.
- **Decision:** the sun rises at 06:00 and sets at 18:00 world time, all year.

### Shake Earth covers a circle

_6.2.0, [#1168](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1168)_

- **Rules:** only the size of the area is given, not its shape (RBM p.77).
- **Decision:** a circle with that area.

### Turn Undead befuddles when the undead resists

_6.2.0, [#1389](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1389)_

- **Rules:** the text says to use the results table if the caster succeeds, but the table also has rows for a failure and a fumble (RBM p.101). The Q&A says the table gives benefits on a failure.
- **Decision:** the undead is befuddled when the caster's roll against it fails. A fumble does nothing.

### A ward's alarm is heard within 500 m

_6.2.0, [#1168](https://github.com/sun-dragon-cult/fvtt-system-rqg/issues/1168)_

- **Rules:** crossing a ward sets off a loud noise. No range is given (RBM p.102).
- **Decision:** 500 m, stopped by walls that block sound. Sanctify's alarm works the same way.

## Left to the GM

The system doesn't enforce these, because the rules leave too much open.

- **Dispel Magic and Dismiss Magic:** the target's owner picks which spells are removed. The dialog only suggests a selection.
- **Restore Health** restores lost characteristic points, except those lost to death (RBM p.75) or Divine Intervention (Q&A). The system doesn't record losses, so whoever applies the spell must not go above the value before the loss.
- **Command (cult spirit):** a spirit that resists acts in accordance with its nature (RBM p.30). Only an elemental turns hostile to the caster (RBM p.91), so only that is automated. An elemental is recognized by its rqid.
- **Sever Spirit** has no effect on undead (Q&A). The system can't tell who is undead, so the message about the death says so instead.
- **Fanaticism** only allows attack spells (RBM p.114), but which spells those are isn't listed.
- **Inviolable** only affects members of Ernalda, her associated cults and husband-protectors (RBM p.61, Q&A). The card lists everyone the roll overcame, and the GM applies it to those members.
