// Promptları config/prompts.json dosyasından okur ve veriyle birleştirir.

const REQUIRED = ["requirements.system", "requirements.task", "wbs.system", "wbs.task", "repair.task",
  "audit.system", "audit.task"];

let config = {};
/** Dosya okunamazsa açıklaması; sorun yoksa null. */
export let promptError = null;

const lookup = (path) => path.split(".").reduce((node, key) => node?.[key], config);

try {
  // "no-store": dosyada yapılan değişiklik sayfa yenilenince hemen geçerli olsun.
  const response = await fetch(new URL("../config/prompts.json", import.meta.url), { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  config = await response.json();
  const missing = REQUIRED.filter((path) => !lookup(path)?.length);
  if (missing.length) throw new Error(`eksik alanlar: ${missing.join(", ")}`);
} catch (error) {
  promptError = `config/prompts.json okunamadı (${error.message}).`;
}

function fill(template, values) {
  const text = Array.isArray(template) ? template.join("\n") : template;
  return text.replace(/\{\{(\w+)\}\}/g, (match, key) => values[key] ?? match);
}

/**
 * Sabit talimat sistem promptunda, değişen veri kullanıcı promptunda; görev cümlesi verinin sonunda.
 * blocks: [[etiket, içerik]], values: yer tutucu değerleri, systemName: başka adımın sistem promptu.
 */
export function buildPrompt(name, blocks, values = {}, systemName = name) {
  if (promptError) throw new Error(promptError);
  const data = blocks.map(([tag, content]) => `<${tag}>\n${content}\n</${tag}>`);
  return {
    system: fill(config[systemName].system, values),
    user: [...data, fill(config[name].task, values)].join("\n\n"),
  };
}
