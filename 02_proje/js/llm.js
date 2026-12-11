// LLM sağlayıcıları, ayarların saklanması ve API çağrıları.

export const PROVIDERS = {
  anthropic: {
    label: "Anthropic (Claude)",
    type: "anthropic",
    baseUrl: "https://api.anthropic.com",
    model: "claude-opus-5-5",
    needsKey: true,
    hint: "Anahtar Claude Console üzerinden alınır.",
  },
  openai: {
    label: "OpenAI",
    type: "openai",
    baseUrl: "https://api.openai.com/v1",
    model: "",
    needsKey: true,
    hint: "Model adını 'Modelleri getir' ile listeden seçebilirsiniz.",
  },
  gemini: {
    label: "Google Gemini",
    type: "openai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "",
    needsKey: true,
    hint: "Gemini'nin OpenAI uyumlu uç noktası kullanılır.",
  },
  ollama: {
    label: "Ollama (yerel)",
    type: "openai",
    baseUrl: "http://localhost:11434/v1",
    model: "",
    needsKey: false,
    hint: "Ollama'nın bilgisayarınızda çalışıyor olması gerekir. Anahtar gerekmez.",
  },
  custom: {
    label: "Özel (OpenAI uyumlu)",
    type: "openai",
    baseUrl: "",
    model: "",
    needsKey: false,
    hint: "/chat/completions uç noktası sunan herhangi bir servis.",
  },
};

const SETTINGS_KEY = "wbs.llm.settings";
const SECRETS_KEY = "wbs.llm.keys";

// Sunucu tarafında "fallbacks: default" destekleyen Claude modelleri:
// güvenlik filtresi isteği reddederse API başka bir modelle yeniden dener.
const FALLBACK_MODELS = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5",
  "claude-opus-5", "claude-sonnet-5-5"];

function readJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key)) || {};
  } catch {
    return {};
  }
}

export function loadSettings() {
  const settings = readJson(localStorage, SETTINGS_KEY);
  const remember = Boolean(settings.remember);
  return {
    provider: PROVIDERS[settings.provider] ? settings.provider : "anthropic",
    remember,
    profiles: settings.profiles || {},
    keys: readJson(remember ? localStorage : sessionStorage, SECRETS_KEY),
  };
}

export function saveSettings({ provider, remember, profiles, keys }) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ provider, remember, profiles }));
  const [target, other] = remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
  target.setItem(SECRETS_KEY, JSON.stringify(keys));
  other.removeItem(SECRETS_KEY);
}

export function forgetKeys() {
  localStorage.removeItem(SECRETS_KEY);
  sessionStorage.removeItem(SECRETS_KEY);
}

export function validateConfig(config, { requireModel = true } = {}) {
  let url;
  try {
    url = new URL(config.baseUrl);
  } catch {
    return "Geçerli bir API adresi girin.";
  }
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    return "API adresi https olmalı (yalnızca localhost için http kullanılabilir).";
  }
  if (PROVIDERS[config.provider].needsKey && !config.apiKey) return "API anahtarını girin.";
  if (requireModel && !config.model) return "Model adını girin.";
  return null;
}

function headers(config) {
  const h = { "content-type": "application/json" };
  if (isAnthropic(config)) {
    h["x-api-key"] = config.apiKey;
    h["anthropic-version"] = "2023-06-01";
    // Tarayıcıdan doğrudan çağrıya izin veren başlık.
    h["anthropic-dangerous-direct-browser-access"] = "true";
  } else if (config.apiKey) {
    h.authorization = `Bearer ${config.apiKey}`;
  }
  return h;
}

const trimSlash = (url) => url.replace(/\/+$/, "");
const isAnthropic = (config) => PROVIDERS[config.provider].type === "anthropic";

const UNREACHABLE = "Sunucuya ulaşılamadı. Adresi, internet bağlantısını ve CORS iznini kontrol edin.";
const TIMED_OUT = "Sunucu zamanında yanıt vermedi.";
const HTTP_REASONS = { 401: "Anahtar geçersiz", 403: "Erişim reddedildi", 404: "Adres veya model bulunamadı", 429: "İstek sınırı aşıldı" };

function httpError(response, body) {
  // Bazı servisler hatayı dizi içinde döndürür.
  const err = (Array.isArray(body) ? body[0] : body)?.error;
  const detail = err?.message || (typeof err === "string" ? err : response.statusText);
  return new Error(`${HTTP_REASONS[response.status] || "API hatası"} (HTTP ${response.status}): ${detail}`);
}

async function request(url, options, timeoutMs) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new Error(error.name === "TimeoutError" ? TIMED_OUT : UNREACHABLE);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw httpError(response, body);
  if (!body) throw new Error("Sunucudan JSON yanıtı alınamadı. API adresini kontrol edin.");
  return body;
}

