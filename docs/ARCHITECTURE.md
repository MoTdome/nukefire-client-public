# Architecture

## Accessibility Flight Recorder

`src/accessibility-flight-recorder.js` is a pure browser/CommonJS bounded diagnostic overlay on the existing presentation journal. It stores a 256-row circular trace only after explicit per-tab activation; fixed route/outcome/reason/category allowlists and relative time, count units, and fixed-key cumulative counters; no raw journal text, reasons, source identifiers, private/user content, hashes or persisted trace. Explicit Reader History selection compares the previous numeric sequence with the selected sequence; only if different does a non-mutating lookup in the present category compare original retained text, without copying it into the trace. Distinction is between the same selected entry and distinct retained entries with equal text, not proof of duplicate playback.

Actual existing native line requests/fallback posting and explicit NF Voice/ARIA requests are observed without creating another speech owner. Native async fallback and ARIA microtask trace callbacks require the original active tab and trace generation. Optional Self-Voice callbacks count actual line enqueue, immediate backend attempts, governor discard, priority displacement and later governed dispatch; no additional queue, timer or utterance. Marker filtering is annotated as a chunk containing server markers, not proof every line was suppressed. Speech triggers record actual suppression, audio-lane/Lens decisions retain their independent policy. Existing semantic presentation journal decisions are projected into fixed reason codes; missing IDs are not attributed to unrelated last events. Semantic cues with no packet event get a dedicated cue record. Canonical communication pairing emits a metadata-only diagnostic if opt-in; distinct observations still use existing journal collapse semantics.

The only export is explicit clipboard copy using the existing Electron bridge (standard clipboard fallback if absent), containing fixed setup flags and trace counts/rows; no raw settings, names, paths or raw error text. Queries use the existing Reader output path with diagnostic self-recording disabled; no automatic replay or report traffic. Reset trace on secure, actual identity and connection boundaries, not an ordinary tab change. All counters describe client decisions or requests and cannot establish physical or external screen-reader delivery.

## Audio lanes and Catch-Up

`src/audio-lanes.js` is a pure CommonJS/browser settings and session policy module. Five fixed lanes, fixed supported media, normalized live/paced/hold settings, bounded shared interval per lane and independent medium clocks. The renderer allocates a per-tab policy only for explicit activation; only preferences persist. Ordinary automatic speech passes the existing Lens decision first, then reuses its strict public channel and outgoing combat classification (including protected lines and active keep literals). Explicit and priority speech/prompt boundaries bypass. Routine semantic sounds are gated only after existing master/foreground/soundpack/cue eligibility; public GMCP communication bodies require a known sender and canonical public channel, while display lines must independently match the conservative classifier. Automatic spatial arrival requests use the same existing readiness/cadence; manual scans are exempt. Normal watch presentations and routine DAMCON/DPS tactical observations are gated after existing selection, so withheld items consume the original selection slot and do not cause backlog replays. High priority remains exempt.

Each tab has five fixed 64-excerpt rings with counts, monotone sequence and per-lane catch-up markers. No unbounded audio queue, disk log, timer, recognition of actual auditory delivery, or new event per ordinary line. Catch-up counts requests, selects at most five chronological recent excerpts and advances only selected markers; older evicted evidence is reported. Existing terminal, review, communications and loot histories remain independent. Lifecycle/identity/secure resets clear mode and rings; ordinary tab activation does not reprocess old data. Explicit status/results use the existing single presentation owner and quiet Client Reader entries.

## Spatial audio

`src/spatial-audio.js` handles pure direction/door signatures, settings and command planning, and keeps one parsed last-reported Room.Info plus a matching server GPS next-exit hint per tab. No graph traversal or map mutations. Auto is manual per tab, off on lifecycle/identity/secure boundaries; actual Room.Info room-ID transitions alone may trigger scans, never snapshots or tab activation. Same-room packets update door flags and GPS validity. Bounded six directions, at most 18 tones under 1.5 seconds, minimum 2–15 second interval. Room evidence is derived directly from the existing packet, not guessed from graphical positions or inspection cursor.

`AudioCueController.playSpatial` creates a separate, disposable oscillator/gain/stereo-panner group using the existing context and master playback gates, multiplied by relative spatial volume. Missing stereo panner uses the mono pitch signatures; a suspended context may be unlocked but no sequence is queued. Ordinary soundpack cues preempt spatial only; master controls and focus/identity/session resets stop it. The renderer's existing Reader dispatch paths cancel spatial cues without altering speech eligibility or history; auto additionally yields to known combat, safety/watch/ordinary cue dispatch, busy NF Voice or recent Reader requests. Native OS speech occupancy is not observable. Successful explicit playback uses quiet Client Reader/terminal confirmation; failed playback and other commands use existing single speech owner. Three bounded global preferences persist, not the arrival mode or evidence. No new polls, timers, default bindings, soundpack schema changes or server actions.

## Accessible map exploration

