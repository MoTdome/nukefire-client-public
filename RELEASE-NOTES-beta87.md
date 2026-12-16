# NukeFire Client 0.3.1-beta.87

## Combat Vitals and server telemetry

- DAMCON and DPS appear directly under Health, Mana, and Movement.
- DAMCON shows the server's reference melee percentage, to two decimal places when provided. It is not total actual mitigation; spell-only DAMCON, Mana Shield, Ascension Guard, and flat reduction remain separate.
- DPS is the server's rolling 15-second measure. Zero is meaningful; unsupported or disconnected values are labelled Unavailable.
- Optional NukeFire.Telemetry GMCP snapshots provide remort and training progress, bank/material balances, group power, position and visible room counts, load penalties, combo and focus. No new polling or duplicate automatic MSDP subscriptions.

## Reader accessibility

Type `#a11y` for accessibility discovery and `#review help` for the local review command directory. Manage custom categories with `#review manage`, or create them directly using e.g. `#review add {Rare Loot} {Ember Core}`. Rename, hide, show, reorder, search, and remove custom categories without navigating the workspace.

- `#review vitals` — current vitals and available combat telemetry.
- `#review damcon` — reference melee DAMCON only.
- `#review dps` — rolling damage per second only.
- `#review telemetry combat` — detailed combat information.
- `#review telemetry progress`, `room`, or `load` — other server telemetry.

Read Vitals (including Alt+H in the MUSH-style preset) includes the new combat values. Optional Read DAMCON and Read DPS actions can be assigned independently. No existing default keys are replaced. Explicit commands speak once and retain results in Client Reader history. Incoming telemetry does not announce automatically. The category manager can be dismissed with Escape, Done, Return to Game, or a deliberate outside click.

## Performance and scripting

- Telemetry updates no longer render unrelated character, room, group, or HMV elements; unchanged presentation values skip formatting and DOM work.
- The bounded Lua MSDP compatibility projection avoids a redundant JSON copy, and scalar change detection avoids needless serialization.
- Native MSDP responses decode native arrays/tables and retain zeros, empty slots, and explicit repeated responses for scripts. Native cached fields take precedence in the script MSDP view until reconnect; GMCP remains independent and authoritative for display.
- Previously released Reader, soundpack, scripting and multi-session behavior is retained.

No new soundpack capacity, experimental gameplay watches, or tactical narration is included in this release.
