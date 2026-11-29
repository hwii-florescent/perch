/** Text a person approves shows every character it holds: a control character or an invisible formatting one (bidi
 * overrides and isolates, zero-width marks, the BOM, tag characters) is written as `\u{XXXX}` instead of applied.
 * The same rule as the core's `crates/perch-core/src/visible_text.rs`, which refuses a Run command holding one. */
const HIDDEN = /[\p{Cc}\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFB\u{E0000}-\u{E0FFF}]/gu;

export const hasHidden = (text: string): boolean => text.search(HIDDEN) !== -1;

export const visibleText = (text: string): string =>
  text.replace(HIDDEN, (c) => `\\u{${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}}`);
