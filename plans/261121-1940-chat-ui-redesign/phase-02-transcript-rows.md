# Phase 2: transcript rows, now line, control bar, request card

**Files.** `stock-ui/chat/chat.tsx`, `SenderCard.tsx` (+test), `RequestCard.tsx` (+ new test), `look.ts`.

**Steps.**
1. Remove the toolbar. Take control moves to a control bar that replaces the composer's controls without the lease
   ("Viewing · another view is typing in this agent · Take control").
2. "Now" line at the end of the transcript, 12 px: Working · activity; Waiting for you — answer below; Reconnecting…;
   CLI exited; Connecting to CLI…. Nothing when ready. Connection loss and exit are `role="alert"`.
3. Sender row: `↳` + title + claim badge (reports and Perch status) + time + Open; body folded to a faint first line;
   a click opens body, full-text path and Copy.
4. Receipts as inline rows "✓ Answered “x” — title". Ran-command row in the transcript with Show in Terminal.
5. RequestCard: surface-0 fill, amber dot + "<Provider> asks" heading, no accent outline, option rows with their key;
   the key hint becomes its description (aria) and title.
6. Reserve queue actions and Rewind: a comment at the outbox and the message's Copy, nothing drawn.

**Check.** jsdom: SenderCard words and fold; RequestCard keys and words; now line words (sendState unchanged).
