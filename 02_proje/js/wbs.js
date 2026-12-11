// WBS veri modeli: JSON şemaları, prompt verisi, yanıtın ayrıştırılması ve %100 kuralı denetimi.
import { buildPrompt } from "./prompts.js";
import { percent } from "./dom.js";

export const TYPE_LABELS = { functional: "İşlevsel", non_functional: "İşlevsel olmayan", constraint: "Kısıt" };
export const MAX_PACKAGE_HOURS = 80;

export const str = { type: "string" };
export const int = { type: "integer" };
const bool = { type: "boolean" };
export const list = (items) => ({ type: "array", items });
export const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const REQUIREMENTS_SCHEMA = object({
  project_name: str,
  requirements: list(object({
    text: str,
    type: { type: "string", enum: Object.keys(TYPE_LABELS) },
    page: int,
    source_quote: str,
  })),
});

export const WBS_SCHEMA = object({
  project_name: str,
  elements: list(object({
    code: str,
    name: str,
    description: str,
    requirement_ids: list(str),
    is_project_management: bool,
    acceptance_criteria: list(str),
    effort_hours: int,
  })),
  assumptions: list(str),
});

// Düzeltme turu: model önce her ihlali değerlendirir, sonra WBS'yi yeniden üretir.
export const REPAIR_SCHEMA = object({
  violation_responses: list(object({ violation_id: str, evaluation: str, is_valid: bool, action: str })),
  ...WBS_SCHEMA.properties,
});

// Karar alanı gerekçeden sonra gelir: model önce gerekçelendirip sonra hüküm verir.
// link_checks yalnızca sorunluları değil her bağı içerir: küçük modeller "sorun varsa bildir" denince listeyi boş geçiyor.
export const AUDIT_SCHEMA = object({
  link_checks: list(object({ code: str, requirement_id: str, reason: str, is_relevant: bool })),
  overlaps: list(object({ code_a: str, code_b: str, reason: str, is_overlap: bool })),
  coverage_gaps: list(object({ requirement_id: str, reason: str, is_gap: bool })),
});

/* ---------- Promptlar (metinler: config/prompts.json) ---------- */

// Veri girintisiz gönderilir; boşluklar da token harcar.
const requirementData = (extraction) => JSON.stringify(extraction.requirements.map(({ id, type, text }) => ({ id, type, text })));
const wbsValues = (extraction) => ({
  projectName: extraction.projectName,
  maxPackageHours: MAX_PACKAGE_HOURS,
  ids: extraction.requirements.map((r) => r.id).join(", "),
});

export function requirementsPrompt(doc) {
  const pages = doc.pages.map((text, i) => `[Sayfa ${i + 1}]\n${text}`).join("\n\n");
  return buildPrompt("requirements", [["sartname", pages]]);
}

export function wbsPrompt(extraction) {
  return buildPrompt("wbs", [["gereksinimler", requirementData(extraction)]], wbsValues(extraction));
}

/** sent: violations() çıktısı; repeats alanı ihlalin kaç turdur sürdüğünü gösterir. */
export function repairPrompt(extraction, wbs, result, sent) {
  const previous = wbs.elements.map((e) => ({
    code: e.code,
    name: e.name,
    description: e.description,
    requirement_ids: e.requirementIds,
    is_project_management: e.isPm,
    acceptance_criteria: e.criteria,
    effort_hours: e.effort,
  }));
  const lines = sent.map((v) => `${v.id} [${v.title}] ${v.detail}`
    + (v.repeats ? ` (Bu ihlal ${v.repeats} turdur sürüyor; öncekinden farklı bir çözüm uygula.)` : ""));
  const warnings = result.issues
    .filter((i) => i.severity === "warn" && i.repairable !== false)
    .map((i) => `- ${i.title}: ${i.items.join("; ")}`);
  return buildPrompt("repair", [
    ["gereksinimler", requirementData(extraction)],
    ["onceki_wbs", JSON.stringify(previous)],
    ["ihlaller", lines.join("\n")],
    ...(warnings.length ? [["uyarilar", warnings.join("\n")]] : []),
  ], wbsValues(extraction), "wbs");
}

