// Sol (LLM ayarı) ve sağ (yapay zekâ çıktıları) yan paneller.
// Geniş ekranda içeriğin yanına yerleşir; dar ekranda üstüne açılan çekmece olur.
import { $ } from "./dom.js";

const OUTPUT_KEY = "wbs.ui.output";

/** isConfigured(): LLM ayarı tamam mı (değilse sol panel kapatılamaz); onConfigClose(): ayar paneli kapanırken. */
export function initSidebars({ isConfigured, onConfigClose }) {
  const wide = window.matchMedia("(min-width: 1280px)");
  const panels = {
    llm: { panel: $("llm-panel"), toggle: $("llmToggle"), locked: () => !isConfigured() },
    output: { panel: $("output-panel"), toggle: $("outputToggle"), locked: () => false },
  };
  const open = { llm: !isConfigured(), output: wide.matches && localStorage.getItem(OUTPUT_KEY) === "1" };
  const page = document.querySelectorAll("body > header, body > nav, body > main, body > .step-nav");

  function apply() {
    // Ayar eksikse sol panel her durumda açık kalır.
    if (panels.llm.locked()) open.llm = true;
    // Dar ekranda aynı anda tek çekmece gösterilir.
    if (!wide.matches && open.llm) open.output = false;
    for (const [name, { panel, toggle, locked }] of Object.entries(panels)) {
      const stuck = open[name] && locked();
      panel.hidden = !open[name];
      toggle.setAttribute("aria-expanded", String(open[name]));
      toggle.disabled = stuck;
      const close = panel.querySelector("[data-close]");
      close.disabled = stuck;
      toggle.title = close.title = stuck ? "Kapatmak için LLM ayarını tamamlayın." : "";
      document.body.classList.toggle(`${name}-open`, open[name]);
    }
    const overlay = !wide.matches && (open.llm || open.output);
    $("backdrop").hidden = !overlay;
    page.forEach((node) => (node.inert = overlay));
  }

  function set(name, value) {
    const { panel, toggle, locked } = panels[name];
    if (value === open[name] || (!value && locked())) return;
    if (!value && name === "llm") onConfigClose();
    open[name] = value;
    if (name === "output" && wide.matches) localStorage.setItem(OUTPUT_KEY, value ? "1" : "0");
    apply();
    // Klavye odağı: çekmece açılınca içine, kapanınca açan düğmeye.
    if (!wide.matches) (value ? panel.querySelector("[data-close]:not(:disabled), select, input") : toggle)?.focus();
  }

  const closeAll = () => ["output", "llm"].forEach((name) => set(name, false));
  for (const [name, { panel, toggle }] of Object.entries(panels)) {
    toggle.addEventListener("click", () => set(name, !open[name]));
    panel.querySelector("[data-close]").addEventListener("click", () => set(name, false));
  }
  $("backdrop").addEventListener("click", closeAll);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !wide.matches && !document.querySelector("dialog[open]")) closeAll();
  });
  wide.addEventListener("change", apply);
  // Model çalışırken sağ düğme işaretlenir; yer varsa panel kendiliğinden açılır.
  document.addEventListener("ai-run", ({ detail: running }) => {
    panels.output.toggle.classList.toggle("busy", running);
    if (running && wide.matches) set("output", true);
  });

  apply();
  return { refresh: apply, show: (name) => set(name, true) };
}