`src/accessible-map.js` is a pure query-time browser/CommonJS map view and command module. Current Room.Info exit details take priority over matching BIGMAP adjacency; BIGMAP only grants locally revealed room detail, and outside the current snapshot graph detail is restricted to `MapperGraph.hasVisited` for the active character. Explicit bidirectional live links alone create reverse edges; the server emits one direction's door flags, so reverse door state and historical edge status are uncertain. No changes to map topology, schema, requests, graphical view or speedwalk. On demand, BFS has fixed 1,024-room / 32-step caps, local nearby/frontier radius at most eight, eight rows per page. A lazy tab-local cursor, 32-position inspection stack and 32 named landmarks are reset on lifecycle/identity/security boundaries. Character changes and secure input gate old Room.Info/BIGMAP until renewed evidence arrives. Readable command results go through the existing single speech owner and Client Reader history; no automatic announcements.

## Gameplay semantic watch lane

`src/gameplay-watches.js` is a pure browser/CommonJS module. The renderer consumes already received GMCP packet bodies and post-pairing canonical communications, not rendered text or activation snapshots. No additional server polling or script mutation. A per-session lane retains bounded typed events and alert records only in memory; its definitions live in normalized client preferences. No enabled watches and no Time Machine opt-in means no lane allocation. Existing accessibility journal and Reader History retain presentation decisions and reviewable alerts; raw game output is unchanged.

## Reader Time Machine

`src/gameplay-recap.js` is a pure browser/CommonJS timeline/query module. An optional subscriber to the existing gameplay lane receives actual structured samples and discrete events, not rendered snapshots or local command feedback. Independent fixed-capacity rings retain up to 4096 combat windows, 2048 vitals samples, 512 progression, 512 communications and 256 each loot, room, affect and watch events per session. Queries cover at most 15 minutes and report evictions, late recording start and catch-up truncation. They use receipt time, full combat windows and a sequence checkpoint to avoid repeated catch-up events even at the same millisecond. No intersession merging, timer-based polling or disk history.

## Tactical combat narration

`src/combat-narration.js` is a separate pure browser/CommonJS consumer of already received packets, independent of watches/recap. No allocation while disabled, no timers or network changes. Each enabled session uses bounded 100-observation history, 64-member baseline and 256 cooldown keys. Ratios require known finite nonnegative values and positive maxima. Explicit target clearing is separate from missing data; a stable instance ID is required for opponent HP comparisons. Only consecutive fighting telemetry is compared for DAMCON and rolling DPS. Real packet ingress after existing safety and watch handling determines a noninterrupting speech request (or a retained review-only observation). Priority speech advances the same quiet-period gate even when its packet has no tactical event. Settings persist, not gameplay history. Reset on character change, connection boundary, actual snapshot resync and secure input; no activation replay, no extra subscriptions or polling.

## Reader Lens

`src/reader-lens.js` normalizes bounded global rule definitions, evaluates a pure line policy and owns a lazy session-local mode/count/32-excerpt ring. No background processing. The native automatic line callback invokes a wrapper after history inclusion; it checks the native speech owner and focus before applying Lens. NF Voice's existing complete-line `write` path accepts an optional `shouldSpeakLine` function after its existing priority determination, before governed queue insertion; evaluation uses the full non-truncated line. Existing server speech markers and speech-trigger routing run first. Neither path modifies the history inclusion callback, raw terminal output, communication pairing or sound trigger routing. Prompt boundary calls deliberately bypass the predicate, as do explicit `announce`/`speak`, semantic safety and all supplemental speech. The old off path has no rule scans, new timers or protocol activity. Fixed combat text patterns use short, punctuation-restricted variable segments from the outgoing verbose source templates, not inferred incoming or unknown combat. Explicit custom literals are not a semantic classifier. Counters are only withheld eligible lines, not an estimate of unheard speech. No per-line journal insertion; bounded recent diagnostics are queried explicitly to avoid high-combat logging overhead.

## Activity listening profiles

`src/activity-profiles.js` is a pure CommonJS/browser policy, normalization and local command module. Settings retain only bounded custom definitions (16; six immutable presets are code). The renderer stores a resolved profile reference per live session; selection is never serialized, and profile edits re-resolve only selected references. Ingress with no profile follows the existing presentation path; with a profile, already-generated tactical observations are filtered before speech selection, not before observation/history ingestion. The existing narrator uses the greater of the base interval and optional profile minimum, preserving both last speech and priority timestamps. Watch presentation records all alerts and review entries before the filter; normal-priority speech/cues may be suppressed with an explicit journal reason and high-priority watches retain existing gating. No new packet subscriptions, game requests, timers, auto-detection, terminal filtering or reset of observation baselines when switching profiles.

## Intelligent equipment comparison

`src/equipment-comparison.js` is a pure browser/CommonJS parser for the existing server compare/compare explain text and Foundlist projection. The renderer allocates capture lazily on direct commands and taps active/background pre-display plain text only while a request is pending. Each lane caps input to 128 Ki characters, 256 lines and 2,048 characters per line, checks age on ingress/query, and finishes on a validated final score or a prompt boundary with a valid core. The ordered core requires the reported slot, score, matching target and exact verdict; each breakdown checks its own final score against the core. Repeated known base/component stat rows aggregate within their own category, no missing-value inference. This legacy text protocol has no request ID. A retained-terminal fallback is only used on explicit query and labels its display substitutions/history provenance. No new GMCP/MSDP requests, scoring code, background timers, automatic speech or default keybindings. Results and review category are session-local; capture is cancelled or cleared at disconnect/connection, character changes and secure input. Foundlist reads the existing normalized snapshot with the known room-zone check and bounded pages.

