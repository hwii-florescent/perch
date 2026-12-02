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
import { cn, ModeSwitch, Select, SettingRow, SettingsGroup, settingsClass, Switch, type GeneralSettingsProps } from "@perch/sdk";
import { useDraft } from "./draft";

type Props = GeneralSettingsProps;

function Chat({ settings, isMobile, paneLabels, sendWhileWorking, actions }: Props) {
  // Optimistic local mirror: the control flips on click, the saved value follows once it lands.
  const [chatMode, setChatMode] = useState<"ui" | "cli">(settings?.chatMode ?? "cli");
  useEffect(() => {
    if (!settings) return;
    setChatMode(settings.chatMode ?? "cli");
  }, [settings?.chatMode]);

  const handleChange = (mode: "ui" | "cli") => {
    setChatMode(mode);
    actions.updateSettings({ chatMode: mode });
  };

  return (
    <SettingsGroup title="Chat">
      <SettingRow title="View for agent tabs" description="CLI shows each agent's terminal; UI shows the native chat over the same agent. Agents without a chat view always use the terminal.">
        <ModeSwitch mode={chatMode} onChange={handleChange} testId="settings-chat-mode" />
      </SettingRow>
      {/* Its label sits on a tab the phone doesn't have. */}
      {!isMobile && <SettingRow title="Agent on the chat tab" description={'Show the active agent on the chat pane\'s tab (e.g. "Chat · claude").'}>
        <Switch label="Show the active agent on the chat pane's tab" testId="settings-pane-labels" checked={paneLabels} onChange={actions.setPaneLabels} />
      </SettingRow>}
      <SettingRow title="Enter while the agent is working" description="Steer puts your message into the running turn; Queue runs it after the turn. Alt/Option+Enter does the other one. Claude and OpenCode have no separate steer, so they always take it their own way. Kept on this device only.">
        <Select className={settingsClass.select} testId="settings-chat-send-while-working" ariaLabel="Enter while the agent is working" value={sendWhileWorking} onChange={(value) => actions.setSendWhileWorking(value === "queue" ? "queue" : "steer")} options={[{ value: "steer", label: "Steer" }, { value: "queue", label: "Queue" }]} />
      </SettingRow>
    </SettingsGroup>
  );
}

function Tabs({ settings, isMobile, agentChoices, actions }: Props) {
  return (
    <SettingsGroup title="Tabs">
      <SettingRow title="Warn before closing an agent" description="Ask first when closing a tab that runs an agent. Terminals close without asking.">
        <Switch label="Warn before closing an agent" testId="settings-warn-close-agent" checked={settings?.warnCloseAgent !== false} onChange={(on) => actions.updateSettings({ warnCloseAgent: on })} />
      </SettingRow>
      {!isMobile && <SettingRow title="Preview files in tabs" description="A single-clicked file opens in an italic preview tab that the next clicked file replaces. Edit or double-click it to keep it. Off opens every clicked file in its own tab.">
        <Switch label="Preview files in tabs" testId="settings-preview-tabs" checked={settings?.previewTabs !== false} onChange={(on) => actions.updateSettings({ previewTabs: on })} />
      </SettingRow>}
      <SettingRow title="Empty workspace opens" description="What clicking a workspace with no open tabs starts.">
        <Select
          className={settingsClass.select}
          testId="settings-empty-workspace-agent"
          ariaLabel="Empty workspace opens"
          value={settings?.emptyWorkspaceAgent ?? ""}
          onChange={(value) => actions.updateSettings({ emptyWorkspaceAgent: value })}
          options={[{ value: "", label: "Ask (show the picker)" }, ...agentChoices.map((choice) => ({ value: choice.id, label: choice.label }))]}
        />
      </SettingRow>
    </SettingsGroup>
  );
}

function Browser({ settings, searchEngines, localAccess, actions }: Props) {
  // The history is a convenience list, so clearing it asks nothing; the row says it happened for a moment.
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    if (!cleared) return;
    const timer = setTimeout(() => setCleared(false), 3000);
    return () => clearTimeout(timer);
  }, [cleared]);
  return (
    <SettingsGroup title="Browser">
      <SettingRow title="Open web links in" description="Links in terminals, chat and Markdown: a click opens one where this setting says, Cmd-click in the system browser, Shift-click in the other place. In a terminal, a program that uses the mouse (vim, tmux) keeps the plain click; Cmd-click still opens the link.">
        <Select
          className={settingsClass.select}
          testId="settings-browser-links"
          ariaLabel="Open web links in"
          disabled={!settings}
          value={settings?.browserLinks ?? "perch"}
          onChange={(value) => actions.updateSettings({ browserLinks: value as "system" | "perch" })}
          options={[{ value: "system", label: "System browser" }, { value: "perch", label: "Perch" }]}
        />
      </SettingRow>
      <SettingRow title="Default search engine" description="Used for searches from the address bar in browser tabs and the drawer.">
        <Select
          className={settingsClass.select}
          testId="settings-browser-search-engine"
          ariaLabel="Default search engine"
          disabled={!settings}
          value={settings?.browserSearchEngine ?? "google"}
          onChange={(value) => actions.updateSettings({ browserSearchEngine: value })}
          options={searchEngines.map(({ id, label }) => ({ value: id, label }))}
        />
      </SettingRow>
      <SettingRow title="Search suggestions" description="Ask the search engine to complete what you type in the address bar. Off by default: everything you type, even if you never search, is sent to the engine. Addresses are never sent.">
        <Switch label="Search suggestions" testId="settings-browser-search-suggestions" checked={settings?.browserSearchSuggestions === true} onChange={(on) => actions.updateSettings({ browserSearchSuggestions: on })} />
      </SettingRow>
      <SettingRow title="Safari Web Inspector" description="Lets Safari's Develop menu inspect pages in browser tabs and the drawer, for you only: no agent can turn it on. Off by default. Needs macOS 13.3 or later.">
        <Switch label="Allow Safari Web Inspector on browser pages" testId="settings-browser-web-inspector" checked={settings?.browserWebInspector === true} onChange={(on) => actions.updateSettings({ browserWebInspector: on })} />
      </SettingRow>
      <SettingRow title="Browsing history" description={cleared ? "Cleared." : "Pages suggested in the address bar. Kept on this device only."}>
        <button type="button" className={settingsClass.secondary} data-testid="settings-browser-clear-history" onClick={() => { actions.clearBrowsingHistory(); setCleared(true); }}>Clear history</button>
      </SettingRow>
      {localAccess?.map((project) => (
        <SettingRow key={project.id} title={`Local pages in ${project.name}`} description="Agents in this Project use pages on this Mac (localhost, any port) without asking, until Perch quits.">
          <button type="button" className={settingsClass.secondary} aria-label={`Ask again before agents in ${project.name} use local pages`} data-testid="settings-browser-local-access-end" onClick={() => actions.endLocalAccess?.(project.id)}>Ask again</button>
        </SettingRow>
      ))}
      {Array.isArray(settings?.browserProfiles) && <BrowserProfiles profiles={settings.browserProfiles} actions={actions} />}
    </SettingsGroup>
  );
}

