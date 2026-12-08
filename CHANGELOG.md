# Changelog

## 1.9.39

- Unified Group Inventory, Bastion Vault, and Boat Cargo with compact, paginated cards showing names and full-stack quantities. Right-click offers Edit/Delete; drag-and-drop still moves stacks. Removed item type/slot text, three-dot controls, and Boat's Transfer menu/backend.
- Routed inventory deletion through the active GM with confirmation and fresh ownership/quantity checks.
- Boat passenger capacity now equals maximum hull HP. Added ship Properties and crew roles; only Crew/Crew (C) vessels require configurable trained crew (default 4). Undercrewed boats cannot move; removed half-speed/disadvantage rules. Group boat cards use the same rules, counting warbands as passengers.
- Restored separate client Dark/Light Boat themes and matched Group/Bastion headers, tabs, panels, dialogs, and cargo menus. Boat attacks share native NPC formatting and the smaller italic Properties line.
- Fixed Group Sheet selection for new and existing Group actors in the Actors directory.
- Localized configuration titles while preserving translated punctuation and saved RollTable names.
- Removed unused encounter settings/hooks and documented the standalone Time Passes macro, companion contracts, and GM/player verification. Compacted the changelog while retaining every release.

## 1.9.38

- Added a local, campaign-content-free **Game Settings → MK-Shadowdark → Support report → Open report** with versions, migrations, companion capabilities, connection guidance, and startup diagnostics.
- Copying keeps the report open; clipboard failures select the text for manual copying.

## 1.9.37

### Added

- Added optional Renown rules, disabled by default: CHA-based starting scores, +1 per level, GM-adjudicated ±1 events, uncapped scores, and header tier bonuses. Existing scores require GM confirmation before initialization.
- Applied individual/group-roller Renown bonuses to carousing and DTP eligibility. Recognized reactions can add Renown independently of CHA; natural double 1s always remain Hostile.
- Added GM-only manual injury selection, locations and finger counts, plus an editable Scars counter incremented by Just a Scar. Players can inspect injuries but cannot change them.
- Added one active-GM Roll Scar prompt when a PC drops from positive HP to 0, including unlinked tokens. Healing rearms it; cancellation and reloads do not duplicate prompts.

### Changed

- Replaced the wound paperdoll and severity progression with independent injury entries and native d100 chat rolls. Existing injuries, locations, amputations, recovery durations, and bleed claims migrate without rerolls; Group summaries support multiple injuries per location.
- Revised the d100 table: 40% harmless scars, 44% non-permanent injuries/gear damage, 15% permanent injuries, and 1% instant death (100 only). Condition totals are 40% OK, 40% Wounded, 19% Critical, and 1% Destroyed.
- Crippling Pain now gives only -1 CON, without forced drops or prone. Permanent limb loss gives -1 DEX/STR/CON and use restrictions, without bleeding; finger loss gives -1 DEX and becomes Lost Hand at four fingers.
- Lop rolls 1d4 for Leg/Arm/Foot/Hand, then an eligible side; Hand rolls 1d4 fingers. Severed Tendon and Torn Muscle use those locations without amputation; missing limbs cannot be lost again.
- Lingering Wound rolls a one-time 1d4 maximum-HP reduction until removed, restoring the maximum without healing. Saved fixed reductions remain 1 HP.
- Stubborn Bleed deals fresh 1d4 HP loss each completed round for 1d4 rounds, without duplicate damage. Bell Rung lasts 1d4 rounds without blanket disadvantage; Sand Everywhere blinds for 1d4 rounds without removing unrelated blindness.
- Updated Spiritualism: DC 9* church favor grants +1 Renown, DC 12* Spiritual Strengthening grants 2 XP, and DC 15* Pray to the Gods grants a blessing. Starred checks retain the 10 gp per PC level fee.
- Changed world rumors to DC 18*; removed the DC 15* global rumor, general DC 18* potion research, and Carousing menu entry. Separate carousing and WIS/CHA Potion of Healing remain.
- Downtime filters Martial Training by HD and Magical Research by class casting ability, selects the best eligible stat, and restricts teachers to accessible PCs in a shared group, rechecking before payment.
- Reused Group lookups and isometric highlights without stale document or permission data.

### Fixed

- Travelling chat deduplication retains only authorized prompt updates and accepted rolls.
- Group Sheet registration tolerates late Foundry classes and retries at ready.

## 1.9.36

### Added

