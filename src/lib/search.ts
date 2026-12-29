// Fast fuzzy + acronym + frecency search across Apps and local Files, plus inline Calculator.
// Empty query intentionally returns zero entries so Flick collapses to a single search bar.
import { evaluateCalc, type CalcResult } from "./calc";
import type { AppItem, FileItem } from "../data/catalog";

export type ResultEntry =
  | { kind: "calc"; id: "calc-result"; calc: CalcResult }
  | { kind: "app"; id: string; app: AppItem; score: number }
  | { kind: "file"; id: string; file: FileItem; score: number };

export interface ParsedQuery {
  mode: "empty" | "all" | "files";
  effective: string;
}

export interface SearchOutput {
  mode: "empty" | "all" | "files";
  effectiveQuery: string;
  calc: CalcResult | null;
  apps: readonly AppItem[];
  files: readonly FileItem[];
  /** Flat keyboard-navigable list in exact display order. */
  items: readonly ResultEntry[];
}

export function parseQuery(rawQuery: string): ParsedQuery {
  const trimmed = rawQuery.trim();
  if (!trimmed) return { mode: "empty", effective: "" };
  if (/^f\s+/i.test(trimmed)) {
    return { mode: "files", effective: trimmed.replace(/^f\s+/i, "").trim() };
  }
  if (trimmed.startsWith("/")) {
    return { mode: "files", effective: trimmed.slice(1).trim() };
  }
  return { mode: "all", effective: trimmed };
}

/** Scores how well `query` matches `target` (higher is better, 0 means no match). */
export function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (!q) return 0;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 850 - (t.length - q.length);

  const words = t.split(/[\s\-_./]+/).filter(Boolean);
  const acronym = words.map((w) => w[0]).join("");
  if (acronym.startsWith(q)) return 760 - (acronym.length - q.length) * 5;

  const wordIdx = words.findIndex((w) => w.startsWith(q));
  if (wordIdx >= 0) return 680 - wordIdx * 25;

  const subIdx = t.indexOf(q);
  if (subIdx >= 0) return 560 - subIdx * 4;

  let qi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      consecutive++;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
    } else {
      consecutive = 0;
    }
  }
  if (qi === q.length) {
    return 240 + maxConsecutive * 25 - (t.length - q.length);
  }
  return 0;
}

function scoreApp(query: string, app: AppItem): number {
  let best = fuzzyScore(query, app.name);
  for (const kw of app.keywords) {
    const kwScore = fuzzyScore(query, kw);
    if (kwScore > 0) best = Math.max(best, Math.floor(kwScore * 0.85));
  }
  if (best === 0) return 0;
  const freqBoost = Math.min(app.launchCount ?? 0, 20) * 4;
  const runningBoost = app.running ? 14 : 0;
  return best + freqBoost + runningBoost;
}

function scoreFile(query: string, file: FileItem): number {
  const nameScore = fuzzyScore(query, file.name);
  const pathScore = Math.floor(fuzzyScore(query, `${file.displayDir}/${file.name}`) * 0.72);
  return Math.max(nameScore, pathScore);
}

/**
 * Combines inline math evaluation, local fuzzy app search, and file matches.
 * When `filesPreFiltered` is true (native macOS Spotlight results), preserves host order
 * while still boosting exact filename prefix matches.
 */
export function buildSearchOutput(
  rawQuery: string,
  apps: readonly AppItem[],
  files: readonly FileItem[],
  filesPreFiltered = false,
): SearchOutput {
  const parsed = parseQuery(rawQuery);

  if (parsed.mode === "empty") {
    return {
      mode: "empty",
      effectiveQuery: "",
      calc: null,
      apps: [],
      files: [],
      items: [],
    };
  }

  if (parsed.mode === "files") {
    const matchedFiles = filesPreFiltered
      ? files
          .map((file, idx) => ({
            file,
            score: (parsed.effective ? scoreFile(parsed.effective, file) : 100) + Math.max(0, 20 - idx),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
      : parsed.effective
        ? files
            .map((file) => ({ file, score: scoreFile(parsed.effective, file) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 8)
        : files.slice(0, 6).map((file) => ({ file, score: 100 }));

    return {
      mode: "files",
      effectiveQuery: parsed.effective,
      calc: null,
      apps: [],
      files: matchedFiles.map((x) => x.file),
      items: matchedFiles.map((x) => ({ kind: "file", id: x.file.id, file: x.file, score: x.score })),
    };
  }

  const calc = evaluateCalc(parsed.effective);

  const matchedApps = apps
    .map((app) => ({ app, score: scoreApp(parsed.effective, app) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, calc ? 2 : 5);

  const matchedFiles = filesPreFiltered
    ? files
        .map((file, idx) => ({
          file,
          score: scoreFile(parsed.effective, file) + Math.max(0, 20 - idx),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, calc ? 2 : 5)
    : files
        .map((file) => ({ file, score: scoreFile(parsed.effective, file) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, calc ? 2 : 5);

  const items: ResultEntry[] = [];
  if (calc) items.push({ kind: "calc", id: "calc-result", calc });
  for (const x of matchedApps) items.push({ kind: "app", id: x.app.id, app: x.app, score: x.score });
  for (const x of matchedFiles) items.push({ kind: "file", id: x.file.id, file: x.file, score: x.score });

  return {
    mode: "all",
    effectiveQuery: parsed.effective,
    calc,
    apps: matchedApps.map((x) => x.app),
    files: matchedFiles.map((x) => x.file),
    items,
  };
}
