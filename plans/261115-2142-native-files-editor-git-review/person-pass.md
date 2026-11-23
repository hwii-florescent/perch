# The person's pass: editor, typing, media and browser panes on a lit screen

For the owner. These are the checks no headless test can make: a real keyboard, input methods, Quick Look and a web
view's focus. It may happen after the plan merges into `feat/native-mods` but must happen before any merge into `main`.
About 30 minutes. Write the result of each row in its last column (`ok`, or what happened) and sign at the end.

## Start an isolated build

Everything below runs against a scratch core, never your installed Perch or `~/.perch`. In a plain Terminal (not a
Perch terminal), from the `feat/native-mods` worktree after `cargo build --release -p perch-core -p perch-native`:

```sh
S=$(mktemp -d); mkdir -p "$S/home" "$S/data" "$S/daemon"
E="HOME=$S/home PERCH_DB=$S/data/history.sqlite PERCH_HOSTS=$S/data/hosts.json PERCH_SETTINGS=$S/data/settings.json PERCHD_DIR=$S/daemon PERCH_SKIP_RELAY=1"
env $E target/release/perch-core --headless > "$S/core.log" 2>&1 & CORE=$!
sleep 2; env $E target/release/perch-native
# afterwards: kill $CORE; rm -rf "$S"
```

Add a folder of your own code as a project (a copy, since you will type into it), and keep a small PDF, an MP4 and a
PNG in it.

## Editor and typing

| # | Do | Expect | Result |
| --- | --- | --- | --- |
| 1 | Open a `.rs` file of a few thousand lines from Files. | Text at once, colours within a moment; scrolling is smooth. | |
| 2 | Turn on a Japanese input method (Kotoeri Romaji). Type `nihongo`, pick a candidate, press Enter. | The underlined composition sits at the caret, the candidate window is beside it, Enter commits 日本語 once; the file is marked unsaved. | |
| 3 | Start composing again, press Escape. | The composition is gone, nothing is inserted, the editor keeps focus. | |
| 4 | Korean (2-Set). Type `gksrmf` then a space. | 한글 then a space; no letter is doubled or dropped at syllable boundaries. | |
| 5 | Switch back to ABC. Type `fn a(` | `)` is added after the caret. Typing `)` steps over it instead of adding another. | |
| 6 | Type `{` then Enter. | The closing `}` moves to its own line, the caret is indented one level between. | |
| 7 | Type `"` inside a word (`ab|c`). | No closing quote is added. | |
| 8 | Backspace right after an auto-added pair `()`. | Both go. Backspace after a `)` you typed yourself removes only that one. | |
| 9 | Tab and Shift+Tab on a selection of three lines. | They indent and outdent as a block. | |
| 10 | Cmd+F, type a word, Enter, Shift+Enter; Cmd+Alt+F, replace all. | Matches step forward and back; replace all is one undo step. | |
| 11 | Go to line (the editor's key), type `120:4`. | The caret lands on line 120, column 4. | |
| 12 | Cmd+S. Change the file outside Perch (another editor), come back. | Saved without a prompt. A clean file reloads by itself; a dirty one shows the conflict with Compare, Reload and Overwrite. | |
| 13 | Option+arrows, Cmd+arrows, Shift-select with each, Cmd+Z and Cmd+Shift+Z. | They move and select as in other Mac editors; undo restores the selection too. | |

## Tabs and media

| # | Do | Expect | Result |
| --- | --- | --- | --- |
| 14 | Single-click two files in turn in Files. | One italic preview tab, replaced by the second file. | |
| 15 | Press Cmd+Alt+Enter on the preview tab. | It becomes a regular tab (title upright) and stays when you open another file. | |
| 16 | Open the PNG; fit, 100 %, zoom with the trackpad, drag to pan. | Each works as in the web app. | |
| 17 | Open the PDF, click Open in Quick Look; then Open with default app. | Quick Look shows it (Perch may come forward, as you clicked); the default app opens it. Nothing opens until you click. | |
| 18 | Open the MP4 the same way. | Same as 17; no pane plays it. | |

## Browser panes

| # | Do | Expect | Result |
| --- | --- | --- | --- |
| 19 | Open a browser pane on any site. Click into a text field on the page and type. | The page gets the keys. | |
| 20 | Still in the page, press the palette key, then a tab-switch key, then the leader chord. | Each does what it does elsewhere in Perch; the page does not receive them. | |
| 21 | Press Escape in the page (not in a page dialog). | Focus returns to where it was in Perch. | |
| 22 | Open the palette, a tab menu and a confirmation over the page. | Each draws over a still picture of the page; the live page is back when it closes. | |
| 23 | Drag a tab over the page. | The drop zones draw over the page. | |
| 24 | Close the last browser pane; wait 5 s; look in Activity Monitor for `WebKit`. | No WebContent, GPU or Networking process of Perch's is left. | |

## Memory with the display awake (agents cannot do this part)

Agents measured states `a t e f` offscreen only (the display was asleep or locked; GPUI then draws no frames into a
window). Three things need a lit, unlocked display and nobody typing for about 10 minutes. The script never takes
focus (a watcher fails the run if the front app changes), so you may leave other apps in front.

From the `feat/native-mods` worktree, in a plain Terminal (not a Perch terminal, so no Perch shim is on `PATH`):

```sh
ZIG=/opt/homebrew/opt/zig@0.16/bin/zig scripts/measure-native-memory.sh --build --apps tauri,native --states a,b,c,d,t,e,f,g,h
```

| # | Check | Expect | Result |
| --- | --- | --- | --- |
| 25 | Browser panes: the budget table's rows `g` and `h`. | `g` at most +100 MB over `a` (client plus the WebKit helpers the pane started); `h`: the pane's WebContent process gone within 5 s of the close and at most +40 MB left over `a`. The script exits 0. | |
| 26 | The "native shown" column of the first table (the window ordered in, never key). | Within a few MB of "native hid." for every state; `a` shown at most 120 MB. | |
| 27 | The Tauri comparison: columns "Tauri app", "Tauri est." and "est.-nat+core". | Native plus core stays below the Tauri app's idle and its estimates for `b` to `d` (as in `editor-plan/measurements.md`). | |
| 28 | The frontmost-app log at the end. | Every line `before` equals `after`: nothing took focus. | |

Known before you run it (agent run, 2026-11-16, offscreen, load 7-10): state `e` is over its +50 MB budget at +56 to
+62 MB because the script opens `big.rs` in the same repository that holds state `f`'s 5,000 uncommitted lines. The
same file in a workspace without that diff measured +44.6 MB (no Git) and +48.6 MB (clean Git). If row `e` fails
with you too, that is this finding, not a new one.

## Sign-off

Owner: ______________________ Date: __________ Build (commit): __________

Anything that failed goes to the lead as a defect with the row number; this file keeps the record.
