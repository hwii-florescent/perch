// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { DevicesSettingsProps } from "@perch/sdk";
import Devices from "./main";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const props = (over: Partial<DevicesSettingsProps>): DevicesSettingsProps => ({
  settings: { relayUrl: "" } as never, isMobile: false, phone: { enabled: true, addresses: [], relay: null } as never, devices: [], pairing: null,
  actions: { updateSettings: vi.fn(), pairStart: vi.fn(), pairCancel: vi.fn(), revoke: vi.fn(), pairLink: (url: string) => url, openExternal: vi.fn() } as never,
  ...over,
});

it("titles both groups, offers Pair a device as a row, lists devices with Revoke, and says Save until a saved relay is cleared", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const type = async (box: HTMLInputElement, value: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, value); box.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  try {
    const revoke = vi.fn();
    const base = props({});
    await act(async () => root.render(<Devices {...base} devices={[{ id: "d1", name: "Ada's phone", lastSeenAt: 0 } as never]} actions={{ ...base.actions, revoke }} />));
    expect([...host.querySelectorAll("h3")].map((title) => title.textContent)).toEqual(["Reach this computer", "Paired devices"]);
    expect(host.querySelector('[data-testid="pair-start"]')?.textContent).toBe("Pair a device");
    expect(host.querySelector('[data-testid="paired-devices"]')?.textContent).toContain("Ada's phone");
    await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="device-revoke-d1"]')!.click());
    expect(revoke).toHaveBeenCalledWith("d1");
    const save = host.querySelector<HTMLButtonElement>('[data-testid="relay-save"]')!;
    expect(save.textContent).toBe("Save");
    expect(save.disabled).toBe(true);
    await act(async () => root.render(<Devices {...props({ settings: { relayUrl: "relay.example" } as never })} />));
    const field = host.querySelector<HTMLInputElement>('[data-testid="relay-url"]')!;
    expect(host.querySelector('[data-testid="relay-save"]')!.textContent).toBe("Save");
    await type(field, "");
    expect(host.querySelector('[data-testid="relay-save"]')!.textContent).toBe("Turn off");
    await act(async () => root.render(<Devices {...props({ devices: [] })} />));
    expect(host.textContent).toContain("No devices yet.");
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
