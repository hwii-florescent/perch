// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { SettingsBot } from "@perch/sdk";
import BotsSettings from "../main";
import { SlackSetup, slackManifest } from "./slack";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("the manifest makes a Socket Mode app with the events and scopes the connector reads, named for the bot", () => {
  const manifest = JSON.parse(slackManifest("  Triage  "));
  expect(manifest.display_information.name).toBe("Triage");
  expect(manifest.features.bot_user.display_name).toBe("Triage");
  expect(manifest.settings.socket_mode_enabled).toBe(true);
  expect(manifest.settings.event_subscriptions.bot_events).toEqual(["app_mention", "message.im"]);
  for (const scope of ["app_mentions:read", "chat:write", "im:history", "channels:history", "groups:history", "users:read", "files:write"]) {
    expect(manifest.oauth_config.scopes.bot).toContain(scope);
  }
  expect(JSON.parse(slackManifest("")).display_information.name).toBe("Perch bot");
  expect(JSON.parse(slackManifest("x".repeat(50))).display_information.name).toHaveLength(35);
});

it("Settings shows the manifest and a way to copy it", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<SlackSetup name="Triage" />));
  expect(JSON.parse(host.querySelector("[data-testid=bot-slack-manifest]")!.textContent!).features.bot_user.display_name).toBe("Triage");
  expect(host.textContent).toContain("connections:write");
  expect(host.querySelector("[data-testid=bot-slack-manifest-copy]")).not.toBeNull();
  act(() => root.unmount());
  host.remove();
});

it("the bot editor shows the Slack setup only while the bot uses Slack", () => {
  const bot: SettingsBot = { id: "b1", name: "Triage", projectId: "p1", agent: "claude", approval: "ask", posting: "now", allowlist: [],
    sources: [{ kind: "slack" }], state: "stopped", secrets: [{ source: "slack", slot: "appToken", set: false }, { source: "slack", slot: "botToken", set: false }] };
  const actions = { save: vi.fn(), setSecret: vi.fn(), start: vi.fn(), stop: vi.fn(), remove: vi.fn(), refresh: vi.fn() };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<BotsSettings connected available bots={[bot]} error={null} projects={[{ id: "p1", name: "perch" }]} agents={[{ id: "claude", label: "Claude" }]} actions={actions} />));
  const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label)!;
  act(() => button("Edit").click());
  expect(host.querySelector("[data-testid=bot-slack-setup]")).not.toBeNull();
  act(() => host.querySelector<HTMLInputElement>("[data-testid=bot-connector-slack]")!.click());
  expect(host.querySelector("[data-testid=bot-slack-setup]")).toBeNull();
  act(() => button("Cancel").click());
  act(() => root.unmount());
  host.remove();
});
