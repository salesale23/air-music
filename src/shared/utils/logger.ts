/** Small coloured-tag console logger: filled badges in devtools, ANSI in terminals. */
export type LogColor = "red" | "green" | "yellow" | "blue" | "magenta" | "cyan" | "gray" | "white" | "black";

interface BadgePalette {
  background: string;
  foreground: string;
  ansiCode: number;
}

const PALETTE: Record<LogColor, BadgePalette> = {
  red: { background: "#ef4444", foreground: "#ffffff", ansiCode: 41 },
  green: { background: "#22c55e", foreground: "#000000", ansiCode: 42 },
  yellow: { background: "#eab308", foreground: "#000000", ansiCode: 43 },
  blue: { background: "#3b82f6", foreground: "#ffffff", ansiCode: 44 },
  magenta: { background: "#ec4899", foreground: "#ffffff", ansiCode: 45 },
  cyan: { background: "#06b6d4", foreground: "#000000", ansiCode: 46 },
  gray: { background: "#6b7280", foreground: "#ffffff", ansiCode: 100 },
  white: { background: "#f3f4f6", foreground: "#000000", ansiCode: 47 },
  black: { background: "#18181b", foreground: "#ffffff", ansiCode: 40 },
};

export function log(color: LogColor, tag: string, message: string, ...args: unknown[]): void {
  if (typeof console === "undefined") return;
  const palette = PALETTE[color] ?? PALETTE.blue;
  if (typeof window !== "undefined") {
    console.log(
      `%c ${tag} %c ${message}`,
      `background:${palette.background};color:${palette.foreground};font-weight:700;font-size:10px;padding:2px 6px;border-radius:4px;`,
      "color:inherit;font-weight:normal;",
      ...args,
    );
    return;
  }
  const foregroundCode = palette.foreground === "#000000" ? 30 : 37;
  console.log(`\x1b[${palette.ansiCode};${foregroundCode}m ${tag} \x1b[0m ${message}`, ...args);
}