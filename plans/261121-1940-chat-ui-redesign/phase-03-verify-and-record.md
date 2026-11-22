# Phase 3: e2e, parity, budgets, decisions

1. Update e2e specs that read removed UI (family-actions, reporter, agent-mail, suggestions, native-composer): act
   through the dialog, retire the chat family-strip checks (the sidebar is the place now).
2. Parity: `named-elements.json` chat names; `fixtures/chat.json` family/suggestions/inbound/sender states for the new
   design plus a "busy-lead" acceptance state (11 children, 2 suggestions, 1 held, tasks) and a spec asserting ≥ 75% of
   a 900 px pane is transcript. `PARITY_SCREENS=chat npm run parity:web`, `mods_chrome_capture`, `compare.mjs`.
3. `npm run build`, `npm test`, `PERCH_MEASURE=chat screen_engine_measure` (release).
4. DECISIONS entry and amendments; ARCHITECTURE/ROADMAP lines that name the strip.
5. Review (ak-code-review), commit in small steps, report.
