// main.tsx of Perch's stock screen "stock:settings-general", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
//! General settings, the stock screen `stock:settings-general`: how agent tabs are viewed and what Enter does while an
//! agent works, tab behaviour, the browser's search and history, Storage, and the folder new sessions start in. Settings > General shows it (the
//! phone keeps Perch's own); or the person's package chosen for it (`perch mod use stock:settings-general <id>`) with
//! the same props.
//!
//! The saved values and every write are Perch's (`actions`); the default folder being typed is kept by Perch under
//! `settings:general:defaultCwd` until Save, so swapping this page for a copy loses nothing. The rows are
//! `SettingsGroup` and `SettingRow` from `@perch/sdk`, which is what makes the Settings search find them.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:settings-general` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useEffect, useState } from "react";
import { cn, ModeSwitch, Select, SettingRow, SettingsGroup, settingsClass, Switch } from "@perch/sdk";
import { useDraft } from "./draft.js";
function Chat({ settings, isMobile, paneLabels, sendWhileWorking, actions }) {
    // Optimistic local mirror: the control flips on click, the saved value follows once it lands.
    const [chatMode, setChatMode] = useState(settings?.chatMode ?? "cli");
    useEffect(() => {
        if (!settings)
            return;
        setChatMode(settings.chatMode ?? "cli");
    }, [settings?.chatMode]);
    const handleChange = (mode) => {
        setChatMode(mode);
        actions.updateSettings({ chatMode: mode });
    };
    return (_jsxs(SettingsGroup, {
        title: "Chat",
        children: [
            _jsx(SettingRow, {
                title: "View for agent tabs",
                description: "CLI shows each agent's terminal; UI shows the native chat over the same agent. Agents without a chat view always use the terminal.",
                children: _jsx(ModeSwitch, {
                    mode: chatMode,
                    onChange: handleChange,
                    testId: "settings-chat-mode"
                })
            }),
            !isMobile && _jsx(SettingRow, {
                title: "Agent on the chat tab",
                description: 'Show the active agent on the chat pane\'s tab (e.g. "Chat · claude").',
                children: _jsx(Switch, {
                    label: "Show the active agent on the chat pane's tab",
                    testId: "settings-pane-labels",
                    checked: paneLabels,
                    onChange: actions.setPaneLabels
                })
            }),
            _jsx(SettingRow, {
                title: "Enter while the agent is working",
                description: "Steer puts your message into the running turn; Queue runs it after the turn. Alt/Option+Enter does the other one. Claude and OpenCode have no separate steer, so they always take it their own way. Kept on this device only.",
                children: _jsx(Select, {
                    className: settingsClass.select,
                    testId: "settings-chat-send-while-working",
                    ariaLabel: "Enter while the agent is working",
                    value: sendWhileWorking,
                    onChange: (value) => actions.setSendWhileWorking(value === "queue" ? "queue" : "steer"),
                    options: [
                        { value: "steer", label: "Steer" }, { value: "queue", label: "Queue" }
                    ]
                })
            })
        ]
    }));
}
function Tabs({ settings, isMobile, agentChoices, actions }) {
    return (_jsxs(SettingsGroup, {
        title: "Tabs",
        children: [
            _jsx(SettingRow, {
                title: "Warn before closing an agent",
                description: "Ask first when closing a tab that runs an agent. Terminals close without asking.",
                children: _jsx(Switch, {
                    label: "Warn before closing an agent",
                    testId: "settings-warn-close-agent",
                    checked: settings?.warnCloseAgent !== false,
                    onChange: (on) => actions.updateSettings({ warnCloseAgent: on })
                })
            }),
            !isMobile && _jsx(SettingRow, {
                title: "Preview files in tabs",
                description: "A single-clicked file opens in an italic preview tab that the next clicked file replaces. Edit or double-click it to keep it. Off opens every clicked file in its own tab.",
                children: _jsx(Switch, {
                    label: "Preview files in tabs",
                    testId: "settings-preview-tabs",
                    checked: settings?.previewTabs !== false,
                    onChange: (on) => actions.updateSettings({ previewTabs: on })
                })
            }),
            _jsx(SettingRow, {
                title: "Empty workspace opens",
                description: "What clicking a workspace with no open tabs starts.",
                children: _jsx(Select, {
                    className: settingsClass.select,
                    testId: "settings-empty-workspace-agent",
                    ariaLabel: "Empty workspace opens",
                    value: settings?.emptyWorkspaceAgent ?? "",
                    onChange: (value) => actions.updateSettings({ emptyWorkspaceAgent: value }),
                    options: [
                        { value: "", label: "Ask (show the picker)" }, ...agentChoices.map((choice) => ({ value: choice.id, label: choice.label }))
                    ]
                })
            })
        ]
    }));
}
function Browser({ settings, searchEngines, localAccess, actions }) {
    // The history is a convenience list, so clearing it asks nothing; the row says it happened for a moment.
    const [cleared, setCleared] = useState(false);
    useEffect(() => {
        if (!cleared)
            return;
        const timer = setTimeout(() => setCleared(false), 3000);
        return () => clearTimeout(timer);
    }, [cleared]);
    return (_jsxs(SettingsGroup, {
        title: "Browser",
        children: [
            _jsx(SettingRow, {
                title: "Open web links in",
                description: "Links in terminals, chat and Markdown: a click opens one where this setting says, Cmd-click in the system browser, Shift-click in the other place. In a terminal, a program that uses the mouse (vim, tmux) keeps the plain click; Cmd-click still opens the link.",
                children: _jsx(Select, {
                    className: settingsClass.select,
                    testId: "settings-browser-links",
                    ariaLabel: "Open web links in",
                    disabled: !settings,
                    value: settings?.browserLinks ?? "perch",
                    onChange: (value) => actions.updateSettings({ browserLinks: value }),
                    options: [
                        { value: "system", label: "System browser" }, { value: "perch", label: "Perch" }
                    ]
                })
            }),
            _jsx(SettingRow, {
                title: "Default search engine",
                description: "Used for searches from the address bar in browser tabs and the drawer.",
                children: _jsx(Select, {
                    className: settingsClass.select,
                    testId: "settings-browser-search-engine",
                    ariaLabel: "Default search engine",
                    disabled: !settings,
                    value: settings?.browserSearchEngine ?? "google",
                    onChange: (value) => actions.updateSettings({ browserSearchEngine: value }),
                    options: searchEngines.map(({ id, label }) => ({ value: id, label }))
                })
            }),
            _jsx(SettingRow, {
                title: "Search suggestions",
                description: "Ask the search engine to complete what you type in the address bar. Off by default: everything you type, even if you never search, is sent to the engine. Addresses are never sent.",
                children: _jsx(Switch, {
                    label: "Search suggestions",
                    testId: "settings-browser-search-suggestions",
                    checked: settings?.browserSearchSuggestions === true,
                    onChange: (on) => actions.updateSettings({ browserSearchSuggestions: on })
                })
            }),
            _jsx(SettingRow, {
                title: "Safari Web Inspector",
                description: "Lets Safari's Develop menu inspect pages in browser tabs and the drawer, for you only: no agent can turn it on. Off by default. Needs macOS 13.3 or later.",
                children: _jsx(Switch, {
                    label: "Allow Safari Web Inspector on browser pages",
                    testId: "settings-browser-web-inspector",
                    checked: settings?.browserWebInspector === true,
                    onChange: (on) => actions.updateSettings({ browserWebInspector: on })
                })
            }),
            _jsx(SettingRow, {
                title: "Browsing history",
                description: cleared ? "Cleared." : "Pages suggested in the address bar. Kept on this device only.",
                children: _jsx("button", {
                    type: "button",
                    className: settingsClass.secondary,
                    "data-testid": "settings-browser-clear-history",
                    onClick: () => { actions.clearBrowsingHistory(); setCleared(true); },
                    children: "Clear history"
                })
            }),
            localAccess?.map((project) => (_jsx(SettingRow, {
                title: `Local pages in ${project.name}`,
                description: "Agents in this Project use pages on this Mac (localhost, any port) without asking, until Perch quits.",
                children: _jsx("button", {
                    type: "button",
                    className: settingsClass.secondary,
                    "aria-label": `Ask again before agents in ${project.name} use local pages`,
                    "data-testid": "settings-browser-local-access-end",
                    onClick: () => actions.endLocalAccess?.(project.id),
                    children: "Ask again"
                })
            }, project.id))),
            Array.isArray(settings?.browserProfiles) && _jsx(BrowserProfiles, {
                profiles: settings.browserProfiles,
                actions: actions
            })
        ]
    }));
}
/** The browser profiles the person made (a core that keeps them always sends the list): add one by name, remove one
 * (and, in each app, its data) after a confirm. Default and Agent are always there and not listed. */
