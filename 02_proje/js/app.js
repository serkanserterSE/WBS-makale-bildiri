// Arayüz olayları.
import { PROVIDERS, loadSettings, saveSettings, forgetKeys, validateConfig, listModels, buildStreamRequest, streamChat } from "./llm.js";
import { readPdf } from "./pdf-reader.js";
import { initPipeline } from "./pipeline.js";
import { createStepper } from "./stepper.js";
import { initSidebars } from "./sidebars.js";
import { promptError } from "./prompts.js";
import { $, setStatus, setBadge, number } from "./dom.js";

/* ---------- LLM bağlantısı ---------- */

const settings = loadSettings();
let llmRun = 0; // ayar değişince eski isteklerin sonucunu yok say

function currentConfig() {
  return {
    provider: $("provider").value,
    baseUrl: $("baseUrl").value.trim(),
    apiKey: $("apiKey").value.trim(),
    model: $("model").value.trim(),
  };
}

// Formdaki değerleri seçili sağlayıcının profiline yazar (bellekte).
function stash() {
  const { baseUrl, apiKey, model } = currentConfig();
  settings.profiles[settings.provider] = { baseUrl, model };
  settings.keys[settings.provider] = apiKey;
}

function showProvider(id) {
  const preset = PROVIDERS[id];
  const profile = settings.profiles[id] || {};
  $("baseUrl").value = profile.baseUrl ?? preset.baseUrl;
  $("model").value = profile.model ?? preset.model;
  $("apiKey").value = settings.keys[id] || "";
  $("apiKey").placeholder = preset.needsKey ? "Zorunlu" : "İsteğe bağlı";
  $("providerHint").textContent = preset.hint;
  $("modelList").replaceChildren();
}

function resetConnectionState() {
  llmRun++;
  setBadge($("llm-rozet"), "Test edilmedi");
  setStatus($("llm-durum"), "");
}

function persist() {
  stash();
  settings.remember = $("remember").checked;
  saveSettings(settings);
}

async function runLlmAction(button, pending, action, { requireModel }) {
  const config = currentConfig();
  const problem = validateConfig(config, { requireModel });
  if (problem) return setStatus($("llm-durum"), problem, "err");

  const run = ++llmRun;
  button.disabled = true;
  setStatus($("llm-durum"), pending);
  try {
    const apply = await action(config);
    if (run === llmRun) apply();
  } catch (error) {
    if (run === llmRun) {
      setStatus($("llm-durum"), error.message, "err");
      setBadge($("llm-rozet"), "Bağlantı hatası", "err");
    }
  } finally {
    button.disabled = false;
  }
}

for (const [id, preset] of Object.entries(PROVIDERS)) {
  $("provider").add(new Option(preset.label, id));
}
$("provider").value = settings.provider;
$("remember").checked = settings.remember;
showProvider(settings.provider);

$("provider").addEventListener("change", () => {
  stash();
  settings.provider = $("provider").value;
  showProvider(settings.provider);
  resetConnectionState();
});

for (const id of ["baseUrl", "apiKey", "model"]) {
  $(id).addEventListener("input", resetConnectionState);
}

$("toggleKey").addEventListener("click", () => {
  const hidden = $("apiKey").type === "password";
  $("apiKey").type = hidden ? "text" : "password";
  $("toggleKey").textContent = hidden ? "Gizle" : "Göster";
});

$("llm-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const problem = validateConfig(currentConfig());
  if (problem) return setStatus($("llm-durum"), problem, "err");
  persist();
  setStatus($("llm-durum"), "Ayarlar kaydedildi.", "ok");
});

// Seçim kaldırılınca anahtarın kalıcı kopyası hemen silinsin.
$("remember").addEventListener("change", persist);

$("forgetBtn").addEventListener("click", () => {
  forgetKeys();
  settings.keys = {};
  $("apiKey").value = "";
  resetConnectionState();
  setStatus($("llm-durum"), "Kayıtlı API anahtarları silindi.", "ok");
});

$("fetchModels").addEventListener("click", () =>
  runLlmAction($("fetchModels"), "Modeller alınıyor...", async (config) => {
    const models = await listModels(config);
    return () => {
      $("modelList").replaceChildren(...models.map((m) => new Option(m, m)));
      setStatus($("llm-durum"), models.length
        ? `${models.length} model bulundu. Model kutusunu temizleyip listeden seçebilirsiniz.`
        : "Sunucu model listesi döndürmedi.", models.length ? "ok" : "warn");
    };
  }, { requireModel: false }));

