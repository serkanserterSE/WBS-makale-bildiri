# -*- coding: utf-8 -*-
"""WBS araştırma raporunu PDF olarak üretir.  Kullanım: python rapor_olustur.py"""
import os

from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (KeepTogether, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

FONT_DIR = "/System/Library/Fonts/Supplemental/"
for name, file in [("TNR", "Times New Roman"), ("TNR-B", "Times New Roman Bold"),
                   ("TNR-I", "Times New Roman Italic"),
                   ("TNR-BI", "Times New Roman Bold Italic")]:
    pdfmetrics.registerFont(TTFont(name, FONT_DIR + file + ".ttf"))
pdfmetrics.registerFontFamily("TNR", normal="TNR", bold="TNR-B",
                              italic="TNR-I", boldItalic="TNR-BI")

NAVY = colors.HexColor("#1F3A5F")
LIGHT = colors.HexColor("#E8EEF5")

def style(name, **kw):
    base = dict(fontName="TNR", fontSize=11, leading=14.5)
    base.update(kw)
    return ParagraphStyle(name, **base)

BODY = style("body", alignment=TA_JUSTIFY, spaceAfter=6)
TITLE = style("title", fontName="TNR-B", fontSize=16, leading=20, alignment=TA_CENTER,
              textColor=NAVY, spaceAfter=8)
SUB = style("sub", fontName="TNR-I", alignment=TA_CENTER, spaceAfter=14)
H1 = style("h1", fontName="TNR-B", fontSize=13, leading=17, textColor=NAVY,
           spaceBefore=10, spaceAfter=6, keepWithNext=1)
H2 = style("h2", fontName="TNR-B", fontSize=11.5, leading=15, spaceBefore=4,
           spaceAfter=4, keepWithNext=1)
BUL = style("bul", alignment=TA_JUSTIFY, leftIndent=16, bulletIndent=5, spaceAfter=2)
CELL = style("cell", fontSize=9.5, leading=12)
CELLH = style("cellh", fontName="TNR-B", fontSize=9.5, leading=12, textColor=colors.white)
CAP = style("cap", fontName="TNR-I", fontSize=9.5, leading=12, alignment=TA_CENTER,
            spaceBefore=4, spaceAfter=10)
REF = style("ref", fontSize=9.5, leading=12.5, leftIndent=20, firstLineIndent=-20,
            spaceAfter=3)
FORM = style("form", fontName="TNR-I", alignment=TA_CENTER, spaceBefore=2, spaceAfter=6)

story = []
P = lambda t, s=BODY: story.append(Paragraph(t, s))
h1 = lambda t: P(t, H1)
h2 = lambda t: P(t, H2)

def bullets(items):
    for it in items:
        story.append(Paragraph(it, BUL, bulletText="•"))
    story.append(Spacer(1, 4))

def pop_headings():
    """Sondaki başlıkları, ardından gelen tablo/şekille aynı sayfada tutmak için alır."""
    heads = []
    while story and getattr(story[-1], "style", None) in (H1, H2):
        heads.insert(0, story.pop())
    return heads

def table(caption, rows, widths):
    data = [[Paragraph(c, CELLH if i == 0 else CELL) for c in r]
            for i, r in enumerate(rows)]
    t = Table(data, colWidths=[w * cm for w in widths], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#9AAAC0")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story.append(KeepTogether(pop_headings() + [Paragraph(caption, CAP), t, Spacer(1, 10)]))

def box(d, x, y, w, h, lines, fill=LIGHT):
    d.add(Rect(x, y, w, h, fillColor=fill, strokeColor=NAVY, strokeWidth=0.8, rx=3, ry=3))
    top = y + h / 2 + (len(lines) - 1) * 5.5 - 3
    for i, s in enumerate(lines):
        d.add(String(x + w / 2, top - i * 11, s, fontName="TNR", fontSize=9,
                     textAnchor="middle"))

def line(d, x1, y1, x2, y2):
    d.add(Line(x1, y1, x2, y2, strokeColor=NAVY, strokeWidth=0.8))

def wbs_figure():
    d = Drawing(455, 190)
    box(d, 152, 152, 150, 30, ["1. E-Ticaret Sistemi"], colors.HexColor("#C9D8EA"))
    cols = [("1.1 Üyelik", ["1.1.1 Kayıt", "1.1.2 Oturum açma"]),
            ("1.2 Katalog", ["1.2.1 Ürün listesi", "1.2.2 Arama"]),
            ("1.3 Sipariş", ["1.3.1 Sepet", "1.3.2 Ödeme"]),
            ("1.4 Proje Yönetimi", ["1.4.1 Planlama", "1.4.2 İzleme"])]
    line(d, 227, 152, 227, 138)
    line(d, 52, 138, 400, 138)
    for i, (head, kids) in enumerate(cols):
        x = i * 116 + 2
        line(d, x + 50, 138, x + 50, 124)
        box(d, x, 96, 100, 28, [head])
        line(d, x + 6, 96, x + 6, 21)
        for j, k in enumerate(kids):
            y = 54 - j * 44
            line(d, x + 6, y + 13, x + 14, y + 13)
            box(d, x + 14, y, 90, 26, [k], colors.white)
    return d

def pipeline_figure():
    d = Drawing(455, 150)
    top = [["Serbest metin", "şartname"], ["Gereksinim", "atomlarına ayırma"],
           ["LLM ile WBS", "üretimi (JSON)"], ["%100 kuralı", "denetimi"]]
    bottom = [["Kapsam temeli", "(onaylı WBS)"], ["Sprint hikâyeleri", "gömme + eşleştirme"],
              ["LLM hakem", "sınıflandırma"], ["Kapsam kayması", "raporu"]]
    for row, y in ((top, 100), (bottom, 15)):
        for i, lines in enumerate(row):
            x = i * 118 + 2
            box(d, x, y, 96, 36, lines)
            if i < 3:
                line(d, x + 96, y + 18, x + 115, y + 18)
                d.add(Polygon([x + 118, y + 18, x + 112, y + 21, x + 112, y + 15],
                              fillColor=NAVY, strokeColor=NAVY))
    # denetimden onaylı temele geçiş
    line(d, 404, 100, 404, 75)
    line(d, 404, 75, 50, 75)
    line(d, 50, 75, 50, 57)
    d.add(Polygon([50, 51, 47, 57, 53, 57], fillColor=NAVY, strokeColor=NAVY))
    d.add(String(227, 80, "insan onayı", fontName="TNR-I", fontSize=9, textAnchor="middle"))
    return d

def figure(drawing, caption):
    story.append(KeepTogether(pop_headings() + [drawing, Paragraph(caption, CAP)]))

# ---------------------------------------------------------------- İçerik
P("Doğal Dil İşleme ile Kullanıcı Hikâyelerinden Otomatik WBS Çıkarımı ve "
  "Kapsam Kayması (Scope Creep) Tespiti", TITLE)
P("Ön araştırma raporu: literatür incelemesi ve önerilen araştırma tasarımı (Aralık 2026)", SUB)

h1("Özet")
P("Bu rapor, İş Kırılım Yapısının (Work Breakdown Structure, WBS) temel kavramlarını, büyük dil "
  "modelleri (LLM) ile gereksinim metinlerinden görev ve hiyerarşi türetme çalışmalarını ve kapsam "
  "kaymasının anlamsal olarak izlenmesine yönelik bir araştırma tasarımını sunar. Temel öneri, %100 "
  "kuralını gereksinim–iş paketi izlenebilirliği üzerinden ölçülebilir hâle getirmek ve aynı "
  "izlenebilirlik yapısını sprintler arası kapsam temeli olarak kullanmaktır.")

h1("1. Giriş ve Problem Tanımı")
P("Müşteri şartnameleri çoğunlukla serbest metindir: gereksinimler dağınık, örtük ve yer yer "
  "çelişkilidir. Bu metinden WBS çıkarmak uzman zamanı ister ve sonuç kişiden kişiye değişebilir. "
  "Çevik projelerde ise kapsam sprintler boyunca yeni hikâyelerle büyür; büyümenin onaylı bir "
  "değişiklik mi yoksa kontrolsüz kayma mı olduğu her zaman görünür değildir. Bu çalışma iki soruyu "
  "birlikte ele alır: kapsam temeli metinden nasıl otomatik kurulur ve sonraki değişiklikler bu "
  "temele göre nasıl izlenir?")

h1("2. İş Kırılım Yapısı (WBS)")
h2("2.1 Tanım ve tarihçe")
P("WBS, proje kapsamının yönetilebilir parçalara hiyerarşik olarak ayrıştırılmasıdır [1], [2]. Yaklaşım, "
  "ABD Savunma Bakanlığında PERT ile birlikte gelişmiştir: PERT 1957'de Polaris programı için "
  "kullanılmaya başlanmış, 1962'de yayımlanan PERT/COST kılavuzu WBS yaklaşımını tanımlamış, 1968'de "
  "MIL-STD-881 standardı WBS kullanımını savunma projelerinde zorunlu kılmıştır [3], [4].")
h2("2.2 Temel bileşenler")
bullets([
    "<b>İş paketi (work package):</b> Maliyet ve sürenin tahmin edilip yönetildiği en alt WBS düzeyi.",
    "<b>WBS sözlüğü:</b> Her bileşenin kapsamını, teslimatlarını ve ilgili bilgilerini açıklayan belge.",
    "<b>Kodlama şeması:</b> Hiyerarşiyi gösteren numaralandırma (1, 1.1, 1.1.1).",
    "<b>Kapsam temeli (scope baseline):</b> Onaylanmış kapsam beyanı, WBS ve WBS sözlüğü [2].",
])
figure(wbs_figure(), "Şekil 1. Teslimat odaklı örnek WBS (temsilî).")

h2("2.3 Tasarım ilkeleri")
table("Tablo 1. WBS ilkeleri ve otomatik denetim olanağı", [
    ["İlke", "Açıklama", "Otomatik denetim"],
    ["%100 kuralı", "WBS, kapsamdaki işin tamamını içerir; her düzeyde alt öğelerin toplamı üst öğeye eşittir.",
     "Kısmen: gereksinim izlenebilirliği ile"],
    ["Karşılıklı dışlayıcılık", "Öğelerin kapsamları örtüşmez.", "Anlamsal benzerlik ile aday örtüşmeler"],
    ["Sonuç odaklılık", "Öğeler eylem değil, çıktı veya sonuç olarak adlandırılır.", "Dilbilgisel / LLM denetimi"],
    ["İş paketi büyüklüğü", "Yaygın sezgisel kural: bir iş paketi 80 saati aşmamalı veya bir raporlama dönemine sığmalı.",
     "Efor tahmini gerektirir"],
    ["Derinlik", "Çoğu proje için 2–4 düzey yeterli kabul edilir.", "Doğrudan ölçülür"],
], [3.2, 8.3, 4.5])
P("İlkelerin özeti [3] kaynağına dayanır; bildiride birincil kaynak olarak PMI uygulama standardı [1] "
  "kontrol edilip alıntılanmalıdır.")

h2("2.4 WBS ve çevik iş listesi ilişkisi")
P("WBS teslimat hiyerarşisidir; ürün iş listesi ise öncelik sırasına dizilmiş, sürekli değişen bir "
  "listedir. Kullanıcı hikâyesi tipik olarak “Bir &lt;rol&gt; olarak, &lt;amaç&gt; istiyorum, böylece "
  "&lt;fayda&gt;” kalıbıyla yazılır [5]; hikâye kalitesi için QUS çerçevesi gibi ölçütler önerilmiştir [6]. "
  "Bu çalışmada iki yapı aşağıdaki gibi eşlenebilir.")
table("Tablo 2. Önerilen eşleme (bu çalışmanın varsayımı, standart bir zorunluluk değildir)", [
    ["WBS düzeyi", "Çevik karşılığı", "Örnek"],
    ["1: Proje", "Ürün", "E-ticaret sistemi"],
    ["2: Ana teslimat", "Epic", "Sipariş yönetimi"],
    ["3: Alt teslimat", "Feature", "Ödeme"],
    ["4: İş paketi", "Kullanıcı hikâyesi (veya hikâye grubu)", "Kredi kartıyla ödeme"],
], [4, 6.5, 5.5])

h1("3. NLP ve LLM ile Ayrıştırma: İlgili Çalışmalar")
table("Tablo 3. İncelenen ilgili çalışmalar", [
    ["Çalışma", "Konu", "Bu araştırma için çıkarım"],
    ["Ly, Aydemir ve Dalpiaz, 2026 [7]",
     "DELTA: kullanıcı hikâyelerini LLM ile görevlere ayırma ve LLM hakem ile değerlendirme.",
     "Hiçbir yapılandırma metin benzerliği ölçütlerinde tutarlı biçimde en iyi çıkmamış; LLM hakem sıralaması uzman yargısına daha yakın bulunmuş."],
    ["Pavlič vd., 2026 [8]", "Görev bölmede GitLab Duo destekli ve geleneksel yöntemin deneyle karşılaştırılması.",
     "YZ daha ayrıntılı görev listesi sağlıyor, ancak geliştiricinin yerini alacak olgunlukta değil; hibrit yaklaşım tercih edilmiş."],
    ["Schroder, 2023 [9]", "AutoScrum: LLM programlarıyla proje planlama ve görev ayrıştırma.",
     "Çok adımlı üretim hattı için örnek."],
    ["Qiao vd., ICLR 2025 [10]", "WorfBench: LLM'lerin iş akışı üretiminin ölçülmesi.",
     "GPT-4'te bile dizisel ve çizge planlama arasında yaklaşık %15 fark; yapısal çıktı ayrıca doğrulanmalı."],
    ["Zhang ve Yang, NAACL 2025 [11]", "CONSTRUCTA: LLM ile inşaat çizelgeleme.",
     "WBS üretmiyor; mevcut WBS'yi bağlam olarak kullanıyor."],
], [3.6, 5.4, 7])

h1("4. Kapsam Kayması (Scope Creep)")
P("Kapsam kayması; zaman, maliyet ve kaynaklarda karşılık gelen düzenleme yapılmadan kapsamın "
  "kontrolsüz genişlemesidir [2]. Bu nedenle her yeni gereksinim kayma sayılmaz: değişiklik "
  "kontrolünden geçip onaylanan ekleme meşru bir kapsam değişikliğidir. Otomatik sistem anlamsal "
  "olarak yalnızca <i>yeniliği</i> saptayabilir; “kayma” hükmü için onay bilgisi de gerekir.")
P("Anlamsal karşılaştırmada cümle gömmeleri (ör. Sentence-BERT [12]) ve kosinüs benzerliği "
  "kullanılabilir. Kelime örtüşmesine dayalı TF-IDF ise eş anlamlı ifadeleri kaçırabileceğinden temel "
  "karşılaştırma yöntemi olarak uygundur. Benzerlik tek başına yeterli değildir: “kartla ödeme” ile "
  "“kripto parayla ödeme” anlamca yakın, fakat kapsam açısından farklıdır. Bu yüzden iki aşamalı bir "
  "yapı (gömme ile aday bulma, LLM ile karar) önerilmektedir.")

h1("5. Araştırma Boşluğu ve Araştırma Soruları")
P("Bu ön taramada, serbest metin şartnameden WBS üretimini, %100 kuralının nicel denetimini ve "
  "sprintler arası kapsam izlemeyi tek bir hatta birleştiren bir akademik çalışmaya rastlanmamıştır. "
  "Tarama sistematik değildir; boşluk iddiası bildiriye girmeden önce IEEE Xplore, ACM DL ve Scopus "
  "üzerinde doğrulanmalıdır.")
bullets([
    "<b>AS1:</b> LLM'ler serbest metin şartnamelerden uzman WBS'siyle ne ölçüde tutarlı hiyerarşiler üretir?",
    "<b>AS2:</b> İzlenebilirlik tabanlı doğrulama ve düzeltme döngüsü, tek adımlı üretime göre %100 kuralı uyumunu artırır mı?",
    "<b>AS3:</b> İki aşamalı anlamsal yöntem, kapsam dışı eklemeleri TF-IDF ve yalnız gömme yöntemlerine göre daha doğru saptar mı?",
])

h1("6. Önerilen Yöntem")
figure(pipeline_figure(), "Şekil 2. Önerilen sistem mimarisi.")
h2("6.1 %100 kuralının ölçülebilir hâle getirilmesi")
P("Şartname, atomik gereksinimler kümesi R'ye; üretilen WBS'nin iş paketleri W kümesine ayrılır. Her "
  "iş paketi dayandığı gereksinimlere bağlanır.")
P("Kapsama = en az bir iş paketine bağlanan gereksinim sayısı / |R|", FORM)
P("Dayanaklılık = bir gereksinime veya tanımlı proje yönetimi işine bağlanan iş paketi sayısı / |W|", FORM)
P("Örtüşme oranı = kapsamı çakıştığı belirlenen kardeş öğe çifti / tüm kardeş öğe çiftleri", FORM)
P("Hedef; kapsama = 1, dayanaklılık = 1 ve örtüşme = 0 değerleridir. Bu ölçütler yalnızca "
  "<i>yazılı</i> gereksinimlere göre uyumu gösterir; şartnamede hiç geçmeyen örtük işleri (güvenlik, "
  "veri taşıma, eğitim vb.) kanıtlayamaz. Bu nedenle uzman incelemesi sürecin parçasıdır ve bildiride "
  "bu sınır açıkça belirtilmelidir.")
h2("6.2 Sprintler arası anlamsal takip")
P("Her sprintte yeni veya değişen hikâyeler onaylı kapsam temeliyle karşılaştırılır ve sınıflandırılır:")
table("Tablo 4. Değişiklik sınıfları", [
    ["Sınıf", "Anlamı", "Kayma sayılır mı?"],
    ["Mevcut kapsam", "Var olan iş paketinin tekrarı veya yeniden ifadesi", "Hayır"],
    ["Netleştirme", "Var olan iş paketini ayrıntılandırır, yeni teslimat eklemez", "Hayır"],
    ["Genişleme", "İlgili iş paketine yeni işlev ekler", "Onaysızsa evet"],
    ["Yeni kapsam", "Temelde karşılığı olmayan teslimat", "Onaysızsa evet"],
], [3.5, 9, 3.5])
P("Kapsam Kayması İndeksi (t) = t. sprinte kadar onaysız eklenen işin eforu / temel kapsamın eforu", FORM)
P("Efor bilgisi yoksa hikâye sayısı kullanılabilir. Kapsamdan çıkarılan öğeler ayrıca raporlanmalıdır.")

h1("7. Deneysel Değerlendirme Planı")
bullets([
    "<b>Veri:</b> Dalpiaz'ın kullanıcı hikâyesi koleksiyonu (her biri 50'den fazla gereksinim içeren 22 küme, CC BY 4.0) [13]; "
    "serbest metin belgeler için PURE (79 gereksinim belgesi; yeniden kullanım koşulları kontrol edilmeli) [14].",
    "<b>Referans veri:</b> Seçilen 3–5 proje için en az iki değerlendiricinin hazırladığı veya onayladığı WBS; "
    "değerlendiriciler arası uyum (Cohen κ) raporlanır.",
    "<b>Sprint senaryosu:</b> Hikâyeler temel küme ve sprintlere bölünür; etiketli netleştirme, genişleme ve "
    "yeni kapsam örnekleri eklenir. Bu veri sentetik olacağından bildiride belirtilir.",
    "<b>Karşılaştırma:</b> WBS için tek adımlı üretim / doğrulama döngülü üretim; kayma tespiti için TF-IDF, "
    "yalnız gömme, gömme + LLM.",
    "<b>Ölçütler:</b> Kapsama, dayanaklılık, örtüşme, uzman puanı; kayma tespitinde precision, recall, F1.",
])
h2("Geçerlilik tehditleri")
bullets([
    "LLM çıktıları değişkendir: model sürümü ve parametreler kaydedilmeli, deneyler tekrarlanmalıdır.",
    "Açık veri kümeleri modelin eğitim verisinde bulunmuş olabilir.",
    "Aynı model ailesi hem üretici hem hakem olursa yanlılık doğabilir.",
    "Açık veri kümeleri İngilizcedir; Türkçe şartnamelere genellenebilirlik ayrıca sınanmalıdır.",
])

h1("8. Sonuç ve Sonraki Adımlar")
P("Önerilen çalışma, %100 kuralını izlenebilirlik ölçütlerine dönüştürmesi ve aynı yapıyı kapsam "
  "kayması takibinde kullanmasıyla bildiri ölçeğinde uygulanabilir görünmektedir. Sıradaki adımlar: "
  "kapsam ve teknoloji kararları, prototip, veri hazırlığı, deneyler ve bildiri yazımı.")

h1("Kaynaklar")
refs = [
    "Project Management Institute, <i>Practice Standard for Work Breakdown Structures</i>, 3rd ed. PMI, 2019.*",
    "Project Management Institute, <i>A Guide to the Project Management Body of Knowledge (PMBOK Guide)</i>, 6th ed. PMI, 2017.*",
    "“Work breakdown structure,” Wikipedia. https://en.wikipedia.org/wiki/Work_breakdown_structure (ikincil kaynak).",
    "U.S. Department of Defense, <i>MIL-STD-881F: Work Breakdown Structures for Defense Materiel Items</i>, 2022.*",
    "M. Cohn, <i>User Stories Applied: For Agile Software Development</i>. Addison-Wesley, 2004.*",
    "G. Lucassen, F. Dalpiaz, J. M. E. M. van der Werf, S. Brinkkemper, “Improving agile requirements: the Quality User Story framework and tool,” <i>Requirements Engineering</i>, 21, 383–403, 2016.*",
    "D. Ly, F. B. Aydemir, F. Dalpiaz, “Can Large Language Models Decompose User Stories into Tasks? Exploring the Role of Prompting Strategies and Models,” <i>ASE '26</i>, 3328–3340, 2026. doi:10.1145/3832783.3837558",
    "L. Pavlič, R. Bernsteiner, S. Schlögl, C. Ploder, “Splitting User Stories Into Tasks with AI – A Foe or an Ally?” arXiv:2605.07320, 2026.",
    "M. Schroder, “AutoScrum: Automating Project Planning Using Large Language Models,” arXiv:2306.03197, 2023.",
    "S. Qiao vd., “Benchmarking Agentic Workflow Generation,” <i>ICLR 2025</i>. arXiv:2410.07869",
    "Y. Zhang, X. Yang, “CONSTRUCTA: Automating Commercial Construction Schedules in Fabrication Facilities with Large Language Models,” <i>NAACL 2025 Industry Track</i>, 156–172. doi:10.18653/v1/2025.naacl-industry.14",
    "N. Reimers, I. Gurevych, “Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks,” <i>EMNLP-IJCNLP</i>, 2019.*",
    "F. Dalpiaz, “Requirements data sets (user stories),” Mendeley Data, V2, 2024. doi:10.17632/7zbk8zsd8y.2",
    "A. Ferrari, G. O. Spagnolo, S. Gnesi, “PURE: A Dataset of Public Requirements Documents,” <i>IEEE RE</i>, 2017. https://zenodo.org/records/1414117",
]
for i, r in enumerate(refs, 1):
    P(f"[{i}] {r}", REF)
P("* Genel bilgiye dayanarak yazılan künye; bu araştırmada çevrim içi doğrulanmadı. Bildiriden önce "
  "aslından kontrol edilmelidir. Diğer çalışmaların bulguları özet veya tanıtım sayfalarına dayanır.",
  style("note", fontName="TNR-I", fontSize=9, leading=11, spaceBefore=6))

def page_number(canvas, doc):
    canvas.setFont("TNR", 9)
    canvas.drawCentredString(A4[0] / 2, 1.2 * cm, str(doc.page))

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "WBS_Arastirma_Raporu.pdf")
SimpleDocTemplate(OUT, pagesize=A4, leftMargin=2.5 * cm, rightMargin=2.5 * cm,
                  topMargin=2.2 * cm, bottomMargin=2 * cm,
                  title="WBS Çıkarımı ve Scope Creep Tespiti - Ön Araştırma").build(
    story, onFirstPage=page_number, onLaterPages=page_number)
print(OUT)
