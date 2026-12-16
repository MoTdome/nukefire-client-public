# NukeFire Client — Accessibility & Reader Guide

> **For NukeFire Client 0.3.1-beta.76 and the accompanying NukeFire server accessibility controls**

This guide is written for screen-reader, braille, keyboard-first, and NukeFire Voice users. It also includes an implementation overview for MUD developers who want to adapt the server-side SR/CR model.

## Terminology

- **Native screen reader** — VoiceOver, NVDA, JAWS, Narrator, Orca, or another accessibility technology reviewing exposed text.
- **NukeFire Voice / Self-Voice** — Optional speech produced by the official NukeFire Client. “Self-Voice” and “NukeFire Voice” refer to the same feature.
- **Reader Workspace** — The client’s command-field-first accessibility layout. Hiding visual panels does not stop their underlying state, Mapper, sessions, or automation.
- **SR** — Server-side screen-reader presentation. SR works even when the player is using a different MUD client.
- **CR** — Shorthand for **CLIENT READER**. CR controls features implemented by the official NukeFire Client and therefore requires GMCP plus `NukeFire.Controls 1` support.
- **SPEECH** — Controls whether visible semantic categories enter NukeFire Voice. It does not remove terminal text or Reader Review history.
- **OUTPUT** — Controls whether tagged semantic text remains visible, is summarized, or is hidden.

---

## 1. Fastest safe setup

### Native screen reader

```text
cr load mushsettings native
cr load mushsettings status
```

This is the shortest MUSH-familiar setup for the official client. It enables balanced server presentation, selects the native-screen-reader path, turns NukeFire Voice off, installs conflict-safe MUSH-style Reader controls, and reports the resulting state.

### NukeFire Voice instead of a native reader

```text
sr setup balanced
cr setup live
cr voice test
cr status
```

Do not run native screen-reader speech and NukeFire Voice over the same live output unless you intentionally want both. If you hear duplicated speech, either turn NukeFire Voice off or select the client preset that matches your intended speech path.

Built-in help:

```text
sr help
cr help
cr help setup
cr tutorial
cr tutorial audio
```

---

## 2. The accessibility layers

Most configuration problems become easier once each layer has one job.

| Layer | Owner | Purpose |
| --- | --- | --- |
| `SR ...` | MUD server | Screen-reader-friendly room, prompt, combat, resource, group, danger, and output presentation. |
| `CR ...` | Official NukeFire Client | Reader Workspace, review, Self-Voice, audio, soundpacks, shortcuts, alerts, and client recovery. |
| `SPEECH ...` | Server policy + client Voice | Whether visible semantic text is spoken by NukeFire Voice. |
| `OUTPUT ...` | Server | Whether semantic text is full, summarized, hidden, or default. |
| `GAG ...` | Server/player filter | Literal fallback filtering for old or untagged text. |

Conceptually:

```text
server event
  -> semantic OUTPUT policy
  -> personal GAG/filter layer
  -> exact dedupe / summary policy
  -> terminal + Reader Review
  -> SPEECH policy
  -> NukeFire Voice
```

Audio/soundpack cues are independent. A short notification sound can remain enabled even when SPEECH for that category is off.

---

## 3. Server screen-reader command: SR

Typing bare `sr` is read-only: it reports status/help instead of unexpectedly changing settings.

### Enable / disable

```text
sr on
sr off
```

Accepted exit aliases include `disable`, `normal`, `restore`, and `exit`.

`SR ON` enables server screen-reader presentation and compact combat behavior. When a compatible official client is connected, the server also asks it to snapshot the pre-Reader client state so a later exit can restore it.

`SR OFF` always disables the server flag. If the official client control bridge is available, it additionally requests restoration of the client setup that existed before Reader mode.

### Setup profiles

```text
sr setup descriptive
sr setup balanced
sr setup minimal
```

**Descriptive**
- full room descriptions;
- screen-reader presentation;
- compact prompt/combat behavior;
- output summary suite.

**Balanced**
- brief room descriptions;
- screen-reader presentation;
- compact prompt/combat behavior;
- output summary suite.

**Minimal**
- balanced behavior;
- additionally enables the quiet communications preset.

The setup profile removes visual prompt chips that are noisy for linear speech. Resource values remain available on demand.

### Status and diagnostics

```text
sr status
sr doctor
sr layers
sr recap
```

`SR STATUS` reports the detected profile, room verbosity, prompt mode, compact combat, summary state, semantic output overrides, speech overrides, and gag/filter state.

