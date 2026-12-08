# MK-Shadowdark

Quality-of-life tools, combat automation, party management, and themed sheets for **Shadowdark RPG** on **Foundry VTT**.

## Compatibility

- Foundry VTT v13+ (verified with v14).
- Shadowdark RPG system 4.0.0+ (verified with 4.0.6).
- Boat and Bastion sheets support Item Piles integration.

## Installation

Install the module in Foundry using this manifest URL, then enable it in your world:

```text
https://github.com/fchrysoulas/MK-Shadowdark/releases/latest/download/module.json
```

For manual installation, download the [latest module ZIP](https://github.com/fchrysoulas/MK-Shadowdark/releases/latest/download/mk-shadowdark.zip).

## Getting started

- **Settings:** open **Configure Settings → Module Settings → MK-Shadowdark** to configure individual features.
- **Group, Boat, or Bastion:** create an Actor and choose the corresponding type.
- **GM Screen (MK-SD-GM-Tools):** GMs open it with the **shield** button in **Token Scene Controls**; its gear button opens generator and encounter settings.
- **Isometric board:** the GM uses the **chessboard** button to toggle the Scene overlay and the **sliders** button to open its settings.
- **In-app help:** use the sheets' **i** buttons for controls, assignment rules, and activity details.

## Features

### Character sheets and downtime

The Character Dashboard and its matching Item sheets are provided by the separate **MK-SD-Character-Sheet** module. Enable it alongside MK-Shadowdark to retain Detailed Wounds, Quickdraw, and shared-inventory integration. Select **MK-SD-Character-Sheet: Character Dashboard** in a character's Sheet Configuration. Existing dashboard settings, equipment/Quick Slot assignments, and sheet selections migrate when an active GM loads the new module.

| Feature | Summary |
| --- | --- |
| Character Sheet Tweaks | Native sheet enhancements, clearer weapon properties, and configurable styling. |
| Summary Bar | Compact HP, Luck, ability, rest, and inventory controls, with a sheet-collapse option. |
| Downtime Points (DTP) | The hourglass button ("Downtime activities" on hover) opens Spiritualism, Skulduggery, Martial Training, Magical Research, and Learning Skills activities through native check dialogs; tracks downtime balances. |
| Learning Skills | Supports paid trainers or another player character in a shared group as teacher, with DTP costs and shared-treasure payment options where applicable. |
| Carousing | GM-managed events with individual or group rolls, contributions, automatic XP/DTP/Luck updates, and campaign-time advancement. An interrupted event shows the GM which character updates were confirmed and whether campaign time needs checking. |
| Weapon Downtime Upgrades | GM controls for weapon-specific hit bonuses, damage bonuses, and damage-die increases. |

The Downtime activities menu excludes Carousing. Spiritualism includes **DC 15* Pray to the Gods** to gain a blessing and **DC 12* Spiritual Strengthening** to gain **2 XP**. Both charge the standard starred fee of **10 gp × PC level**, plus 1 DTP per attempt. Skulduggery does not include the DC 15* global-rumor option. Martial Training shows only the character's class HD tier and preselects the highest of INT, STR, and DEX; the choice remains editable. Magical Research appears only for spellcasters and shows only options for their class's spellcasting ability. The general **Create a potion** option is removed for all spellcasters; the separate **Potion of Healing** option remains for WIS and CHA casters. Learning Skills lists only visible player-character teachers who share a group with the learner; paid trainers remain available.

Spiritualism's **DC 9* Gain favor with a local church** increases your renown by **1 point**. Skulduggery's **Gain a world rumor** is **DC 18*** and charges the standard starred gold fee.

### Combat and spellcasting

#### Optional Renown rules

Enable **Module Settings → MK-Shadowdark → Renown → Enable Renown Rules** (off by default). The rule uses Shadowdark's native Renown field without a cap. Newly created PCs start at their CHA modifier, including negative values. Existing scores are not reset, and later CHA changes do not recalculate Renown. Each level gained adds 1 Renown in the same actor update; losing a level does not remove Renown.

The Renown box header displays the current **+0 / +1 / +2 / +3 bonus** on both native and Character Dashboard sheets. Click it for tier benefits and controls. The tiers are **3 or less: +0**, **4–7: +1**, **8–11: +2**, and **12+: +3**. The GM can record the listed public honors, extravagant spending, triumphs, humiliations, legal trouble, fashion mistakes, cultural faux pas, and offenses as explicit ±1 events. **Initialize from CHA** offers a confirmation before replacing an existing score. These narrative events are not inferred from inventory purchases, chat text, or carousing outcomes.

The GM can open the separate **Carousing** event window from the Renown controls; it remains absent from the Downtime activities menu. Carousing adds each PC's Renown bonus automatically. A shared roll uses the selected roller's bonus, not the sum of the party's bonuses; DTP eligibility includes the bonus. The event-bonus field does not need to include Renown manually.

Use **Roll reaction** from the Renown rules window, or reroll a reaction on an encounter card. Select the character and explicitly check **Recognized here** to add Renown; CHA is a separate optional modifier. Encounter-service callers may pass `reactionActorUuid` and `reactionRecognized: true`. Natural double 1s on the reaction's 2d6 always produce **Hostile**, even if modifiers or a custom reaction table would otherwise improve the result. Disabling the setting removes the header bonus and leaves native Renown values unchanged.

| Feature | Summary |
| --- | --- |
| Auto Damage | Applies targeted native attack and spell damage or healing, including damage traits and optional token feedback. |
| Damage Traits | Property-based Resistance, Immunity, and Vulnerability for weapons, spells, and NPC attacks. |
| Sundering | Requires Auto Damage. The GM can set the decision time from 10 to 120 seconds under Auto Damage. Eligible characters have 10 seconds by default to sacrifice equipped Sundering gear and cancel incoming melee damage. Closing the prompt or letting it expire accepts the damage. |
| Targeting Assistant | Keeps attack and spell targets valid, supports multiple targets, and automatically targets the caster for Self spells. |
| Spell Area Templates | Places cubes, lines, circles, or straight walls to select affected tokens before casting, including sized bases on the isometric board. Near cubes are 6 × 6 cells; Far lines are 12 × 1. |
| Spell Effects | Applies linked Spell Effect items to successful spell targets and removes Focus-linked effects when Focus ends. |
| Focus Tracker | Tracks active Focus spells, capacity, maintenance checks, and spell loss, with sheet and chat controls. |
| Targeted Spell DC | Uses target Active Effects to set the spellcasting DC; multiple targets use the highest applicable value. |
| Death Timer | Centered, slightly translucent portrait controls for dying characters, death checks, damage penalties, and native Dead status. |
| Detailed Wounds | GM-managed player injuries from one d100 table: 1-40 is Just a Scar; 41-100 determines location and injury, with an independent injury list, automatic penalties, timed recovery, and a scar-roll prompt at 0 HP. |
| Initiative | Individual player initiative with one shared hostile NPC roll and enemy turn. |
| Morale Automation | Checks a hostile force at half strength, or a solo enemy at half HP; supports a morale leader, immunity, and Fleeing status. |
| Land Battle | Scene-saved hex battlefield for warband NPCs, with drag-and-drop deployment and movement, one unit per hex, reserves, rounds, independent HP, and recorded battle outcomes. |
| Torch Attack | Runs torch attacks through Shadowdark's native attack workflow. |
| Brawl | Melee weapon entry: attacker STR opposed by the defender's choice of STR or DEX, using native check dialogs. Both sides reroll ties until there is a winner, who can do whatever makes sense in the scene. Requires an active GM. |

Target one other token and click the **Brawl** weapon row in the native melee/attack list or Character Dashboard. Both brawlers must be on the current Scene. The defender's owner or GM chooses STR or DEX from the defense prompt. After both rolls, a new result card appears below them in chat. The rolls and result card respect the visibility selected in the native dialogs. When that visibility excludes the next roller, their owner receives a separate whispered prompt with no roll totals. On a tie, the attacker's owner or GM clicks **Reroll attacker STR**, then the defender makes a new STR or DEX check. Repeat ties until one side wins. The result card highlights the winner in green and gives examples such as grappling, shoving, or inflicting 1d4 damage. The table decides what makes sense in the scene and handles any effects, movement, or damage.

On a spell's **Details** tab, use **Spell area template** to keep automatic core presets, configure a custom area, or choose manual token targets. Place or aim the preview, rotate with **R**, and confirm to open the normal casting dialog. **Escape** cancels and restores earlier targets. You can exclude affected creatures when the spell limits its targets. **Fire Wall** selects six connected cells (30 ft), can bend, and needs no creature targets. A successful cast creates one shaped tile with animated fire; a GM must be online. The animation needs no extra modules, respects reduced-motion settings, and can be disabled with **Animated fire** on a custom contiguous-wall template. With Focus Tracker enabled, the tile disappears when the caster fails a Focus check or chooses **End Focus**. The GM can also move or delete it in Tile Controls. Available with Targeting Assistant enabled; ongoing damage, elevation, and wall blocking remain GM-managed.

#### Land battles

Open a Scene and choose the **chess knight** button (**Land Battle**) in Token Scene Controls. The GM chooses Allies or Enemies, then drops NPC actors representing warbands onto empty hexes or into Reserves. Each drop creates a separate battle unit, so several companies can use the same NPC. Move units by dragging and dropping them onto empty hexes. After a drop, the miniature travels gradually along a shortest open route, one hex at a time. Occupied hexes block passage and drops; unreachable destinations are rejected. Click a unit to select it for inspection or editing. Travelling units finish their animation before they can be dragged again. Terrain angle changes and sheet refreshes preserve movement progress, and reduced-motion preferences skip the animation. Reserves also accepts units withdrawn from the field.

The battlefield defaults to a top-down view. In **Battle setup**, set **Terrain angle (°)** from 0 to 80 and **Save** to tilt the ground; 0° restores top-down. The angle is saved per Scene and shared with all viewers. Army tokens display as full standing miniatures, with their bases anchored to their hexes and their figures and labels upright at every angle. Transparent token artwork is shown in full. New deployments use the NPC's token texture, falling back to its portrait. Terrain painting, deployment, and movement follow the configured angle.

Double-click a miniature, occupied hex, or reserve unit to open its source NPC sheet, subject to the viewer's normal actor permissions. Single clicks select units and preserve their positions.

Miniature labels include an HP bar and current orders; reserves also show orders and defeated units. Selected or hovered miniatures stay above nearby figures so their labels remain visible. Battle setup, Terrain, and Battle log keep their expanded or collapsed state while the board refreshes. Keyboard selection retains focus, and observers can use the selected unit's **NPC sheet** button with their normal actor permissions.

The GM can open **Terrain**, choose a preset, select **Paint tiles**, and click hexes to assign textures. Presets include clear fields, hills, a river, forest clearing, pond, dirt, snow transition, and farmland. Use the folder button to browse or upload other textures. **Tall hex tile (256 x 384)** preserves the supplied tiles' vertical overlap for hills and trees; **Flat texture** clips ordinary images to the hex. **Fill map with this texture** applies the brush to every hex, **Erase tiles** restores individual hexes to the plain grid, and **Done** returns to unit selection and drag-and-drop. Textures and terrain types are saved per Scene and follow its terrain angle. Painting preserves units and battle stats; terrain effects on movement or combat remain manually adjudicated. Artwork credits and original source terms are in [the terrain attribution](assets/land-battle/terrain/ATTRIBUTION.md).

Select a unit to edit its battle HP, AC, level, army, orders, and notes. Resolve attacks and morale at the table using your warband rules, then use **Warband resolution** to choose the opposing unit, record damage, and optionally mark it Routed. The acting unit becomes Spent; already routed units stay Routed until the GM changes their orders. **Next round** readies spent units while preserving routing and HP. A result submitted after its displayed round has ended is rejected so the GM can review the current round before recording it again. Rolls, movement allowances, attack ranges, and morale thresholds are adjudicated manually. The battle log keeps the latest 60 results and roster events.

**Battle setup** names the battlefield and sizes each dimension from 4 to 24 hexes. Set **Hex size (px)** from 48 to 240 pixels, then **Save**, to adjust the height of an untilted hex (96 pixels by default). The grid, miniatures, and base markers scale together; existing units keep their hexes. Adjust **Token scale (%)** from 25% to 200% (100% by default) to resize miniature artwork independently of the hex size. Figures stay anchored to their hexes and labels remain readable at every terrain angle. Withdraw units from outer hexes before reducing the number of rows or columns. Each Scene stores its own battle, hex size, terrain angle, and token scale, which players can open and inspect. An active GM serializes changes, including requests from other GMs. Battle units keep separate stats and positions; changes here preserve the source NPCs, tokens, ordinary Combat, and encounter services.

#### Detailed Wounds

The character sheet's **Wounds** box shows two counters: **Scars first**, then **Wounds**, including **0** when empty. Click it to open the detailed list, where each entry shows its injury, location, consequence, and remaining duration. Players can view the counters and list, but **only the GM can add or remove injuries or edit/reset scars**. There is no paperdoll, condition history, location counter, or incremental severity. Every scar roll applies its own table result, even when another injury already affects the same location; it does not replace or worsen that injury.

In the Wounds window, the GM can choose a wound from the **Enduring wounds** or **Other wounds** list, select its location, and click **Add Wound** without a random d100 roll. Permanent limb losses and partial finger loss are available; the GM chooses the affected side and, for fingers, the number lost. Timed durations and temporary maximum-HP reductions roll normally when required. Missing limbs cannot be selected again. Manual additions do not increase the scar counter.

Each **Just a Scar** result (1-40) increases that character's **Scars** counter by **1**, without creating an active injury. The GM can **Save** an edited whole-number count or **Reset** it to 0 in the Wounds window. Older characters start at 0 unless the GM enters their historical count; previous chat results are not retroactively counted. Editing scars does not change wounds, penalties, or HP.

When a Player character drops from **positive HP to 0 HP**, the **active GM** receives a **Roll Scar** prompt. Confirming rolls **1d100** once; **Not Now** or closing it does not roll. Repeated updates while HP remains 0 do not prompt again. Healing above 0 and dropping again rearm the prompt. NPCs, inactive features, and characters already at 0 on reload do not trigger it. This works independently of the Death Timer setting and also handles unlinked character tokens. **Roll Scar** remains available in the list for manual GM rolls.

Each scar roll posts a public Shadowdark dice card showing **1d100** and its **rolled total**, alongside the injury description. The message retains the native roll for dice inspection and Dice So Nice integration.

| d100 | Location | Injury |
| --- | --- | --- |
| 1-40 | - | Just a Scar |
| 41-46 | Right Arm | Crippling Pain |
| 47-52 | Left Arm | Crippling Pain |
| 53-58 | Body | Crippling Pain |
| 59-64 | Right Leg | Crippling Pain |
| 65-70 | Left Leg | Crippling Pain |
| 71-76 | Body | Shattered: one piece of gear you wield is destroyed |
| 77-78 | Body | Stubborn Bleed: lose 1d4 HP per round for 1d4 rounds |
| 79-80 | Head | Bell Rung: utterly disoriented for 1d4 rounds |
| 81-82 | Head | Sand Everywhere: blinded for 1d4 rounds |
| 83-84 | Body | Lingering Wound: temporarily lose 1d4 maximum HP |
| 85-86 | Body | Ruptured Organ: permanently lose 1 point of CON |
| 87-88 | Limb | Severed Tendon: permanently lose 1 point of DEX; 1d4: 1 Leg, 2 Arm, 3 Foot, 4 Hand |
| 89-90 | Limb | Torn Muscle: permanently lose 1 point of STR; 1d4: 1 Leg, 2 Arm, 3 Foot, 4 Hand |
| 91-92 | Head | Disfigured: permanently lose 1 point of CHA |
| 93-94 | Head | Brain Damage: permanently lose 1 point of INT |
| 95-96 | Head | Ringing Ears: permanently lose 1 point of WIS |
| 97 | Head | Blinded: lose an eye; DISADV on sight-based checks |
| 98-99 | Limb | Lop: 1d4, 1 Leg, 2 Arm, 3 Foot, 4 Hand |
| 100 | Head | Instant Death |

**Crippling Pain** applies **-1 CON only**, regardless of location. Arm injuries do not force held items to drop, and leg injuries no longer cause a fall prone.

**Shattered** (71-76) destroys one piece of wielded gear. The GM chooses the affected item and resolves its inventory change; no item is selected or deleted automatically, and no ability penalty is applied. **Ruptured Organ** (85-86) applies a permanent **-1 CON** penalty through the consolidated wound effect.

**Severed Tendon** (87-88) and **Torn Muscle** (89-90) each have a **2% chance**. Each rolls **1d4: 1 Leg, 2 Arm, 3 Foot, 4 Hand**, then **1d2** for right or left if both sides remain eligible. The selected limb and follow-up roll remain in chat and the injury description. These are permanent **-1 DEX** and **-1 STR** injuries respectively, not amputations or finger loss, and do not reduce usable hands or add mobility restrictions. Existing saved tendon and muscle injuries keep their locations without rerolls.

**Lost Arm**, **Lost Leg**, **Lost Foot**, and **Lost Hand** each apply permanent **-1 DEX, -1 STR, and -1 CON** penalties and retain their limb-use restrictions. Partial finger loss remains **-1 DEX only**; reaching four fingers lost becomes Lost Hand and adds its STR/CON penalties once. Tendon and muscle injuries do not remove a limb and do not receive an extra CON penalty. **Lop does not cause bleeding or periodic HP loss**. The active GM refreshes saved limb-loss penalties on reload without rerolling or changing the injuries.

**Body - Crippling Pain** has a **6% chance** (53-58), applying the existing **-1 CON** penalty. Rolls 1-40 are harmless scars: they increment the Scars counter and post the result to chat without adding a condition or altering existing injuries. The base probabilities are **40% harmless scar**, **44% non-permanent injury**, **15% permanent injury**, and **1% instant death**. Base condition chances remain **40% OK**, **40% Wounded**, **19% Critical**, and **1% Destroyed**.

**Bell Rung** records disorientation for **1d4 rounds**, without an additional blanket disadvantage. **Sand Everywhere** supplies temporary blindness for **1d4 rounds**. Timed entries expire individually; blindness remains while any Sand Everywhere entry is active, and expiry never removes another source of blindness. **Stubborn Bleed** rolls **1d4 rounds**, then a fresh **1d4 HP loss** at each completed Combat round, including its last. There is no immediate damage or CON penalty. The active GM uses native Shadowdark damage and Death Timer handling; persisted per-injury claims prevent duplicate damage. Uncertain pending native damage is retained for GM review rather than replayed. Rest-based legacy injuries still use completed days of rest, and the wound-recovery API supports manual round advancement outside Combat.

**Lop** has a **2% chance** and rolls **1d4** for Leg, Arm, Foot, or Hand, followed by **1d2** for the side if both remain eligible. Already missing limbs cannot be lost again; an unavailable result is reported without a replacement roll. Hand rolls **1d4 fingers** and tracks that explicit loss per hand. Losing 4 fingers, immediately or cumulatively, becomes Lost Hand. This is Lop's specific rule, not location severity progression. An arm or leg loss subsumes its missing hand or foot without clearing unrelated injuries at that location. Limb losses remain Critical, retain their ability penalties, and reduce usable hands or restrict mobility as appropriate.

All ability and maximum-HP penalties share one consolidated **Wound Penalties** effect. Independent injuries contribute their own penalties; removing an entry removes only its contribution. **Lingering Wound** rolls **1d4 once** and temporarily reduces maximum HP by that stored amount **until the GM removes the wound**. It has no automatic round or rest-day expiry. Removing it restores the maximum without healing current HP; applying or refreshing it does not deal damage or repeatedly deduct HP. Multiple Lingering Wounds keep separate rolled amounts. Existing saved Lingering Wounds retain their prior 1-HP reduction without a retroactive roll, but are now temporary/removable. **Blinded** means one lost eye with sight-based disadvantage, not full blindness. Broken Arm, Broken Leg, Lost Tongue, and standalone Lost Foot are not new table results; Foot remains part of Lop.

On reload, the active GM migrates existing active wounds into independent list entries, preserving injuries, amputations, finger counts, remaining recovery durations, and pending bleed claims without rerolling them. Old per-location histories and hit counters are no longer part of the list. Retired head names keep their revised outcomes; old Broken Jaw, fractures, and Internal Organ Bleeding remain legacy injuries without new retroactive blindness or periodic damage.

### Equipment and tokens

| Feature | Summary |
| --- | --- |
| Editable Quantity | Direct quantity editing in inventory lists. |
| Equipment Hands | Checks weapons, shields, and other held gear against the character's available hands. |
| Quickdraw | Marks ready items, highlights inventory entries, and supports configurable limits such as `max(1, @dex.mod)`. |
| Token Equipment Display | Displays held and Quickdraw gear around tokens, with configurable appearance and click actions. |
| Corpse Token Automation | Replaces dead NPC token artwork and restores the standing token when revived. |
| Token Shadows | Adjustable shadows beneath tokens, with controls for size, offset, opacity, and blur. |
| Isometric Encounter Board | Scene overlay using actual tokens, snapped creature bases, occupied-cell collision checks, and live movement and engagement ranges. |

#### Isometric board controls

Choose **6 × 6 through 18 × 18 cells**, each representing **5 ft**. Adjust tilt, rotation, grid color, and opacity; use **Move Grid** and drag its corners to change width and height independently without changing the cell count. **Fit scene** resets the board view.

Drag the settings panel by its title bar to reposition it; its location is remembered on this client. Controls are grouped into **Grid layout**, **Appearance**, and expandable **Token ranges**. Move tokens by dragging them on the board.

Controls are GM-only; players see the board and drag their own tokens normally. Bases scale with token width. Nearby enemies highlight red during dragging, and movement lines and destination outlines appear only while dragging. Selected tokens use an animated arrow.

### Party and campaign management

| Feature | Summary |
| --- | --- |
| Group Sheet | Shared party workspace for active members, status, treasure, inventory, activities, and linked campaign assets. |
| Shared Inventory | Drag gear from an owned character into Shared Items to deposit all or part of a stack. Group observers can deposit and withdraw gear through the active GM. Items from the directory or a compendium are copied. |
| Traveling | Assign Pathfind, March, Lookout, and Scavenge; submit native checks through Prompt Travelling and reveal progress at activity breakpoints. |
| Camping | Assign Bed Down, Cook, Craft, Entertain, Scavenge, Hunt, Keep Watch, and Predict, with resource handling and reset controls. |
| Party Roles and Roster | Manage marching order, exploration roles, watches, hirelings, warbands, mounts, assignments, and weekly payroll. |
| Boat Actors | Sheets matching the Group and Bastion appearance for hull HP, AC, ship cost and automatic repair estimates, crew, passengers, cargo, and ship notes; link boats to a Group Sheet. Overview includes editable native Attacks, Special Attacks, and Features, with attack rolls and item drops. |
| Bastion Actors | Stronghold sheets for construction, upgrades, defenses, warband wages, and an optional 100-slot Vault. |

Traveling, Camping, marching order, and watches are managed in the Group Sheet. Group, Boat, and Bastion sheets share Dark and Light themes, compact portrait headers, and bordered panels. Each sheet type saves its theme separately per client, using the sun/moon header button or the Appearance settings. Boat AC and current/maximum Hull HP stay together in the header across tabs.

On the Boat **Overview**, vessel class, speed, and ship cost appear above the crew, cargo, and passenger capacities on the left. The attack rows work like Shadowdark’s NPC sheet. Click an attack or a special attack with an attack bonus to roll. Click a feature or a special attack without an attack bonus to show its item card in chat. Right-click a row to edit or delete the item. A damaged hull shows the cost of a full repair. Each HP costs the ship price divided by maximum hull HP, rounded down to whole gp. The GM can choose **Repair Hull** to preview and restore fewer HP. The table handles payment.

The boat shows speed beside the vessel type. Boat dialogs and cargo menus follow its selected theme. Attack rows use the NPC sheet format: count, bold name, attack bonus, and damage on the first line, followed by attack type, range, damage, and Properties in a smaller italic line. Expanded attack descriptions stay open when the sheet refreshes.

**Aboard** separates trained crew from passengers. Passenger capacity equals **maximum hull HP**; hull damage does not reduce it. Passengers and their standard carried equipment use no Boat Cargo slots. Drop individuals or an active Group onto Passengers; NPC trained-crew rows support a Count. Roles are **Captain**, **Helmsman / Pilot**, **Sailor / Oarsman**, **Navigator**, **Lookout**, **Marine / Guard**, and **Passenger**. Roles describe duties, and one person can cover additional duties without extra staffing requirements. Assigning someone to Crew means they are trained; marines and guards remain passengers unless also trained. Existing custom role names are preserved. Move people between rosters, Disembark them, or Undo the last disembark.

Only boats with the **Crew** or **Crew (C)** Property require trained operators. Drop that Property into the Boat Overview Properties section, then set **Minimum trained crew** for that boat (default **4**). Older NPC vessels may represent Crew as an NPC Feature, and their minimum is editable on the Group boat card. Below the minimum, effective movement shows **Cannot move** and token movement is blocked. Boats without Crew have no trained-crew movement requirement. The former half-speed and blanket disadvantage rules are removed. Older Group warbands use 20 passenger places each and never satisfy the trained-crew requirement.

Group **Inventory**, Bastion **Vault**, and Boat **Cargo** share Bastion-style cards: one per stored Item, with its name below the image and its full quantity displayed as a number inside the image. Click to open its sheet; right-click for **Edit** or **Delete**. Deletion confirms the displayed quantity. Group item management is GM-only; Boat and Bastion owners can manage their items. Drag a card onto another actor to move the stored stack. The Boat Transfer menu action has been removed. On **Effects**, inspect effects and conditions or expand **Active Effects** to manage individual effects and add predefined effects, as on an NPC sheet. On **Notes**, boat owners can edit and save the ship log with the same rich-text editor as on the PC sheet.

Group Inventory, Boat Cargo, and Bastion Vault moves and deletions use the active GM, who processes requests in order and rechecks ownership, item quantities, and storage capacity.

### GM tools and generators (MK-SD-GM-Tools)

The tools in this section are provided by the separate **MK-SD-GM-Tools** module. Enable it to use the GM Screen, generators, source-table tools, and Time Passes. MK-Shadowdark supplies optional Group status and legacy encounter services; existing Scene assignments, GM pins, and tool settings migrate in the new module.

| Feature | Summary |
| --- | --- |
| GM Screen | Four zones: Active Party, Quick Actions, Pinned Documents, and Tables, with Scene context controls above them. |
| Scene Context | Scene-owned Encounter Zone, Terrain, Danger, and Period selections; dropdown changes save automatically. |
| Manual Encounter Zone Rolls | Rolls the selected zone and terrain tables, plus configured Danger Level, Starting Distance, and Activity tables, into a GM Journal. |
| Encounter Staging | Preview creature counts, formations, spacing, and visibility before Deploy; optionally add tokens to Foundry Combat. |
| NPC Generator | Creates NPCs with generated names, traits, and ability scores. |
| Monster Generator | Previews generated combat traits, qualities, strengths, weaknesses, and mutations before creating an NPC. |
| Magic Item Generator | Previews type, qualities, and personality before creating a magical Item. |
| Trap Generator | Previews trap results from three separately assigned RollTables before creating a Journal. |
| Hazard Generator | Previews hazard results from its own three assigned RollTables before creating a Journal. |
| Tavern Generator | Generates a named tavern with its defining trait, wealth, food, drinks, and GM notes. |
| Shop Generator | Generates a shop's name, quality, stock, distinguishing trait, and interesting customer. |
| Create Location | Previews a descriptor, location, and feature from linked tables before creating a Journal. |
| Pinned Documents | Per-GM shortcuts to Journals, Actors, Items, and RollTables; removing a pin preserves the original document. |
| RollTable Browser | Searches and rolls existing world RollTables, grouped by their Foundry folders. |
| Source Tables | Imports supported tables from owned source files into world RollTables. |
| GM Screen Transfer | Exports and imports Scene encounter and generator configuration, with RollTable reference remapping. |
| Time Passes | Public 1d6, 2d6, or 3d6 roll after a synchronized splash. Any die showing 1 displays the ENCOUNTER! skull as a visual cue only. |

Configure linked RollTables through **GM Screen → gear**. Encounter, Trap, and Hazard tables have separate assignments. Encounter rolls are manual; Foundry world time and Combat track time and rounds. Time Passes operates independently of Group Time and encounter automation.

To show just the configured **Time Passes** splash to connected players, run this Foundry **Script** macro as GM with **MK-SD-GM-Tools** enabled. It skips the dice roll and leaves world time unchanged.

```js
const timePasses = game.modules.get("mk-sd-gm-tools").api.timePasses;
await timePasses.broadcastSplash(timePasses.buildPayload());
```

### Presentation and integrations

| Feature | Summary |
| --- | --- |
| Paper Chat | Twelve paper-inspired chat themes with a GM visual editor and synchronized styling. |
| Sheet Style Editor | GM controls for character-sheet typography, spacing, and presentation. |
| Chat Reporting | Posts character Luck changes to chat. |
| Journal Sheet | Two-pane journal reader with sidebar navigation; edit pages through Foundry's native editor. |
| Automated Animations Compatibility | Exposes Shadowdark roll item references for Automated Animations when that module is enabled. |

## Active Effects setup

For damage traits, use the same Shadowdark **Property** on the damage source and the target's trait effect. On an NPC Feature's **Effects** tab, enable **Transfer** so the effect applies to its owner.

Resistance halves damage with a minimum of 1; Vulnerability doubles it. Matching Resistance and Vulnerability cancel, while Immunity takes precedence. Healing bypasses damage traits.

The module also provides these predefined effects:

| Effect | Purpose | Effect key |
| --- | --- | --- |
| Only Damaged by Magical Sources | Blocks nonmagical damage. | `system.damage.immunity.nonmagical` |
| Magical Attacks | Makes the actor's attacks count as magical, including temporary enchantments such as Holy Weapon. | `system.damage.source.magical` |
| Targeted Spell DC | Sets the caster's DC when targeting the actor; defaults to 18. | `system.roll.spell.dc` |
| Immune to morale checks | Excludes the actor from morale checks and Fleeing application. | `flags.mk-shadowdark.encounter.moraleImmune` |

Apply these effects to the relevant actor or through an enabled transferring Effect item. Permanent magic weapons use Shadowdark's native magical-item setting.

## Development and support

Run `npm run syntax`, `npm run lint`, and `npm test` for repository validation. Public feature APIs are available through `game.modules.get("mk-shadowdark").api`.

Run `npm run package` to create and verify `dist/package/mk-shadowdark.zip` without changing the version or publishing a release. Validation follows static imports, checks exact path casing, module templates and CSS assets, and verifies the ZIP inventory and file contents. Dynamic templates and Camping/effect icons ship as complete asset families. Foundry core `ui`, `icons`, and `fonts` URLs and system/optional-module resources are supplied by their owning packages; saved user-selected artwork remains external. The package excludes development files and rejects leftover extracted feature runtimes.

Unused declarations are lint warnings. Export public APIs explicitly, prefix intentionally ignored callback parameters with `_`, and review new warnings before merging. Existing cleanup candidates remain visible under issue #239; do not hide them with broad lint suppressions or remove compatibility data as part of a lint change.

GMs can open **Game Settings → MK-Shadowdark → Support report → Open report** to preview and explicitly copy platform/module versions, integration availability, migration counters, and initialization status. The report excludes campaign contents and authentication data and is never transmitted automatically.

Each companion has a connection status and recovery instructions when needed. The report lists the services provided by core separately. If the browser blocks copying, the preview stays open with the text selected for manual copying.

Group Inventory, Boat Cargo, and Bastion Vault show up to 60 stored Item cards per page, each with its full quantity. Previous/Next controls reach all stored items; capacity totals use the complete inventory. Carried gear retains Shadowdark slot rules, while Vault storage retains its minimum-one-slot rule.

Before closing the affected UI/combat issues, verify on Foundry v13 and v14 with Shadowdark 4.x:

- Connect one GM and one player. Create a Group as the GM and confirm that the GM can set the marching order and procedure. Reload both clients and check that the Group retains those values.
- Submit manual Travelling rolls from both socket and chat fallback paths, revoke ownership while an assignment is queued, and confirm invalid activity kinds make no changes.
- Open Group, Boat, and Bastion inventories with more than 60 stored items, traverse pages, transfer/delete the last stack, and repeat as an observer. Confirm Party controls, narrow-width navigation and Active Torches still work.
- Move, resize, hide, reveal, select and drag tokens on an isometric Scene; check Close highlights, animated/static selectors, sight changes and Scene switches.
- Open native and custom configuration menus with a translated locale, then preview/copy the Support report with companions enabled, disabled and unavailable.

GM Screen chat-history caching (#238) belongs to MK-SD-GM-Tools. Cleanup issue #239 remains deferred: the reference audit still finds compatibility readers and active Paper Chat artwork, and saved world/theme asset references must be checked before deleting assets.

### Running the three-module integration tests

Place the source folders `MK-Shadowdark`, `MK-SD-Character-Sheet`, and `MK-SD-GM-Tools` under the same parent directory. The tested contract-1 revisions are `fa01fea` for Character Sheet and `a687255` for GM Tools. Cloning Character Sheet requires repository access. From `MK-Shadowdark`, run `npm run test:integration` with Node 22 or later. This command imports the local sources directly and runs independently of Foundry, release packages, and `npm test`. A missing companion source folder is a setup error. The harness simulates missing and disabled modules inside its test worlds.

The suite exercises startup hooks, public APIs, migrations and Scene reads/writes. Storage cases start at the Character Dashboard's quick-slot drop handler and pass through the core inventory services using mock Player and GM documents and chat delivery.

### Foundry smoke test for the three modules (#242)

Run the following on each supported Foundry major (v13 and v14) with Shadowdark 4.x. Use a disposable world copy for each run. Record Foundry, system and module versions, the active module combination, and the result of each step. Connect one GM and one player who owns a test character.

1. Start with each module alone, then each pair, then all three. Reload after changing modules. Open the dashboard when Character Sheet is active and the GM Screen when GM Tools is active. With core active, read the current Scene through `game.modules.get("mk-shadowdark").api.environment.getSceneContext(canvas.scene)`. Verify the core macro aliases open their owning companion's UI when available.
2. Before first activation, prepare a copy of a pre-extraction world with a legacy quick-slot assignment, dashboard theme and Scene encounter context. Give one character an existing companion slot value different from its legacy value. As the GM, enable the companions and reload twice. Confirm the legacy values copied, the existing companion value survived, and the second load left the same items, slots and Scene context.
3. Edit the terrain through GM Tools and verify the Group Sheet reads the same Scene value. Disable GM Tools and edit the migrated Scene through core. Re-enable GM Tools and verify that edit persists. Try the same edit as a player and confirm the stored terrain stays unchanged.
4. Put a three-item stack in each of Group Inventory, Boat Cargo and Bastion Vault. Give the player Group observer access and ownership of the Boat and Bastion. Drop a Group stack, a Boat stack and a Vault stack onto the owned character's quick slots. Confirm each slot refers to its received Item and each source plus destination still totals three. Have two clients try the same original card. Only one transfer should succeed.
5. Repeat with an unowned destination, then without the required source permission. Verify inventories and slots stay unchanged. Disable core, reload, and repeat a saved storage drop through the dashboard. Verify the unavailable-service message and that no native Item copy appears.

### Companion API contract

MK-Shadowdark installs `characterSheetIntegration` and `gmToolsIntegration` on its module API during Foundry's `ready` hook. Each bridge declares numeric `contractVersion: 1` and a `capabilities` array of strings. The manifest supplies the separate release version. A companion looks up the current bridge on each operation, checks the version and advertised capability, then checks the requested method. A missing, disabled, undeclared or incompatible bridge uses the fallbacks below. Enable or update the participating modules together and reload Foundry to restore shared services.

Core v1.9.38 ships contract 1. After startup, each compatible companion exposes numeric `api.supportedCoreContractVersion` on its own module record. GMs can check the connection in **Game Settings → MK-Shadowdark → Support report**. A core capability can be ready even when its companion is disabled.

| Bridge and capability | Operations and results | Fallback |
| --- | --- | --- |
| Character Sheet · `equipment` | On `equipment`, `isArmor`, `isWeapon`, `isShield`, `isEquipped` and `isStashed` return booleans for an Item. `collectPropertyNames(item)` returns a list of names. `getItemHandUse(item)` returns hand-use details or `null`. | Standalone equipment rules. |
| Character Sheet · `sharedInventory`, `vaultTransfer` | On `inventory`, `transferGroupInventoryItemToActor(actor, dropData)` and `transferVaultItemToActor(actor, dropData)` resolve to the received Item or `null`. Await the transfer before assigning a slot. | Reject the storage drop and display the recovery action. |
| Character Sheet · `wounds` | `wounds.get(actor)` reads wound state, `wounds.open(actor)` opens the board, and optional `getOutcome(location, roll)` supplies outcome details. The service becomes available when Detailed Wounds initializes. | Hide wound controls and markers. |
| GM Tools · `group` | `isGroupActor(actor)` returns a boolean. `getGroupData(actor)` and `getGroupAssignments(actor)` return roster and assignment data. `resolveActorFromUuid(uuid)` resolves to an Actor or `null`. | Read saved flags and local documents. Standalone party views use Player actors. |
| GM Tools · `memberStatus`, `encounterData` | `buildGroupMemberStatus(actor)` returns a status summary. `encounterMessageData(message)` reads encounter data or returns `null`. | Build status locally and read saved encounter flags. |
| GM Tools · `encounterActions` | `rerollEncounterField(message, field)` and `rerollEntireEncounter(message)` resolve to encounter data. `revealEncounterMessage(message, data?)` resolves to a public ChatMessage. `stageEncounterMessage(message)` resolves to the staging result. Actions can return `null`. | Warn and return `null`. |

Existing macros can still access `characterDashboard`, `gmScreen`, `sourceTables` and `timePasses` through the core API when their owning module is active and ready.

See [CHANGELOG.md](CHANGELOG.md) for release details and [GitHub Issues](https://github.com/fchrysoulas/MK-Shadowdark/issues) for bug reports.

## License and credits

[MIT](LICENSE). Bundled Game-icons.net assets retain their CC BY 3.0 license; see the [Camping](assets/icons/camping/ATTRIBUTION.md) and [effect icon](assets/icons/effects/ATTRIBUTION.md) credits.
