// Catalog types and realistic macOS mock data for Web preview & headless NSH tests.

export interface AppItem {
  id: string;
  name: string;
  path: string;
  subtitle: string;
  keywords: readonly string[];
  accentStart: string;
  accentEnd: string;
  glyph: string;
  running?: boolean;
  launchCount?: number;
  lastUsedMs?: number;
}

export type FileKind = "md" | "pdf" | "code" | "image" | "sheet" | "folder" | "archive" | "file";

export interface FileItem {
  id: string;
  name: string;
  path: string;
  /** Parent folder formatted with ~ for compact display. */
  displayDir: string;
  kind: FileKind;
  size: string;
  modified: string;
}

const PALETTE: readonly [string, string][] = [
  ["#2B3245", "#141824"],
  ["#5E6AD2", "#2F399B"],
  ["#29A3F8", "#0E6EC7"],
  ["#F24E1E", "#A259FF"],
  ["#9B6BFF", "#5A32A3"],
  ["#36C5FF", "#147EFB"],
  ["#22D160", "#149944"],
  ["#FF5E57", "#D63031"],
  ["#8E939E", "#5A5F69"],
];

/** Deterministically derives a clean macOS squircle gradient + monogram for discovered native apps. */
export function styleForAppName(name: string): { accentStart: string; accentEnd: string; glyph: string } {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const [accentStart, accentEnd] = PALETTE[hash % PALETTE.length];
  const words = name.trim().split(/[\s\-_]+/).filter(Boolean);
  const glyph =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : name.trim().slice(0, 1).toUpperCase() || "A";
  return { accentStart, accentEnd, glyph };
}

export const MOCK_APPS: readonly AppItem[] = [
  {
    id: "/Applications/Ghostty.app",
    name: "Ghostty",
    path: "/Applications/Ghostty.app",
    subtitle: "Application",
    keywords: ["terminal", "shell", "term", "zsh", "cli"],
    accentStart: "#2B3245",
    accentEnd: "#141824",
    glyph: ">_",
    running: true,
    launchCount: 12,
  },
  {
    id: "/Applications/Arc.app",
    name: "Arc",
    path: "/Applications/Arc.app",
    subtitle: "Application",
    keywords: ["browser", "web", "chrome"],
    accentStart: "#5E6AD2",
    accentEnd: "#2F399B",
    glyph: "A",
    running: true,
    launchCount: 10,
  },
  {
    id: "/Applications/Visual Studio Code.app",
    name: "Visual Studio Code",
    path: "/Applications/Visual Studio Code.app",
    subtitle: "Application",
    keywords: ["code", "vsc", "vscode", "ide", "editor"],
    accentStart: "#29A3F8",
    accentEnd: "#0E6EC7",
    glyph: "</>",
    running: true,
    launchCount: 9,
  },
  {
    id: "/Applications/Figma.app",
    name: "Figma",
    path: "/Applications/Figma.app",
    subtitle: "Application",
    keywords: ["design", "ui", "prototype"],
    accentStart: "#F24E1E",
    accentEnd: "#A259FF",
    glyph: "F",
    running: false,
    launchCount: 4,
  },
  {
    id: "/Applications/Obsidian.app",
    name: "Obsidian",
    path: "/Applications/Obsidian.app",
    subtitle: "Application",
    keywords: ["notes", "markdown", "vault", "md"],
    accentStart: "#9B6BFF",
    accentEnd: "#5A32A3",
    glyph: "◈",
    running: true,
    launchCount: 7,
  },
  {
    id: "/System/Library/CoreServices/Finder.app",
    name: "Finder",
    path: "/System/Library/CoreServices/Finder.app",
    subtitle: "System",
    keywords: ["files", "folder", "mac"],
    accentStart: "#47B8FF",
    accentEnd: "#1677F0",
    glyph: "F",
    running: true,
  },
  {
    id: "/System/Applications/Safari.app",
    name: "Safari",
    path: "/System/Applications/Safari.app",
    subtitle: "System",
    keywords: ["browser", "web", "apple"],
    accentStart: "#36C5FF",
    accentEnd: "#147EFB",
    glyph: "S",
  },
  {
    id: "/System/Applications/Notes.app",
    name: "Notes",
    path: "/System/Applications/Notes.app",
    subtitle: "System",
    keywords: ["memo", "text", "beiwanglu"],
    accentStart: "#FFD43B",
    accentEnd: "#F0A500",
    glyph: "N",
  },
  {
    id: "/System/Applications/Calendar.app",
    name: "Calendar",
    path: "/System/Applications/Calendar.app",
    subtitle: "System",
    keywords: ["date", "schedule", "rili"],
    accentStart: "#FF5E57",
    accentEnd: "#D63031",
    glyph: "29",
  },
  {
    id: "/System/Applications/Mail.app",
    name: "Mail",
    path: "/System/Applications/Mail.app",
    subtitle: "System",
    keywords: ["email", "inbox", "youjian"],
    accentStart: "#4DA8FF",
    accentEnd: "#0066E6",
    glyph: "M",
  },
  {
    id: "/Applications/Slack.app",
    name: "Slack",
    path: "/Applications/Slack.app",
    subtitle: "Application",
    keywords: ["chat", "work", "team"],
    accentStart: "#611F69",
    accentEnd: "#4A154B",
    glyph: "#",
  },
  {
    id: "/Applications/Spotify.app",
    name: "Spotify",
    path: "/Applications/Spotify.app",
    subtitle: "Application",
    keywords: ["music", "audio", "song"],
    accentStart: "#22D160",
    accentEnd: "#149944",
    glyph: "♫",
  },
  {
    id: "/Applications/WeChat.app",
    name: "WeChat",
    path: "/Applications/WeChat.app",
    subtitle: "Application",
    keywords: ["weixin", "wx", "chat"],
    accentStart: "#2FD068",
    accentEnd: "#07C160",
    glyph: "W",
    running: true,
  },
  {
    id: "/System/Applications/System Settings.app",
    name: "System Settings",
    path: "/System/Applications/System Settings.app",
    subtitle: "System",
    keywords: ["preferences", "config", "wifi", "shezhi"],
    accentStart: "#8E939E",
    accentEnd: "#5A5F69",
    glyph: "⚙",
  },
  {
    id: "/System/Applications/Utilities/Activity Monitor.app",
    name: "Activity Monitor",
    path: "/System/Applications/Utilities/Activity Monitor.app",
    subtitle: "Utilities",
    keywords: ["cpu", "memory", "ram", "process", "am"],
    accentStart: "#242A36",
    accentEnd: "#11141B",
    glyph: "AM",
  },
];

