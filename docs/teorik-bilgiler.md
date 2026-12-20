[← Ana Sayfa](../README.md) · [Kullanım Kılavuzu](kullanim-kilavuzu.md) · **Teorik Bilgiler** · [Notlarım](notlarim.md)

# Teorik Çerçeve ve Mühendislik Matematiği

Bu doküman, simülatörün DOM'dan tamamen bağımsız çalışan çekirdek motoru (`engine.js`) içinde koşturulan Yöneylem Araştırması ve stok kontrol modelini teknik ayrıntılarıyla açıklar.

---

## 1. Sentetik Katalog ve Ex-Ante 70/20/10 ABC–VED Mimarisi

Simülatör gerçek ilaç veya firma adı kullanmadan, bölgesel bir ecza deposunun ürün gamını temsil eden **18 jenerik SKU** üzerinde çalışır. Katalogda **5 soğuk zincir (`2–8°C`)** ürünü (`ILC-01, ILC-02, ILC-03, ILC-07, ILC-14`) ve **6 salgın/mevsimsel talep şokuna hassas** ürün (`ILC-03, ILC-08, ILC-09, ILC-13, ILC-15, ILC-16`) yer alır.

* **Neden Ex-Ante Sınıflandırma?** Sipariş politikaları 1. günden itibaren ABC–VED sınıfına göre çalışmak zorundadır; yıl sonunda krizlerle bozulmuş gerçekleşen satışları geriye dönük 1. güne uygulamak nedensellik hatası yaratır. Bu nedenle 0. günde her ürünün beklenen yıllık tüketim değeri hesaplanır:

$$V_i = \mu_{d,i} \times 365 \times c_i$$

Kataloğun toplam günlük beklenen akışı tam `100.000 TL` (`36.500.000 TL/yıl`) olarak dengelenmiştir.

* **70 / 20 / 10 Sınır Kuralı:** Ürünler $V_i$ değerine göre büyükten küçüğe sıralanır. Her ürünün *kendisinden önceki* ürünlerin kümülatif değer payı ($P_{\text{önceki}}$) kontrol edilir:
  * $P_{\text{önceki}} < 0{,}70 \implies \mathbf{A}$ (6 SKU, toplam pay `%72,70`)
  * $0{,}70 \le P_{\text{önceki}} < 0{,}90 \implies \mathbf{B}$ (6 SKU, toplam pay `%18,82`)
  * $P_{\text{önceki}} \ge 0{,}90 \implies \mathbf{C}$ (6 SKU, toplam pay `%8,48`)

* **3×3 Matris ve Yönetim Kategorileri:** Katalog, 9 ABC–VED hücresinin her birine **tam 2 SKU** düşecek biçimde kuruludur ve ilaç deposu literatürüne uygun 3 kontrol kategorisine gruplanır:
  * **Kategori I (Sıkı Kontrol):** `AV, AE, AD, BV, CV`
  * **Kategori II (Dengeli Kontrol):** `BE, CE, BD`
  * **Kategori III (Basit/Periyodik Kontrol):** `CD`

---

## 2. ABC–VED'e Bağlı Dinamik `(s, S)` Stok Kontrol Politikası

ABC–VED matrisi yalnızca raporlama etiketi değildir; her SKU'nun emniyet stoğunu, yeniden sipariş noktasını ($s$) ve hedef maksimum stoğunu ($S$) doğrudan belirler. Gerçek ilaç tedarik zincirinde gümrük, kalite kontrol onayı ve dağıtıcı gecikmeleri önemli rol oynadığı için emniyet stoğu yalnızca talep varyansından değil, **talep ve tedarik süresi belirsizliğinin birleşik varyansından** hesaplanır:

$$\sigma_d = \mu_d \cdot CV_d$$

$$SS = \left\lceil z \cdot \sqrt{L \cdot \sigma_d^2 + \mu_d^2 \cdot \sigma_L^2} \right\rceil$$

$$s = \lceil \mu_d \cdot L \rceil + SS, \qquad S = s + \lceil \mu_d \cdot T_{\text{döngü}} \rceil$$

Burada $\sigma_L$ soğuk zincir (`2–8°C`) ürünlerde `4,5 gün`, standart ürünlerde `3,0 gün` olarak alınır.

| Hücre | Yönetim Kat. | Hedef Hizmet Düzeyi | $z$ Katsayısı | Sipariş Döngüsü ($T_{\text{döngü}}$) | Operasyonel Mantık |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **AV** | I | `%98,5` | `2,17` | `21 gün` | Pahalı + hayati: Yüksek koruma, miat riskini sınırlayan kontrollü döngü |
| **BV** | I | `%99,0` | `2,33` | `28 gün` | Orta maliyet + hayati: Çok yüksek servis düzeyi |
| **CV** | I | `%99,5` | `2,58` | `45 gün` | Ucuz + hayati: Düşük sermayeyle sıfıra yakın stoksuzluk koruması |
| **AE** | I | `%95,0` | `1,65` | `21 gün` | Pahalı + gerekli: Kontrollü emniyet tamponu |
| **AD** | I | `%85,0` | `1,04` | `14 gün` | Pahalı + ikame edilebilir: En yalın stok, minimum bağlı sermaye |
| **BE** | II | `%95,0` | `1,65` | `30 gün` | Dengeli orta öncelik |
| **CE** | II | `%97,0` | `1,88` | `45 gün` | Ucuz + gerekli: Rahat emniyet tamponu, düşük sipariş sıklığı |
| **BD** | II | `%90,0` | `1,28` | `25 gün` | Orta maliyet + ikame edilebilir: Esnek stok |
| **CD** | III | `%92,0` | `1,41` | `60 gün` | En düşük öncelik, en seyrek sipariş döngüsü |

