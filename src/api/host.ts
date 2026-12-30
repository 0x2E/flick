// Typed bridge between NSH TSX and the Rust macOS host (`macos/`),
// with seamless fallback to NSH Storage + realistic mock catalog on Web and headless tests.
import { host, platform, Storage } from "nsh";
import { MOCK_APPS, MOCK_FILES, styleForAppName, type AppItem, type FileItem, type FileKind } from "../data/catalog";
import { isValidHotkey } from "../lib/hotkey";

export type ThemePreference = "system" | "light" | "dark";

export interface FlickPrefs {
  /** Global shortcut in canonical NSH format ("alt+space"), or null when unset. */
  hotkey: string | null;
  theme: ThemePreference;
  /** Whether to show Flick in the macOS menu bar (hidden by default; Dock stays hidden). */
  showMenuBarIcon: boolean;
}

const DEFAULT_PREFS: FlickPrefs = {
  hotkey: null,
  theme: "system",
  showMenuBarIcon: false,
};

const STORAGE_KEY = "flick.prefs.v1";

export const HOST_CALLS = {
  prefsGet: "flick.prefs.get",
  prefsSet: "flick.prefs.set",
  appsList: "flick.apps.list",
  appsLaunch: "flick.apps.launch",
  filesSearch: "flick.files.search",
  filesOpen: "flick.files.open",
  filesReveal: "flick.files.reveal",
} as const;

export function isMacOSDesktop(): boolean {
  return platform.os === "macos";
}

export function hasNativeHost(): boolean {
  return host.available();
}

function normalizePrefs(raw: Partial<FlickPrefs> | null | undefined): FlickPrefs {
  const hotkey = isValidHotkey(raw?.hotkey) ? raw.hotkey.trim().toLowerCase() : null;
  const theme: ThemePreference =
    raw?.theme === "light" || raw?.theme === "dark" || raw?.theme === "system" ? raw.theme : "system";
  const showMenuBarIcon = raw?.showMenuBarIcon === true;
  return { hotkey, theme, showMenuBarIcon };
}

export async function loadPrefs(): Promise<FlickPrefs> {
  if (hasNativeHost()) {
    try {
      const res = await host.call<Partial<FlickPrefs>>(HOST_CALLS.prefsGet, null);
      return normalizePrefs(res);
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }
  try {
    const raw = await Storage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return normalizePrefs(JSON.parse(raw) as Partial<FlickPrefs>);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePrefs(patch: Partial<FlickPrefs>): Promise<FlickPrefs> {
  if (hasNativeHost()) {
    const res = await host.call<Partial<FlickPrefs>>(HOST_CALLS.prefsSet, patch);
    return normalizePrefs(res);
  }
  const current = await loadPrefs();
  const next = normalizePrefs({ ...current, ...patch });
  try {
    await Storage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors in restricted web contexts.
  }
  return next;
}

interface HostAppPayload {
  id: string;
  name: string;
  path: string;
  subtitle?: string;
  keywords?: string[];
  running?: boolean;
  launchCount?: number;
  lastUsedMs?: number;
}

export async function listApps(): Promise<readonly AppItem[]> {
  if (!hasNativeHost()) return MOCK_APPS;
  const res = await host.call<{ apps?: HostAppPayload[] }>(HOST_CALLS.appsList, null);
  const rows = res?.apps ?? [];
  return rows.map((row) => {
    const visual = styleForAppName(row.name);
    return {
      id: row.id || row.path,
      name: row.name,
      path: row.path,
      subtitle: row.subtitle ?? "Application",
      keywords: row.keywords ?? [],
      accentStart: visual.accentStart,
      accentEnd: visual.accentEnd,
      glyph: visual.glyph,
      running: !!row.running,
      launchCount: row.launchCount ?? 0,
      lastUsedMs: row.lastUsedMs ?? 0,
    };
  });
}

export async function launchApp(app: AppItem): Promise<void> {
  if (!hasNativeHost()) return;
  await host.call(HOST_CALLS.appsLaunch, { path: app.path, id: app.id });
}

interface HostFilePayload {
  id?: string;
  name: string;
  path: string;
  displayDir: string;
  kind?: FileKind;
  size?: string;
  modified?: string;
}

export async function searchNativeFiles(query: string, limit = 10): Promise<readonly FileItem[]> {
  if (!hasNativeHost()) return MOCK_FILES;
  const trimmed = query.trim();
  if (!trimmed) return [];
  const res = await host.call<{ files?: HostFilePayload[] }>(HOST_CALLS.filesSearch, {
    query: trimmed,
    limit,
  });
  return (res?.files ?? []).map((row) => ({
    id: row.id || row.path,
    name: row.name,
    path: row.path,
    displayDir: row.displayDir,
    kind: row.kind ?? "file",
    size: row.size ?? "",
    modified: row.modified ?? "",
  }));
}

export async function openNativeFile(file: FileItem): Promise<void> {
  if (!hasNativeHost()) return;
  await host.call(HOST_CALLS.filesOpen, { path: file.path });
}

export async function revealNativeFile(file: FileItem): Promise<void> {
  if (!hasNativeHost()) return;
  await host.call(HOST_CALLS.filesReveal, { path: file.path });
}