## Intelligent Reader bookmarks

`src/reader-bookmarks.js` consumes Reader History only on explicit local commands. A lazy per-session store caps named bookmarks at 32, saved text at 4,096 characters and surrounding lines at 1,024 each (up to two before and two after). Capture uses a non-mutating exact cursor/last-eligible snapshot; jump validates category visibility and the original monotonically allocated sequence before changing selection or read position. Missing/hidden/evicted entries use bounded saved excerpts and leave the current cursor unchanged. Back restores the first pre-jump anchor exactly or its unanchored category without advancing read state. No scans on incoming data, network requests or serialization. Bookmark-specific feedback is tagged at local system insertion, excluded from new capture and not inserted in communications; existing ordinary terminal and system behavior is unchanged. The existing last-reviewed clipboard source is captured/restored with session state.

## Process boundary

### Electron main process

- `main.js`
- Owns the application window, menus, and IPC handlers.
- Creates the connection manager.
- Must not expose unrestricted Node APIs to renderer content.

### Preload bridge

- `preload.js`
- Exposes a narrow, explicit IPC API through Electron context isolation.

### Renderer

- `renderer/index.html`
- `renderer/styles.css`
- `renderer/renderer.js`
- Owns presentation, input handling, scrollback, prompt display, and user interaction.

### Protocol and transport

- `src/connection-manager.js`
- Owns TCP lifecycle and UTF-8 stream decoding.

- `src/telnet-parser.js`
- Owns Telnet IAC parsing, option negotiation, GA/EOR prompt boundaries, subnegotiation, GMCP framing, TTYPE, and NAWS.

- `src/ansi-parser.js`
- Owns ANSI stream state and conversion to renderer-safe style runs.

## Current data path

```text
NukeFire TCP stream
  -> ConnectionManager
  -> TelnetParser
  -> UTF-8 text callback
  -> Electron IPC
  -> renderer ANSI parser
  -> output DOM
```

Outgoing data:

```text
command input
  -> renderer IPC bridge
  -> ConnectionManager.sendCommand()
  -> TCP socket with MUD line ending
```

## Foundation concerns

### Blank commands
The renderer currently rejects empty commands before they reach the transport. Pagination requires an empty command to be represented as a transmitted line ending.

### Scroll following
Incoming text follows output only when already near the bottom. Sending input should explicitly restore live-follow mode and scroll to the bottom.

### GA and EOR
Telnet GA (`IAC GA`) and EOR (`IAC EOR`) are command boundaries rather than printable data. They are forwarded as structured prompt-boundary events and shown in the Protocol panel for live diagnosis. They may later drive prompt framing. They are not the mechanism that advances pagination; pagination still requires transmitting a blank command line.

## Future shared pipelines

Customization features must converge on one outgoing command pipeline and one incoming event pipeline. See `PRODUCT_VISION.md`. Aliases, actions, timers, buttons, pathing, and NukeFire-native panels must not bypass independent send paths.


## Accessibility data path

The visual terminal is not the source of truth for accessibility. Incoming ANSI text also maintains a plain-text reader state containing complete lines and prompt fragments.

```text
NukeFire text and structured protocol events
  -> complete plain-text lines / prompt boundaries
  -> shared NukeFire state
  |-> visual terminal and panels
  |-> on-demand accessible summaries
  `-> controlled important-event announcer
```

The main output region uses `aria-live="off"` so combat does not flood VoiceOver. A separate polite announcer handles concise, requested summaries such as the last line and current vitals. Incoming output must not move keyboard focus or the user's review position.

## Structured NukeFire protocol state

- `src/gmcp-store.js`
- Owns the canonical, serializable GMCP snapshot.
- Normalizes NukeFire package names case-insensitively.
- Applies full-state packets and incremental `Group.Remove` updates.
- Keeps only a bounded communication-channel history.

The structured path is:

```text
NukeFire GMCP subnegotiation
  -> TelnetParser framing and JSON decode
  -> ConnectionManager
  -> GmcpStore canonical package update
  -> immutable renderer snapshot over IPC
  |-> vitals meters
  |-> character / room / group summaries
  `-> future mapper, channel, target, and automation systems
```

The renderer must not scrape terminal text when equivalent structured GMCP data
exists. Text parsing remains a fallback for pre-login output and servers that do
not provide the needed package.

## Terminal capability path

Before connection, the renderer reports accessibility preferences and measured
terminal rows/columns through the preload bridge. The connection manager supplies
those values to the Telnet parser during NukeFire negotiation.

```text
renderer preference + measured output geometry
  -> explicit IPC methods
  -> ConnectionManager session settings
  -> TTYPE / MTTS and NAWS replies
```

Changing terminal size after NAWS is enabled sends a new NAWS frame only when the
rows or columns actually changed. Screen-reader preference changes update future
TTYPE replies; the initial value is always synchronized before connecting.


## Settings persistence

- `src/settings-store.js`
- Owns the versioned application settings schema.
- Runs only in the Electron main process.
- Writes to Electron's per-user application-data directory.
- Uses a temporary file and atomic rename, retaining the previous valid file as
  `settings.json.bak`.

The renderer remains sandboxed and accesses settings only through the explicit
preload IPC bridge. Existing `localStorage` values are supplied once as migration
input, then mirrored as a compatibility fallback during this foundation interval.

