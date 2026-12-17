# NukeFire Client — Accessibility & Reader Guide

> **For NukeFire Client 0.3.1-beta.88 and the accompanying NukeFire server accessibility controls**

This guide is written for screen-reader, braille, keyboard-first, and NukeFire Voice users. It also includes an implementation overview for MUD developers who want to adapt the server-side SR/CR model.

## Accessibility Flight Recorder (Beta 88)

When something sounds wrong — a duplicated review entry, missing communication cue, or speech being swallowed during combat — you can record a short diagnostic session without sharing your actual conversations.

1. Type `#flight on` (or `#a11y flight on`) in the connected tab.
2. Reproduce the issue, then type `#flight off` to stop and retain the trace.
3. Type `#flight why` for the latest suppression or repetition, `#flight recent 8` for eight recent decisions, or `#flight copy` for a sanitized clipboard report you may choose to share.

`#flight status` reports whether recording is on, retained rows and expired rows. `#flight clear confirm` erases the trace; restarting after off begins a fresh trace. It is disabled by default and never activates automatically, records no game/chat text, usernames, passwords, commands, file paths or raw error messages, and retains only 256 rows plus bounded counters. The trace is in memory and cleared at disconnect, secure input or character change. If possible, stop and copy before disconnecting. Nothing is automatically sent. Clipboard copies remain under your control.

The recorder distinguishes **same stored entry selected** from **different stored entries with identical text** when Reader History still holds both entries. It records native requests and fallback, NF Voice queue/dispatch attempts, governor condensation, sound delivery attempts, Lens/lanes suppression, and communication pairing. It cannot know whether the external screen reader actually finished speaking, a headphone played sound, or the player heard it; requests are not audible delivery.

## Audio Lanes and Catch-Up (Beta 88 development)

Type `#lanes help` or `#a11y lanes`. New profiles start with everything live, and the feature is off until you type `#lanes on` in a connected tab.

| Lane | Automatic speech | Automatic sound |
| --- | --- | --- |
| Combat | Recognized verbose outgoing attacks and DAMCON/DPS narration | Outgoing hit/miss |
| Communications | Recognized public channels (including SSF and gossip) | Recognized public channel cues |
| Watches | Normal-priority personal watches | Normal-priority personal watch cues |
| Navigation | Unchanged | Automatic spatial arrival scans |
| Loot | Unchanged | Ordinary item and credit cues |

Example: `#lanes set combat speech hold`, `#lanes set communications speech paced 8`, `#lanes set loot sound hold`. Live means the old settings decide; paced allows the first eligible request, then withholds until the interval expires; hold withholds eligible automatic requests. The interval is shared by both media in a lane (2–30 seconds); their clocks are separate. `#lanes set combat both live` restores that lane. Saved policies apply to enabled tabs. `#lanes off` restores ordinary listening without erasing catch-up.

- `#catchup` or `#catchup communications` reads counts and the latest few deliberately withheld excerpts, then advances only the selected markers. These are requests, not unique gameplay events and not proof of what you heard; speech and sound for one message can count separately.
- `#lanes recent combat` peeks without advancing; `#lanes status` reports pending counts and settings. `#lanes clear confirm` clears this tab, `#lanes reset confirm` sets every saved policy back to live without clearing existing catch-up.
- No automatic playback of withheld speech or sound. Each lane retains 64 short excerpts; reports identify older expired excerpts. Use Reader Review, Communications or Loot History for their original retained content.
- Existing safety, priority, private/group/system, prompt, incoming damage, kill, health/mana/group/target narration, high-priority watches, manual sounds and explicit review remain outside this policy. Unrecognized line shapes fail open; not a generic safety classifier. The Reader Lens, Activity Profiles and master sound/speech settings still apply. If those settings already withheld a request, it is not counted again by lanes. Secure input, reconnection and actual character changes turn lanes off and clear catch-up; switching tabs never replays old requests.

## Spatial Audio (Beta 88 development)

Spatial Audio is an optional audible compass for the **actual last-reported room**, not the virtual map inspection cursor. Start with `#spatial help` or `#a11y spatial`.

```text
#spatial master on
#spatial volume 35
#spatial demo
#spatial test east
#spatial test west locked
#spatial output mono
#spatial exits
#spatial scan
#spatial gps
#spatial on
#spatial interval 4
#spatial stop
#spatial off
```

| Direction | Audible signature |
| --- | --- |
| North | Middle-high centered tone |
| East | High tone, right |
| South | Low centered tone |
| West | Middle-low tone, left |
| Up | Rising centered tone |
| Down | Falling centered tone |

