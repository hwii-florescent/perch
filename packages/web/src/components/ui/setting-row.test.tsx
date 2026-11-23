// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { SettingRow, SettingsGroup } from "./setting-row";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("names a bare field by the row's title unless it has a name of its own", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => createRoot(host).render(
    <SettingsGroup>
      <SettingRow title="Scrollback"><input data-testid="bare" /></SettingRow>
      <SettingRow title="Folder"><input data-testid="named" aria-label="Default folder" /></SettingRow>
    </SettingsGroup>,
  ));
  const bare = host.querySelector('[data-testid="bare"]')!;
  expect(document.getElementById(bare.getAttribute("aria-labelledby")!)?.textContent).toBe("Scrollback");
  expect(host.querySelector('[data-testid="named"]')!.hasAttribute("aria-labelledby")).toBe(false);
});
