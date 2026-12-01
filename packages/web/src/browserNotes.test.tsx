// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { BrowserNote, ServerMessage } from "@perch/shared";
import type { BrowserNotesProps } from "@perch/sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sent: Record<string, unknown>[] = [];
const handlers: Array<(message: ServerMessage) => void> = [];
const fake = {
  connected: true,
  send: (message: Record<string, unknown>) => void sent.push(message),
  onMessage: (handler: (message: ServerMessage) => void) => { handlers.push(handler); return () => {}; },
  onConnectionChange: () => () => {},
};
vi.mock("./ws", () => ({ socket: fake }));
const bridge = vi.hoisted(() => ({ askAgent: vi.fn(), available: true }));
vi.mock("./contextBridge", () => ({ askAgent: bridge.askAgent, contextBridgeAvailable: () => bridge.available }));
vi.mock("@perch/sdk", async () => ({ cn: (await import("./lib/cn")).cn, ghostButton: "" }));
const { deleteNotes, listNotes, loadPictures, notesWorkspace, reloadPictures, saveNote, sendNotes, shareNotes, useBrowserNotes } = await import("./browserNotes");
const { default: BrowserNotes } = await import("./stock-ui/browser-notes/main");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = "w\n\0browser\nhttp://localhost:3000/";
const emit = (message: unknown) => { for (const handler of handlers) handler(message as ServerMessage); };
const last = () => sent.at(-1) as { type: string; requestId: string } & Record<string, unknown>;
function note(id: string, pageId = "p1234abcd", more: Partial<BrowserNote> = {}): BrowserNote {
  return {
    id, workspaceId: "w", pageId, url: "http://localhost:3000/", title: "Settings", origin: "http://localhost:3000",
    element: { tag: "button", role: "button", name: "Save", selector: "#save", text: "Save", html: "", styles: {}, attributes: {}, box: [0, 0, 80, 20], secret: false },
    comment: "", intent: "fix", strokes: [], hints: [], hasPicture: true, hasDrawing: false, shared: false, sent: false, createdAt: 1, updatedAt: 1, ...more,
  };
}

beforeEach(() => {
  sent.length = 0;
  bridge.askAgent.mockClear();
  emit({ type: "server.info", capabilities: ["browser.notes.v1", "context.bridge.browser.v1"] });
  useBrowserNotes.setState({ notes: {}, pages: {}, pictures: {}, errors: {} });
});

it("asks the core only with its capability, keeps each page's notes, and shows a refusal as the notes' own error", () => {
  emit({ type: "server.info", capabilities: [] });
  listNotes("w", KEY);
  expect(sent).toEqual([]);
  expect(useBrowserNotes.getState().errors.w).toMatch(/update it/);
  emit({ type: "server.info", capabilities: ["browser.notes.v1"] });

  listNotes("w", KEY);
  expect(last()).toMatchObject({ type: "browser.notes.list", workspaceId: "w", pageKey: KEY });
  emit({ type: "browser.notes.result", requestId: last().requestId, workspaceId: "w", pageId: "p1234abcd", notes: [note("a"), note("b")] });
  expect(useBrowserNotes.getState().pages[KEY]).toBe("p1234abcd");
  expect(useBrowserNotes.getState().notes.w!.map((each) => each.id)).toEqual(["a", "b"]);
  expect(useBrowserNotes.getState().errors.w).toBe("");

  // Share and delete answer with the whole workspace's notes.
  shareNotes("w", ["a"], true);
  expect(last()).toMatchObject({ type: "browser.notes.share", noteIds: ["a"], shared: true });
  emit({ type: "browser.notes.result", requestId: last().requestId, workspaceId: "w", notes: [note("a", "p1234abcd", { shared: true }), note("c", "p00000000")] });
  expect(useBrowserNotes.getState().notes.w!.map((each) => [each.id, each.shared])).toEqual([["a", true], ["c", false]]);

  deleteNotes("w", ["c"]);
  emit({ type: "error", requestId: last().requestId, code: "browser_notes_failed", message: "Could not delete the notes: busy" });
  expect(useBrowserNotes.getState().errors.w).toBe("Could not delete the notes: busy");
  // A late or unknown answer changes nothing.
  emit({ type: "browser.notes.result", requestId: "gone", workspaceId: "w", notes: [] });
  expect(useBrowserNotes.getState().notes.w).toHaveLength(2);
});