`SR DOCTOR` explains conflicting layers rather than silently changing them.

`SR LAYERS` shows the ordered output stack.

`SR RECAP` produces a stable room/resource/combat/group/danger snapshot.

### On-demand information

```text
sr all
sr stats
sr hp
sr mana
sr move
sr mob
sr xp
sr room
sr exits
sr gear
sr inv
sr afx
sr group
sr danger
sr groupassist
```

These commands are deliberately text-first and do not require a visual panel.

### Brief / verbose

```text
sr brief
sr verbose
```

### Server semantic output and speech

```text
sr output ...
sr speech ...
sr gag ...
```

Use semantic OUTPUT where a category exists. Use SPEECH to silence or restore NukeFire Voice without hiding terminal text. GAG remains useful for literal legacy lines.

---

## 4. Official-client Reader command: CR

`CR` is shorthand for:

```text
client reader ...
```

Bare `cr` reports help; it does not silently toggle Reader mode.

### Important: `cr` is not TinTin-like `#cr`

```text
cr status
```

is the server accessibility command.

```text
#cr
```

is a **TinTin-like scripting command** that sends one blank command. The scripting prefix is what distinguishes them.

### Client availability

CR requires:

1. GMCP negotiation;
2. the client advertising `NukeFire.Controls 1`;
3. the server using a strict action allowlist.

If that bridge is unavailable, SR commands continue to work normally. This is intentional: server accessibility must not depend on one proprietary client.

### Coordinated setup

```text
cr setup native
cr setup live
cr setup fast
cr setup quiet
```

Before changing the client preset, the server requests a one-time pre-Reader snapshot. The coordinated setup then applies the balanced server SR profile and asks the client to apply the selected local preset.

- **Native** — Reader Workspace, native screen reader handles speech.
- **Live** — Reader Workspace + NukeFire Voice following live play.
- **Fast** — live voice preset for experienced high-speed users.
- **Quiet** — Reader Workspace stays ready while NukeFire Voice remains muted until requested.

### Exit and restoration

```text
cr off
cr normal
cr restore
cr exit
```

These disable the server screen-reader flag and request restoration of the saved pre-Reader client state.

### Status, doctor, recovery

```text
cr status
cr context
cr doctor
cr recover
cr unread
```

---

## 5. Reader Review and exact line review

Reader History keeps semantic categories separate from raw terminal-line recall.

### Category navigation

```text
cr category next
cr category previous
cr category status
```

### Semantic review

```text
cr review latest
cr review previous
cr review next
cr review repeat
cr review first
cr review back 10
cr review forward 10
cr review tell
cr review communication
```

### Exact terminal lines

```text
cr lines current
cr lines previous
cr lines next
cr lines latest
cr lines 1
...
cr lines 10
```

Numbered line recall does not move the parked semantic review cursor.

A core accessibility promise is that review operations keep the command field usable and preserve partially typed input rather than forcing focus into terminal scrollback.

---

## 6. Keyboard controls and MUSH-style setup

Official presets are conflict-safe: existing player shortcuts are reported and preserved rather than silently replaced. Removing a preset removes only shortcuts owned by that preset.

### Install subsets

```text
cr keys status
cr keys lines
cr keys movement
cr keys mush
cr keys remove lines
cr keys remove movement
cr keys remove mush
```

### Two built-in Reader shortcut sets

Beta.73 has **two different shortcut presets**. This distinction matters because `F5` does a different job in each one.

#### Reader Hotkey preset — 12 shortcuts

This is the smaller general Reader preset:

| Key | Purpose |
| --- | --- |
| `F5` | read current vitals |
| `F6` | mute / unmute NukeFire Voice |
| `F7` | stop current NukeFire Voice speech |
| `F8` / `F9` | previous / next Reader History message |
| `F10` | latest Reader History message |
| `Shift+F10` | last Tell |
| `Alt+Up` / `Alt+Down` | previous / next Reader History category |
| `Alt+Left` / `Alt+Right` | previous / next Reader History message where the OS does not reserve the shortcut |
| `Alt+End` | latest Reader History message |

#### Full MUSH-style setup — 28 shortcuts

`CR LOAD MUSHSETTINGS` installs three conflict-safe groups: **9 rapid line recalls + 6 movement shortcuts + 13 Reader controls**.

