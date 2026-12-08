//! Design mode's notes in the web app (docs/CONTEXT-BRIDGE.md). The core keeps them (`server/browser_notes.rs`, capability
//! `browser.notes.v1`); this asks for a page's notes and their pictures, saves, deletes and shares them, and opens Ask
//! agent on chosen ones. The web has no picker: notes are made by pointing at elements in the desktop app's window, and
//! listed, edited, shared and sent here as there. A page is its browser tab's key (`fileTabKey`), as the window keys it.
import { create } from "zustand";
import type { BrowserNote, BrowserNoteStroke, ClientMessage, ServerMessage } from "@perch/shared";
import { askAgent, contextBridgeAvailable } from "./contextBridge";
import { newId } from "./ids";
import { registerSurfaceRequest, retireSurfaceRequest } from "./requestOwnership";
import { socket } from "./ws";

const CAPABILITY = "browser.notes.v1";
const BRIDGE = "context.bridge.browser.v1";
const TIMEOUT_MS = 10_000;

type Pictures = { picture: string | null; drawing: string | null };
type State = {
  /** Each workspace's notes, as the core last answered. */
  notes: Record<string, BrowserNote[]>;
  /** A page key's page id (the core names it in its answer to a list). */
  pages: Record<string, string>;
  pictures: Record<string, Pictures>;
  /** Why the last request about a workspace's notes failed. */
  errors: Record<string, string>;
};
export const useBrowserNotes = create<State>(() => ({ notes: {}, pages: {}, pictures: {}, errors: {} }));

let capabilities: string[] = [];
const pending = new Map<string, { workspaceId: string; pageKey?: string; timer: ReturnType<typeof setTimeout> }>();

function finish(requestId: string) {
  const item = pending.get(requestId);
  if (!item) return null;
  pending.delete(requestId);
  clearTimeout(item.timer);
  retireSurfaceRequest(requestId);
  return item;
}
const failed = (workspaceId: string, message: string) => useBrowserNotes.setState((state) => ({ errors: { ...state.errors, [workspaceId]: message } }));

socket.onMessage((message: ServerMessage) => {
  if (message.type === "server.info") capabilities = message.capabilities ?? [];
  else if (message.type === "browser.notes.result") {
    const item = finish(message.requestId);
    const noteId = redrawn.get(message.requestId);
    redrawn.delete(message.requestId);
    if (!item) return;
    const shown = noteId !== undefined && useBrowserNotes.getState().pictures[noteId] !== undefined;
    if (noteId) useBrowserNotes.setState((state) => ({ pictures: Object.fromEntries(Object.entries(state.pictures).filter(([id]) => id !== noteId)) }));
    if (shown) loadPictures(message.workspaceId, noteId!, true);
    useBrowserNotes.setState((state) => {
      const pages = item.pageKey && message.pageId ? { ...state.pages, [item.pageKey]: message.pageId } : state.pages;
      // A page's answer replaces that page's notes; a workspace's answer replaces them all.
      const kept = message.pageId ? (state.notes[message.workspaceId] ?? []).filter((note) => note.pageId !== message.pageId) : [];
      return { pages, notes: { ...state.notes, [message.workspaceId]: [...kept, ...message.notes] }, errors: { ...state.errors, [message.workspaceId]: "" } };
    });
  } else if (message.type === "browser.notes.picture.result") {
    // Only the note's latest request counts: an earlier one's late answer can be of an older drawing.
    if (!finish(message.requestId) || asked.get(message.noteId) !== message.requestId) return;
    const src = (base64?: string) => (base64 ? `data:image/png;base64,${base64}` : null);
    useBrowserNotes.setState((state) => ({ pictures: { ...state.pictures, [message.noteId]: { picture: src(message.picture), drawing: src(message.drawing) } } }));
  } else if (message.type === "error" && message.requestId) {
    redrawn.delete(message.requestId);
    const item = finish(message.requestId);
    if (item) failed(item.workspaceId, message.message);
  }
});
socket.onConnectionChange((connected) => {
  if (connected) return;
  for (const [id, item] of [...pending]) { finish(id); failed(item.workspaceId, "Connection lost. Reopen the notes when connected."); }
});

