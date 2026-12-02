// The props of the Settings pages, as the web builds them (`packages/web/src/components/settingsRoutes.tsx`,
// `AgentCatalog.tsx`, `KeybindingsSection.tsx`, `PhoneAccess.tsx`, `MachineCheck.tsx`), from the `perch` module instead
// of the web's store: one hook per page, each returning the props its stock screen takes. Saving is `send("settings.update")`
// and the core's own answer then arrives as the settings again, as in the web. What only the desktop app can do (the
// system notification permission, macOS permissions, a terminal tab for an ssh login) is the web's own wording where
// the page has it, or a line saying where this app keeps it, and never a control that does nothing.
//
// Written by hand and shared by the Settings screen (`mods/react-runtime/`); `build.mjs` leaves it alone.
import { useCallback, useEffect, useRef, useState } from "react";
import { newId, useAgentChoices, useHostSnapshot, useNavigation } from "@perch/sdk";
import { runningHost } from "./host.js";

const host = () => runningHost();
const save = (change) => host().send("settings.update", { patch: change });
const ask = (kind, args = {}) => host().ask(kind, args);
const refused = (answer) => answer === null || (answer && typeof answer === "object" && "error" in answer && typeof answer.error === "string");

/** The core's settings (`PerchSettings`), null until it has sent them, and the one way a page writes them. */
export function useSettings() {
  const settings = useHostSnapshot((perch) => perch.settings());
  return { settings, updateSettings: save };
}

/** A question for the core asked on mount and again with `reload()`: its answer, null before one or when none came. */
function useAsked(kind, args = {}, enabled = true) {
  const [answer, setAnswer] = useState(null);
  const mounted = useRef(true);
  const key = JSON.stringify(args);
  useEffect(() => () => { mounted.current = false; }, []);
  const reload = useCallback(() => {
    if (!enabled) return Promise.resolve(null);
    return ask(kind, JSON.parse(key)).then((got) => {
      if (mounted.current && !refused(got)) setAnswer(got);
      return got;
    });
  }, [kind, key, enabled]);
  useEffect(() => { void reload(); }, [reload]);
  return [answer, reload, setAnswer];
}

// ---- General ----------------------------------------------------------------------------------------------------------

/** The web's `BROWSER_SEARCH_ENGINES` (`links.ts`), by id and label; `test/settings.test.mjs` checks they are the app's. */
export const SEARCH_ENGINES = [
  { id: "google", label: "Google" },
  { id: "duckduckgo", label: "DuckDuckGo" },
  { id: "bing", label: "Bing" },
  { id: "brave", label: "Brave" },
];
const PANE_LABELS = "perch.paneLabels.enabled";
const NO_LOCAL_ACCESS = Object.freeze([]);

export function useGeneralProps() {
  const { settings, updateSettings } = useSettings();
  const { choices } = useAgentChoices("local");
  const storage = host().storage;
  const [paneLabels, setPaneLabels] = useState(() => storage.getItem(PANE_LABELS) !== "0");
  const [sendWhileWorking, setSend] = useState(() => (storage.getItem(SEND_WHILE_WORKING_KEY) === "queue" ? "queue" : "steer"));
  const canStorage = useHostSnapshot((perch) => perch.coreCan("storage.v1"));
  const localAccess = useHostSnapshot((perch) => perch.localAccess?.() ?? NO_LOCAL_ACCESS);
  return {
    settings, isMobile: false, paneLabels, sendWhileWorking,
    agentChoices: choices.map((choice) => ({ id: choice.id, label: choice.label })),
    searchEngines: SEARCH_ENGINES, localAccess,
    actions: {
      endLocalAccess: (id) => { host().command("browser.endLocalAccess", { id }); },
      updateSettings,
      setPaneLabels: (on) => { storage.setItem(PANE_LABELS, on ? "1" : "0"); setPaneLabels(on); },
      setSendWhileWorking: (mode) => { storage.setItem(SEND_WHILE_WORKING_KEY, mode); setSend(mode); },
      // The history is the core's (the desktop app's address bar reads it), so clearing it here clears it there.
      clearBrowsingHistory: () => { host().send("browser.history.clear", {}); },
      // Storage is this computer's core's: offered once it can scan (`storage.v1`).
      openStorage: canStorage ? () => { host().command("global.storage"); } : undefined,
    },
  };
}

// ---- Appearance -------------------------------------------------------------------------------------------------------

