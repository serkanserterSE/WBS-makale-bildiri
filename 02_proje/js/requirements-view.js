// Çıkarılan gereksinimlerin tablo ve JSON görünümü.
import { TYPE_LABELS, quoteStatus, typeCounts, requirementId } from "./wbs.js";
import { el, replace, metric, tabs, table } from "./dom.js";

export function quoteChip(requirement) {
  const { label, kind } = quoteStatus(requirement);
  return el("span", { class: `chip ${kind}` }, label);
}

// Sütun açıklamaları; açık/kapalı tercihi tablo yeniden çizilince korunur.
let guideOpen = true;

function columnGuide(editable) {
  const row = (term, ...description) => [el("dt", {}, term), el("dd", {}, ...description)];
  const guide = el("details", { class: "guide" },
    el("summary", {}, "Sütunlar ne anlama geliyor?"),
    el("dl", {},
      row("Kimlik", "Gereksinimin numarası (R-001...). Uygulama sırayla verir; WBS ve denetim bulgularında bu numarayla anılır."),
      row("Gereksinim", "Modelin şartnameden çıkardığı tek bir isteğin açık cümlesi. Birleşik cümleler ayrı kayıtlara bölünür."),
      row("Tür", "İşlevsel: sistemin yaptığı iş. İşlevsel olmayan: performans, güvenlik gibi nitelik beklentisi. Kısıt: süre, mevzuat, zorunlu teknoloji gibi sınırlama."),
      row("Sayfa", "Gereksinimin şartnamede geçtiği sayfa numarası."),
      row("Kaynak alıntısı", "Modelin şartnameden birebir kopyaladığı dayanak ifade. Yanındaki etiket, bu ifadenin şartname metninde aranmasının sonucudur: ",
        el("span", { class: "chip ok" }, "doğrulandı"), " metinde aynen bulundu; ",
        el("span", { class: "chip warn" }, "bulunamadı"), " bulunamadı, model değiştirmiş veya uydurmuş olabilir, şartnameden kontrol edin; ",
        el("span", { class: "chip" }, "elle eklendi"), " siz eklediniz."),
      editable && row("Sil / Ekle", "Modelin yanlış çıkardığı kaydı silebilir, atladığını tablonun altından ekleyebilirsiniz. Liste WBS'ye geçince kilitlenir.")));
  guide.open = guideOpen;
  guide.addEventListener("toggle", () => (guideOpen = guide.open));
  return guide;
}

function requirementTable(panel, extraction, editable, onChange) {
  const search = el("input", { type: "search", placeholder: "Gereksinimlerde ara", "aria-label": "Gereksinimlerde ara" });
  const type = el("select", { "aria-label": "Türe göre süz" }, new Option("Tüm türler", ""),
    Object.entries(TYPE_LABELS).map(([value, label]) => new Option(label, value)));
  const body = el("div");

  const draw = () => {
    const q = search.value.toLocaleLowerCase("tr");
    const shown = extraction.requirements.filter((r) =>
      (!type.value || r.type === type.value) && `${r.id} ${r.text} ${r.quote}`.toLocaleLowerCase("tr").includes(q));
    const headers = ["Kimlik", "Gereksinim", "Tür", "Sayfa", "Kaynak alıntısı"];
    if (editable) headers.push("");
    body.replaceChildren(table(headers, shown.map((r) => {
      const cells = [r.id, r.text, TYPE_LABELS[r.type], String(r.page ?? "-"),
        el("span", {}, r.quote ? `“${r.quote}” ` : "", quoteChip(r))];
      if (editable) {
        cells.push(el("button", {
          type: "button", class: "link", "aria-label": `${r.id} sil`,
          onclick: () => {
            if (extraction.requirements.length === 1) return;
            extraction.requirements = extraction.requirements.filter((x) => x !== r);
            onChange();
          },
        }, "Sil"));
      }
      return cells;
    })));
  };
  search.addEventListener("input", draw);
  type.addEventListener("change", draw);
  panel.append(columnGuide(editable), el("div", { class: "filters" }, search, type), body);
  draw();

  if (!editable) return;
  const text = el("input", { type: "text", placeholder: "Modelin atladığı gereksinimi yazın", "aria-label": "Yeni gereksinim" });
  const newType = el("select", { "aria-label": "Yeni gereksinim türü" },
    Object.entries(TYPE_LABELS).map(([value, label]) => new Option(label, value)));
  const add = el("button", {
    type: "button", class: "secondary",
    onclick: () => {
      if (!text.value.trim()) return;
      const last = Math.max(0, ...extraction.requirements.map((r) => Number(r.id.match(/\d+$/)?.[0] || 0)));
      extraction.requirements.push({
        id: requirementId(last + 1), text: text.value.trim(),
        type: newType.value, page: null, quote: "", verified: null,
      });
      onChange();
    },
  }, "Ekle");
  panel.append(el("div", { class: "filters" }, text, newType, add));
}

export function renderRequirements(container, extraction, editable) {
  const draw = () => replace(container,
    el("h3", {}, "Gereksinimler"),
    el("dl", { class: "stats" },
      metric("Toplam", extraction.requirements.length),
      typeCounts(extraction.requirements).map(([label, count]) => metric(label, count)),
      metric("Alıntısı bulunamayan", extraction.requirements.filter((r) => r.verified === false).length)),
    tabs([
      { id: "table", label: "Tablo", build: (panel) => requirementTable(panel, extraction, editable, draw) },
      {
        id: "json",
        label: "JSON",
        build: (panel) => panel.append(el("pre", { tabindex: "0" },
          JSON.stringify({ project_name: extraction.projectName, requirements: extraction.requirements }, null, 2))),
      },
    ]),
    editable && el("p", { class: "hint" }, "WBS onayından önce listeyi şartnameyle karşılaştırın: burada eksik kalan gereksinim %100 kuralı ölçümüne hiç girmez."),
  );
  draw();
}
