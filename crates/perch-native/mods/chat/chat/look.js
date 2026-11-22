// look.ts of Perch's stock screen "stock:chat", exported by scripts/export-stock-ui.mjs. A copy is yours to edit.
//! The chat's look (part of `stock:chat`): class names for its list, messages and composer. Perch applies the saved
//! chat font scale (`--chat-font-scale`) itself.
import { cn } from "@perch/sdk";
/** Chat chrome for `chat.tsx`: the list, the scroll pill, the message shell, the
 * worked-for summary, the error line and the composer shell. What stays in chat.css is `.chat` and the markdown
 * descendants (`.message__markdown *`, from `dangerouslySetInnerHTML`). */
export const CHAT_LIST_CONTAINER = "relative flex min-h-0 flex-1 flex-col";
export const CHAT_LIST = "min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-2";
/** One centred reading column (Claude desktop, Orca), shared by the transcript and the composer. */
export const CHAT_COLUMN = "mx-auto flex w-full max-w-[46rem] flex-col";
export const SCROLL_PILL = "absolute right-4 bottom-3 z-5 flex cursor-pointer items-center gap-[0.4rem] rounded-ui [border:none] bg-accent px-3 py-[0.35rem] text-[0.8rem] font-semibold text-panel-bg [font-family:inherit] [box-shadow:0_4px_14px_rgba(0,0,0,0.35)] hover:[filter:brightness(1.08)]";
// `--chat-font-scale` is the person's chat text size (chatFont.ts).
const MESSAGE = "group relative max-w-[85%] text-[calc(0.95rem*var(--chat-font-scale,1))] leading-[1.6] [word-break:break-word]";
const MESSAGE_USER = "self-end whitespace-pre-wrap rounded-soft bg-surface-1 px-3.5 py-2 text-fg";
// Assistant text is full width, unboxed and at full contrast: it is what you came to read.
const MESSAGE_ASSISTANT = "max-w-full self-stretch p-0 text-fg [background:none] [border:none]";
/** `message` and `message--<role>` stay as hooks (e2e, harness). */
export const messageClass = (role, extra) => cn("message", `message--${role}`, MESSAGE, role === "user" ? MESSAGE_USER : MESSAGE_ASSISTANT, extra);
export const MESSAGE_ERROR = "mt-[0.35rem] text-red";
/** The Copy button appears on hover or keyboard focus of its message (`message` has `group`); a person's
 * bubble puts it to the left, the assistant's full-width text puts it underneath. */
const MESSAGE_COPY = "opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100";
export const MESSAGE_COPY_USER = `absolute top-1.5 -left-8 ${MESSAGE_COPY}`;
export const MESSAGE_COPY_ASSISTANT = `mt-1 ${MESSAGE_COPY}`;
export const MESSAGE_MARKDOWN = "whitespace-normal";
/** A link in an assistant message that names an existing file in the workspace: a pill that opens it. */
export const MESSAGE_FILE_LINK = "cursor-pointer rounded-ui bg-surface-1 px-1 font-mono text-[0.9em] text-fg no-underline hover:text-accent";
/** A quiet disclosure line: no box, a drawn chevron (as `Chevron`) before the label, a hover fill. */
export const WORKED_FOR = "text-[0.83rem] text-subtext-0 " +
    "[&>summary]:flex [&>summary]:cursor-pointer [&>summary]:list-none [&>summary]:items-center [&>summary]:gap-[0.4rem] [&>summary]:rounded-ui [&>summary]:px-[0.4rem] [&>summary]:py-[0.25rem] [&>summary]:select-none [&>summary:hover]:bg-surface-1 [&>summary:hover]:text-fg " +
    "[&>summary]:before:inline-block [&>summary]:before:size-[0.4rem] [&>summary]:before:shrink-0 [&>summary]:before:[border-right:1.3px_solid_currentColor] [&>summary]:before:[border-bottom:1.3px_solid_currentColor] [&>summary]:before:[transform:rotate(-45deg)] [&>summary]:before:content-[''] [&>summary]:before:[transition:transform_0.15s_ease] " +
    "[&[open]>summary]:before:[transform:rotate(45deg)] " +
    "[&_pre]:m-[0.2rem_0_0.3rem_1.2rem] [&_pre]:max-h-72 [&_pre]:overflow-auto [&_pre]:rounded-ui [&_pre]:bg-surface-0 [&_pre]:p-2 [&_pre]:text-[0.78rem] [&_pre]:text-fg";
/** One quiet row of the transcript (a sender, a receipt, a command that ran): 13 px on a 24 px line, muted until
 * hovered (DECISIONS 2026-11-21, chat redesign). */
export const ROW = "flex min-h-6 min-w-0 items-center gap-2 rounded-ui px-1.5 text-[13px] text-subtext-0";
/** `NativeCliChat`'s composer textarea: borderless, inherits the font, marks keyboard focus inside its box. */
export const NATIVE_TEXTAREA = "box-border max-h-[30vh] min-h-[2.5rem] w-full resize-none overflow-y-auto rounded-soft bg-transparent px-4 pt-3 pb-1 text-inherit [border:0] [font:inherit] focus:outline-none";
/** The composer's one round button: Send / Queue (accent) or Stop (neutral), in the same place. */
export const SEND_BUTTON = "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full [border:0] disabled:cursor-not-allowed disabled:opacity-40 ";
export const SEND_BUTTON_GO = SEND_BUTTON + "bg-accent text-panel-bg";
export const SEND_BUTTON_STOP = SEND_BUTTON + "bg-surface-1 text-fg";
/** The composer is one rounded, borderless card in the column (ChatGPT, Claude): it stands out by its fill, and focus
 * lifts the fill one step instead of drawing an outline (DECISIONS 2026-11-08). */
export const CHAT_INPUT = "flex flex-col rounded-[1.5rem] bg-surface-0 [transition:background_0.15s_ease] focus-within:bg-surface-1";