/** The workspace of a browser tab's page key (`<workspace id>\n\0browser\n<url>`), or null: the drawer's page has no
 * notes on the web. */
export const notesWorkspace = (pageKey: string) => (/^([^\n]+)\n\0browser\n/.exec(pageKey)?.[1] ?? null);

type Request = Extract<ClientMessage, { type: `browser.notes.${string}` }>;
function ask(workspaceId: string, request: Request, pageKey?: string) {
  if (!capabilities.includes(CAPABILITY)) return failed(workspaceId, "This Perch keeps no browser notes: update it.");
  if (!socket.connected) return failed(workspaceId, "Reconnect before changing notes.");
  const timer = setTimeout(() => { if (finish(request.requestId)) failed(workspaceId, "Perch did not answer. Try again."); }, TIMEOUT_MS);
  pending.set(request.requestId, { workspaceId, pageKey, timer });
  // Its refusal is this module's to show, never a chat error.
  registerSurfaceRequest(request.requestId);
  socket.send(request);
}

export const listNotes = (workspaceId: string, pageKey: string) =>
  ask(workspaceId, { type: "browser.notes.list", requestId: newId(), workspaceId, pageKey }, pageKey);

/** Saves whose note's pictures the core draws again (request id to note id): once it answers, the copies here are stale. */
const redrawn = new Map<string, string>();

/** Keeps the person's part of a note; the core draws its strokes on the picture, so the pictures are asked for again
 * once it has (asking sooner could get the old drawing). */
export function saveNote(workspaceId: string, pageKey: string, note: { id: string; comment: string; intent: BrowserNote["intent"]; strokes: BrowserNoteStroke[] }) {
  const requestId = newId();
  redrawn.set(requestId, note.id);
  ask(workspaceId, { type: "browser.notes.save", requestId, workspaceId, pageKey, id: note.id, comment: note.comment, intent: note.intent, strokes: note.strokes }, pageKey);
}

export const deleteNotes = (workspaceId: string, noteIds: string[]) =>
  ask(workspaceId, { type: "browser.notes.delete", requestId: newId(), workspaceId, noteIds });

export const shareNotes = (workspaceId: string, noteIds: string[], shared: boolean) =>
  ask(workspaceId, { type: "browser.notes.share", requestId: newId(), workspaceId, noteIds, shared });

/** Each note's latest picture request. */
const asked = new Map<string, string>();

/** A note's pictures unless here or on their way; `afresh` asks again whatever is here or asked (a copy may be old). */
export function loadPictures(workspaceId: string, noteId: string, afresh = false) {
  if (!afresh && (useBrowserNotes.getState().pictures[noteId] || pending.has(asked.get(noteId) ?? ""))) return;
  const requestId = newId();
  asked.set(noteId, requestId);
  ask(workspaceId, { type: "browser.notes.picture", requestId, workspaceId, noteId });
}

/** Asks for notes' pictures afresh: Ask agent shows what the core has now, not a copy from before an edit elsewhere. */
export function reloadPictures(workspaceId: string, noteIds: string[]) {
  useBrowserNotes.setState((state) => ({ pictures: Object.fromEntries(Object.entries(state.pictures).filter(([id]) => !noteIds.includes(id))) }));
  for (const id of noteIds) loadPictures(workspaceId, id, true);
}

/** Ask agent about these notes: Context Bridge's dialog, whose Send is the only way they reach an agent. */
export function sendNotes(workspaceId: string, noteIds: string[]) {
  const notes = (useBrowserNotes.getState().notes[workspaceId] ?? []).filter((note) => noteIds.includes(note.id));
  const pageIds = new Set(notes.map((note) => note.pageId));
  if (!notes.length || pageIds.size !== 1) return failed(workspaceId, "Choose notes of one page to send.");
  if (!capabilities.includes(BRIDGE) || !contextBridgeAvailable(workspaceId)) return failed(workspaceId, "This Perch cannot send notes to an agent: copy them from the desktop app.");
  askAgent(workspaceId, { kind: "browser", pageId: [...pageIds][0]!, noteIds: notes.map((note) => note.id) });
}