```text
existing renderer preferences
  -> explicit migration snapshot over IPC
  -> SettingsStore validation and normalization
  -> settings.json + settings.json.bak
  -> normalized settings returned to renderer
```

Milestone 1.3a deliberately does not change the window layout, sidebar, terminal
DOM, output scrolling, or workspace behavior. Preferences UI and panel layouts
remain separate later intervals.

## Workspace layout metadata

The renderer keeps the terminal shell independent from customizable panel layout.
Workspace settings now contain five orthogonal pieces of metadata:

```text
panels       visible or hidden
layout       dock region and stable order
dockSizes    left/right/far-right widths and lower height
tabGroups    panel-to-group membership
activeTabs   selected panel for each group
```

Schema 5 normalizes every older layout into one independent tab group per panel.
A tab group may exist only inside one dock region. Moving a panel between regions
separates it first, which prevents invalid cross-dock groups. The renderer reparents
only panel DOM nodes; it does not replace the terminal shell, output node, or command
input.



## Communications pipeline

`src/communications.js` owns channel normalization, split-safe text buffering, conservative fallback classification, and structured GMCP message normalization. The renderer owns only the bounded view model, filtering, unread counters, and DOM presentation.

```text
Comm.Channel / NukeFire.Comms.Message GMCP
  -> GmcpStore canonical package event
  -> communications normalizer
  -> bounded communications view model
  -> dockable filtered panel

ANSI terminal text
  -> unchanged main terminal rendering
  -> stripped plain-text copy
  -> split-safe conservative classifier
  -> communications view model only when confidently recognized
```

Structured GMCP is authoritative. The text path is deliberately conservative and never removes, gags, or redirects terminal output. Equivalent GMCP and text copies are deduplicated within a short window. Message history is intentionally in-memory in this interval; only panel layout and selected-filter preferences are persisted.


## NukeFire Context Deck pipeline

`src/context-deck.js` is the bounded client-side contract for `NukeFire.Context`. It sanitizes labels and identifiers, caps collection sizes, validates text/number/select arguments, and builds one ordinary command string. It does not contain NukeFire eligibility or cost rules.

```text
current NukeFire room and character state
  -> server builds NukeFire.Context snapshot
  -> TelnetParser frames and decodes GMCP
  -> GmcpStore stores context.state
  -> Context Deck renders native DOM cards and forms
  -> player activates a control
  -> shared sendCommand pipeline sends an ordinary MUD command
  -> server validates and executes it
  -> client requests a fresh NukeFire.Context snapshot
```

The renderer never uses `innerHTML` for server-supplied context data. Destructive actions may include server-authored confirmation text, but confirmation does not replace server-side validation. The card container uses `aria-live=off`; a separate concise summary is available without turning room movement into an announcement stream.


## Multi-session pipeline

`src/session-manager.js` runs in the Electron main process and owns a bounded set
of independent `ConnectionManager` instances. Each connection keeps its own socket,
Telnet parser, GMCP store, terminal size, client preferences, and paced command
queue. The renderer receives tagged `{ sessionId, type, payload }` events.

`src/session-runtime.js` owns the renderer-side state that must not leak between
characters: ANSI stream state, output runs, plain-text review state, command
history, vitals, Communications, Affects, Context Deck, and mapper movement state.
Only the active runtime is attached to the visible terminal and dock panels.
Inactive sessions continue collecting bounded event data and expose a quiet unread
badge; they do not start render or countdown loops.

```text
session tab / #target command
  -> preload sessions:* IPC
  -> SessionManager routing
  -> target SessionCommandQueue
  -> target ConnectionManager
  -> target TCP socket

TCP / Telnet / GMCP event
  -> owning ConnectionManager
  -> tagged session:event IPC
  -> owning renderer session runtime
  -> visible DOM only when that session is active
```

The session coordinator does not poll terminals or rescan scrollback. Future
aliases and actions must feed this same routing/queue path and must preserve the
session tag on every event.


## Multi-command Action dispatch

Action definitions compile a maximum of 10 top-level semicolon-separated templates.
Splitting occurs before wildcard substitution, so server-authored capture text cannot
create additional commands. On a completed-line match, SessionManager validates the
entire substituted list and completed alias expansions before dispatch. Accepted
items then traverse the same alias, target-routing, and bounded per-session queue path
as typed commands. The rate limiter charges one slot per generated command.

## Incoming Gag filtering

Each session owns a bounded raw-line filter between its ConnectionManager and renderer
text event. The filter retains only an incomplete line, evaluates complete cleaned text
through the global GagEngine, and emits original ANSI-bearing bytes to the terminal only
for visible lines. Hidden raw lines travel on a Communications-only event so recognizable
channels remain available without entering terminal or screen-reader history. Actions also
consume the original stream independently. Structured communication GMCP remains
authoritative and deduplicates against the text copy. GA/EOR boundaries flush pending
prompt text, and oversized unterminated text fails open.

## First-run workspace defaults (schema 16)

Fresh normalized settings place Affects and Communications in independent left-dock
panels. Mapper and Context Deck share the `mapper` tab group in the upper right with
Mapper active, and Vitals follows as an independent right-dock panel. Quick Commands,
NukeFire State, and Protocol remain hidden. Migration compares the complete schema-15
default workspace before replacing it so customized records are not partially rewritten.