export function auditPrompt(extraction, result) {
  const elements = result.nodes.map((n) => ({
    code: n.code,
    name: n.name,
    description: n.description,
    ...(n.children.length ? {} : { requirement_ids: n.requirementIds, acceptance_criteria: n.criteria }),
  }));
  // Her bağ ayrıca tek satırda verilir; hakem tek tek kontrol edebilsin.
  const text = new Map(extraction.requirements.map((r) => [r.id, r.text]));
  const links = result.nodes.filter((n) => !n.children.length).flatMap((n) =>
    n.requirementIds.filter((id) => text.has(id)).map((id) => `${n.code} ${n.name} -> ${id}: ${text.get(id)}`));
  return buildPrompt("audit", [
    ["gereksinimler", requirementData(extraction)],
    ["wbs", JSON.stringify(elements)],
    ["baglantilar", links.join("\n")],
  ], { linkCount: links.length });
}

/* ---------- Ayrıştırma ---------- */

export function parseJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) throw new Error("Yanıtta JSON nesnesi bulunamadı.");
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch (error) {
    throw new Error(`Model geçerli JSON üretmedi: ${error.message}`);
  }
}

const asText = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const asList = (value) => (Array.isArray(value) ? value.map(asText).filter(Boolean) : []);

function normalize(text) {
  return text.normalize("NFKC").replace(/-\s*\n\s*/g, "").replace(/\s+/g, " ").toLocaleLowerCase("tr").trim();
}

export const requirementId = (n) => `R-${String(n).padStart(3, "0")}`;

export function readRequirements(json, doc) {
  if (!Array.isArray(json.requirements) || !json.requirements.length) {
    throw new Error("JSON içinde 'requirements' listesi yok veya boş. Model istenen biçime uymadı; 'JSON çıktı modu' açık olsun, yerel modellerde bağlam penceresini büyütün.");
  }
  const source = normalize(doc.text);
  // Satır sonu tirelemesi birebir eşleşmeyi bozmasın diye ikinci bir karşılaştırma.
  const compact = source.replace(/[\s-]/g, "");
  const requirements = json.requirements.map((item, i) => {
    const text = asText(item?.text);
    if (!text) throw new Error(`${i + 1}. gereksinimde 'text' eksik.`);
    const quote = asText(item.source_quote);
    const needle = normalize(quote);
    return {
      id: requirementId(i + 1),
      text,
      type: TYPE_LABELS[item.type] ? item.type : "functional",
      page: Number.isInteger(item.page) ? item.page : null,
      quote,
      verified: Boolean(needle) && (source.includes(needle) || compact.includes(needle.replace(/[\s-]/g, ""))),
    };
  });
  return { projectName: asText(json.project_name) || doc.name, requirements };
}

export function readWbs(json) {
  if (!Array.isArray(json.elements) || !json.elements.length) {
    throw new Error("JSON içinde 'elements' listesi yok veya boş.");
  }
  const elements = json.elements.map((item, i) => {
    const code = asText(item?.code).replace(/(\.0)+$/, "").replace(/\.$/, "");
    const name = asText(item?.name);
    if (!/^\d+(\.\d+)*$/.test(code) || !name) throw new Error(`${i + 1}. WBS öğesinin kodu veya adı geçersiz.`);
    return {
      code,
      name,
      description: asText(item.description),
      requirementIds: [...new Set(asList(item.requirement_ids))],
      isPm: item.is_project_management === true,
      criteria: asList(item.acceptance_criteria),
      effort: Math.max(0, Number(item.effort_hours) || 0),
    };
  });
  // Küçük modeller bazen yalnızca kökü döndürüyor; bu bir kırılım yapısı değildir.
  if (elements.length < 3) {
    throw new Error(`Model WBS'yi yarım bıraktı (yalnızca ${elements.length} öğe). Yeniden onaylayın veya daha güçlü bir model kullanın.`);
  }
  return { projectName: asText(json.project_name), elements, assumptions: asList(json.assumptions) };
}

/* ---------- Derleme ve %100 kuralı denetimi ---------- */

const byCode = (a, b) => a.code.localeCompare(b.code, "en", { numeric: true });
const parentCode = (code) => code.split(".").slice(0, -1).join(".");
// Kardeş grupları: kökler ve her öğenin alt öğeleri.
const siblingGroups = ({ roots, nodes }) => [roots, ...nodes.map((n) => n.children)];

