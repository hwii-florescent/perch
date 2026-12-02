# Review, round 14 (fallback: code-review skill at high effort)

pi (`openai-codex/gpt-6.2-sol`, thinking high) was run first with a neutral prompt: "review the commits
c770b626..HEAD for correctness against the phase notes and the round 13 review". It answered only:
`Codex error: The usage limit has been reached`. The fallback was the `code-review` skill at `high` on
`c770b626..HEAD` (d8705f0e, 0c89b8c9, 38d45c61). It read the code and ran nothing.

Verdict in effect: changes requested (2 important, 4 nits, 1 pre-existing).

## Findings

1. **Important. A card can be stranded.** A card about a page shows only in the window holding it, under that
   link's name, and a link gets a new name each time it opens. When the link closed, nothing moved the card, so the
   agent waited until it expired (`server/agent_consent.rs`, `link`).
2. **Important. A refused `open` leaves a ghost page slot.** `open_slot` recorded the page before the windows were
   asked, and the refusal never removed it. With `OPEN_MAX = 2`, a later `open` reused it and failed `no_page`
   (`server/browser_agent.rs`, `open`).
3. **Nit. A WebSocket window that acts never answers an `open`,** so its timeout counted as made, and a refusal
   from the link window was overridden.
4. **Nit. The same question for two windows made two cards.** `open` asks with no window and an action with one,
   so allowing one card left the other verb waiting (`agent_consent.rs`, `ask`).
5. **Nit. `shown_to` showed a card that was already gone** to every window (`is_none_or`).
6. **Pre-existing. Back or Forward to a blank history entry looped.** The window refused
   `no_window_grant_destination` for `about:blank`, while the core counts a blank entry as needing nothing, so it
   forgot nothing and every retry was refused the same way (`workspace/browser_consent.rs`, `permits`).
7. **Nit. A doc comment moved.** `NO_GESTURE`'s comment ended up above `NO_ACTIVATION` (`mods/perch.rs`).

## Resolution (implementer)

All 7 are fixed in 23d5fdb5.

1. When a link closes, its cards show in every window and are announced again (`Consents::unpin`).
2. A refused `open`, or one whose tab never came, gives back its slot (`Registry::unslot`). The refused-open test
   checks that no slot is left.
3. Only windows on their consent link are asked for an answer. An older window is told as before and not counted.
4. The same question joins the existing card. If the windows differ, the card shows in every window and is
   announced again.
5. `shown_to` shows a card only while it is still in the table.
6. A destination with no site needs no Allow in the window, as the core counts it.
7. The doc comments are back in place.
