// WBS sonuçlarını PDF raporu olarak indirir (pdfmake; Türkçe karakterli Roboto yazı tipi).
import { TYPE_LABELS, VERDICTS, DISCLAIMER, ROUND_HEADERS, verdict, findings, roundRows, quoteStatus, typeCounts } from "./wbs.js";
import { treeImage } from "./diagrams.js";
import { wbsDiagram } from "./wbs-view.js";
import { percent, number } from "./dom.js";

const NAVY = "#1f3a5f";
const PAGE_WIDTH = 515; // A4 dikey, 40 pt kenar boşluğu
const COLORS = { ok: "#1e7a46", err: "#b3261e", warn: "#8a5a00" };

const h1 = (text) => ({ text, style: "h1" });
const cell = (value) => ({ text: String(value ?? "") });

// Model çıktısı yalnızca "text" alanlarına konur; pdfmake bunları biçim komutu saymaz.
function grid(headers, rows, widths) {
  return {
    table: { headerRows: 1, widths, body: [headers.map((h) => ({ text: h, style: "th" })), ...rows] },
    layout: {
      fillColor: (row) => (row === 0 ? NAVY : row % 2 ? null : "#eef2f7"),
      hLineColor: () => "#b9c5d6",
      vLineColor: () => "#b9c5d6",
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
    },
    fontSize: 8.5,
  };
}

// Büyük yapılar okunaklı kalsın diye ana dallar ayrı şekillere bölünür.
function diagrams(result) {
  const root = wbsDiagram(result.roots, () => null);
  const leaves = (n) => (n.children?.length ? n.children.reduce((s, c) => s + leaves(c), 0) : 1);
  const parts = leaves(root) <= 14
    ? [["Tüm yapı", root]]
    : [["Genel görünüm", { ...root, children: root.children.map((c) => ({ ...c, children: [] })) }],
      ...root.children.filter((c) => c.children.length).map((c) => [c.title, c])];

  return parts.map(([title, tree]) => {
    const { url, width, height } = treeImage(tree);
    // Küçük dallar sayfayı kaplayacak kadar büyütülmesin.
    const scale = 0.6;
    return {
      unbreakable: true,
      stack: [
        { text: title, style: "h2" },
        { image: url, fit: [Math.min(PAGE_WIDTH, width * scale), Math.min(640, height * scale)], margin: [0, 0, 0, 12] },
      ],
    };
  });
}

function requirementSection(requirements) {
  const counts = typeCounts(requirements).map(([label, count]) => `${label}: ${count}`);
  return [
    h1("2. Gereksinimler"),
    { text: `Toplam ${requirements.length} gereksinim (${counts.join(", ")}).`, margin: [0, 0, 0, 6] },
    grid(["Kimlik", "Gereksinim", "Tür", "Sayfa", "Kaynak alıntısı"],
      requirements.map((r) => [
        cell(r.id),
        cell(r.text),
        cell(TYPE_LABELS[r.type]),
        cell(r.page ?? "-"),
        {
          stack: [
            { text: r.quote ? `“${r.quote}”` : "-" },
            { text: quoteStatus(r).label, italics: true, color: r.verified === false ? COLORS.err : "#5b6778" },
          ],
        },
      ]),
      [38, "*", 62, 28, 165]),
  ];
}