One direction tone means a last-reported open exit; one extra low pulse means closed, two extra low pulses mean locked, one higher extra pulse means unknown door state. Patterns remain distinct in mono; stereo is useful with headphones but not required. A scan plays reported exits in compass order only: north, east, south, west, up, down. No tone for a direction the server did not report. GPS plays only the last-reported next direction when the local map center matches the actual reported room and its exit was reported; conditions can change. None of these commands move your character.

- `demo` and `test` are safe local calibration, even disconnected. `scan` and `gps` play audio and retain their text in Client Reader; successful playback has no additional spoken confirmation. `exits` reads the same exit states aloud.
- Master Audio Cues must be enabled, unmuted, nonzero and the app foreground. `master on/off/mute/unmute` explicitly changes the existing master audio control, including ordinary soundpack cues. Spatial volume is a percentage of the master; default 35%. Output is stereo by default; mono uses the same pitch/pulse patterns. If the audio context lacks a stereo panner, it falls back to mono.
- `on` enables automatic scans for this tab only; `off` returns to manual-only operation. Automatic scans occur only on changed real Room.Info room IDs, at most once per configured interval; they skip known combat, busy NF Voice, recent Reader dispatch or other active audio. New speech requests/normal sounds/room changes interrupt spatial audio; `stop` stops just spatial audio. Blocked scans are dropped, not replayed after refocus or reconnect.
- The client cannot detect whether an external OS screen reader is already speaking. Test automatic mode at low volume and turn it off if it competes with your reader. Manual scans remain available even when arrival scans are off. Built-in compass signatures are separate from soundpack files and do not replace them.

## Accessible map exploration (Beta 88 development)

Start with `#explore help` or `#a11y explore`. There is no need to open the visual mapper or use a mouse.

```text
#explore here
#explore step east
#explore look
#explore back
#explore nearby 3
#explore frontier 3
#explore frontier 3 2
#explore mark {My camp}
#explore marks
#explore inspect {My camp}
#explore route {My camp}
#explore unmark {My camp} confirm
```

- **Here** reports the actual last-reported room and returns inspection to it. **Step** browses a reported, known map exit only; your character does not move. **Look** and **exits** read the inspection room. **Back** retraces your inspection, not game movement.
- **Nearby** lists rooms reachable within a mapped step radius (1–8, default 3). **Frontier** identifies reported exits toward unvisited or unknown destinations, searching through visited rooms; closed/locked exits are identified, not traversed. Add a page number to either command. These are bounded searches, not a full world list.
- **Inspect** and **route** accept a room ID shown in results or a landmark you named. **Mark** saves the inspection room for this session only (up to 32); **marks** lists them. Reconnecting, character changes, secure input or map reset clear the inspection and landmarks.
- **Route** gives up to 32 mapped directions from your actual last-reported location, not the inspection cursor. Historical map links may have unknown door states; even last-reported open exits can change. No automatic travel, door actions, hidden-room discovery or requests to the server. Use normal game commands to move.

Only your character's visited rooms and the currently revealed BIGMAP are used for room details. Results can be incomplete when the server has not reported a room or exit. Query output is retained in Client Reader history and read by the existing speech owner.

## Reader Lens (Beta 88 development)

Reader Lens controls **automatic terminal speech**, not what the game sends or what the client keeps. It is off by default and independent of activity profiles (which control supplemental narration/watches). The existing NukeFire Voice/native screen-reader owner, focus/mute settings, server speech markers and speech sound triggers retain their behavior.

```text
#lens combat
#lens off
#lens on
#lens status
#lens recent
#lens help
```

Combat mode withholds recognizable outgoing generic verbose hit/miss formats from the server source, plus any custom quiet rules and selected channels. It does **not** blanket-filter combat, incoming attacks, kill/proc information, compact `Reader summary:` lines or unknown formats. On enables only custom rules/channel selections. Off returns to normal speech eligibility without replaying previously withheld lines. Ordinary terminal text, Main/rapid review, Communications, scripting, map, sound cues and generated semantic histories stay as before. The existing speech governor may independently condense queued speech; Lens counts only lines withheld by Lens, not all unheard lines.

Custom examples:

```text
#lens quiet {dust swirls}
#lens keep {golden dust}
#lens channel ssf quiet
#lens channel gossip quiet
#lens channel gossip speak
#lens preview {Dust swirls across the room.}
#lens list
#lens remove quiet {dust swirls}
#lens clear confirm
#lens reset confirm
```

