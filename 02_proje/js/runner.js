// Ortak "promptu göster → onay al → çalıştır → kaydet" bileşeni.
import { PROVIDERS, validateConfig, buildStreamRequest, streamChat, ollamaContextLength } from "./llm.js";
import { parseJson } from "./wbs.js";
import { $, el, setStatus as showStatus, number } from "./dom.js";

export function createRunner(mount, getConfig, logMount = mount) {
  let pending = null; // onay bekleyen veya çalışan adım
  let controller = null;

  const title = el("h3");
  const userPrompt = el("textarea", { rows: "14", spellcheck: "false", "data-role": "user" });
  const target = el("p", { class: "target" });
  const ollamaWarn = el("p", { class: "status warn" }, "Ollama'nın varsayılan 4096 tokenlik bağlamı bu iş için yetmeyebilir; metin sessizce kırpılır. Daha geniş bağlamlı bir model kullanın (README: Ollama).");
  const jsonMode = el("input", { type: "checkbox" });
  jsonMode.checked = true;
  const approve = el("button", { type: "button", "data-role": "approve" }, "Onayla ve çalıştır");
  const cancel = el("button", { type: "button", class: "secondary", "data-role": "cancel" }, "Vazgeç");
  const approval = el("div", { class: "approval" }, title,
    el("label", {}, "Kullanıcı promptu (düzenleyebilirsiniz)", userPrompt),
    el("label", { class: "check" }, jsonMode, "API'nin JSON çıktı modunu kullan (sağlayıcı hata verirse kapatın)"),
    target, ollamaWarn, el("div", { class: "actions" }, approve, cancel));
  const status = el("p", { class: "status", role: "status" });
  const stop = el("button", { type: "button", class: "secondary", "data-role": "stop" }, "Durdur");
  const logList = el("ul", { class: "log" });
  const responses = el("div", { class: "responses" });
  const progress = el("details", { class: "progress" }, el("summary", {}, "Çalışma kaydı ve API yanıtları"), logList, responses);
  progress.open = true;
  mount.append(approval, status, el("div", { class: "actions" }, stop));
  logMount.append(progress);

  // Yan panel, çalışmanın başlayıp bittiğini bu olaydan öğrenir.
  const notify = (running) => document.dispatchEvent(new CustomEvent("ai-run", { detail: running }));

  function log(message, kind = "") {
    progress.hidden = false;
    logList.append(el("li", { class: kind }, el("time", {}, new Date().toLocaleTimeString("tr-TR")), ` ${message}`));
    logList.scrollTop = logList.scrollHeight;
  }

  const setStatus = (message, kind) => showStatus(status, message, kind);

  // Onay ekranında verinin tam olarak nereye gideceğini göster.
  function updateTarget() {
    if (approval.hidden) return;
    const config = getConfig();
    const tokens = Math.round(((pending?.system.length || 0) + userPrompt.value.length) / 3);
    const problem = validateConfig(config);
    target.textContent = problem
      ? `LLM ayarı eksik: ${problem}`
      : `Onaylarsanız bu metin, config/prompts.json içindeki sistem talimatıyla birlikte "${config.model}" modeline gönderilecek: ${PROVIDERS[config.provider].label}, ${config.baseUrl}. Yaklaşık ${number.format(tokens)} girdi tokeni; ücretli servislerde ücretlendirilir.`;
    ollamaWarn.hidden = !(config.provider === "ollama" && tokens > 2000);
    approve.disabled = Boolean(problem) || Boolean(controller);
  }

  function lock(running) {
    approve.disabled = cancel.disabled = userPrompt.readOnly = running;
    stop.hidden = !running;
  }

  /**
   * step: { title, system, user, schema, handle(json, record) → mesaj,
   *         onState(durum), onCancel() → boolean }
   */
  function propose(step) {
    pending = step;
    title.textContent = `${step.title}: promptu inceleyin ve onaylayın`;
    userPrompt.value = step.user;
    approval.hidden = false;
    updateTarget();
    step.onState?.("waiting");
    approval.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function execute() {
    const config = getConfig();
    if (!pending || validateConfig(config)) return updateTarget();

    const step = pending;
    const prompt = { system: step.system, user: userPrompt.value };
    const request = buildStreamRequest(config, { ...prompt, schema: step.schema, jsonMode: jsonMode.checked });
    const own = (controller = new AbortController());
    const alive = () => controller === own;

    lock(true);
    notify(true);
    progress.hidden = false;
    progress.open = true;
    step.onState?.("running");

    const output = el("pre", { tabindex: "0" });
    const box = el("details", {}, el("summary", {}, `${step.title}: API yanıtı`), output);
    box.open = true;
    responses.querySelectorAll("details").forEach((d) => (d.open = false));
    responses.append(box);

    log(`${step.title}: kullanıcı onayladı.`);
    // Anahtar içeren başlıklar kayda yazılmaz.
    const { messages, system, ...settings } = request.body;
    log(`POST ${request.url} | ayarlar: ${JSON.stringify(settings, (k, v) => (k === "schema" ? "(JSON şeması)" : v))}`);

    const started = Date.now();
    const tick = () => setStatus(`${step.title} çalışıyor... ${Math.round((Date.now() - started) / 1000)} sn, ${number.format(output.textContent.length)} karakter alındı.`);
    const ticker = setInterval(tick, 500);
    tick();

    try {
      const reply = await streamChat(config, request, {
        signal: own.signal,
        onEvent: (message) => alive() && log(message),
        onText: (text) => {
          if (!alive()) return;
          output.textContent = text;
          output.scrollTop = output.scrollHeight;
        },
      });
      if (!alive()) return;
      log(`Yanıt tamamlandı: ${number.format((Date.now() - started) / 1000)} sn, bitiş nedeni: ${reply.stopReason || "belirtilmedi"}, token (girdi/çıktı): ${reply.inputTokens ?? "?"} / ${reply.outputTokens ?? "?"}.`);

      let contextWarning = "";
      if (config.provider === "ollama") {
        const limit = await ollamaContextLength(config);
        if (!alive()) return;
        const used = (reply.inputTokens ?? 0) + (reply.outputTokens ?? 0);
        if (limit && used >= limit) {
          contextWarning = `Uyarı: ${number.format(used)} token, modelin ${number.format(limit)} tokenlik bağlamını aştı; sonuç eksik veya hatalı olabilir.`;
          log(contextWarning, "err");
        }
      }

      const record = {
        stage: step.title,
        finishedAt: new Date().toISOString(),
        provider: config.provider,
        baseUrl: config.baseUrl,
        requestedModel: config.model,
        servedModel: reply.model,
        durationMs: Date.now() - started,
        usage: { inputTokens: reply.inputTokens, outputTokens: reply.outputTokens },
        contextWarning,
        prompt,
        rawResponse: reply.text,
      };
      const json = parseJson(reply.text);
      approval.hidden = true;
      pending = null;
      let message;
      try {
        message = step.handle(json, record);
      } catch (error) {
        pending = step;
        approval.hidden = false;
        throw error;
      }
      log(`JSON ayrıştırıldı. ${message}`, "ok");
      setStatus(`${message} ${contextWarning}`, contextWarning ? "warn" : "ok");
    } catch (error) {
      if (!alive()) return;
      log(error.message, "err");
      setStatus(`${error.message} Düzeltip yeniden onaylayabilirsiniz.`, "err");
      step.onState?.("error");
    } finally {
      clearInterval(ticker);
      if (alive()) {
        controller = null;
        lock(false);
        notify(false);
        updateTarget();
      }
    }
  }

  function close() {
    pending = null;
    approval.hidden = true;
  }

  function reset() {
    if (controller) notify(false);
    controller?.abort();
    controller = null;
    lock(false);
    close();
    progress.hidden = true;
    logList.replaceChildren();
    responses.replaceChildren();
    setStatus("");
  }

  approve.addEventListener("click", execute);
  cancel.addEventListener("click", () => {
    if (pending?.onCancel && !pending.onCancel()) return;
    close();
  });
  stop.addEventListener("click", () => controller?.abort());
  userPrompt.addEventListener("input", updateTarget);
  for (const type of ["input", "change", "click"]) $("llm-form").addEventListener(type, updateTarget);
  reset();

  return {
    propose,
    close,
    reset,
    log,
    setStatus,
    get busy() {
      return Boolean(controller);
    },
  };
}
