# İlaç Lojistiği Mini-WMS Simülatörü (ABC–VED & FEFO vs. FIFO)

Standart depoculuk kurallarının (**tek başına ABC** ve **FIFO**) ilaç ve medikal lojistiğinde neden yetersiz kaldığını 365 günlük stokastik simülasyonla kanıtlayan, sıfır kurulumlu etkileşimli web aracı.

🔗 **Canlı Demo:** [Simülatörü Tarayıcıda Aç]((https://ahmet-can-demir.github.io/mini-wms-simulatoru/))

---

## Dokümantasyon

İlgilendiğin bölüme doğrudan geçebilirsin:

| Bölüm | İçerik |
| :--- | :--- |
| 🧭 [**Kullanım Kılavuzu**](docs/kullanim-kilavuzu.md) | Ekranla eş zamanlı 5 dakikalık tur, 4 hızlı deney ve Excel karnesi okuma rehberi |
| 📐 [**Teorik Bilgiler**](docs/teorik-bilgiler.md) | Ex-Ante 70/20/10 ABC–VED, $\sigma_L$ dahil $(s, S)$ formülleri, CRN ve 7/7 doğrulama |
| 📝 [**Öğrenci Notlarım & Hikâye**](docs/notlarim.md) | Bu konuya beni iten merak, ilk sürümde yakaladığımız hatalar ve başlangıç şartnamesi |

---

## Öne Çıkan Özellikler

* **Ex-Ante 70/20/10 ABC–VED Matrisi:** 18 sentetik jenerik ilaç (`100.000 TL/gün`), 9 hücrenin her birinde tam 2 ürün ve 3 yönetim kategorisi.
* **Adil FEFO vs. FIFO Yarışı (CRN):** 120 günlük tekil ısınma ve 0. gün derin klonlama ile iki politika birebir aynı raf, talep ve parti yaşı akışında yarışır.
* **Gerçekçi Sahaya Uygun Kısıtlar:** Eczane minimum raf ömrü kabul eşiği (`30–120 gün`), kısa miat kurtarma/iskonto kanalı, `2–8°C` soğuk zincir arızası ve seçici salgın talep şoku.
* **Canlı Zaman Çubuğu & Lot Akordeonu:** Gün `1–365` oynatıcı ile herhangi bir gündeki tekil parti (`ACTIVE` / `SHORT_DATED`) ve açık sipariş (`PO`) detaylarını inceleme.
* **3 Sayfalık Excel Depo Karnesi:** Çevrimiçi `.xlsx` (SheetJS) ve çevrimdışı UTF-8 BOM Türkçe Excel uyumlu `.csv` dışa aktarma.
* **7/7 Otomatik Motor Doğrulaması:** Kütle dengesi, çifte zarar yasağı ve kümülatif kayıp monotonluğu her koşuda `MiniWMSEngine.runSelfCheck()` ile otomatik denetlenir.

---

## Yerelde Çalıştırma ve Dosya Yapısı

Herhangi bir kurulum, derleyici veya sunucu gerekmez. Depoyu indirip `index.html` dosyasına çift tıklaman yeterlidir (`file://` uyumludur).

```text
├── index.html                 # Arayüz iskeleti ve Metodoloji modalı
├── style.css                  # Kurumsal-analitik responsive tasarım
├── engine.js                  # DOM'dan bağımsız saf simülasyon motoru
├── app.js                     # Grafikler (Chart.js), oynatıcı ve Excel/CSV aktarıcı
├── README.md                  # Genel bakış ve dokümantasyon yönlendirmesi
└── docs/
    ├── kullanim-kilavuzu.md   # Adım adım kullanım rehberi
    ├── teorik-bilgiler.md     # Matematiksel model ve varsayımlar
    └── notlarim.md            # Proje günlüğü ve öğrenci notları
```

## Kullanılan Teknolojiler

* **Çekirdek:** Vanilla JavaScript (ES5/ES6, bağımlılıksız deterministik motor)
* **Görselleştirme & Raporlama:** Chart.js 4, SheetJS (`xlsx`)