export function compile(wbs, requirements) {
  const nodes = [...wbs.elements].sort(byCode).map((e) => ({ ...e, children: [] }));
  const map = new Map();
  const duplicates = [];
  for (const node of nodes) {
    if (map.has(node.code)) duplicates.push(node.code);
    else map.set(node.code, node);
  }

  const roots = [];
  const orphans = [];
  for (const node of nodes) {
    const parts = node.code.split(".");
    node.level = parts.length;
    let parent = null;
    for (let n = parts.length - 1; n > 0 && !parent; n--) parent = map.get(parts.slice(0, n).join(".")) || null;
    if (parts.length > 1 && parent?.code !== parentCode(node.code)) orphans.push(node.code);
    (parent ? parent.children : roots).push(node);
  }

  const total = (node) => {
    node.totalEffort = node.children.length ? node.children.reduce((sum, c) => sum + total(c), 0) : node.effort;
    return node.totalEffort;
  };
  const effort = roots.reduce((sum, r) => sum + total(r), 0);

  const known = new Set(requirements.map((r) => r.id));
  const packages = nodes.filter((n) => !n.children.length);
  // Proje yönetimi dalındaki işaret alt öğelere de geçer.
  const inheritPm = (node, pm) => {
    node.isPm = node.isPm || pm;
    node.children.forEach((c) => inheritPm(c, node.isPm && node.level > 1));
  };
  roots.forEach((r) => inheritPm(r, false));

  const trace = new Map(requirements.map((r) => [r.id, []]));
  for (const p of packages) {
    for (const id of p.requirementIds) trace.get(id)?.push(p.code);
  }

  const uncovered = requirements.filter((r) => !trace.get(r.id).length).map((r) => r.id);
  const grounded = packages.filter((p) => p.isPm || p.requirementIds.some((id) => known.has(id)));
  const unknownIds = [...new Set(nodes.flatMap((n) => n.requirementIds).filter((id) => !known.has(id)))];

  const sameNames = [];
  for (const group of siblingGroups({ roots, nodes })) {
    const names = new Map();
    for (const child of group) {
      const key = normalize(child.name);
      if (names.has(key)) sameNames.push(`${names.get(key)} / ${child.code}`);
      else names.set(key, child.code);
    }
  }

  const issue = (severity, title, items, kind) => (items.length ? [{ severity, title, items, kind }] : []);
  const issues = [
    ...issue("error", "Hiçbir iş paketine bağlanmayan gereksinimler", uncovered, "uncovered"),
    ...issue("error", "Gereksinime dayanmayan iş paketleri", packages.filter((p) => !grounded.includes(p)).map((p) => `${p.code} ${p.name}`), "ungrounded"),
    ...issue("error", "Listede olmayan gereksinim kimlikleri", unknownIds, "unknown"),
    ...issue("error", "Tekrarlanan WBS kodları", duplicates, "duplicate"),
    ...issue("error", "Üst öğesi eksik kodlar", orphans, "orphan"),
    ...issue("error", "Tek kök yerine birden fazla kök", roots.length > 1 ? roots.map((r) => r.code) : [], "roots"),
    ...issue("warn", "Tek alt öğeli ayrıştırmalar", nodes.filter((n) => n.children.length === 1).map((n) => n.code)),
    ...issue("warn", "Aynı adı taşıyan kardeş öğeler (olası örtüşme)", sameNames),
    ...issue("warn", `${MAX_PACKAGE_HOURS} saati aşan iş paketleri`, packages.filter((p) => p.effort > MAX_PACKAGE_HOURS).map((p) => `${p.code} (${p.effort} saat)`)),
    // WBS'yi yeniden üretmek bunu düzeltmez; düzeltme turuna gönderilmez.
    ...issue("warn", "Kaynak alıntısı şartnamede bulunamayan gereksinimler", requirements.filter((r) => r.verified === false).map((r) => r.id))
      .map((i) => ({ ...i, repairable: false })),
  ];

  return {
    nodes,
    roots,
    trace,
    issues,
    metrics: {
      requirements: requirements.length,
      elements: nodes.length,
      packages: packages.length,
      depth: Math.max(...nodes.map((n) => n.level)),
      effort,
      coverage: (requirements.length - uncovered.length) / requirements.length,
      groundedness: grounded.length / packages.length,
    },
  };
}

/* ---------- İhlal giderme ---------- */