- Added Scene-saved Land Battle hex boards with NPC warbands, reserves, unit HP, orders, rounds, routing, and logs. GMs record outcomes after resolving attacks and morale; players can inspect units and permitted source NPC sheets.
- Added upright, base-anchored miniatures using token art, HP/defeat indicators, 48–240 px hex sizes, and independent 25–200% token scaling.
- Added GM terrain painting, erasing, fill, custom images, flat/tall hex tiles, and attributed David Baumgart presets.
- Added Brawl to native and Dashboard melee rows: attacker STR versus defender STR/DEX, rerolling ties, with winner cards and private next-roller prompts. Outcomes such as grappling, shoving, or 1d4 damage remain table-adjudicated.
- Added 60-card Group Inventory/Boat Cargo pages, preserving full quantities, slot totals, and transfers.
- Added release-package checks for imports, path casing, templates, CSS assets, and portable ZIPs to CI; unused declarations produce lint warnings.

### Changed

- Moved GM Screen, generators, table tools, configuration transfer, and Time Passes to **MK-SD-GM-Tools**, migrating settings and Scene/GM data.
- Moved Character Dashboard, Item sheets, themes, and settings to **MK-SD-Character-Sheet**, migrating assignments and sheet choices while retaining optional wounds, equipment, and safe inventory integrations.
- Land Battle now shares a Scene-saved 0–80° terrain angle (default 0°). Drag-only movement follows shortest unoccupied hex routes, survives refreshes, and respects reduced motion; clicks select units.
- Reworked Boats with parchment styling, native attack/feature controls, rich-text Notes, speed and Hull HP beside AC, and an Effects tab. Removed Boat themes, the hull bar, and Add log entry.
- Added ship prices, partial repair estimates, passenger manifests, quantity cargo transfers, accessible item menus, disembark Undo, and persistent expanded details.
- Ships have 10 passenger places separate from crew. Below half crew, rounded up, speed halves and ship tasks have disadvantage. Each repaired HP costs ship price / maximum Hull HP, rounded down.
- Detailed Wounds uses one d100: 1–40 scar, 41–84 non-permanent, 85–99 permanent, 100 death. Added Ear Damage and Lost Fingers; migrated heart wounds to Internal Organ Bleeding (-1 CON) and Broken Ribs to Crippling Pain, preserving other penalties/durations.
- Permanent arm/leg/foot/hand loss adds -1 CON; finger and tendon/muscle injuries do not. Existing effects refresh without rerolls; four lost fingers apply hand loss once.
- Character deposits move the selected quantity; world/compendium drops still copy. Interrupted carousing reports confirmed updates and possible campaign-time checks.
- Made Sundering's decision timer configurable, defaulting to 10 seconds. Localized settings without changing keys/defaults and removed em dashes from UI text.
- Split Group registration/presentation helpers, bounded render lookups, and cached unchanged isometric geometry and proximity results.

### Fixed

- Hardened Group registration retries, travel validation, deduplication, and active-GM-only normalization/HP initialization while retaining secondary-GM manual controls.
- Fixed simultaneous travel submissions, lost overlapping Auto Damage hits, and duplicated Boat/Bastion transfers with serialized, authority-checked updates.
- Fixed unavailable Property names blocking Sundering and kept its prompt above dialogs. Disabled damage modifiers no longer enforce magical immunity; non-transferring item effects no longer grant magical attacks/immunity.
- Fixed Land Battle layering, labels, panel/focus retention, reserve controls, stale-round submissions, routing preservation, and an English localization conflict affecting Brawl.

## 1.9.34

- Added resizable 6 × 6 to 18 × 18 isometric boards with 5-ft cells, snapping, collision checks, Close/Near ranges, and adjustable placement, tilt, rotation, and grid styling.
- Added spell cubes, lines, circles, and walls on normal/isometric Scenes. Fire Wall spans six connected cells, persists after successful casting until Focus ends, and offers animated/static fire; damage and blocking remain GM-managed.
- Added standalone Boat Actors with crew, cargo, passengers, hull statistics, and themes, plus per-user Group/Bastion themes.
- Improved token bases, occupied cells, rulers, selection arrows, enemy highlights, compact Group/Boat records, and shared inventory cards. Observers can request GM-processed transfers to their own PCs.
- Added Sundering's 10-second countdown, portrait-aligned Death Timer, and DTP hourglass; reduced repeated rendering and condensed documentation.
- Fixed spellcasting-class effect preparation, Boat/Bastion Item Piles compatibility, inventory slot costs, and assigned-warband payroll/Granary discounts.

