// Küçük arayüz yardımcıları. Dış kaynaklı metin yalnızca metin düğümü olarak eklenir.

export const $ = (id) => document.getElementById(id);

function setState(base, element, message, kind) {
  element.textContent = message;
  element.className = `${base} ${kind}`;
}
export const setStatus = (element, message, kind = "") => setState("status", element, message, kind);
export const setBadge = (element, message, kind = "") => setState("badge", element, message, kind);

// Koşullu (false/null) öğeler atlanır.
const present = (children) => children.flat().filter((c) => c !== null && c !== undefined && c !== false);

export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...present(children));
  return node;
}

/** replaceChildren gibi, ama koşullu (false/null) öğeleri atlar. */
export function replace(container, ...children) {
  container.replaceChildren(...present(children));
}

export const number = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
export const percent = (ratio) => `%${(Math.floor(ratio * 1000) / 10).toLocaleString("tr-TR")}`;

export function metric(label, value, kind = "") {
  return el("div", { class: kind }, el("dt", {}, label), el("dd", {}, String(value)));
}

export function table(headers, rows, rowClass = () => "") {
  // Uzun tablo kendi içinde kayar; tabindex klavyeyle kaydırmayı sağlar.
  return el("div", { class: "table-wrap", tabindex: "0" }, el("table", {},
    el("thead", {}, el("tr", {}, headers.map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, rows.map((cells, i) => el("tr", { class: rowClass(i) }, cells.map((c) => el("td", {}, c)))))));
}

/**
 * Sekmeler; içerik yalnızca sekme açılınca kurulur (p5 görünür alanda çizsin).
 * selected: açılışta seçili sekmenin id'si; onSelect(id): kullanıcının seçimini hatırlamak için.
 */
export function tabs(definitions, { selected, onSelect } = {}) {
  const bar = el("div", { class: "tabs", role: "tablist" });
  const panel = el("div", { role: "tabpanel" });
  const buttons = definitions.map(({ id, label, build }) => {
    const button = el("button", { type: "button", role: "tab" }, label);
    button.addEventListener("click", () => {
      buttons.forEach((b) => b.setAttribute("aria-selected", String(b === button)));
      panel.replaceChildren();
      build(panel);
      onSelect?.(id);
    });
    return button;
  });
  bar.append(...buttons);
  const root = el("div", {}, bar, panel);
  const initial = Math.max(0, definitions.findIndex((t) => selected && t.id === selected));
  // Sayfaya eklendikten sonra ilk sekmeyi aç.
  queueMicrotask(() => buttons[initial].click());
  return root;
}

export function downloadJson(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  el("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