function BrowserProfiles({ profiles, actions }) {
    const [name, setName] = useState("");
    const [removing, setRemoving] = useState(null);
    const wanted = name.trim();
    const taken = ["default", "agent", ...profiles.map((profile) => profile.name.toLowerCase())].includes(wanted.toLowerCase());
    const problem = !wanted ? "" : taken ? "That name is taken." : profiles.length >= 16 ? "At most 16 profiles." : "";
    const add = () => {
        if (!wanted || problem)
            return;
        actions.updateSettings({ browserProfiles: [...profiles, { id: "", name: wanted }] });
        setName("");
    };
    return (_jsx(SettingRow, {
        title: "Profiles",
        description: problem || "Each keeps its own cookies, logins and site data. Pick one for a page from its toolbar. Default is yours; Agent is what agents' pages use. Needs macOS 14 or later.",
        children: _jsxs("div", {
            className: "flex flex-col items-end gap-1",
            "data-testid": "settings-browser-profiles",
            children: [
                profiles.map((profile) => (_jsx("div", {
                    className: "flex items-center gap-2",
                    "data-testid": "settings-browser-profile",
                    children: removing === profile.id ? (_jsxs(_Fragment, { children: [_jsxs("span", {
                                className: settingsClass.muted,
                                children: [
                                    "Remove ",
                                    profile.name,
                                    " and its data?"
                                ]
                            }), _jsx("button", {
                                type: "button",
                                className: settingsClass.secondary,
                                onClick: () => setRemoving(null),
                                children: "Cancel"
                            }), _jsx("button", {
                                type: "button",
                                className: settingsClass.danger,
                                "data-testid": "settings-browser-profile-remove-confirm",
                                onClick: () => { setRemoving(null); actions.updateSettings({ browserProfiles: profiles.filter((p) => p.id !== profile.id) }); },
                                children: "Remove"
                            })] })) : (_jsxs(_Fragment, { children: [_jsx("span", {
                                className: settingsClass.name,
                                children: profile.name
                            }), _jsx("button", {
                                type: "button",
                                className: settingsClass.secondary,
                                "aria-label": `Remove ${profile.name}`,
                                "data-testid": "settings-browser-profile-remove",
                                onClick: () => setRemoving(profile.id),
                                children: "Remove"
                            })] }))
                }, profile.id))),
                _jsxs("form", {
                    className: "flex items-center gap-2",
                    onSubmit: (event) => { event.preventDefault(); add(); },
                    children: [
                        _jsx("input", {
                            type: "text",
                            className: settingsClass.input,
                            "aria-label": "New profile name",
                            placeholder: "New profile",
                            maxLength: 40,
                            "data-testid": "settings-browser-profile-name",
                            value: name,
                            onChange: (event) => setName(event.target.value)
                        }),
                        _jsx("button", {
                            type: "submit",
                            className: settingsClass.secondary,
                            "data-testid": "settings-browser-profile-add",
                            disabled: !wanted || problem !== "",
                            children: "Add"
                        })
                    ]
                })
            ]
        })
    }));
}
function Storage({ isMobile, actions }) {
    if (isMobile || !actions.openStorage)
        return null;
    return (_jsx(SettingsGroup, {
        title: "Storage",
        children: _jsx(SettingRow, {
            title: "Storage",
            description: "Find build output and caches you can delete.",
            children: _jsx("button", {
                type: "button",
                className: settingsClass.select,
                "data-testid": "settings-open-storage",
                onClick: () => actions.openStorage?.(),
                children: "Open\u2026"
            })
        })
    }));
}
function NewSessions({ settings, actions }) {
    const saved = settings?.defaultCwd ?? "";
    const [cwd, setCwd] = useDraft("settings:general:defaultCwd", saved);
    const handleSave = () => {
        const val = cwd.trim();
        setCwd(val);
        actions.updateSettings({ defaultCwd: val === "" ? null : val });
    };
    return (_jsx(SettingsGroup, {
        title: "New sessions",
        children: _jsxs(SettingRow, {
            title: "Default folder",
            description: "Where a new session starts when it has no project. Empty: the folder Perch was started in.",
            children: [
                _jsx("input", {
                    type: "text",
                    className: cn(settingsClass.input, "w-[16rem] flex-none"),
                    placeholder: "/path/to/your/project",
                    "aria-label": "Default folder",
                    "data-testid": "settings-default-cwd",
                    value: cwd,
                    onChange: (e) => setCwd(e.target.value),
                    onKeyDown: (e) => e.key === "Enter" && handleSave()
                }),
                _jsx("button", {
                    type: "button",
                    className: settingsClass.primary,
                    "data-testid": "settings-default-cwd-save",
                    disabled: cwd.trim() === saved,
                    onClick: handleSave,
                    children: "Save"
                })
            ]
        })
    }));
}
export default function GeneralSettings(props) {
    return _jsxs(_Fragment, { children: [_jsx(Chat, { ...props }), _jsx(Tabs, { ...props }), _jsx(Browser, { ...props }), _jsx(Storage, { ...props }), _jsx(NewSessions, { ...props })] });
}
