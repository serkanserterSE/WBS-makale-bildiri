# -*- coding: utf-8 -*-
"""Bildiri konusundaki kavramları açıklayan rehberi üretir.  Kullanım: python kavram_rehberi_olustur.py"""
import os

from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (CondPageBreak, KeepTogether, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

FONT_DIR = "/System/Library/Fonts/Supplemental/"
for name, file in [("TNR", "Times New Roman"), ("TNR-B", "Times New Roman Bold"),
                   ("TNR-I", "Times New Roman Italic"), ("TNR-BI", "Times New Roman Bold Italic")]:
    pdfmetrics.registerFont(TTFont(name, FONT_DIR + file + ".ttf"))
pdfmetrics.registerFontFamily("TNR", normal="TNR", bold="TNR-B", italic="TNR-I", boldItalic="TNR-BI")

NAVY = colors.HexColor("#1F3A5F")
LIGHT = colors.HexColor("#E8EEF5")
SAND = colors.HexColor("#FFF6E0")


def style(name, **kw):
    base = dict(fontName="TNR", fontSize=11, leading=14.5)
    base.update(kw)
    return ParagraphStyle(name, **base)


BODY = style("body", alignment=TA_JUSTIFY, spaceAfter=6)
TITLE = style("title", fontName="TNR-B", fontSize=17, leading=21, alignment=TA_CENTER, textColor=NAVY, spaceAfter=8)
SUB = style("sub", fontName="TNR-I", alignment=TA_CENTER, spaceAfter=12)
H1 = style("h1", fontName="TNR-B", fontSize=13.5, leading=17, textColor=NAVY, spaceBefore=12, spaceAfter=6, keepWithNext=1)
H2 = style("h2", fontName="TNR-B", fontSize=11.5, leading=15, spaceBefore=6, spaceAfter=4, keepWithNext=1)
BUL = style("bul", alignment=TA_JUSTIFY, leftIndent=16, bulletIndent=5, spaceAfter=2)
CELL = style("cell", fontSize=9.5, leading=12)
CELLH = style("cellh", fontName="TNR-B", fontSize=9.5, leading=12, textColor=colors.white)
CAP = style("cap", fontName="TNR-I", fontSize=9.5, leading=12, alignment=TA_CENTER, spaceBefore=4, spaceAfter=10)
BOX = style("box", fontSize=10.5, leading=13.5)
FORM = style("form", fontName="TNR-I", alignment=TA_CENTER, spaceBefore=3, spaceAfter=7)
REF = style("ref", fontSize=9.5, leading=12.5, leftIndent=20, firstLineIndent=-20, spaceAfter=3)

story = []


def P(text, s=BODY):
    story.append(Paragraph(text, s))


def h1(text):
    story.append(CondPageBreak(4 * cm))
    P(text, H1)


def h2(text):
    P(text, H2)


def bullets(items):
    for item in items:
        story.append(Paragraph(item, BUL, bulletText="•"))
    story.append(Spacer(1, 4))


def pop_headings():
    """Sondaki başlıkları, ardından gelen tablo/şekille aynı sayfada tutmak için alır."""
    heads = []
    while story and getattr(story[-1], "style", None) in (H1, H2):
        heads.insert(0, story.pop())
    return heads


def table(rows, widths, caption=None):
    data = [[Paragraph(c, CELLH if i == 0 else CELL) for c in r] for i, r in enumerate(rows)]
    t = Table(data, colWidths=[w * cm for w in widths], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#9AAAC0")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    block = pop_headings() + ([Paragraph(caption, CAP)] if caption else []) + [t, Spacer(1, 10)]
    story.append(KeepTogether(block))


def note(label, text, fill=LIGHT):
    t = Table([[Paragraph(f"<b>{label}</b> {text}", BOX)]], colWidths=[16 * cm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), fill),
                           ("LINEBEFORE", (0, 0), (0, -1), 3, NAVY),
                           ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    story.append(KeepTogether(pop_headings() + [t, Spacer(1, 8)]))


def example(text):
    note("Örnek.", text, SAND)


def in_project(text):
    note("Projedeki karşılığı.", text)


def box(d, x, y, w, h, lines, fill=LIGHT):
    d.add(Rect(x, y, w, h, fillColor=fill, strokeColor=NAVY, strokeWidth=0.8, rx=3, ry=3))
    top = y + h / 2 + (len(lines) - 1) * 5.5 - 3
    for i, s in enumerate(lines):
        d.add(String(x + w / 2, top - i * 11, s, fontName="TNR", fontSize=9, textAnchor="middle"))


def line(d, x1, y1, x2, y2):
    d.add(Line(x1, y1, x2, y2, strokeColor=NAVY, strokeWidth=0.8))


def figure(drawing, caption):
    story.append(KeepTogether(pop_headings() + [drawing, Paragraph(caption, CAP)]))


def flow_figure():
    d = Drawing(455, 150)
    top = [["Serbest metin", "şartname (PDF)"], ["NLP / LLM:", "gereksinim çıkarımı"],
           ["LLM: WBS", "hiyerarşisi"], ["%100 kuralı", "denetimi"]]
    bottom = [["Kapsam temeli", "(onaylı WBS)"], ["Sprint kullanıcı", "hikâyeleri"],
              ["Anlamsal", "karşılaştırma"], ["Kapsam kayması", "indeksi"]]
    for row, y in ((top, 100), (bottom, 15)):
        for i, lines in enumerate(row):
            x = i * 118 + 2
            box(d, x, y, 96, 36, lines)
            if i < 3:
                line(d, x + 96, y + 18, x + 115, y + 18)
                d.add(Polygon([x + 118, y + 18, x + 112, y + 21, x + 112, y + 15], fillColor=NAVY, strokeColor=NAVY))
    line(d, 404, 100, 404, 75)
    line(d, 404, 75, 50, 75)
    line(d, 50, 75, 50, 57)
    d.add(Polygon([50, 51, 47, 57, 53, 57], fillColor=NAVY, strokeColor=NAVY))
    d.add(String(227, 80, "insan onayı", fontName="TNR-I", fontSize=9, textAnchor="middle"))
    return d


def wbs_figure():
    d = Drawing(455, 150)
    box(d, 152, 112, 150, 30, ["1 E-Ticaret Sistemi"], colors.HexColor("#C9D8EA"))
    line(d, 227, 112, 227, 98)
    line(d, 80, 98, 390, 98)
    cols = [(20, "1.1 Üyelik", ["1.1.1 Kayıt", "1.1.2 Oturum açma"]),
            (170, "1.2 Ödeme", ["1.2.1 Kartla ödeme", "1.2.2 Favori listesi"]),
            (330, "1.3 Proje yönetimi", [])]
    for x, head, kids in cols:
        line(d, x + 60, 98, x + 60, 86)
        box(d, x, 58, 120, 28, [head])
        if kids:
            line(d, x + 8, 58, x + 8, 11 if len(kids) > 1 else 40)
        for j, kid in enumerate(kids):
            y = 30 - j * 30
            line(d, x + 8, y + 11, x + 18, y + 11)
            box(d, x + 18, y, 105, 22, [kid], colors.white)
    return d


# ---------------------------------------------------------------- İçerik
P("Kavram Rehberi", TITLE)
P("Doğal Dil İşleme (NLP) ile Kullanıcı Hikâyelerinden Otomatik WBS Çıkarımı ve Scope Creep Tespiti", SUB)
note("Odak ve araştırma kapsamı:",
     "Serbest metin hâlindeki müşteri şartnamelerinden LLM'ler aracılığıyla %100 kuralına uygun WBS "
     "hiyerarşisi türetilmesi ve sprintler arası kapsam kaymasının anlamsal takibi.")
P("Rehber, başlıkta ve odak cümlesinde geçen kavramları tek tek açıklar; her biri için örnek ve "
  "geliştirilen uygulamadaki karşılığı verilir. Sonda ölçüm kavramları, kısa bir sözlük ve kaynaklar yer alır.")
figure(flow_figure(), "Şekil 1. Kavramların birbirine bağlanışı.")

# 1 NLP
h1("1. Doğal Dil İşleme (NLP)")
P("Doğal Dil İşleme, insanların konuştuğu ve yazdığı dilin bilgisayarlarca işlenmesi, çözümlenmesi ve "
  "üretilmesiyle uğraşan yapay zekâ ve dilbilim alanıdır [1]. Programlama dillerinden farklı olarak doğal "
  "dil çok anlamlıdır: aynı cümle birden fazla yoruma açık olabilir ve anlam çoğu zaman bağlama bağlıdır.")
h2("1.1 Dilin inceleme düzeyleri")
table([
    ["Düzey", "İncelediği şey", "Şartnameden örnek"],
    ["Biçimbilim (morfoloji)", "Sözcüğün kök ve ekleri", "“ödeyebilmelidir” = öde + yeterlik + gereklilik ekleri"],
    ["Sözdizimi", "Sözcüklerin cümlede dizilişi ve ilişkisi", "Kim (müşteri) neyi (siparişi) ne yapacak (iptal)"],
    ["Anlambilim (semantik)", "Sözcük ve cümlelerin anlamı", "“üye olmak” ile “kayıt oluşturmak” aynı işi anlatır"],
    ["Edimbilim (pragmatik)", "Bağlama göre kastedilen anlam", "“Sistem hızlı olmalı” sözünün ölçülebilir karşılığı belirsiz"],
], [4, 5, 7])
h2("1.2 Bu çalışmada gereken NLP görevleri")
bullets([
    "<b>Bilgi çıkarımı:</b> Düz metinden yapılandırılmış kayıt elde etmek (gereksinim listesi).",
    "<b>Metin sınıflandırma:</b> Gereksinimi türüne, sprint hikâyesini değişiklik sınıfına atamak.",
    "<b>Anlamsal benzerlik:</b> İki metnin aynı işi anlatıp anlatmadığını ölçmek.",
    "<b>Metin üretimi:</b> İş paketi adı, açıklaması ve kabul ölçütü yazmak.",
])
h2("1.3 Yöntemlerin gelişimi ve Türkçe")
P("NLP kural tabanlı sistemlerden istatistiksel yöntemlere, ardından sinir ağlarına ve 2017'den sonra "
  "Transformer mimarisine dayalı modellere geçmiştir [2]. Türkçe sondan eklemeli bir dildir; tek bir "
  "kökten çok sayıda sözcük biçimi türer. Bu nedenle yalnızca tam sözcük eşleştirmesi Türkçede kolayca "
  "başarısız olur.")
in_project("Benzerlik aramasında sözcük yerine karakter üçlüleri (3-gram) kullanılır; böylece “ödeme”, "
           "“ödemeler” ve “ödemeyi” ortak parçalar üzerinden eşleşir.")

# 2 LLM
h1("2. Büyük Dil Modelleri (LLM)")
P("Büyük dil modeli, çok büyük metin derlemleri üzerinde eğitilmiş, bir metnin devamını olasılıksal olarak "
  "üretebilen büyük ölçekli bir sinir ağıdır. Güncel modeller Transformer mimarisine dayanır; "
  "<i>dikkat (attention)</i> mekanizması bir sözcüğü yorumlarken metnin diğer bölümlerine ağırlık "
  "vermeyi sağlar [2]. Ön eğitimden sonra yapılan talimat ayarlaması, modelin verilen görevi yerine "
  "getirmesini kolaylaştırır.")
table([
    ["Kavram", "Açıklama"],
    ["Token", "Modelin işlediği en küçük metin parçası; bir sözcük birden fazla token olabilir. Ücret ve sınırlar token üzerinden hesaplanır."],
    ["Bağlam penceresi", "Modelin tek seferde görebildiği toplam token (girdi + çıktı). Aşılırsa metnin bir bölümü işlenemez."],
    ["Prompt", "Modele verilen talimat ve veri. <i>Sistem promptu</i> rolü ve sabit kuralları, <i>kullanıcı promptu</i> o seferki veriyi taşır."],
    ["Örnekli yönlendirme (few-shot)", "Prompta beklenen davranışı gösteren örnekler eklemek."],
    ["Yapılandırılmış çıktı", "Modelin yanıtını önceden tanımlı bir JSON şemasına uymaya zorlamak."],
    ["Halüsinasyon", "Modelin kaynakta olmayan bilgiyi doğruymuş gibi üretmesi."],
    ["Değişkenlik", "Aynı girdi farklı çalıştırmalarda farklı çıktı verebilir; deneyler tekrarlanmalıdır."],
    ["LLM hakem (LLM-as-a-judge)", "Bir çıktının ölçütlere uygunluğunu başka bir model çağrısına değerlendirtmek [3]. Hakem de yanılabilir."],
], [4.5, 11.5])
in_project("Anthropic, OpenAI, Gemini, Ollama veya OpenAI uyumlu bir servis ekrandan seçilir. Sistem "
           "promptları <i>config/prompts.json</i> dosyasındadır. Halüsinasyona karşı her gereksinimin "
           "kaynak alıntısı şartname metninde aranır.")

# 3 Serbest metin şartname
h1("3. Serbest Metin Hâlinde Müşteri Şartnamesi")
P("<b>Şartname</b>, müşterinin istediği ürün veya hizmetin özelliklerini ve koşullarını anlatan belgedir. "
  "<b>Serbest metin</b> (yapılandırılmamış veri), içeriğin sabit alanlara veya bir şemaya bağlı olmadan "
  "paragraf, madde ve tablolarla yazılmış olmasıdır. Bir veritabanı kaydından farklı olarak “gereksinim "
  "nerede başlıyor, nerede bitiyor” bilgisi hazır değildir.")
h2("3.1 Tipik sorunlar")
table([
    ["Sorun", "Anlamı", "Örnek ifade"],
    ["Belirsizlik", "Birden fazla yoruma açık veya ölçülemez", "“Sistem kullanıcı dostu olmalıdır.”"],
    ["Eksiklik", "Gerekli bir koşul yazılmamış", "“Raporlar alınabilmelidir.” (hangi rapor, hangi biçim?)"],
    ["Çelişki", "İki ifade birlikte sağlanamaz", "Bir yerde “üyeliksiz alışveriş”, başka yerde “yalnız üyeler sipariş verir”"],
    ["Birleşiklik", "Tek cümlede birden çok istek", "“Kullanıcı kayıt olabilmeli ve parolasını sıfırlayabilmeli.”"],
    ["Örtüklük", "Beklenen ama hiç yazılmamış iş", "Yedekleme, veri taşıma, eğitim"],
], [3, 5.5, 7.5])
in_project("Şartname PDF olarak yüklenir ve metni tarayıcıda sayfa sayfa çıkarılır. Taranmış (görüntü) "
           "PDF'ler desteklenmez; OCR yoktur.")

# 4 Gereksinim
h1("4. Gereksinim ve Gereksinim Çıkarımı")
P("<b>Gereksinim</b>, bir sistemin yapması gereken şeyi veya sağlaması gereken niteliği ve kısıtı ifade "
  "eden, doğrulanabilir bir beyandır. Gereksinimlerin belirlenmesi, belgelenmesi, doğrulanması ve "
  "değişikliklerinin yönetilmesi <b>gereksinim mühendisliğinin</b> konusudur [4].")
table([
    ["Tür", "Açıklama", "Örnek"],
    ["İşlevsel", "Sistemin davranışı", "Müşteri siparişini iptal edebilmelidir."],
    ["İşlevsel olmayan", "Kalite niteliği", "Sayfalar 3 saniyenin altında yüklenmelidir."],
    ["Kısıt", "Çözümü sınırlayan zorunluluk", "Sistem 6 ay içinde teslim edilmelidir."],
], [3.5, 5, 7.5])
bullets([
    "<b>Atomik gereksinim:</b> Tek bir şey söyleyen, tek başına doğrulanabilen kayıt. Birleşik cümleler bölünür.",
    "<b>İyi gereksinimin nitelikleri:</b> açık (tek anlamlı), tutarlı, tam, doğrulanabilir ve izlenebilir olmak [4].",
    "<b>İzlenebilirlik:</b> Her gereksinimin kaynağına ve onu karşılayan işe bağlanabilmesi. Bu bağların tablosuna "
    "<i>gereksinim izlenebilirlik matrisi</i> denir.",
])
example("“Üyeler e-posta ile kayıt olabilmeli ve parolasını sıfırlayabilmelidir.” cümlesi iki atomik "
        "gereksinime ayrılır: R-001 (e-posta ile kayıt) ve R-002 (parola sıfırlama).")
in_project("Model her gereksinim için metin, tür, sayfa ve birebir kaynak alıntısı döndürür; kimlikleri "
           "(R-001...) uygulama verir. Kullanıcı listeyi onaylamadan önce ekleme ve silme yapabilir. "
           "<b>Bu adım kritiktir:</b> listeye girmeyen gereksinim hiçbir ölçüme dâhil olmaz.")

# 5 Kullanıcı hikâyesi
h1("5. Kullanıcı Hikâyesi")
P("Kullanıcı hikâyesi, bir özelliği ondan yararlanacak kişinin gözünden kısaca anlatan ifadedir; çevik "
  "yöntemlerde yaygın gereksinim biçimidir [5]. Yaygın kalıbı şudur:")
P("“Bir &lt;rol&gt; olarak &lt;amaç&gt; istiyorum, böylece &lt;fayda&gt; sağlarım.”", FORM)
example("“Bir müşteri olarak siparişimi iptal etmek istiyorum, böylece yanlış verdiğim sipariş için ödeme yapmam.” "
        "Kabul ölçütü: <i>Verilen</i> kargoya verilmemiş bir sipariş, <i>müşteri iptal ettiğinde</i>, "
        "<i>o zaman</i> sipariş iptal edilir ve ücret iade edilir.")
h2("5.1 3C ve INVEST")
P("Hikâye yalnızca yazılı karttan ibaret değildir: <b>Card</b> (kısa kart), <b>Conversation</b> (ayrıntının "
  "konuşularak netleşmesi) ve <b>Confirmation</b> (kabul ölçütleriyle doğrulama) üçlüsüyle anlatılır [6]. "
  "İyi hikâye için INVEST ölçütleri önerilir [7]; kalite denetimi için QUS gibi çerçeveler de vardır [8].")
table([
    ["Harf", "Ölçüt", "Anlamı"],
    ["I", "Independent", "Diğerlerinden olabildiğince bağımsız"],
    ["N", "Negotiable", "Ayrıntısı tartışılabilir"],
    ["V", "Valuable", "Kullanıcıya veya müşteriye değer sağlar"],
    ["E", "Estimable", "Büyüklüğü tahmin edilebilir"],
    ["S", "Small", "Bir sprinte sığacak kadar küçük"],
    ["T", "Testable", "Test edilebilir"],
], [1.5, 3.5, 11])
h2("5.2 Epic, feature, hikâye")
P("Büyük istekler <b>epic</b> olarak adlandırılır, daha küçük <b>feature</b> ve hikâyelere bölünür. Bu "
  "hiyerarşi WBS düzeyleriyle yaklaşık olarak eşlenebilir; eşleme bir standart zorunluluğu değil, bu "
  "çalışmanın varsayımıdır.")
note("Başlıkla ilgili dikkat.",
     "Bildiri başlığı WBS'nin <i>kullanıcı hikâyelerinden</i> çıkarıldığını söylerken odak cümlesi "
     "<i>müşteri şartnamelerinden</i> söz eder. Geliştirilen uygulamada WBS şartnameden üretilir; "
     "kullanıcı hikâyeleri sprintlerdeki kapsam kayması takibinde kullanılır. Bildiride ya başlık buna "
     "göre netleştirilmeli ya da hikâye listesinden WBS üretimi ayrıca denenip raporlanmalıdır.", SAND)

# 6 WBS
h1("6. WBS: İş Kırılım Yapısı")
P("WBS (Work Breakdown Structure), projenin hedeflerine ulaşmak ve teslimatlarını üretmek için ekibin "
  "yapacağı toplam iş kapsamının hiyerarşik olarak ayrıştırılmasıdır [9], [10]. WBS “işler ne zaman, kim "
  "tarafından yapılacak” sorusunu değil, <b>“neler teslim edilecek”</b> sorusunu yanıtlar. Zaman çizelgesi, "
  "maliyet tahmini, kaynak ataması ve risk analizi bu yapının üzerine kurulur.")
h2("6.1 Temel bileşenler")
table([
    ["Bileşen", "Açıklama"],
    ["Ayrıştırma", "Kapsamı ve teslimatları daha küçük, yönetilebilir parçalara bölme tekniği."],
    ["İş paketi", "En alt düzeydeki öğe; maliyet ve süresi tahmin edilip yönetilir."],
    ["Kontrol hesabı", "Kapsam, bütçe ve çizelgenin birlikte izlendiği yönetim noktası."],
    ["Planlama paketi", "İçeriği henüz ayrıntılandırılmamış geçici öğe (dalgalı planlama)."],
    ["WBS kodu", "Hiyerarşideki yeri gösteren numara: 1, 1.2, 1.2.1."],
    ["WBS sözlüğü", "Her öğenin açıklaması, kabul ölçütleri ve ilgili bilgileri."],
], [3.5, 12.5])
h2("6.2 Teslimat odaklı ve faaliyet/aşama odaklı yapı")
P("Teslimat odaklı WBS'de öğeler çıktılardır (“Ödeme modülü”). Aşama odaklı yapıda üst düzey analiz, "
  "tasarım, kodlama ve test gibi evrelerden oluşur. %100 kuralını ve kapsam takibini uygulamak için "
  "teslimat odaklı yapı daha uygundur; çünkü kapsam teslimatlarla tanımlanır.")
h2("6.3 “Hiyerarşi” ne demektir?")
P("Hiyerarşi bir ağaç yapısıdır: tek bir kök (projenin tamamı), her öğenin tek bir üst öğesi ve alt "
  "öğeleri vardır. Alt öğesi olmayanlar iş paketidir. Aynı üst öğeye bağlı öğelere <i>kardeş öğe</i> denir.")
figure(wbs_figure(), "Şekil 2. Teslimat odaklı örnek WBS.")
in_project("Model öğeleri kod, ad, açıklama, bağlı gereksinimler, kabul ölçütleri ve efor ile düz bir liste "
           "olarak döndürür; uygulama kodlardan ağacı kurar ve ağaç, akış şeması, sözlük ve izlenebilirlik "
           "görünümlerini üretir.")

# 7 %100
h1("7. %100 Kuralı")
P("%100 kuralı, WBS'nin proje kapsamında tanımlanan işin <b>tamamını</b> içermesini ve kapsam dışındaki "
  "işi <b>içermemesini</b> söyler. Kural her düzeyde geçerlidir: bir üst öğenin işi, alt öğelerinin "
  "işlerinin toplamına eşit olmalıdır [9]. Buradan üç tür ihlal doğar:")
table([
    ["İhlal", "Anlamı", "Sonucu"],
    ["Eksik iş", "Gereksinimin karşılığı olan iş paketi yok", "Plan ve bütçe eksik kalır"],
    ["Fazla iş", "Hiçbir gereksinime dayanmayan iş paketi var", "Onaylanmamış iş yapılır (gold plating)"],
    ["Örtüşme", "Aynı iş iki öğede birden yer alıyor", "Efor iki kez sayılır, sorumluluk belirsizleşir"],
], [3, 7, 6])
h2("7.1 Kuralın ölçülebilir hâle getirilmesi")
P("Kural sözel bir ilkedir. Bu çalışmada, gereksinim ile iş paketi arasındaki izlenebilirlik üzerinden "
  "üç ölçüte dönüştürülür (bu ölçütler çalışmanın önerisidir, standartta tanımlı değildir):")
P("Kapsama = en az bir iş paketine bağlanan gereksinim sayısı / toplam gereksinim sayısı", FORM)
P("Dayanaklılık = bir gereksinime veya proje yönetimine bağlanan iş paketi sayısı / toplam iş paketi sayısı", FORM)
P("Örtüşme oranı = örtüştüğü belirlenen kardeş çifti sayısı / toplam kardeş çifti sayısı", FORM)
example("Dört gereksinim olsun: R-001 kayıt, R-002 oturum açma, R-003 kartla ödeme, R-004 sayfa yükleme süresi. "
        "Şekil 2'de 1.1.1, 1.1.2 ve 1.2.1 sırasıyla R-001, R-002 ve R-003'e bağlıdır; 1.2.2 “Favori listesi” "
        "hiçbir gereksinime bağlı değildir; 1.3 proje yönetimidir. R-004 hiçbir pakette yoktur.<br/>"
        "Kapsama = 3/4 = <b>%75</b> (R-004 eksik). Dayanaklılık = 4/5 = <b>%80</b> (1.2.2 fazla iş). "
        "Kardeş çiftleri: kök altında 3, 1.1 altında 1, 1.2 altında 1, toplam 5; hakem bir çifti örtüşüyor "
        "bulursa örtüşme oranı 1/5 = <b>%20</b> olur. Hedef değerler: %100, %100, %0.")
note("Sınır.", "Bu ölçütler yalnızca <i>listelenen</i> gereksinimlere göre uyumu gösterir. Şartnamede hiç "
     "yazmayan veya listeye girmeyen işlerin eksikliğini kanıtlayamaz; uzman incelemesi gerekir.", SAND)
in_project("Kapsama ve dayanaklılık kodla hesaplanır (yapısal denetim). Örtüşme ve “paket gereksinimi "
           "gerçekten karşılıyor mu” sorusu LLM hakeme sorulur (anlamsal denetim). İhlal varsa bulgular "
           "modele geri verilerek düzeltme turu çalıştırılır.")

# 8 Sprint
h1("8. Sprint ve Çevik Çerçeve")
P("<b>Sprint</b>, Scrum'da bir ay veya daha kısa, sabit uzunlukta bir çalışma dönemidir; her sprint "
  "sonunda kullanılabilir bir ürün parçası hedeflenir [11].")
table([
    ["Kavram", "Açıklama"],
    ["Ürün iş listesi (product backlog)", "Üründe yapılabilecek işlerin sıralı ve sürekli değişen listesi."],
    ["Sprint iş listesi", "Sprint hedefi için seçilen işler ve bunları teslim etme planı."],
    ["Artım (increment)", "Sprintte tamamlanan, kullanılabilir ürün parçası."],
    ["Ürün sahibi (product owner)", "Ürün iş listesinden ve önceliklerden sorumlu kişi."],
    ["İş listesi iyileştirme", "Maddeleri küçültme ve ayrıntılandırma etkinliği."],
], [5, 11])
P("Çevik yaklaşımda değişiklik beklenen bir durumdur. Sorun değişikliğin kendisi değil, zaman ve kaynak "
  "etkisi değerlendirilmeden kapsama sızmasıdır.")

# 9 Kapsam kayması
h1("9. Kapsam, Kapsam Temeli ve Scope Creep")
P("<b>Proje kapsamı</b>, ürünü veya sonucu teslim etmek için yapılması gereken iştir. <b>Kapsam temeli</b> "
  "(scope baseline) onaylanmış kapsam beyanı, WBS ve WBS sözlüğünden oluşur; sonraki değişiklikler buna "
  "göre ölçülür [10]. <b>Scope creep (kapsam kayması)</b>, zaman, maliyet ve kaynaklarda karşılık gelen "
  "düzenleme yapılmadan kapsamın kontrolsüz genişlemesidir [10].")
table([
    ["Kavram", "Fark"],
    ["Kapsam değişikliği", "Değişiklik kontrolünden geçmiş, etkisi değerlendirilip onaylanmış ekleme veya çıkarma. Kayma değildir."],
    ["Scope creep", "Onaysız ve etkisi hesaba katılmamış genişleme; çoğu zaman küçük isteklerin birikmesiyle olur."],
    ["Gold plating", "Ekibin istenmeyen özellikleri kendiliğinden eklemesi."],
], [4, 12])
bullets([
    "<b>Yaygın nedenler:</b> belirsiz şartname, zayıf değişiklik kontrolü, paydaşlardan doğrudan gelen istekler, eksik gereksinim analizi.",
    "<b>Etkileri:</b> gecikme, bütçe aşımı, kalite düşüşü, ekip yorgunluğu.",
])
example("Temel kapsamda “kartla ödeme” vardır. 3. sprintte onaysız olarak “kripto parayla ödeme” istenirse "
        "bu bir genişlemedir. Aynı istek değişiklik kurulunca bütçe ve süre güncellenerek onaylanırsa kayma sayılmaz.")

# 10 Anlamsal takip
h1("10. Sprintler Arası Anlamsal Takip")
P("<b>Anlamsal takip</b>, yeni hikâyeleri sözcüklerine göre değil <b>anlamlarına</b> göre kapsam temeliyle "
  "karşılaştırmaktır. <b>Sprintler arası</b> olması, her sprintte eklenenlerin birikimli izlenmesi demektir.")
h2("10.1 Sözcüksel ve anlamsal benzerlik")
table([
    ["Yöntem", "Nasıl çalışır", "Güçlü / zayıf yanı"],
    ["TF-IDF", "Metni, ayırt edici parçalarına yüksek ağırlık veren bir vektöre çevirir [12].",
     "Hızlı ve ücretsiz; eş anlamlıları kaçırır."],
    ["Gömme (embedding)", "Sinir ağı metni anlamca yakın metinler yakın olacak biçimde vektöre çevirir [13].",
     "Eş anlamlıları yakalar; benzer ama farklı işleri karıştırabilir."],
    ["LLM hakem", "Model hikâyeyi ve aday kapsam öğelerini okuyup gerekçeli karar verir [3].",
     "Nüansı ayırır; ücretli, değişken ve yanılabilir."],
], [3, 7.5, 5.5])
P("İki vektör arasındaki yakınlık çoğunlukla <b>kosinüs benzerliği</b> ile ölçülür; bu çalışmadaki "
  "vektörlerde değer 0 ile 1 arasında yorumlanır:")
P("benzerlik(a, b) = (a · b) / (||a|| × ||b||)", FORM)
P("Benzerlik tek başına yetmez: “kartla ödeme” ile “kripto parayla ödeme” sözcük ve anlam bakımından yakın, "
  "kapsam açısından farklıdır. Bu yüzden iki aşamalı yapı kullanılır: önce benzerlikle aday kapsam öğeleri "
  "bulunur, sonra LLM hakem sınıflandırır.")
h2("10.2 Değişiklik sınıfları")
table([
    ["Sınıf", "Anlamı", "Temelde “kartla ödeme” varken örnek", "Kayma?"],
    ["Mevcut kapsam", "Tekrar veya yeniden ifade", "“Kredi kartımla ödemek istiyorum.”", "Hayır"],
    ["Netleştirme", "Ayrıntı ekler, yetenek eklemez", "“Kart numarasının biçimi denetlensin.”", "Hayır"],
    ["Genişleme", "İlgili öğeye yeni yetenek ekler", "“Kripto parayla ödeyebileyim.”", "Onaysızsa evet"],
    ["Yeni kapsam", "Temelde karşılığı yok", "“Satış raporu istiyorum.”", "Onaysızsa evet"],
    ["Çıkarma", "Kapsamı azaltır veya daraltır", "“Kartla ödemeden vazgeçildi.”", "Ayrıca raporlanır"],
], [2.8, 4, 6.4, 2.8])
h2("10.3 Kapsam Kayması İndeksi")
P("Kayma İndeksi (t) = t. sprinte kadar onaysız eklenen işin eforu / temel kapsamın eforu", FORM)
example("Temel kapsam 200 saattir. 1. sprintte onaysız bir genişleme (24 saat) ve onaylı bir yeni iş "
        "(16 saat) gelir: indeks 24/200 = <b>%12</b>. 2. sprintte onaysız 30 saatlik yeni iş eklenir: "
        "o sprintin kayması %15, birikimli indeks (24+30)/200 = <b>%27</b>.")
in_project("3. adımdaki “Kapsam kayması takibine geç” düğmesi WBS'yi temel yapar. Hikâyeler girilir, TF-IDF "
           "veya gömme ile adaylar bulunur, LLM sınıflandırır; kullanıcı kararı ve onay durumunu düzeltebilir. "
           "Eşik değerleri (0,15 ve 0,45) henüz etiketli veriyle doğrulanmamıştır.")

# 11 Ölçme
h1("11. Sonuçların Değerlendirilmesi")
P("“Otomatik” bir yöntemin başarısı, insanların hazırladığı doğru yanıtlarla (referans veri) "
  "karşılaştırılarak ölçülür. Kayma tespitinde “kayma” pozitif sınıftır:")
table([
    ["", "Gerçekte kayma", "Gerçekte kayma değil"],
    ["Sistem “kayma” dedi", "Doğru pozitif (TP)", "Yanlış pozitif (FP)"],
    ["Sistem “değil” dedi", "Yanlış negatif (FN)", "Doğru negatif (TN)"],
], [5, 5.5, 5.5])
P("Precision = TP / (TP + FP) &nbsp;&nbsp; Recall = TP / (TP + FN) &nbsp;&nbsp; "
  "F1 = 2 × Precision × Recall / (Precision + Recall)", FORM)
example("10 hikâyede TP = 3, FP = 1, FN = 1, TN = 5 ise precision 0,75; recall 0,75; F1 0,75 olur.")
P("Referans veriyi birden fazla kişi etiketliyorsa aralarındaki uyum <b>Cohen κ</b> ile raporlanır [14]: "
  "κ = (p<sub>o</sub> − p<sub>e</sub>) / (1 − p<sub>e</sub>); p<sub>o</sub> gözlenen uyum, p<sub>e</sub> "
  "şansa bağlı beklenen uyumdur. Örneğin p<sub>o</sub> = 0,85 ve p<sub>e</sub> = 0,50 ise κ = 0,70'tir.")

# 12 Sözlük
h1("12. Kısa Sözlük")
table([
    ["Terim", "İngilizcesi", "Kısa tanım"],
    ["Doğal dil işleme", "Natural Language Processing", "İnsan dilini bilgisayarla işleme alanı"],
    ["Büyük dil modeli", "Large Language Model", "Büyük veriyle eğitilmiş metin üreten model"],
    ["Kullanıcı hikâyesi", "User story", "Kullanıcı gözünden kısa gereksinim"],
    ["İş kırılım yapısı", "Work Breakdown Structure", "Kapsamın hiyerarşik ayrıştırılması"],
    ["İş paketi", "Work package", "WBS'nin en alt öğesi"],
    ["%100 kuralı", "100% rule", "Kapsamın tamamı, fazlası değil"],
    ["Kapsam temeli", "Scope baseline", "Onaylı karşılaştırma noktası"],
    ["Kapsam kayması", "Scope creep", "Kontrolsüz kapsam büyümesi"],
    ["İzlenebilirlik", "Traceability", "Gereksinim ile iş arasındaki bağ"],
    ["Gömme", "Embedding", "Metnin anlamsal vektör gösterimi"],
], [4, 5, 7])

h1("Kaynaklar")
refs = [
    "D. Jurafsky, J. H. Martin, <i>Speech and Language Processing</i>, 3rd ed. (taslak). https://web.stanford.edu/~jurafsky/slp3/",
    "A. Vaswani vd., “Attention Is All You Need,” <i>NeurIPS</i>, 2017.",
    "L. Zheng vd., “Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena,” <i>NeurIPS Datasets and Benchmarks</i>, 2023.",
    "ISO/IEC/IEEE 29148:2018, <i>Systems and software engineering — Life cycle processes — Requirements engineering</i>.",
    "M. Cohn, <i>User Stories Applied: For Agile Software Development</i>. Addison-Wesley, 2004.",
    "R. Jeffries, “Essential XP: Card, Conversation, Confirmation,” 2001.",
    "B. Wake, “INVEST in Good Stories, and SMART Tasks,” 2003.",
    "G. Lucassen vd., “Improving agile requirements: the Quality User Story framework and tool,” <i>Requirements Engineering</i>, 21, 2016.",
    "Project Management Institute, <i>Practice Standard for Work Breakdown Structures</i>, 3rd ed., 2019.",
    "Project Management Institute, <i>A Guide to the Project Management Body of Knowledge (PMBOK Guide)</i>, 6th ed., 2017.",
    "K. Schwaber, J. Sutherland, <i>The Scrum Guide</i>, 2020. https://scrumguides.org",
    "G. Salton, C. Buckley, “Term-weighting approaches in automatic text retrieval,” <i>Information Processing &amp; Management</i>, 24(5), 1988.",
    "N. Reimers, I. Gurevych, “Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks,” <i>EMNLP-IJCNLP</i>, 2019.",
    "J. Cohen, “A coefficient of agreement for nominal scales,” <i>Educational and Psychological Measurement</i>, 20(1), 1960.",
]
for i, ref in enumerate(refs, 1):
    P(f"[{i}] {ref}", REF)
P("Bu rehberdeki künyeler ve atıf yapılan tanımlar genel bilgiye dayanır; kaynakların aslı bu çalışma sırasında "
  "açılıp denetlenmemiştir. Bildiride kullanmadan önce her birini aslından doğrulayın.",
  style("note", fontName="TNR-I", fontSize=9.5, leading=12, spaceBefore=6))


def page_number(canvas, doc):
    canvas.setFont("TNR", 9)
    canvas.drawCentredString(A4[0] / 2, 1.2 * cm, str(doc.page))


OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "WBS_Kavram_Rehberi.pdf")
SimpleDocTemplate(OUT, pagesize=A4, leftMargin=2.5 * cm, rightMargin=2.5 * cm, topMargin=2.2 * cm,
                  bottomMargin=2 * cm, title="Kavram Rehberi - NLP ile WBS Çıkarımı ve Scope Creep Tespiti").build(
    story, onFirstPage=page_number, onLaterPages=page_number)
print(OUT)
