// Derlenen WBS sonuçlarını ekrana çizer. Model çıktısı yalnızca metin olarak eklenir.
import { TYPE_LABELS, DISCLAIMER, ROUND_HEADERS, verdict, roundRows, violations, violationStatus } from "./wbs.js";
import { el, replace, metric, percent, table, tabs, number } from "./dom.js";
import { flowchart } from "./diagrams.js";
import { quoteChip } from "./requirements-view.js";

function treeNode(node, requirementsById) {
  const leaf = !node.children.length;
  const summary = el("summary", {},
    el("span", { class: "code" }, node.code),
    el("span", { class: "name" }, node.name),
    node.isPm && el("span", { class: "chip" }, "PY"),
    leaf && el("span", { class: "chip package" }, "İş paketi"),
    el("span", { class: "effort" }, `${node.totalEffort} saat`));

  const detail = el("div", { class: "detail" },
    node.description && el("p", {}, node.description),
    node.requirementIds.length > 0 && el("p", {}, el("strong", {}, "Gereksinimler: "),
      node.requirementIds.map((id) =>
        el("span", { class: "chip", title: requirementsById.get(id)?.text || "Listede yok" }, id))),
    node.criteria.length > 0 && el("div", {}, el("strong", {}, "Kabul ölçütleri:"),
      el("ul", {}, node.criteria.map((c) => el("li", {}, c)))));

  const details = el("details", { class: leaf ? "leaf" : "branch" }, summary, detail,
    !leaf && el("ul", { class: "tree" }, node.children.map((c) => el("li", {}, treeNode(c, requirementsById)))));
  if (!leaf) details.open = true;
  return details;
}

/** WBS düğümlerini akış şeması düğümlerine çevirir. */
export function wbsDiagram(roots, tone) {
  const convert = (n, level) => {
    const children = n.children.map((c) => convert(c, level + 1));
    return {
      title: `${n.code} ${n.name}`,
      sub: `${n.totalEffort} saat${n.requirementIds.length && !n.children.length ? ` · ${n.requirementIds.join(", ")}` : ""}`,
      tone: tone(n) || (level === 0 ? "root" : children.length ? "branch" : "leaf"),
      children,
    };
  };
  const converted = roots.map((r) => convert(r, 0));
  return converted.length === 1 ? converted[0] : { title: "WBS", tone: "root", children: converted };
}

function buildTree(panel, result, requirementsById) {
  const tree = el("ul", { class: "tree root" }, result.roots.map((r) => el("li", {}, treeNode(r, requirementsById))));
  const all = (open) => tree.querySelectorAll("details").forEach((d) => (d.open = open(d)));
  panel.append(el("div", { class: "actions" },
    el("button", { type: "button", class: "secondary", onclick: () => all(() => true) }, "Tümünü aç"),
    el("button", { type: "button", class: "secondary", onclick: () => all((d) => d.classList.contains("branch")) }, "Ayrıntıları kapat")), tree);
}