## Compact Speedwalk pipeline

`src/speedwalk-engine.js` is a DOM-free parser for the default-on compact route grammar.
It accepts only `n`, `e`, `s`, `w`, `u`, and `d`, with optional decimal repeat counts
before a direction. Parsing occurs after alias expansion and validates the complete
route before queueing any movement.

```text
ordinary typed command / completed alias
  -> Speedwalk enabled check
  -> bounded compact grammar parse (maximum 200 steps)
  -> atomic enqueue into the active SessionCommandQueue
  -> default zero-delay bounded drain sends separate ordered movement lines
  -> tagged speedwalk-step events preserve the sent direction sequence
  -> Room.Info / prompt boundaries resolve that movement-intent queue in order
  -> mapper records successful movement without imposing an artificial timer
```

The default queue interval is zero so compact routes do not manufacture client-side
latency; explicit non-zero pacing remains supported for deliberate paced/cancellable
callers and tests. A leading backslash bypasses parsing for ambiguous direction-only
words. Manual ordinary input removes any still-unsent speedwalk-tagged queue entries
before it is queued; `#speedwalk stop` does the same without disabling future parsing.
Action validation
blocks both Speedwalk management directives and ordinary commands that would become
compact routes, preventing one incoming line from creating a large movement burst.
The setting is global, defaults on for fresh settings, preserves an explicit saved off
choice, and persists in settings schema 17.

## Native application icon pipeline

The approved NF emblem is normalized once into `build/icon.png` at 1024 by 1024 pixels
with transparent outer corners. Platform containers are committed beside it:
`build/icon.icns` contains the macOS application representations and `build/icon.ico`
contains common Windows icon sizes. Electron Builder reads those files from its `build`
resources directory. Only the PNG is included in application files so BrowserWindows and
the macOS development Dock can use the same identity at runtime. The icon pipeline has no
renderer IPC, network, settings, terminal, or accessibility dependency.

## Manual command-line batch pipeline

The renderer and main process share `src/client-command-parser.js` for top-level
semicolon analysis. The renderer uses the analysis only for connection gating, prompt
framing, and renderer-local hyperlink commands; `SessionManager.dispatchInput()` owns
the actual ordered dispatch. This keeps manual batching out of alias, Action, delay,
loop, macro, and Speedwalk expansion paths, which already have their own bounded
command-list semantics.

```text
manual command-bar line
  -> brace/quote/escape-aware validation (maximum 20)
  -> renderer connection and prompt classification
  -> ordered SessionManager dispatch
  -> normal client command / alias / variable / routing / queue pipeline
```

The entire line is validated before any part runs. Braced and quoted semicolons remain
inside their command, while `\;` becomes one literal server semicolon only when the
manual command part reaches the ordinary outgoing path. A session activation earlier
in the list becomes the source for later parts. Renderer-local `#links` and `#link`
commands are interleaved without creating a second history entry or bypassing the
coordinator for the remaining commands.

## Physical-key macro pipeline

`src/macro-engine.js` owns normalized physical-key signatures, bounded command
lists, enable state, persistence snapshots, and TinTin-style class membership.
It is DOM-free and shares keyboard-code normalization with
`src/keybinding-engine.js`.

The renderer listens at the document capture boundary so an explicit macro wins
over an overlapping configurable shortcut. A matching key launches every stored
command sequentially through `sendCommand(command, { preserveInput: true,
recordHistory: false })`:

```text
physical KeyboardEvent.code
  -> MacroEngine signature lookup
  -> secure/modal/editing/repeat guards
  -> ordered macro command list
  -> normal sendCommand / routeCommand pipeline
  -> aliases, variables, client commands, routing, queues, and network delivery
```

The terminal, an empty command input, and a fully selected last-sent command remain
valid macro surfaces. An actively edited draft blocks TinTin macros so printable
shortcut chords can continue typing normally. Configurable keyboard shortcuts use
their persisted `worksWhileTyping` flag: false by default, with an explicit per-
shortcut Preferences opt-in. Both paths dispatch with `recordHistory: false`, so
neither can replace blank-Return repeat. Other editable form fields are excluded.
Secure echo, Preferences, knowledge/dialog overlays, Find, composition events, and
repeated keydown events fail closed. Macro definitions persist in settings schema 32
and travel through session snapshots and class save/clear/load without introducing a
second command-dispatch path.

## Visible-text substitution and highlight overlay

`src/substitute-engine.js` owns normalized, persistent substitute definitions and a
bounded DOM-free run transformation. `src/highlight-engine.js` then decorates the
resulting visible runs. Incoming ANSI is parsed once, completed lines are substituted
once, and Highlights match the final displayed wording before xterm rendering.

```text
original incoming bytes
  |-> Actions, Gags, Communications, vitals (original text)
  `-> safe ANSI runs -> SubstituteEngine -> HighlightEngine -> terminal/review/reader