| Key | Purpose |
| --- | --- |
| `Alt+1` … `Alt+9` | recall the 1st through 9th most recent terminal lines |
| `Alt+I` | north |
| `Alt+J` | west |
| `Alt+K` | south |
| `Alt+L` | east |
| `Alt+U` | up |
| `Alt+N` | down |
| `F5` | mute / unmute NukeFire Voice |
| `F7` | stop current NukeFire Voice speech |
| `F8` / `F9` | previous / next Reader History message |
| `F10` | latest Reader History message |
| `Alt+T` | last Tell |
| `Alt+H` | read current vitals |
| `Alt+C` | copy reviewed text |
| `Alt+Up` / `Alt+Down` | previous / next Reader History category |
| `Alt+Left` / `Alt+Right` | previous / next Reader History message |
| `Alt+End` | latest Reader History message |

All official shortcut installers are conflict-safe: they preserve bindings they do not own, skip a proposed shortcut when its key signature is already assigned, and remove only records owned by the preset being removed. Use `CR KEYS STATUS` as the authority for the current installation.

### Load the full MUSH-style preset

```text
cr load mushsettings
cr load mushsettings native
cr load mushsettings client
cr load mushsettings status
```

Bare `CR LOAD MUSHSETTINGS` remains backward compatible: it installs the familiar MUSH-style keys, input behavior, and communication cues without changing the player's current speech path.

`NATIVE` is the one-command starting point for NVDA, JAWS, VoiceOver, Orca, or another personal screen reader. The server applies the balanced SR presentation, the client enables Native Screen Reader mode and Reader Workspace, and NukeFire Voice is turned off.

`CLIENT` applies the same MUSH-style controls and balanced server presentation but makes NukeFire Voice the live speech owner. Native live announcements are turned off so the two speech paths do not talk over one another.

`STATUS` is read-only. It reports MUSH shortcut coverage, Reader Workspace state, Native Screen Reader state, and NukeFire Voice state.

The server first requests a pre-Reader snapshot before a mutating MUSH setup. If that snapshot cannot be established, the client preset is not applied blindly.

---

## 7. NukeFire Voice / Self-Voice

```text
cr voice status
cr voice on
cr voice off
cr voice toggle
cr voice mute
cr voice unmute
cr voice stop
cr voice restart
cr voice test
cr voice speed 1.2
cr voice pitch 1.0
cr voice volume 80
cr voice foreground on
```

Supported numeric bounds are intentionally validated:

- rate/speed: `0.1` through `10.0`;
- pitch: `0.0` through `2.0`;
- volume: `0` through `100`.

Foreground-only speech can discard stale queued speech when the application is backgrounded. The speech governor may condense stale speech during sustained output while leaving complete terminal/Reader Review text intact. Priority messages and movement-follow behavior can interrupt stale speech.

---

## 8. SPEECH, OUTPUT, GAG, and dedupe

Use the narrowest layer that matches the problem.

### Keep text, stop NukeFire Voice

```text
cr speech gossip off
```

### Hide or summarize a semantic category

```text
cr output gossip off
```

### Silence the last semantic category that bothered you

```text
cr speech last off
```

Undo:

```text
cr speech last default
```

### Literal legacy filtering

Use GAG when no semantic category exists.

### Diagnose interactions

```text
sr doctor
sr layers
cr doctor
```

---

## 9. Audio cues and communication sounds

### Master audio cues

```text
cr audio status
cr audio on
cr audio off
cr audio toggle
cr audio mute
cr audio unmute
cr audio stop
cr audio test
cr audio volume 70
cr audio foreground on
```

### Communication notification sounds

```text
cr sound status
cr sound tell on
cr sound auction off
cr sound gossip toggle
cr sound background on
cr sound test tell
cr sound reset
```

These are independent from NukeFire Voice.

---

## 10. Soundpacks

The server sends **semantic event names only**. The official client owns local audio files, volume, muting, foreground rules, and pack editing.

```text
cr soundpack status
cr soundpack list
cr soundpack import
cr soundpack builtin
cr soundpack use <pack-id>
cr soundpack test door.open
cr soundpack events
cr soundpack show door.open
cr soundpack assign door.open
cr soundpack clear door.open
cr soundpack volume door.open 70
cr soundpack duplicate <source-id> <new-id>
cr soundpack export [pack-id]
cr soundpack door.open off
```

Pack/event tokens are deliberately bounded and character-validated before being sent to the client.

The public Beta.73 repository includes three complete example/test packs:

- NukeFire Classic
- Reader Essential
- Wasteland Immersive

---

## 11. Practical recipes

### Native screen reader, low interruption