/** The web's `CHAT_FONT_SIZES` (`chatFont.ts`). */
export const CHAT_FONT_SIZES = [
  { value: "0.9", label: "Small" },
  { value: "1", label: "Default" },
  { value: "1.1", label: "Large" },
  { value: "1.25", label: "Extra large" },
];
const CHAT_FONT_KEY = "perch.chatFontScale";
const SEND_WHILE_WORKING_KEY = "perch.sendWhileWorking";

export function useAppearanceProps() {
  const { settings, updateSettings } = useSettings();
  const storage = host().storage;
  const [chatTextSize, setSize] = useState(() => {
    const stored = storage.getItem(CHAT_FONT_KEY);
    return CHAT_FONT_SIZES.some((size) => size.value === stored) ? stored : "1";
  });
  const [sendWhileWorking, setSend] = useState(() => (storage.getItem(SEND_WHILE_WORKING_KEY) === "queue" ? "queue" : "steer"));
  return {
    settings, themes: host().themes(), lightThemes: host().lightThemes(), chatTextSize, sendWhileWorking,
    chatTextSizes: CHAT_FONT_SIZES,
    actions: {
      // The window shows the theme at once (`app.theme`) and the core keeps it.
      setTheme: (name) => { host().command("app.theme", { name }); },
      setChatTextSize: (value) => { storage.setItem(CHAT_FONT_KEY, value); setSize(value); },
      setSendWhileWorking: (mode) => { storage.setItem(SEND_WHILE_WORKING_KEY, mode); setSend(mode); },
      updateSettings,
    },
  };
}

// ---- Terminal ---------------------------------------------------------------------------------------------------------

/** The scrollback the terminal honours (`xtermSetup.ts`'s MIN and MAX, and `settings.rs` here). */
export const SCROLLBACK = { min: 100, max: 200000 };

export function useTerminalProps() {
  const { settings, updateSettings } = useSettings();
  return { settings, scrollback: SCROLLBACK, actions: { updateSettings } };
}

// ---- Keyboard ---------------------------------------------------------------------------------------------------------

/** The most rows of the Keyboard page drawn at once. A screen is drawn again each frame inside a 50 ms script budget and a
 * row is a handful of elements, so the whole table (a page of 110 rows) cannot be; the page shows one group at a time,
 * a long group in parts. ponytail: the web scrolls the whole table; a window that draws a long list without rebuilding
 * it each frame (a virtual list) would show it whole. */
export const KEYBOARD_PAGE_ROWS = 20;

/** The Keyboard page's groups cut into pages of at most `KEYBOARD_PAGE_ROWS` rows: `{id, title, groups}` each, where
 * `groups` is what the stock page takes. A group over the size is cut evenly and its parts titled `(1/2)`. */
export function keyboardPages(groups) {
  return groups.flatMap((group) => {
    const parts = Math.max(1, Math.ceil(group.rows.length / KEYBOARD_PAGE_ROWS));
    const size = Math.ceil(group.rows.length / parts);
    return Array.from({ length: parts }, (_, k) => {
      const title = parts > 1 ? `${group.title} (${k + 1}/${parts})` : group.title;
      return { id: `${group.id}${parts > 1 ? `-${k + 1}` : ""}`, title, groups: [{ ...group, title, rows: group.rows.slice(k * size, (k + 1) * size) }] };
    });
  });
}

export function useKeyboardProps() {
  const keyboard = useHostSnapshot((perch) => perch.keyboard());
  const settings = useHostSnapshot((perch) => perch.settings());
  const custom = settings?.keybindings ?? {};
  const saveKeys = (keybindings) => save({ keybindings });
  return {
    groups: keyboard.groups,
    hasOverrides: keyboard.hasOverrides,
    actions: {
      // The keymap decides what the key becomes (`Keymap::record`: the web's recorder and its conflict rules) and the
      // choices are saved as the core keeps them; the window's keys follow once the core says so.
      record: (id, event) => {
        const recorded = host().recordKey(id, event);
        if (!recorded) return null;
        if (recorded.kind === "error") return { kind: "error", text: recorded.text };
        saveKeys(recorded.keybindings);
        return { kind: "saved", ...(recorded.note ? { note: recorded.note } : {}) };
      },
      clear: (id) => saveKeys({ ...custom, [id]: "" }),
      reset: (id) => {
        const next = { ...custom };
        delete next[id];
        saveKeys(next);
      },
      resetAll: () => saveKeys({}),
    },
  };
}

// ---- Notifications ----------------------------------------------------------------------------------------------------

