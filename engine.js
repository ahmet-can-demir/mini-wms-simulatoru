/**
 * ============================================================================
 * İlaç Lojistiği Mini-WMS Simülatörü — Saf Simülasyon Motoru (engine.js)
 * ============================================================================
 * Tamamen DOM'dan bağımsız, deterministik (Mulberry32 + CRN), file:// uyumlu
 * Yöneylem Araştırması / Stok Kontrol simülasyon motoru.
 * Dışa aktarım: window.MiniWMSEngine
 * ============================================================================
 */
(function (global) {
  'use strict';

  // --------------------------------------------------------------------------
  // 1. SABİTLER, VARSAYILAN PARAMETRELER VE ÖN AYARLI SENARYOLAR
  // --------------------------------------------------------------------------

  var VERSION = '1.2.0';
  var WARMUP_DAYS = 120;
  var SIM_DAYS = 365;

  // Parti giriş yaşı Üçgen Dağılım parametreleri (%10 - %28 - %62)
  var ENTRY_AGE_TRIANGULAR = Object.freeze({
    min: 0.10,
    mode: 0.28,
    max: 0.62
  });

  // Tedarikçi mal kabul baz minimum kalan raf ömrü tabanı (gün)
  // Etkin taban: Math.max(SUPPLIER_MIN_REMAINING_DAYS, config.pharmacyMinShelfLife + 15)
  var SUPPLIER_MIN_REMAINING_DAYS = 105;

  // 3x3 ABC-VED matris hücre sırası
  var CELL_ORDER = Object.freeze([
    'AV', 'AE', 'AD',
    'BV', 'BE', 'BD',
    'CV', 'CE', 'CD'
  ]);

  // ABC-VED hücre bazlı (s, S) stok kontrol politikası tablosu
  var POLICY_TABLE = Object.freeze({
    AV: Object.freeze({ cell: 'AV', managementCategory: 'I',   targetServiceLevel: 0.985, z: 2.17, cycleDays: 21 }),
    BV: Object.freeze({ cell: 'BV', managementCategory: 'I',   targetServiceLevel: 0.990, z: 2.33, cycleDays: 28 }),
    CV: Object.freeze({ cell: 'CV', managementCategory: 'I',   targetServiceLevel: 0.995, z: 2.58, cycleDays: 45 }),
    AE: Object.freeze({ cell: 'AE', managementCategory: 'I',   targetServiceLevel: 0.950, z: 1.65, cycleDays: 21 }),
    AD: Object.freeze({ cell: 'AD', managementCategory: 'I',   targetServiceLevel: 0.850, z: 1.04, cycleDays: 14 }),
    BE: Object.freeze({ cell: 'BE', managementCategory: 'II',  targetServiceLevel: 0.950, z: 1.65, cycleDays: 30 }),
    CE: Object.freeze({ cell: 'CE', managementCategory: 'II',  targetServiceLevel: 0.970, z: 1.88, cycleDays: 45 }),
    BD: Object.freeze({ cell: 'BD', managementCategory: 'II',  targetServiceLevel: 0.900, z: 1.28, cycleDays: 25 }),
    CD: Object.freeze({ cell: 'CD', managementCategory: 'III', targetServiceLevel: 0.920, z: 1.41, cycleDays: 60 })
  });

  // Varsayılan kontrol paneli konfigürasyonu
  var DEFAULT_CONFIG = Object.freeze({
    seed: 42,
    pharmacyMinShelfLife: 90,      // 30 - 120 gün (adım 15)
    salvageRate: 0.50,             // 0.00 - 1.00 (adım 0.10)
    salvagePriceRatio: 0.65,       // 0.40 - 0.85 (adım 0.05)
    coldChainCrisisEnabled: false,
    coldChainCrisisDay: 60,        // 15 - 330
    surgeCrisisEnabled: false,
    surgeStartDay: 120,            // 15 - 320
    surgeDuration: 14,             // 7 - 30 gün
    surgeMultiplier: 2.5           // 1.5 - 3.5 (adım 0.25)
  });

  // Tek tık hazır senaryolar
  var PRESETS = Object.freeze({
    normal: Object.freeze({
      id: 'normal',
      label: 'Normal Yıl',
      description: 'Krizsiz standart ilaç deposu operasyonu (90 gün eşik, %50 kurtarma, %65 iskonto geliri).',
      overrides: Object.freeze({
        pharmacyMinShelfLife: 90,
        salvageRate: 0.50,
        salvagePriceRatio: 0.65,
        coldChainCrisisEnabled: false,
        surgeCrisisEnabled: false
      })
    }),
    surge: Object.freeze({
      id: 'surge',
      label: 'Salgın Şoku',
      description: '120. günde başlayan, 14 gün süren 2,5x mevsimsel/salgın talep dalgası.',
      overrides: Object.freeze({
        coldChainCrisisEnabled: false,
        surgeCrisisEnabled: true,
        surgeStartDay: 120,
        surgeDuration: 14,
        surgeMultiplier: 2.5
      })
    }),
    coldChain: Object.freeze({
      id: 'coldChain',
      label: 'Soğuk Zincir Krizi',
      description: '60. günde 2–8°C soğuk oda arızası nedeniyle tüm soğuk zincir stoklarının imhası.',
      overrides: Object.freeze({
        coldChainCrisisEnabled: true,
        coldChainCrisisDay: 60,
        surgeCrisisEnabled: false
      })
    }),
    doubleCrisis: Object.freeze({
      id: 'doubleCrisis',
      label: 'Çift Kriz',
      description: '60. günde soğuk zincir arızası ve 120. günde 14 günlük 2,5x salgın şoku bir arada.',
      overrides: Object.freeze({
        coldChainCrisisEnabled: true,
        coldChainCrisisDay: 60,
        surgeCrisisEnabled: true,
        surgeStartDay: 120,
        surgeDuration: 14,
        surgeMultiplier: 2.5
      })
    })
  });

  // --------------------------------------------------------------------------
  // 2. SABİT 18 ÜRÜNLÜK SENTETİK İLAÇ KATALOĞU (GÜNLÜK TOPLAM = 100.000 TL)
  // --------------------------------------------------------------------------

  var RAW_CATALOG = Object.freeze([
    Object.freeze({ skuId: 'ILC-01', name: 'Monoklonal Antikor Enjeksiyon',   category: 'Onkoloji / Biyolojik',   unitCost: 3600, baseDailyDemand: 5,  demandCV: 0.25, leadTimeDays: 7, leadTimeSD: 4.5, totalShelfLife: 220, vedClass: 'V', isColdChain: true,  surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-02', name: 'Rekombinant Faktör VIII Flakon',  category: 'Hematoloji / Biyolojik', unitCost: 2800, baseDailyDemand: 5,  demandCV: 0.25, leadTimeDays: 7, leadTimeSD: 4.5, totalShelfLife: 240, vedClass: 'V', isColdChain: true,  surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-03', name: 'İmmünoglobulin IV Flakon',        category: 'İmmünoloji',             unitCost: 1500, baseDailyDemand: 8,  demandCV: 0.22, leadTimeDays: 6, leadTimeSD: 4.5, totalShelfLife: 240, vedClass: 'E', isColdChain: true,  surgeSensitive: true  }),
    Object.freeze({ skuId: 'ILC-04', name: 'Hedefe Yönelik Kinaz İnhibitörü', category: 'Onkoloji',               unitCost: 1100, baseDailyDemand: 10, demandCV: 0.20, leadTimeDays: 6, leadTimeSD: 3.0, totalShelfLife: 270, vedClass: 'E', isColdChain: false, surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-05', name: 'Biyolojik Dermatoloji Kalemi',    category: 'Dermatoloji',            unitCost: 1200, baseDailyDemand: 8,  demandCV: 0.20, leadTimeDays: 5, leadTimeSD: 3.0, totalShelfLife: 270, vedClass: 'D', isColdChain: false, surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-06', name: 'Kombine İnhaler Kartuş',          category: 'Göğüs Hastalıkları',     unitCost: 900,  baseDailyDemand: 9,  demandCV: 0.22, leadTimeDays: 5, leadTimeSD: 3.0, totalShelfLife: 260, vedClass: 'D', isColdChain: false, surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-07', name: 'Hızlı Etkili İnsülin Kalemi',     category: 'Endokrinoloji',          unitCost: 500,  baseDailyDemand: 9,  demandCV: 0.18, leadTimeDays: 5, leadTimeSD: 4.5, totalShelfLife: 240, vedClass: 'V', isColdChain: true,  surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-08', name: 'Geniş Spektrumlu IV Antibiyotik', category: 'Enfeksiyon',             unitCost: 320,  baseDailyDemand: 12, demandCV: 0.25, leadTimeDays: 5, leadTimeSD: 3.0, totalShelfLife: 270, vedClass: 'V', isColdChain: false, surgeSensitive: true  }),
    Object.freeze({ skuId: 'ILC-09', name: 'Oral Beta-Laktam Antibiyotik',    category: 'Enfeksiyon',             unitCost: 220,  baseDailyDemand: 15, demandCV: 0.25, leadTimeDays: 5, leadTimeSD: 3.0, totalShelfLife: 260, vedClass: 'E', isColdChain: false, surgeSensitive: true  }),
    Object.freeze({ skuId: 'ILC-10', name: 'Antikoagülan Film Tablet',        category: 'Kardiyoloji',            unitCost: 200,  baseDailyDemand: 14, demandCV: 0.18, leadTimeDays: 5, leadTimeSD: 3.0, totalShelfLife: 300, vedClass: 'E', isColdChain: false, surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-11', name: 'Proton Pompa İnhibitörü Kapsül',  category: 'Gastroenteroloji',       unitCost: 240,  baseDailyDemand: 10, demandCV: 0.20, leadTimeDays: 4, leadTimeSD: 3.0, totalShelfLife: 300, vedClass: 'D', isColdChain: false, surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-12', name: 'İkinci Kuşak Antihistaminik',     category: 'Alerji',                 unitCost: 180,  baseDailyDemand: 11, demandCV: 0.22, leadTimeDays: 4, leadTimeSD: 3.0, totalShelfLife: 330, vedClass: 'D', isColdChain: false, surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-13', name: 'Adrenalin Acil Ampul',            category: 'Acil Tıp',               unitCost: 65,   baseDailyDemand: 28, demandCV: 0.25, leadTimeDays: 4, leadTimeSD: 3.0, totalShelfLife: 300, vedClass: 'V', isColdChain: false, surgeSensitive: true  }),
    Object.freeze({ skuId: 'ILC-14', name: 'Tetanoz Aşısı Enjektör',          category: 'Aşı / Acil',             unitCost: 110,  baseDailyDemand: 15, demandCV: 0.22, leadTimeDays: 5, leadTimeSD: 4.5, totalShelfLife: 260, vedClass: 'V', isColdChain: true,  surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-15', name: 'İzotonik Serum 500 ml',           category: 'Acil / Servis',          unitCost: 55,   baseDailyDemand: 26, demandCV: 0.25, leadTimeDays: 4, leadTimeSD: 3.0, totalShelfLife: 330, vedClass: 'E', isColdChain: false, surgeSensitive: true  }),
    Object.freeze({ skuId: 'ILC-16', name: 'Parasetamol Ateş Düşürücü Şurup', category: 'Pediatri / Genel',       unitCost: 50,   baseDailyDemand: 26, demandCV: 0.28, leadTimeDays: 4, leadTimeSD: 3.0, totalShelfLife: 330, vedClass: 'E', isColdChain: false, surgeSensitive: true  }),
    Object.freeze({ skuId: 'ILC-17', name: 'Multivitamin & Mineral Tablet',   category: 'Destek',                 unitCost: 60,   baseDailyDemand: 20, demandCV: 0.18, leadTimeDays: 4, leadTimeSD: 3.0, totalShelfLife: 360, vedClass: 'D', isColdChain: false, surgeSensitive: false }),
    Object.freeze({ skuId: 'ILC-18', name: 'Nazal Tuzlu Su Spreyi',           category: 'KBB / Destek',           unitCost: 45,   baseDailyDemand: 24, demandCV: 0.20, leadTimeDays: 4, leadTimeSD: 3.0, totalShelfLife: 390, vedClass: 'D', isColdChain: false, surgeSensitive: false })
  ]);

  // --------------------------------------------------------------------------
  // 3. YARDIMCI MATEMATİK VE DETERMINİSTİK PRNG FONKSİYONLARI
  // --------------------------------------------------------------------------

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function roundMoney(value) {
    return Math.round(value * 100) / 100;
  }

  /**
   * Dinamik tedarikçi kabul tabanı: rıhtımda anında reddedilme döngüsünü önler.
   * 90 gün eşiğinde 105 gün korunur; 120 gün eşiğinde 135 gün olur.
   */
  function getEffectiveSupplierMinRemainingDays(config) {
    return Math.max(SUPPLIER_MIN_REMAINING_DAYS, config.pharmacyMinShelfLife + 15);
  }

  /**
   * Mulberry32 deterministik 32-bit PRNG (0 <= u < 1).
   */
  function createMulberry32(seed) {
    var a = (seed >>> 0);
    return function nextRandom() {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Box-Muller dönüşümü ile standart normal rastgele değişken N(0, 1).
   */
  function sampleStandardNormal(rng) {
    var u1 = rng();
    while (u1 <= 1e-12) {
      u1 = rng();
    }
    var u2 = rng();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  /**
   * Üçgen Dağılım (Triangular Distribution) örneklemesi.
   */
  function sampleTriangular(rng, min, mode, max) {
    var u = rng();
    var fc = (mode - min) / (max - min);
    if (u < fc) {
      return min + Math.sqrt(u * (max - min) * (mode - min));
    }
    return max - Math.sqrt((1 - u) * (max - min) * (max - mode));
  }

  /**
   * Kullanıcı konfigürasyonunu varsayılanlarla birleştirir ve güvenli aralıklara sabitler.
   */
  function normalizeConfig(userConfig) {
    var src = userConfig || {};
    var seedNum = Number(src.seed);
    var seed = Number.isFinite(seedNum) ? Math.floor(Math.abs(seedNum)) % 2147483647 : DEFAULT_CONFIG.seed;
    if (seed === 0) seed = DEFAULT_CONFIG.seed;

    var pharmacyMinShelfLife = Number.isFinite(Number(src.pharmacyMinShelfLife))
      ? clamp(Math.round(Number(src.pharmacyMinShelfLife)), 30, 120)
      : DEFAULT_CONFIG.pharmacyMinShelfLife;

    var salvageRate = Number.isFinite(Number(src.salvageRate))
      ? clamp(Number(src.salvageRate), 0, 1)
      : DEFAULT_CONFIG.salvageRate;

    var salvagePriceRatio = Number.isFinite(Number(src.salvagePriceRatio))
      ? clamp(Number(src.salvagePriceRatio), 0.40, 0.85)
      : DEFAULT_CONFIG.salvagePriceRatio;

    var coldChainCrisisEnabled = Boolean(
      src.coldChainCrisisEnabled !== undefined ? src.coldChainCrisisEnabled : DEFAULT_CONFIG.coldChainCrisisEnabled
    );
    var coldChainCrisisDay = Number.isFinite(Number(src.coldChainCrisisDay))
      ? clamp(Math.round(Number(src.coldChainCrisisDay)), 15, 330)
      : DEFAULT_CONFIG.coldChainCrisisDay;

    var surgeCrisisEnabled = Boolean(
      src.surgeCrisisEnabled !== undefined ? src.surgeCrisisEnabled : DEFAULT_CONFIG.surgeCrisisEnabled
    );
    var surgeStartDay = Number.isFinite(Number(src.surgeStartDay))
      ? clamp(Math.round(Number(src.surgeStartDay)), 15, 320)
      : DEFAULT_CONFIG.surgeStartDay;
    var surgeDuration = Number.isFinite(Number(src.surgeDuration))
      ? clamp(Math.round(Number(src.surgeDuration)), 7, 30)
      : DEFAULT_CONFIG.surgeDuration;
    var surgeMultiplier = Number.isFinite(Number(src.surgeMultiplier))
      ? clamp(Number(src.surgeMultiplier), 1.5, 3.5)
      : DEFAULT_CONFIG.surgeMultiplier;

    return {
      seed: seed,
      pharmacyMinShelfLife: pharmacyMinShelfLife,
      salvageRate: salvageRate,
      salvagePriceRatio: salvagePriceRatio,
      coldChainCrisisEnabled: coldChainCrisisEnabled,
      coldChainCrisisDay: coldChainCrisisDay,
      surgeCrisisEnabled: surgeCrisisEnabled,
      surgeStartDay: surgeStartDay,
      surgeDuration: surgeDuration,
      surgeMultiplier: surgeMultiplier
    };
  }

  // --------------------------------------------------------------------------
  // 4. EX-ANTE ABC–VED SINIFLANDIRMASI VE (s, S) POLİTİKA HESAPLAMASI
  // --------------------------------------------------------------------------

  /**
   * 0. günde beklenen yıllık baz tüketim değerine göre Ex-Ante 70/20/10 ABC–VED
   * sınıflandırmasını ve tedarik süresi belirsizliği (sigma_L) dahil (s, S)
   * parametrelerini hesaplar.
   */
  function buildClassifiedCatalog() {
    var items = RAW_CATALOG.map(function (raw) {
      var dailyValue = raw.baseDailyDemand * raw.unitCost;
      var annualValue = dailyValue * SIM_DAYS;
      var leadTimeSD = Number.isFinite(raw.leadTimeSD)
        ? raw.leadTimeSD
        : (raw.isColdChain ? 4.5 : 3.0);

      return {
        skuId: raw.skuId,
        name: raw.name,
        category: raw.category,
        unitCost: raw.unitCost,
        baseDailyDemand: raw.baseDailyDemand,
        demandCV: raw.demandCV,
        leadTimeDays: raw.leadTimeDays,
        leadTimeSD: leadTimeSD,
        totalShelfLife: raw.totalShelfLife,
        vedClass: raw.vedClass,
        isColdChain: raw.isColdChain,
        surgeSensitive: raw.surgeSensitive,
        dailyValue: dailyValue,
        annualValue: annualValue
      };
    });

    // Yıllık beklenen tüketim değerine göre büyükten küçüğe sıralama
    items.sort(function (a, b) {
      return b.annualValue - a.annualValue || a.skuId.localeCompare(b.skuId);
    });

    var totalAnnualValue = 0;
    for (var i = 0; i < items.length; i++) {
      totalAnnualValue += items[i].annualValue;
    }

    var cumValue = 0;
    var classified = items.map(function (item, idx) {
      var priorCumShare = totalAnnualValue > 0 ? (cumValue / totalAnnualValue) : 0;
      var valueShare = totalAnnualValue > 0 ? (item.annualValue / totalAnnualValue) : 0;
      cumValue += item.annualValue;
      var postCumShare = totalAnnualValue > 0 ? (cumValue / totalAnnualValue) : 0;

      // Ex-Ante 70 / 20 / 10 kuralı
      var abcClass;
      if (priorCumShare < 0.70) {
        abcClass = 'A';
      } else if (priorCumShare < 0.90) {
        abcClass = 'B';
      } else {
        abcClass = 'C';
      }

      var cell = abcClass + item.vedClass;
      var policy = POLICY_TABLE[cell];

      // (s, S) stok politikası formülleri (talep + tedarik süresi belirsizliği dahil)
      var sigmaD = item.baseDailyDemand * item.demandCV;
      var leadTimeSD = item.leadTimeSD;
      var safetyStock = Math.ceil(
        policy.z * Math.sqrt(
          item.leadTimeDays * sigmaD * sigmaD +
          item.baseDailyDemand * item.baseDailyDemand * leadTimeSD * leadTimeSD
        )
      );
      var reorderPoint = Math.ceil(item.baseDailyDemand * item.leadTimeDays) + safetyStock;
      var orderUpTo = reorderPoint + Math.ceil(item.baseDailyDemand * policy.cycleDays);

      return {
        skuIndex: idx,
        skuId: item.skuId,
        name: item.name,
        category: item.category,
        unitCost: item.unitCost,
        baseDailyDemand: item.baseDailyDemand,
        demandCV: item.demandCV,
        sigmaD: sigmaD,
        leadTimeDays: item.leadTimeDays,
        leadTimeSD: leadTimeSD,
        totalShelfLife: item.totalShelfLife,
        vedClass: item.vedClass,
        abcClass: abcClass,
        cell: cell,
        managementCategory: policy.managementCategory,
        targetServiceLevel: policy.targetServiceLevel,
        zScore: policy.z,
        cycleDays: policy.cycleDays,
        safetyStock: safetyStock,
        reorderPoint: reorderPoint, // s
        orderUpTo: orderUpTo,       // S
        isColdChain: item.isColdChain,
        surgeSensitive: item.surgeSensitive,
        dailyValue: item.dailyValue,
        annualValue: item.annualValue,
        valueShare: valueShare,
        priorCumShare: priorCumShare,
        postCumShare: postCumShare
      };
    });

    return classified;
  }

  // --------------------------------------------------------------------------
  // 5. ORTAK RASTGELE SAYILAR (CRN) ÖN ÜRETİMİ
  // --------------------------------------------------------------------------

  /**
   * Isınma + 365 günlük talep matrisi ve SKU bazlı bağımsız parti giriş yaşı
   * dizilerini tek bir deterministik Mulberry32 akışıyla önceden üretir.
   */
  function generateCRNStreams(catalog, seed) {
    var rng = createMulberry32(seed);
    var totalDays = WARMUP_DAYS + SIM_DAYS; // 120 + 365 = 485 gün
    var skuCount = catalog.length;
    var ageBufferLength = 512;

    // 1. Günlük baz talep matrisi: dailyDemand[skuIdx][dayOffset]
    // dayOffset = t + (WARMUP_DAYS - 1) -> t=-119 için 0, t=0 için 119, t=1 için 120, t=365 için 484
    var dailyDemand = new Array(skuCount);
    for (var s = 0; s < skuCount; s++) {
      var sku = catalog[s];
      var row = new Array(totalDays);
      for (var d = 0; d < totalDays; d++) {
        var z = sampleStandardNormal(rng);
        row[d] = Math.max(0, Math.round(sku.baseDailyDemand + z * sku.sigmaD));
      }
      dailyDemand[s] = row;
    }

    // 2. Her SKU için bağımsız parti giriş yaşı dizisi: entryAgeRatios[skuIdx][seqIdx]
    var entryAgeRatios = new Array(skuCount);
    for (var s2 = 0; s2 < skuCount; s2++) {
      var ages = new Array(ageBufferLength);
      for (var k = 0; k < ageBufferLength; k++) {
        ages[k] = sampleTriangular(
          rng,
          ENTRY_AGE_TRIANGULAR.min,
          ENTRY_AGE_TRIANGULAR.mode,
          ENTRY_AGE_TRIANGULAR.max
        );
      }
      entryAgeRatios[s2] = ages;
    }

    // 3. Isınma başlangıç rafı (t = -120) için deterministik başlangıç faktörleri
    var initSetup = new Array(skuCount);
    for (var s3 = 0; s3 < skuCount; s3++) {
      initSetup[s3] = {
        fillRatio: 0.40 + rng() * 0.50,      // Hedef S'in %40 - %90 aralığında başlangıç stoğu
        olderShare: 0.45 + rng() * 0.15,     // İki lot arasındaki pay dağılımı
        olderAgeRatio: sampleTriangular(rng, 0.25, 0.38, 0.55),
        newerAgeRatio: sampleTriangular(rng, 0.10, 0.22, 0.38)
      };
    }

    return {
      dailyDemand: dailyDemand,
      entryAgeRatios: entryAgeRatios,
      initSetup: initSetup
    };
  }

  // --------------------------------------------------------------------------
  // 6. DURUM YAPISI, ISINMA (120 GÜN) VE DERİN KLONLAMA
  // --------------------------------------------------------------------------

  /**
   * Belirli bir SKU için sıradaki giriş yaş oranını güvenli biçimde çeker.
   */
  function consumeEntryAgeRatio(crn, state, skuIdx) {
    var seq = state.entryAgeSeq[skuIdx]++;
    var arr = crn.entryAgeRatios[skuIdx];
    return arr[seq % arr.length];
  }

  /**
   * t = -120 anında başlangıç deposunu oluşturur (her SKU için kademeli 2 lot).
   */
  function createInitialWarmupState(catalog, crn, config) {
    var skuCount = catalog.length;
    var lotsBySku = new Array(skuCount);
    var posBySku = new Array(skuCount);
    var lotCounter = new Array(skuCount);
    var poCounter = new Array(skuCount);
    var entryAgeSeq = new Array(skuCount);
    var startDay = -WARMUP_DAYS; // -120
    var supplierMinRemaining = getEffectiveSupplierMinRemainingDays(config);

    for (var i = 0; i < skuCount; i++) {
      var sku = catalog[i];
      var setup = crn.initSetup[i];
      var totalInitQty = Math.max(2, Math.round(sku.orderUpTo * setup.fillRatio));
      var olderQty = Math.max(1, Math.round(totalInitQty * setup.olderShare));
      var newerQty = Math.max(1, totalInitQty - olderQty);

      var olderReceivedDay = startDay - Math.max(2, Math.round(sku.cycleDays * 0.4));
      var newerReceivedDay = startDay;

      var olderRemLife = Math.max(
        supplierMinRemaining,
        Math.round(sku.totalShelfLife * (1 - setup.olderAgeRatio))
      );
      var newerRemLife = Math.max(
        supplierMinRemaining,
        Math.round(sku.totalShelfLife * (1 - setup.newerAgeRatio))
      );

      var olderExpiry = olderReceivedDay + olderRemLife;
      var newerExpiry = newerReceivedDay + newerRemLife;

      // Eski lotun SKT'si yeni lottan büyükse kronolojik denge için değiştir
      if (olderExpiry > newerExpiry) {
        var tmpExp = olderExpiry;
        olderExpiry = newerExpiry;
        newerExpiry = tmpExp;
      }

      lotsBySku[i] = [
        {
          lotId: sku.skuId + '-L001',
          lotSeq: 1,
          skuId: sku.skuId,
          receivedDay: olderReceivedDay,
          expiryDay: olderExpiry,
          initialQty: olderQty,
          simStartQty: 0,
          remainingQty: olderQty,
          status: 'ACTIVE',
          statusChangedDay: null,
          simFulfilled: 0,
          simSalvaged: 0,
          simExpired: 0,
          simColdChainDestroyed: 0,
          lossFlags: { expired: false, coldChain: false }
        },
        {
          lotId: sku.skuId + '-L002',
          lotSeq: 2,
          skuId: sku.skuId,
          receivedDay: newerReceivedDay,
          expiryDay: newerExpiry,
          initialQty: newerQty,
          simStartQty: 0,
          remainingQty: newerQty,
          status: 'ACTIVE',
          statusChangedDay: null,
          simFulfilled: 0,
          simSalvaged: 0,
          simExpired: 0,
          simColdChainDestroyed: 0,
          lossFlags: { expired: false, coldChain: false }
        }
      ];

      posBySku[i] = [];
      lotCounter[i] = 2;
      poCounter[i] = 0;
      entryAgeSeq[i] = 0;
    }

    return {
      lotsBySku: lotsBySku,
      posBySku: posBySku,
      lotCounter: lotCounter,
      poCounter: poCounter,
      entryAgeSeq: entryAgeSeq
    };
  }

  /**
   * 0. gün sonunda dondurulmuş depo durumunu FEFO ve FIFO için birebir klonlar.
   * Isınma periyodundan 1. güne SHORT_DATED artığı sızmaması için YALNIZCA
   * satılabilir (ACTIVE && remainingQty > 0) lotlar ile açık PO'lar taşınır;
   * kümülatif sayaçlar 0'lanır ve simStartQty kaydedilir.
   */
  function cloneFrozenDayZeroState(frozenState, catalog) {
    var skuCount = catalog.length;
    var lotsBySku = new Array(skuCount);
    var posBySku = new Array(skuCount);
    var initialUnitsBySku = new Array(skuCount);
    var initialActiveBySku = new Array(skuCount);
    var initialShortDatedBySku = new Array(skuCount);
    var totalInitialUnits = 0;
    var totalInitialValue = 0;

    for (var i = 0; i < skuCount; i++) {
      var sku = catalog[i];
      var clonedLots = [];
      var initActive = 0;

      var srcLots = frozenState.lotsBySku[i];
      for (var j = 0; j < srcLots.length; j++) {
        var lot = srcLots[j];
        if (lot.status === 'ACTIVE' && lot.remainingQty > 0) {
          clonedLots.push({
            lotId: lot.lotId,
            lotSeq: lot.lotSeq,
            skuId: lot.skuId,
            receivedDay: lot.receivedDay,
            expiryDay: lot.expiryDay,
            initialQty: lot.initialQty,
            simStartQty: lot.remainingQty, // 0. gün sonunda devreden satılabilir kutu adedi
            remainingQty: lot.remainingQty,
            status: 'ACTIVE',
            statusChangedDay: null,
            simFulfilled: 0,
            simSalvaged: 0,
            simExpired: 0,
            simColdChainDestroyed: 0,
            lossFlags: { expired: false, coldChain: false }
          });

          initActive += lot.remainingQty;
        }
      }

      var clonedPos = [];
      var srcPos = frozenState.posBySku[i];
      for (var p = 0; p < srcPos.length; p++) {
        var po = srcPos[p];
        clonedPos.push({
          poId: po.poId,
          skuId: po.skuId,
          orderDay: po.orderDay,
          arrivalDay: po.arrivalDay,
          qty: po.qty
        });
      }

      lotsBySku[i] = clonedLots;
      posBySku[i] = clonedPos;
      initialActiveBySku[i] = initActive;
      initialShortDatedBySku[i] = 0;
      initialUnitsBySku[i] = initActive;

      totalInitialUnits += initActive;
      totalInitialValue += initActive * sku.unitCost;
    }

    return {
      lotsBySku: lotsBySku,
      posBySku: posBySku,
      lotCounter: frozenState.lotCounter.slice(),
      poCounter: frozenState.poCounter.slice(),
      entryAgeSeq: frozenState.entryAgeSeq.slice(),
      initialUnitsBySku: initialUnitsBySku,
      initialActiveBySku: initialActiveBySku,
      initialShortDatedBySku: initialShortDatedBySku,
      totalInitialUnits: totalInitialUnits,
      totalInitialValue: roundMoney(totalInitialValue)
    };
  }

  // --------------------------------------------------------------------------
  // 7. 6 ADIMLI GÜNLÜK SİMÜLASYON ADIMI (HEM ISINMA HEM 365 GÜN KOŞUSU)
  // --------------------------------------------------------------------------

  /**
   * Aktif kriz bilgisini döndürür.
   */
  function getCrisisStatus(t, config, allowCrises) {
    if (!allowCrises) {
      return { code: 'NONE', label: 'Normal', isColdChain: false, isSurge: false };
    }
    var isColdChain = config.coldChainCrisisEnabled && (t === config.coldChainCrisisDay);
    var isSurge = config.surgeCrisisEnabled &&
      (t >= config.surgeStartDay) &&
      (t < config.surgeStartDay + config.surgeDuration);

    if (isColdChain && isSurge) {
      return { code: 'BOTH', label: 'Soğuk Zincir + Salgın', isColdChain: true, isSurge: true };
    }
    if (isColdChain) {
      return { code: 'COLD_CHAIN', label: 'Soğuk Zincir Arızası', isColdChain: true, isSurge: false };
    }
    if (isSurge) {
      return { code: 'SURGE', label: 'Salgın / Talep Şoku', isColdChain: false, isSurge: true };
    }
    return { code: 'NONE', label: 'Normal', isColdChain: false, isSurge: false };
  }

  /**
   * Tek bir gün (t) için kesin 6 adımlı depo döngüsünü çalıştırır.
   * recordMetrics === false iken yalnızca fiziksel raf ve PO akışını yürütür (ısınma).
   */
  function executeSingleDay(t, policy, catalog, config, crn, state, tracker, allowCrises, recordMetrics) {
    var skuCount = catalog.length;
    var demandDayIdx = t + (WARMUP_DAYS - 1); // t=-119 -> 0, t=0 -> 119, t=1 -> 120, t=365 -> 484
    var crisis = getCrisisStatus(t, config, allowCrises);
    var supplierMinRemaining = getEffectiveSupplierMinRemainingDays(config);

    // ------------------------------------------------------------------------
    // ADIM 1: MAL KABUL (Arrival Day === t)
    // ------------------------------------------------------------------------
    for (var s1 = 0; s1 < skuCount; s1++) {
      var sku1 = catalog[s1];
      var openPos = state.posBySku[s1];
      if (openPos.length === 0) continue;

      var remainingPos = [];
      for (var p = 0; p < openPos.length; p++) {
        var po = openPos[p];
        if (po.arrivalDay === t) {
          var ageRatio = consumeEntryAgeRatio(crn, state, s1);
          var remLife = Math.max(
            supplierMinRemaining,
            Math.round(sku1.totalShelfLife * (1 - ageRatio))
          );
          var expiryDay = t + remLife;
          var seqNum = ++state.lotCounter[s1];

          state.lotsBySku[s1].push({
            lotId: sku1.skuId + '-L' + String(seqNum).padStart(3, '0'),
            lotSeq: seqNum,
            skuId: sku1.skuId,
            receivedDay: t,
            expiryDay: expiryDay,
            initialQty: po.qty,
            simStartQty: 0,
            remainingQty: po.qty,
            status: 'ACTIVE',
            statusChangedDay: null,
            simFulfilled: 0,
            simSalvaged: 0,
            simExpired: 0,
            simColdChainDestroyed: 0,
            lossFlags: { expired: false, coldChain: false }
          });

          if (recordMetrics) {
            tracker.sku[s1].receivedUnits += po.qty;
            tracker.global.receivedUnits += po.qty;
          }
        } else {
          remainingPos.push(po);
        }
      }
      state.posBySku[s1] = remainingPos;
    }

    // ------------------------------------------------------------------------
    // ADIM 2: SOĞUK ZİNCİR KRİZİ (5-A)
    // Yalnızca satılabilir ACTIVE lotlar soğuk zincir kaybına yazılır;
    // zaten eczane eşiğinin altına düşmüş SHORT_DATED lotlar kendi miat
    // akışında kalır (kümülatif önlenebilir kayıp geriye düşmez).
    // ------------------------------------------------------------------------
    if (crisis.isColdChain) {
      for (var s2 = 0; s2 < skuCount; s2++) {
        var sku2 = catalog[s2];
        if (!sku2.isColdChain) continue;

        var lots2 = state.lotsBySku[s2];
        for (var l2 = 0; l2 < lots2.length; l2++) {
          var lot2 = lots2[l2];
          if (lot2.status === 'ACTIVE') {
            var destroyedQty = lot2.remainingQty;
            if (destroyedQty > 0) {
              var ccLoss = roundMoney(destroyedQty * sku2.unitCost);
              lot2.remainingQty = 0;
              lot2.status = 'DESTROYED_COLD_CHAIN';
              lot2.statusChangedDay = t;
              if (recordMetrics) {
                lot2.simColdChainDestroyed += destroyedQty;
                lot2.lossFlags.coldChain = true;
                tracker.sku[s2].coldChainDestroyedUnits += destroyedQty;
                tracker.sku[s2].coldChainLoss = roundMoney(tracker.sku[s2].coldChainLoss + ccLoss);
                tracker.global.coldChainDestroyedUnits += destroyedQty;
                tracker.global.coldChainLoss = roundMoney(tracker.global.coldChainLoss + ccLoss);
              }
            } else {
              lot2.status = 'DESTROYED_COLD_CHAIN';
              lot2.statusChangedDay = t;
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // ADIM 3: MİAT DOLUMU (3a) VE ECZANE KABUL EŞİĞİ / KURTARMA (3b)
    // ------------------------------------------------------------------------
    for (var s3 = 0; s3 < skuCount; s3++) {
      var sku3 = catalog[s3];
      var lots3 = state.lotsBySku[s3];

      // 3a. Fiili İmha (expiryDay <= t)
      for (var l3a = 0; l3a < lots3.length; l3a++) {
        var lot3a = lots3[l3a];
        if ((lot3a.status === 'ACTIVE' || lot3a.status === 'SHORT_DATED') && lot3a.expiryDay <= t) {
          var expQty = lot3a.remainingQty;
          if (expQty > 0) {
            var expLoss = roundMoney(expQty * sku3.unitCost);
            lot3a.remainingQty = 0;
            if (recordMetrics) {
              lot3a.simExpired += expQty;
              lot3a.lossFlags.expired = true;
              tracker.sku[s3].expiredUnits += expQty;
              tracker.sku[s3].expiredLoss = roundMoney(tracker.sku[s3].expiredLoss + expLoss);
              tracker.global.expiredUnits += expQty;
              tracker.global.expiredLoss = roundMoney(tracker.global.expiredLoss + expLoss);
            }
          }
          lot3a.status = 'EXPIRED';
          lot3a.statusChangedDay = t;
        }
      }

      // 3b. Eczane Eşiği Altı (ACTIVE && (expiryDay - t) < pharmacyMinShelfLife)
      for (var l3b = 0; l3b < lots3.length; l3b++) {
        var lot3b = lots3[l3b];
        if (lot3b.status === 'ACTIVE' && (lot3b.expiryDay - t) < config.pharmacyMinShelfLife) {
          var qty3b = lot3b.remainingQty;
          if (qty3b > 0) {
            var salvageQty = clamp(Math.round(qty3b * config.salvageRate), 0, qty3b);
            var unsoldQty = qty3b - salvageQty;

            if (recordMetrics) {
              tracker.sku[s3].shortDatedTriggeredUnits += qty3b;
              tracker.global.shortDatedTriggeredUnits += qty3b;
            }

            if (salvageQty > 0) {
              var grossSalvageValue = salvageQty * sku3.unitCost;
              var recovered = roundMoney(grossSalvageValue * config.salvagePriceRatio);
              // İskonto kaybı + kurtarılan = brüt maliyet (kuruş yuvarlama sapmasını sıfırlar)
              var discLoss = roundMoney(grossSalvageValue - recovered);

              if (recordMetrics) {
                lot3b.simSalvaged += salvageQty;
                tracker.sku[s3].salvagedUnits += salvageQty;
                tracker.sku[s3].salvageRecovered = roundMoney(tracker.sku[s3].salvageRecovered + recovered);
                tracker.sku[s3].discountLoss = roundMoney(tracker.sku[s3].discountLoss + discLoss);
                tracker.global.salvagedUnits += salvageQty;
                tracker.global.salvageRecovered = roundMoney(tracker.global.salvageRecovered + recovered);
                tracker.global.discountLoss = roundMoney(tracker.global.discountLoss + discLoss);
              }
            }

            if (unsoldQty > 0) {
              lot3b.status = 'SHORT_DATED';
              lot3b.remainingQty = unsoldQty;
              lot3b.statusChangedDay = t;
            } else {
              lot3b.status = 'DEPLETED';
              lot3b.remainingQty = 0;
              lot3b.statusChangedDay = t;
            }
          } else {
            lot3b.status = 'DEPLETED';
            lot3b.statusChangedDay = t;
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // ADIM 4: GÜNLÜK TALEP VE SEVKİYAT (KAYIP SATIŞ / LOST SALES)
    // ------------------------------------------------------------------------
    var dayVitalDemand = 0;
    var dayVitalFulfilled = 0;

    for (var s4 = 0; s4 < skuCount; s4++) {
      var sku4 = catalog[s4];
      var baseDem = crn.dailyDemand[s4][demandDayIdx];
      var demand = (crisis.isSurge && sku4.surgeSensitive)
        ? Math.round(baseDem * config.surgeMultiplier)
        : baseDem;

      // Yalnızca satılabilir ACTIVE lotlar seçilir
      var lots4 = state.lotsBySku[s4];
      var eligible = [];
      for (var l4 = 0; l4 < lots4.length; l4++) {
        if (lots4[l4].status === 'ACTIVE' && lots4[l4].remainingQty > 0) {
          eligible.push(lots4[l4]);
        }
      }

      // Politikaya göre çıkış sırası: FEFO vs. FIFO
      if (policy === 'FEFO') {
        eligible.sort(function (a, b) {
          return (a.expiryDay - b.expiryDay) || (a.receivedDay - b.receivedDay) || (a.lotSeq - b.lotSeq);
        });
      } else {
        eligible.sort(function (a, b) {
          return (a.receivedDay - b.receivedDay) || (a.expiryDay - b.expiryDay) || (a.lotSeq - b.lotSeq);
        });
      }

      var remDemand = demand;
      var fulfilled = 0;
      for (var e = 0; e < eligible.length && remDemand > 0; e++) {
        var pickLot = eligible[e];
        var take = Math.min(pickLot.remainingQty, remDemand);
        pickLot.remainingQty -= take;
        remDemand -= take;
        fulfilled += take;
        if (recordMetrics) {
          pickLot.simFulfilled += take;
        }
        if (pickLot.remainingQty === 0) {
          pickLot.status = 'DEPLETED';
          pickLot.statusChangedDay = t;
        }
      }

      var stockout = remDemand; // Ertesi güne devretmez (backorder yok)

      if (recordMetrics) {
        tracker.sku[s4].demandUnits += demand;
        tracker.sku[s4].fulfilledUnits += fulfilled;
        tracker.sku[s4].stockoutUnits += stockout;

        tracker.global.demandUnits += demand;
        tracker.global.fulfilledUnits += fulfilled;
        tracker.global.stockoutUnits += stockout;

        if (sku4.vedClass === 'V') {
          dayVitalDemand += demand;
          dayVitalFulfilled += fulfilled;
          tracker.global.vitalDemandUnits += demand;
          tracker.global.vitalFulfilledUnits += fulfilled;
          tracker.global.vitalStockoutUnits += stockout;
        }
      }
    }

    // ------------------------------------------------------------------------
    // ADIM 5: YENİLEME KONTROLÜ — (s, S) ENVANTER POZİSYONU (IP)
    // ------------------------------------------------------------------------
    for (var s5 = 0; s5 < skuCount; s5++) {
      var sku5 = catalog[s5];
      var lots5 = state.lotsBySku[s5];
      var activeOnHand5 = 0;
      for (var l5 = 0; l5 < lots5.length; l5++) {
        // SHORT_DATED lotlar IP hesabına KESİNLİKLE dahil edilmez
        if (lots5[l5].status === 'ACTIVE') {
          activeOnHand5 += lots5[l5].remainingQty;
        }
      }

      var pos5 = state.posBySku[s5];
      var onOrderQty5 = 0;
      for (var p5 = 0; p5 < pos5.length; p5++) {
        onOrderQty5 += pos5[p5].qty;
      }

      var ip = activeOnHand5 + onOrderQty5;
      if (ip <= sku5.reorderPoint) {
        var orderQty = Math.ceil(sku5.orderUpTo - ip);
        if (orderQty > 0) {
          var poSeq = ++state.poCounter[s5];
          pos5.push({
            poId: sku5.skuId + '-PO' + String(poSeq).padStart(3, '0'),
            skuId: sku5.skuId,
            orderDay: t,
            arrivalDay: t + sku5.leadTimeDays,
            qty: orderQty
          });
        }
      }
    }

    // Isınma modunda snapshot üretilmez
    if (!recordMetrics) {
      return null;
    }

    // ------------------------------------------------------------------------
    // ADIM 6: GÜN SONU SNAPSHOT KAYDI (DailySnapshot)
    // ------------------------------------------------------------------------
    tracker.vitalWindow.push({ demand: dayVitalDemand, fulfilled: dayVitalFulfilled });
    if (tracker.vitalWindow.length > 7) {
      tracker.vitalWindow.shift();
    }

    var winDemand = 0;
    var winFulfilled = 0;
    for (var w = 0; w < tracker.vitalWindow.length; w++) {
      winDemand += tracker.vitalWindow[w].demand;
      winFulfilled += tracker.vitalWindow[w].fulfilled;
    }
    var rolling7dVitalServiceLevel = winDemand > 0 ? (winFulfilled / winDemand) * 100 : 100;

    var activeStockValue = 0;
    var shortDatedStockValue = 0;
    var lotSnapshots = {};
    var poSnapshots = {};
    var skuStates = new Array(skuCount);

    for (var s6 = 0; s6 < skuCount; s6++) {
      var sku6 = catalog[s6];
      var lots6 = state.lotsBySku[s6];
      var pos6 = state.posBySku[s6];

      var skuActiveQty = 0;
      var skuShortDatedQty = 0;
      var skuLotSnap = [];

      for (var l6 = 0; l6 < lots6.length; l6++) {
        var lot6 = lots6[l6];
        if ((lot6.status === 'ACTIVE' || lot6.status === 'SHORT_DATED') && lot6.remainingQty > 0) {
          if (lot6.status === 'ACTIVE') {
            skuActiveQty += lot6.remainingQty;
          } else {
            skuShortDatedQty += lot6.remainingQty;
          }
          skuLotSnap.push({
            lotId: lot6.lotId,
            skuId: lot6.skuId,
            receivedDay: lot6.receivedDay,
            expiryDay: lot6.expiryDay,
            remainingDays: lot6.expiryDay - t,
            initialQty: lot6.initialQty,
            remainingQty: lot6.remainingQty,
            status: lot6.status
          });
        }
      }

      // Akordeonda en yakın SKT üstte görünecek şekilde sırala
      skuLotSnap.sort(function (a, b) {
        return (a.expiryDay - b.expiryDay) || (a.receivedDay - b.receivedDay);
      });

      var skuOnOrderQty = 0;
      var skuPoSnap = [];
      for (var p6 = 0; p6 < pos6.length; p6++) {
        var po6 = pos6[p6];
        skuOnOrderQty += po6.qty;
        skuPoSnap.push({
          poId: po6.poId,
          skuId: po6.skuId,
          orderDay: po6.orderDay,
          arrivalDay: po6.arrivalDay,
          qty: po6.qty
        });
      }
      skuPoSnap.sort(function (a, b) { return a.arrivalDay - b.arrivalDay; });

      var skuActVal = roundMoney(skuActiveQty * sku6.unitCost);
      var skuSdVal = roundMoney(skuShortDatedQty * sku6.unitCost);
      var skuTotVal = roundMoney(skuActVal + skuSdVal);

      activeStockValue = roundMoney(activeStockValue + skuActVal);
      shortDatedStockValue = roundMoney(shortDatedStockValue + skuSdVal);

      var st = tracker.sku[s6];
      st.cumActiveStockValue = roundMoney(st.cumActiveStockValue + skuActVal);
      st.cumTotalStockValue = roundMoney(st.cumTotalStockValue + skuTotVal);

      var skuServiceLevel = st.demandUnits > 0 ? (st.fulfilledUnits / st.demandUnits) * 100 : 100;
      var skuAvoidableLoss = roundMoney(st.expiredLoss + st.discountLoss + skuSdVal);

      lotSnapshots[sku6.skuId] = skuLotSnap;
      poSnapshots[sku6.skuId] = skuPoSnap;

      skuStates[s6] = {
        skuId: sku6.skuId,
        cell: sku6.cell,
        vedClass: sku6.vedClass,
        activeOnHand: skuActiveQty,
        shortDatedOnHand: skuShortDatedQty,
        onOrderQty: skuOnOrderQty,
        activeStockValue: skuActVal,
        shortDatedStockValue: skuSdVal,
        avgTiedUpCapital: roundMoney(st.cumTotalStockValue / t),
        demandUnits: st.demandUnits,
        fulfilledUnits: st.fulfilledUnits,
        stockoutUnits: st.stockoutUnits,
        serviceLevel: skuServiceLevel,
        shortDatedTriggeredUnits: st.shortDatedTriggeredUnits,
        salvagedUnits: st.salvagedUnits,
        expiredUnits: st.expiredUnits,
        coldChainDestroyedUnits: st.coldChainDestroyedUnits,
        expiredLoss: st.expiredLoss,
        discountLoss: st.discountLoss,
        coldChainLoss: st.coldChainLoss,
        salvageRecovered: st.salvageRecovered,
        totalAvoidableLoss: skuAvoidableLoss
      };
    }

    tracker.global.cumActiveStockValue = roundMoney(tracker.global.cumActiveStockValue + activeStockValue);
    tracker.global.cumTotalStockValue = roundMoney(tracker.global.cumTotalStockValue + activeStockValue + shortDatedStockValue);

    var totalAvoidableLoss = roundMoney(
      tracker.global.expiredLoss + tracker.global.discountLoss + shortDatedStockValue
    );

    return {
      day: t,
      activeCrisis: crisis.code,
      activeCrisisLabel: crisis.label,
      isColdChainCrisisDay: crisis.isColdChain,
      isSurgeCrisisDay: crisis.isSurge,
      activeStockValue: activeStockValue,
      shortDatedStockValue: shortDatedStockValue,
      totalStockValue: roundMoney(activeStockValue + shortDatedStockValue),
      avgTiedUpCapital: roundMoney(tracker.global.cumTotalStockValue / t),
      expiredLoss: tracker.global.expiredLoss,
      discountLoss: tracker.global.discountLoss,
      endingShortDatedValue: shortDatedStockValue,
      totalAvoidableLoss: totalAvoidableLoss,
      coldChainLoss: tracker.global.coldChainLoss,
      salvageRecovered: tracker.global.salvageRecovered,
      cumDemandUnits: tracker.global.demandUnits,
      cumFulfilledUnits: tracker.global.fulfilledUnits,
      cumStockoutUnits: tracker.global.stockoutUnits,
      cumVitalDemandUnits: tracker.global.vitalDemandUnits,
      cumVitalFulfilledUnits: tracker.global.vitalFulfilledUnits,
      cumVitalStockoutUnits: tracker.global.vitalStockoutUnits,
      overallServiceLevel: tracker.global.demandUnits > 0
        ? (tracker.global.fulfilledUnits / tracker.global.demandUnits) * 100
        : 100,
      vitalServiceLevel: tracker.global.vitalDemandUnits > 0
        ? (tracker.global.vitalFulfilledUnits / tracker.global.vitalDemandUnits) * 100
        : 100,
      rolling7dVitalServiceLevel: rolling7dVitalServiceLevel,
      skuStates: skuStates,
      lotSnapshots: lotSnapshots,
      poSnapshots: poSnapshots
    };
  }

  // --------------------------------------------------------------------------
  // 8. TEK POLİTİKA 365 GÜNLÜK KOŞUCU
  // --------------------------------------------------------------------------

  function createMetricsTracker(skuCount) {
    var sku = new Array(skuCount);
    for (var i = 0; i < skuCount; i++) {
      sku[i] = {
        receivedUnits: 0,
        demandUnits: 0,
        fulfilledUnits: 0,
        stockoutUnits: 0,
        shortDatedTriggeredUnits: 0,
        salvagedUnits: 0,
        expiredUnits: 0,
        coldChainDestroyedUnits: 0,
        expiredLoss: 0,
        discountLoss: 0,
        coldChainLoss: 0,
        salvageRecovered: 0,
        cumActiveStockValue: 0,
        cumTotalStockValue: 0
      };
    }

    return {
      sku: sku,
      vitalWindow: [],
      global: {
        receivedUnits: 0,
        demandUnits: 0,
        fulfilledUnits: 0,
        stockoutUnits: 0,
        vitalDemandUnits: 0,
        vitalFulfilledUnits: 0,
        vitalStockoutUnits: 0,
        shortDatedTriggeredUnits: 0,
        salvagedUnits: 0,
        expiredUnits: 0,
        coldChainDestroyedUnits: 0,
        expiredLoss: 0,
        discountLoss: 0,
        coldChainLoss: 0,
        salvageRecovered: 0,
        cumActiveStockValue: 0,
        cumTotalStockValue: 0
      }
    };
  }

  /**
   * Dondurulmuş 0. gün deposunu klonlayıp seçilen politika ('FEFO' veya 'FIFO')
   * ile 1..365 gün boyunca çalıştırır.
   */
  function runPolicySimulation(policy, catalog, config, crn, frozenDayZeroState) {
    var state = cloneFrozenDayZeroState(frozenDayZeroState, catalog);
    var tracker = createMetricsTracker(catalog.length);
    var dailySnapshots = new Array(SIM_DAYS);

    for (var t = 1; t <= SIM_DAYS; t++) {
      dailySnapshots[t - 1] = executeSingleDay(
        t,
        policy,
        catalog,
        config,
        crn,
        state,
        tracker,
        true,  // krizler aktif (konfigürasyona göre)
        true   // metrik ve snapshot kaydı aktif
      );
    }

    var finalSnap = dailySnapshots[SIM_DAYS - 1];
    var skuSummaries = catalog.map(function (sku, idx) {
      var finalSku = finalSnap.skuStates[idx];
      return {
        skuId: sku.skuId,
        name: sku.name,
        category: sku.category,
        cell: sku.cell,
        abcClass: sku.abcClass,
        vedClass: sku.vedClass,
        managementCategory: sku.managementCategory,
        unitCost: sku.unitCost,
        isColdChain: sku.isColdChain,
        surgeSensitive: sku.surgeSensitive,
        leadTimeDays: sku.leadTimeDays,
        leadTimeSD: sku.leadTimeSD,
        totalShelfLife: sku.totalShelfLife,
        safetyStock: sku.safetyStock,
        reorderPoint: sku.reorderPoint,
        orderUpTo: sku.orderUpTo,
        initialUnits: state.initialUnitsBySku[idx],
        receivedUnits: tracker.sku[idx].receivedUnits,
        demandUnits: finalSku.demandUnits,
        fulfilledUnits: finalSku.fulfilledUnits,
        stockoutUnits: finalSku.stockoutUnits,
        serviceLevel: finalSku.serviceLevel,
        shortDatedTriggeredUnits: finalSku.shortDatedTriggeredUnits,
        salvagedUnits: finalSku.salvagedUnits,
        expiredUnits: finalSku.expiredUnits,
        coldChainDestroyedUnits: finalSku.coldChainDestroyedUnits,
        endingActiveUnits: finalSku.activeOnHand,
        endingShortDatedUnits: finalSku.shortDatedOnHand,
        endingShortDatedValue: finalSku.shortDatedStockValue,
        expiredLoss: finalSku.expiredLoss,
        discountLoss: finalSku.discountLoss,
        totalAvoidableLoss: finalSku.totalAvoidableLoss,
        coldChainLoss: finalSku.coldChainLoss,
        salvageRecovered: finalSku.salvageRecovered,
        avgTiedUpCapital: finalSku.avgTiedUpCapital
      };
    });

    // Kütle dengesi özeti (runSelfCheck tarafından doğrudan doğrulanır)
    var endingActiveUnits = 0;
    var endingShortDatedUnits = 0;
    for (var k = 0; k < skuSummaries.length; k++) {
      endingActiveUnits += skuSummaries[k].endingActiveUnits;
      endingShortDatedUnits += skuSummaries[k].endingShortDatedUnits;
    }

    var summary = {
      policy: policy,
      initialUnits: state.totalInitialUnits,
      initialStockValue: state.totalInitialValue,
      receivedUnits: tracker.global.receivedUnits,
      totalDemandUnits: finalSnap.cumDemandUnits,
      totalFulfilledUnits: finalSnap.cumFulfilledUnits,
      totalStockoutUnits: finalSnap.cumStockoutUnits,
      vitalDemandUnits: finalSnap.cumVitalDemandUnits,
      vitalFulfilledUnits: finalSnap.cumVitalFulfilledUnits,
      vitalStockoutUnits: finalSnap.cumVitalStockoutUnits,
      overallServiceLevel: finalSnap.overallServiceLevel,
      vitalServiceLevel: finalSnap.vitalServiceLevel,
      shortDatedTriggeredUnits: tracker.global.shortDatedTriggeredUnits,
      salvagedUnits: tracker.global.salvagedUnits,
      expiredUnits: tracker.global.expiredUnits,
      coldChainDestroyedUnits: tracker.global.coldChainDestroyedUnits,
      endingActiveUnits: endingActiveUnits,
      endingShortDatedUnits: endingShortDatedUnits,
      expiredLoss: finalSnap.expiredLoss,
      discountLoss: finalSnap.discountLoss,
      endingShortDatedValue: finalSnap.endingShortDatedValue,
      totalAvoidableLoss: finalSnap.totalAvoidableLoss,
      coldChainLoss: finalSnap.coldChainLoss,
      salvageRecovered: finalSnap.salvageRecovered,
      avgTiedUpCapital: finalSnap.avgTiedUpCapital
    };

    return {
      policy: policy,
      summary: summary,
      skuSummaries: skuSummaries,
      dailySnapshots: dailySnapshots,
      _auditLotsBySku: state.lotsBySku // runSelfCheck için tam lot geçmişi
    };
  }

  // --------------------------------------------------------------------------
  // 9. ANA SİMÜLASYON GİRİŞ NOKTASI VE GÜN GÖRÜNÜMÜ YARDIMCISI
  // --------------------------------------------------------------------------

  /**
   * 3x3 matris hücre özetlerini belirli bir günün snapshot'ından türetir.
   */
  function buildCellMetricsFromSnapshot(catalog, snapshot) {
    var map = {};
    for (var c = 0; c < CELL_ORDER.length; c++) {
      var cellCode = CELL_ORDER[c];
      var pol = POLICY_TABLE[cellCode];
      map[cellCode] = {
        cell: cellCode,
        abcClass: cellCode.charAt(0),
        vedClass: cellCode.charAt(1),
        managementCategory: pol.managementCategory,
        targetServiceLevel: pol.targetServiceLevel * 100,
        zScore: pol.z,
        cycleDays: pol.cycleDays,
        skuCount: 0,
        skuIds: [],
        demandUnits: 0,
        fulfilledUnits: 0,
        stockoutUnits: 0,
        serviceLevel: 100,
        expiredLoss: 0,
        discountLoss: 0,
        shortDatedStockValue: 0,
        totalAvoidableLoss: 0,
        avgTiedUpCapital: 0
      };
    }

    for (var i = 0; i < catalog.length; i++) {
      var sku = catalog[i];
      var st = snapshot.skuStates[i];
      var bucket = map[sku.cell];
      bucket.skuCount += 1;
      bucket.skuIds.push(sku.skuId);
      bucket.demandUnits += st.demandUnits;
      bucket.fulfilledUnits += st.fulfilledUnits;
      bucket.stockoutUnits += st.stockoutUnits;
      bucket.expiredLoss = roundMoney(bucket.expiredLoss + st.expiredLoss);
      bucket.discountLoss = roundMoney(bucket.discountLoss + st.discountLoss);
      bucket.shortDatedStockValue = roundMoney(bucket.shortDatedStockValue + st.shortDatedStockValue);
      bucket.totalAvoidableLoss = roundMoney(bucket.totalAvoidableLoss + st.totalAvoidableLoss);
      bucket.avgTiedUpCapital = roundMoney(bucket.avgTiedUpCapital + st.avgTiedUpCapital);
    }

    var list = CELL_ORDER.map(function (code) {
      var b = map[code];
      b.serviceLevel = b.demandUnits > 0 ? (b.fulfilledUnits / b.demandUnits) * 100 : 100;
      return b;
    });

    return {
      byCell: map,
      list: list
    };
  }

  /**
   * Tam simülasyon çalıştırır:
   * 1. Ex-Ante ABC-VED kataloğunu oluşturur
   * 2. Deterministik CRN akışlarını üretir
   * 3. Krizsiz tekil 120 günlük ısınma koşturur ve 0. günde dondurur
   * 4. Aynı 0. gün satılabilir rafıyla hem FEFO hem FIFO'yu 365 gün yarıştırır
   */
  function runSimulation(userConfig) {
    var config = normalizeConfig(userConfig);
    var catalog = buildClassifiedCatalog();
    var crn = generateCRNStreams(catalog, config.seed);
    var effectiveSupplierMinRemainingDays = getEffectiveSupplierMinRemainingDays(config);

    // Tekil 120 günlük krizsiz ısınma periyodu (t = -119 .. 0)
    var warmupState = createInitialWarmupState(catalog, crn, config);
    for (var wt = -(WARMUP_DAYS - 1); wt <= 0; wt++) {
      executeSingleDay(
        wt,
        'FEFO',
        catalog,
        config,
        crn,
        warmupState,
        null,
        false, // ısınmada kriz kapalı
        false  // metrik kaydı kapalı
      );
    }

    // Dondurulmuş 0. gün satılabilir rafıyla FEFO ve FIFO koşuları
    var fefo = runPolicySimulation('FEFO', catalog, config, crn, warmupState);
    var fifo = runPolicySimulation('FIFO', catalog, config, crn, warmupState);

    var fefoNetAdvantage = roundMoney(fifo.summary.totalAvoidableLoss - fefo.summary.totalAvoidableLoss);
    var fefoAdvantagePct = fifo.summary.totalAvoidableLoss > 0
      ? (fefoNetAdvantage / fifo.summary.totalAvoidableLoss) * 100
      : 0;

    var comparison = {
      fefoAvoidableLoss: fefo.summary.totalAvoidableLoss,
      fifoAvoidableLoss: fifo.summary.totalAvoidableLoss,
      fefoNetAdvantage: fefoNetAdvantage,
      fefoAdvantagePct: fefoAdvantagePct,
      expiredLossDiff: roundMoney(fifo.summary.expiredLoss - fefo.summary.expiredLoss),
      discountLossDiff: roundMoney(fifo.summary.discountLoss - fefo.summary.discountLoss),
      endingShortDatedDiff: roundMoney(fifo.summary.endingShortDatedValue - fefo.summary.endingShortDatedValue),
      vitalServiceDiffPct: fefo.summary.vitalServiceLevel - fifo.summary.vitalServiceLevel
    };

    var result = {
      meta: {
        version: VERSION,
        warmupDays: WARMUP_DAYS,
        simDays: SIM_DAYS,
        skuCount: catalog.length,
        supplierMinRemainingDays: SUPPLIER_MIN_REMAINING_DAYS,
        effectiveSupplierMinRemainingDays: effectiveSupplierMinRemainingDays,
        dailyCatalogValue: catalog.reduce(function (acc, item) { return acc + item.dailyValue; }, 0)
      },
      config: config,
      catalog: catalog,
      fefo: fefo,
      fifo: fifo,
      comparison: comparison
    };

    result.selfCheck = runSelfCheck(result, { silent: true });
    return result;
  }

  /**
   * Seçilen herhangi bir gün (1..365) için arayüzün doğrudan tüketebileceği
   * KPI, matris ve ürün/lot görünüm paketini döndürür.
   */
  function getDayView(result, day) {
    var safeDay = clamp(Math.round(Number(day) || SIM_DAYS), 1, SIM_DAYS);
    var idx = safeDay - 1;
    var fefoSnap = result.fefo.dailySnapshots[idx];
    var fifoSnap = result.fifo.dailySnapshots[idx];

    var netAdvantage = roundMoney(fifoSnap.totalAvoidableLoss - fefoSnap.totalAvoidableLoss);
    var advantagePct = fifoSnap.totalAvoidableLoss > 0
      ? (netAdvantage / fifoSnap.totalAvoidableLoss) * 100
      : 0;

    return {
      day: safeDay,
      activeCrisis: fefoSnap.activeCrisis,
      activeCrisisLabel: fefoSnap.activeCrisisLabel,
      fefo: {
        snapshot: fefoSnap,
        cells: buildCellMetricsFromSnapshot(result.catalog, fefoSnap)
      },
      fifo: {
        snapshot: fifoSnap,
        cells: buildCellMetricsFromSnapshot(result.catalog, fifoSnap)
      },
      comparison: {
        fefoAvoidableLoss: fefoSnap.totalAvoidableLoss,
        fifoAvoidableLoss: fifoSnap.totalAvoidableLoss,
        fefoNetAdvantage: netAdvantage,
        fefoAdvantagePct: advantagePct
      }
    };
  }

  // --------------------------------------------------------------------------
  // 10. BAĞIMSIZ DOĞRULAMA MODÜLÜ (runSelfCheck — 7 MÜHENDİSLİK TESTİ)
  // --------------------------------------------------------------------------

  /**
   * Simülasyon sonucunun matematiksel ve muhasebe tutarlılığını 7 bağımsız
   * mühendislik testiyle denetler.
   *
   * @param {Object} result  runSimulation() çıktısı
   * @param {Object} [options] { silent: boolean } (varsayılan: konsola raporlar)
   */
  function runSelfCheck(result, options) {
    var opts = options || {};
    var checks = [];

    function addCheck(id, title, passed, detail) {
      checks.push({ id: id, title: title, passed: Boolean(passed), detail: detail });
    }

    // 1. ABC-VED 9 Hücre Dengesi (her hücrede tam 2 SKU ve toplam 100.000 TL/gün)
    var cellCounts = {};
    for (var c = 0; c < CELL_ORDER.length; c++) {
      cellCounts[CELL_ORDER[c]] = 0;
    }
    var dailySum = 0;
    for (var i = 0; i < result.catalog.length; i++) {
      var sku = result.catalog[i];
      cellCounts[sku.cell] = (cellCounts[sku.cell] || 0) + 1;
      dailySum += sku.dailyValue;
    }
    var unbalancedCells = CELL_ORDER.filter(function (code) { return cellCounts[code] !== 2; });
    addCheck(
      'ABC_VED_BALANCE',
      'Ex-Ante 70/20/10 ABC–VED 9 Hücre Dengesi',
      unbalancedCells.length === 0 && result.catalog.length === 18 && dailySum === 100000,
      unbalancedCells.length === 0
        ? '18 SKU, 9 hücrenin tamamında tam 2\'şer ürün, toplam günlük değer: ' + dailySum + ' TL'
        : 'Dengesiz hücreler: ' + unbalancedCells.join(', ')
    );

    // 2. Çifte Zarar Yazımı Yasağı ve Lot Bütünlüğü
    var doubleLossCount = 0;
    var negativeLotCount = 0;
    var lotConservationErrors = 0;
    var policies = [result.fefo, result.fifo];

    for (var p = 0; p < policies.length; p++) {
      var run = policies[p];
      var auditLotsBySku = run._auditLotsBySku || [];
      for (var s = 0; s < auditLotsBySku.length; s++) {
        var lots = auditLotsBySku[s];
        for (var l = 0; l < lots.length; l++) {
          var lot = lots[l];
          if (lot.lossFlags && lot.lossFlags.expired && lot.lossFlags.coldChain) {
            doubleLossCount++;
          }
          if (lot.remainingQty < 0) {
            negativeLotCount++;
          }
          var lotIn = lot.receivedDay <= 0 ? lot.simStartQty : lot.initialQty;
          var lotOut = lot.simFulfilled + lot.simSalvaged + lot.simExpired + lot.simColdChainDestroyed + lot.remainingQty;
          if (lotIn !== lotOut) {
            lotConservationErrors++;
          }
        }
      }
    }
    addCheck(
      'NO_DOUBLE_LOSS_AND_LOT_INTEGRITY',
      'Çifte Zarar Yasağı ve Lot Bazlı Adet Korunumu',
      doubleLossCount === 0 && negativeLotCount === 0 && lotConservationErrors === 0,
      'Çifte zarar: ' + doubleLossCount + ', Negatif lot: ' + negativeLotCount + ', Lot denge hatası: ' + lotConservationErrors
    );

    // 3. Günlük Negatif Stok Kontrolü (activeOnHand >= 0, shortDatedOnHand >= 0, onOrderQty >= 0)
    var negativeDayStateCount = 0;
    for (var p2 = 0; p2 < policies.length; p2++) {
      var snaps = policies[p2].dailySnapshots;
      for (var d = 0; d < snaps.length; d++) {
        var stList = snaps[d].skuStates;
        for (var k = 0; k < stList.length; k++) {
          if (stList[k].activeOnHand < 0 || stList[k].shortDatedOnHand < 0 || stList[k].onOrderQty < 0) {
            negativeDayStateCount++;
          }
        }
      }
    }
    addCheck(
      'NON_NEGATIVE_STOCK',
      'Tüm Günlerde Negatif Olmayan Stok ve PO Kontrolü',
      negativeDayStateCount === 0,
      negativeDayStateCount === 0
        ? 'FEFO ve FIFO boyunca 365x18 gün-ürün kaydında activeOnHand >= 0 doğrulandı'
        : 'Negatif stok/PO kaydı sayısı: ' + negativeDayStateCount
    );

    // 4. Kütle / Birim Dengesi (initial + received === fulfilled + salvaged + expired + coldChainDestroyed + endingActive + endingShortDated)
    var massBalanceIssues = [];
    for (var p3 = 0; p3 < policies.length; p3++) {
      var polRun = policies[p3];
      var sm = polRun.summary;
      var lhs = sm.initialUnits + sm.receivedUnits;
      var rhs = sm.totalFulfilledUnits + sm.salvagedUnits + sm.expiredUnits +
        sm.coldChainDestroyedUnits + sm.endingActiveUnits + sm.endingShortDatedUnits;
      if (lhs !== rhs) {
        massBalanceIssues.push(polRun.policy + ' global (' + lhs + ' !== ' + rhs + ')');
      }

      // SKU bazlı kütle dengesi kontrolü
      for (var si = 0; si < polRun.skuSummaries.length; si++) {
        var ss = polRun.skuSummaries[si];
        var sLhs = ss.initialUnits + ss.receivedUnits;
        var sRhs = ss.fulfilledUnits + ss.salvagedUnits + ss.expiredUnits +
          ss.coldChainDestroyedUnits + ss.endingActiveUnits + ss.endingShortDatedUnits;
        if (sLhs !== sRhs) {
          massBalanceIssues.push(polRun.policy + ':' + ss.skuId + ' (' + sLhs + ' !== ' + sRhs + ')');
        }
      }
    }
    addCheck(
      'UNIT_MASS_BALANCE',
      'Global ve SKU Bazlı Birim (Kütle) Dengesi',
      massBalanceIssues.length === 0,
      massBalanceIssues.length === 0
        ? 'FEFO (' + (result.fefo.summary.initialUnits + result.fefo.summary.receivedUnits) + ' kutu) ve FIFO (' +
          (result.fifo.summary.initialUnits + result.fifo.summary.receivedUnits) + ' kutu) birebir denk'
        : 'Sapmalar: ' + massBalanceIssues.join('; ')
    );

    // 5. CRN Adil Yarış ve 0. Gün Klonlama Eşitliği
    var sameDayZero = result.fefo.summary.initialUnits === result.fifo.summary.initialUnits &&
      Math.abs(result.fefo.summary.initialStockValue - result.fifo.summary.initialStockValue) < 1e-4;
    var sameDemand = result.fefo.summary.totalDemandUnits === result.fifo.summary.totalDemandUnits &&
      result.fefo.summary.vitalDemandUnits === result.fifo.summary.vitalDemandUnits;
    addCheck(
      'CRN_FAIRNESS',
      'CRN Talep Eşitliği ve 0. Gün Raf Klonlama Doğrulaması',
      sameDayZero && sameDemand,
      'Başlangıç stoğu: ' + result.fefo.summary.initialUnits + ' kutu, 365 günlük toplam talep: ' + result.fefo.summary.totalDemandUnits + ' kutu'
    );

    // 6. Ufuk Kesilmesi ve Finansal Formül Tutarlılığı
    var fefoAvoidCalc = roundMoney(
      result.fefo.summary.expiredLoss + result.fefo.summary.discountLoss + result.fefo.summary.endingShortDatedValue
    );
    var fifoAvoidCalc = roundMoney(
      result.fifo.summary.expiredLoss + result.fifo.summary.discountLoss + result.fifo.summary.endingShortDatedValue
    );
    var netAdvCalc = roundMoney(fifoAvoidCalc - fefoAvoidCalc);
    var financeMatch = Math.abs(fefoAvoidCalc - result.fefo.summary.totalAvoidableLoss) < 1e-4 &&
      Math.abs(fifoAvoidCalc - result.fifo.summary.totalAvoidableLoss) < 1e-4 &&
      Math.abs(netAdvCalc - result.comparison.fefoNetAdvantage) < 1e-4;
    addCheck(
      'HORIZON_FINANCE_FORMULAS',
      'Ufuk Kesilmesi ve FEFO Net Avantaj Formül Tutarlılığı',
      financeMatch,
      'FEFO Önlenebilir Kayıp: ' + fefoAvoidCalc + ' TL, FIFO: ' + fifoAvoidCalc + ' TL, Net Avantaj: ' + netAdvCalc + ' TL'
    );

    // 7. Kümülatif Önlenebilir Kayıp Monotonluğu (365 gün boyunca geriye düşme yasağı)
    var monotonicityDrops = [];
    for (var p4 = 0; p4 < policies.length; p4++) {
      var polRun4 = policies[p4];
      var snaps4 = polRun4.dailySnapshots;
      for (var d4 = 1; d4 < snaps4.length; d4++) {
        var prevLoss = snaps4[d4 - 1].totalAvoidableLoss;
        var currLoss = snaps4[d4].totalAvoidableLoss;
        if (currLoss + 1e-4 < prevLoss) {
          monotonicityDrops.push(
            polRun4.policy + ' Gün ' + snaps4[d4].day + ' (' + prevLoss + ' -> ' + currLoss + ')'
          );
        }
      }
    }
    addCheck(
      'AVOIDABLE_LOSS_MONOTONICITY',
      'Kümülatif Önlenebilir Kayıp Monotonluğu',
      monotonicityDrops.length === 0,
      monotonicityDrops.length === 0
        ? 'FEFO ve FIFO boyunca 365 günün tamamında totalAvoidableLoss monoton artan/sabit doğrulandı'
        : 'Geriye düşüşler: ' + monotonicityDrops.slice(0, 5).join('; ')
    );

    var passedAll = checks.every(function (chk) { return chk.passed; });
    var report = {
      passed: passedAll,
      totalChecks: checks.length,
      passedCount: checks.filter(function (chk) { return chk.passed; }).length,
      checks: checks
    };

    if (!opts.silent && typeof console !== 'undefined' && console.groupCollapsed) {
      var badge = passedAll ? '[PASS]' : '[FAIL]';
      console.groupCollapsed('MiniWMSEngine.runSelfCheck ' + badge + ' (' + report.passedCount + '/' + report.totalChecks + ')');
      for (var r = 0; r < checks.length; r++) {
        var row = checks[r];
        var fn = row.passed ? console.log : console.error;
        fn((row.passed ? 'OK  ' : 'ERR ') + row.id + ' — ' + row.title + ': ' + row.detail);
      }
      console.groupEnd();
    }

    return report;
  }

  // --------------------------------------------------------------------------
  // 11. GLOBAL DIŞA AKTARIM (window.MiniWMSEngine)
  // --------------------------------------------------------------------------

  var MiniWMSEngine = {
    VERSION: VERSION,
    WARMUP_DAYS: WARMUP_DAYS,
    SIM_DAYS: SIM_DAYS,
    ENTRY_AGE_TRIANGULAR: ENTRY_AGE_TRIANGULAR,
    SUPPLIER_MIN_REMAINING_DAYS: SUPPLIER_MIN_REMAINING_DAYS,
    CELL_ORDER: CELL_ORDER,
    POLICY_TABLE: POLICY_TABLE,
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    PRESETS: PRESETS,
    RAW_CATALOG: RAW_CATALOG,
    normalizeConfig: normalizeConfig,
    buildClassifiedCatalog: buildClassifiedCatalog,
    runSimulation: runSimulation,
    getDayView: getDayView,
    runSelfCheck: runSelfCheck
  };

  global.MiniWMSEngine = MiniWMSEngine;

  // Opsiyonel CommonJS desteği (Node.js testleri için)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MiniWMSEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);