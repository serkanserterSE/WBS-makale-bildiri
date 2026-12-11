// Aşama aşama ilerleyen gezinme: aynı anda yalnızca bir bölüm görünür.
import { el } from "./dom.js";

/**
 * steps: [{ title, section, locked() → engel açıklaması | null, done() → boolean, enter() }]
 */
export function createStepper(list, nav, steps) {
  let current = 0;

  const buttons = steps.map((step, i) => {
    const button = el("button", { type: "button", onclick: () => go(i) },
      el("span", { class: "dot" }),
      el("span", { class: "label" }, step.title));
    list.append(el("li", {}, button));
    return button;
  });

  const back = el("button", { type: "button", class: "secondary", "data-role": "back", onclick: () => go(current - 1) }, "← Geri");
  const next = el("button", { type: "button", "data-role": "next", onclick: () => go(current + 1) }, "İleri →");
  const hint = el("p", { class: "nav-hint" });
  nav.append(back, hint, next);

  function refresh() {
    buttons.forEach((button, i) => {
      const locked = steps[i].locked?.();
      const done = !locked && steps[i].done?.();
      const active = i === current;
      button.disabled = Boolean(locked) && i !== current;
      button.title = locked || "";
      button.parentElement.className = [active && "current", done && "done", locked && "locked"].filter(Boolean).join(" ");
      button.querySelector(".dot").textContent = done ? "✓" : String(i + 1);
      if (active) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    const following = steps[current + 1];
    const reason = following?.locked?.();
    back.disabled = current === 0;
    next.hidden = !following;
    next.disabled = Boolean(reason);
    next.textContent = following ? `İleri: ${following.title} →` : "";
    hint.textContent = reason || `Adım ${current + 1} / ${steps.length}`;
  }

  function go(index) {
    if (index < 0 || index >= steps.length || (index !== current && steps[index].locked?.())) return;
    current = index;
    steps.forEach((step, i) => (step.section.hidden = i !== current));
    steps[current].enter?.();
    refresh();
    window.scrollTo({ top: 0 });
  }

  go(0);
  return { go, refresh };
}
