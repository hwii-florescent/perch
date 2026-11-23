//! Hosts settings, the stock screen `stock:settings-hosts`: the computers Perch reaches over ssh, each one's switch and
//! an Edit panel for its connection, and the form that adds one (with a check of the machine before adding it).
//! Settings > Hosts shows it (the phone keeps Perch's own); or the person's package chosen for it
//! (`perch mod use stock:settings-hosts <id>`) with the same props.
//!
//! The hosts, their connection state, adding, changing and deleting one, and the ssh check and install are Perch's
//! (`actions`, `machine`). The new-host form and a host being edited are the person's unsent work: Perch keeps each
//! field under `settings:hosts:new*` and the edit under `settings:hosts:edit`, so swapping this page for a copy (or
//! leaving Settings) loses nothing, and nothing is added or changed until Add host or Save. Removing a host asks
//! first: it only stops Perch connecting and forgets the entry (the core's `hosts.delete`); nothing on that computer
//! and no session record Perch holds is touched.
//!
//! This file is the source of a package: `scripts/export-stock-ui.mjs` turns it into the plain JS the app runs and
//! `perch mod clone stock:settings-hosts` copies. It may import only `react`, `react-dom`, `@perch/sdk` and files
//! beside it (docs/MOD-SDK.md).
import { useState } from "react";
import { ConfirmDialog, HostStateDot, SettingRow, SettingsGroup, settingsClass, Switch, useResourceState, type HostsSettingsProps, type SshHostEntry } from "@perch/sdk";
import { HostFields, modeLabel, type HostDraft, type HostField, type HostMode } from "./host-fields";
import { MachineCheck } from "./machine-check";

/** A host being edited: its id and what has been typed so far. */
type Edit = { id: string; draft: HostDraft };
const draftOf = (host: SshHostEntry): HostDraft => ({
  name: host.name, sshHost: host.sshHost, mode: host.mode ?? "perch", port: String(host.remotePort),
  directUrl: host.directUrl ?? "", remoteCmd: host.remoteCmd ?? "", forwardAgent: host.forwardAgent ?? false,
});
const NEW_IDS: Record<HostField, string | undefined> = {
  name: "host-name-input", sshHost: "host-ssh-input", mode: "host-mode-input", port: "host-port-input",
  directUrl: "host-direct-url-input", remoteCmd: "host-remote-cmd-input", forwardAgent: "host-forward-agent-input",
};