## 1.9.33

- Added Group Summary for treasure, assets, and weekly payroll (1 gp per hireling; 3 gp per warband level), with live warband statistics and assignments.
- Unified Group typography, tabs, headings, and selection styling; removed redundant View buttons.

## 1.9.32

- Moved Death Timer to the native/Dashboard player portrait with a larger skull and turn count; HP remains in the Summary Bar.

## 1.9.31

- Returned compact weapon Downtime Upgrades to Details and removed the separate tab.
- Added Learning Skills teachers: learner and teacher each spend 1 DTP per attempt, without gold costs.

## 1.9.30

- Added GM-processed Party Treasure fallback for DTP fees, limited to accessible assigned groups, with group selection and refreshed balances.

## 1.9.29

- Applied Granary's 3 gp weekly discount per stationed warband, including quantities, with a 0 gp minimum.
- Kept DTP windows open after attempts, refreshing balances/options while preserving selections.

## 1.9.28

- Moved weapon Downtime Upgrades to a dedicated tab; fixed alignment and preserved the selected tab on save.

## 1.9.27

- Simplified weapon upgrades to +1 hit, +1 hit/damage, and increased damage die.

## 1.9.26

- Added Martial Training weapon upgrades through Active Effects: hit/damage bonuses and up to two damage-die increases, capped at d12.
- Added Group Warbands with NPC drops and linked sheets, plus boat captains and crew/warband assignments. Crew capacity equals maximum HP; each warband uses 20 slots.

## 1.9.25

- Added hireling Background / Profession and PC Owner fields, plus Group Boats/Bastion tabs with actor drops and linked cards.

## 1.9.24

- Collapsed DTP categories by default and added Skulduggery CHA rumor checks: local DC 12*, world/seed DC 20*.
- Added Carousing* with individual/shared rolls, contributions, outcome-based DTP/XP/luck, open event fields, Bastion Tavern/Brewery rules, and confirmed campaign time.

## 1.9.23

- Removed downtime facility confirmation and empty-cost/luck notices; fixed false insufficient-resource warnings on player-owned attempts.

## 1.9.22

- Added clickable DTP activities with native checks, class/resource eligibility, facility/equipment/lodging confirmation, and chat results without luck rerolls. Attempts cost 1 DTP; starred activities also cost 10 gp per PC level.

## 1.9.21

- Added live Bastion warband wages at 3 gp per level per warband, including quantities.

## 1.9.20

- Enabled owner-checked Bastion Vault transfers/discards and up to three independent builds of Aviary, Barracks, Idol, Library, Temple, and Wizard Tower.
- Added Sundering: owners may destroy an equipped eligible item to cancel incoming melee damage; GMs handle offline owners. Persisted decisions and processing locks prevent duplicate destruction/attacks.

## 1.9.19

- Added persistent DTP to native Player Details, initially 0 and GM-editable only.

## 1.9.18

- Published 1.9.17's Dashboard, Item sheet, wounds, Bastion, GM Screen, generator, and automation improvements.
- Expanded manual encounter reports, Quick Actions, document pins, Magic Item tables, responsive tabs, runtime switches, and fonts; removed retired wound-profile/Encounter Engine files.

## 1.9.17

- Added Character Dashboard, matching Item sheets, and wounds/Focus/damage/death/targeting improvements; added Bastion Actors with construction, upgrades, NPC defenses, and a transferable 100-slot Vault.
- Rebuilt GM Screen around Active Party, Quick Actions, pinned documents, Scene Context, and searchable source tables; added configuration import/export and automatic generated-document pins.
- Added manual Encounter Zone rolls, editable grids, Danger dice, previews, and GM Journal reports. Removed automatic exploration/rest checks and Group elapsed-time tracking.
- Added previewable generators for NPCs, shops, taverns, locations, monsters, magic items, traps, and hazards, with linked tables, configurable NPC details, wealth-based tavern menus, and Type/Qualities/Personality magic-item tables.
- Added independent runtime switches that retain data, Time Passes fonts, and per-player 12-slot Summary shortcuts; improved Group tabs and kept Time Passes separate from encounters.
- Removed retired Survival Wound Profile and standalone Encounter Engine interfaces/files.

## 1.9.16