/**
 * %100 kuralı ihlalleri tek tek ve ayrıntılı: [{ id, key, title, detail, semantic }]
 * key turlar arasında aynı ihlali tanır; semantic olanlar yalnızca hakemle doğrulanabilir.
 */
export function violations(extraction, result, audit) {
  const text = new Map(extraction.requirements.map((r) => [r.id, r.text]));
  const node = new Map(result.nodes.map((n) => [n.code, n]));
  const label = (code) => `${code} ${node.get(code)?.name ?? ""}`.trim();
  const describe = {
    uncovered: (id) => `${id}: "${text.get(id)}" hiçbir iş paketinin requirement_ids listesinde yok.`,
    ungrounded: (item) => `${item}: hiçbir geçerli gereksinime dayanmıyor. Açıklaması: ${node.get(item.split(" ")[0])?.description || "-"}`,
    unknown: (id) => `${id} gereksinim listesinde yok; şu öğelerde kullanılmış: ${result.nodes.filter((n) => n.requirementIds.includes(id)).map((n) => label(n.code)).join(", ")}.`,
    duplicate: (code) => `${code} kodu birden fazla öğede kullanılmış.`,
    orphan: (code) => `${label(code)}: üst öğesi listede yok.`,
    roots: (code) => `${label(code)}: tek kök olması gerekirken ayrı bir kök olarak verilmiş.`,
  };
  return [
    ...result.issues.filter((i) => i.severity === "error").flatMap((i) => i.items.map((item) =>
      ({ key: `${i.kind}:${item}`, title: i.title, detail: describe[i.kind](item), semantic: false }))),
    ...(audit?.overlaps || []).map((o) =>
      ({ key: `overlap:${o.a}|${o.b}`, title: "Anlamsal örtüşme", detail: `${label(o.a)} ve ${label(o.b)}: ${o.reason}`, semantic: true })),
    ...(audit?.gaps || []).map((g) => ({
      key: `gap:${g.id}`,
      title: "Tam karşılanmayan gereksinim",
      detail: `${g.id}: "${text.get(g.id)}" gereksinimi ${result.trace.get(g.id).map(label).join(", ") || "hiçbir iş paketi"} ile tam karşılanmıyor: ${g.reason}`,
      semantic: true,
    })),
    ...(audit?.links || []).map((l) => ({
      key: `link:${l.code}|${l.id}`,
      title: "İlgisiz bağlantı",
      detail: `${label(l.code)} paketine ${l.id} ("${text.get(l.id)}") yazılmış, ancak paket bu gereksinimi karşılamıyor: ${l.reason} Bu kimliği paketten çıkar.`,
      semantic: true,
    })),
  ].map((v, i) => ({ id: `V${i + 1}`, ...v }));
}

/** Modelin ihlal başına değerlendirmesi: { V1: { evaluation, valid, action } } */
export function readResponses(json) {
  const list = Array.isArray(json.violation_responses) ? json.violation_responses : [];
  return Object.fromEntries(list.map((r) =>
    [asText(r?.violation_id), { evaluation: asText(r?.evaluation), valid: r?.is_valid !== false, action: asText(r?.action) }]));
}

/** Gönderilen bir ihlalin güncel durumu; current: şimdiki violations() çıktısı. */
export function violationStatus(violation, current, audit) {
  if (current.some((v) => v.key === violation.key)) return { label: "sürüyor", kind: "warn" };
  if (violation.semantic && !audit) return { label: "hakem doğrulaması bekliyor", kind: "" };
  return { label: "giderildi", kind: "ok" };
}

/* ---------- Anlamsal denetim ve hüküm ---------- */

