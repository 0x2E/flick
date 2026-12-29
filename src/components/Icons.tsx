// Crisp Canvas-drawn vector icons & macOS-style squircle badges for Flick.
// Zero external image assets required; adapts natively to light & dark theme tokens.
import { Canvas, Path2D, token, type Tokens } from "nsh";
import type { AppItem, FileKind } from "../data/catalog";

const PATHS = {
  search:
    "M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  close:
    "M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z",
  calc:
    "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 2v4h10V4H7zm1 7h2v2H8v-2zm3 0h2v2h-2v-2zm3 0h2v2h-2v-2zm-6 3h2v2H8v-2zm3 0h2v2h-2v-2zm3 0h2v5h-2v-5zm-6 3h2v2H8v-2zm3 0h2v2h-2v-2z",
  folder:
    "M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z",
  settings:
    "M19.14 12.94c.04-.31.06-.63.06-.94 0-.31-.02-.63-.06-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z",
  keyboard:
    "M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z",
  flick:
    "M13.5 2L5 13.2h5.8L9.5 22 19 10.6h-5.8L13.5 2z",
  check:
    "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
} as const;

export type GlyphName = keyof typeof PATHS;

export type GlyphTone = Extract<
  keyof Tokens,
  "foreground" | "muted-foreground" | "primary" | "primary-foreground" | "accent-foreground" | "success" | "destructive"
>;

export function Glyph(props: { name: GlyphName; size?: number; tone?: GlyphTone }) {
  const size = () => props.size ?? 16;
  const tone = () => props.tone ?? "muted-foreground";
  return (
    <Canvas
      accessibilityElementsHidden
      style={{ width: size(), height: size() }}
      draw={(cx, box) => {
        const scale = Math.min(box.width, box.height) / 24;
        cx.save();
        cx.scale(scale, scale);
        cx.fillStyle = token(tone());
        cx.fill(new Path2D(PATHS[props.name]));
        cx.restore();
      }}
    />
  );
}

/** Flick brand mark matching macos/render-icon.swift and scripts/serve-preview.mjs. */
export function BrandMark(props: { size?: number }) {
  const size = () => props.size ?? 28;
  return (
    <Canvas
      accessibilityElementsHidden
      style={{ width: size(), height: size() }}
      draw={(cx, box) => {
        const s = Math.min(box.width, box.height);
        cx.save();
        cx.beginPath();
        cx.roundRect(0, 0, s, s, s * 0.24);
        const grad = cx.createLinearGradient(0, 0, s, s);
        grad.addColorStop(0, "#24262D");
        grad.addColorStop(1, "#121317");
        cx.fillStyle = grad;
        cx.fill();
        cx.strokeStyle = "rgba(255,255,255,0.14)";
        cx.lineWidth = 1;
        cx.stroke();

        const scale = s / 24;
        cx.scale(scale, scale);
        cx.fillStyle = "#0A84FF";
        cx.fill(new Path2D(PATHS.flick));
        cx.restore();
      }}
    />
  );
}

/** Crisp macOS-style squircle app icon drawn natively on Canvas. */
export function AppIcon(props: { app: AppItem; size?: number }) {
  const size = () => props.size ?? 26;
  return (
    <Canvas
      accessibilityElementsHidden
      style={{ width: size(), height: size() }}
      draw={(cx, box) => {
        const s = Math.min(box.width, box.height);
        const r = s * 0.24;
        cx.save();
        cx.beginPath();
        cx.roundRect(0, 0, s, s, r);
        const grad = cx.createLinearGradient(0, 0, s, s);
        grad.addColorStop(0, props.app.accentStart);
        grad.addColorStop(1, props.app.accentEnd);
        cx.fillStyle = grad;
        cx.fill();

        cx.strokeStyle = "rgba(255,255,255,0.18)";
        cx.lineWidth = 1;
        cx.stroke();

        const text = props.app.glyph;
        const fontSize =
          text.length > 2 ? Math.round(s * 0.34) : text.length === 2 ? Math.round(s * 0.42) : Math.round(s * 0.52);
        cx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
        cx.fillStyle = "#FFFFFF";
        cx.textAlign = "center";
        cx.textBaseline = "middle";
        cx.fillText(text, s / 2, s / 2 + 0.5);
        cx.restore();
      }}
    />
  );
}

const FILE_BADGE: Record<FileKind, { bg: string; fg: string; label: string }> = {
  pdf: { bg: "#FCE8E6", fg: "#C5221F", label: "PDF" },
  md: { bg: "#E8F0FE", fg: "#1967D2", label: "MD" },
  code: { bg: "#F3E8FD", fg: "#7627BB", label: "CODE" },
  sheet: { bg: "#E6F4EA", fg: "#137333", label: "XLS" },
  image: { bg: "#FEF7E0", fg: "#B06000", label: "IMG" },
  folder: { bg: "#E4F2FF", fg: "#007AFF", label: "DIR" },
  archive: { bg: "#ECEEF2", fg: "#5F6368", label: "ZIP" },
  file: { bg: "#ECEEF2", fg: "#5F6368", label: "DOC" },
};

/** Clean file-type badge mimicking macOS document icons at small scale. */
export function FileIcon(props: { kind: FileKind; size?: number }) {
  const size = () => props.size ?? 26;
  return (
    <Canvas
      accessibilityElementsHidden
      style={{ width: size(), height: size() }}
      draw={(cx, box) => {
        const s = Math.min(box.width, box.height);
        const meta = FILE_BADGE[props.kind] ?? FILE_BADGE.file;
        cx.save();
        if (props.kind === "folder") {
          cx.beginPath();
          cx.roundRect(1, s * 0.16, s * 0.44, s * 0.24, 3);
          cx.fillStyle = "#5AC8FA";
          cx.fill();
          cx.beginPath();
          cx.roundRect(1, s * 0.28, s - 2, s * 0.62, 5);
          const g = cx.createLinearGradient(0, s * 0.28, 0, s * 0.9);
          g.addColorStop(0, "#4CB5FF");
          g.addColorStop(1, "#007AFF");
          cx.fillStyle = g;
          cx.fill();
        } else {
          cx.beginPath();
          cx.roundRect(1, 1, s - 2, s - 2, s * 0.22);
          cx.fillStyle = meta.bg;
          cx.fill();
          cx.strokeStyle = "rgba(0,0,0,0.06)";
          cx.lineWidth = 1;
          cx.stroke();

          const scale = meta.label.length > 3 ? 0.24 : 0.31;
          cx.font = `700 ${Math.round(s * scale)}px -apple-system, BlinkMacSystemFont, sans-serif`;
          cx.fillStyle = meta.fg;
          cx.textAlign = "center";
          cx.textBaseline = "middle";
          cx.fillText(meta.label, s / 2, s / 2 + 0.5);
        }
        cx.restore();
      }}
    />
  );
}
