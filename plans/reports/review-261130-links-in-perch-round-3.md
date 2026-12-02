Both round-2 fixes are in place. The shipped runtime renders a non-string `href` without throwing, and the new Project Home test exercises the real `host.js` → `link.open` → window path for plain, Cmd, Ctrl, and Shift clicks.

1. **Important — `crates/perch-native/mods-runtime/react/renderer.mjs:348` and `crates/perch-native/src/workspace.rs:3847`: Native mod screens still ignore HTTP links.** I confirmed that clicking `http://localhost:3000/` in the shipped runtime never calls `openLink`; calling `link.open` directly also rejects it. The round-1 finding remains: a dev-server link in a native mod cannot follow the owner’s routing rule, even though native chat and web terminals accept HTTP.
2. **Nit — `packages/web/src/stock-ui/settings-general/main.tsx:81`: The help text gives the wrong shortcut for native terminals.** With Perch selected, Cmd-clicking a native terminal link opens it in Perch, not the system browser. Shift-Cmd-click opens it externally.
3. **Nit — `crates/perch-native/src/files/markdown.rs:423`: Native chat’s modifier forwarding is not covered by the new tests.** If this callback stopped forwarding Cmd and Ctrl, a Cmd-click in native chat would open in Perch while the Project Home and direct workspace tests still passed.

Rust and TypeScript agree on the `perch` default, the command flags are optional, and `link.open` retains its gesture and scheme checks. Native terminal activation is unchanged: Cmd activates the link and Shift-Cmd reverses the configured destination. The web terminal does not require Cmd.

`git diff --check` and all 14 runtime DOM tests passed. I did not run the Rust or web suites under the read-only constraint.

VERDICT: REQUEST_CHANGES
