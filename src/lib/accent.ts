export const ACCENTS = [
  { id: "garden", label: "Garden", swatch: "#16a34a" },
  { id: "ocean", label: "Ocean", swatch: "#0284c7" },
  { id: "sunset", label: "Sunset", swatch: "#ea580c" },
  { id: "lavender", label: "Lavender", swatch: "#7c3aed" },
  { id: "rose", label: "Rose", swatch: "#e11d48" },
] as const;
export type AccentId = (typeof ACCENTS)[number]["id"];
export const ACCENT_KEY = "habitflow:accent";

export function applyAccent(id: AccentId) {
  if (id === "garden") document.documentElement.removeAttribute("data-accent");
  else document.documentElement.setAttribute("data-accent", id);
  localStorage.setItem(ACCENT_KEY, id);
}

/** Inline, pre-paint script so a chosen accent never flashes green on load. */
export const ACCENT_BOOT_SCRIPT = `try{var a=localStorage.getItem("${ACCENT_KEY}");if(a&&a!=="garden")document.documentElement.setAttribute("data-accent",a)}catch(e){}`;