- Added body-centric Character Dashboard with wound markers, equipment slots, and drag-and-drop inventory.
- Moved wounds to a separate six-zone board with severity, recovery, fatal wounds, and penalties. Effective CON 0 marks Dead and blocks healing from clearing it; Group summaries name consequences and omit scars.
- Added Journal categories/styling/default selection with native editing; temporarily disabled GM Screen while preserving Group services and standalone Time Passes.

## 1.9.15

- Added responsive two-pane Journal sheets and split Core NPC Qualities into Appearance, Does, and Secret tables.
- Simplified GM Screen Tables, removed old Tools/creation controls, compacted Party/Overview, and renamed Downtime to Settlement.
- Added immediate Scene Context saves, Safe danger, canonical-turn Elapsed, Group-linked Resting, and session-scoped history/reset. Active rests retain cadence; Time Passes stays separate from scheduling.

## 1.9.14

- Reorganized GM Screen workspaces, procedure controls, status, and document pins; Group Management retains travel/camping/order/rest ownership.
- Staged Scene/Encounter setup saves and reduced context to Terrain, Danger, Period, and Encounter Table, with legacy migration. Fixed missing-table encounter handling and preserved rest cadence.
- Expanded source tables to Core v4.9, Western Reaches, and Cursed Scrolls 1–6; improved discovery, history, pressure, and quick rules.
- Migrated dialogs to Application V2 and added optional Shadowdark 4.x Automated Animations support; removed generic refresh/presentation persistence.

## 1.9.12

- Restored synchronized Time Passes splashes and public 1d6/2d6/3d6 rolls. Any 1 shows the original ENCOUNTER! skull as a visual cue only, never scheduling/resolving/staging encounters or calling Group encounter services.
- Fully separated Group Exploration/Rest time from Time Passes.

## 1.9.11

- Added production GM Screen backed by Group-first time, marching order, travel/camp, environment, encounter, interrupted-rest, and member-status services without changing the restored Group layout.
- Replaced standalone Encounter Engine UI with shared headless Exploration/Resting services.

## 1.9.10

- Restored the v1.6.0 Group command dashboard, Party sidebar, responsive workspace, and bottom Active Torches bar.

## 1.9.8

- Restored native Group template/task-zone behavior and added idempotent legacy Damage Traits/morale migrations.
- Moved transient Equipment Hands bookkeeping off actors and avoided unnecessary updates.

## 1.9.7

- Made Focus and torch attacks Shadowdark 4-native; updated Targeted Spell DC to public hooks and live targets.
- Hardened Focus/Corpse/Wounds migrations, bootstrap, and Group compatibility; coordinated sheet renders and centralized settings, effects, and equipment-hand rules.

## 1.9.6

- Required live canvas targets for attacks/spells while preserving all targets for automation; Auto Damage distinguishes spell damage from capped healing.
- Fixed v13+ token hit shakes and revived corpse positions; removed the restored Reset Morale Strength control.

## 1.9.5

- Centralized predefined Active Effects for actor and item sheets.

## 1.9.4

- Added **Immune to Morale Checks** predefined Active Effect.

## 1.9.3

- Restricted morale checks to the shared enemy turn; updated Fleeing icons and group chat output.

## 1.9.2

- Unified hostile NPCs into one morale force: at half strength, a living leader checks for all, otherwise each eligible survivor checks. Failures apply **Fleeing**.

## 1.9.1

- Fixed Next Turn skipping the shared enemy slot; added enemy counts/leader status to initiative chat and removed Reset Morale Strength.

## 1.9.0

- Added shared hostile initiative using the highest DEX while PCs roll individually.
- Added DC 15 WIS morale at half group strength/solo HP, identical-NPC grouping, Token HUD controls, visibility, and reset support.

## 1.8.0

- Added **Targeted Spell DC** (`system.roll.spell.dc`, default 18), displayed in casting dialogs, including v13 embedded Effect-item detection regardless of Transfer. Integrated through the roll-dialog class to avoid read-only API errors.
- Added NPC attack Property rows and Weapon-only selection, **Only Damaged by Magical Sources**, and actor-level **Magical Attacks** replacing temporary weapon enchantment, with bundled effect icons.
- Replaced NPC Feature Traits with transferring Active Effects; migrated resistance/immunity/vulnerability Property references.

## 1.7.0

- Added spell/NPC attack Property selectors and NPC Feature resistance/immunity/vulnerability: resistance halves (minimum 1), immunity blocks, vulnerability doubles, with chat calculations and actor-trait migration.
- Restricted selectors to existing Properties and Detailed Wounds to PCs; added temporary weapon enchantment separate from permanent magical-item state.