### Sayısal Karşılaştırma Örneği
* `ILC-01 (AV, 3.600 TL, μd=5, L=7, σL=4,5)`: $SS = 50$, $s = 85$, $S = 190$ kutu.
* `ILC-05 (AD, 1.200 TL, μd=8, L=5, σL=3,0)`: $SS = 26$, $s = 66$, $S = 178$ kutu (yüksek birim fiyata rağmen düşük $z$ ve 14 günlük döngüyle sermaye bağını kısar).
* `ILC-13 (CV, 65 TL, μd=28, L=4, σL=3,0)`: $SS = 220$, $s = 332$, $S = 1.592$ kutu (ucuz birim maliyetle hayati üründe yüksek koruma sağlar).

### Envanter Pozisyonu (`IP`) ve Panik Siparişi Koruması
Sipariş tetiği yalnızca satılabilir aktif stok ve yoldaki açık siparişler üzerinden çalışır:

$$IP = \text{activeOnHand} + \text{onOrderQty}$$

Fiziksel olarak rafta dursa bile eczaneye satılamayan `SHORT_DATED` kutular $IP$ hesabına **kesinlikle dahil edilmez**. $IP \le s$ olduğunda $Q = \lceil S - IP \rceil$ adetlik tek bir `PurchaseOrder` açılır (`varış = t + L`); bu sayede kriz gününde stok sıfırlansa bile tedarik süresi boyunca her sabah mükerrer sipariş üretilmez.

---

## 3. Stokastik Talep, Parti Giriş Yaşı ve CRN (Ortak Rastgele Sayılar)

* **Deterministik PRNG ve Talep Dağılımı:** Sabit tohumlu **Mulberry32** üreteci ve **Box–Muller** dönüşümüyle günlük baz talep $D_{i,t} = \max(0, \text{round}(\mu_{d,i} + Z \cdot \sigma_{d,i}))$ olarak örneklenir. Katalogdaki tüm `demandCV` değerleri `0,18–0,28` aralığında olduğundan 0 noktasında kırpma sapması ihmal edilebilir düzeydedir. Salgın şoku aktifken yalnızca `surgeSensitive: true` ürünlerin günlük talebi `surgeMultiplier` ile çarpılır.
* **Parti Giriş Yaşı (Üçgen Dağılım) ve Dinamik Tedarikçi Tabanı:** Depoya gelen tüm partiler sabit raf ömrüyle girseydi ilk giren lot matematiksel olarak her zaman en yakın SKT'li lot olur ve FIFO ile FEFO arasında `0 TL` fark çıkardı. Gerçek dağıtım zincirindeki karma seri yaş farkını modellemek için her mal kabulde giriş yaş oranı $a \sim \text{Triangular}(0{,}10,\; 0{,}28,\; 0{,}62)$ çekilir. Eczane kabul eşiği (`E_eczane`) yükseltildiğinde yeni gelen partilerin rıhtımda anında reddedilip yapay bir ölüm döngüsü oluşturmasını önlemek için dinamik tedarikçi kabul tabanı uygulanır:

$$L_{\text{taban}} = \max(105,\; E_{\text{eczane}} + 15)$$

$$L_{\text{kalan}} = \max\!\Big(L_{\text{taban}},\; \text{round}\big(L_{\text{toplam}} \cdot (1 - a)\big)\Big)$$

* **CRN Senkronizasyonu:** İki politikanın sipariş günleri birbirinden kaysa dahi rastgelelik akışının kaymaması için 485 günlük talep matrisi (`120` ısınma + `365` simülasyon) ve her SKU'ya özel bağımsız parti yaşı tamponu simülasyon başında önceden üretilir.

---

## 4. Tekil 120 Günlük Isınma Periyodu ve 0. Gün Klonlama

En uzun sipariş döngüsü `CD` grubunda `60 gün` olduğu için depo 1. güne soğuk başlangıçla değil, denge durumunda (steady-state) girmek üzere $t = -119 \dots 0$ arasında **krizsiz tekil 120 günlük ısınma** koşturur. 0. gün sonunda oluşan raf dondurulur, tüm finansal sayaçlar sıfırlanır ve yalnızca **`ACTIVE`** (satılabilir) lotlar ile açık satın alma siparişleri derin klonlanarak hem FEFO'ya hem FIFO'ya **birebir aynı 0. gün deposu** teslim edilir.

---

## 5. Kesin 6 Adımlı Günlük Simülasyon Döngüsü (`t = 1..365`)

Her gün her iki politika için birebir şu sırada yürütülür:

1. **Mal Kabul:** `arrivalDay === t` olan açık siparişler yeni `ACTIVE` lot olarak rafa girer.
2. **Soğuk Zincir Arızası:** Kriz aktif ve `t === coldChainCrisisDay` ise, `isColdChain: true` ürünlerin raftaki yalnızca **`ACTIVE`** lotları anında `DESTROYED_COLD_CHAIN` statüsüne çekilir ve alış bedelinin `%100`'ü soğuk zincir zararına yazılır. Zaten eczane eşiğinin altına düşerek ticari ölü stok olmuş `SHORT_DATED` lotlara dokunulmaz; böylece hem çifte sayım engellenir hem de kümülatif önlenebilir kayıp kriz gününde yapay olarak geriye düşmez.
3. **Miat Dolumu (3a) ve Eczane Kabul Eşiği / Kısa Miat Kurtarma (3b):**
   * `expiryDay <= t` olan `ACTIVE` veya `SHORT_DATED` lotlar `EXPIRED` olur ve kalan adedin `%100` alış maliyeti **Miad İmha Zararı** yazılır.
   * `ACTIVE` olup `(expiryDay - t) < E_eczane` durumuna düşen lotlar eczane kabulünden çıkar: $\text{round}(\text{qty} \times \text{salvageRate})$ adet hızlı tüketim/iade kanalına sevk edilir (bedelin `salvagePriceRatio` kadarı **Kurtarılan Sermaye**, kalanı **İskonto Kaybı** olur); eritilemeyen kısım ise `SHORT_DATED` havuzuna alınır ve SKT dolduğunda 3a adımında imha edilir.
4. **Günlük Talep ve Filtreli Sevkiyat (Kayıp Satış / Lost Sales):** Yalnızca `ACTIVE` lotlar filtrelenir. **FEFO** önce `expiryDay ASC` (eşitlikte `receivedDay ASC`), **FIFO** ise önce `receivedDay ASC` (eşitlikte `expiryDay ASC`) sırasıyla çıkış yapar. Karşılanamayan talep ertesi güne devretmez (backorder yok), doğrudan kayıp satış (`stockout`) yazılır.
5. **Yenileme Kontrolü:** Her SKU için $IP = \text{activeOnHand} + \text{onOrderQty} \le s$ kontrolü yapılır ve gerekirse $\lceil S - IP \rceil$ adetlik yeni PO açılır.
6. **Gün Sonu Snapshot Kaydı:** Anlık raf değeri, 7 günlük hareketli `V` servis düzeyi ve zaman çubuğu akordeonu için o günkü birebir lot/PO anlık kopyaları kaydedilir.

---

## 6. Ufuk Kesilmesi (Horizon Effect) ve 7/7 Otomatik Motor Doğrulaması

Simülasyon 365. günde kesildiğinde yılın son aylarında kısa miata düşmüş ancak SKT'si 366+ güne sarkan `SHORT_DATED` partilerin zararını gizlememek için **Yıl Sonu Satılamaz Kısa Miat Riski** ayrı bir kalem olarak takip edilir ve önlenebilir kayıp formülüne eklenir:

$$\text{Toplam Önlenebilir Kayıp} = \text{Miad İmha Zararı} + \text{İskonto Kaybı} + \text{Yıl Sonu Kısa Miat Riski}$$

$$\text{FEFO Net Finansal Avantajı} = \text{FIFO}_{\text{önlenebilir}} - \text{FEFO}_{\text{önlenebilir}}$$

Motor her koşunun sonunda `MiniWMSEngine.runSelfCheck()` ile **7 bağımsız muhasebe ve tutarlılık denetimi** çalıştırır:

1. **Ex-Ante ABC–VED Dengesi:** 18 SKU, 9 hücrenin tamamında 2'şer ürün, toplam `100.000 TL/gün`.
2. **Çifte Zarar Yasağı ve Lot Korunumu:** Hiçbir lot hem `EXPIRED` hem `DESTROYED_COLD_CHAIN` olamaz; her lotun giren ve çıkan adetleri birebir eşittir.
3. **Negatif Olmayan Stok/PO Kontrolü:** `365 × 18` gün-ürün kaydında tüm stok ve PO değerleri $\ge 0$.
4. **Global ve SKU Bazlı Kütle Dengesi:** $\text{Başlangıç} + \text{Mal Kabul} = \text{Karşılanan} + \text{Kurtarılan} + \text{İmha} + \text{Soğuk Zincir İmha} + \text{Dönem Sonu Aktif} + \text{Dönem Sonu Kısa Miat}$.
5. **CRN Adil Yarış Eşitliği:** FEFO ve FIFO'nun 0. gün başlangıç stoğu ve 365 günlük toplam talebi birebir eşittir.
6. **Ufuk Kesilmesi ve Finansal Formül Tutarlılığı:** Kırılım toplamları ve FEFO net avantajı sıfır yuvarlama sapmasıyla tutar.
7. **Kümülatif Önlenebilir Kayıp Monotonluğu:** 365 gün boyunca hem FEFO hem FIFO için kümülatif önlenebilir kayıp hiçbir günde bir önceki günden küçük olamaz.
