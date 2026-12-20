/**
 * ============================================================================
 * İlaç Lojistiği Mini-WMS Simülatörü — Arayüz ve Görselleştirme (app.js)
 * ============================================================================
 * engine.js tarafından sunulan window.MiniWMSEngine motorunu kontrol paneline,
 * KPI kartlarına, 3x3 ABC-VED matrisine, Chart.js 4 grafiklerine, 1–365 gün
 * oynatıcısına, lot akordeonuna ve .xlsx / CSV karne dışa aktarıcısına bağlar.
 * ============================================================================
 */
(function (global) {
  'use strict';

  var Engine = global.MiniWMSEngine;
  if (!Engine) {
    throw new Error('MiniWMSEngine bulunamadı. engine.js dosyasının app.js öncesinde yüklendiğinden emin olun.');
  }

  // --------------------------------------------------------------------------
  // 1. TÜRKÇE SAYI VE PARA BİRİMİ BİÇİMLENDİRİCİLER (tr-TR)
  // --------------------------------------------------------------------------

  var fmtInt = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
  var fmtDec1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var fmtDec2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmtCurrency0 = new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });

  function formatTL(val) {
    return fmtCurrency0.format(Math.round(Number(val) || 0));
  }

  function formatNum(val) {
    return fmtInt.format(Math.round(Number(val) || 0));
  }

  function formatPct(val, decimals) {
    var num = Number(val) || 0;
    return '%' + (decimals === 2 ? fmtDec2.format(num) : fmtDec1.format(num));
  }

  function round2(val) {
    return Math.round((Number(val) || 0) * 100) / 100;
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --------------------------------------------------------------------------
  // 2. UYGULAMA DURUMU (STATE) VE DOM REFERANSLARI
  // --------------------------------------------------------------------------

  var state = {
    config: Object.assign({}, Engine.DEFAULT_CONFIG),
    activePolicy: 'FEFO',
    currentDay: Engine.SIM_DAYS,
    selectedCell: null,
    expandedSkus: {},
    isPlaying: false,
    playSpeed: 1,
    playTimerId: null,
    simResult: null,
    toastTimerId: null,
    charts: {
      loss: null,
      timeSeries: null,
      cellCapital: null
    }
  };

  var dom = {};

  function cacheDom() {
    dom.controlPanel = document.getElementById('controlPanel');
    dom.btnToggleDrawer = document.getElementById('btnToggleDrawer');
    dom.btnCloseDrawer = document.getElementById('btnCloseDrawer');

    dom.btnPolicyFefo = document.getElementById('btnPolicyFefo');
    dom.btnPolicyFifo = document.getElementById('btnPolicyFifo');
    dom.btnOpenMethodology = document.getElementById('btnOpenMethodology');
    dom.btnCloseMethodology = document.getElementById('btnCloseMethodology');
    dom.methodologyModal = document.getElementById('methodologyModal');
    dom.modalAuditList = document.getElementById('modalAuditList');
    dom.btnExportExcel = document.getElementById('btnExportExcel');

    dom.presetButtons = Array.prototype.slice.call(document.querySelectorAll('.preset-btn'));

    dom.inputPharmacyThreshold = document.getElementById('inputPharmacyThreshold');
    dom.valPharmacyThreshold = document.getElementById('valPharmacyThreshold');
    dom.inputSalvageRate = document.getElementById('inputSalvageRate');
    dom.valSalvageRate = document.getElementById('valSalvageRate');
    dom.inputSalvagePriceRatio = document.getElementById('inputSalvagePriceRatio');
    dom.valSalvagePriceRatio = document.getElementById('valSalvagePriceRatio');
    dom.valDiscountHint = document.getElementById('valDiscountHint');

    dom.chkColdChain = document.getElementById('chkColdChain');
    dom.coldChainSubfields = document.getElementById('coldChainSubfields');
    dom.inputColdChainDay = document.getElementById('inputColdChainDay');
    dom.valColdChainDay = document.getElementById('valColdChainDay');

    dom.chkSurge = document.getElementById('chkSurge');
    dom.surgeSubfields = document.getElementById('surgeSubfields');
    dom.inputSurgeStart = document.getElementById('inputSurgeStart');
    dom.valSurgeStart = document.getElementById('valSurgeStart');
    dom.inputSurgeDuration = document.getElementById('inputSurgeDuration');
    dom.valSurgeDuration = document.getElementById('valSurgeDuration');
    dom.inputSurgeMultiplier = document.getElementById('inputSurgeMultiplier');
    dom.valSurgeMultiplier = document.getElementById('valSurgeMultiplier');

    dom.inputSeed = document.getElementById('inputSeed');
    dom.btnNewSeed = document.getElementById('btnNewSeed');
    dom.btnResetDefaults = document.getElementById('btnResetDefaults');
    dom.selfCheckPill = document.getElementById('selfCheckPill');

    dom.kpiPolicyBadge = document.getElementById('kpiPolicyBadge');
    dom.kpiAvoidableMain = document.getElementById('kpiAvoidableMain');
    dom.kpiAvoidableSub = document.getElementById('kpiAvoidableSub');
    dom.kpiFefoPctBadge = document.getElementById('kpiFefoPctBadge');
    dom.kpiFefoSavingMain = document.getElementById('kpiFefoSavingMain');
    dom.kpiFefoSavingSub = document.getElementById('kpiFefoSavingSub');
    dom.kpiVitalMain = document.getElementById('kpiVitalMain');
    dom.kpiVitalSub = document.getElementById('kpiVitalSub');
    dom.kpiSalvageMain = document.getElementById('kpiSalvageMain');
    dom.kpiColdChainSub = document.getElementById('kpiColdChainSub');

    dom.btnPlayPause = document.getElementById('btnPlayPause');
    dom.speedButtons = Array.prototype.slice.call(document.querySelectorAll('.speed-btn'));
    dom.btnJumpCrisis = document.getElementById('btnJumpCrisis');
    dom.dayReadout = document.getElementById('dayReadout');
    dom.dayCrisisBadge = document.getElementById('dayCrisisBadge');
    dom.inputDaySlider = document.getElementById('inputDaySlider');

    dom.abcVedMatrix = document.getElementById('abcVedMatrix');
    dom.matrixFilterStatus = document.getElementById('matrixFilterStatus');
    dom.btnClearMatrixFilter = document.getElementById('btnClearMatrixFilter');

    dom.chartLossBreakdown = document.getElementById('chartLossBreakdown');
    dom.lossChartFootnote = document.getElementById('lossChartFootnote');
    dom.chartCellCapital = document.getElementById('chartCellCapital');
    dom.cellChartFootnote = document.getElementById('cellChartFootnote');
    dom.chartTimeSeries = document.getElementById('chartTimeSeries');

    dom.skuTableBody = document.getElementById('skuTableBody');
    dom.tableSubtitle = document.getElementById('tableSubtitle');
    dom.btnCollapseAll = document.getElementById('btnCollapseAll');
    dom.toast = document.getElementById('toast');
  }

  // --------------------------------------------------------------------------
  // 3. BİLDİRİM (TOAST) VE KONTROL PANELİ SENKRONİZASYONU
  // --------------------------------------------------------------------------

  function showToast(message) {
    if (!dom.toast) return;
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    if (state.toastTimerId) {
      clearTimeout(state.toastTimerId);
    }
    state.toastTimerId = setTimeout(function () {
      dom.toast.hidden = true;
    }, 3600);
  }

  function detectMatchingPreset(cfg) {
    var keys = Object.keys(Engine.PRESETS);
    for (var i = 0; i < keys.length; i++) {
      var preset = Engine.PRESETS[keys[i]];
      var ov = preset.overrides;
      var match = true;
      var ovKeys = Object.keys(ov);
      for (var k = 0; k < ovKeys.length; k++) {
        var field = ovKeys[k];
        if (Math.abs(Number(cfg[field]) - Number(ov[field])) > 1e-6 && cfg[field] !== ov[field]) {
          match = false;
          break;
        }
      }
      if (match) return preset.id;
    }
    return null;
  }

  function syncControlsFromConfig() {
    var cfg = state.config;
    dom.inputPharmacyThreshold.value = String(cfg.pharmacyMinShelfLife);
    dom.valPharmacyThreshold.textContent = cfg.pharmacyMinShelfLife + ' gün';

    var salvagePct = Math.round(cfg.salvageRate * 100);
    dom.inputSalvageRate.value = String(salvagePct);
    dom.valSalvageRate.textContent = '%' + salvagePct;

    var pricePct = Math.round(cfg.salvagePriceRatio * 100);
    dom.inputSalvagePriceRatio.value = String(pricePct);
    dom.valSalvagePriceRatio.textContent = '%' + pricePct;
    dom.valDiscountHint.textContent = 'İskonto kaybı oranı: %' + (100 - pricePct);

    dom.chkColdChain.checked = cfg.coldChainCrisisEnabled;
    dom.coldChainSubfields.classList.toggle('is-disabled', !cfg.coldChainCrisisEnabled);
    dom.inputColdChainDay.value = String(cfg.coldChainCrisisDay);
    dom.valColdChainDay.textContent = 'Gün ' + cfg.coldChainCrisisDay;

    dom.chkSurge.checked = cfg.surgeCrisisEnabled;
    dom.surgeSubfields.classList.toggle('is-disabled', !cfg.surgeCrisisEnabled);
    dom.inputSurgeStart.value = String(cfg.surgeStartDay);
    dom.valSurgeStart.textContent = 'Gün ' + cfg.surgeStartDay;
    dom.inputSurgeDuration.value = String(cfg.surgeDuration);
    dom.valSurgeDuration.textContent = cfg.surgeDuration + ' gün';
    dom.inputSurgeMultiplier.value = String(cfg.surgeMultiplier);
    dom.valSurgeMultiplier.textContent = fmtDec2.format(cfg.surgeMultiplier) + 'x';

    dom.inputSeed.value = String(cfg.seed);

    // Kriz atlama butonu aktifliği
    dom.btnJumpCrisis.disabled = !(cfg.coldChainCrisisEnabled || cfg.surgeCrisisEnabled);

    // Aktif ön ayar rozeti
    var matchedPreset = detectMatchingPreset(cfg);
    dom.presetButtons.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-preset') === matchedPreset);
    });
  }

  function syncPolicyButtons() {
    dom.btnPolicyFefo.classList.toggle('is-active', state.activePolicy === 'FEFO');
    dom.btnPolicyFifo.classList.toggle('is-active', state.activePolicy === 'FIFO');
  }

  // --------------------------------------------------------------------------
  // 4. SİMÜLASYON ÇALIŞTIRMA VE GENEL GÖRÜNÜM GÜNCELLEME
  // --------------------------------------------------------------------------

  function runAndRenderAll() {
    state.simResult = Engine.runSimulation(state.config);
    renderSelfCheckStatus();
    renderTimeSeriesChart();
    renderDayDependentViews({ skipTimeSeriesCursor: true });
  }

  function renderSelfCheckStatus() {
    var report = state.simResult.selfCheck;
    if (!report) return;

    dom.selfCheckPill.classList.toggle('is-pass', report.passed);
    dom.selfCheckPill.classList.toggle('is-fail', !report.passed);
    dom.selfCheckPill.textContent = report.passed
      ? 'Motor Doğrulaması: ' + report.passedCount + '/' + report.totalChecks + ' Geçti'
      : 'Doğrulama Uyarısı: ' + report.passedCount + '/' + report.totalChecks;

    dom.modalAuditList.innerHTML = report.checks.map(function (chk) {
      var cls = chk.passed ? 'is-pass' : 'is-fail';
      var icon = chk.passed ? '✓' : '✕';
      return (
        '<li class="audit-item ' + cls + '">' +
          '<strong>' + icon + ' ' + escapeHtml(chk.title) + '</strong>' +
          '<span class="audit-item-detail">' + escapeHtml(chk.detail) + '</span>' +
        '</li>'
      );
    }).join('');
  }

  function renderDayDependentViews(options) {
    if (!state.simResult) return;
    var opts = options || {};
    var dayView = Engine.getDayView(state.simResult, state.currentDay);
    var activePack = state.activePolicy === 'FEFO' ? dayView.fefo : dayView.fifo;

    renderTimelineHeader(dayView);
    renderKpiCards(dayView, activePack);
    renderMatrix(activePack.cells);
    renderLossBreakdownChart(dayView);
    renderCellCapitalChart(activePack.cells);
    if (!opts.skipTimeSeriesCursor) {
      updateTimeSeriesCursor();
    }
    renderSkuTable(activePack.snapshot);
  }

  // --------------------------------------------------------------------------
  // 5. KPI KARTLARI VE ZAMAN ÇUBUĞU GÖSTERGELERİ
  // --------------------------------------------------------------------------

  function renderTimelineHeader(dayView) {
    dom.inputDaySlider.value = String(dayView.day);
    dom.dayReadout.textContent = 'Gün ' + dayView.day + ' / ' + Engine.SIM_DAYS;

    dom.dayCrisisBadge.textContent = dayView.activeCrisisLabel;
    dom.dayCrisisBadge.className = 'crisis-status-badge';
    if (dayView.activeCrisis === 'COLD_CHAIN') {
      dom.dayCrisisBadge.classList.add('is-cold');
    } else if (dayView.activeCrisis === 'SURGE') {
      dom.dayCrisisBadge.classList.add('is-surge');
    } else if (dayView.activeCrisis === 'BOTH') {
      dom.dayCrisisBadge.classList.add('is-both');
    } else {
      dom.dayCrisisBadge.classList.add('is-normal');
    }
  }

  function renderKpiCards(dayView, activePack) {
    var snap = activePack.snapshot;
    var comp = dayView.comparison;

    // Kart 1: Önlenebilir Miat & İskonto Kaybı
    dom.kpiPolicyBadge.textContent = state.activePolicy;
    dom.kpiPolicyBadge.className = 'policy-tag ' + (state.activePolicy === 'FEFO' ? 'is-fefo' : 'is-fifo');
    dom.kpiAvoidableMain.textContent = formatTL(snap.totalAvoidableLoss);
    dom.kpiAvoidableSub.textContent =
      'İmha: ' + formatTL(snap.expiredLoss) +
      ' · İskonto: ' + formatTL(snap.discountLoss) +
      ' · Kısa Miat: ' + formatTL(snap.endingShortDatedValue);

    // Kart 2: FEFO Net Finansal Tasarrufu (Her zaman FIFO - FEFO)
    var netAdv = comp.fefoNetAdvantage;
    var pctText = comp.fifoAvoidableLoss > 0
      ? (netAdv >= 0 ? '-%' : '+%') + fmtDec1.format(Math.abs(comp.fefoAdvantagePct))
      : '%0,0';
    dom.kpiFefoPctBadge.textContent = pctText;
    dom.kpiFefoPctBadge.classList.toggle('is-negative', netAdv < 0);
    dom.kpiFefoSavingMain.textContent = (netAdv > 0 ? '+' : '') + formatTL(netAdv);
    dom.kpiFefoSavingSub.textContent =
      'FEFO: ' + formatTL(comp.fefoAvoidableLoss) + ' · FIFO: ' + formatTL(comp.fifoAvoidableLoss);

    // Kart 3: Hayati Ürün (V) Servis Düzeyi
    dom.kpiVitalMain.textContent = formatPct(snap.vitalServiceLevel, 2);
    dom.kpiVitalSub.textContent =
      'Kaçırılan V: ' + formatNum(snap.cumVitalStockoutUnits) + ' kutu · Genel Servis: ' +
      formatPct(snap.overallServiceLevel, 2);

    // Kart 4: Kurtarılan Sermaye & Kriz Zararı
    dom.kpiSalvageMain.textContent = formatTL(snap.salvageRecovered);
    dom.kpiColdChainSub.textContent =
      'Soğuk Zincir İmha Zararı: ' + formatTL(snap.coldChainLoss);
  }

  // --------------------------------------------------------------------------
  // 6. İNTERAKTİF 3×3 ABC–VED MATRİSİ
  // --------------------------------------------------------------------------

  function renderMatrix(cellBundle) {
    var cols = [
      { code: 'V', title: 'V (Hayati)', sub: 'Stoksuzluk kritik' },
      { code: 'E', title: 'E (Gerekli)', sub: 'Yüksek öncelik' },
      { code: 'D', title: 'D (İkame Edilebilir)', sub: 'Esnek stok' }
    ];
    var rows = [
      { code: 'A', title: 'A (%70)', sub: 'Yüksek ciro' },
      { code: 'B', title: 'B (%20)', sub: 'Orta ciro' },
      { code: 'C', title: 'C (%10)', sub: 'Düşük ciro' }
    ];

    var html = [];
    html.push('<div class="matrix-corner"><span>ABC \\ VED</span><span class="matrix-col-sub">' + state.activePolicy + '</span></div>');
    for (var c = 0; c < cols.length; c++) {
      html.push(
        '<div class="matrix-col-head">' +
          '<span>' + cols[c].title + '</span>' +
          '<span class="matrix-col-sub">' + cols[c].sub + '</span>' +
        '</div>'
      );
    }

    for (var r = 0; r < rows.length; r++) {
      html.push(
        '<div class="matrix-row-head">' +
          '<span>' + rows[r].title + '</span>' +
          '<span class="matrix-row-sub">' + rows[r].sub + '</span>' +
        '</div>'
      );

      for (var c2 = 0; c2 < cols.length; c2++) {
        var cellCode = rows[r].code + cols[c2].code;
        var data = cellBundle.byCell[cellCode];
        var isSelected = state.selectedCell === cellCode;
        var lowService = data.serviceLevel < data.targetServiceLevel - 1.5;

        html.push(
          '<button type="button" class="matrix-cell' + (isSelected ? ' is-selected' : '') + '" data-cell="' + cellCode + '" aria-pressed="' + isSelected + '">' +
            '<div class="matrix-cell-top">' +
              '<span class="cell-code">' + cellCode + '</span>' +
              '<span class="cat-badge cat-' + data.managementCategory + '">Kat ' + data.managementCategory + ' · ' + data.skuCount + ' SKU</span>' +
            '</div>' +
            '<div class="cell-policy">z = ' + fmtDec2.format(data.zScore) + ' · T = ' + data.cycleDays + 'g · Hedef ' + formatPct(data.targetServiceLevel, 1) + '</div>' +
            '<div class="cell-metrics">' +
              '<span class="cell-service' + (lowService ? ' is-low' : '') + '">Servis: ' + formatPct(data.serviceLevel, 1) + '</span>' +
              '<span class="cell-loss' + (data.totalAvoidableLoss > 0 ? ' has-loss' : '') + '">' + formatTL(data.totalAvoidableLoss) + '</span>' +
            '</div>' +
          '</button>'
        );
      }
    }

    dom.abcVedMatrix.innerHTML = html.join('');

    if (state.selectedCell) {
      dom.matrixFilterStatus.textContent = 'Aktif Filtre: ' + state.selectedCell + ' Hücresi (2 SKU)';
      dom.btnClearMatrixFilter.hidden = false;
    } else {
      dom.matrixFilterStatus.textContent = 'Filtre: Tüm Hücreler (18 SKU)';
      dom.btnClearMatrixFilter.hidden = true;
    }
  }

  // --------------------------------------------------------------------------
  // 7. ANALİTİK GRAFİKLER (CHART.JS 4 + ÖZEL KRİZ/İMLEÇ EKLENTİSİ)
  // --------------------------------------------------------------------------

  var crisisAndCursorPlugin = {
    id: 'crisisAndCursor',
    beforeDatasetsDraw: function (chart, args, pluginOptions) {
      if (!pluginOptions) return;
      var ctx = chart.ctx;
      var chartArea = chart.chartArea;
      var xScale = chart.scales.x;
      if (!chartArea || !xScale) return;

      ctx.save();

      // Salgın / Talep şoku bandı (turuncu)
      if (pluginOptions.surgeEnabled) {
        var startIdx = Math.max(0, pluginOptions.surgeStartDay - 1);
        var endIdx = Math.min(Engine.SIM_DAYS - 1, pluginOptions.surgeStartDay + pluginOptions.surgeDuration - 2);
        var xStart = xScale.getPixelForValue(startIdx);
        var xEnd = xScale.getPixelForValue(endIdx);
        var width = Math.max(4, xEnd - xStart);
        ctx.fillStyle = 'rgba(234, 88, 12, 0.14)';
        ctx.fillRect(xStart, chartArea.top, width, chartArea.bottom - chartArea.top);
        ctx.strokeStyle = 'rgba(234, 88, 12, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(xStart, chartArea.top, width, chartArea.bottom - chartArea.top);
      }

      // Soğuk zincir arızası çizgisi (mavi)
      if (pluginOptions.coldChainEnabled) {
        var ccIdx = Math.max(0, Math.min(Engine.SIM_DAYS - 1, pluginOptions.coldChainCrisisDay - 1));
        var xCc = xScale.getPixelForValue(ccIdx);
        ctx.fillStyle = 'rgba(2, 132, 199, 0.14)';
        ctx.fillRect(xCc - 3, chartArea.top, 6, chartArea.bottom - chartArea.top);
        ctx.beginPath();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.moveTo(xCc, chartArea.top);
        ctx.lineTo(xCc, chartArea.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
    },
    afterDatasetsDraw: function (chart, args, pluginOptions) {
      if (!pluginOptions || !pluginOptions.currentDay) return;
      var ctx = chart.ctx;
      var chartArea = chart.chartArea;
      var xScale = chart.scales.x;
      if (!chartArea || !xScale) return;

      var dayIdx = Math.max(0, Math.min(Engine.SIM_DAYS - 1, pluginOptions.currentDay - 1));
      var xPos = xScale.getPixelForValue(dayIdx);

      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.75;
      ctx.moveTo(xPos, chartArea.top);
      ctx.lineTo(xPos, chartArea.bottom);
      ctx.stroke();

      // Üst gün etiketi kutusu
      var label = 'G' + pluginOptions.currentDay;
      ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      var textWidth = ctx.measureText(label).width;
      var boxW = textWidth + 12;
      var boxH = 19;
      var boxX = Math.min(Math.max(xPos - boxW / 2, chartArea.left), chartArea.right - boxW);
      var boxY = chartArea.top + 4;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, boxX + boxW / 2, boxY + boxH / 2 + 0.5);
      ctx.restore();
    }
  };

  function showChartFallback(canvasEl) {
    if (!canvasEl || !canvasEl.parentElement) return;
    canvasEl.parentElement.innerHTML =
      '<div class="chart-fallback">Chart.js CDN çevrimdışı olduğundan grafik çizilemedi. Sayısal KPI, matris, tablo ve CSV dışa aktarma tam olarak çalışır.</div>';
  }

  /**
   * Grafik 1: FIFO vs. FEFO Kümülatif Kayıp Kırılımı (Gruplu Yığılmış Çubuk)
   */
  function renderLossBreakdownChart(dayView) {
    var fefo = dayView.fefo.snapshot;
    var fifo = dayView.fifo.snapshot;

    dom.lossChartFootnote.innerHTML =
      '<strong>Kurtarılan Sermaye (Gün ' + dayView.day + '):</strong> ' +
      'FEFO: ' + formatTL(fefo.salvageRecovered) + ' · FIFO: ' + formatTL(fifo.salvageRecovered) +
      ' &nbsp;|&nbsp; <strong>Net FEFO Kazancı:</strong> ' + formatTL(dayView.comparison.fefoNetAdvantage);

    if (typeof global.Chart === 'undefined') {
      showChartFallback(dom.chartLossBreakdown);
      return;
    }

    var datasets = [
      {
        label: 'Miad İmha',
        data: [fefo.expiredLoss, fifo.expiredLoss],
        backgroundColor: '#dc2626',
        stack: 'avoidable',
        borderRadius: 3
      },
      {
        label: 'İskonto Kaybı',
        data: [fefo.discountLoss, fifo.discountLoss],
        backgroundColor: '#f59e0b',
        stack: 'avoidable',
        borderRadius: 3
      },
      {
        label: 'Kalan Kısa Miat Riski',
        data: [fefo.endingShortDatedValue, fifo.endingShortDatedValue],
        backgroundColor: '#7c3aed',
        stack: 'avoidable',
        borderRadius: 3
      },
      {
        label: 'Soğuk Zincir Zararı (Dışsal)',
        data: [fefo.coldChainLoss, fifo.coldChainLoss],
        backgroundColor: '#0284c7',
        stack: 'crisis',
        borderRadius: 3
      }
    ];

    if (state.charts.loss) {
      state.charts.loss.data.datasets = datasets;
      state.charts.loss.update('none');
      return;
    }

    state.charts.loss = new global.Chart(dom.chartLossBreakdown.getContext('2d'), {
      type: 'bar',
      data: {
        labels: ['FEFO (Önerilen)', 'FIFO (Klasik)'],
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, font: { size: 11.5 } }
          },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return ctx.dataset.label + ': ' + formatTL(ctx.parsed.y);
              }
            }
          }
        },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: {
              callback: function (v) { return formatTL(v); },
              font: { size: 11 }
            }
          }
        }
      }
    });
  }

  /**
   * Grafik 3: 365 Günlük Zaman Serisi (Çift Eksen + Kriz Bantları + Gün İmleci)
   */
  function renderTimeSeriesChart() {
    if (typeof global.Chart === 'undefined') {
      showChartFallback(dom.chartTimeSeries);
      return;
    }

    var policyRun = state.activePolicy === 'FEFO' ? state.simResult.fefo : state.simResult.fifo;
    var snaps = policyRun.dailySnapshots;
    var labels = new Array(snaps.length);
    var activeValues = new Array(snaps.length);
    var shortDatedValues = new Array(snaps.length);
    var vitalService = new Array(snaps.length);

    for (var i = 0; i < snaps.length; i++) {
      labels[i] = 'G' + snaps[i].day;
      activeValues[i] = snaps[i].activeStockValue;
      shortDatedValues[i] = snaps[i].shortDatedStockValue;
      vitalService[i] = round2(snaps[i].rolling7dVitalServiceLevel);
    }

    var pluginOpts = {
      coldChainEnabled: state.config.coldChainCrisisEnabled,
      coldChainCrisisDay: state.config.coldChainCrisisDay,
      surgeEnabled: state.config.surgeCrisisEnabled,
      surgeStartDay: state.config.surgeStartDay,
      surgeDuration: state.config.surgeDuration,
      currentDay: state.currentDay
    };

    var primaryColor = state.activePolicy === 'FEFO' ? '#0f766e' : '#b45309';

    if (state.charts.timeSeries) {
      var ch = state.charts.timeSeries;
      ch.data.labels = labels;
      ch.data.datasets[0].data = activeValues;
      ch.data.datasets[0].borderColor = primaryColor;
      ch.data.datasets[0].backgroundColor = state.activePolicy === 'FEFO'
        ? 'rgba(15, 118, 110, 0.08)'
        : 'rgba(180, 83, 9, 0.08)';
      ch.data.datasets[0].label = state.activePolicy + ' Aktif Stok Değeri (TL)';
      ch.data.datasets[1].data = shortDatedValues;
      ch.data.datasets[2].data = vitalService;
      ch.options.plugins.crisisAndCursor = pluginOpts;
      ch.update('none');
      return;
    }

    state.charts.timeSeries = new global.Chart(dom.chartTimeSeries.getContext('2d'), {
      type: 'line',
      plugins: [crisisAndCursorPlugin],
      data: {
        labels: labels,
        datasets: [
          {
            label: state.activePolicy + ' Aktif Stok Değeri (TL)',
            data: activeValues,
            yAxisID: 'y',
            borderColor: primaryColor,
            backgroundColor: 'rgba(15, 118, 110, 0.08)',
            borderWidth: 2,
            fill: true,
            pointRadius: 0,
            tension: 0.15
          },
          {
            label: 'Kısa Miat Riskli Stok (TL)',
            data: shortDatedValues,
            yAxisID: 'y',
            borderColor: '#7c3aed',
            backgroundColor: 'rgba(124, 58, 237, 0.14)',
            borderWidth: 1.8,
            fill: true,
            pointRadius: 0,
            tension: 0.15
          },
          {
            label: '7G Hareketli V Servis Düzeyi (%)',
            data: vitalService,
            yAxisID: 'y1',
            borderColor: '#dc2626',
            borderWidth: 2,
            borderDash: [5, 3],
            fill: false,
            pointRadius: 0,
            tension: 0.2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        onClick: function (evt, elements, chart) {
          var area = chart.chartArea;
          if (!area || evt.x < area.left || evt.x > area.right || evt.y < area.top || evt.y > area.bottom) {
            return;
          }
          var xScale = chart.scales.x;
          if (!xScale) return;
          var clickedIndex = xScale.getValueForPixel(evt.x);
          if (Number.isFinite(clickedIndex)) {
            var targetDay = Math.max(1, Math.min(Engine.SIM_DAYS, Math.round(clickedIndex) + 1));
            stopPlayback();
            state.currentDay = targetDay;
            renderDayDependentViews();
          }
        },
        plugins: {
          crisisAndCursor: pluginOpts,
          legend: {
            position: 'bottom',
            labels: { boxWidth: 14, font: { size: 11.5 } }
          },
          tooltip: {
            callbacks: {
              title: function (items) {
                if (!items.length) return '';
                var d = items[0].dataIndex + 1;
                var snap = state.simResult[state.activePolicy === 'FEFO' ? 'fefo' : 'fifo'].dailySnapshots[d - 1];
                return 'Gün ' + d + ' (' + snap.activeCrisisLabel + ')';
              },
              label: function (ctx) {
                if (ctx.dataset.yAxisID === 'y1') {
                  return ctx.dataset.label + ': ' + formatPct(ctx.parsed.y, 1);
                }
                return ctx.dataset.label + ': ' + formatTL(ctx.parsed.y);
              }
            }
          }
        },
        scales: {
          x: {
            ticks: { maxTicksLimit: 13, font: { size: 11 } },
            grid: { color: 'rgba(148, 163, 184, 0.14)' }
          },
          y: {
            type: 'linear',
            position: 'left',
            beginAtZero: true,
            title: { display: true, text: 'Stok Değeri (TL)', font: { size: 11, weight: 'bold' } },
            ticks: {
              callback: function (v) { return formatTL(v); },
              font: { size: 11 }
            }
          },
          y1: {
            type: 'linear',
            position: 'right',
            min: 0,
            max: 100,
            grid: { drawOnChartArea: false },
            title: { display: true, text: '7G V Servis (%)', font: { size: 11, weight: 'bold' } },
            ticks: {
              callback: function (v) { return '%' + v; },
              font: { size: 11 }
            }
          }
        }
      }
    });
  }

  function updateTimeSeriesCursor() {
    if (!state.charts.timeSeries) return;
    state.charts.timeSeries.options.plugins.crisisAndCursor.currentDay = state.currentDay;
    state.charts.timeSeries.update('none');
  }

  /**
   * Grafik 2: ABC-VED Hücre Bazlı Ortalama Bağlı Sermaye & Servis Düzeyi
   */
  function renderCellCapitalChart(cellBundle) {
    if (typeof global.Chart === 'undefined') {
      showChartFallback(dom.chartCellCapital);
      return;
    }

    var list = cellBundle.list;
    var labels = list.map(function (c) { return c.cell; });
    var capitalData = list.map(function (c) { return c.avgTiedUpCapital; });
    var serviceData = list.map(function (c) { return round2(c.serviceLevel); });
    var barColors = list.map(function (c) {
      if (c.cell === 'CV') return '#0f766e';
      if (c.cell === 'AD') return '#d97706';
      if (c.managementCategory === 'I') return '#2563eb';
      if (c.managementCategory === 'II') return '#64748b';
      return '#94a3b8';
    });

    var cvCell = cellBundle.byCell.CV;
    var adCell = cellBundle.byCell.AD;
    dom.cellChartFootnote.innerHTML =
      '<strong>CV (Ucuz/Hayati):</strong> ' + formatTL(cvCell.avgTiedUpCapital) + ' sermaye · ' + formatPct(cvCell.serviceLevel, 1) + ' servis' +
      ' &nbsp;|&nbsp; <strong>AD (Pahalı/İkame):</strong> ' + formatTL(adCell.avgTiedUpCapital) + ' sermaye · ' + formatPct(adCell.serviceLevel, 1) + ' servis';

    if (state.charts.cellCapital) {
      var ch = state.charts.cellCapital;
      ch.data.labels = labels;
      ch.data.datasets[0].data = capitalData;
      ch.data.datasets[0].backgroundColor = barColors;
      ch.data.datasets[1].data = serviceData;
      ch.update('none');
      return;
    }

    state.charts.cellCapital = new global.Chart(dom.chartCellCapital.getContext('2d'), {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            type: 'bar',
            label: 'Ort. Bağlı Sermaye (TL)',
            data: capitalData,
            yAxisID: 'y',
            backgroundColor: barColors,
            borderRadius: 4
          },
          {
            type: 'line',
            label: 'Hücre Servis Düzeyi (%)',
            data: serviceData,
            yAxisID: 'y1',
            borderColor: '#0f172a',
            backgroundColor: '#0f172a',
            borderWidth: 2,
            pointRadius: 3.5,
            tension: 0.15
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, font: { size: 11.5 } }
          },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                if (ctx.dataset.yAxisID === 'y1') {
                  return ctx.dataset.label + ': ' + formatPct(ctx.parsed.y, 1);
                }
                return ctx.dataset.label + ': ' + formatTL(ctx.parsed.y);
              }
            }
          }
        },
        scales: {
          x: { grid: { display: false } },
          y: {
            type: 'linear',
            position: 'left',
            beginAtZero: true,
            ticks: {
              callback: function (v) { return formatTL(v); },
              font: { size: 11 }
            }
          },
          y1: {
            type: 'linear',
            position: 'right',
            suggestedMin: 60,
            max: 100,
            grid: { drawOnChartArea: false },
            ticks: {
              callback: function (v) { return '%' + v; },
              font: { size: 11 }
            }
          }
        }
      }
    });
  }

  // --------------------------------------------------------------------------
  // 8. CANLI ÜRÜN VE PARTİ (LOT) RAF TABLOSU + AKORDEON
  // --------------------------------------------------------------------------

  function buildLotAccordionHtml(sku, lots, pos) {
    var lotRowsHtml;
    if (!lots || lots.length === 0) {
      lotRowsHtml = '<p class="empty-note">Seçili günde bu ürün için rafta aktif veya kısa miat lot bulunmuyor.</p>';
    } else {
      lotRowsHtml =
        '<table class="subtable">' +
          '<thead><tr>' +
            '<th>Lot Kodu</th>' +
            '<th class="num">Giriş Günü</th>' +
            '<th class="num">SKT Günü</th>' +
            '<th class="num">Kalan Gün</th>' +
            '<th class="num">Miktar</th>' +
            '<th>Durum</th>' +
          '</tr></thead>' +
          '<tbody>' +
            lots.map(function (lot) {
              var statusCls = lot.status === 'ACTIVE' ? 'status-active' : 'status-short';
              var statusText = lot.status === 'ACTIVE' ? 'ACTIVE' : 'SHORT_DATED';
              return (
                '<tr>' +
                  '<td><strong>' + escapeHtml(lot.lotId) + '</strong></td>' +
                  '<td class="num">Gün ' + lot.receivedDay + '</td>' +
                  '<td class="num">Gün ' + lot.expiryDay + '</td>' +
                  '<td class="num">' + lot.remainingDays + ' gün</td>' +
                  '<td class="num"><strong>' + formatNum(lot.remainingQty) + '</strong></td>' +
                  '<td><span class="status-badge ' + statusCls + '">' + statusText + '</span></td>' +
                '</tr>'
              );
            }).join('') +
          '</tbody>' +
        '</table>';
    }

    var poRowsHtml;
    if (!pos || pos.length === 0) {
      poRowsHtml = '<p class="empty-note">Seçili günde yolda açık satın alma siparişi (PO) yok.</p>';
    } else {
      poRowsHtml =
        '<table class="subtable">' +
          '<thead><tr>' +
            '<th>PO Kodu</th>' +
            '<th class="num">Sipariş Günü</th>' +
            '<th class="num">Varış Günü</th>' +
            '<th class="num">Miktar</th>' +
          '</tr></thead>' +
          '<tbody>' +
            pos.map(function (po) {
              return (
                '<tr>' +
                  '<td><strong>' + escapeHtml(po.poId) + '</strong></td>' +
                  '<td class="num">Gün ' + po.orderDay + '</td>' +
                  '<td class="num">Gün ' + po.arrivalDay + '</td>' +
                  '<td class="num"><strong>' + formatNum(po.qty) + '</strong></td>' +
                '</tr>'
              );
            }).join('') +
          '</tbody>' +
        '</table>';
    }

    var leadTimeInfo = 'Tedarik: ' + sku.leadTimeDays + 'g (σL=' + fmtDec1.format(sku.leadTimeSD) + 'g) · SS: ' + sku.safetyStock;

    return (
      '<div class="accordion-panel">' +
        '<div class="subtable-card">' +
          '<h4 class="subtable-title">' +
            '<span>Raftaki Partiler (Lotlar) — ' + escapeHtml(sku.skuId) + '</span>' +
            '<span>' + lots.length + ' lot · Raf Ömrü: ' + sku.totalShelfLife + ' gün</span>' +
          '</h4>' +
          lotRowsHtml +
        '</div>' +
        '<div class="subtable-card">' +
          '<h4 class="subtable-title">' +
            '<span>Yoldaki Siparişler (Açık PO)</span>' +
            '<span>' + leadTimeInfo + '</span>' +
          '</h4>' +
          poRowsHtml +
        '</div>' +
      '</div>'
    );
  }

  function renderSkuTable(snapshot) {
    var catalog = state.simResult.catalog;
    var rowsHtml = [];
    var visibleCount = 0;

    for (var i = 0; i < catalog.length; i++) {
      var sku = catalog[i];
      if (state.selectedCell && sku.cell !== state.selectedCell) {
        continue;
      }
      visibleCount++;

      var st = snapshot.skuStates[i];
      var isExpanded = Boolean(state.expandedSkus[sku.skuId]);

      var flags = [];
      if (sku.isColdChain) {
        flags.push('<span class="flag-badge flag-cold" title="Soğuk Zincir (2–8°C)">❄ 2–8°C</span>');
      }
      if (sku.surgeSensitive) {
        flags.push('<span class="flag-badge flag-surge" title="Salgın / Talep Şokuna Hassas">▲ Salgın</span>');
      }
      var flagsHtml = flags.length > 0
        ? '<div class="flag-stack">' + flags.join('') + '</div>'
        : '<span class="flag-std">Standart</span>';

      rowsHtml.push(
        '<tr class="sku-row' + (isExpanded ? ' is-expanded' : '') + '" data-sku-id="' + sku.skuId + '">' +
          '<td><span class="sku-chevron">▶</span> <strong>' + escapeHtml(sku.skuId) + '</strong></td>' +
          '<td>' +
            '<span class="sku-name-main">' + escapeHtml(sku.name) + '</span>' +
            '<span class="sku-name-cat">' + escapeHtml(sku.category) + ' · ' + formatTL(sku.unitCost) + '/kutu</span>' +
          '</td>' +
          '<td><span class="cell-pill">' + sku.cell + ' · Kat ' + sku.managementCategory + '</span></td>' +
          '<td>' + flagsHtml + '</td>' +
          '<td class="num"><strong>' + formatNum(st.activeOnHand) + '</strong></td>' +
          '<td class="num' + (st.shortDatedOnHand > 0 ? ' short-dated-alert' : '') + '">' + formatNum(st.shortDatedOnHand) + '</td>' +
          '<td class="num">' + formatNum(st.onOrderQty) + '</td>' +
          '<td class="num">' + formatNum(sku.reorderPoint) + ' / ' + formatNum(sku.orderUpTo) + '</td>' +
          '<td class="num">' + formatPct(st.serviceLevel, 1) + '</td>' +
          '<td class="num' + (st.totalAvoidableLoss > 0 ? ' loss-alert' : '') + '">' + formatTL(st.totalAvoidableLoss) + '</td>' +
        '</tr>'
      );

      if (isExpanded) {
        var lots = snapshot.lotSnapshots[sku.skuId] || [];
        var pos = snapshot.poSnapshots[sku.skuId] || [];
        rowsHtml.push(
          '<tr class="detail-row" data-detail-for="' + sku.skuId + '">' +
            '<td colspan="10">' + buildLotAccordionHtml(sku, lots, pos) + '</td>' +
          '</tr>'
        );
      }
    }

    dom.skuTableBody.innerHTML = rowsHtml.join('');
    dom.tableSubtitle.textContent =
      'Gün ' + snapshot.day + ' · ' + state.activePolicy + ' görünümü · ' + visibleCount +
      ' ürün listeleniyor. Satıra tıklayarak raf lotlarını ve yoldaki siparişleri açın.';
  }

  // --------------------------------------------------------------------------
  // 9. ZAMAN ÇUBUĞU OYNATMA DENETİMİ
  // --------------------------------------------------------------------------

  function stopPlayback() {
    state.isPlaying = false;
    if (state.playTimerId) {
      clearInterval(state.playTimerId);
      state.playTimerId = null;
    }
    if (dom.btnPlayPause) {
      dom.btnPlayPause.textContent = 'Oynat';
    }
  }

  function startPlayback() {
    // Gün 365'te duraklatılmış durumdayken "Oynat"a basıldığında 1. günden başlar
    if (state.currentDay >= Engine.SIM_DAYS) {
      state.currentDay = 1;
      renderDayDependentViews();
    }
    state.isPlaying = true;
    dom.btnPlayPause.textContent = 'Duraklat';

    if (state.playTimerId) {
      clearInterval(state.playTimerId);
    }

    var intervalMs = state.playSpeed === 1 ? 160 : (state.playSpeed === 5 ? 40 : 22);
    var stepDays = state.playSpeed === 15 ? 2 : 1;

    state.playTimerId = setInterval(function () {
      if (state.currentDay >= Engine.SIM_DAYS) {
        stopPlayback();
        return;
      }
      state.currentDay = Math.min(Engine.SIM_DAYS, state.currentDay + stepDays);
      renderDayDependentViews();
    }, intervalMs);
  }

  function jumpToCrisisDay() {
    var cfg = state.config;
    var targets = [];
    if (cfg.coldChainCrisisEnabled) targets.push(cfg.coldChainCrisisDay);
    if (cfg.surgeCrisisEnabled) targets.push(cfg.surgeStartDay);
    if (targets.length === 0) return;

    targets.sort(function (a, b) { return a - b; });
    var chosen = targets[0];
    for (var i = 0; i < targets.length; i++) {
      if (targets[i] > state.currentDay) {
        chosen = targets[i];
        break;
      }
    }
    stopPlayback();
    state.currentDay = chosen;
    renderDayDependentViews();
  }

  // --------------------------------------------------------------------------
  // 10. EXCEL DEPO KARNESİ (.xlsx) VE OFFLINE UTF-8 BOM CSV YEDEĞİ
  // --------------------------------------------------------------------------

  function buildExecutiveSummaryAoA(res) {
    var cfg = res.config;
    var f = res.fefo.summary;
    var i = res.fifo.summary;
    var c = res.comparison;
    var effectiveMinRemaining = res.meta && Number.isFinite(res.meta.effectiveSupplierMinRemainingDays)
      ? res.meta.effectiveSupplierMinRemainingDays
      : Engine.SUPPLIER_MIN_REMAINING_DAYS;

    var activeCrises = [];
    if (cfg.coldChainCrisisEnabled) activeCrises.push('Soğuk Zincir (Gün ' + cfg.coldChainCrisisDay + ')');
    if (cfg.surgeCrisisEnabled) {
      activeCrises.push('Salgın (Gün ' + cfg.surgeStartDay + ', ' + cfg.surgeDuration + ' gün, ' + cfg.surgeMultiplier + 'x)');
    }

    return [
      ['İlaç Lojistiği Mini-WMS Simülatörü — Yönetici Özeti'],
      ['Parametre', 'Değer'],
      ['Tohum (Seed)', cfg.seed],
      ['Isınma Periyodu', Engine.WARMUP_DAYS + ' gün (tekil krizsiz ısınma + 0. gün derin klonlama)'],
      ['Simülasyon Ufku', Engine.SIM_DAYS + ' gün'],
      ['Eczane Min. Kabul Eşiği (Gün)', cfg.pharmacyMinShelfLife],
      ['Tedarikçi Min. Kalan Raf Ömrü Tabanı (Gün)', effectiveMinRemaining],
      ['Kısa Miat Kurtarma Oranı (%)', Math.round(cfg.salvageRate * 100)],
      ['İskontolu Satış Bedeli Oranı (%)', Math.round(cfg.salvagePriceRatio * 100)],
      ['Aktif Kriz Senaryoları', activeCrises.length ? activeCrises.join(' + ') : 'Yok (Normal Yıl)'],
      ['Otomatik Doğrulama (runSelfCheck)', res.selfCheck.passed ? 'GEÇTİ (' + res.selfCheck.passedCount + '/' + res.selfCheck.totalChecks + ')' : 'UYARI'],
      [],
      ['FEFO vs. FIFO Karşılaştırma Tablosu', 'FEFO (Önerilen)', 'FIFO (Klasik)', 'Fark (FIFO - FEFO)'],
      ['Toplam Talep (Adet)', f.totalDemandUnits, i.totalDemandUnits, i.totalDemandUnits - f.totalDemandUnits],
      ['Karşılanan Adet', f.totalFulfilledUnits, i.totalFulfilledUnits, i.totalFulfilledUnits - f.totalFulfilledUnits],
      ['Genel Servis (%)', round2(f.overallServiceLevel), round2(i.overallServiceLevel), round2(i.overallServiceLevel - f.overallServiceLevel)],
      ['V Grubu Servis (%)', round2(f.vitalServiceLevel), round2(i.vitalServiceLevel), round2(i.vitalServiceLevel - f.vitalServiceLevel)],
      ['Miad İmha Zararı (TL)', round2(f.expiredLoss), round2(i.expiredLoss), round2(i.expiredLoss - f.expiredLoss)],
      ['İskonto Kaybı (TL)', round2(f.discountLoss), round2(i.discountLoss), round2(i.discountLoss - f.discountLoss)],
      ['Yıl Sonu Satılamaz Kısa Miat Riski (TL)', round2(f.endingShortDatedValue), round2(i.endingShortDatedValue), round2(i.endingShortDatedValue - f.endingShortDatedValue)],
      ['Toplam Önlenebilir Kayıp (TL)', round2(f.totalAvoidableLoss), round2(i.totalAvoidableLoss), round2(c.fefoNetAdvantage)],
      ['Kurtarılan Sermaye (TL)', round2(f.salvageRecovered), round2(i.salvageRecovered), round2(i.salvageRecovered - f.salvageRecovered)],
      ['Soğuk Zincir Zararı (TL)', round2(f.coldChainLoss), round2(i.coldChainLoss), round2(i.coldChainLoss - f.coldChainLoss)],
      ['Ortalama Bağlı Sermaye (TL)', round2(f.avgTiedUpCapital), round2(i.avgTiedUpCapital), round2(i.avgTiedUpCapital - f.avgTiedUpCapital)],
      [],
      ['FEFO Net Finansal Avantajı (TL)', round2(c.fefoNetAdvantage), '', ''],
      ['FEFO Net Finansal Avantajı (%)', round2(c.fefoAdvantagePct), '', '']
    ];
  }

  function buildSkuScorecardAoA(res) {
    // Tam 19 açık etiketli sütun
    var header = [
      'SKU Kodu',
      'Ürün Adı',
      'Terapötik Grup',
      'Birim Maliyet (TL)',
      'Soğuk Zincir (2-8°C)',
      'Salgın Hassasiyeti',
      'Raf Ömrü (Gün)',
      'Matris Hücresi',
      'Yönetim Kategorisi',
      'Emniyet Stoğu (SS)',
      'Sipariş Noktası (s)',
      'Hedef Maks. Stok (S)',
      'FEFO Servis (%)',
      'FEFO Ortalama Bağlı Sermaye (TL)',
      'FEFO Kısa Miata Düşen (Adet)',
      'FEFO Kurtarılan Sermaye (TL)',
      'FEFO Toplam Önlenebilir Kayıp (TL)',
      'FIFO Toplam Önlenebilir Kayıp (TL)',
      'FEFO Net Avantajı (FIFO - FEFO, TL)'
    ];

    var rows = [header];
    for (var i = 0; i < res.fefo.skuSummaries.length; i++) {
      var f = res.fefo.skuSummaries[i];
      var fi = res.fifo.skuSummaries[i];
      rows.push([
        f.skuId,
        f.name,
        f.category,
        f.unitCost,
        f.isColdChain ? 'Evet' : 'Hayır',
        f.surgeSensitive ? 'Evet' : 'Hayır',
        f.totalShelfLife,
        f.cell,
        'Kategori ' + f.managementCategory,
        f.safetyStock,
        f.reorderPoint,
        f.orderUpTo,
        round2(f.serviceLevel),
        round2(f.avgTiedUpCapital),
        f.shortDatedTriggeredUnits,
        round2(f.salvageRecovered),
        round2(f.totalAvoidableLoss),
        round2(fi.totalAvoidableLoss),
        round2(fi.totalAvoidableLoss - f.totalAvoidableLoss)
      ]);
    }
    return rows;
  }

  function buildDailySeriesAoA(res) {
    var header = [
      'Gün (1..365)',
      'Aktif Kriz',
      'FEFO Aktif Stok (TL)',
      'FEFO Kısa Miat Stok (TL)',
      'FEFO Kümülatif Önlenebilir Kayıp (TL)',
      'FIFO Kümülatif Önlenebilir Kayıp (TL)',
      'FEFO 7G Hareketli V Servis (%)',
      'FIFO 7G Hareketli V Servis (%)',
      'FEFO Kümülatif V Stoksuzluk (Adet)',
      'FIFO Kümülatif V Stoksuzluk (Adet)'
    ];

    var rows = [header];
    var fefoSnaps = res.fefo.dailySnapshots;
    var fifoSnaps = res.fifo.dailySnapshots;

    for (var d = 0; d < fefoSnaps.length; d++) {
      var fs = fefoSnaps[d];
      var is = fifoSnaps[d];
      rows.push([
        fs.day,
        fs.activeCrisisLabel,
        round2(fs.activeStockValue),
        round2(fs.shortDatedStockValue),
        round2(fs.totalAvoidableLoss),
        round2(is.totalAvoidableLoss),
        round2(fs.rolling7dVitalServiceLevel),
        round2(is.rolling7dVitalServiceLevel),
        fs.cumVitalStockoutUnits,
        is.cumVitalStockoutUnits
      ]);
    }
    return rows;
  }

  function formatCsvCell(val) {
    if (val === null || val === undefined) return '';
    if (typeof val === 'number') {
      // Türkçe Excel noktalı virgül CSV'de ondalık ayracı virgül kullanır
      return String(val).replace('.', ',');
    }
    var str = String(val);
    if (str.indexOf(';') !== -1 || str.indexOf('"') !== -1 || str.indexOf('\n') !== -1) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function exportCsvFallback(res) {
    var summaryRows = buildExecutiveSummaryAoA(res);
    var skuRows = buildSkuScorecardAoA(res);
    var combined = summaryRows
      .concat([[], ['ÜRÜN DEPO KARNESİ (19 SÜTUN)']])
      .concat(skuRows);

    var csvLines = combined.map(function (row) {
      return row.map(formatCsvCell).join(';');
    });

    // UTF-8 BOM + noktalı virgül (;) Türkçe Excel uyumluluğu
    var csvContent = '\uFEFF' + csvLines.join('\r\n');
    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    var filename = 'MiniWMS_Depo_Karnesi_Seed' + res.config.seed + '.csv';
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('SheetJS çevrimdışı; UTF-8 BOM Türkçe Excel CSV indirildi: ' + filename);
  }

  function exportExcelReport() {
    if (!state.simResult) return;
    var res = state.simResult;
    var filename = 'MiniWMS_Depo_Karnesi_Seed' + res.config.seed + '.xlsx';

    if (typeof global.XLSX === 'undefined') {
      exportCsvFallback(res);
      return;
    }

    try {
      var wb = global.XLSX.utils.book_new();

      var ws1 = global.XLSX.utils.aoa_to_sheet(buildExecutiveSummaryAoA(res));
      ws1['!cols'] = [{ wch: 44 }, { wch: 24 }, { wch: 22 }, { wch: 22 }];
      global.XLSX.utils.book_append_sheet(wb, ws1, 'Yonetici_Ozeti');

      var ws2 = global.XLSX.utils.aoa_to_sheet(buildSkuScorecardAoA(res));
      ws2['!cols'] = [
        { wch: 11 }, { wch: 32 }, { wch: 22 }, { wch: 18 }, { wch: 20 },
        { wch: 18 }, { wch: 15 }, { wch: 15 }, { wch: 18 }, { wch: 18 },
        { wch: 18 }, { wch: 20 }, { wch: 16 }, { wch: 28 }, { wch: 25 },
        { wch: 25 }, { wch: 30 }, { wch: 30 }, { wch: 32 }
      ];
      global.XLSX.utils.book_append_sheet(wb, ws2, 'Urun_Depo_Karnesi');

      var ws3 = global.XLSX.utils.aoa_to_sheet(buildDailySeriesAoA(res));
      ws3['!cols'] = [
        { wch: 14 }, { wch: 22 }, { wch: 22 }, { wch: 24 }, { wch: 32 },
        { wch: 32 }, { wch: 28 }, { wch: 28 }, { wch: 30 }, { wch: 30 }
      ];
      global.XLSX.utils.book_append_sheet(wb, ws3, 'Gunluk_Zaman_Serisi');

      global.XLSX.writeFile(wb, filename);
      showToast('3 sayfalı Excel Depo Karnesi indirildi: ' + filename);
    } catch (err) {
      console.error('XLSX dışa aktarma hatası, CSV yedeğine geçiliyor:', err);
      exportCsvFallback(res);
    }
  }

  // --------------------------------------------------------------------------
  // 11. OLAY DİNLEYİCİLERİ (EVENT BINDINGS)
  // --------------------------------------------------------------------------

  function applyConfigUpdate(patch) {
    state.config = Engine.normalizeConfig(Object.assign({}, state.config, patch));
    syncControlsFromConfig();
    runAndRenderAll();
  }

  function bindEvents() {
    // Mobil parametre çekmecesi
    dom.btnToggleDrawer.addEventListener('click', function () {
      var isOpen = dom.controlPanel.classList.toggle('is-open');
      dom.btnToggleDrawer.setAttribute('aria-expanded', String(isOpen));
    });
    dom.btnCloseDrawer.addEventListener('click', function () {
      dom.controlPanel.classList.remove('is-open');
      dom.btnToggleDrawer.setAttribute('aria-expanded', 'false');
    });

    // Aktif raf politikası seçimi (FEFO / FIFO)
    dom.btnPolicyFefo.addEventListener('click', function () {
      if (state.activePolicy === 'FEFO') return;
      state.activePolicy = 'FEFO';
      syncPolicyButtons();
      renderTimeSeriesChart();
      renderDayDependentViews({ skipTimeSeriesCursor: true });
    });
    dom.btnPolicyFifo.addEventListener('click', function () {
      if (state.activePolicy === 'FIFO') return;
      state.activePolicy = 'FIFO';
      syncPolicyButtons();
      renderTimeSeriesChart();
      renderDayDependentViews({ skipTimeSeriesCursor: true });
    });

    // Hazır senaryo butonları (Oynatmayı durdurur ve Gün 365'te duraklatılmış açar)
    dom.presetButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var presetId = btn.getAttribute('data-preset');
        var preset = Engine.PRESETS[presetId];
        if (!preset) return;
        stopPlayback();
        state.currentDay = Engine.SIM_DAYS;
        applyConfigUpdate(preset.overrides);
        showToast('Senaryo uygulandı (Gün 365): ' + preset.label);
      });
    });

    // Eczane kabul eşiği ve kurtarma parametreleri
    dom.inputPharmacyThreshold.addEventListener('input', function () {
      applyConfigUpdate({ pharmacyMinShelfLife: Number(dom.inputPharmacyThreshold.value) });
    });
    dom.inputSalvageRate.addEventListener('input', function () {
      applyConfigUpdate({ salvageRate: Number(dom.inputSalvageRate.value) / 100 });
    });
    dom.inputSalvagePriceRatio.addEventListener('input', function () {
      applyConfigUpdate({ salvagePriceRatio: Number(dom.inputSalvagePriceRatio.value) / 100 });
    });

    // Soğuk zincir kontrolleri
    dom.chkColdChain.addEventListener('change', function () {
      applyConfigUpdate({ coldChainCrisisEnabled: dom.chkColdChain.checked });
    });
    dom.inputColdChainDay.addEventListener('input', function () {
      applyConfigUpdate({ coldChainCrisisDay: Number(dom.inputColdChainDay.value) });
    });

    // Salgın / Talep şoku kontrolleri
    dom.chkSurge.addEventListener('change', function () {
      applyConfigUpdate({ surgeCrisisEnabled: dom.chkSurge.checked });
    });
    dom.inputSurgeStart.addEventListener('input', function () {
      applyConfigUpdate({ surgeStartDay: Number(dom.inputSurgeStart.value) });
    });
    dom.inputSurgeDuration.addEventListener('input', function () {
      applyConfigUpdate({ surgeDuration: Number(dom.inputSurgeDuration.value) });
    });
    dom.inputSurgeMultiplier.addEventListener('input', function () {
      applyConfigUpdate({ surgeMultiplier: Number(dom.inputSurgeMultiplier.value) });
    });

    // Seed ve sıfırlama
    dom.inputSeed.addEventListener('change', function () {
      applyConfigUpdate({ seed: Number(dom.inputSeed.value) });
    });
    dom.btnNewSeed.addEventListener('click', function () {
      var nextSeed = Math.floor(Math.random() * 900000) + 1000;
      applyConfigUpdate({ seed: nextSeed });
      showToast('Yeni deterministik senaryo üretildi (Seed: ' + state.config.seed + ')');
    });
    dom.btnResetDefaults.addEventListener('click', function () {
      stopPlayback();
      state.selectedCell = null;
      state.currentDay = Engine.SIM_DAYS;
      state.config = Object.assign({}, Engine.DEFAULT_CONFIG);
      syncControlsFromConfig();
      runAndRenderAll();
      showToast('Tüm parametreler varsayılan değerlere sıfırlandı.');
    });

    // Zaman çubuğu ve oynatıcı
    dom.inputDaySlider.addEventListener('input', function () {
      stopPlayback();
      state.currentDay = Number(dom.inputDaySlider.value);
      renderDayDependentViews();
    });

    dom.btnPlayPause.addEventListener('click', function () {
      if (state.isPlaying) {
        stopPlayback();
      } else {
        startPlayback();
      }
    });

    dom.speedButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.playSpeed = Number(btn.getAttribute('data-speed')) || 1;
        dom.speedButtons.forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        if (state.isPlaying) {
          startPlayback();
        }
      });
    });

    dom.btnJumpCrisis.addEventListener('click', jumpToCrisisDay);

    // 3×3 Matris hücre filtreleme (Event Delegation)
    dom.abcVedMatrix.addEventListener('click', function (evt) {
      var cellBtn = evt.target.closest('.matrix-cell');
      if (!cellBtn) return;
      var code = cellBtn.getAttribute('data-cell');
      state.selectedCell = (state.selectedCell === code) ? null : code;
      renderDayDependentViews();
    });

    dom.btnClearMatrixFilter.addEventListener('click', function () {
      state.selectedCell = null;
      renderDayDependentViews();
    });

    // Ürün tablosu akordeon açma/kapama (Event Delegation)
    dom.skuTableBody.addEventListener('click', function (evt) {
      var row = evt.target.closest('tr.sku-row');
      if (!row) return;
      var skuId = row.getAttribute('data-sku-id');
      if (!skuId) return;
      if (state.expandedSkus[skuId]) {
        delete state.expandedSkus[skuId];
      } else {
        state.expandedSkus[skuId] = true;
      }
      var dayView = Engine.getDayView(state.simResult, state.currentDay);
      var snap = state.activePolicy === 'FEFO' ? dayView.fefo.snapshot : dayView.fifo.snapshot;
      renderSkuTable(snap);
    });

    dom.btnCollapseAll.addEventListener('click', function () {
      state.expandedSkus = {};
      var dayView = Engine.getDayView(state.simResult, state.currentDay);
      var snap = state.activePolicy === 'FEFO' ? dayView.fefo.snapshot : dayView.fifo.snapshot;
      renderSkuTable(snap);
    });

    // Metodoloji modalı
    dom.btnOpenMethodology.addEventListener('click', function () {
      dom.methodologyModal.hidden = false;
    });
    dom.btnCloseMethodology.addEventListener('click', function () {
      dom.methodologyModal.hidden = true;
    });
    dom.methodologyModal.addEventListener('click', function (evt) {
      if (evt.target === dom.methodologyModal) {
        dom.methodologyModal.hidden = true;
      }
    });
    document.addEventListener('keydown', function (evt) {
      if (evt.key === 'Escape' && !dom.methodologyModal.hidden) {
        dom.methodologyModal.hidden = true;
      }
    });

    // Excel / CSV dışa aktarma
    dom.btnExportExcel.addEventListener('click', exportExcelReport);
  }

  // --------------------------------------------------------------------------
  // 12. BAŞLATMA (BOOTSTRAP — GÜN 365 DURAKLATILMIŞ)
  // --------------------------------------------------------------------------

  function init() {
    cacheDom();
    stopPlayback();
    state.currentDay = Engine.SIM_DAYS;
    syncControlsFromConfig();
    syncPolicyButtons();
    bindEvents();
    runAndRenderAll();

    // İlk yüklemede konsola denetim raporunu temizce bas
    Engine.runSelfCheck(state.simResult, { silent: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);