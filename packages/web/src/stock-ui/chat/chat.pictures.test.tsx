// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NativeUiMessage } from "@perch/shared";
import { NativeMessage } from "./chat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const made: string[] = [];
const revoked: string[] = [];
URL.createObjectURL = () => { const url = `blob:test/${made.length + 1}`; made.push(url); return url; };
URL.revokeObjectURL = (url) => { revoked.push(url); };

const kept = "/home/me/.perch/uploads/s1/image.png";
const gone = "/home/me/.perch/clipboard-images/old.png";
const fetched: string[] = [];
let host: HTMLDivElement, root: Root;

beforeEach(() => {
  made.length = 0; revoked.length = 0; fetched.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    fetched.push(url);
    return url.includes(encodeURIComponent(kept)) ? new Response(new Blob([new Uint8Array([1])], { type: "image/png" })) : new Response("no such staged picture", { status: 404 });
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve)); });
const message = (extra: Partial<NativeUiMessage>): NativeUiMessage => ({ id: "u1", role: "user", text: "What colour is it?", thinking: "", tools: [], ...extra });
const draw = (m: NativeUiMessage) => act(() => root.render(<NativeMessage message={m} streaming={false} turn="u1" />));

it("draws a sent picture's thumbnail in the person's bubble, fetched from the core's upload route, and opens it in the lightbox", async () => {
  draw(message({ attachments: [{ path: kept, name: "image.png" }] }));
  await settle();
  expect(fetched).toEqual([`${window.location.origin}/upload?path=${encodeURIComponent(kept)}`]);
  const bubble = host.querySelector("[data-native-role=user]")!;
  const thumb = bubble.querySelector("[data-testid=chat-message-picture] img");
  expect(thumb?.getAttribute("src")).toBe("blob:test/1");
  expect(bubble.textContent).toContain("What colour is it?");
  expect(bubble.textContent).not.toContain("[attachment in CLI]");
  expect(document.body.querySelector("[data-testid=native-cli-image-preview]")).toBeNull();

  act(() => bubble.querySelector<HTMLButtonElement>("[aria-label='Preview image.png']")!.click());
  const lightbox = document.body.querySelector("[data-testid=native-cli-image-preview]");
  expect(lightbox?.querySelector("img")?.getAttribute("src")).toBe("blob:test/1");
  expect(lightbox?.querySelector("img")?.getAttribute("alt")).toBe("image.png");
  act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(document.body.querySelector("[data-testid=native-cli-image-preview]")).toBeNull();
  // The same URL is not made again by drawing the message again with the same content; leaving revokes it.
  draw(message({ attachments: [{ path: kept, name: "image.png" }] }));
  await settle();
  expect(made).toHaveLength(1);
  act(() => root.render(<div />));
  expect(revoked).toEqual(["blob:test/1"]);
});

it("shows only the name of a picture the core no longer has, and a message with no pictures is as it was", async () => {
  draw(message({ attachments: [{ path: gone, name: "old.png" }] }));
  await settle();
  const bubble = host.querySelector("[data-native-role=user]")!;
  expect(bubble.querySelector("img")).toBeNull();
  expect(bubble.querySelector("[data-testid=chat-message-pictures]")?.textContent).toBe("old.png");
  draw(message({}));
  await settle();
  expect(host.querySelector("[data-testid=chat-message-pictures]")).toBeNull();
  expect(host.querySelector(".message__text")?.textContent).toBe("What colour is it?");
  // A picture sent with no words is the picture alone.
  draw(message({ text: "", attachments: [{ path: kept, name: "image.png" }] }));
  await settle();
  expect(host.querySelector("[data-testid=chat-message-picture] img")).not.toBeNull();
  expect(host.querySelector(".message__text")).toBeNull();
});