export async function listModels(config) {
  const base = trimSlash(config.baseUrl);
  const url = isAnthropic(config)
    ? `${base}/v1/models?limit=100`
    : `${base}/models`;
  const body = await request(url, { headers: headers(config) }, 30_000);
  return (body.data || []).map((m) => m.id.replace(/^models\//, "")).sort();
}

/* ---------- Akışlı (streaming) çağrı ---------- */

const IDLE_TIMEOUT_MS = 300_000; // bu süre boyunca hiç veri gelmezse vazgeç

/** Gönderilecek isteği hazırlar; anahtar yalnızca başlıklarda bulunur. */
export function buildStreamRequest(config, { system, user, schema, jsonMode }) {
  const base = trimSlash(config.baseUrl);
  const h = headers(config);

  if (isAnthropic(config)) {
    const official = new URL(base).hostname === "api.anthropic.com";
    const body = {
      model: config.model,
      max_tokens: 64000,
      stream: true,
      system,
      messages: [{ role: "user", content: user }],
    };
    if (jsonMode && official && schema) body.output_config = { format: { type: "json_schema", schema } };
    if (official && FALLBACK_MODELS.includes(config.model)) {
      h["anthropic-beta"] = "server-side-fallback-2026-07-01";
      body.fallbacks = "default";
    }
    return { url: `${base}/v1/messages`, headers: h, body };
  }

  const body = {
    model: config.model,
    stream: true,
    messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: user }],
  };
  // Özel servisler bu alanları tanımayabilir.
  if (config.provider !== "custom") {
    body.stream_options = { include_usage: true };
    if (jsonMode) body.response_format = { type: "json_object" };
  }
  if (config.provider === "ollama") {
    // Yerel küçük modellerde uzun "düşünme" metni bağlamı doldurup talimatları düşürüyor.
    body.reasoning_effort = "none";
    // Ollama JSON şemasını zorunlu tutabiliyor; yalnızca "geçerli JSON" istemek yetmiyor.
    if (jsonMode && schema) {
      body.response_format = { type: "json_schema", json_schema: { name: "result", strict: true, schema } };
    }
  }
  return { url: `${base}/chat/completions`, headers: h, body };
}

async function* sseData(stream) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += done ? "\n" : value;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
    if (done) return;
  }
}

/**
 * İsteği gönderir ve yanıtı parça parça iletir.
 * onEvent(mesaj): aşama bilgisi, onText(toplamMetin): gelen yanıt.
 */
export async function streamChat(config, request_, { signal, onEvent = () => {}, onText = () => {} } = {}) {
  const { url, headers: h, body } = request_;
  const anthropic = isAnthropic(config);
  const idle = new AbortController();
  let timer;
  const touch = () => {
    clearTimeout(timer);
    timer = setTimeout(() => idle.abort(), IDLE_TIMEOUT_MS);
  };
  const combined = signal ? AbortSignal.any([signal, idle.signal]) : idle.signal;
  const result = { text: "", model: config.model, stopReason: null, inputTokens: null, outputTokens: null };

  try {
    touch();
    let response;
    try {
      response = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(body), signal: combined });
    } catch (error) {
      if (combined.aborted) throw error;
      throw new Error(UNREACHABLE);
    }
    if (!response.ok) throw httpError(response, await response.json().catch(() => null));
    onEvent(`Sunucu yanıt verdi (HTTP ${response.status}); akış bekleniyor.`);

    let finished = false;
    let writing = false;
    let thinking = false;
    const append = (piece) => {
      if (!piece) return;
      if (!writing) {
        writing = true;
        onEvent("Model yanıtı yazmaya başladı.");
      }
      result.text += piece;
      onText(result.text);
    };

    for await (const data of sseData(response.body)) {
      touch();
      if (data === "[DONE]") {
        finished = true;
        continue;
      }
      let event;
      try {
        event = JSON.parse(data);
      } catch {
        continue;
      }
      if (event.error) throw new Error(`Akış sırasında API hatası: ${event.error.message || event.error}`);

      if (anthropic) {
        if (event.type === "message_start") {
          result.model = event.message.model;
          result.inputTokens = event.message.usage?.input_tokens ?? null;
          onEvent(`Akış başladı (model: ${result.model}).`);
        } else if (event.type === "content_block_start") {
          const block = event.content_block;
          if (block.type === "thinking") onEvent("Model düşünüyor...");
          if (block.type === "fallback") {
            result.model = block.to?.model || result.model;
            onEvent(`İstek yedek modele aktarıldı: ${result.model}.`);
          }
          if (block.type === "text") append(block.text);
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          append(event.delta.text);
        } else if (event.type === "message_delta") {
          result.stopReason = event.delta.stop_reason ?? result.stopReason;
          result.outputTokens = event.usage?.output_tokens ?? result.outputTokens;
        } else if (event.type === "message_stop") {
          finished = true;
        }
      } else {
        if (event.model) result.model = event.model;
        const choice = event.choices?.[0];
        if (!thinking && (choice?.delta?.reasoning || choice?.delta?.reasoning_content)) {
          thinking = true;
          onEvent("Model düşünüyor...");
        }
        append(choice?.delta?.content);
        if (choice?.finish_reason) {
          result.stopReason = choice.finish_reason;
          finished = true;
        }
        if (event.usage) {
          result.inputTokens = event.usage.prompt_tokens ?? null;
          result.outputTokens = event.usage.completion_tokens ?? null;
        }
      }
    }

    if (result.stopReason === "refusal" || result.stopReason === "content_filter") {
      throw new Error("Model bu isteği yanıtlamayı reddetti.");
    }
    if (result.stopReason === "max_tokens" || result.stopReason === "length") {
      throw new Error("Yanıt çıktı sınırına takılıp yarıda kesildi. Daha kısa bir şartname veya daha yüksek çıktı sınırlı bir model deneyin.");
    }
    if (!finished) throw new Error("Yanıt akışı tamamlanmadan kesildi.");
    return result;
  } catch (error) {
    if (signal?.aborted) {
      throw new Error(signal.reason?.name === "TimeoutError" ? TIMED_OUT : "İşlem kullanıcı tarafından durduruldu.");
    }
    if (idle.signal.aborted) throw new Error("Sunucudan uzun süre veri gelmedi.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Yüklü Ollama modelinin gerçek bağlam penceresi; öğrenilemezse null. */
export async function ollamaContextLength(config) {
  try {
    const root = trimSlash(config.baseUrl).replace(/\/v1$/, "");
    const body = await request(`${root}/api/ps`, {}, 10_000);
    const names = [config.model, `${config.model}:latest`];
    return body.models?.find((m) => names.includes(m.name))?.context_length ?? null;
  } catch {
    return null;
  }
}