it("loads pictures once, asks again after a save (the core redraws), and saves only the person's part", () => {
  loadPictures("w", "a");
  expect(last()).toMatchObject({ type: "browser.notes.picture", noteId: "a" });
  emit({ type: "browser.notes.picture.result", requestId: last().requestId, noteId: "a", picture: "AAAA" });
  expect(useBrowserNotes.getState().pictures.a).toEqual({ picture: "data:image/png;base64,AAAA", drawing: null });
  loadPictures("w", "a");
  expect(sent).toHaveLength(1);

  saveNote("w", KEY, { id: "a", comment: "too tight", intent: "change", strokes: [{ tool: "box", points: [[0, 0], [1, 1]] }] });
  const save = last();
  expect(save).toEqual({ type: "browser.notes.save", requestId: save.requestId, workspaceId: "w", pageKey: KEY, id: "a", comment: "too tight", intent: "change", strokes: [{ tool: "box", points: [[0, 0], [1, 1]] }] });
  // Until the core has drawn the strokes, the old copy stays; asking sooner could get the old drawing again.
  expect(useBrowserNotes.getState().pictures.a).toBeDefined();
  expect(sent).toHaveLength(2);
  emit({ type: "browser.notes.result", requestId: save.requestId, workspaceId: "w", pageId: "p1234abcd", notes: [note("a")] });
  expect(useBrowserNotes.getState().pictures.a).toBeUndefined();
  expect(last()).toMatchObject({ type: "browser.notes.picture", noteId: "a" });
});

it("a picture request already on its way is not asked again, and only a note's latest request counts", () => {
  loadPictures("w", "z");
  const first = last();
  loadPictures("w", "z");
  expect(last()).toBe(first);
  // Ask agent asks afresh: the earlier answer, perhaps of an older drawing, is not taken.
  reloadPictures("w", ["z"]);
  const second = last();
  expect(second.requestId).not.toBe(first.requestId);
  emit({ type: "browser.notes.picture.result", requestId: first.requestId, noteId: "z", picture: "OLD" });
  expect(useBrowserNotes.getState().pictures.z).toBeUndefined();
  emit({ type: "browser.notes.picture.result", requestId: second.requestId, noteId: "z", picture: "NEW" });
  expect(useBrowserNotes.getState().pictures.z?.picture).toBe("data:image/png;base64,NEW");
});

it("opens Ask agent on one page's notes only, and only where Context Bridge takes them", () => {
  useBrowserNotes.setState({ notes: { w: [note("a"), note("b"), note("c", "p00000000")] } });
  sendNotes("w", ["a", "c"]);
  expect(bridge.askAgent).not.toHaveBeenCalled();
  expect(useBrowserNotes.getState().errors.w).toMatch(/one page/);
  sendNotes("w", ["b", "a"]);
  expect(bridge.askAgent).toHaveBeenCalledWith("w", { kind: "browser", pageId: "p1234abcd", noteIds: ["a", "b"] });
  bridge.available = false;
  sendNotes("w", ["a"]);
  expect(bridge.askAgent).toHaveBeenCalledTimes(1);
  bridge.available = true;
  expect(notesWorkspace(KEY)).toBe("w");
  expect(notesWorkspace("drawer\nd1")).toBeNull();
});

let host: HTMLDivElement, root: Root;
const actions = () => ({ loadPictures: vi.fn(), save: vi.fn(), delete: vi.fn(), share: vi.fn(), send: vi.fn(), pick: null, close: vi.fn() }) satisfies BrowserNotesProps["actions"];
const button = (label: string) => [...host.querySelectorAll("button")].find((item) => item.textContent === label) as HTMLButtonElement;
async function show(props: Partial<BrowserNotesProps> & { actions: BrowserNotesProps["actions"] }) {
  await act(async () => root.render(<BrowserNotes notes={[note("a", undefined, { comment: "label cut off" }), note("b")]} picking={false} picked={null} pictures={{}} error="" {...props} />));
}
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("the tray shares or sends the chosen notes (or all), and never sends by itself", async () => {
  const act1 = actions();
  await show({ actions: act1 });
  expect(host.textContent).toContain("Notes on this page (2)");
  expect(host.textContent).toContain("Pick elements in Design mode in the desktop app");
  await act(async () => button("Ask agent about all…").click());
  expect(act1.send).toHaveBeenCalledWith(["a", "b"]);
  const box = host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!;
  await act(async () => box.click());
  await act(async () => button("Share with agents in this workspace").click());
  expect(act1.share).toHaveBeenCalledWith(["b"], true);
  await act(async () => button("Ask agent about chosen…").click());
  expect(act1.send).toHaveBeenLastCalledWith(["b"]);
  await act(async () => button("Delete").click());
  expect(act1.delete).toHaveBeenCalledWith(["b"]);
  expect(act1.save).not.toHaveBeenCalled();
});