/** The browser profiles the person made (a core that keeps them always sends the list): add one by name, remove one
 * (and, in each app, its data) after a confirm. Default and Agent are always there and not listed. */
function BrowserProfiles({ profiles, actions }: { profiles: { id: string; name: string }[]; actions: Props["actions"] }) {
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const wanted = name.trim();
  const taken = ["default", "agent", ...profiles.map((profile) => profile.name.toLowerCase())].includes(wanted.toLowerCase());
  const problem = !wanted ? "" : taken ? "That name is taken." : profiles.length >= 16 ? "At most 16 profiles." : "";
  const add = () => {
    if (!wanted || problem) return;
    actions.updateSettings({ browserProfiles: [...profiles, { id: "", name: wanted }] });
    setName("");
  };
  return (
    <SettingRow title="Profiles" description={problem || "Each keeps its own cookies, logins and site data. Pick one for a page from its toolbar. Default is yours; Agent is what agents' pages use. Needs macOS 14 or later."}>
      <div className="flex flex-col items-end gap-1" data-testid="settings-browser-profiles">
        {profiles.map((profile) => (
          <div key={profile.id} className="flex items-center gap-2" data-testid="settings-browser-profile">
            {removing === profile.id ? (
              <>
                <span className={settingsClass.muted}>Remove {profile.name} and its data?</span>
                <button type="button" className={settingsClass.secondary} onClick={() => setRemoving(null)}>Cancel</button>
                <button type="button" className={settingsClass.danger} data-testid="settings-browser-profile-remove-confirm" onClick={() => { setRemoving(null); actions.updateSettings({ browserProfiles: profiles.filter((p) => p.id !== profile.id) }); }}>Remove</button>
              </>
            ) : (
              <>
                <span className={settingsClass.name}>{profile.name}</span>
                <button type="button" className={settingsClass.secondary} aria-label={`Remove ${profile.name}`} data-testid="settings-browser-profile-remove" onClick={() => setRemoving(profile.id)}>Remove</button>
              </>
            )}
          </div>
        ))}
        <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); add(); }}>
          <input type="text" className={settingsClass.input} aria-label="New profile name" placeholder="New profile" maxLength={40} data-testid="settings-browser-profile-name" value={name} onChange={(event) => setName(event.target.value)} />
          <button type="submit" className={settingsClass.secondary} data-testid="settings-browser-profile-add" disabled={!wanted || problem !== ""}>Add</button>
        </form>
      </div>
    </SettingRow>
  );
}

function Storage({ isMobile, actions }: Props) {
  if (isMobile || !actions.openStorage) return null;
  return (
    <SettingsGroup title="Storage">
      <SettingRow title="Storage" description="Find build output and caches you can delete.">
        <button type="button" className={settingsClass.select} data-testid="settings-open-storage" onClick={() => actions.openStorage?.()}>Open…</button>
      </SettingRow>
    </SettingsGroup>
  );
}

function NewSessions({ settings, actions }: Props) {
  const saved = settings?.defaultCwd ?? "";
  const [cwd, setCwd] = useDraft("settings:general:defaultCwd", saved);
  const handleSave = () => {
    const val = cwd.trim();
    setCwd(val);
    actions.updateSettings({ defaultCwd: val === "" ? null : val });
  };
  return (
    <SettingsGroup title="New sessions">
      <SettingRow title="Default folder" description="Where a new session starts when it has no project. Empty: the folder Perch was started in.">
        <input
          type="text"
          className={cn(settingsClass.input, "w-[16rem] flex-none")}
          placeholder="/path/to/your/project"
          aria-label="Default folder"
          data-testid="settings-default-cwd"
          value={cwd}
          onChange={(e) => setCwd(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSave()}
        />
        <button type="button" className={settingsClass.primary} data-testid="settings-default-cwd-save" disabled={cwd.trim() === saved} onClick={handleSave}>
          Save
        </button>
      </SettingRow>
    </SettingsGroup>
  );
}

export default function GeneralSettings(props: Props) {
  return <><Chat {...props} /><Tabs {...props} /><Browser {...props} /><Storage {...props} /><NewSessions {...props} /></>;
}
