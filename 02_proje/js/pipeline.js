// WBS üretim akışı: gereksinim → WBS → (ihlal giderme / anlamsal denetim) → rapor.
import {
  REQUIREMENTS_SCHEMA, WBS_SCHEMA, REPAIR_SCHEMA, AUDIT_SCHEMA, requirementsPrompt, wbsPrompt, repairPrompt, auditPrompt,
  readRequirements, readWbs, readAudit, readResponses, violations, compile, verdict,
} from "./wbs.js";
import { createRunner } from "./runner.js";
import { renderRequirements } from "./requirements-view.js";
import { renderResult } from "./wbs-view.js";
import { $, setBadge, downloadJson } from "./dom.js";
import { downloadReport } from "./report.js";

export function initPipeline(getConfig, { onChange }) {
  let document_ = null;
  let run = null; // geçerli üretim oturumu
  const requirements = createRunner($("req-runner"), getConfig, $("req-log"));
  const runner = createRunner($("wbs-runner"), getConfig, $("wbs-log"));
  let proposed = ""; // onaya sunulan WBS promptu

  // Runner durumlarını adım rozetine yansıt.
  const track = (badge) => (state) => {
    setBadge($(badge), { waiting: "Onay bekliyor", running: "Çalışıyor", error: "Hata" }[state], state === "error" ? "err" : "");
  };

  // Model çalışırken sonuç düğmeleri kapatılır.
  function setRunning(running) {
    $("wbs-sonuc").querySelectorAll("[data-action]").forEach((button) => (button.disabled = running));
  }

  function reset() {
    run = null;
    proposed = "";
    requirements.reset();
    runner.reset();
    $("req-liste").replaceChildren();
    $("wbs-sonuc").replaceChildren();
    $("wbsPromptBtn").hidden = true;
    $("reqPromptBtn").hidden = true;
    $("restartBtn").hidden = true;
    setBadge($("req-rozet"), document_ ? "Hazır" : "PDF bekleniyor");
    setBadge($("wbs-rozet"), "Gereksinim bekleniyor");
    onChange?.();
  }

  // Alınmış (ücreti ödenmiş) sonuçlar sormadan silinmesin.
  const mayDiscard = () => !run?.extraction || window.confirm("Bu oturumdaki sonuçlar silinecek. Devam edilsin mi?");

  const showRequirements = (editable) => renderRequirements($("req-liste"), run.extraction, editable);

  // Yeni oturum açar ve çıkarım promptunu onaya sunar (hiçbir şey gönderilmez).
  function start() {
    reset();
    const session = (run = { document: document_, records: [], rounds: [], repairs: [] });
    requirements.propose({
      title: "Gereksinim çıkarımı",
      ...requirementsPrompt(session.document),
      schema: REQUIREMENTS_SCHEMA,
      onState: (state) => {
        track("req-rozet")(state);
        // "Baştan başlat" ancak bir çalıştırma bittikten sonra görünür.
        if (state !== "waiting") $("restartBtn").hidden = state === "running";
      },
      onCancel: () => {
        reset();
        $("reqPromptBtn").hidden = false;
        return false;
      },
      handle: (json, record) => {
        session.extraction = readRequirements(json, session.document);
        session.records.push(record);
        showRequirements(true);
        $("restartBtn").hidden = false;
        setBadge($("req-rozet"), "Tamamlandı", "ok");
        setBadge($("wbs-rozet"), "Hazır");
        onChange?.();
        return `${session.extraction.requirements.length} gereksinim çıkarıldı.`;
      },
    });
    onChange?.();
  }

  // repair: bu üretim bir düzeltme turuysa gönderilen ihlaller ve modelin yanıtları.
  function acceptWbs(json, record, repair) {
    const wbs = readWbs(json);
    const result = compile(wbs, run.extraction.requirements);
    run.wbs = wbs;
    run.result = result;
    run.audit = null;
    run.records.push(record);
    if (repair) run.repairs.push(repair);
    run.rounds.push({
      coverage: result.metrics.coverage,
      groundedness: result.metrics.groundedness,
      errors: result.issues.filter((i) => i.severity === "error").length,
      packages: result.metrics.packages,
    });
    showRequirements(false);
    show();
    return `${wbs.elements.length} WBS öğesi derlendi.`;
  }

  // WBS adımına girilince promptu güncel gereksinim listesiyle hazırla.
  function proposeWbs() {
    if (!run?.extraction || run.wbs || runner.busy) return;
    const prompt = wbsPrompt(run.extraction);
    // Liste değişmediyse kullanıcının prompt üzerindeki düzenlemeleri korunur.
    if (prompt.user === proposed) return;
    proposed = prompt.user;
    $("wbsPromptBtn").hidden = true;
    runner.propose({
      title: "WBS üretimi",
      ...prompt,
      schema: WBS_SCHEMA,
      onState: (state) => {
        track("wbs-rozet")(state);
        // Üretim sürerken gereksinim listesi değiştirilemez.
        if (state !== "waiting") showRequirements(state !== "running");
      },
      onCancel: () => ((proposed = ""), ($("wbsPromptBtn").hidden = false), setBadge($("wbs-rozet"), "Hazır"), true),
      handle: acceptWbs,
    });
  }

  // İsteğe bağlı adımlar iptal edilir veya hata verirse mevcut sonuç korunur.
  function proposeOptional(step) {
    if (runner.busy) return;
    runner.propose({
      ...step,
      onState: (state) => {
        setRunning(state === "running");
        track("wbs-rozet")(state);
      },
      onCancel: () => (show(), true),
    });
  }

  function proposeRepair() {
    const sent = violations(run.extraction, run.result, run.audit).map((v) => ({
      ...v,
      repeats: run.repairs.filter((r) => r.violations.some((x) => x.key === v.key)).length,
    }));
    proposeOptional({
      title: `Düzeltme turu ${run.rounds.length}`,
      ...repairPrompt(run.extraction, run.wbs, run.result, sent),
      schema: REPAIR_SCHEMA,
      handle: (json, record) => {
        run.tab = "audit"; // tur sonucunda değerlendirme tablosu görünsün
        return acceptWbs(json, record, { violations: sent, responses: readResponses(json) });
      },
    });
  }

  function proposeAudit() {
    proposeOptional({
      title: "Anlamsal denetim (LLM hakem)",
      ...auditPrompt(run.extraction, run.result),
      schema: AUDIT_SCHEMA,
      handle: (json, record) => {
        run.audit = readAudit(json, run.result);
        run.records.push(record);
        run.tab = "audit";
        show();
        return `Hakem ${run.audit.overlaps.length} örtüşme, ${run.audit.gaps.length} eksik karşılama ve ${run.audit.links.length} ilgisiz bağlantı bildirdi${run.audit.unchecked ? `; ${run.audit.unchecked} bağı kontrol etmedi, denetimi yineleyin` : ""}${run.audit.ignored ? ` (${run.audit.ignored} geçersiz bildirim atlandı)` : ""}.`;
      },
    });
  }

  function downloadResult() {
    downloadJson(`wbs_${run.document.name.replace(/\.pdf$/i, "")}.json`, data());
  }

  function downloadPdf() {
    try {
      downloadReport(run);
      runner.setStatus("PDF raporu hazırlandı ve indiriliyor.", "ok");
    } catch (error) {
      runner.setStatus(`PDF raporu oluşturulamadı: ${error.message}`, "err");
    }
  }

  function show() {
    renderResult($("wbs-sonuc"), run, { repair: proposeRepair, audit: proposeAudit, pdf: downloadPdf, json: downloadResult });
    const state = verdict(run.result, run.audit);
    setBadge($("wbs-rozet"), state === "fail" ? "İhlal var" : "Tamamlandı", state === "fail" ? "err" : "ok");
    onChange?.();
  }

  function data() {
    return {
      document: { name: run.document.name, pageCount: run.document.pageCount },
      projectName: run.wbs.projectName || run.extraction.projectName,
      requirements: run.extraction.requirements,
      elements: run.wbs.elements,
      assumptions: run.wbs.assumptions,
      metrics: run.result.metrics,
      issues: run.result.issues,
      semanticAudit: run.audit,
      verdict: verdict(run.result, run.audit),
      rounds: run.rounds,
      repairs: run.repairs,
      runs: run.records,
    };
  }

  $("reqPromptBtn").addEventListener("click", start);
  $("restartBtn").addEventListener("click", () => mayDiscard() && start());
  $("wbsPromptBtn").addEventListener("click", proposeWbs);

  reset();

  return {
    setDocument(doc) {
      document_ = doc;
      reset();
    },
    /** Gereksinim adımına ilk girişte promptu hazırla. */
    enterRequirements() {
      if (document_ && !run) start();
    },
    enterWbs: proposeWbs,
    get hasDocument() {
      return Boolean(document_);
    },
    get hasRequirements() {
      return Boolean(run?.extraction);
    },
    get hasWbs() {
      return Boolean(run?.wbs);
    },
  };
}