Rules are literal case-insensitive phrases (not regular expressions), up to 24 quiet and 24 keep rules, 120 characters per phrase. Keep always wins. Explicit narrow channel formats must agree with the existing Communications classifier before a channel choice takes effect. Allowed public channels: gossip, shout, holler, newbie, grats, auction, ssf, bonejack. Tell, group, system and Skynet are excluded. Recognized prompts, paging, warning-like text, compact Reader summary, unfamiliar bracketed messages, overlong or control-containing lines are protected. Explicit user rules can nevertheless match unfamiliar ordinary game text; no text parser can identify every possible warning. Structured safety, high-priority speech, tactical/watch announcements, explicit review and prompt-boundary speech bypass Lens entirely.

Preview uses the current tab's mode and reports what a supplied complete line would do without incrementing counts. Lens recent reads up to ten latest withheld excerpts, newest first; the bounded store holds up to 32 excerpts (500 characters each). The complete original display lines remain in ordinary retained review subject to its normal history bounds. These excerpts and counts are memory-only per tab, cleared on connection lifecycle, character change, secure input, or confirmed clear. Rules and channels persist globally; the mode stays manual in each live tab, starts off on new tabs and after restart. Confirmed reset erases custom rules/channels globally but does not change per-tab mode.

`#a11y lens` supports the same arguments. No extra network requests or new default bindings. Users can still manually read all retained terminal output in their native screen reader.

## Activity listening profiles (Beta 88 development)

Select a listening profile from the command line. These are separate from the older `#a11y profile` whole-accessibility setup snapshots.

```text
#activity list
#activity use Grinding
#activity use Exploring
#activity use Crafting
#activity use Grouping
#activity use Boss
#activity use Social
#activity status
#activity off
```

`#a11y activity` accepts the same arguments. A profile affects **supplemental tactical narration and personal gameplay watches only**. It does not suppress ordinary terminal output, communications speech, existing soundpack triggers, safety alerts or manual review. `#narrate on` is required for generated tactical observations; existing master speech, topics, mode, mute, audio and watch configurations remain authoritative. Profiles only further restrict speech eligibility and set a minimum interval (the longer of the base and profile intervals, including the priority quiet period). They never enable speech or watches on their own.

| Preset | Tactical speech topics | Minimum interval | Personal watches |
| --- | --- | --- | --- |
| Grinding | Health, mana, DAMCON, kills | 12 seconds | High priority only |
| Exploring | Target, health, mana, group | 8 seconds | All configured |
| Crafting | History only | Base | All configured |
| Grouping | Target, health, mana, group, kills | 5 seconds | All configured |
| Boss | All enabled base topics | 3 seconds | All configured |
| Social | History only | Base | High priority only |

All observations the base narrator generates and all watch matches remain available in Tactical and Watches review, even when filtered by a profile. High-priority watch speech and sounds remain eligible under existing safety/mute/audio gates. No background or delayed speech is replayed. A profile switch does not erase facts, review position, cooldowns or history, nor change the command draft.

Copy a fixed preset to make it your own:

```text
#activity save {My grinding} Grinding
#activity set {My grinding} output speech
#activity set {My grinding} topics {health mana group kills}
#activity set {My grinding} watches all
#activity set {My grinding} interval 15
#activity use {My grinding}
#activity show {My grinding}
#activity remove {My grinding} confirm
```

Use `topics all` or `topics none`, `output history`, `watches high` or `interval inherit` as desired. Save with no source copies the active profile (or the unfiltered defaults when off). Names are case-insensitive and limited to 48 characters. Up to 16 custom definitions are stored in ordinary client settings; they contain only presentation choices, not gameplay or credentials. Selection is manual and local to each live tab, remains across session switching/reconnect in that tab, starts off in new tabs and after restart. Editing a selected custom profile updates all tabs selecting it; deletion returns those tabs to base settings. No automatic selection based on combat or room transitions.

## Intelligent equipment comparison (Beta 88 development)

No workspace navigation is needed. Ask the game to compare a carried item or a listed shop item, then query the result:

```text
#compare item {reinforced implant}
#compare shop {3}
#compare
#compare stats
#compare stats defense
#compare stats offense
#compare stats sustain
#compare score
#compare slots
#compare extras
#compare review
#compare found upgrade
#compare found all 2
#compare clear confirm
```

Use the actual slot name accepted by the game's compare command (omit the optional slot to let the server choose). `#a11y compare` accepts the same arguments. Item/shop sends one normal `compare explain` request using the existing user-command route, including aliases; it does not equip or buy. After the server report arrives, the summary reads the verdict, selected target, score change, biggest matched weighted gain/loss and selected special edges. Stats expose raw reported modifiers; score exposes weighted class contributions. Base and installed component rows remain separate. A missing or unweighted value is unreported, never zero. Class score is not final DPS, set bonuses or wear eligibility. Armor class and fightspeed can benefit from lower values.