```

Captured substitute text retains its original ANSI style and safe OSC 8 link metadata;
literal replacement text inherits the match's starting presentation. The substitute
pass never feeds inserted text back into itself. Highlights then split only matching
visual ranges and never rewrite words or links. The completed-line buffer is active only
while a Substitute or Highlight definition is enabled, allowing matches to span transport
chunks; prompt boundaries and disconnects flush any remaining fragment. Local `#showme`
and formatted `#echo` text use the same substitute-then-highlight display path while
retaining Communications/vitals isolation. `#showme` explicitly re-enters the Action
line buffer; `#echo` emits the approved local-text event without that Action step.

`src/echo-format.js` owns bounded TinTin-style formatting. It sanitizes all user input
before formatting, accepts at most 30 arguments, caps field widths, precision, and
visible output, and generates only whitelisted ANSI from known color names or `<abc>`
codes. The terminal parser removes those generated controls from reader text while
preserving their visual style.

## Bounded TinTin math and stored formatting

`src/math-engine.js` tokenizes one ASCII numeric expression into a bounded Pratt
parser and evaluates the resulting AST without `eval`, `Function`, properties, or
host callbacks. Token, node, operation, dice, root, shift, magnitude, precision,
and output limits are enforced before a result can reach `VariableEngine`.
Logical and ternary nodes short-circuit, and integer division remains distinct
from decimal division.

`SessionManager` owns `#math` and `#format` so both use the same Variable,
ClassManager, Alias, Action, routing, batch, and Pipeline Debug state. Format
reuses `src/echo-format.js`; `%m` delegates only to the bounded math evaluator.
Stored Format output rejects generated ANSI rather than placing terminal controls
inside persistent Variables.

Action preparation defers persistent-variable expansion only for the approved
local scripting directives `showme`, `show`, `echo`, `math`, and `format`.
Their directive names are still prevalidated before the burst runs, but their
arguments expand at dispatch time. This preserves sequential script semantics
without allowing a changed Variable to inject a server or management command.

## Fast combat terminal pipeline

The beta.9 renderer separates immediate processing from visual paint:

```text
session text event
  -> ANSI/session runtime immediately
  -> reader, Communications, vitals, Actions/Gags immediately
  -> bounded pending visual runs
  -> one requestAnimationFrame flush
  -> one DOM append + incremental trim + line update + optional follow scroll
```

Session history and pending visual runs coalesce adjacent entries with the same style
signature, capped at 32,768 characters per run. Rendered nodes store their own character
counts, so scrollback trimming removes or shortens only the oldest affected nodes instead
of reading the complete terminal string after every network chunk.
## Experimental xterm.js visual layer

The terminal migration deliberately preserves the existing pipeline boundary:
network/Telnet parsing, completed-line Actions and Gags, Communications extraction,
reader text, prompts, Variables, and per-session stored runs execute before rendering.
The selected visual adapter receives only approved styled runs. This permits xterm.js
testing without giving a terminal emulator authority over NukeFire automation or state.

A single adapter serializes live writes, clear operations, and complete session
replacements. The custom DOM renderer remains a selectable fallback during migration.


## xterm visual write path

The NukeFire line pipeline remains authoritative. For the active session, the already
gag-filtered live text is sanitized to retain SGR only and is then written directly to
xterm.js so server colors are not reconstructed or lost. Stored runs remain the source
for session restoration, engine switching, reader text, Find state, and persistence.

## Display text presentation

`src/display-text.js` is a small dual browser/Node module that normalizes visual
panel-label and Mapper-room-label preferences. The renderer may shorten visible
panel headings and tabs, but full panel names remain the accessibility identity.
Mapper room labels are visual SVG decoration only; authoritative room data and the
accessible room summary continue to come from the existing Mapper state path.

## Optional pipeline debug

`src/pipeline-debug.js` owns normalization, bounded retention, safe text cleanup,
and copyable entry formatting. Each `SessionManager` session owns one buffer; only
the enabled session evaluates lazy trace-message factories. Manager-side stages
cover manual input, batching, dispatch, Alias and Variable expansion, routing,
Speedwalk, sends, Actions, and Gags. Renderer-only macro, Substitute, and Highlight
decisions append to the same active-session view.

```text
Preferences or #debug pipeline on
  -> per-session PipelineDebugBuffer enabled
  -> existing command/text paths emit bounded stage entries
  -> pipeline-debug session event
  -> Protocol panel log / Copy / Clear
```

The tracer has no authority to dispatch commands or transform text. Its persisted
state contains only `enabled` and `maxEntries`; log contents remain runtime-only.
During secure echo, both manager and renderer traces replace details with one fixed
redaction message. The existing sandboxed preload bridge exposes narrow get, set,
and clear IPC methods without loading local modules.

## Safe TinTin script-read boundary

`src/script-store.js` owns the main-process filesystem boundary. It resolves only
safe extensionless, `.tin`, or `.txt` names beneath the configured script directory
(default `Documents/NukeFire Client/Scripts`),
rejects symlinks and nonregular files, decodes strict UTF-8, and returns file text
as data through narrow sandboxed preload IPC. The renderer never receives general
filesystem access.

`src/script-location.js` owns the global location preference in `tintin-script-location.json`
under Electron user data. Custom directories must exist and carry the selected hidden
identity marker; the client never creates a missing custom path or falls back to Documents.
The main process alone selects destinations via a native folder picker and serializes file
operations with migration. Copy/move verifies file hashes and does not replace existing
names; move removes verified originals only after committing the new preference. Stale
nested reads are rejected using a location revision. This marker is a mount-loss safeguard,
not a filesystem lock against concurrent external edits.

