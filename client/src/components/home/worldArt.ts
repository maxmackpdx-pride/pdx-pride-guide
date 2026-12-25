import type { worlds } from "./WorldSlider2";

export function worldArt(id: (typeof worlds)[number][0]) {
  if (id === "hub") return "/brand/family/zaylist-primary.svg";
  const name = id === "boardz" ? "glitz" : id === "houz" ? "our-hauz" : id;
  return "/brand/tour/rev4/" + name + ".webp";
}

// Reuse the one native picker after any account menu has released focus.
export function openWorldPicker() {
  // Cached drawer routes retain their component instances outside the document.
  // Only the picker in the active route may open.
  requestAnimationFrame(() => document.querySelector("dialog.world-picker")
    ?.dispatchEvent(new Event("zaylist:all-worlds")));
}
