# Architecture: agents in Perch's browser

Part of [ARCHITECTURE](ARCHITECTURE.md). This file holds the contracts of `perch browser` and the consent that gates it:
reading pages, the one answer shape shared with computer use, waits, a page's console, requests and PDF, frames, styles,
popups and downloads of a local page, agents acting on pages, pages nobody looks at, a Project's local pages, who may
answer a consent card, and browser notes. The links, popups, downloads and profiles of everyday browsing are in the
network and security section of ARCHITECTURE. Agents that coordinate with each other are in
[ARCHITECTURE-AGENTS](ARCHITECTURE-AGENTS.md).

**Reading browser pages** (`browser_agent.rs` rules, `browser_agent_page.js` page script, `server/browser_agent.rs`
registry and route `/agent/browser`, `perch browser tabs|snapshot|text|shot`; capability `browser.agent.v1`;
[DECISIONS](DECISIONS.md) 2026-11-30). A native window reports its live pages (`browser.pages`, whole on every
change and again each time its checked consent link opens, over that link only); the core names each page by a short
id derived from its key and lists and targets only the calling agent's Workspace. A command goes to one connection
(`browser.command`: the view on screen, else the latest focused), is answered through a oneshot channel
(`browser.result`), and after 10 s is `unconfirmed` and never resent. The window runs the page script in the
isolated content world `perch-agent`, which the page can neither see nor call. A window that says
`browser.own-scripts.v1` (the native one) runs only the page script it ships: the core sends it the verb and the
script's JSON call (`args.call`), never code, and it refuses `bad_request` a call that does not fit the verb; a page the
person opened that has no live view answers `page_not_shown` and no view is made for it (an agent's own page has one from
the start, see below). The script never reads cookies, storage or secret fields' values, and
the core drops them again. A `snapshot` or `text` shows about 20,000 characters and is cut and marked past that, never
refused for its size (`console` and `network` print all that was kept, up to 256 KiB): `complete: false`, what was left out by kind and the next command. A cut `snapshot` shows the focused control, an
open dialog, the controls and headings, then the rest while there is room; `--find` keeps matches with their row, and
`--full` writes the whole to `~/.perch/browser-reads/` (this user only, 24 h). Links are
redacted, and everything is wrapped in the shared untrusted envelope (`untrusted.rs`, which computer use reuses).
Reading a page needs the person's grant for its origin (below); a picture or PDF that would show a frame the page
cannot read (another origin) is refused with `needs_consent`, since no grant of the page's origin covers it. A picture that would show a typed card,
one-time-code or shown password field answers `secret_field`. Each command is broadcast to
viewers as `browser.activity`.

**One answer shape for browser and computer use** (`agent_answer.rs`, pure, beside `untrusted.rs`, with no word of pages
or apps in it; [DECISIONS](DECISIONS.md) 2026-12-02). A failure has `code`, one sentence, `sent` (`no`, `yes`, `unknown`:
whether anything that can change the page or app was delivered), `retry` (`safe` only for `no`, else `look_first`),
`next` (one command, always a read, made only of ids Perch checked) and, when the page has something to say, `shows`
inside the envelope. An action told what to expect answers `expect`: `met`, `already_true` or `not_met`. The module also
picks what a cut read of any tree shows. `mayHaveStarted` stays in the JSON for older callers.

**Waits** (`perch browser wait --text|--gone|--ref|--url|--load`, and `--expect…` on every action). The core looks
through the window's `text` read, every 250 ms and after 5 s every second, for 10 s by default and 120 s at most, with a
read's grant for the site, the run and its Stops checked at every look; a page on a site without a grant is looked at
again and nothing of it is told. Text is searched in what `text` shows; the page answers with the words around each
match and the core looks again in the redacted words, so a wait cannot guess a secret one letter at a time. An action's
condition is checked just before it too (`already_true`), and the action is not sent when that cannot be told; one that
navigates counts only once the page moved, and what held before counts only in another document. The action is sent once whatever comes of the wait, and a Stop or a lost window during it answers `sent: yes`.

