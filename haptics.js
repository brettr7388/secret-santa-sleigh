// Light haptics where the browser supports them (Android Chrome, not iOS Safari). Silent no-op elsewhere.
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const canBuzz = typeof navigator.vibrate === "function" && !reduce && !navigator.webdriver; // off under automation so tests stay deterministic

export function buzz(pattern = 8) {
  if (!canBuzz) return;
  try { navigator.vibrate(pattern); } catch { /* blocked by the browser: ignore */ }
}

export function wireTapHaptics() {
  addEventListener("pointerdown", (e) => { if (e.target.closest("button, a, summary, [role=button]")) buzz(8); }, { passive: true });
}
