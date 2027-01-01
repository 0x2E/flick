// Global shortcut recording, validation, and macOS display formatting.
// Canonical format matches NSH GlobalShortcut / keymap syntax: e.g. "alt+space", "ctrl+space", "cmd+shift+k".
import type { KeyEvent } from "nsh";

export interface HotkeyPreset {
  shortcut: string;
  label: string;
  note: string;
}

export const HOTKEY_PRESETS: readonly HotkeyPreset[] = [
  { shortcut: "alt+space", label: "⌥ Space", note: "Recommended" },
  { shortcut: "ctrl+space", label: "⌃ Space", note: "Compact" },
  { shortcut: "alt+k", label: "⌥ K", note: "Single hand" },
  { shortcut: "cmd+space", label: "⌘ Space", note: "Requires disabling Spotlight" },
];

const RESERVED_SHORTCUTS = new Set([
  "cmd+q",
  "cmd+h",
  "cmd+m",
  "cmd+w",
  "cmd+tab",
  "ctrl+cmd+f",
]);

const MODIFIER_KEYS = new Set([
  "Shift",
  "ShiftLeft",
  "ShiftRight",
  "Control",
  "ControlLeft",
  "ControlRight",
  "Alt",
  "AltLeft",
  "AltRight",
  "Meta",
  "MetaLeft",
  "MetaRight",
  "Super",
  "OS",
  "CapsLock",
]);

const CODE_TO_KEY: Record<string, string> = {
  Space: "space",
  Enter: "enter",
  Tab: "tab",
  Backquote: "`",
  Minus: "minus",
  Equal: "plus",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
};

function keyFromEvent(e: KeyEvent): string | null {
  if (MODIFIER_KEYS.has(e.key) || MODIFIER_KEYS.has(e.code)) return null;

  // Prefer physical `code` so macOS Option+key dead/symbol characters (e.g. Option+K -> "˚")
  // still normalize cleanly to "k".
  if (e.code) {
    if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(e.code)) return e.code.slice(5);
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) return e.code.toLowerCase();
    if (e.code in CODE_TO_KEY) return CODE_TO_KEY[e.code];
  }

  const raw = e.key;
  if (!raw || raw === "Unidentified") return null;
  if (raw === " ") return "space";
  if (raw === "Escape") return "escape";
  if (raw === "Enter") return "enter";
  if (raw === "Tab") return "tab";
  if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(raw)) return raw.toLowerCase();
  if (/^[a-zA-Z0-9]$/.test(raw)) return raw.toLowerCase();
  if (raw === "-") return "minus";
  if (raw === "=" || raw === "+") return "plus";
  if ("/[]\\;',.`".includes(raw)) return raw;
  return null;
}

export type CaptureResult =
  | { kind: "cancel" }
  | { kind: "ignore" }
  | { kind: "error"; message: string }
  | { kind: "ok"; shortcut: string };

/** Converts a live keydown event during hotkey recording into a validated NSH shortcut string. */
export function captureHotkeyFromEvent(e: KeyEvent): CaptureResult {
  if (e.repeat || e.isComposing) return { kind: "ignore" };
  if (e.key === "Escape" || e.code === "Escape") return { kind: "cancel" };

  const key = keyFromEvent(e);
  if (!key) return { kind: "ignore" };

  const parts: string[] = [];
  if (e.modifiers.control) parts.push("ctrl");
  if (e.modifiers.alt) parts.push("alt");
  if (e.modifiers.shift) parts.push("shift");
  if (e.modifiers.platform) parts.push("cmd");

  const hasPrimaryModifier = e.modifiers.control || e.modifiers.alt || e.modifiers.platform;
  const isFunctionKey = /^f([1-9]|1[0-9]|2[0-4])$/.test(key);
  if (!hasPrimaryModifier && !isFunctionKey) {
    return { kind: "error", message: "Include ⌘, ⌥, or ⌃ with a key (or use F1–F12)." };
  }

  parts.push(key);
  const shortcut = parts.join("+");
  if (RESERVED_SHORTCUTS.has(shortcut)) {
    return { kind: "error", message: `${formatHotkey(shortcut)} is reserved by macOS.` };
  }

  return { kind: "ok", shortcut };
}

/** Validates a persisted or user-supplied canonical shortcut string. */
export function isValidHotkey(shortcut: string | null | undefined): shortcut is string {
  if (!shortcut || typeof shortcut !== "string") return false;
  const trimmed = shortcut.trim().toLowerCase();
  if (!trimmed || RESERVED_SHORTCUTS.has(trimmed)) return false;
  const parts = trimmed.split("+").filter(Boolean);
  if (parts.length === 0) return false;
  const key = parts[parts.length - 1];
  const mods = parts.slice(0, -1);
  const validMods = mods.every((m) => m === "ctrl" || m === "alt" || m === "shift" || m === "cmd" || m === "mod");
  if (!validMods) return false;
  const isFn = /^f([1-9]|1[0-9]|2[0-4])$/.test(key);
  const hasPrimary = mods.some((m) => m === "ctrl" || m === "alt" || m === "cmd" || m === "mod");
  return hasPrimary || isFn;
}

const KEY_LABELS: Record<string, string> = {
  space: "Space",
  enter: "↵",
  tab: "⇥",
  plus: "=",
  minus: "-",
};

/** Formats a canonical shortcut ("alt+space") as clean macOS glyphs ("⌥ Space"). */
export function formatHotkey(shortcut: string | null | undefined): string {
  if (!shortcut) return "Not set";
  const parts = shortcut.toLowerCase().split("+").filter(Boolean);
  if (parts.length === 0) return "Not set";

  const mods = new Set(parts.slice(0, -1));
  const key = parts[parts.length - 1];
  const out: string[] = [];
  if (mods.has("ctrl")) out.push("⌃");
  if (mods.has("alt")) out.push("⌥");
  if (mods.has("shift")) out.push("⇧");
  if (mods.has("cmd") || mods.has("mod")) out.push("⌘");

  const keyLabel = KEY_LABELS[key] ?? (/^f\d+$/.test(key) ? key.toUpperCase() : key.length === 1 ? key.toUpperCase() : key);
  out.push(keyLabel);
  return out.join(" ");
}