export const MOCK_FILES: readonly FileItem[] = [
  {
    id: "/Users/me/Documents/Work/Q4-Product-Roadmap.md",
    name: "Q4-Product-Roadmap.md",
    path: "/Users/me/Documents/Work/Q4-Product-Roadmap.md",
    displayDir: "~/Documents/Work",
    kind: "md",
    size: "18 KB",
    modified: "12m ago",
  },
  {
    id: "/Users/me/Projects/flick/docs/Flick-Architecture-Spec.md",
    name: "Flick-Architecture-Spec.md",
    path: "/Users/me/Projects/flick/docs/Flick-Architecture-Spec.md",
    displayDir: "~/Projects/flick/docs",
    kind: "md",
    size: "9.4 KB",
    modified: "1h ago",
  },
  {
    id: "/Users/me/Documents/Finance/2026-Tax-Summary.pdf",
    name: "2026-Tax-Summary.pdf",
    path: "/Users/me/Documents/Finance/2026-Tax-Summary.pdf",
    displayDir: "~/Documents/Finance",
    kind: "pdf",
    size: "1.2 MB",
    modified: "Yesterday",
  },
  {
    id: "/Users/me/Downloads/Q4-Revenue-Report.pdf",
    name: "Q4-Revenue-Report.pdf",
    path: "/Users/me/Downloads/Q4-Revenue-Report.pdf",
    displayDir: "~/Downloads",
    kind: "pdf",
    size: "3.8 MB",
    modified: "2d ago",
  },
  {
    id: "/Users/me/Projects/flick/App.tsx",
    name: "App.tsx",
    path: "/Users/me/Projects/flick/App.tsx",
    displayDir: "~/Projects/flick",
    kind: "code",
    size: "11 KB",
    modified: "Just now",
  },
  {
    id: "/Users/me/Projects/flick/macos/src/main.rs",
    name: "main.rs",
    path: "/Users/me/Projects/flick/macos/src/main.rs",
    displayDir: "~/Projects/flick/macos/src",
    kind: "code",
    size: "6.2 KB",
    modified: "3h ago",
  },
  {
    id: "/Users/me/Documents/Finance/2026-Budget.xlsx",
    name: "2026-Budget.xlsx",
    path: "/Users/me/Documents/Finance/2026-Budget.xlsx",
    displayDir: "~/Documents/Finance",
    kind: "sheet",
    size: "245 KB",
    modified: "3d ago",
  },
  {
    id: "/Users/me/Desktop/Flick-Icon-Draft.png",
    name: "Flick-Icon-Draft.png",
    path: "/Users/me/Desktop/Flick-Icon-Draft.png",
    displayDir: "~/Desktop",
    kind: "image",
    size: "312 KB",
    modified: "4h ago",
  },
  {
    id: "/Users/me/Documents/Notes/Meeting-Notes-Weekly.md",
    name: "Meeting-Notes-Weekly.md",
    path: "/Users/me/Documents/Notes/Meeting-Notes-Weekly.md",
    displayDir: "~/Documents/Notes",
    kind: "md",
    size: "14 KB",
    modified: "Yesterday",
  },
  {
    id: "/Users/me/Projects",
    name: "Projects",
    path: "/Users/me/Projects",
    displayDir: "~",
    kind: "folder",
    size: "12 items",
    modified: "Today",
  },
  {
    id: "/Users/me/Downloads/Flick-v0.1.0-arm64.dmg",
    name: "Flick-v0.1.0-arm64.dmg",
    path: "/Users/me/Downloads/Flick-v0.1.0-arm64.dmg",
    displayDir: "~/Downloads",
    kind: "archive",
    size: "8.1 MB",
    modified: "1w ago",
  },
];
