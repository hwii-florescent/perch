// host-fields.tsx of Perch's stock screen "stock:settings-hosts", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
//! Settings > Hosts: the fields of one host, shared by the form that adds a host and the panel that edits one. Each is a
//! `SettingRow`, so the Settings search finds it and a bare field is named by its row's title.
import { cn, Select, SettingRow, settingsClass, Switch } from "@perch/sdk";
import { SSH_CONFIG_HOSTS } from "./machine-check.js";
// The stored values stay "perch" and "direct"; these are what a person reads.
const MODES = [{ value: "perch", label: "Runs Perch" }, { value: "direct", label: "SSH only" }];
export const modeLabel = (mode) => (mode === "direct" ? "SSH only" : "Runs Perch");
const FIELD = cn(settingsClass.input, "w-[16rem] flex-none");
/** The rows for `draft`. `more` adds the ones few hosts need (port, direct URL, start command); they belong to a host
 * that runs its own Perch, so a host that is SSH only does not show them. `testId` names each control for tests. */
export function HostFields({ draft, onChange, more, testId }) {
    return (_jsxs(_Fragment, { children: [_jsx(SettingRow, {
                title: "Name",
                children: _jsx("input", {
                    type: "text",
                    className: FIELD,
                    "data-testid": testId("name"),
                    value: draft.name,
                    onChange: (e) => onChange({ name: e.target.value })
                })
            }), _jsx(SettingRow, {
                title: "SSH host",
                description: "A name from ~/.ssh/config, or user@address.",
                children: _jsx("input", {
                    type: "text",
                    className: FIELD,
                    list: SSH_CONFIG_HOSTS,
                    "data-testid": testId("sshHost"),
                    value: draft.sshHost,
                    onChange: (e) => onChange({ sshHost: e.target.value })
                })
            }), _jsx(SettingRow, {
                title: "Mode",
                description: "Runs Perch: the computer runs its own perch-core, which Perch reaches through an ssh tunnel. SSH only: it needs just claude or codex and tmux, and Perch drives them over ssh.",
                children: _jsx(Select, {
                    className: settingsClass.select,
                    testId: testId("mode"),
                    ariaLabel: "Mode",
                    value: draft.mode,
                    options: MODES,
                    onChange: (value) => onChange({ mode: value === "direct" ? "direct" : "perch" })
                })
            }), more && draft.mode === "perch" && (_jsxs(_Fragment, { children: [_jsx(SettingRow, {
                        title: "Port",
                        description: "The port perch-core listens on at the other end.",
                        children: _jsx("input", {
                            type: "number",
                            className: cn(settingsClass.inputPort, "flex-none"),
                            "data-testid": testId("port"),
                            value: draft.port,
                            onChange: (e) => onChange({ port: e.target.value })
                        })
                    }), _jsx(SettingRow, {
                        title: "Direct URL",
                        description: "Optional. A WebSocket address to use instead of an ssh tunnel, such as ws://127.0.0.1:7800/ws.",
                        children: _jsx("input", {
                            type: "text",
                            className: FIELD,
                            "data-testid": testId("directUrl"),
                            value: draft.directUrl,
                            onChange: (e) => onChange({ directUrl: e.target.value })
                        })
                    }), _jsx(SettingRow, {
                        title: "Start command",
                        description: "Optional. Starts perch-core there when it is not running; {port} is replaced by the port.",
                        children: _jsx("input", {
                            type: "text",
                            className: FIELD,
                            "data-testid": testId("remoteCmd"),
                            value: draft.remoteCmd,
                            onChange: (e) => onChange({ remoteCmd: e.target.value })
                        })
                    })] })), more && (_jsx(SettingRow, {
                title: "Forward my SSH agent",
                description: `Lets commands on this host use the keys in this computer's ssh-agent, for example to git push. Anyone with root on that host can use them while ${draft.mode === "perch" ? "Perch is connected. Saving reconnects to the host to apply it." : "an agent tab is connected. It applies to agent tabs opened after saving; an agent already running there gets it once restarted."}`,
                children: _jsx(Switch, {
                    label: "Forward my SSH agent",
                    testId: testId("forwardAgent"),
                    checked: draft.forwardAgent,
                    onChange: (forwardAgent) => onChange({ forwardAgent })
                })
            }))] }));
}
