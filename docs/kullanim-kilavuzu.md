[← Ana Sayfa](../README.md) · **Kullanım Kılavuzu** · [Teorik Bilgiler](teorik-bilgiler.md) · [Notlarım](notlarim.md)

# Kullanım Kılavuzu: Ekranla Eş Zamanlı 5 Dakikalık Tur

Bu simülatör tek bir soruya net bir cevap vermek için tasarlandı: **Standart bir depoda gayet iyi çalışan klasik kurallar (tek başına ABC ve FIFO), neden bir ilaç deposunda hem hastayı hem sermayeyi riske atar?**

Programı açtığında herhangi bir kurulum veya sunucu beklemeden, 18 farklı ilacın bulunduğu bir bölgesel ecza deposunun 365 günlük operasyonu saniyenin çok altında hesaplanıp önüne gelir. Sayfayı bir yandan açık tutup aşağıdaki 4 adımı sırayla izlersen tüm sistemi birkaç dakikada çözebilirsin.

---

## 1. Adım: İlk Açılışta Ekrana Nasıl Bakmalısın?

Sayfa her açıldığında varsayılan **Normal Yıl (Gün 365, Seed 42)** senaryosuyla ve zaman çubuğu 365. günde duraklatılmış halde karşına gelir. Gözünü ilk yakalayacak iki yer var:

* **Sağ Üstteki `FEFO (Önerilen)` / `FIFO (Klasik)` Anahtarı:** Arka planda simülatör **her zaman hem FEFO'yu hem FIFO'yu aynı anda ve birebir aynı müşteri talebiyle yarıştırır**. Üstteki bu anahtar, motoru baştan değiştirmek yerine yalnızca alttaki matriste, zaman serisi grafiğinde ve ürün raflarında *hangi deponun içine bakacağını* seçmeni sağlar.
* **Üstteki 4 Özet KPI Kartı:**
  * **Önlenebilir Miat & İskonto Kaybı:** O an seçili olan politikanın (`FEFO` veya `FIFO`) yıl boyunca son kullanma tarihi yüzünden ürettiği toplam faturayı gösterir. Alt satırda bu faturanın üç parçaya (fiili imha, hızlı kanal iskontosu ve yıl sonunda rafta satılamadan kalmış kısa miat stoğu) nasıl dağıldığını okursun.
  * **FEFO Net Finansal Tasarrufu:** Hangi görünümde olursan ol, FIFO yerine FEFO kullanmanın yıl sonunda kasada bıraktığı net TL farkını ve yüzdesel düşüşü verir. Varsayılan `Seed 42` açılışında FIFO `860.294 TL` önlenebilir kayıp üretirken FEFO bunu `348.307 TL`'ye indirir; yani tek bir toplama kuralı değişikliğiyle **`511.987 TL` (`%59,51`)** tasarruf edildiğini ilk saniyede görürsün.
  * **Hayati Ürün (`V`) Servis Düzeyi:** Hayati öneme sahip (`Vital`) ilaçlarda gelen talebin yüzde kaçının karşılandığını ve kaç kutunun stoksuzluk yüzünden kaçırıldığını izler.
  * **Kurtarılan Sermaye & Kriz Zararı:** Miat sınırına inen ilaçların iskontolu/hızlı tüketim kanalıyla kasaya geri döndürülen bedelini ve soğuk zincir arızası açıksa dışsal imha zararını ayrı gösterir. Soğuk zincir zararı kasten önlenebilir kayıp kartına karıştırılmaz; böylece FEFO'nun gerçek performansı dışsal bir arıza yüzünden bulanıklaşmaz.

---

## 2. Adım: Sol Panelde 4 Hızlı Deney Yap

Sol paneldeki her kaydırıcıyı oynattığında tüm 365 gün anında yeniden hesaplanır. Kılavuzu okurken şu 4 küçük deneyi sırayla denemek sistemin bütün mantığını ezberletmeden hissettirir:

1. **Eczane Eşiğini Sıkılaştır (`90 gün → 120 gün`):** Gerçek sahada bir ilacın son kullanma tarihinin geçmesine gerek yoktur; eczaneler genellikle raf ömrü 90 günün altına inen kutuları kabul etmez. Sol paneldeki **Eczane Min. Kabul Eşiği** kaydırıcısını `120 güne` çektiğinde, ürünlerin rafta satılabilir ömrü daraldığı için hem kısa miat hem de FEFO/FIFO makasının nasıl büyüdüğünü anında görürsün. *(Gerçek depoculuk gereği eczane şartı sıkılaşınca deponun tedarikçiden kabul ettiği minimum raf ömrü de otomatik olarak `Eşik + 15 gün` tabanına çıkar; böylece yeni gelen mallar rıhtımda anında reddedilmez.)*
2. **Kurtarma Kanalını Kapat (`Hızlı Tüketim / İade Oranı: %50 → %0`):** Varsayılan durumda kısa miata düşen kutuların yarısı yüksek tüketimli hastanelere veya tedarikçi değişimine maliyetin `%65`'inden sevk edilerek sermayenin bir kısmı kurtarılır (`%35` iskonto kaybı yazılır). Bu kaydırıcıyı **`%0`** yaptığında kurtarma kanalı tamamen kapanır; kısa miata düşen her kutu rafta bekleyip süresi dolduğunda `%100` imha zararına dönüşür ve kaybın ne kadar sertleştiğini görürsün.
3. **Kriz Senaryolarını Patlat ve Zaman Çubuğuyla İzle:** Sol üstten önce **Soğuk Zincir Krizi** butonuna bas. 60. günde `2–8°C` soğuk odada arıza yaşanır ve soğuk zincirdeki 5 ilacın raftaki tüm satılabilir stokları tek günde imha olur. Şimdi zaman çubuğundaki **`Kriz Gününe Atla`** butonuna tıkla; doğrudan 60. güne gidersin. Ardından **`Oynat`** tuşuna basıp (veya kaydırıcıyı 60'tan 75'e sürükleyip) stok değerinin tek günde nasıl dibe vurduğunu, `V` grubu servis düzeyinin düştüğünü ve `(s, S)` politikasının açtığı tek bir toparlanma siparişiyle deponun kaç günde normale döndüğünü izle. Aynı deneyi **Salgın Şoku** ve **Çift Kriz** butonlarıyla da tekrarlayabilirsin.
4. **3×3 Matristen Rafların İçine İn:** Sayfanın ortasındaki **İnteraktif 3×3 ABC–VED Matrisi** sadece görsel bir özet değildir; canlı bir filtredir.
   * **`AV`** (pahalı ve hayati) hücresine tıkla; alttaki tablo sadece o 2 ilaca (`ILC-01` ve `ILC-02`) daralır.
   * `ILC-01` satırına tıklayıp **`▶` akordeonunu aç**. O gün rafta duran her bir lotun giriş gününü, SKT gününü, kalan ömrünü, `ACTIVE` / `SHORT_DATED` durumunu ve yoldaki satın alma siparişlerini (`PO`) tek tek görürsün.
   * Aynı gün ve aynı açık akordeon üzerinde sağ üstten **`FEFO` ↔ `FIFO`** geçişi yap: FIFO'da eski ama uzun ömürlü bir lot tüketilirken daha yakın SKT'li bir lotun rafta bekleyip nasıl `SHORT_DATED` uyarısına düştüğünü kendi gözünle karşılaştırabilirsin.

---

## 3. Adım: 3 Grafiği ve Zaman Çubuğunu Okuma

* **Zaman Çubuğu (`Gün 1 – 365`):** `1x / 5x / 15x` hızlarında oynatabilir, kaydırıcıyı istediğin güne çekebilir veya doğrudan **Grafik 3'ün üzerinde herhangi bir güne tıklayarak** siyah gün imlecini (`G...`) o tarihe ışınlayabilirsin. Gün değiştikçe KPI kartları, matris hücreleri ve alttaki lot akordeonu o güne göre anlık güncellenir.
* **Grafik 1 — FIFO vs. FEFO Kümülatif Kayıp Kırılımı:** İki politikayı yan yana koyar. İlk yığılmış çubuk üç önlenebilir kaybı (kırmızı: Miad İmha, sarı: İskonto Kaybı, mor: Kalan Kısa Miat Riski), yanındaki ayrı mavi çubuk ise dışsal Soğuk Zincir Zararını gösterir.
* **Grafik 2 — Hücre Bazlı Bağlı Sermaye & Servis Düzeyi:** ABC–VED matrisinin asıl stratejik kontrastını kanıtlar. Yeşil **`CV`** (ucuz ama hayati) çubuğunun çok düşük bağlı sermayeyle neredeyse `%100` servis verdiğini; turuncu **`AD`** (pahalı ama ikame edilebilir) çubuğunun ise gereksiz sermaye bağlamamak için bilinçli olarak dar stokla tutulduğunu tek bakışta okursun.
* **Grafik 3 — 365 Günlük Stok Değeri & 7 Günlük Hareketli `V` Servis Düzeyi:** Sol eksende aktif ve kısa miat stok değerini (TL), sağ eksende ise günlük tekil sıçramalardan arındırılmış 7 günlük hareketli `V` grubu servis düzeyini (%) gösterir. Mavi kesikli çizgi soğuk zincir arıza gününü, turuncu gölgeli bant ise salgın talep şoku dönemini işaretler.

---

## 4. Adım: Farklı Senaryolar Üretme ve Excel Depo Karnesi

* **Tekrarlanabilirlik (`Tohum / Seed`):** Sol alttaki **Yeni Senaryo Üret** butonu yeni bir rastgele talep ve parti yaşı yılı üretir. Aynı `Seed` numarasını başka bir bilgisayarda girdiğinde kuruşu kuruşuna aynı 365 gün yeniden oluşur.
* **Excel Depo Karnesi (`.xlsx` ve Çevrimdışı CSV):** Sağ üstteki **Excel Depo Karnesi İndir** butonuna bastığında 3 çalışma sayfalı gerçek bir `.xlsx` dosyası iner:
  1. `Yonetici_Ozeti`: Seçilen tüm parametreler, otomatik doğrulama durumu (`GEÇTİ 7/7`) ve FEFO vs. FIFO finansal kıyaslama tablosu.
  2. `Urun_Depo_Karnesi`: 18 ilacın her biri için maliyet, soğuk zincir/salgın bayrağı, `(SS, s, S)` politika değerleri, bağlı sermaye ve FIFO–FEFO net farkını içeren 19 sütunluk detaylı karne.
  3. `Gunluk_Zaman_Serisi`: Kendi Excel grafiklerini çizmek isteyenler için 1'den 365'e günlük stok, kümülatif kayıp ve `V` servis serileri.
* **Çevrimdışı Yedek:** İnternet bağlantısı yoksa veya CDN yüklenemezse araç otomatik olarak Türkçe karakterleri (`UTF-8 BOM`) ve sütun ayraçlarını (`;` / ondalık `,`) koruyan Excel uyumlu CSV dosyası indirir.
