// main.tsx of Perch's stock screen "stock:settings-terminal", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
//! Terminal settings, the stock screen `stock:settings-terminal`: scrollback length, the login shell for plain terminal
//! panes, and how dropped paths are quoted. Settings > Terminal shows it (the phone keeps Perch's own); or the
//! person's package chosen for it (`perch mod use stock:settings-terminal <id>`) with the same props.
//!
//! Saving is Perch's (`actions.updateSettings`) and so is the range scrollback may take (`scrollback`): the box shows
//! exactly what is typed, but only a value in range is saved. The text being typed is kept by Perch under
//! `settings:terminal:scrollback`, so swapping this page for a copy loses nothing.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:settings-terminal` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useEffect, useState } from "react";
import { SettingRow, SettingsGroup, settingsClass, Switch } from "@perch/sdk";
import { useDraft } from "./draft.js";
/** 200000 as 200,000 (written out: a script runtime may not group digits for a locale). */
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export default function TerminalSettings({ settings, scrollback: range, actions }) {
    // Optimistic local mirrors: the control flips on click, then follows the saved value once it lands.
    const [scrollback, setScrollback] = useDraft("settings:terminal:scrollback", String(settings?.terminalScrollback ?? 10000));
    const [loginShell, setLoginShell] = useState(settings?.terminalLoginShell ?? false);
    const [doubleQuotes, setDoubleQuotes] = useState(settings?.droppedPathDoubleQuotes ?? false);
    useEffect(() => {
        if (!settings)
            return;
        setLoginShell(settings.terminalLoginShell ?? false);
        setDoubleQuotes(settings.droppedPathDoubleQuotes ?? false);
    }, [settings?.terminalLoginShell, settings?.droppedPathDoubleQuotes]);
    const handleScrollbackChange = (value) => {
        // The text box always shows exactly what was typed: clamping mid-keystroke would fight the user (typing "5000"
        // passes through "5", which would snap to the minimum and eat the rest of the input).
        setScrollback(value);
        // But only save a value that is in range. Writing every intermediate keystroke would store "5" on the way to
        // "5000", and the clamp lives at terminal-creation time, so the settings file would hold a number never honoured.
        const parsed = parseInt(value, 10);
        if (Number.isFinite(parsed) && parsed >= range.min && parsed <= range.max) {
            actions.updateSettings({ terminalScrollback: parsed });
        }
    };
    const handleLoginShellChange = (checked) => {
        setLoginShell(checked);
        actions.updateSettings({ terminalLoginShell: checked });
    };
    const parsed = Number(scrollback);
    const valid = scrollback.trim() !== "" && Number.isInteger(parsed) && parsed >= range.min && parsed <= range.max;
    return (_jsxs(SettingsGroup, { children: [_jsx(SettingRow, {
                title: "Scrollback",
                description: valid ? `Lines kept per terminal, ${grouped(range.min)}–${grouped(range.max)}. New terminals only.` : `Enter a whole number from ${range.min} to ${range.max}.`,
                children: _jsx("input", {
                    type: "number",
                    className: settingsClass.inputPort,
                    "data-testid": "settings-terminal-scrollback",
                    "aria-label": "Scrollback lines",
                    "aria-invalid": !valid,
                    min: range.min,
                    max: range.max,
                    value: scrollback,
                    onChange: (e) => handleScrollbackChange(e.target.value)
                })
            }), _jsx(SettingRow, {
                title: "Login shell",
                description: "Start new plain terminals as a login shell. Agent terminals are not affected.",
                children: _jsx(Switch, {
                    label: "Login shell",
                    testId: "settings-terminal-login-shell",
                    checked: loginShell,
                    onChange: handleLoginShellChange
                })
            }), _jsx(SettingRow, {
                title: "Wrap dropped paths in double quotes",
                description: "Applies to file drops in agent and shell terminals. Off uses single quotes; both safely escape shell characters. Hold Option (Mac) or Alt while dropping onto a remote terminal to upload via SCP to a private staging folder instead: up to 1 GiB per file on direct connections, 64 MiB through the phone relay. Dropping never presses Enter.",
                children: _jsx(Switch, {
                    label: "Wrap dropped paths in double quotes",
                    testId: "settings-dropped-path-double-quotes",
                    checked: doubleQuotes,
                    onChange: (on) => { setDoubleQuotes(on); actions.updateSettings({ droppedPathDoubleQuotes: on }); }
                })
            })] }));
}
