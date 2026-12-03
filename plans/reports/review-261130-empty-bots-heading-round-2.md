Acceptance 5 is met. In the desktop’s By project view, a confirmed empty saved-bot list shows only the foldable Bots heading and its `+` above Projects. The `+` opens Settings → Bots → New bot without creating or starting anything. By status and In one list are unchanged, including while shortcut hints are active. The web client, remote hosts, and cores without `bots.v1` retain session-only behavior. I found no security regression; neither `protocol.rs` nor `protocol.ts` changed.

- **Nit — `packages/web/src/stock-ui/sidebar/bots.test.tsx:168`.** The empty-state test folds and unfolds within one mount. A regression that stopped saving the fold preference only when `savedBots` is empty would pass: after reopening the sidebar, the heading would be expanded again. The existing remount test uses populated bots, and the `no-bots` parity fixture starts unfolded.

The stock-ui tests would catch a missing heading, extra rows or text, incorrect ordering, or the wrong `+` command. In a read-only comparison of existing captures, both `no-bots` themes passed, Projects spacing matched with and without the group, and removing the heading from either side in memory made parity fail. The harness supplied `savedBots: []`, matching the checked-in SDK expectation. I did not rerun the test suites or regenerate captures.

VERDICT: APPROVE