The capture uses the first complete response it recognizes during one explicit request; it has no server request identifier. Avoid issuing other comparisons while pending. It uses pre-substitution text, bounded per session; stale/incomplete captures cannot claim a fresh live result. A 30-second timeout is checked on incoming data or a subsequent query, without background timers. `#compare review` instead interprets the latest retained terminal report, which may be old or altered by substitutions. It never falls back from a partial newer report to an earlier complete one.

`#compare found [all|upgrade|tossup|downgrade|unusable] [page]` reads the last already received Foundlist (run the ordinary game command first). Ten results per page, known zone mismatch and server truncation are reported. These are prototype-based judgments, not comparisons of current installed gear.

No automatic comparison announcements beyond normal game output. Each explicitly requested result is spoken through the existing presentation owner, can be reviewed with `#review select {Equipment Comparison}` and copied with `#review copy`. All successful queries are session-local, memory-only; new connection/character, secure input or confirmed clear clears captured results and the comparison category. Explicit retained-display review may still find historical terminal output. No changes to the server or hotkeys.

## Intelligent Reader bookmarks (Beta 88 development)

Direct keyboard commands, with no extra setup or Reader Workspace navigation:

```text
#bookmark add
#bookmark add {Quest clue}
#bookmark add {Important tell} {Tell}
#bookmark add {Combat moment} {Tactical}
#bookmark list
#bookmark find {ember core}
#bookmark read {Quest clue}
#bookmark jump {Quest clue}
#bookmark context {Quest clue}
#bookmark previous
#bookmark next
#bookmark last
#bookmark back
#bookmark rename {Quest clue} {Vault entrance}
#bookmark remove {Vault entrance} confirm
#bookmark clear confirm
```

`#a11y bookmark` accepts the same arguments. Bare add creates a unique name (Bookmark 1, Bookmark 2, etc.). Add without a category saves the currently reviewed entry if the review cursor is active, otherwise the latest eligible entry in the selected category. An explicit category name or ID saves its latest eligible message, regardless of its existing cursor. Use `#review list` to find categories. Bookmark command feedback is excluded from capture. A stale cursor is not silently replaced by a nearby line; review a retained entry first or specify the category. Names are case-insensitive, up to 64 characters.

Read returns the saved copy without moving review; jump selects the original retained entry and category using its exact sequence, and normal review keys continue from there. When an original is hidden, cleared, removed, or trimmed, jump reads the saved copy instead without moving the cursor. List labels original availability. Previous and next wrap in creation order, last jumps to the newest saved bookmark. Back restores the review position before the first successful jump until returned; it will not jump to an approximate location if the original position no longer exists. If the original category was unanchored, back restores live review in that category. Context reads up to two nearby lines on either side as they existed at capture, not a reconstruction. Find searches saved names, category, character, text and context literally.

Each session supports up to 32 explicitly saved bookmarks, with at most 4,096 characters for the main saved line and 1,024 per nearby line; long excerpts are labelled. Read/jump/context are copyable using existing `#review copy`. Bookmark storage is memory-only per live session/tab: copies can survive ordinary history trimming, clearing source categories and reconnects in that same tab, but do not survive closing the tab or restarting the app. Saved copies can contain player messages; no automatic capture or export. Remove/clear affect only the saved copies, not the previously printed feedback or existing output/history. No new server requests, gameplay automation, speech ownership changes or default hotkeys. No bookmark operations during secure input.

## Tactical combat narration (Beta 88 development)

Off by default. Type these directly into the normal command input:

```text
#narrate on
#narrate mode balanced
#narrate mode brief
#narrate mode detailed
#narrate output history
#narrate output speech
#narrate interval 10
#narrate interval auto
#narrate topics
#narrate topic dps off
#narrate now
#narrate recent
#review select Tactical
#narrate clear confirm
#narrate off
```

`#a11y narrate` accepts the same arguments. Brief uses fewer milestones and no automatic DAMCON/DPS changes, with an eight-second default interval. Balanced uses five seconds and detects significant consecutive DAMCON/DPS changes while fighting. Detailed uses three seconds, additional milestones, smaller telemetry changes, and at most two observations per spoken batch. A custom interval of 3–30 seconds overrides the mode interval. Topics: target, health, mana, group, damcon, dps, kills. Topics affect auto-observations; `now` always lists known last-reported facts, not guesses. The target-health milestones require a stable reported target instance; a cleared target is not presented as a win. Kill windows use the server's actual reported counts.