## 1.6.0

- Added GM-managed ten-location wound boards with 2d10 location/severity rolls, Dice So Nice support, configurable progression, and one consolidated ability-penalty effect.

## 1.5.0

- Added optional wound tracking by location/severity/date, GM healing/clearing, read-only views, summaries, and an integration API.

## 1.4.0

- Raised minimums to Foundry v13 / Shadowdark 4.0.0, removed v12/3.x branches, and fixed v14 Dead status naming.

## 1.3.1

- Fixed ability shortcut dragging and restored v12/Shadowdark 3.x spell shortcuts.

## 1.3.0

- Added Group activity columns/backgrounds, ration-based party rest without water tracking, and configurable 10-slot Summary shortcuts with spell dragging/lost-spell styling.
- Integrated torch lighting, equipment toggles, and equipped 1d4 melee attacks.

## 1.2.3

- Expanded Group hirelings, mounts, torches, capacity, and travel/camping; added configurable temperature/wind tables with summaries, chat, and optional Dice So Nice.

## 1.2.2

- Added full Group roster management and travel/camp portrait indicators; isolated Summary Bar rest handling.

## 1.2.1

- Added Normal/Grinder Summary rest with class abilities, spell/HP recovery, and Dice So Nice.
- Added configurable held/Quickdraw token equipment icons with hand rules, visibility, styling, and item interactions.

## 1.2.0

- Alphabetized feature settings; added twelve Paper Chat themes, visual sizing controls, and opt-in player-sheet backgrounds. Fixed v12 Focus Token HUD positioning.

## 1.1.3

- Added Focus Tracker with casting integration, capacity/reminders, chat/sheet/token indicators, migration, and critical spell loss.
- Added Summary Bar sheet minimization, improved Quick inventory source tooltips, and organized Quickdraw/Focus scripts.

## 1.1.2

- Added per-item Quickdraw slot costs such as `gear("bandolier", 2)` and an inventory card showing limits/sources.

## 1.1.1

- Added ability/gear-based Quickdraw expressions and improved sorting/controls.
- Aligned encounters with Shadowdark cadence, distance, activities, reactions, treasure, and morale; added optional CHA, GM awareness, optional Intent/surprise, and migrated tables.
- Retained Time Passes prompts and added separate Encounter API v2 check/resolve methods.

## 1.1.0

- Reorganized feature settings and sheet styling; separated Summary Bar/Luck, integrated Death Timer, and improved Quickdraw v13/v14 behavior.
- Added Weapon Properties on New Line, scoped module UI rules, consolidated migrations/identifiers, preserved native blank-setting styles, and fixed blank Actor creation.
- Added terrain/time-aware Encounter Engine tables, GM cards, Scene context, and Time Passes integration.

## 1.0.7

- Added Foundry v14 / Shadowdark 4.0.6 support, namespaced Group APIs, modern chat styles, direct damage-roll detection, and Shadowdark 4 Quickdraw selectors.

## 1.0.6

- Fixed Group creation preserving native actor types, player-only Summary controls, and native v13 ability checks; added Time Passes image picking.

## 1.0.5

- Required configured Corpse Token art; expanded scoped player/NPC/item sheet styling and host-root image paths. Moved Group creation into the standard actor dropdown.

## 1.0.4

- Made Travelling use only submitted native checks with editable modifiers/ADV/DISADV, progress after all submissions, and success if any assigned roll succeeds.
- Added travel speed/hex fields and dark dropdowns; removed Luck Reroll chat buttons.

## 1.0.3

- Fixed v13 Death Timer icons; added synchronized Pathfind/March/Lookout/Scavenge assignments, configurable timing, compact cards, and result marks.
- Used WIS Pathfind/INT Scavenge native dialogs; improved dialog layering, result parsing, synchronization, token shadows, and sheet defaults.

## 1.0.2

- Added v13 compatibility and Camping task boards with local icons, tooltips, one assignment per member, reset, and revised procedures.
- Reworked Group member cards, set safe 1/1 HP, removed obsolete Base/Corpse debug entries, centralized manifest-version logging, and added icon attribution.

## 1.0.1

- Fixed Group templates, travel/treasure/inventory/notes styling, malformed CSS, sizing, tabs, and responsive rows.

## 1.0.0

- Established MK-Shadowdark (`mk-shadowdark`) identity, scoped paths/flags/settings, manifest, localization, templates, and fallback assets.