/** Gereksinim ayrıntısını açılır pencerede gösterir (Esc, Kapat veya dışına tıklama ile kapanır). */
function showRequirement(requirement, { result, audit }) {
  const packages = result.trace.get(requirement.id)
    .map((code) => `${code} ${result.nodes.find((n) => n.code === code).name}`);
  const gap = audit?.gaps.find((g) => g.id === requirement.id);
  const row = (label, ...content) => [el("dt", {}, label), el("dd", {}, ...content)];
  const dialog = el("dialog", { class: "popup", "aria-label": `${requirement.id} ayrıntısı` });
  dialog.append(el("div", {},
    el("h3", {}, requirement.id),
    el("p", {}, requirement.text),
    el("dl", {},
      row("Tür", TYPE_LABELS[requirement.type]),
      row("Sayfa", String(requirement.page ?? "-")),
      row("Kaynak alıntısı", requirement.quote ? `“${requirement.quote}” ` : "", quoteChip(requirement)),
      row("Bağlı iş paketleri", packages.length ? el("ul", {}, packages.map((p) => el("li", {}, p))) : "Yok"),
      gap && row("Hakem notu", gap.reason),
      (audit?.links || []).filter((l) => l.id === requirement.id).flatMap((l) => row("İlgisiz bağlantı", `${l.code}: ${l.reason}`))),
    el("div", { class: "actions" }, el("button", { type: "button", onclick: () => dialog.close() }, "Kapat"))));
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** Metindeki bilinen gereksinim numaralarını tıklanabilir yapar. */
function linkRequirements(text, byId, context) {
  return text.split(/(R-\d+)/).map((part) => (byId.has(part)
    ? el("button", { type: "button", class: "ref", "aria-haspopup": "dialog", onclick: () => showRequirement(byId.get(part), context) }, part)
    : part));
}

/** Üstteki durum kartı: sonuç, denetimlerin durumu ve sıradaki iş için tek ana düğme. */
function summary({ result, audit, repairs }, current, actions, openAudit) {
  const state = verdict(result, audit);
  const structural = !current.some((v) => !v.semantic);
  const semantic = current.filter((v) => v.semantic).length;
  const button = (id, label, onclick, kind = "secondary") =>
    el("button", { type: "button", id, class: kind, "data-action": "", onclick }, label);
  const audited = (label) => button("auditBtn", label, actions.audit);
  const pdf = (kind) => button("pdfBtn", "PDF raporu indir", actions.pdf, kind);
  const json = button("downloadBtn", "JSON indir", actions.json);

  const view = {
    fail: {
      title: `✕ %100 kuralı sağlanmıyor: ${current.length} ihlal`,
      text: "İhlalleri ayrıntılarıyla modele sorup WBS'yi yeniden üretebilirsiniz; ihlal kalmayana kadar yineleyin.",
      buttons: [
        button("fixBtn", `İhlalleri modele sor (tur ${repairs.length + 1})`, actions.repair, ""),
        el("button", { type: "button", class: "secondary", onclick: openAudit }, "İhlalleri incele"),
        !audit && audited("Anlamsal denetim"), pdf("secondary"), json,
      ],
    },
    unverified: {
      title: "! Yapısal denetim geçti, anlamsal denetim bekliyor",
      text: audit
        ? `Hakem ${audit.unchecked} gereksinim bağını kontrol etmedi. Anlamsal denetimi yineleyin.`
        : "Örtüşme, eksik karşılama ve ilgisiz bağlantı için modele anlamsal denetim yaptırın.",
      buttons: [button("auditBtn", "Anlamsal denetimi çalıştır", actions.audit, ""), pdf("secondary"), json],
    },
    ok: {
      title: "✓ %100 kuralı sağlanıyor",
      text: repairs.length ? `İhlaller ${repairs.length} düzeltme turunda giderildi.` : "Yapısal ve anlamsal denetimlerde ihlal bulunmadı.",
      buttons: [pdf(""), json, audited("Denetimi yinele")],
    },
  }[state];

  const check = (label, status, kind) => el("li", {}, `${label}: `, el("span", { class: `chip ${kind}` }, status));
  return el("div", { class: `verdict ${state}` },
    el("h3", {}, view.title),
    el("p", {}, view.text),
    el("ul", { class: "checks" },
      check("Yapısal denetim", structural ? "geçti" : "ihlal var", structural ? "ok" : "err"),
      check("Anlamsal denetim", !audit ? "yapılmadı" : semantic ? "ihlal var" : audit.unchecked ? "eksik" : "geçti",
        !audit ? "" : semantic ? "err" : audit.unchecked ? "warn" : "ok")),
    el("div", { class: "actions" }, view.buttons));
}

/** Kalite ölçütleri hedefleriyle; sayımlar tek satırda. */
function indicators({ result, audit }) {
  const { metrics } = result;
  const unmeasured = ["ölçülmedi", ""];
  const judged = (rate) => (audit ? [percent(rate), rate ? "err" : "ok"] : unmeasured);
  const card = (label, [value, kind], target) => {
    const node = metric(label, value, kind);
    node.append(el("small", {}, `hedef ${target}`));
    return node;
  };
  return [
    el("dl", { class: "stats quality" },
      card("Kapsama", [percent(metrics.coverage), metrics.coverage === 1 ? "ok" : "err"], "%100"),
      card("Dayanaklılık", [percent(metrics.groundedness), metrics.groundedness === 1 ? "ok" : "err"], "%100"),
      card("Örtüşme", judged(audit?.overlapRate), "%0"),
      card("İlgisiz bağlantı", judged(audit?.linkRate), "%0")),
    el("p", { class: "hint" }, `${metrics.requirements} gereksinim · ${metrics.elements} WBS öğesi · ${metrics.packages} iş paketi · ${metrics.depth} düzey · ${number.format(metrics.effort)} saat`),
  ];
}

/** "Denetim" sekmesi: ihlaller, uyarılar, son düzeltme turunun değerlendirmesi ve tur karşılaştırması. */
function auditView({ result, audit, rounds, repairs }, current, link) {
  const warnings = result.issues.filter((i) => i.severity === "warn");
  const last = repairs.at(-1);
  const item = (severity, title, text) => el("li", { class: severity }, el("strong", {}, title), link(text));

  return [
    el("h4", {}, `İhlaller (${current.length})`),
    current.length
      ? el("ul", { class: "issues" }, current.map((v) => item("error", `${v.id} · ${v.title}: `, v.detail)))
      : el("p", {}, "İhlal yok."),
    warnings.length > 0 && el("h4", {}, `Uyarılar (${warnings.length})`),
    warnings.length > 0 && el("ul", { class: "issues" }, warnings.map((w) => item("warn", `${w.title}: `, w.items.join("; ")))),

    last && el("div", { class: "repair" },
      el("h4", {}, `Düzeltme turu ${repairs.length}: modelin değerlendirmesi`),
      table(["No", "Gönderilen ihlal", "Modelin değerlendirmesi", "Yapılan değişiklik", "Durum"],
        last.violations.map((v) => {
          const response = last.responses[v.id];
          const status = violationStatus(v, current, audit);
          return [
            v.id,
            el("span", {}, link(v.detail)),
            response ? el("span", {}, !response.valid && el("strong", {}, "Katılmıyor. "), response.evaluation) : "Model yanıt vermedi",
            response?.action || "-",
            el("span", { class: `chip ${status.kind}` }, status.label),
          ];
        }))),

    rounds.length > 1 && el("h4", {}, "Turların karşılaştırması"),
    rounds.length > 1 && table(ROUND_HEADERS, roundRows(rounds)),
    el("p", { class: "hint" }, DISCLAIMER),
  ];
}

/** actions: { repair(), audit(), pdf(), json() } */
export function renderResult(container, run, actions) {
  const { extraction, wbs, result, audit } = run;
  const { trace } = result;
  const byId = new Map(extraction.requirements.map((r) => [r.id, r]));
  const current = violations(extraction, result, audit);
  const link = (text) => linkRequirements(text, byId, { result, audit });
  const problemCodes = new Set([...(audit?.overlaps || []).flatMap((o) => [o.a, o.b]), ...(audit?.links || []).map((l) => l.code)]);
  const gapIds = new Set((audit?.gaps || []).map((g) => g.id));
  const known = new Set(byId.keys());
  const tone = (n) => {
    if (n.children.length) return problemCodes.has(n.code) ? "warn" : null;
    if (!n.isPm && !n.requirementIds.some((id) => known.has(id))) return "err";
    return problemCodes.has(n.code) || n.requirementIds.some((id) => gapIds.has(id)) ? "warn" : null;
  };

  const views = tabs([
    { id: "tree", label: "Ağaç", build: (panel) => buildTree(panel, result, byId) },
    { id: "flow", label: "Akış şeması", build: (panel) => flowchart(panel, wbsDiagram(result.roots, tone), "wbs") },
    {
      id: "dictionary",
      label: "Sözlük",
      build: (panel) => panel.append(table(["Kod", "Ad", "Açıklama", "Gereksinimler", "Kabul ölçütleri", "Saat"],
        result.nodes.map((n) => [n.code, n.name, n.description, n.requirementIds.join(", "), n.criteria.join("; "), String(n.totalEffort)]))),
    },
    {
      id: "trace",
      label: "İzlenebilirlik",
      build: (panel) => panel.append(table(["Kimlik", "Gereksinim", "Tür", "Kaynak", "İş paketleri"],
        extraction.requirements.map((r) => [r.id, r.text, TYPE_LABELS[r.type], quoteChip(r), trace.get(r.id).join(", ") || "YOK"]),
        (i) => (trace.get(extraction.requirements[i].id).length ? "" : "missing"))),
    },
    { id: "audit", label: `Denetim (${current.length})`, build: (panel) => replace(panel, auditView(run, current, link)) },
    {
      id: "assumptions",
      label: `Varsayımlar (${wbs.assumptions.length})`,
      build: (panel) => panel.append(
        el("p", { class: "hint" }, "Modelin gerekli olabileceğini düşündüğü, ancak gereksinimlerde olmadığı için kapsama almadığı işler."),
        wbs.assumptions.length ? el("ul", {}, wbs.assumptions.map((a) => el("li", {}, a))) : el("p", {}, "Varsayım bildirilmedi.")),
    },
    { id: "json", label: "JSON", build: (panel) => panel.append(el("pre", { tabindex: "0" }, JSON.stringify({ elements: wbs.elements, assumptions: wbs.assumptions }, null, 2))) },
  ], { selected: run.tab, onSelect: (id) => (run.tab = id) });

  views.className = "views";

  replace(container,
    el("h3", { class: "project" }, wbs.projectName || extraction.projectName),
    summary(run, current, actions, () => {
      views.querySelectorAll("[role=tab]")[4].click();
      views.scrollIntoView({ behavior: "smooth", block: "start" });
    }),
    indicators(run),
    views,
  );
}