```text
sr setup balanced
cr setup native
cr load mushsettings
cr alerts on
cr voice off
```

### NukeFire Voice, moderate output

```text
sr setup balanced
cr setup live
cr output standard
cr voice speed 1.2
cr voice foreground on
cr alerts on
```

### Keep Gossip visible, stop speaking it, retain a sound

```text
cr speech gossip off
cr sound gossip on
```

### Lowest-noise semantic output with safety retained

```text
cr output minimum
cr alerts on
```

### Review without losing a partially typed command

```text
cr lines 1
cr lines previous
cr review tell
cr unread
```

### Reconnect/copyover health check

```text
cr status
cr context
cr doctor
cr recover
```

---

## 12. Implementor overview

NukeFire’s accessibility design intentionally separates **server-owned presentation** from **client-local convenience**.

### Minimum useful SR implementation

A MUD can implement SR without the NukeFire desktop client at all. At minimum:

1. persist one per-player screen-reader preference;
2. provide `SR ON`, `SR OFF`, `SR STATUS`, and a setup profile;
3. make resource/prompt output available in plain text;
4. expose readable room/exits/group/target/equipment/inventory/affect summaries;
5. reduce duplicate/noisy combat presentation without removing gameplay meaning;
6. make command feedback bypass any filter that could make accessibility controls themselves disappear.

### Optional CR-style client bridge

For a cooperating client:

1. negotiate GMCP;
2. client advertises `NukeFire.Controls 1` (or your own namespaced equivalent);
3. server sends a **strictly allowlisted** semantic action, never arbitrary executable client text;
4. client validates schema, action, and argument bounds;
5. client performs the local action;
6. client replies with a bounded result packet;
7. server validates the result before echoing it to the player.

Example request:

```text
NukeFire.Controls.Request {"schema":1,"id":42,"action":"reader.workspace","args":{"value":"on"}}
```

Example result:

```text
NukeFire.Controls.Result {"schema":1,"id":42,"ok":true,"action":"reader.workspace","message":"Reader Workspace enabled."}
```

### Snapshot / restore lifecycle

Before a coordinated setup changes client settings:

```text
reader.session.begin
```

On exit:

```text
reader.exit.restore
```

This lets the client save a one-time pre-Reader configuration and restore it later instead of permanently overwriting unrelated user preferences.

### Security principle

Do **not** turn the accessibility bridge into remote command execution. The server should be able to request only named, documented, locally validated actions such as “report Reader status,” “toggle Reader Workspace,” or “set Voice volume.” The client remains authoritative over local files, audio, keyboard conflicts, browser/OS behavior, and arbitrary scripting.

See `../server-integration/accessibility/` for sanitized reference code and porting notes.


### Exact Beta.76 client implementation points

The public Beta.76 source contains the complete client-side half of CR. The most useful files for implementors are:

- `src/semantic-controls.js` — request allowlist, schema validation, text bounds, server-control snapshot normalization, and semantic binding resolution;
- `src/reader-presets.js` — native/live/fast/quiet Reader presets plus the 13-key Reader and 29-key MUSH-style shortcut definitions;
- `renderer/renderer.js` — receives `NukeFire.Controls.Request`, performs the local Reader action, snapshots/restores pre-Reader settings, and emits `NukeFire.Controls.Result`.

The client accepts **75 explicit control action IDs** in Beta.76. A request is ignored unless `schema` is exactly `1`, `id` is a positive safe integer, `action` is in that allowlist, and `args` is an object. Only a bounded normalized `args.value` string is exposed to the action dispatcher.

The server and client therefore both validate the semantic action name. Neither side treats the action as JavaScript, a shell command, a pathname, or an arbitrary local client command.


## TinTin script storage (Beta 86 development)

Open Preferences, choose TinTin Scripts, then navigate to TinTin Script Storage.
The current directory is a labeled read-only text field that can be selected and copied.
Choose Copy, Move, or Use selected folder before activating Change Location or Restore Default.
Move opens a native confirmation with Cancel as the default; status is announced politely.
Open Folder and Retry / Refresh are ordinary keyboard-accessible buttons. A disconnected
custom drive remains selected, and script operations report errors without changing live
session definitions. Reconnect and retry. If a custom folder's hidden marker is removed,
explicitly reselect that folder using Use selected folder. Test with real VoiceOver/NVDA
before public release.

## Custom Review Categories (Beta 86 development)