$("testBtn").addEventListener("click", () =>
  runLlmAction($("testBtn"), "Bağlantı test ediliyor...", async (config) => {
    // Test, üretimde kullanılan akışlı çağrının aynısını dener.
    const request = buildStreamRequest(config, { user: "Bağlantı testi. Yalnızca 'tamam' yaz." });
    const reply = await streamChat(config, request, { signal: AbortSignal.timeout(60_000) });
    return () => {
      persist();
      setBadge($("llm-rozet"), "Bağlı", "ok");
      setStatus($("llm-durum"), `Bağlantı başarılı (${reply.model}). Ayarlar kaydedildi.`, "ok");
    };
  }, { requireModel: true }));

/* ---------- PDF şartname ve WBS ---------- */

let stepper = null;
const refreshSteps = () => stepper?.refresh();
const pipeline = initPipeline(currentConfig, { onChange: refreshSteps });
let pdfRun = 0;

function clearDocument() {
  pipeline.setDocument(null);
  $("sonuc").hidden = true;
  $("onizleme").textContent = "";
  $("fileInput").value = "";
  setBadge($("pdf-rozet"), "Dosya yok");
}

async function handleFiles(files) {
  if (!files.length) return;
  const run = ++pdfRun;
  const [file] = files;
  clearDocument();
  setStatus($("pdf-durum"), "PDF okunuyor...");

  try {
    const doc = await readPdf(file, (n, total) => {
      if (run === pdfRun) setStatus($("pdf-durum"), `Sayfa ${n} / ${total} okunuyor...`);
    });
    if (run !== pdfRun) return;

    if (!doc.text) {
      setBadge($("pdf-rozet"), "Metin yok", "err");
      setStatus($("pdf-durum"), "PDF'de seçilebilir metin yok (taranmış görüntü olabilir). Metin tabanlı bir PDF yükleyin.", "err");
      return;
    }

    pipeline.setDocument(doc);
    $("stat-ad").textContent = doc.name;
    $("stat-sayfa").textContent = number.format(doc.pageCount);
    $("stat-kelime").textContent = number.format(doc.text.split(/\s+/).length);
    $("stat-karakter").textContent = number.format(doc.text.length);
    $("onizleme").textContent = doc.pages
      .map((text, i) => `--- Sayfa ${i + 1} ---\n${text}`)
      .join("\n\n");
    $("sonuc").hidden = false;
    setBadge($("pdf-rozet"), "Hazır", "ok");

    const empty = doc.pages.filter((p) => !p).length;
    setStatus($("pdf-durum"), empty
      ? `Okundu, ancak ${empty} sayfada metin bulunamadı (görüntü olabilir).`
      : "Şartname okundu.", empty ? "warn" : "ok");
  } catch (error) {
    if (run !== pdfRun) return;
    setBadge($("pdf-rozet"), "Okunamadı", "err");
    setStatus($("pdf-durum"), error.message, "err");
  }
}

$("fileInput").addEventListener("change", (event) => handleFiles(event.target.files));

$("clearBtn").addEventListener("click", () => {
  pdfRun++;
  clearDocument();
  setStatus($("pdf-durum"), "");
});

const dropzone = $("dropzone");
for (const type of ["dragenter", "dragover"]) {
  dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    dropzone.classList.add("over");
  });
}
for (const type of ["dragleave", "drop"]) {
  dropzone.addEventListener(type, () => dropzone.classList.remove("over"));
}
dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  handleFiles(event.dataTransfer.files);
});
// Alan dışına bırakılan dosyanın sayfayı terk ettirmesini engelle.
for (const type of ["dragover", "drop"]) {
  window.addEventListener(type, (event) => event.preventDefault());
}

/* ---------- Aşamalar ---------- */

stepper = createStepper($("stepper"), $("step-nav"), [
  { title: "Şartname", section: $("step-pdf"), done: () => pipeline.hasDocument },
  {
    title: "Gereksinimler",
    section: $("step-req"),
    locked: () => promptError || (pipeline.hasDocument ? null : "Önce şartname PDF'ini yükleyin."),
    done: () => pipeline.hasRequirements,
    enter: pipeline.enterRequirements,
  },
  {
    title: "WBS ve denetim",
    section: $("step-wbs"),
    locked: () => (pipeline.hasRequirements ? null : "Önce gereksinimleri çıkarın."),
    done: () => pipeline.hasWbs,
    enter: pipeline.enterWbs,
  },
]);

// Kapsam takibi kaldırıldı; eski sürümden kalan kayıt temizlenir.
localStorage.removeItem("wbs.scope");

const sidebars = initSidebars({
  isConfigured: () => !validateConfig(currentConfig()),
  onConfigClose: persist,
});
for (const type of ["input", "change", "click"]) $("llm-form").addEventListener(type, sidebars.refresh);
if (promptError) {
  setStatus($("llm-durum"), promptError, "err");
  sidebars.show("llm");
}