`src/tintin-script-loader.js` parses that text without dispatching it. It removes
`/* comments */`, identifies the file command character, splits balanced multiline
commands, and stages only definition types already represented by bounded client
engines. Unsupported or raw commands become report entries rather than executable
work. Fatal syntax or capacity errors leave the live client untouched.

```text
#read request
  -> SessionManager emits script-read-request (Actions blocked)
  -> main-process ScriptStore validates and reads one file
  -> renderer TinTin loader stages a complete merged snapshot
  -> SessionManager replaces definitions and classes
  -> renderer persists settings immediately
  -> on any failure, restore the exact prior definitions and class snapshot
```

The loader does not create a second outgoing command pipeline and has no authority
to connect, send login text, invoke shell commands, or recursively read files.

## Safe TinTin script-write boundary

`src/tintin-script-writer.js` is a dual browser/Node serializer over the existing
bounded definition snapshots. It emits only commands that the safe loader can
stage, uses deterministic category and key ordering, and escapes structural
braces, quotes, and backslashes reversibly. It has no filesystem authority.

```text
#write request
  -> SessionManager emits script-write-request (Actions blocked)
  -> renderer serializes the current definition/class snapshot
  -> sandboxed preload sends one safe name plus UTF-8 text
  -> main-process ScriptStore writes a same-directory temporary file
  -> atomic rename creates or replaces one regular .tin file
  -> renderer reports familiar written totals
```

`ScriptStore.write` shares the read-side name normalization and Scripts directory.
It never accepts paths, symlinks, directories, unsupported extensions, empty or
oversized content, and it cleans temporary files after failures. The writer also
emits bounded NukeFire class save/clear/activate commands; the loader interprets
these as snapshot operations rather than dispatching them through the command
pipeline. This permits exact supported-state write/read round-tripping while raw
file execution remains prohibited.

## Native TinTin variable expansion boundary

`src/variable-engine.js` owns both the established NukeFire `%name` syntax and
native TinTin `$name` syntax. The parser recognizes simple unbraced references,
braced nonstandard names, doubled-sigil literals, and backslash escapes in one
left-to-right bounded pass. Variable values may contain either syntax, and one
shared stack detects recursion across mixed forms.

Expansion remains inside the existing SessionManager pipeline after Alias or
Action argument substitution and before routing/queue delivery. Unknown references
remain literal. Action `%0`–`%9` captures are resolved first, so adding dollar
variables does not reinterpret trigger captures. Safe `#read`, settings restore,
and `#write` all preserve stored values and command bodies without eagerly
expanding them. Bracket notation is rejected until the later table model exists.
## Bounded TinTin Function execution boundary

`src/function-engine.js` owns normalized persistent Function definitions,
brace-aware argument parsing, `%0`–`%99` positional substitution, and literal
`@`/percent escaping. `SessionManager` expands `@name{arguments}` before ordinary
Variable expansion at the existing command-pipeline locations. No renderer or
preload execution authority is added.

Each call creates an isolated local frame with a special `result` local. The
Function body is split into bounded top-level commands and interpreted by a small
allowlist: Local, Unlocal, Math, Format, and Return. Nested Function calls use a
shared depth/call budget. Recursion, malformed calls, excessive output, unsafe
commands, and calculation or formatting errors stop the call.

```text
ordinary command / Alias / Action text
  -> Function expansion with bounded call context
  -> per-call local frame
  -> Local / Math / Format / Return interpreter
  -> returned text
  -> established Variable expansion and dispatch path
```

The Function interpreter cannot send to a connection, route to another session,
schedule delays, access files, or mutate automation definitions. Math and Format
may update Variables. Persistent Variable state
is snapshotted at the start of each call and restored after any failure, avoiding
partially applied calculations. Function definitions and class snapshots remain
ordinary settings data and are serialized by the safe Read/Write layer.
## Lazy numeric conditional execution boundary

`src/conditional-engine.js` parses one If statement or an adjacent
If/Elseif/Else chain without evaluating branch contents. It uses the shared
client-command tokenizer, respects the selected command prefix, and enforces
limits on branches and syntax before SessionManager chooses anything.

```text
brace-aware command list
  -> collect adjacent If / Elseif / Else chain
  -> expand and evaluate one condition at a time with the safe Math engine
  -> select at most one branch
  -> split and dispatch only that branch through the existing pipeline
```

Unselected branches are never Function-expanded, Variable-expanded, Math-evaluated,
or dispatched. Direct/Alias/delay/loop/macro execution returns selected commands
to normal dispatch. Action execution validates the complete selected branch before
queuing and still blocks management commands, repeat multiplication, and compact
Speedwalk. Function execution interprets the selected branch only through its
existing Local/Math/Format/Return allowlist and restores persistent Variables after
any later failure. Nesting, branch count, and selected command count are bounded.
No renderer, preload, filesystem, network, or settings authority is added by the
conditional parser.
## Docked prompt capture boundary

The server remains the authority for prompt composition. NukeFire already terminates a
completed gameplay prompt with Telnet GA/EOR, and `src/telnet-parser.js` exposes that as a
separate prompt-boundary event. Beta.42 does not infer prompts from TCP packet endings or
from the absence of a linefeed.

