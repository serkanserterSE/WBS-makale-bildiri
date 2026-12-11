# WBS Asistanı

Düz HTML/CSS/JavaScript ile yazılmıştır; derleme adımı yoktur.

## Çalıştırma

Proje klasöründe yerel bir sunucu açın (`index.html` dosyasına çift tıklamak yeterli değildir,
çünkü tarayıcılar JavaScript modüllerini `file://` üzerinden yüklemez):

```bash
cd 02_proje
python3 -m http.server 8000 --bind 127.0.0.1
```

Ardından tarayıcıda <http://localhost:8000> adresini açın. Durdurmak için `Ctrl+C`.

## Neler var?

- LLM bağlantı ayarları: Anthropic, OpenAI, Gemini, Ollama veya OpenAI uyumlu özel adres
- PDF teknik şartname yükleme ve metnini çıkarma
- Her LLM çağrısından önce kullanıcı promptunun gösterilmesi ve onay; çalışma kaydı ve canlı yanıt
- Gereksinimler: tablo (süzme, ekleme, silme), JSON
- WBS: ağaç, akış şeması (PNG indirilebilir), sözlük, izlenebilirlik matrisi, JSON
- %100 kuralı: yapısal denetim, LLM hakemli anlamsal denetim, tur karşılaştırması
- İhlal giderme döngüsü: numaralı ve ayrıntılı ihlaller modele sorulur (her turda onaylı), model her birini
  değerlendirir, uygulama "giderildi / sürüyor" durumunu kendisi hesaplar; ihlal kalmayana kadar yinelenir


## Akış

Ekran adım adımdır: Şartname → Gereksinimler → WBS ve denetim.
LLM ayarı sol üstteki düğmeyle açılan sol panelde, modelin ham yanıtı ve çalışma kaydı sağ üstteki
düğmeyle açılan sağ paneldedir. LLM ayarı eksikken sol panel kapatılamaz. 1280 pikselden geniş ekranda
paneller içeriğin yanına yerleşir; dar ekranda üstüne açılır (dışına tıklama veya Esc ile kapanır).

3. adımda üstteki durum kartı sonucu ve sıradaki işi tek ana düğmeyle gösterir; ayrıntılar sekmelerdedir
(Ağaç, Akış şeması, Sözlük, İzlenebilirlik, Denetim, Varsayımlar, JSON).

WBS sonuçları 3. adımda PDF raporu veya JSON olarak indirilir.
Bir adımın ön koşulu tamamlanmadan o adıma geçilmez.
Anahtar gerektiren sağlayıcılarda "hatırla" seçilmediyse yeni sekmede anahtar silinir ve sol panel açık gelir.

1. Şartname → gereksinimler (onaylı LLM çağrısı) → listeyi gözden geçirin.
2. Gereksinimler → WBS (onaylı) → denetim → gerekirse anlamsal denetim ve düzeltme turu.


## Promptlar

Tüm promptlar [config/prompts.json](config/prompts.json) dosyasındadır; kodda prompt metni yoktur.
Dosyayı değiştirip sayfayı yenilemek yeterlidir.

- `system`: rol, bağlam, kurallar ve çıktı biçimi (satır listesi). Ekranda gösterilmez, her istekle gönderilir.
- `task`: kullanıcı promptunda verinin altına eklenen görev cümlesi.
- `{{projectName}}`, `{{maxPackageHours}}`, `{{ids}}`, `{{linkCount}}` yer tutucularını uygulama doldurur.

Sabit talimat sistem promptunda, değişen veri kullanıcı promptunda, görev cümlesi verinin sonundadır.
"Sonucu JSON indir" dosyası her çağrıda gönderilen iki promptu da saklar (deneyin tekrarlanabilmesi için).
Alan adları yanıt şemalarıyla (`js/wbs.js`) uyumlu kalmalıdır.

## Ölçütler

| Ölçüt | Tanım |
|---|---|
| Kapsama | En az bir iş paketine bağlanan gereksinim / tüm gereksinimler |
| Dayanaklılık | Bir gereksinime veya proje yönetimine bağlanan iş paketi / tüm iş paketleri |
| Örtüşme oranı | Hakemin örtüşüyor dediği kardeş çiftleri / tüm kardeş çiftleri |
| İlgisiz bağlantı oranı | Hakemin ilgisiz dediği gereksinim–iş paketi bağları / tüm bağlar |

İş paketi: alt öğesi olmayan WBS öğesi.

## Ollama

Ollama varsayılan olarak küçük bir bağlam penceresi (çoğu bilgisayarda 4096 token) kullanır.
Şartname ve yanıt buna sığmazsa metin sessizce kırpılır. Geniş bağlamlı bir kopya oluşturun:

```bash
printf 'FROM qwen3:4b\nPARAMETER num_ctx 16384\n' > Modelfile
ollama create qwen3-16k -f Modelfile
```

Uygulamada model olarak `qwen3-16k` seçin. Küçük yerel modeller yavaştır ve gereksinim atlayabilir.

## API anahtarı güvenliği

- Anahtar kaynak koda yazılmaz; ekrandan girilir ve tarayıcıda saklanır.
- Varsayılan olarak sekme kapanınca silinir. "Hatırla" seçilirse tarayıcıda şifrelenmeden kalır.
- İstekler tarayıcıdan doğrudan sağlayıcıya gider. Bu yapı yerel kullanım ve demo içindir;
  uygulama herkese açık yayımlanacaksa araya bir sunucu konmalıdır.

## Klasör yapısı

```
index.html              arayüz
config/prompts.json     LLM promptları
css/style.css           görünüm
js/app.js               LLM ayarı, PDF olayları, adım tanımları
js/stepper.js           aşamalar arası gezinme
js/sidebars.js          sol ve sağ yan paneller
js/llm.js               sağlayıcılar, akışlı çağrı
js/prompts.js           promptları dosyadan okuma ve veriyle birleştirme
js/pdf-reader.js        PDF'den metin
js/runner.js            prompt onayı, çalıştırma, çalışma kaydı
js/pipeline.js          WBS üretim akışı
js/wbs.js               şemalar, %100 kuralı denetimi, ortak sonuç içeriği
js/requirements-view.js gereksinim görünümleri
js/wbs-view.js          WBS görünümleri
js/diagrams.js          p5.js akış şeması ve grafik
js/report.js            WBS PDF raporu
js/dom.js               arayüz yardımcıları
vendor/pdfjs/           PDF.js 6.5.438 (Mozilla, Apache-2.0)
vendor/p5/              p5.js 1.11.13 (LGPL-2.1)
vendor/pdfmake/         pdfmake 0.2.23 (MIT)
```