In Beta 86, open Reader Workspace, Reader History, Manage Review Categories. In Beta 87, use the direct access described below. Select a category to hide, show or reorder it. Enter a name and one literal phrase per line to add a custom category. Select a custom category to rename it or edit phrases. Save changes or delete it with confirmation. Hidden categories retain history; Main Output is permanent. Custom categories collect future completed terminal lines silently. All sessions use the same definitions with separate histories.


## Beta 87 development — Direct Reader access

Start with `#a11y` (or your chosen client prefix). Use `#a11y review`, `#a11y speech`, `#a11y sounds`, `#a11y keys`, `#a11y workspace`, `#a11y tutorial`, or `#a11y game`. Existing status, diagnostics and profile operations remain available. These local shortcuts work while disconnected; they do not expand the server control allowlist.

Open the same modal category manager with `#review manage`, the first Reader Workspace quick-access button, the first Accessibility Preferences button, or an assigned Manage Review Categories semantic keyboard shortcut. The manager does not change Reader mode or speech ownership. Create New Category focuses the name field; enter one literal phrase per line and choose Create Category. Select an existing category to edit, hide, show or reorder it. Escape or Done restores initiating focus; Return to Game restores command input without clearing the draft. Native screen-reader acceptance is required before publication.

Examples (braces preserve multiword names and phrases):

```text
#review help
#review add {Rare Loot} {Ember Core}
#review match {Rare Loot} {Silver Disc}
#review matches {Rare Loot}
#review select {Rare Loot}
#review latest
#review previous
#review search {Ember Core}
#review unread
#review copy
#review rename {Rare Loot} {Rewards}
#review unmatch {Rewards} {Silver Disc}
#review move {Rewards} 2
#review hide {Combat}
#review show {Combat}
#review remove {Rewards} confirm
```

`#review list` lists exact names and IDs, including hidden categories; use an ID to disambiguate duplicate legacy names. Main Output remains first and permanent. Hidden categories retain history. Confirmed removal deletes custom history in all sessions. The 64-category and 16-phrase limits remain unchanged. Search and matching are case-insensitive literal text, not regex. The commands are direct-player-only, not automation or server-request operations.

Future accessibility changes must provide a discoverable entry point, keyboard-complete operation, meaningful labels, concise feedback, protected command drafts and focus, and regression tests. Avoid duplicate live speech or unused background work. Native VoiceOver/NVDA acceptance remains separate from automated verification.

### Beta 87 Reader help and dismissal

`#a11y` prints one command per line, announces the directory once through the selected speech path, and stores each line in Client Reader history. Use `#review select {Client Reader}` and review navigation to revisit individual commands. Close the category manager with Done, Escape, or a click outside the dialog; Return to Game restores the command input.

### Beta 87 server telemetry

Type a local command from the game input; it never sends a command to the MUD:

- `#review telemetry combat` — reference melee DAMCON, separate defensive components, flat reduction, rolling DPS, combo and focus.
- `#review telemetry progress` — ordinary TNR, lifetime/current/class remorts, group power, alignment, bank balance and stored materials.
- `#review telemetry room` — position and visible mob/player/direct-follower counts.
- `#review telemetry load` — worn/carried/effective weight, weight-only combat wait, signed penalties, item count and input stack.
- `#review telemetry` — all four sections.

The result is spoken once on request and each line is available in Client Reader history. No telemetry packet automatically speaks; no additional per-prompt requests are sent. Missing or disconnected data reports unavailable, not zero. The existing NukeFire State panel contains a quiet compact summary. Reference DAMCON is not total actual mitigation; Mana Shield, Ascension Guard and flat DR must not be added to it.

### Beta 87 Combat Vitals

The Vitals panel displays reference melee DAMCON and rolling 15-second DPS directly beneath Health, Mana, and Movement. The values have plain accessible labels and are not live announcements. Actual zero is displayed as zero; disconnected, unavailable, or unsupported telemetry is labelled Unavailable.

Use your existing Read Vitals shortcut (including Alt+H with the MUSH-style preset), or use any prefix-aware local command:

- `#review vitals` — full vitals including combat telemetry when available.
- `#review damcon` — reference melee DAMCON only.
- `#review dps` — rolling 15-second damage per second only.
- `#review telemetry combat` — detailed defense components and other combat telemetry.

The direct commands announce once and preserve a result in Client Reader history. In Keyboard Preferences assign Read DAMCON and Read DPS if desired; no default hotkey is changed. The existing vital speech format still controls Health/Mana/Movement and does not change DAMCON or DPS. On older servers, Read Vitals retains its previous wording when neither telemetry value is available.