```text
incoming text chunks
  -> existing Telnet/UTF-8/ANSI and line processing
  -> completed CR/LF lines continue to terminal history
  -> unfinished final line remains in the per-session line buffer
  -> GA/EOR boundary captures that tail as the current prompt snapshot
  -> Inline: flush tail to terminal history
     Docked: render tail in the stable prompt row
     Hidden: retain tail for explicit review only
```

For Docked and Hidden presentation, the renderer withholds only the final line-break run
from xterm while the current prompt is captured. The complete line break remains in the
stored session transcript and is released before the next visible run. This removes the
otherwise empty active xterm row without rewriting history, changing line counts, joining
adjacent output, or introducing cursor-control sequences. Session restore and display-mode
changes derive the same presentation from the stored runs.

Capture is enabled only after the session has an identified character. Login, password,
pager, and editor prompts therefore keep their established inline behavior. A multiline
group prompt is split naturally: completed group lines remain scrollback content and only
the final unfinished gameplay prompt is eligible for docking.

Each runtime session owns an independent prompt snapshot containing raw text, transformed
visual runs, plain review text, boundary type, and update time. Substitute and Highlight
transforms affect the visual prompt exactly as they affect visible terminal output, while
Actions, Gags, Pipeline Debug, Communications isolation, and vitals parsing retain their
existing input boundaries. No main-process filesystem, preload, network, game-server, or
GMCP authority is added.

## Far-right dock extension

Beta.44 extends the established workspace model with one additional normalized
region, `outer-right`. It is deliberately a bounded fourth dock rather than a
general recursive layout tree. This supplies the requested two adjacent right-side
columns without replacing the proven panel, tab-group, persistence, and pop-out
architecture.

```text
workspace grid
  left | splitter | terminal | splitter | right | splitter | outer-right
  bottom dock spans the complete grid below
```

All visible side docks participate in one width-fitting pass. Saved preferred sizes
remain authoritative, but the renderer proportionally constrains visible columns
when needed to retain the terminal minimum. Empty regions and their separators
collapse. `outer-right` uses the same normalized region/order, tab membership,
active-tab, character scope, and Shared Crew Workspace paths as existing docks.
No new main-process, preload, network, GMCP, or command authority is introduced.


## Beta.66a change-only secondary-panel rule

High-frequency gameplay state is authoritative in memory; secondary panel DOM is now treated as a view, not as required processing. Mapper, NukeFire Console, Affects, and Mob Inspector can mark their visual surface dirty while hidden/inactive and render once when the dock tab or pop-out becomes live. Pop-out subtree observers are connected only while a matching separate window is open. Compact Mob Inspector HP/group updates use a small live-combat updater rather than reconstructing structural inspection content. Duplicate normalized Context, Communications-tab, Group-Vitals, and affect-structure states are no-op visual updates. This keeps terminal/network/GMCP state independent from whether secondary UI is presently visible while preserving accessibility and server-authoritative state.

### Beta 87: Telemetry and explicit native MSDP

`NukeFire.Telemetry 1` is part of the existing complete Core.Supports.Set, with no per-prompt or timer-driven requests. The server publishes complete changed snapshots at most once a second. Canonical GMCP state stores the raw snapshot under `telemetry.state`; Lua exposes `gmcp.NukeFire.Telemetry`. The existing compact packet path and per-session state isolation apply. The narrow Lua MSDP projection includes mapped uppercase telemetry fields, preserving numbers (including zero), arrays and tables; malformed/missing optional fields are omitted. UI uses only GMCP and no automatic MSDP REPORT or SEND.

On explicitly requested/reported native MSDP, negotiated Telnet option 69 frames are decoded into ordered pairs of strings/arrays/tables. No JSON parsing of native wire structures or numeric-string coercion. TinTin exposes scalar text and JSON text for structures, while Lua exposes native structures. Explicit incoming pairs deliver events even if repeated; cached native fields take precedence in the script MSDP view until reconnect (GMCP remains independent and authoritative for visuals and its own Lua namespace). Limits: 64 KiB frame, 8 nesting levels, 4096 values per frame, cached 512 fields / 96 KiB per session; existing Lua snapshot limits also apply. No new subscriptions on behalf of scripts. Disconnect clears telemetry and native script caches; the next successful negotiation sends the existing full supports list. Real server SEND/REPORT/UNREPORT/copyover testing remains required.

### Beta 87 combat telemetry presentation and projection efficiency

A dedicated scalar projection renders DAMCON (basis points first, whole-percent fallback), DPS, and the existing State-panel summary only on relevant telemetry, full refresh, session restore, or disconnect. Compare four presentation scalars before doing formatting or touching the DOM. No telemetry-only packet rebuilds the unrelated character/room/group rows or HMV meters. Visible and on-demand Reader text derive from the same shared formatting module. Missing, disconnected, and zero values are distinct; no new polling, automatic announcements, or callbacks.

ConnectionManager's internal synchronous MSDP snapshot builder reads the canonical GMCP store using the existing bounded projection and sanitizer; callers receive only detached results. It avoids the redundant pre-sanitizer JSON copy of already JSON-normalized package values. Existing getMudletMsdpState remains detached and available to legacy/alternate transports. The compatibility and native event contracts, bounds, removal events, and complete public snapshot API are unchanged.