**A page's console, requests and PDF** (`browser_agent/capture.rs` rules with `capture.js` and `console_hook.js`,
native `browser/capture.rs`, `perch browser console|network|pdf`; capability `browser.capture.v1`, riding
`browser.command` and sent only to a window whose `browser.pages` names that capability). Every native page runs the core's recorder from document start in `perch-agent`, and a local page a console hook
in its own world that hands bounded, rate-limited text to the recorder as DOM events; no native handler is
reachable from the page. The rings (500 entries and 64 KiB each, main frame only) live in the page and go with
its document. A wrapper around wry's navigation delegate adds the main document's HTTP status and its failed loads;
WebKit gives no method or status for a page's own requests, so on a local page the hook also wraps the page's own `fetch` and
`XMLHttpRequest` and posts only method, address, status and time (never a header, body or cookie; `fetch` returns the
page's own promise's outcome and the same errors, which the probe checks against an unwrapped frame's), and the recorder
lists those rows, which are what the page's script says it did, in place of Resource Timing's for the same calls;
`network --failed` keeps a request with an error or a status of 400 and over. Answers are checked, redacted (console text included),
capped at 256 KiB and refused rather than cut, and labelled like reads. The hook reads nothing of a logged object (a
read may run the page's getters or a Proxy's traps) and counts what its rate drops. A PDF loses its link annotations
(PDFKit), whose addresses no read may show unredacted; like a picture it is refused when it would show another site's
frame or a typed secret field (both count them again once WebKit made it, and answer `page_changed` on a change), and is made only of a page on screen or one an agent opened. Safari's Web Inspector attaches
only when the person turns on Settings > General > Browser (`browserWebInspector`, macOS 13.3 and later).

**Frames, styles, popups and downloads of a local page** (`browser_agent_page.js`, `browser_agent/local.rs`; capability
`browser.local.v1` for `style`; `perch browser style <ref>`). The page script reads a frame whose document it can
reach and whose origin is the page's own (`contentDocument`, depth 3): its rows say whose they are (`frame`), `snapshot`
and `text` list them, boxes are in the page's viewport, and a click, key or drag finds its element through the frames and
goes to the page as real input at top-level coordinates; the core drops any row said to be from another origin than the
page's. A frame of another origin (the same site on another port too) is a closed box: a script has no way
into it. Reaching one is native work not done yet: `evaluateJavaScript:inFrame:inContentWorld:` with the `WKFrameInfo` the
navigation delegate is given for each frame, the page script in every frame, refs and grants per frame. `style` returns the
fixed list Design mode keeps, and a secret field's layout only (the core checks it again). A popup of a page an agent opened
(`window.open`, `target=_blank`) is a tab of the agent's own kind in its opener's store: the window reports it with its
`opener`, the core adds it to the run's pages (so it counts towards `OPEN_MAX`, `--page` reaches it, and the action's
effects name its id; the newest beyond the limit are closed again at the run's next action and the effects say so), and a download's file name, as the page's server gave it, goes in the effects inside the envelope.

**Agents acting on pages, and consent** (`agent_consent.rs` grant rules and card table, `server/agent_consent.rs`
viewers, answers and the sweep, `server/browser_agent.rs` actions; `perch browser open|goto|back|forward|reload|
click|drag|fill|type|press|select|check|uncheck|hover|scroll|focus|upload|viewport|wait`; capability `agent.consent.v1`, shared
with computer use; [DECISIONS](DECISIONS.md) 2026-11-30). Every verb but `tabs` and `wait --shown` needs a grant held by the
agent's run (one incarnation): every loopback page of the Workspace, or one origin; `upload` needs that grant and asks
every time too, naming the file and the origin, and the file goes only to that origin. Without a grant the core holds
a card for the run and target and sends it to every connection that watches consent (the signed app's window, below); the
first answer wins and closes it everywhere, an unanswered card ends after 2 minutes (`not_answered`), and with no
window to ask the verb answers `no_window_to_ask` at once. A waiting card counts as the session being blocked in the
sidebar's By status view. Grants end when the run's token is revoked (a 2 s sweep of the identity table) and at once
on the agent bar's Stop (`agent.consent.revoke`, for every run that may use that page, whichever the bar names). The
core checks the run's token, its Stops and its grants again right before each send (ahead of the sweep), so an action
that waited for the person's quiet or for a card, an upload's included, is never sent after a Stop, and an approval
given before a Stop never counts after it; `open` checks them again after its card. A window that pressed Stop
runs no command of those sessions still on its way (`stopped`) until `browser.stopped` for them arrives: the core
tells it to every window that acts, on the link the commands come on, under the lock each send's last check
holds, so every command sent before the Stop comes first and none is sent after it (grants come on the same link as
the core's events, in no order with the commands).
An answer after a card's time is up grants nothing.
The card and the bar are host-owned: the native client draws them itself and neither ever takes focus. Only the card's
own buttons answer a card; Stop is also the person's own key, `agent.consent.stop` (`run_key`, no default key), which
a mod's `run`, its screens' results and its notifications' actions cannot reach (`run_command` refuses every
`agent.consent.*`) ([DECISIONS](DECISIONS.md) 2026-12-01). Nor does a mod load an address in the person's own pages
on its own, since an agent can write a user mod: its `run` of `browser.open` with an address, `browser.addressKey`
or `browser.choose` is refused outside the person's own click or key that mod is handling, as browsers' user
activation (the stock toolbar acts on those). ponytail: typing in the address field (`browser.addressChange`) comes
as the text input's change, which carries no gesture yet; it only sets the draft that Enter loads. An agent's `open` counts every page it opened
until the person closes it, whether or not a window has made it yet. Actions go only to a window that says it `acts` (`browser.pages`); an
older window only reads, and an action for its page answers `window_too_old`. Before acting the core asks the page
`where` it is and refuses `expected_url_mismatch` (`--expect-url`) or `origin_changed` with `sent: no`;
`goto`, `back` and `forward` need a grant for the destination too (for `back` and `forward`, the entry in the
window's own history, which `where` tells the core only; `no_history` when there is none, and the page must still be
where it was asked about), and an agent's address is one every parser reads alike (no user name,
backslash or escaped host, and an international host in its `xn--` form; its origin is written as WebKit's parser
writes it, without a default port; the page script also checks it goes to the origin consent was asked for). A ref names an
element the run was shown in that document, by any read (`stale_ref`, `navigated`), and the action sends along the role
and name it was last shown with: the page compares them in the step that acts, and an element that reads something else
does nothing and answers `stale_ref` with what it reads now and the one element that reads as it did. Only a window that
says `browser.checks.v1` is sent an action on a ref or a wait that reads the page (`window_too_old`). A failure the window reports
after it was handed the script says `sent: unknown`. The window refuses an action within 2 s of the person's own input to that page
(`person_is_using_page`) and the core retries for up to 5 s. Actions, navigations included, run in `perch-agent`, which
checks the address and origin in the same step. A window that says `browser.input.v1` (`browser/input.rs`) sends a plain click, a
double or modifier (Shift, Alt) click, a drag between two refs and a key as the `NSEvent`s of a person's hand to the page's
own `WKWebView` (never to the window or the app): the page script plans them in the page's CSS pixels (`plan`), the
window checks and sends them, and the answer says `synthetic: false`. That works in a window never shown, and the pointer
and the person's keyboard never move (`tests/browser_webkit.rs`); a page view parked outside the window needs WebKit's
first-responder switch on, which it has, and a shown page has it on after an action until the person's own mouse or key input goes to that page (a field the page focuses later never takes the keyboard). A double click sends its second click only after the page was asked again, once it had handled the first, whether the same plain element is still under the point; else `moved` and nothing more is sent.
A file chooser or a camera/microphone prompt that an agent's click raises is denied on every page, unless the person used the page just before. Everything that would open native UI over the person's screen is never sent that
way but as the DOM's own events with `synthetic: true` (a page that checks `isTrusted` may ignore them): a right click or
Control- or Meta-click (a context menu or new window), hover, an HTML5 drag-and-drop (it starts WebKit's drag session), a
click or key at a `select`, a colour/date/time field, a field with a `datalist`, a file field or a link that opens elsewhere,
and keys with Control or Meta (the pasteboard and shortcuts). The page script refuses a click on an element another one
covers (`covered`, naming what covers it, in the envelope; nothing is sent). `select` on a custom list opens it, finds the option
by its text and chooses it, or answers `no_option` with the options and the list closed again, or says it is still open (the window awaits the script's promise
with `callAsyncJavaScript`). `upload` takes up to 10 files (10 MiB together): the card names every file, one answer covers that
upload, and the page gets them as one `FileList`. A dialog (`alert`, `confirm`, `prompt`) is answered by the window's UI delegate
(`unseen.rs`) as the action's `--dialog` says (dismissed by default) only while that action settles (its settle window, 1.5 s) and while the
person has not used the page since; a later dialog is dismissed, never another action's answer, and is listed in the effects of the next action ("after an earlier action had settled"); the window counts them and the core reports the new ones in the effects, the page's text clipped and
redacted inside the envelope. A dialog the person's own input raises goes where it went before. Only a window with
`browser.input.v1` is sent what needs it (`window_too_old`), and the CLI asks the core (`tabs --json` says `input`) before sending a click flag, drag, dialog answer or several files, so an older core is refused, never turned into a plain click; a plain click, a key and one file need nothing new. Nothing calls `focus()`, since WebKit then hands the page the window's keyboard
(measured): `focus` and Tab move an agent focus kept in `perch-agent` with the events a real move fires, and `type` and
`press` without a ref go to it; on a page that is not local, a secret field the agent's focus is on hears no key but
Tab (`secret_field`). If a page's own script focuses something, at once or later, WebKit gives it the keyboard;
a page an agent acted on keeps it only when the person gave it the keyboard since it last went without (a press in it,
picking it, Enter in its bar; a scroll is use and gives nothing). Otherwise the key monitor hands a key meant for it to
the window before AppKit delivers it, and the window takes the keyboard back on its next page event or frame.
`type` and `select` check the field again before each write. `type` stops, saying `navigated` and `sent: unknown`, if a key it typed sent the page elsewhere. After an action the
core waits at most 1 s, its snapshot included, for the page to settle and reports what changed (address, title, a download the window counted,
new console errors, changed snapshot lines). `open` adds a browser tab through the shared tabs, split beside the
agent's session when that is on screen, in the agents' WebKit data store, which holds none of the person's logins; only
windows that act are told its address (one that reports later is told then), so with none `open` answers `no_window`. A run keeps at most 4 such pages and a
further `open` reuses the least recently used; `close` ends one the run opened (the window that holds it agrees first, and refuses while the person uses it), and no other. `upload` reads the file through FileService inside the agent's
Workspace (at most 5 MiB), and its card names the file's path there. Agent pages are never written to the window's
saved state, so a client that restores it does not open them with the person's logins. On a page that is not local,
every picture or PDF waits on a card for that site before anything is pictured ([DECISIONS](DECISIONS.md) 2026-12-01):
no page script can tell reliably whether a page has a closed shadow root, which can hide another site's frame or a
secret field from the counts above. An Allow covers that site's pictures and PDFs for the rest of the run (grant
`pictures`, which reaches no page by itself); a picture of a page that moved to another site meanwhile, or for a run
that ended or was stopped meanwhile, is given nothing. Local pages are pictured as before. What changed after an action is filtered by the run's grants at that moment.

**An agent's page nobody looks at** (native `Browsers::background`, `browser/unseen.rs`, `keep_agent_pages`; capability
`browser.background.v1` in `browser.pages`; [DECISIONS](DECISIONS.md) 2026-12-02). A page an agent opened is a normal tab
in the strip with the agent's mark, and the window makes its view as the tab arrives, whether or not anything is drawn:
`open` answers once the page is `live` in `browser.pages` and says whether it is on screen. It never takes the keyboard,
the front tab or the app's activation (wry activates the app for each view it makes; that is held back for these, and a
parked page's scripts cannot take the window's keyboard: WebKit's own switch). The Allow is checked again just before the
tab is added and before the window makes the view, so a Stop while `open` waits opens nothing; one that comes before the
page is live takes the tab out again and answers `stopped`, `sent: unknown`, as for any command that was already sent
when the Stop came. A run opens one page at a time, so opens at once keep to the cap. `close` asks every window that has
the page whether the person uses it there; a window that does not answer in time (it hangs, or went) does not keep it. When
its tab leaves every strip the page ends, so nothing runs that the person cannot find. A page the person opened still
gets its view when it is first shown. Off screen, the view is parked past the window's edge and not hidden, with WebKit's
occlusion check off for it, because WebKit slows a hidden page's timers to about one a second and stops its animation
frames. Parked, it runs at full speed while the window is on the screen, even fully covered; with the window hidden or
minimised no animation frame runs and timers are slower, which `perch guide browser` says. Pictures
and PDFs of it pass the same checks as any page's. A file panel, the microphone or the camera opens for it only within 2 s
of the person's own input there. `open --fresh` gives the page a non-persistent store of its own (its key says so:
`blank:agent-fresh-<hex>`), and its address travels as `fresh` without a `url`, so an older core opens nothing; other agents' pages share the Agent profile. ponytail: the cap is per run, and the pages of a
run that ended stay live until somebody closes them; end them with the run if their memory is ever felt. Each costs about
20 MB for a simple page, and 25 MB once for WebKit's helpers.

