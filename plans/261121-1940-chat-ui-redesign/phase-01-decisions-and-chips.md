# Phase 1: Pending decisions in the chat, the chip row, sub-sessions out

**Files.** `stock-ui/terminal-decisions/main.tsx` (+test), `sdk.ts`, `perch-sdk.d.ts`, `sdk.test.ts`,
`crates/perch-native/mods-runtime/react/sdk.mjs`, `stock-ui/chat/chat.tsx`, new `stock-ui/chat/ChipRow.tsx` (+test);
delete `FamilyStrip.tsx`, `HeldMessages.tsx`, `DockedTasks.tsx` and their tests (assertions move to the new tests).

**Steps.**
1. Dialog: optional `inbound` ({state, onAct}) adds a "Messages waiting for you" section (sender, text, Open, Deliver,
   Discard; Deliver all / Discard all for several; the core's refusal shown); optional `onSendHere` adds "Do it here" to
   a task's details. The dialog closes when neither tasks nor held messages wait. Terminal props unchanged.
2. Export it as `DecisionsDialog` from both SDKs.
3. Chat: one chip row on the composer's top edge: "Tasks n/m" (active form while in progress) with a popover of today's
   list, left; "Pending decisions (N)" (N = waiting tasks + held messages), right. Nothing drawn at 0.
4. Remove FamilyStrip, HeldMessages, SuggestionCards and DockedTasks from the chat.

**Check.** jsdom: dialog's held section and Do it here; chip counts, popover, open dialog.
