// PDF dosyasını tarayıcıda okuyup sayfa sayfa metne çevirir (PDF.js).
import * as pdfjs from "../vendor/pdfjs/pdf.min.js";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.js", import.meta.url).href;

const MAX_BYTES = 20 * 1024 * 1024;

export async function readPdf(file, onProgress = () => {}) {
  if (!file.name.toLowerCase().endsWith(".pdf")) throw new Error("Yalnızca PDF dosyası yüklenebilir.");
  if (file.size > MAX_BYTES) throw new Error("Dosya 20 MB sınırını aşıyor.");

  const data = new Uint8Array(await file.arrayBuffer());
  // Uzantıya güvenmeyip dosya imzasını da denetle.
  if (!new TextDecoder("latin1").decode(data.subarray(0, 1024)).includes("%PDF-")) {
    throw new Error("Dosya geçerli bir PDF değil.");
  }

  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      onProgress(n, doc.numPages);
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => (item.str ?? "") + (item.hasEOL ? "\n" : ""))
        .join("")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      pages.push(text);
    }
    return { name: file.name, pageCount: doc.numPages, pages, text: pages.join("\n\n").trim() };
  } catch (error) {
    if (error.name === "PasswordException") throw new Error("PDF parola korumalı; parolasız bir kopya yükleyin.");
    if (error.name === "InvalidPDFException") throw new Error("PDF bozuk veya okunamıyor.");
    throw error;
  } finally {
    await task.destroy();
  }
}
