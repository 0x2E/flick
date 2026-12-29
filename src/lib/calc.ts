// Safe recursive-descent calculator for Flick (no eval / Function).
// Supports: + - * / % ^, parentheses, unary +/-, implicit multiplication (2pi, 2(3+4)),
// percentages ("200 - 15%", "15% of 2800"), constants (pi, e), and common math functions.

export interface CalcResult {
  expression: string;
  value: number;
  formatted: string;
  raw: string;
}

type Token =
  | { kind: "num"; value: number; hasPercent?: boolean }
  | { kind: "ident"; name: string }
  | { kind: "op"; op: "+" | "-" | "*" | "/" | "^" | "%" }
  | { kind: "lparen" }
  | { kind: "rparen" }
  | { kind: "comma" };

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  round: (x, d = 0) => {
    const f = Math.pow(10, d);
    return Math.round(x * f) / f;
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  log: (x) => Math.log10(x),
  ln: (x) => Math.log(x),
  exp: (x) => Math.exp(x),
  pow: (a, b) => Math.pow(a, b),
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

function normalizeInput(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("=")) s = s.slice(1).trim();
  s = s.replace(/[×·]/g, "*").replace(/[÷]/g, "/").replace(/[−–]/g, "-").replace(/π/g, "pi");
  s = s.replace(/^(\d+(?:\.\d+)?)\s*%\s*of\s+(.+)$/i, "($1 / 100) * ($2)");
  s = s.replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  return s;
}

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= "0" && ch <= "9") || (ch === "." && i + 1 < input.length && input[i + 1] >= "0" && input[i + 1] <= "9")) {
      let end = i;
      let dots = 0;
      while (end < input.length && ((input[end] >= "0" && input[end] <= "9") || input[end] === ".")) {
        if (input[end] === ".") {
          dots++;
          if (dots > 1) return null;
        }
        end++;
      }
      const num = Number(input.slice(i, end));
      if (!Number.isFinite(num)) return null;
      i = end;
      let hasPercent = false;
      if (i < input.length && input[i] === "%") {
        let next = i + 1;
        while (next < input.length && /\s/.test(input[next])) next++;
        const nextCh = input[next] ?? "";
        const isModulo = (nextCh >= "0" && nextCh <= "9") || nextCh === "(" || nextCh === "." || /[a-zA-Z]/.test(nextCh);
        if (!isModulo) {
          hasPercent = true;
          i++;
        }
      }
      tokens.push({ kind: "num", value: num, hasPercent });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let end = i;
      while (end < input.length && /[a-zA-Z0-9_]/.test(input[end])) end++;
      const name = input.slice(i, end).toLowerCase();
      if (!(name in FUNCTIONS) && !(name in CONSTANTS)) return null;
      tokens.push({ kind: "ident", name });
      i = end;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^" || ch === "%") {
      tokens.push({ kind: "op", op: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ kind: "comma" });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  parse(): number | null {
    const val = this.parseAddSub();
    if (val === null || this.pos !== this.tokens.length) return null;
    return val;
  }

  private parseAddSub(): number | null {
    const first = this.parseMulDiv();
    if (first === null) return null;
    let left: number = first;
    while (true) {
      const t = this.peek();
      if (t?.kind !== "op" || (t.op !== "+" && t.op !== "-")) break;
      this.consume();
      const next = this.peek();
      if (next?.kind === "num" && next.hasPercent) {
        const after = this.tokens[this.pos + 1];
        if (!after || (after.kind === "op" && (after.op === "+" || after.op === "-")) || after.kind === "rparen") {
          this.consume();
          const delta: number = left * (next.value / 100);
          left = t.op === "+" ? left + delta : left - delta;
          continue;
        }
      }
      const right = this.parseMulDiv();
      if (right === null) return null;
      left = t.op === "+" ? left + right : left - right;
    }
    return left;
  }

  private parseMulDiv(): number | null {
    const first = this.parsePower();
    if (first === null) return null;
    let left: number = first;
    while (true) {
      const t = this.peek();
      if (t?.kind === "op" && (t.op === "*" || t.op === "/" || t.op === "%")) {
        this.consume();
        const right = this.parsePower();
        if (right === null) return null;
        if (t.op === "*") left = left * right;
        else if (t.op === "/") {
          if (right === 0) return null;
          left = left / right;
        } else {
          if (right === 0) return null;
          left = left % right;
        }
        continue;
      }
      if (t?.kind === "lparen" || t?.kind === "ident") {
        const right = this.parsePower();
        if (right === null) return null;
        left = left * right;
        continue;
      }
      break;
    }
    return left;
  }

  private parsePower(): number | null {
    const base = this.parseUnary();
    if (base === null) return null;
    const t = this.peek();
    if (t?.kind === "op" && t.op === "^") {
      this.consume();
      const exp = this.parsePower();
      if (exp === null) return null;
      return Math.pow(base, exp);
    }
    return base;
  }

  private parseUnary(): number | null {
    const t = this.peek();
    if (t?.kind === "op" && (t.op === "+" || t.op === "-")) {
      this.consume();
      const val = this.parseUnary();
      if (val === null) return null;
      return t.op === "-" ? -val : val;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number | null {
    const t = this.peek();
    if (!t) return null;
    if (t.kind === "num") {
      this.consume();
      return t.hasPercent ? t.value / 100 : t.value;
    }
    if (t.kind === "ident") {
      this.consume();
      if (t.name in CONSTANTS) return CONSTANTS[t.name];
      const fn = FUNCTIONS[t.name];
      if (!fn) return null;
      if (this.peek()?.kind !== "lparen") return null;
      this.consume();
      const args: number[] = [];
      if (this.peek()?.kind !== "rparen") {
        while (true) {
          const arg = this.parseAddSub();
          if (arg === null) return null;
          args.push(arg);
          if (this.peek()?.kind === "comma") {
            this.consume();
            continue;
          }
          break;
        }
      }
      if (this.peek()?.kind !== "rparen" || args.length === 0) return null;
      this.consume();
      return fn(...args);
    }
    if (t.kind === "lparen") {
      this.consume();
      const val = this.parseAddSub();
      if (val === null || this.peek()?.kind !== "rparen") return null;
      this.consume();
      return val;
    }
    return null;
  }
}

function cleanFloat(n: number): number {
  if (Math.abs(n) < 1e-12) return 0;
  return Number(n.toPrecision(12));
}

function formatNumber(n: number): string {
  const cleaned = cleanFloat(n);
  if (Math.abs(cleaned) >= 1e12 || (Math.abs(cleaned) > 0 && Math.abs(cleaned) < 1e-7)) {
    return cleaned.toExponential(6).replace(/\.?0+e/, "e");
  }
  const str = String(cleaned);
  const [intPart, decPart] = str.split(".");
  const sign = intPart.startsWith("-") ? "-" : "";
  const absInt = sign ? intPart.slice(1) : intPart;
  const grouped = absInt.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decPart !== undefined ? `${sign}${grouped}.${decPart}` : `${sign}${grouped}`;
}

function formatExpression(raw: string): string {
  return raw
    .trim()
    .replace(/^=\s*/, "")
    .replace(/\*/g, " × ")
    .replace(/\//g, " ÷ ")
    .replace(/\s+/g, " ");
}

/** Evaluates a math query; returns null for plain numbers or non-math text. */
export function evaluateCalc(rawQuery: string): CalcResult | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;

  const normalized = normalizeInput(trimmed);
  const tokens = tokenize(normalized);
  if (!tokens || tokens.length === 0) return null;

  const isBareNumber =
    !trimmed.startsWith("=") &&
    tokens.length === 1 &&
    tokens[0].kind === "num" &&
    !tokens[0].hasPercent;
  if (isBareNumber) return null;

  if (!trimmed.startsWith("=") && tokens.length === 1 && tokens[0].kind === "ident" && tokens[0].name === "e") {
    return null;
  }

  const value = new Parser(tokens).parse();
  if (value === null || !Number.isFinite(value)) return null;

  const cleaned = cleanFloat(value);
  return {
    expression: formatExpression(trimmed),
    value: cleaned,
    formatted: formatNumber(cleaned),
    raw: String(cleaned),
  };
}