export function useNotificationsProps() {
  const { settings, updateSettings } = useSettings();
  const [models] = useAsked("agent.models.list");
  return {
    settings,
    // The system notification permission is the desktop app's (a window of this client has no notification centre of its
    // own): the page says what it says for a browser, and its permission buttons ask for nothing.
    native: false,
    permission: { permission: "unsupported" },
    pending: false,
    error: null,
    testResult: null,
    models: Object.fromEntries((models?.harnesses ?? []).map((harness) => [harness.id, harness.models])),
    actions: {
      updateSettings,
      setToastDelivery: (delivery) => updateSettings({ toastDelivery: delivery }),
      notification: () => {},
    },
  };
}

// ---- Sub-sessions -----------------------------------------------------------------------------------------------------

export function useSubSessionsProps() {
  const { settings, updateSettings } = useSettings();
  const [models] = useAsked("agent.models.list");
  return {
    settings,
    models: Object.fromEntries((models?.harnesses ?? []).map((harness) => [harness.id, harness.models])),
    actions: { updateSettings },
  };
}

// ---- Hosts --------------------------------------------------------------------------------------------------------

export function useHostsProps() {
  const entries = useHostSnapshot((perch) => perch.hostEntries());
  const [names] = useAsked("machine.hosts");
  const [pending, setPending] = useState(null);
  const [result, setResult] = useState(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const look = (install, sshHost, onCore) => {
    setPending(install ? "install" : "check");
    setResult(null);
    ask(install ? "machine.install" : "machine.probe", { sshHost: sshHost.trim() }).then((got) => {
      if (!mounted.current) return;
      setPending(null);
      if (refused(got)) {
        setResult({ sshHost: sshHost.trim(), error: { kind: "failed", message: got?.error ?? "Perch did not answer.", hint: "Check the connection to Perch and try again." } });
        return;
      }
      setResult({ sshHost: got.sshHost, probe: got.probe, installedPath: got.installedPath, error: got.error, loginArgv: got.loginArgv });
      if (got.probe?.coreVersion) onCore?.();
    });
  };
  return {
    hosts: entries.hosts, hostStates: entries.hostStates,
    machine: { sshConfigHosts: names?.hosts ?? [], pending, result },
    actions: {
      addHost: (form) => {
        const name = form.name.trim();
        const sshHost = form.sshHost.trim();
        if (!name || !sshHost) return false;
        const port = parseInt(form.port, 10);
        const directUrl = form.directUrl.trim() || undefined;
        const remoteCmd = form.remoteCmd.trim() || undefined;
        return host().send("hosts.upsert", {
          host: {
            id: newId(), name, sshHost, remotePort: Number.isFinite(port) ? port : 7788, enabled: true, mode: form.mode,
            ...(directUrl ? { directUrl } : {}), ...(remoteCmd ? { remoteCmd } : {}), ...(form.forwardAgent ? { forwardAgent: true } : {}),
          },
        });
      },
      upsertHost: (entry) => { host().send("hosts.upsert", { host: { ...entry, mode: entry.mode ?? "perch" } }); },
      deleteHost: (id) => { host().send("hosts.delete", { id }); },
      checkMachine: (sshHost, onCore) => look(false, sshHost, onCore),
      installCore: (sshHost, onCore) => look(true, sshHost, onCore),
      // As the web's: a terminal tab running ssh, so the person can log in.
      logIn: (argv) => { void host().command("tab.new", { argv }); },
    },
  };
}

// ---- Devices ----------------------------------------------------------------------------------------------------------

/** What the pairing QR carries (`PhoneAccess.tsx`): the address plus the code, in the #hash. */
export const pairLink = (address, code) => `${address}${address.includes("#") ? "&" : "#"}pair=${code}`;

export function useDevicesProps() {
  const { settings, updateSettings } = useSettings();
  // The core pushes a status when phone access changes; this window asks again when the setting does.
  const [phone, reloadPhone] = useAsked("phone.access.get", {}, true);
  const [listed, , setListed] = useAsked("device.list");
  const [pairing, setPairing] = useState(null);
  useEffect(() => { void reloadPhone(); }, [settings?.phoneAccess, settings?.relayUrl, reloadPhone]);
  // While Tailscale is being set up, look again so its address appears on its own.
  const waiting = !!phone?.enabled && !!phone.tailscale && phone.tailscale !== "running";
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => { void reloadPhone(); }, 5000);
    return () => clearInterval(timer);
  }, [waiting, reloadPhone]);
  // A code that has run out is gone.
  useEffect(() => {
    if (!pairing) return undefined;
    const timer = setTimeout(() => setPairing(null), Math.max(0, pairing.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [pairing]);
  const take = (answer) => { if (answer && Array.isArray(answer.devices)) setListed(answer); };
  // The core pushes the new list when a phone pairs, but this window hears only answers to its own questions: while
  // the code shows, ask again so the device appears when it pairs.
  useEffect(() => {
    if (!pairing) return undefined;
    const timer = setInterval(() => { ask("device.list").then(take); }, 2000);
    return () => clearInterval(timer);
  }, [pairing]);
  return {
    settings, isMobile: false, phone, devices: listed?.devices ?? [], pairing,
    actions: {
      updateSettings,
      pairStart: () => { ask("device.pair.start").then((got) => { if (got?.code) setPairing({ code: got.code, expiresAt: Date.now() + got.expiresInMs }); }); },
      pairCancel: () => { setPairing(null); ask("device.pair.cancel").then(take); },
      revoke: (deviceId) => { ask("device.revoke", { deviceId }).then(take); },
      pairLink,
      openExternal: (url) => { host().command("link.open", { url, external: true }); },
    },
  };
}

// ---- Agents -----------------------------------------------------------------------------------------------------------

export function useAgentsProps() {
  const entries = useHostSnapshot((perch) => perch.hostEntries());
  const connected = useHostSnapshot((perch) => perch.statusLine().connected);
  const [hostId, setHostId] = useState("local");
  const configurable = useHostSnapshot((perch) => perch.coreCan("agent.provider.configure", hostId));
  const discoverable = useHostSnapshot((perch) => perch.coreCan("agent.manifest.list", hostId));
  const [state, setState] = useState({ state: "idle" });
  const [manifests, setManifests] = useState([]);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const fetchList = useCallback((update) => {
    if (!connected || !discoverable) return;
    setState((was) => ({ ...was, state: "loading", error: undefined }));
    const asking = update ? ask("agent.provider.configure", { hostId, providerId: update.providerId, enabled: update.enabled ?? null, isDefault: update.isDefault ?? null }) : ask("agent.manifest.list", { hostId });
    asking.then((got) => {
      if (!mounted.current) return;
      if (refused(got)) setState({ state: "error", error: got?.error ?? "Perch did not answer." });
      else { setManifests(got.manifests ?? []); setState({ state: "ready" }); }
    });
  }, [hostId, connected, discoverable]);
  useEffect(() => { setManifests([]); fetchList(); }, [fetchList]);
  // Only agents that start in a terminal are listed here.
  const agents = manifests.filter((entry) => entry.supportedModes.includes("cli") && entry.capabilities.includes("interactiveTerminal"));
  return {
    connected, hostId, configurable, discoverable, agents,
    hosts: entries.hosts.map((entry) => ({ id: entry.id, name: entry.name })),
    hostName: hostId === "local" ? "this computer" : entries.hosts.find((entry) => entry.id === hostId)?.name ?? hostId,
    catalog: state,
    actions: {
      selectHost: setHostId,
      refresh: () => fetchList(),
      setEnabled: (providerId, enabled) => fetchList({ providerId, enabled }),
      setDefault: (providerId) => fetchList({ providerId, isDefault: true }),
      openExternal: (url) => { host().command("link.open", { url, external: true }); },
    },
  };
}

// ---- Bots -------------------------------------------------------------------------------------------------------------

/** A bot's lead and its sub-sessions as the navigation lists them (`settingsRoutes.tsx` `botsLifecycleKey`). */
function botsLifecycleKey(bots, sessions) {
  if (!bots) return null;
  const leads = new Set(bots.flatMap((bot) => (bot.leadSessionId ? [bot.leadSessionId] : [])));
  return sessions
    .filter((session) => leads.has(session.id) || (session.parentId !== undefined && leads.has(session.parentId)))
    .map((session) => [session.id, session.parentId ?? "", session.status, session.state ?? ""].join(":"))
    .sort()
    .join("|");
}

/** The Projects a bot's job can run in (`settingsRoutes.tsx` `botProjects`): the ones the core names (`jobProjects`, its
 * Git repositories on this computer); from an older core, this computer's, without the one that holds the bots' homes. */
export function botProjects(projects, bots, jobProjects) {
  const homes = new Set((bots ?? []).flatMap((bot) => (bot.home ? [bot.home.replace(/\/[^/]+$/, "")] : [])));
  const takes = jobProjects ? new Set(jobProjects) : null;
  return projects
    .filter((project) => takes ? takes.has(project.id) : (project.hostId ?? "local") === "local" && !homes.has(project.path))
    .map((project) => ({ id: project.id, name: project.name || project.path }));
}

/** The web's `BotsSettings` (`settingsRoutes.tsx`): the core's bots (`bots.*`, capability `bots.v1`). Every answer is
 * the whole list; a token is sent once and only whether one is set comes back. */
export function useBotsProps() {
  const connected = useHostSnapshot((perch) => perch.statusLine().connected);
  const available = useHostSnapshot((perch) => perch.coreCan("bots.v1", "local"));
  const { projects, sessions } = useNavigation();
  const { choices } = useAgentChoices("local");
  const homes = useHostSnapshot((perch) => perch.coreCan("bots.home.v1", "local"));
  const [models] = useAsked("agent.models.list");
  const [bots, setBots] = useState(null);
  const [efforts, setEfforts] = useState({});
  const [jobProjects, setJobProjects] = useState(null);
  const [error, setError] = useState(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  // An answer is `bots.state` without its kind and id: the list, and why a change was refused.
  const settle = useCallback((got) => {
    if (!mounted.current) return got;
    if (got && Array.isArray(got.bots)) { setBots(got.bots); setEfforts(got.efforts ?? {}); setJobProjects(got.jobProjects ?? null); setError(got.error ?? null); }
    else setError(got?.error ?? "Perch did not answer. Look at the list before trying again.");
    return got;
  }, []);
  const refresh = useCallback(() => { if (connected && available) void ask("bots.list").then(settle); }, [connected, available, settle]);
  useEffect(() => { if (connected && available) refresh(); else setBots(null); }, [connected, available, refresh]);
  // As the web's `bots.changed`: a bot changed in another window, or a source found or cleared a problem
  // (`sourceProblems`), and the list is asked again; the open editor keeps its draft, as on the web. The window passes
  // the core's word on as a broadcast (`Update::Bots`), read here by its sequence number.
  const told = useHostSnapshot((perch) => perch.chatBroadcasts(null).seq);
  const seenTold = useRef(told);
  useEffect(() => {
    const after = seenTold.current;
    seenTold.current = told;
    if (after === told) return;
    const { messages } = host().chatBroadcasts(after);
    if (messages.some((message) => message?.type === "bots.changed")) refresh();
  }, [told, refresh]);
  // As the web's `botsLifecycleKey`: a bot's lead or its sub-sessions changing in the session list asks again, so a
  // child that starts or ends, or a lead whose agent quits, is seen while the page is open.
  const lifecycle = botsLifecycleKey(bots, sessions ?? []);
  const seenLifecycle = useRef(null);
  useEffect(() => {
    if (seenLifecycle.current !== null && lifecycle !== null && lifecycle !== seenLifecycle.current) refresh();
    seenLifecycle.current = lifecycle;
  }, [lifecycle, refresh]);
  return {
    // A core with bots but not their homes keeps the older form's fields, which this one no longer sends.
    connected, available: available && homes, bots, error, efforts,
    projects: botProjects(projects ?? [], bots, jobProjects),
    agents: choices.map((choice) => ({ id: choice.id, label: choice.label })),
    models: Object.fromEntries((models?.harnesses ?? []).map((harness) => [harness.id, harness.models])),
    actions: {
      ...(homes ? { importFile: (botId, file, text) => ask("bots.home.import", { botId, file, text }).then((got) => {
        settle(got);
        return got && Array.isArray(got.bots) ? { error: got.error } : { error: got?.error ?? "Perch did not answer." };
      }) } : {}),
      save: (bot) => ask("bots.save", { bot }).then((got) => {
        settle(got);
        return got && Array.isArray(got.bots) ? { id: got.saved, error: got.error } : { error: got?.error ?? "Perch did not answer." };
      }),
      setSecret: (botId, source, slot, value) => ask("bots.secret.set", { botId, source, slot, value }).then((got) => {
        if (!got || typeof got.set !== "boolean") return { set: false, error: got?.error ?? "Perch did not answer. Look at the token's state before trying again." };
        if (mounted.current) setBots((was) => was && was.map((bot) => bot.id !== botId ? bot : { ...bot, secrets: bot.secrets.map((entry) => entry.source === source && entry.slot === slot ? { ...entry, set: got.set } : entry) }));
        return { set: got.set, error: got.error };
      }),
      start: (botId) => { void ask("bots.start", { botId }).then(settle); },
      stop: (botId, stopSubSessions, subSessions) => { void ask("bots.stop", { botId, stopSubSessions, subSessions: subSessions ?? null }).then(settle); },
      remove: (botId, stopSubSessions, subSessions) => { void ask("bots.delete", { botId, stopSubSessions, subSessions: subSessions ?? null }).then(settle); },
      refresh,
    },
  };
}