export default function HostsSettings({ hosts, hostStates, machine, actions }: HostsSettingsProps) {
  const [newName, setNewName] = useResourceState("settings:hosts:newName", "");
  const [newSshHost, setNewSshHost] = useResourceState("settings:hosts:newSshHost", "");
  const [newPort, setNewPort] = useResourceState("settings:hosts:newPort", "7788");
  const [newDirectUrl, setNewDirectUrl] = useResourceState("settings:hosts:newDirectUrl", "");
  const [newRemoteCmd, setNewRemoteCmd] = useResourceState("settings:hosts:newRemoteCmd", "");
  // "perch" = classic federation (remote runs its own perch); "direct" = the remote has only claude/codex + tmux and
  // perch drives them over SSH with every turn detached. Defaults to "direct": most SSH targets don't have perch
  // installed, so direct is the normal case for a newly added host.
  const [newMode, setNewMode] = useResourceState<HostMode>("settings:hosts:newMode", "direct");
  const [newForwardAgent, setNewForwardAgent] = useResourceState("settings:hosts:newForwardAgent", false);
  const [moreOpen, setMoreOpen] = useResourceState("settings:hosts:moreOptions", false);
  const [edit, setEdit] = useResourceState<Edit | null>("settings:hosts:edit", null);
  const [removing, setRemoving] = useState<SshHostEntry | null>(null);
  const { empty, primary, secondary, danger } = settingsClass;

  const newDraft: HostDraft = { name: newName, sshHost: newSshHost, mode: newMode, port: newPort, directUrl: newDirectUrl, remoteCmd: newRemoteCmd, forwardAgent: newForwardAgent };
  const changeNew = (change: Partial<HostDraft>) => {
    if (change.name !== undefined) setNewName(change.name);
    if (change.sshHost !== undefined) setNewSshHost(change.sshHost);
    if (change.mode !== undefined) setNewMode(change.mode);
    if (change.port !== undefined) setNewPort(change.port);
    if (change.directUrl !== undefined) setNewDirectUrl(change.directUrl);
    if (change.remoteCmd !== undefined) setNewRemoteCmd(change.remoteCmd);
    if (change.forwardAgent !== undefined) setNewForwardAgent(change.forwardAgent);
  };

  const handleAdd = () => {
    // Perch checks the form (a name and an ssh host are needed) and says whether it added the host.
    if (!actions.addHost({ ...newDraft, forwardAgent: newForwardAgent })) return;
    setNewName("");
    setNewSshHost("");
    setNewPort("7788");
    setNewDirectUrl("");
    setNewRemoteCmd("");
    setNewMode("direct");
    setNewForwardAgent(false);
  };

  const save = (host: SshHostEntry, draft: HostDraft) => {
    const port = parseInt(draft.port, 10);
    actions.upsertHost({
      ...host, name: draft.name.trim(), sshHost: draft.sshHost.trim(), mode: draft.mode, remotePort: Number.isFinite(port) ? port : host.remotePort,
      directUrl: draft.directUrl.trim() || undefined, remoteCmd: draft.remoteCmd.trim() || undefined, forwardAgent: draft.forwardAgent,
    });
    setEdit(null);
  };

  return (
    <>
      <SettingsGroup>
        {hosts.length === 0 && <p className={`${empty} pt-3`}>No hosts configured.</p>}
        {hosts.map((h) => {
          const info = hostStates[h.id];
          // Derive display state: info.state if available, else infer.
          const state = info ? info.state : h.enabled ? "connecting" : "disabled";
          const open = edit?.id === h.id;
          return (
            <div key={h.id}>
              <SettingRow
                testId={`host-row-${h.name}`}
                title={h.name}
                description={`${h.sshHost}:${h.remotePort} · ${modeLabel(h.mode)}${state === "error" && info?.error ? ` · ${info.error}` : ""}`}
              >
                <HostStateDot state={state} error={info?.error} />
                <Switch label={`${h.name} enabled`} testId={`host-enabled-${h.name}`} checked={h.enabled} onChange={(enabled) => actions.upsertHost({ ...h, enabled })} />
                <button type="button" className={secondary} data-testid={`host-edit-${h.name}`} onClick={() => setEdit(open ? null : { id: h.id, draft: draftOf(h) })}>
                  {open ? "Close" : "Edit"}
                </button>
              </SettingRow>
              {open && edit && (
                <div className="mb-2 rounded-ui bg-surface-1 px-4" data-testid={`host-editor-${h.name}`}>
                  <HostFields
                    draft={edit.draft}
                    onChange={(change) => setEdit({ id: h.id, draft: { ...edit.draft, ...change } })}
                    more
                    testId={(field) => `host-edit-${field}`}
                  />
                  <div className="flex flex-wrap items-center gap-2 py-3">
                    <button type="button" className={danger} data-testid={`host-delete-${h.name}`} onClick={() => setRemoving(h)}>Delete host…</button>
                    <span className="flex-1" />
                    <button type="button" className={secondary} data-testid={`host-cancel-${h.name}`} onClick={() => setEdit(null)}>Cancel</button>
                    <button type="button" className={primary} data-testid={`host-save-${h.name}`} disabled={!edit.draft.name.trim() || !edit.draft.sshHost.trim()} onClick={() => save(h, edit.draft)}>Save</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </SettingsGroup>

      <SettingsGroup title="Add a computer">
        <HostFields draft={newDraft} onChange={changeNew} more={moreOpen} testId={(field) => NEW_IDS[field]} />
        <div className="py-2">
          <button type="button" className={secondary} data-testid="host-more-options" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
            {moreOpen ? "Fewer options" : "More options"}
          </button>
        </div>
        <MachineCheck sshHost={newSshHost} machine={machine} actions={actions} onCore={() => setNewMode("perch")}>
          <button type="button" className={primary} data-testid="host-add" onClick={handleAdd}>Add host</button>
        </MachineCheck>
      </SettingsGroup>

      {removing && (
        <ConfirmDialog
          message={`Remove ${removing.name}? Perch stops connecting to it and forgets this entry. It does not stop or delete anything on that computer, or any session record Perch holds.`}
          confirmLabel="Remove host"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            actions.deleteHost(removing.id);
            if (edit?.id === removing.id) setEdit(null);
            setRemoving(null);
          }}
        />
      )}
    </>
  );
}