function definition({ document: source, extraction, wbs, result, audit, rounds, records }) {
  const projectName = wbs.projectName || extraction.projectName;
  const { metrics, nodes, trace } = result;
  const { kind, text: message } = VERDICTS[verdict(result, audit)];
  const problems = findings(result, audit).map((f) => `${f.title}: ${f.items.join("; ")}`);

  return {
    info: { title: `WBS Raporu - ${projectName}` },
    pageSize: "A4",
    pageMargins: [40, 40, 40, 50],
    footer: (page, pages) => ({ text: `${page} / ${pages}`, alignment: "center", fontSize: 8, margin: [0, 18, 0, 0] }),
    defaultStyle: { fontSize: 9.5, lineHeight: 1.15 },
    styles: {
      title: { fontSize: 18, bold: true, color: NAVY },
      h1: { fontSize: 13, bold: true, color: NAVY, margin: [0, 14, 0, 6] },
      h2: { fontSize: 10.5, bold: true, margin: [0, 4, 0, 6] },
      th: { bold: true, color: "#ffffff" },
      note: { fontSize: 8, italics: true, color: "#5b6778", margin: [0, 4, 0, 0] },
    },
    content: [
      { text: "İş Kırılım Yapısı (WBS) Raporu", style: "title" },
      { text: projectName, fontSize: 12, margin: [0, 4, 0, 2] },
      { text: `Kaynak: ${source.name} (${source.pageCount} sayfa) · Rapor tarihi: ${new Date().toLocaleString("tr-TR")}`, color: "#5b6778" },

      h1("1. Özet ve %100 kuralı denetimi"),
      grid(["Kapsama", "Dayanaklılık", "Örtüşme", "İlgisiz bağ", "Gereksinim", "İş paketi", "Düzey", "Efor (saat)"],
        [[percent(metrics.coverage), percent(metrics.groundedness), audit ? percent(audit.overlapRate) : "ölçülmedi", audit ? percent(audit.linkRate) : "ölçülmedi",
          metrics.requirements, metrics.packages, metrics.depth, number.format(metrics.effort)].map(cell)],
        Array(8).fill("*")),
      { text: message, color: COLORS[kind], bold: true, margin: [0, 8, 0, 4] },
      problems.length ? { ul: problems.map((text) => ({ text })) } : { text: "Bulgu yok." },
      { text: DISCLAIMER, style: "note" },

      rounds.length > 1 ? h1("Üretim turları") : "",
      rounds.length > 1 ? grid(ROUND_HEADERS, roundRows(rounds).map((row) => row.map(cell)), Array(5).fill("*")) : "",

      ...requirementSection(extraction.requirements),

      h1("3. WBS hiyerarşisi"),
      grid(["Kod", "Öğe", "Gereksinimler", "Saat"], nodes.map((n) => [
        cell(n.code),
        { text: n.name, bold: n.children.length > 0, margin: [(n.level - 1) * 10, 0, 0, 0] },
        cell(n.requirementIds.join(", ")),
        cell(n.totalEffort),
      ]), [44, "*", 110, 34]),

      { text: "4. WBS akış şeması", style: "h1", pageBreak: "before" },
      ...diagrams(result),

      { text: "5. WBS sözlüğü", style: "h1", pageBreak: "before" },
      grid(["Kod", "Ad", "Açıklama", "Kabul ölçütleri"],
        nodes.map((n) => [cell(n.code), cell(n.name), cell(n.description), n.criteria.length ? { ul: n.criteria.map((text) => ({ text })) } : cell("-")]),
        [40, 100, "*", 170]),

      h1("6. Gereksinim izlenebilirlik matrisi"),
      grid(["Kimlik", "Gereksinim", "İş paketleri"],
        extraction.requirements.map((r) => [r.id, r.text, trace.get(r.id).join(", ") || "YOK"].map(cell)),
        [38, "*", 120]),

      h1("7. Modelin varsayımları (kapsama dahil değil)"),
      wbs.assumptions.length ? { ul: wbs.assumptions.map((text) => ({ text })) } : { text: "Varsayım bildirilmedi." },

      h1("8. Üretim bilgileri"),
      grid(["Adım", "Model", "Girdi token", "Çıktı token", "Süre (sn)"],
        records.map((r) => [r.stage, r.servedModel, r.usage.inputTokens ?? "?", r.usage.outputTokens ?? "?", number.format(r.durationMs / 1000)].map(cell)),
        ["*", 120, 55, 55, 45]),
      ...records.filter((r) => r.contextWarning).map((r) => ({ text: `${r.stage}: ${r.contextWarning}`, color: COLORS.err, margin: [0, 4, 0, 0] })),
    ],
  };
}

export function downloadReport(run) {
  const name = `wbs_raporu_${run.document.name.replace(/\.pdf$/i, "")}.pdf`;
  window.pdfMake.createPdf(definition(run)).download(name);
}