These are optional extra announcements, not a replacement for terminal speech. Safety and spoken personal watches take priority, with a quiet period afterward. Muted, background and cadence-suppressed observations are reviewable rather than replayed into speech. Rapid repeated threshold crossings have a short per-topic/subject cooldown; `recent` returns at most ten of the last 100 observations, and the normal Tactical Reader History category retains observations within its existing bounds. No new keybindings or focus changes. Settings persist across restarts; gameplay history stays in memory per session. New connection/character clears narration history; resync/secure input resets comparisons; off clears Tactical history across sessions. Existing safety and watch settings are unaffected.

## Reader Time Machine (Beta 88 development)

This is a silent, entirely local, on-demand gameplay recap. To opt in:

```text
#recap on
#recap
#recap 30s
#recap combat 2m
#recap loot 5m
#recap tells 5m
#recap comm 2m
#recap vitals 1m
#recap progress 5m
#recap room 5m
#recap affect 5m
#recap watches
#recap details combat 2m
#recap mark
#recap missed
#review select recap
#recap status
#recap clear confirm
#recap off
```

`#a11y recap` is an alternative entry point. A bare recap summarizes the last two minutes of observed events; time windows are 1 second to 15 minutes. Details returns the ten newest relevant observations, in chronological order. The Recap category holds each requested report line for normal Reader Review. Nothing is spoken automatically as the timeline records. Missed means new retained observations since the last catch-up or explicit mark, not proof that speech was unheard. It advances the checkpoint only for that session.

Recaps include known, received structured facts only. Health and other scalar observations may be sampled on incoming packets at least five seconds apart when unchanged. Combat damage/kills/deaths sum whole server windows by receipt time rather than estimating partial windows. Missing fields on older servers do not become zero. Partial history warnings identify late recording start, the time limit or evicted categories. Communications use the existing paired records, so real repeated messages survive and terminal/GMCP copies do not double count. Explicit comm/tells reports include the latest five matching excerpts; details includes up to ten. The all-category summary prioritizes core vitals and counts. Use specific category queries for other fields.

Recording is off by default; opt-in persists, gameplay data does not. Each session has separate bounded memory-only history and catch-up state, including inactive sessions. Disconnect permits review until time limit; a fresh connection or character change clears the previous timeline and Recap category. Session activation does not replay speech or clear data. Off discards timelines and the Recap category for all sessions; clear confirm clears only the current timeline/category. Ordinary terminal, communication and other review histories, including previously printed recap results, remain unchanged. No new game commands, subscriptions, or automation authority. Native screen-reader and live game acceptance remain pending.

## Personal Gameplay Watches (Beta 88 development)

Use these local commands from the normal command input, including while disconnected. No Reader Workspace navigation is necessary. Start with:

```text
#watch help
#watch fields
#watch add {Low health} hp below 30
#watch add {Defense falls} damcon drop 5
#watch add {DPS drops} dps drop-percent 25
#watch add {Rare material} loot contains {Ember Core}
#watch add {Mentions} comm contains {MyCharacter}
#watch mode {Rare material} both
#watch cue {Rare material} kill
#watch cooldown {Low health} 15
#watch priority {Low health} high
#watch list
#watch test {Rare material}
#watch recent
#review select watches
#watch disable {Low health}
#watch enable {Low health}
#watch remove {Low health} confirm
#watch off
#watch on
```

`#a11y watch` is an alternate entry point. Watches are absent by default; creating a rule opts in. Rules apply across all sessions, with independent baselines and cooldowns. Edits reset sampling baselines; first values, missing values, reconnects and full resyncs never fabricate crossings. Percent-based vitals use server values; DAMCON drops use percentage points and DPS drop-percent requires confirmed fighting in consecutive snapshots. A cooldown suppresses subsequent crossings (no delayed alert). Literal text matches are case insensitive, not regular expressions. Group rules track each member separately. The room and affect watches report observed changes after a baseline. Only structured loot is watched, not guesses from text.

Modes: speech, sound, both, or history. The default is speech with a ten-second cooldown. Existing voice/foreground/important-announcement and sound settings still apply; simultaneous safety alerts win. No automatic speech or sound from inactive sessions. Test intentionally reads its result and attempts the selected cue where applicable; it does not insert a real match. The Watches category appears after the first match. All retained alerts can be reviewed, even when suppressed by presentation gates. The last ten are also accessible through watch recent. All definitions persist locally (32 maximum); histories are bounded and not written to disk. These controls do not change any game settings or automate gameplay. Native-reader/live-game acceptance is still pending.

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
