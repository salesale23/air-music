function storedTheme(): string | null {
  try {
    return localStorage.getItem("theme");
  } catch {
    return null;
  }
}

export function applyStoredTheme(): void {
  const stored = storedTheme();
  const theme = stored === "light" || stored === "dark"
    ? stored
    : window.matchMedia?.("(prefers-color-scheme: dark)")?.matches
      ? "dark"
      : "light";
  const root = document.documentElement;
  root.classList.add("app-window");
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
}