it("a picked note opens for its comment; B boxes the element, Undo takes a stroke back, and leaving keeps the writing", async () => {
  const act2 = actions();
  await show({ actions: act2, picked: "b", pictures: { b: { picture: "data:image/png;base64,AAAA", drawing: null } } });
  const editor = host.querySelector('textarea[aria-label="Note"]') as HTMLTextAreaElement;
  expect(editor).not.toBeNull();
  expect(act2.loadPictures).not.toHaveBeenCalled();
  await act(async () => { host.querySelector('[role="toolbar"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true })); });
  await act(async () => { host.querySelector('[role="toolbar"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true })); });
  expect(host.querySelectorAll("svg rect")).toHaveLength(2);
  await act(async () => button("Undo").click());
  expect(host.querySelectorAll("svg rect")).toHaveLength(1);
  // B typed into the note is text, not a box.
  await act(async () => { editor.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true })); });
  expect(host.querySelectorAll("svg rect")).toHaveLength(1);
  await act(async () => button("Question").click());
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(editor, "Why is this disabled?");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Save").click());
  expect(act2.save).toHaveBeenCalledWith({ id: "b", comment: "Why is this disabled?", intent: "question", strokes: [{ tool: "box", points: [[0.02, 0.02], [0.98, 0.98]] }] });
  expect(host.querySelector('textarea[aria-label="Note"]')).toBeNull();

  // A note shown without its pictures asks for them.
  await act(async () => [...host.querySelectorAll("button")].find((item) => item.textContent?.includes("label cut off"))!.click());
  expect(act2.loadPictures).toHaveBeenCalledWith("a");
  await act(async () => button("Done").click());
  expect(act2.save).toHaveBeenCalledTimes(1);
});

it("a drawing stays within what the core keeps: 100 strokes, 1000 points in a pen line", async () => {
  const act3 = actions();
  await show({ actions: act3, notes: [note("a"), note("c")], picked: "c", pictures: { c: { picture: "data:image/png;base64,AAAA", drawing: null } } });
  const toolbar = host.querySelector('[role="toolbar"]')!;
  await act(async () => { for (let i = 0; i < 101; i++) toolbar.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true })); });
  expect(host.querySelectorAll("svg rect")).toHaveLength(100);
  expect(button("Box element").disabled).toBe(true);
  await act(async () => button("Undo").click());
  await act(async () => button("Pen").click());
  const area = host.querySelector(".cursor-crosshair")!;
  await act(async () => {
    area.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    for (let i = 0; i < 1200; i++) area.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    area.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
  });
  await act(async () => button("Save").click());
  const strokes = act3.save.mock.calls[0]![0].strokes;
  expect(strokes).toHaveLength(100);
  expect(strokes[99].points).toHaveLength(1000);
});

it("writing whose save did not land reopens with its note", async () => {
  const act5 = actions();
  await show({ actions: act5, notes: [note("g")], picked: "g" });
  const editor = host.querySelector('textarea[aria-label="Note"]') as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(editor, "unsaved words");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Save").click());
  expect(act5.save).toHaveBeenCalledTimes(1);
  // The core refused it (or the connection dropped): the note is as it was, and opening it shows the words still.
  await act(async () => (host.querySelector('ul[aria-label="Notes"] button') as HTMLButtonElement).click());
  expect((host.querySelector('textarea[aria-label="Note"]') as HTMLTextAreaElement).value).toBe("unsaved words");
  // Once the note holds them they are its own: nothing more to save.
  await show({ actions: act5, notes: [note("g", undefined, { comment: "unsaved words" })] });
  await act(async () => button("Done").click());
  expect(act5.save).toHaveBeenCalledTimes(1);
});

it("an edit in another window while a note is open is not saved over", async () => {
  const act6 = actions();
  await show({ actions: act6, notes: [note("h", undefined, { comment: "x" })], picked: "h" });
  await show({ actions: act6, notes: [note("h", undefined, { comment: "y" })] });
  expect(button("Done")).toBeTruthy();
  await act(async () => button("Done").click());
  expect(act6.save).not.toHaveBeenCalled();
});

it("leaving a note any way keeps its writing, a pick opens once, and Stop picking stops", async () => {
  const act4 = { ...actions(), pick: vi.fn() };
  const notes = [note("d"), note("e")];
  await show({ actions: act4, notes, picked: "d" });
  const editor = host.querySelector('textarea[aria-label="Note"]') as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(editor, "half a thought");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // A new pick opens its own note; the first one's writing is kept, not lost.
  await show({ actions: act4, notes, picked: "e" });
  expect(act4.save).toHaveBeenCalledWith({ id: "d", comment: "half a thought", intent: "fix", strokes: [] });
  expect(act4.save).toHaveBeenCalledTimes(1);
  expect(host.querySelector('textarea[aria-label="Note"]')).not.toBeNull();
  // The tray shown again (another tab and back) does not reopen a pick it already opened.
  await act(async () => root.unmount());
  root = createRoot(host);
  await show({ actions: act4, notes, picked: "e", picking: true });
  expect(host.querySelector('textarea[aria-label="Note"]')).toBeNull();
  expect(act4.save).toHaveBeenCalledTimes(1);
  await act(async () => button("Stop picking").click());
  expect(act4.pick).toHaveBeenCalledWith(false);
});