**Local pages for a whole Project** (capability `agent.consent.project.v1` in `agent.consent.watch`). A card for local pages
names the run's Project, and a window that offers it has a third answer, "Allow local pages in this Project until Perch
quits" (`allow_project`); an older window is told of no Project and its `allow_project` is ignored. The card says that
local means every port on this Mac. The answer is kept in memory twice, by the core (`Consents`: a run of that Project,
sub-sessions too, is given the local pages grant as it first needs it, `enter`) and by the window that answered, which
gives the sessions it lists in that Project the same grant (`admit`) and so checks every command as for any other Allow. A
card that only another window shows is answered there, and a page that only another window has asks once more there: no
window acts on an answer it did not see the person give, whatever the core says (as for every Allow). It never covers
an upload, another site, a site's pictures or another Project. It ends when the window that gave it goes or loses its
link, on Stop for any run of the Project or for all (also with none left), and by "Ask again" in Settings > General > Browser (`agent.consent.revoke` with
`projectId`), with every grant it gave. Computer use asks through the same table and cards; this answer is for local pages
only, and an app's "for this Project" answer would be another `Allowed` there, not a second store.

**Who may answer a card** (`peer_signature.rs`, `server/agent_consent.rs`; [DECISIONS](DECISIONS.md) 2026-12-01). Only
this exact build of the signed Perch app, over the consent socket: `consent.sock` in the core's daemon directory
beside `core.json` (the directory 0700, the socket 0600). The WebSocket carries no consent message at all, so the web
UI, the Tauri app, remote cores, the phone and relay connections answer nothing (the phone's path is its own phase).
When the core accepts a connection on the socket it reads the audit token of the process that connected
(`LOCAL_PEERTOKEN`) and asks the system whether that process image meets the designated requirement of the app bundle
the core runs from, signed by the core's own signer (its leaf certificate; an ad hoc core has none, so only the cdhash
binds) and pinned to the cdhash of that bundle's main executable, all read once when the core starts; otherwise it
closes the connection. Nothing missing loosens the requirement: a read that fails passes nobody until the core
restarts. The token names the process as it connected, so handing the socket to another
process or exec-ing another program later carries no pass over, and a binary signed again with the same identity and
identifier has another cdhash. The bundled `perch` CLI and `perch-core` have identifiers of their own, the clone app's
main executable is its launcher (so its window answers nothing), and a development build has no bundle. A viewer is a
socket connection that sent `agent.consent.watch`; only a viewer answers or stops, in the order it sent them. A window
opens its socket connection once its WebSocket hears that the core takes consent; a card needed in that moment is
refused `no_window_to_ask`. When the link closes while the WebSocket stays, the window drops its cards and grants
(commands it holds since a Stop stay held) and opens it again after a second, waiting twice as long each time the
core closed it at once (at most a minute). A build installed while the core runs answers once the core restarts from it,
which both install scripts do. It never removes a socket another core still listens on,
removes its own when it stops, and logs a refused connection at most once a minute. A release build ignores every test-mode variable (`PERCH_NATIVE_TEST`), so the signed app
cannot be started hidden and scripted; measurement builds opt in with the `test-mode` feature. The card's buttons
ignore clicks for a second after it appears, moves or was covered where the pointer is (a menu over it), counted
from when its window last became the active one, and the click that brings Perch to the front (AppKit's first mouse)
answers nothing, as browsers' permission prompts do.

The window checks its side too (`client::listener_is_core`, `workspace/browser_consent.rs`), since `core.json`,
`~/.perch` and the app bundle belong to the user and an agent can point the window at a core of its own. Before it
watches, it reads the listener's audit token: it must be the process `core.json` names, running the bundle's own
`perch-core` signed by the window's signer with the cdhash the window found at launch. Everything of agents' browser
channel rides that link, never its WebSocket: it takes cards, grants, agents' commands, Stop's marker, the pages
agents open and what they did only from it, and sends its pages and answers only over it, so a process relaying the
WebSocket port can neither send commands nor hide them (`agent_consent::link` on the core's side, which keeps the
link's window as the registry's). It keeps the grants the person
gave in it by Allow (per run and site, as the card's target says; an upload's is one upload) until the core no
longer lists one it listed, the card closes otherwise, Stop, or the link goes, and refuses `no_window_grant` any
action, any read or picture of a site that is not local, and any upload without one; a page an agent opens loads only
on one for its site. Its own disconnect clears them, with its cards and grants, before the next connection says
anything (that may be another core), and so does a new connection's `server.info`; while the link is down an Allow
records nothing and nothing acts, not even a read of a local page. When a window refuses `no_window_grant`, the core
forgets the run's grants for that page (`no_window_grant_destination`: for where a navigation goes, the goto's
address or the history entry), so the agent's next try asks the person again on a card. A card about a page shows
only in the window holding it, so the Allow is given where the page is; the same question about a page elsewhere
joins it and shows it in every window, and so does that window's link closing (it may come back under another name).
Back or Forward to a blank history entry needs no site's Allow. Each window that acts answers an agent's
`open` (`browser.agent.open` carries a request id): it makes only a page of the agent form
(`{workspace}\n\0browser\nblank:agent-<hex>`, so never one of the person's own in their logged-in store), at an
address the person allowed that run in it, and otherwise says why; when no window will, nothing opens and the run's
grant for the site is forgotten. It takes no picture or PDF of a page, local or not, that shows another site's frame
or a secret field (`needs_consent`, `secret_field`), as the core refuses them. A read is pinned to the site the window shows (`at`), so a page that moved on before the window saw it is
not read. It sets an action's site, its
destination and whether a secret field may take keys (local pages only) from the page it shows, and checks where
Back and Forward go in WebKit's history. Stop clears these grants before the core hears it. While the link to a
checked core is down, the agent bar says Stop can't reach the core and nothing acts on the window's pages. So a core
that isn't the real one can raise cards, and can't act on a page without the person's click. What this stops: an
agent that has the token and can run ordinary commands. What it cannot stop: one that rebuilds or re-signs Perch itself and
installs it (agents may reinstall the app), or one that clicks the card through macOS Accessibility. After
notarization a per-launch secret in the login Keychain goes on top as defence in depth; it rests on the same
requirement.

**Browser notes** (`browser_notes.rs` model and packet text, `db/browser_notes.rs`, `server/browser_notes.rs`; native
`browser/design.rs` picker and `workspace/browser_notes.rs`; stock screen `browser-notes`; capabilities
`browser.notes.v1` and `context.bridge.browser.v1`; [Context Bridge](CONTEXT-BRIDGE.md#browser-notes)). Design mode
is the native window's: while it picks, its key monitor (`browser/keys.rs`) takes every mouse event over the page and the
picking keys before AppKit dispatches them, so the page gets none. It asks the page script in `perch-agent` for the
element at a point, the next control and a picked element's details. It draws the highlight as its own view over the
page and takes the element's picture with WebKit's snapshot. These requests are named `design\n…` and answered in the
window, never to the core. The window saves each pick at once (`browser.notes.save`). The core checks and cleans the
element, keeps the picture, adds source hints and redraws the strokes onto a flattened copy when the person edits the
note. Notes are sent only as Context Bridge's `browser` source (one page's notes, read by the core, so a screen cannot
change them after preview), or read by agents with `perch browser notes` once shared. A send marks them sent; an
edit after it does not stay sent.