export function readAudit(json, result) {
  if (![json.link_checks, json.overlaps, json.coverage_gaps].every(Array.isArray)) {
    throw new Error("JSON içinde 'link_checks', 'overlaps' veya 'coverage_gaps' listesi yok.");
  }
  const codes = new Set(result.nodes.map((n) => n.code));
  const pairs = new Map();
  let ignored = 0;
  for (const item of json.overlaps) {
    if (item?.is_overlap === false) continue;
    const [a, b] = [asText(item?.code_a), asText(item?.code_b)].sort();
    // Yalnızca gerçekten var olan kardeş çiftleri say.
    if (a !== b && codes.has(a) && codes.has(b) && parentCode(a) === parentCode(b)) pairs.set(`${a}|${b}`, { a, b, reason: asText(item.reason) });
    else ignored++;
  }
  const gaps = new Map();
  for (const item of json.coverage_gaps) {
    if (item?.is_gap === false) continue;
    const id = asText(item?.requirement_id);
    if (result.trace.has(id)) gaps.set(id, { id, reason: asText(item.reason) });
    else ignored++;
  }
  // Denetlenecek bağlar: WBS'de gerçekten kurulmuş (iş paketi, gereksinim) çiftleri.
  const expected = new Set([...result.trace].flatMap(([id, codes]) => codes.map((code) => `${code}|${id}`)));
  const links = new Map();
  const checked = new Set();
  for (const item of json.link_checks) {
    const code = asText(item?.code).split(" ")[0];
    const id = asText(item?.requirement_id);
    const key = `${code}|${id}`;
    if (!expected.has(key)) {
      ignored++;
      continue;
    }
    checked.add(key);
    if (item.is_relevant === false) links.set(key, { code, id, reason: asText(item.reason) });
  }
  const siblingPairs = siblingGroups(result).reduce((sum, g) => sum + (g.length * (g.length - 1)) / 2, 0);
  return {
    overlaps: [...pairs.values()],
    gaps: [...gaps.values()],
    links: [...links.values()],
    linkRate: expected.size ? links.size / expected.size : 0,
    unchecked: expected.size - checked.size,
    ignored,
    overlapRate: siblingPairs ? pairs.size / siblingPairs : 0,
  };
}

/** %100 kuralı hükmü: "ok" | "fail" | "unverified" (anlamsal denetim yapılmadı). */
export function verdict(result, audit) {
  const structural = result.metrics.coverage === 1 && result.metrics.groundedness === 1
    && !result.issues.some((i) => i.severity === "error");
  if (!structural) return "fail";
  if (!audit) return "unverified";
  if (audit.overlaps.length || audit.gaps.length || audit.links.length) return "fail";
  return audit.unchecked ? "unverified" : "ok";
}

/* ---------- Ekran ve PDF raporunun ortak içeriği ---------- */

export const VERDICTS = {
  ok: { kind: "ok", text: "%100 kuralı: yapısal ve anlamsal denetimlerde ihlal bulunmadı." },
  fail: { kind: "err", text: "%100 kuralı: ihlal var." },
  unverified: { kind: "warn", text: "%100 kuralı: yapısal denetim geçti; anlamsal denetim yapılmadı veya eksik kaldı." },
};
export const DISCLAIMER = "Denetim yalnızca listedeki gereksinimlere göre yapılır; şartnamede olup listeye girmeyen veya örtük işleri kanıtlayamaz. LLM hakem de yanılabilir; uzman incelemesi gerekir. Efor değerleri modelin tahminidir.";

/** Yapısal bulgular ve hakem bildirimleri: [{ severity, title, items }] */
export function findings(result, audit) {
  const judged = (title, items) => (items.length ? [{ severity: "error", title, items }] : []);
  return [
    ...result.issues,
    ...judged("Anlamsal örtüşme (LLM hakem)", (audit?.overlaps || []).map((o) => `${o.a} ↔ ${o.b}: ${o.reason}`)),
    ...judged("Tam karşılanmayan gereksinimler (LLM hakem)", (audit?.gaps || []).map((g) => `${g.id}: ${g.reason}`)),
    ...judged("İlgisiz bağlantılar (LLM hakem)", (audit?.links || []).map((l) => `${l.code} → ${l.id}: ${l.reason}`)),
  ];
}

export const ROUND_HEADERS = ["Tur", "Kapsama", "Dayanaklılık", "Hata türü", "İş paketi"];
export const roundRows = (rounds) => rounds.map((r, i) =>
  [i === 0 ? "İlk üretim" : `Düzeltme ${i}`, percent(r.coverage), percent(r.groundedness), String(r.errors), String(r.packages)]);

export function quoteStatus({ verified }) {
  if (verified === null) return { label: "elle eklendi", kind: "" };
  return verified ? { label: "doğrulandı", kind: "ok" } : { label: "bulunamadı", kind: "warn" };
}

/** [[tür etiketi, adet]] */
export const typeCounts = (requirements) =>
  Object.entries(TYPE_LABELS).map(([type, label]) => [label, requirements.filter((r) => r.type === type).length]);
