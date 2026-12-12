(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  /* ---------- Kategori verileri ---------- */
  const COLORS = [
    { id: 'seffaf', ad: 'Şeffaf', hex: '#C3E8F8', rgb: [195, 232, 248], a: 0.24 },
    { id: 'fume', ad: 'Füme', hex: '#262B34', rgb: [38, 43, 52], a: 0.56 },
    { id: 'bronz', ad: 'Bronz', hex: '#916034', rgb: [145, 96, 52], a: 0.48 },
    { id: 'yesil', ad: 'Yeşil', hex: '#267658', rgb: [38, 118, 88], a: 0.46 }
  ];
  const CATS = {
    balkon: { ad: 'Cam Balkon & Alüminyum', tipAd: 'Profil Tipi',
      tipler: ['Çerçevesiz Katlanır Cam Balkon', 'Isıcamlı Sürme Sistem', 'Alüminyum Profilli Sürme', 'Motorlu Giyotin'], en: 300, boy: 220 },
    ayna: { ad: 'Dekoratif Ayna', tipAd: 'İşlem Tipi',
      tipler: ['Düz Kesim', 'Fasetli (Pahlı) Kenar', 'Ledli Işıklı Ayna', 'Çerçeveli Ayna'], en: 80, boy: 160 },
    masa: { ad: 'Masa & Sehpa Camı', tipAd: 'İşlem Tipi',
      tipler: ['Temperli 8 mm - Düz Kenar', 'Temperli 10 mm - Pahlı Kenar', 'Temperli 12 mm - Yuvarlak Köşe', 'Sehpa Camı 6 mm'], en: 120, boy: 80 },
    vitrin: { ad: 'Mağaza Vitrini & Kapı', tipAd: 'Profil Tipi',
      tipler: ['Temperli Vitrin Camı', 'Otomatik Sürme Kapı', 'Menteşeli Temperli Cam Kapı', 'Alüminyum Çerçeveli Vitrin'], en: 200, boy: 250 }
  };

  /* ---------- Durum ---------- */
  const S = {
    step: 1,
    cat: null,
    color: COLORS[0],
    hasImage: false,
    hasPaint: false,
    brush: 30,
    opacity: 0.5,
    tool: 'brush', // 'brush' | 'rect' | 'poly' | 'eraser'
    sel: {},
    catalogs: [],
    selectedCatalog: null,
    modalFilter: 'all'
  };
  let img = null;
  const MAX_W = 1280, MAX_UNDO = 25;
  const view = $('paintCanvas'), vctx = view.getContext('2d');
  const mask = document.createElement('canvas'), mctx = mask.getContext('2d', { willReadFrequently: true });
  let undoStack = [], drawing = false, last = null, rectStart = null, rectCurrent = null, polyPoints = [];

  /* ---------- Adım gezintisi ---------- */
  function go(n) {
    S.step = n;
    document.querySelectorAll('.step').forEach((el, i) => el.classList.toggle('on', i + 1 === n));
    document.querySelectorAll('#stepper li').forEach((li) => {
      const k = +li.dataset.s;
      li.classList.toggle('on', k === n);
      li.classList.toggle('done', k < n);
    });
    $('backBtn').hidden = n === 1;
    $('nextBtn').hidden = n === 4;
    $('nextBtn').textContent = n === 3 ? 'Tasarımı Oluştur →' : 'Devam →';
    if (n === 3) renderStep3Catalogs();
    updateNext();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function updateNext() {
    const ok = (S.step === 1 && S.cat) || (S.step === 2 && S.hasImage && S.hasPaint) || (S.step === 3 && dimsOk());
    $('nextBtn').disabled = !ok;
  }
  const dimsOk = () => +$('widthCm').value >= 10 && +$('heightCm').value >= 10;

  $('nextBtn').addEventListener('click', () => {
    if (S.step === 3) return generate();
    go(S.step + 1);
  });
  $('backBtn').addEventListener('click', () => go(S.step - 1));
  $('editBtn').addEventListener('click', () => go(2));

  /* ---------- Adım 1: Kategori ---------- */
  function selectCategory(catId) {
    if (!CATS[catId]) return;
    S.cat = catId;
    document.querySelectorAll('#catCards .card').forEach((x) => x.classList.toggle('sel', x.dataset.cat === catId));
    buildStep3();
    updateNext();
  }

  document.querySelectorAll('#catCards .card').forEach((c) => {
    c.addEventListener('click', () => selectCategory(c.dataset.cat));
  });

  function applyCatalogDefaultsToStep3(item) {
    if (!item) return;
    if (item.sistem && S.sel.sistem !== undefined) {
      S.sel.sistem = item.sistem;
    }
    if (item.renk && S.sel.renk !== undefined) {
      S.sel.renk = item.renk;
    }
    document.querySelectorAll('#optionGroups .opts').forEach((grpEl) => {
      const gKey = grpEl.dataset.g;
      grpEl.querySelectorAll('.opt').forEach((btn) => {
        btn.classList.toggle('sel', btn.dataset.id === S.sel[gKey]);
      });
    });
    updateEstimate();
  }

  /* ---------- Adım 3: Dinamik form & Ön ayarlar ---------- */
  function buildStep3() {
    const c = CATS[S.cat], m = REYHANI_MODULES[S.cat];
    $('catLabel').textContent = 'Seçilen kategori: ' + c.ad;
    $('widthCm').value = c.en;
    $('heightCm').value = c.boy;
    S.sel = {};

    $('optionGroups').innerHTML = m.groups.map((g) => {
      S.sel[g.key] = g.options[0].id;
      return '<fieldset><legend>' + g.ad + '</legend><div class="opts" data-g="' + g.key + '">' +
        g.options.map((o, i) => {
          const colObj = o.tint ? COLORS.find((x) => x.id === o.tint) : null;
          const dot = colObj ? '<i class="opt-dot" style="background:' + colObj.hex + '"></i>' : '';
          return '<button type="button" class="opt' + (i === 0 ? ' sel' : '') + '" data-id="' + o.id + '">' + dot + '<span>' + o.ad + '</span></button>';
        }).join('') +
        '</div></fieldset>';
    }).join('');

    document.querySelectorAll('#optionGroups .opt').forEach((b) => b.addEventListener('click', () => {
      S.sel[b.parentElement.dataset.g] = b.dataset.id;
      b.parentElement.querySelectorAll('.opt').forEach((x) => x.classList.toggle('sel', x === b));
      updateEstimate();
    }));

    const presetsEl = $('dimPresets');
    if (presetsEl && m.presets) {
      presetsEl.innerHTML = m.presets.map((p) =>
        '<button type="button" class="preset-btn" data-en="' + p.en + '" data-boy="' + p.boy + '">' + p.label + '</button>'
      ).join('');
      presetsEl.querySelectorAll('.preset-btn').forEach((btn) => btn.addEventListener('click', () => {
        $('widthCm').value = btn.dataset.en;
        $('heightCm').value = btn.dataset.boy;
        areaHint();
        updateNext();
      }));
    }

    if (S.selectedCatalog && S.selectedCatalog.cat === S.cat) {
      applyCatalogDefaultsToStep3(S.selectedCatalog);
    }
    renderStep3Catalogs();
    areaHint();
  }

  function updateEstimate() {
    if (!S.cat) return;
    const e = S.est = calculateEstimate(S.cat, +$('widthCm').value, +$('heightCm').value, S.sel);
    $('estimateBox').textContent = e.ok ? e.text : 'Ölçüleri girdiğinizde tahmini bütçe hesaplanır.';
    if (e.ok && e.tint) S.color = COLORS.find((k) => k.id === e.tint) || S.color;
  }
  function areaHint() {
    const w = +$('widthCm').value, h = +$('heightCm').value;
    $('areaHint').innerHTML = w > 0 && h > 0
      ? 'Toplam alan: <b>' + (Math.round(w * h) / 10000).toFixed(2).replace('.', ',') + ' m²</b>'
      : 'Ölçüleri girdiğinizde alan hesaplanır.';
    updateEstimate();
  }
  ['widthCm', 'heightCm'].forEach((id) => $(id).addEventListener('input', () => { areaHint(); updateNext(); }));

  /* ---------- Katalog Vitrini, Seçimi & Toplu Yükleme ---------- */
  function builtinThumbSvg(item) {
    const accent = item.accent || '#2B3138';
    const glass = item.glass || 'rgba(92,200,242,0.35)';
    return '<div class="cat-thumb-svg" style="background:linear-gradient(160deg,#0E1A2E,#070D18)">' +
      '<svg width="100%" height="100%" viewBox="0 0 240 110" fill="none">' +
      '<rect x="18" y="12" width="204" height="86" rx="4" fill="' + glass + '" stroke="' + accent + '" stroke-width="6"/>' +
      '<line x1="68" y1="14" x2="68" y2="96" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>' +
      '<line x1="120" y1="14" x2="120" y2="96" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>' +
      '<line x1="172" y1="14" x2="172" y2="96" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>' +
      '<path d="M35 20 L60 90 M135 20 L160 90" stroke="rgba(255,255,255,0.18)" stroke-width="10"/>' +
      '</svg></div>';
  }

  function renderThumbHtml(item) {
    return item.imageDataUrl
      ? '<img src="' + item.imageDataUrl + '" alt="' + item.title + '">'
      : builtinThumbSvg(item);
  }

  async function refreshCatalogs() {
    if (typeof StudioService === 'undefined' || !StudioService.getAllCatalogs) return;
    S.catalogs = await StudioService.getAllCatalogs();
    $('catalogCountBadge').textContent = S.catalogs.length;
    renderHomeCatalogs();
    renderModalCatalogs();
    renderStep3Catalogs();
  }

  function renderHomeCatalogs() {
    const grid = $('homeCatalogGrid');
    if (!grid) return;
    grid.innerHTML = S.catalogs.slice(0, 6).map((item) => {
      const sel = S.selectedCatalog && S.selectedCatalog.id === item.id;
      const badge = item.builtin ? 'Hazır Seri' : 'Yüklenen Çalışma';
      return '<article class="catalog-card' + (sel ? ' sel' : '') + '">' +
        '<div class="cat-thumb">' + renderThumbHtml(item) + '<span class="cat-badge">' + badge + '</span></div>' +
        '<div class="cat-body">' +
        '<b>' + item.title + '</b>' +
        '<small>' + item.spec + '</small>' +
        '<div class="cat-actions">' +
        '<button class="btn ' + (sel ? 'primary' : 'ghost') + ' sm use-cat-home" data-id="' + item.id + '" type="button">' +
        (sel ? '✓ Seçili Tasarım' : 'Bu Çalışmayla Başla') + '</button>' +
        '</div></div></article>';
    }).join('');

    grid.querySelectorAll('.use-cat-home').forEach((btn) => btn.addEventListener('click', () => {
      const item = S.catalogs.find((x) => x.id === btn.dataset.id);
      if (!item) return;
      S.selectedCatalog = item;
      selectCategory(item.cat || 'balkon');
      renderHomeCatalogs();
      toast('"' + item.title + '" referans olarak seçildi.');
      go(2);
    }));
  }

  function renderStep3Catalogs() {
    const strip = $('step3CatalogList');
    if (!strip) return;
    const list = S.catalogs.filter((x) => !S.cat || x.cat === S.cat);
    const items = list.length ? list : S.catalogs;

    strip.innerHTML = '<button type="button" class="ref-chip' + (!S.selectedCatalog ? ' sel' : '') + '" data-id="">' +
      '<div class="ref-chip-img"><span style="font-size:.75rem;color:var(--muted)">Otomatik</span></div>' +
      '<b>Standart Sistem Seçimi</b></button>' +
      items.map((item) => {
        const sel = S.selectedCatalog && S.selectedCatalog.id === item.id;
        return '<button type="button" class="ref-chip' + (sel ? ' sel' : '') + '" data-id="' + item.id + '">' +
          '<div class="ref-chip-img">' + renderThumbHtml(item) + '</div>' +
          '<b>' + item.title + '</b></button>';
      }).join('');

    strip.querySelectorAll('.ref-chip').forEach((chip) => chip.addEventListener('click', () => {
      S.selectedCatalog = chip.dataset.id ? (S.catalogs.find((x) => x.id === chip.dataset.id) || null) : null;
      if (S.selectedCatalog) applyCatalogDefaultsToStep3(S.selectedCatalog);
      renderStep3Catalogs();
      renderHomeCatalogs();
    }));
  }

  function renderModalCatalogs() {
    const grid = $('catalogModalGrid');
    if (!grid) return;
    const list = S.modalFilter === 'all' ? S.catalogs : S.catalogs.filter((x) => x.cat === S.modalFilter);
    if (!list.length) {
      grid.innerHTML = '<p style="color:var(--muted);font-size:.9rem">Bu kategoride henüz yüklenmiş katalog yok.</p>';
      return;
    }
    grid.innerHTML = list.map((item) => {
      const sel = S.selectedCatalog && S.selectedCatalog.id === item.id;
      const badge = item.builtin ? 'Hazır Seri' : 'Özel Katalog';
      return '<article class="catalog-card' + (sel ? ' sel' : '') + '">' +
        '<div class="cat-thumb">' + renderThumbHtml(item) + '<span class="cat-badge">' + badge + '</span></div>' +
        '<div class="cat-body">' +
        '<b>' + item.title + '</b>' +
        '<small>' + item.spec + '</small>' +
        '<div class="cat-actions">' +
        '<button class="btn ' + (sel ? 'primary' : 'ghost') + ' sm pick-cat" data-id="' + item.id + '" type="button">' +
        (sel ? '✓ Seçili' : 'Tasarım için Seç') + '</button>' +
        (!item.builtin ? '<button class="btn danger sm del-cat" data-id="' + item.id + '" type="button">Sil</button>' : '') +
        '</div></div></article>';
    }).join('');

    grid.querySelectorAll('.pick-cat').forEach((btn) => btn.addEventListener('click', () => {
      const item = S.catalogs.find((x) => x.id === btn.dataset.id);
      if (!item) return;
      S.selectedCatalog = item;
      if (!S.cat) selectCategory(item.cat || 'balkon');
      else applyCatalogDefaultsToStep3(item);
      closeCatalogModal();
      renderHomeCatalogs();
      renderStep3Catalogs();
      toast('Referans seçildi: ' + item.title);
    }));

    grid.querySelectorAll('.del-cat').forEach((btn) => btn.addEventListener('click', async () => {
      await StudioService.deleteCatalogItem(btn.dataset.id);
      if (S.selectedCatalog && S.selectedCatalog.id === btn.dataset.id) S.selectedCatalog = null;
      await refreshCatalogs();
      toast('Katalog çalışması silindi.');
    }));
  }

  function openCatalogModal() { $('catalogModal').hidden = false; renderModalCatalogs(); }
  function closeCatalogModal() { $('catalogModal').hidden = true; }
  $('openCatalogBtn').addEventListener('click', openCatalogModal);
  $('openCatalogFromStep1').addEventListener('click', openCatalogModal);
  $('closeCatalogBtn').addEventListener('click', closeCatalogModal);
  $('catalogBackdrop').addEventListener('click', closeCatalogModal);

  document.querySelectorAll('.cat-filter').forEach((b) => b.addEventListener('click', () => {
    S.modalFilter = b.dataset.f;
    document.querySelectorAll('.cat-filter').forEach((x) => x.classList.toggle('sel', x === b));
    renderModalCatalogs();
  }));

  let pendingCatFiles = [];
  $('catFileInput').addEventListener('change', (e) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    pendingCatFiles = files;
    const url = URL.createObjectURL(files[0]);
    $('catPreviewImg').src = url;
    $('catPreviewImg').hidden = false;
    if (files.length > 1) {
      $('catFileLabel').hidden = false;
      $('catFileLabel').innerHTML = '<b>' + files.length + ' fotoğraf seçildi</b>';
    } else {
      $('catFileLabel').hidden = true;
    }
  });

  $('catUploadForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pendingCatFiles.length) { toast('Lütfen en az bir katalog/çalışma fotoğrafı seçin.'); return; }
    $('catSaveBtn').disabled = true;
    try {
      const baseTitle = $('catTitleInput').value.trim();
      let lastAdded = null;
      for (let idx = 0; idx < pendingCatFiles.length; idx++) {
        const f = pendingCatFiles[idx];
        const title = pendingCatFiles.length > 1 ? (baseTitle + ' #' + (idx + 1)) : baseTitle;
        lastAdded = await StudioService.addCatalogItem({
          file: f,
          title,
          cat: $('catCategorySelect').value,
          sistem: $('catSistemSelect').value,
          spec: $('catSpecInput').value,
          promptDesc: $('catPromptInput').value
        });
      }
      S.selectedCatalog = lastAdded;
      pendingCatFiles = [];
      $('catUploadForm').reset();
      $('catPreviewImg').hidden = true;
      $('catFileLabel').hidden = false;
      $('catFileLabel').innerHTML = '<b>Fotoğraf(lar) Seç</b><br>Alüminyum Cam Balkon vb. (Çoklu seçim yapabilirsiniz)';
      await refreshCatalogs();
      toast('Katalog eklendi ve aktif referans olarak seçildi!');
    } catch (err) {
      toast('Kayıt hatası: ' + err.message);
    } finally {
      $('catSaveBtn').disabled = false;
    }
  });

  /* JSON Katalog Dışa / İçe Aktar */
  $('exportCatalogBtn').addEventListener('click', async () => {
    const json = await StudioService.exportCatalogsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'catalog-data.json';
    a.click();
    toast('catalog-data.json indirildi.');
  });

  $('importCatalogInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const txt = await f.text();
      const cnt = await StudioService.importCatalogsJson(txt);
      await refreshCatalogs();
      toast(cnt + ' katalog çalışması içe aktarıldı.');
    } catch (err) {
      toast('JSON içe aktarma hatası: ' + err.message);
    }
    e.target.value = '';
  });

  /* Adım 3 içinde hızlı özel referans yükleme */
  $('quickRefInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f || !f.type.startsWith('image/')) return;
    try {
      const added = await StudioService.addCatalogItem({
        file: f,
        title: f.name.replace(/\.[^.]+$/, '') || 'Özel Referans',
        cat: S.cat || 'balkon',
        spec: 'Hızlı yüklenen referans çalışma',
        promptDesc: 'Custom uploaded aluminum and glass installation reference'
      });
      S.selectedCatalog = added;
      await refreshCatalogs();
      toast('Özel referans fotoğrafı eklendi.');
    } catch (err) {
      toast('Referans yüklenemedi.');
    }
  });

  /* ---------- Kayıtlı Teklifler Modalı ---------- */
  function refreshQuotesBadge() {
    if (typeof getSavedQuotes !== 'function') return;
    $('quotesCountBadge').textContent = getSavedQuotes().length;
  }
  function openQuotesModal() {
    const body = $('quotesModalBody');
    const list = (typeof getSavedQuotes === 'function') ? getSavedQuotes() : [];
    body.innerHTML = list.length ? list.map((q) => {
      const d = new Date(q.tarih).toLocaleString('tr-TR');
      return '<div class="quote-item"><div class="quote-item-head"><b>' + q.musteri.ad + ' (' + q.musteri.tel + ')</b><span>' + d + '</span></div>' +
        '<small>' + q.teklif.modulAd + ' • ' + q.teklif.en + '×' + q.teklif.boy + ' cm (' + fmtM2(q.teklif.netM2) + ' m²)</small>' +
        '<b style="color:var(--glass);font-size:.88rem">' + q.teklif.text + '</b></div>';
    }).join('') : '<p style="color:var(--muted)">Henüz kaydedilmiş teklif bulunmuyor.</p>';
    $('quotesModal').hidden = false;
  }
  $('openQuotesBtn').addEventListener('click', openQuotesModal);
  $('closeQuotesBtn').addEventListener('click', () => { $('quotesModal').hidden = true; });
  $('quotesBackdrop').addEventListener('click', () => { $('quotesModal').hidden = true; });

  /* ---------- Adım 2: Fotoğraf yükleme & Örnek Balkon ---------- */
  const box = $('uploadBox');
  $('fileInput').addEventListener('change', (e) => loadFile(e.target.files[0]));
  $('changePhoto').addEventListener('click', () => { $('stage').hidden = $('tools').hidden = true; box.hidden = false; $('fileInput').value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.remove('drag'); }));
  box.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

  function setLoadedImage(im) {
    img = im;
    const k = Math.min(1, MAX_W / im.naturalWidth);
    const w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
    view.width = mask.width = w; view.height = mask.height = h;
    mctx.clearRect(0, 0, w, h);
    undoStack = []; polyPoints = []; $('polyFinishBtn').hidden = true;
    S.hasPaint = false; S.hasImage = true;
    box.hidden = true; $('stage').hidden = $('tools').hidden = false;
    render(); syncButtons(); updateCoverage(); updateNext();
  }

  function loadFile(file) {
    if (!file || !file.type.startsWith('image/')) return toast('Lütfen bir fotoğraf dosyası seçin.');
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); setLoadedImage(im); };
    im.onerror = () => toast('Fotoğraf açılamadı. Başka bir dosya deneyin.');
    im.src = url;
  }

  /* Örnek Balkon Fotoğrafı Üreticisi */
  $('loadSampleBtn').addEventListener('click', () => {
    const c = document.createElement('canvas');
    c.width = 960; c.height = 640;
    const ctx = c.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 420);
    sky.addColorStop(0, '#5B9BD5'); sky.addColorStop(1, '#CFE5F7');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, 960, 640);
    ctx.fillStyle = '#9BB2C9';
    ctx.fillRect(60, 220, 140, 220); ctx.fillRect(240, 180, 180, 260);
    ctx.fillRect(520, 210, 160, 230); ctx.fillRect(720, 170, 170, 270);
    ctx.fillStyle = '#D8D4CC';
    ctx.fillRect(0, 0, 960, 75); ctx.fillRect(0, 0, 85, 640); ctx.fillRect(875, 0, 85, 640);
    ctx.fillStyle = '#C7C1B7';
    ctx.fillRect(85, 420, 790, 220);
    ctx.fillStyle = '#4A5568';
    ctx.fillRect(85, 405, 790, 16);
    const im = new Image();
    im.onload = () => setLoadedImage(im);
    im.src = c.toDataURL('image/jpeg', 0.92);
  });

  /* ---------- Çizim Araçları (Fırça, Dikdörtgen, Çokgen, Silgi) ---------- */
  document.querySelectorAll('.tool-modes .mode-btn').forEach((b) => {
    b.addEventListener('click', () => {
      S.tool = b.dataset.tool;
      polyPoints = [];
      $('polyFinishBtn').hidden = true;
      document.querySelectorAll('.tool-modes .mode-btn').forEach((x) => x.classList.toggle('sel', x === b));
      if (S.tool === 'poly') toast('Balkonun 4 köşesine sırayla tıklayın, sonra "Çokgeni Doldur"a basın.');
      render();
    });
  });

  function commitPolygon() {
    if (polyPoints.length < 3) return;
    undoStack.push(mctx.getImageData(0, 0, mask.width, mask.height));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    mctx.save();
    mctx.globalCompositeOperation = 'source-over';
    mctx.fillStyle = '#1E90FF';
    mctx.beginPath();
    mctx.moveTo(polyPoints[0].x, polyPoints[0].y);
    for (let i = 1; i < polyPoints.length; i++) mctx.lineTo(polyPoints[i].x, polyPoints[i].y);
    mctx.closePath();
    mctx.fill();
    mctx.restore();
    polyPoints = [];
    $('polyFinishBtn').hidden = true;
    S.hasPaint = hasPixels();
    render(); syncButtons(); updateCoverage(); updateNext();
  }
  $('polyFinishBtn').addEventListener('click', commitPolygon);

  function render() {
    vctx.clearRect(0, 0, view.width, view.height);
    vctx.drawImage(img, 0, 0, view.width, view.height);
    vctx.globalAlpha = S.opacity;
    vctx.drawImage(mask, 0, 0);
    vctx.globalAlpha = 1;

    if (S.tool === 'rect' && rectStart && rectCurrent) {
      const rx = Math.min(rectStart.x, rectCurrent.x);
      const ry = Math.min(rectStart.y, rectCurrent.y);
      const rw = Math.abs(rectCurrent.x - rectStart.x);
      const rh = Math.abs(rectCurrent.y - rectStart.y);
      vctx.save();
      vctx.fillStyle = 'rgba(30, 144, 255, 0.35)';
      vctx.strokeStyle = '#5CC8F2';
      vctx.lineWidth = 3;
      vctx.setLineDash([8, 5]);
      vctx.fillRect(rx, ry, rw, rh);
      vctx.strokeRect(rx, ry, rw, rh);
      vctx.restore();
    }

    if (S.tool === 'poly' && polyPoints.length) {
      vctx.save();
      vctx.strokeStyle = '#5CC8F2';
      vctx.fillStyle = 'rgba(30, 144, 255, 0.28)';
      vctx.lineWidth = 3;
      vctx.beginPath();
      vctx.moveTo(polyPoints[0].x, polyPoints[0].y);
      for (let i = 1; i < polyPoints.length; i++) vctx.lineTo(polyPoints[i].x, polyPoints[i].y);
      if (polyPoints.length >= 3) {
        vctx.closePath();
        vctx.fill();
      }
      vctx.stroke();
      polyPoints.forEach((pt, idx) => {
        vctx.fillStyle = idx === 0 ? '#34D399' : '#FFFFFF';
        vctx.beginPath(); vctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2); vctx.fill();
      });
      vctx.restore();
    }
  }

  function pos(e) {
    const r = view.getBoundingClientRect();
    return { x: (e.clientX - r.left) * view.width / r.width, y: (e.clientY - r.top) * view.height / r.height };
  }

  function dot(p, q) {
    const scale = view.width / view.getBoundingClientRect().width;
    mctx.save();
    mctx.globalCompositeOperation = S.tool === 'eraser' ? 'destination-out' : 'source-over';
    mctx.strokeStyle = mctx.fillStyle = '#1E90FF';
    mctx.lineCap = mctx.lineJoin = 'round';
    mctx.lineWidth = S.brush * scale;
    mctx.beginPath(); mctx.moveTo(q.x, q.y); mctx.lineTo(p.x, p.y); mctx.stroke();
    mctx.restore();
  }

  view.addEventListener('pointerdown', (e) => {
    if (!img) return;
    e.preventDefault();
    const p = pos(e);

    if (S.tool === 'poly') {
      /* İlk noktaya yakınsa ve en az 3 nokta varsa otomatik kapat */
      if (polyPoints.length >= 3) {
        const dx = p.x - polyPoints[0].x, dy = p.y - polyPoints[0].y;
        if (Math.hypot(dx, dy) < 22) { commitPolygon(); return; }
      }
      polyPoints.push(p);
      $('polyFinishBtn').hidden = polyPoints.length < 3;
      render();
      return;
    }

    view.setPointerCapture(e.pointerId);
    undoStack.push(mctx.getImageData(0, 0, mask.width, mask.height));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    drawing = true;
    if (S.tool === 'rect') {
      rectStart = p; rectCurrent = p;
    } else {
      last = p; dot(last, last);
    }
    render();
  });

  view.addEventListener('dblclick', () => {
    if (S.tool === 'poly' && polyPoints.length >= 3) commitPolygon();
  });

  view.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    e.preventDefault();
    const p = pos(e);
    if (S.tool === 'rect') {
      rectCurrent = p;
    } else {
      dot(p, last); last = p;
    }
    render();
  });

  const stop = () => {
    if (!drawing) return;
    drawing = false;
    if (S.tool === 'rect' && rectStart && rectCurrent) {
      const rx = Math.min(rectStart.x, rectCurrent.x);
      const ry = Math.min(rectStart.y, rectCurrent.y);
      const rw = Math.abs(rectCurrent.x - rectStart.x);
      const rh = Math.abs(rectCurrent.y - rectStart.y);
      if (rw > 4 && rh > 4) {
        mctx.save();
        mctx.globalCompositeOperation = 'source-over';
        mctx.fillStyle = '#1E90FF';
        mctx.fillRect(rx, ry, rw, rh);
        mctx.restore();
      }
      rectStart = rectCurrent = null;
      render();
    }
    S.hasPaint = hasPixels();
    syncButtons();
    updateCoverage();
    updateNext();
  };
  ['pointerup', 'pointercancel'].forEach((ev) => view.addEventListener(ev, stop));
  view.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  $('brushSize').addEventListener('input', (e) => { S.brush = +e.target.value; $('brushOut').textContent = S.brush; });
  $('maskOpacity').addEventListener('input', (e) => {
    S.opacity = (+e.target.value) / 100;
    $('opacityOut').textContent = e.target.value;
    if (img) render();
  });

  $('undoBtn').addEventListener('click', () => {
    if (polyPoints.length) {
      polyPoints.pop();
      $('polyFinishBtn').hidden = polyPoints.length < 3;
      render(); return;
    }
    if (!undoStack.length) return;
    mctx.putImageData(undoStack.pop(), 0, 0);
    S.hasPaint = hasPixels(); render(); syncButtons(); updateCoverage(); updateNext();
  });
  $('clearBtn').addEventListener('click', () => {
    undoStack.push(mctx.getImageData(0, 0, mask.width, mask.height));
    mctx.clearRect(0, 0, mask.width, mask.height);
    polyPoints = []; $('polyFinishBtn').hidden = true;
    S.hasPaint = false; render(); syncButtons(); updateCoverage(); updateNext();
  });

  function hasPixels() {
    const d = mctx.getImageData(0, 0, mask.width, mask.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 20) return true;
    return false;
  }
  function updateCoverage() {
    const d = mctx.getImageData(0, 0, mask.width, mask.height).data;
    let count = 0;
    const total = d.length / 4;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 20) count++;
    const pct = total ? Math.round((count / total) * 100) : 0;
    const hud = $('maskCoverage');
    if (hud) hud.textContent = 'Alan: %' + pct;
  }
  function syncButtons() {
    $('undoBtn').disabled = !undoStack.length;
    $('clearBtn').disabled = !S.hasPaint;
  }

  /* ---------- Teknik Alan Ölçüm & Prosedürel Render Motoru ---------- */
  function analyzeMaskBounds() {
    const w = mask.width, h = mask.height;
    const data = mctx.getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    const colTop = new Int32Array(w).fill(-1);
    const colBot = new Int32Array(w).fill(-1);

    for (let y = 0; y < h; y++) {
      const row = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (data[row + x * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (colTop[x] === -1) colTop[x] = y;
          colBot[x] = y;
        }
      }
    }
    if (maxX < minX) return null;

    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);

    function avgEdge(arr, xStart, xEnd, fallback) {
      let sum = 0, cnt = 0;
      const a = Math.max(minX, Math.round(xStart)), b = Math.min(maxX, Math.round(xEnd));
      for (let x = a; x <= b; x++) {
        if (arr[x] !== -1) { sum += arr[x]; cnt++; }
      }
      return cnt ? sum / cnt : fallback;
    }

    const xL = minX + bw * 0.2;
    const xR = minX + bw * 0.8;
    const yTopL = avgEdge(colTop, minX + bw * 0.1, minX + bw * 0.3, minY);
    const yTopR = avgEdge(colTop, minX + bw * 0.7, minX + bw * 0.9, minY);
    const yBotL = avgEdge(colBot, minX + bw * 0.1, minX + bw * 0.3, maxY);
    const yBotR = avgEdge(colBot, minX + bw * 0.7, minX + bw * 0.9, maxY);

    const span = Math.max(1, xR - xL);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    /* Köşe ve açılı balkonlar için sütun bazlı yumuşatılmış üst/alt profil eğrisi */
    function smoothCol(arr, fallback) {
      const out = new Float32Array(w);
      const rad = Math.max(4, Math.round(bw * 0.03));
      for (let x = minX; x <= maxX; x++) {
        let s = 0, c = 0;
        for (let k = Math.max(minX, x - rad); k <= Math.min(maxX, x + rad); k++) {
          if (arr[k] !== -1) { s += arr[k]; c++; }
        }
        out[x] = c ? s / c : fallback;
      }
      return out;
    }
    const sTop = smoothCol(colTop, minY);
    const sBot = smoothCol(colBot, maxY);

    return {
      minX, minY, maxX, maxY, w: bw, h: bh,
      topY: (x) => {
        const xi = Math.max(minX, Math.min(maxX, Math.round(x)));
        return sTop[xi] || clamp(yTopL + (yTopR - yTopL) * ((x - xL) / span), minY, maxY);
      },
      botY: (x) => {
        const xi = Math.max(minX, Math.min(maxX, Math.round(x)));
        return sBot[xi] || clamp(yBotL + (yBotR - yBotL) * ((x - xL) / span), minY, maxY);
      }
    };
  }

  function getProfileStyle(sistemId) {
    if (sistemId === 'katlanir-beyaz') return { fill: '#F1F4F8', hi: '#FFFFFF', sh: '#B8C2CC' };
    if (sistemId === 'ahsap') return { fill: '#8B5A2B', hi: '#B57B45', sh: '#4E2F12' };
    return { fill: '#2B3138', hi: '#4A525D', sh: '#14171B' };
  }

  function drawRail(ctx, b, isTop, thickness, st) {
    const step = Math.max(4, Math.round(b.w / 48));
    ctx.save();
    ctx.beginPath();
    for (let x = b.minX; x <= b.maxX; x += step) {
      const y = isTop ? b.topY(x) : b.botY(x) - thickness;
      if (x === b.minX) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    const yEndTop = isTop ? b.topY(b.maxX) : b.botY(b.maxX) - thickness;
    ctx.lineTo(b.maxX, yEndTop);
    for (let x = b.maxX; x >= b.minX; x -= step) {
      const y = (isTop ? b.topY(x) : b.botY(x) - thickness) + thickness;
      ctx.lineTo(x, y);
    }
    const yStartBot = (isTop ? b.topY(b.minX) : b.botY(b.minX) - thickness) + thickness;
    ctx.lineTo(b.minX, yStartBot);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, b.minY, 0, b.maxY);
    grad.addColorStop(0, st.hi);
    grad.addColorStop(0.35, st.fill);
    grad.addColorStop(1, st.sh);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function renderTechnicalGlass(targetCanvas) {
    const w = targetCanvas.width, h = targetCanvas.height;
    const rc = targetCanvas.getContext('2d');
    rc.clearRect(0, 0, w, h);
    rc.drawImage(img, 0, 0, w, h);

    const b = analyzeMaskBounds();
    if (!b) return;

    const tech = document.createElement('canvas');
    tech.width = w; tech.height = h;
    const tc = tech.getContext('2d');

    const enCm = +$('widthCm').value || 200;
    const [R, G, B] = S.color.rgb;
    const isMirror = S.cat === 'ayna';

    tc.fillStyle = 'rgba(' + R + ',' + G + ',' + B + ',' + (isMirror ? Math.max(0.42, S.color.a + 0.12) : S.color.a) + ')';
    tc.fillRect(b.minX, b.minY, b.w, b.h);

    const refl = tc.createLinearGradient(b.minX, b.minY, b.maxX, b.maxY);
    if (isMirror) {
      refl.addColorStop(0, 'rgba(255,255,255,0.42)');
      refl.addColorStop(0.28, 'rgba(220,235,248,0.12)');
      refl.addColorStop(0.52, 'rgba(255,255,255,0.36)');
      refl.addColorStop(0.78, 'rgba(180,205,225,0.10)');
      refl.addColorStop(1, 'rgba(255,255,255,0.32)');
    } else {
      refl.addColorStop(0, 'rgba(255,255,255,0.28)');
      refl.addColorStop(0.35, 'rgba(255,255,255,0.03)');
      refl.addColorStop(0.62, 'rgba(255,255,255,0.20)');
      refl.addColorStop(1, 'rgba(255,255,255,0.05)');
    }
    tc.fillStyle = refl;
    tc.fillRect(b.minX, b.minY, b.w, b.h);

    tc.save();
    tc.beginPath();
    tc.rect(b.minX, b.minY, b.w, b.h);
    tc.clip();
    tc.fillStyle = 'rgba(255,255,255,0.10)';
    for (let s = -0.2; s < 1.2; s += 0.38) {
      const sx = b.minX + b.w * s;
      tc.beginPath();
      tc.moveTo(sx, b.minY);
      tc.lineTo(sx + b.w * 0.11, b.minY);
      tc.lineTo(sx - b.w * 0.14, b.maxY);
      tc.lineTo(sx - b.w * 0.25, b.maxY);
      tc.closePath();
      tc.fill();
    }
    tc.restore();

    if (S.cat === 'balkon') {
      const sistem = S.sel.sistem || 'katlanir-beyaz';
      const st = getProfileStyle(sistem);
      const isSurme = sistem === 'surme-antrasit';
      const isGiyotin = sistem === 'giyotin-antrasit';
      const railH = Math.max(7, Math.min(20, Math.round(b.h * 0.055)));

      if (isGiyotin) {
        tc.fillStyle = st.fill;
        tc.fillRect(b.minX, b.minY, 8, b.h);
        tc.fillRect(b.maxX - 8, b.minY, 8, b.h);
        for (let r = 1; r <= 2; r++) {
          const ry = b.minY + (b.h * r) / 3;
          tc.fillStyle = st.fill;
          tc.fillRect(b.minX, ry - 4, b.w, 8);
          tc.fillStyle = st.hi;
          tc.fillRect(b.minX, ry - 4, b.w, 2);
        }
      } else {
        const panels = Math.max(2, Math.min(14, Math.round(enCm / (isSurme ? 85 : 60))));
        for (let i = 1; i < panels; i++) {
          const px = b.minX + (b.w * i) / panels;
          const py0 = b.topY(px), py1 = b.botY(px);

          if (isSurme) {
            tc.fillStyle = st.fill;
            tc.fillRect(px - 3, py0, 6, py1 - py0);
            tc.fillStyle = st.hi;
            tc.fillRect(px - 1, py0, 1.5, py1 - py0);
          } else {
            tc.fillStyle = 'rgba(225, 245, 255, 0.42)';
            tc.fillRect(px - 2, py0, 4, py1 - py0);
            tc.fillStyle = 'rgba(255, 255, 255, 0.72)';
            tc.fillRect(px - 0.5, py0, 1, py1 - py0);
            tc.fillStyle = 'rgba(15, 30, 45, 0.22)';
            tc.fillRect(px + 1.5, py0, 0.8, py1 - py0);
          }
        }
      }

      drawRail(tc, b, true, railH, st);
      drawRail(tc, b, false, railH, st);
      if (isSurme) {
        drawRail(tc, b, false, Math.max(3, Math.round(railH * 0.35)), { fill: '#11151A', hi: '#555E68', sh: '#000' });
      }
    } else if (S.cat === 'ayna') {
      const iscilik = S.sel.iscilik || 'rodajli';
      if (iscilik === 'baklava') {
        const step = Math.max(38, Math.min(95, Math.round(b.w / Math.max(3, Math.round(enCm / 35)))));
        tc.save();
        tc.beginPath();
        tc.rect(b.minX, b.minY, b.w, b.h);
        tc.clip();
        const diag = b.w + b.h;
        for (let d = -diag; d < diag; d += step) {
          tc.strokeStyle = 'rgba(20, 26, 34, 0.45)';
          tc.lineWidth = 1.6;
          tc.beginPath(); tc.moveTo(b.minX + d, b.minY); tc.lineTo(b.minX + d + b.h, b.maxY); tc.stroke();
          tc.beginPath(); tc.moveTo(b.minX + d, b.maxY); tc.lineTo(b.minX + d + b.h, b.minY); tc.stroke();
          tc.strokeStyle = 'rgba(255, 255, 255, 0.52)';
          tc.lineWidth = 1.2;
          tc.beginPath(); tc.moveTo(b.minX + d + 2, b.minY); tc.lineTo(b.minX + d + b.h + 2, b.maxY); tc.stroke();
          tc.beginPath(); tc.moveTo(b.minX + d + 2, b.maxY); tc.lineTo(b.minX + d + b.h + 2, b.minY); tc.stroke();
        }
        tc.restore();
      } else if (iscilik === 'bizoteli') {
        const pad = Math.max(6, Math.round(Math.min(b.w, b.h) * 0.04));
        tc.strokeStyle = 'rgba(255,255,255,0.65)';
        tc.lineWidth = 2;
        tc.strokeRect(b.minX + pad, b.minY + pad, b.w - pad * 2, b.h - pad * 2);
      } else if (iscilik === 'led') {
        tc.save();
        tc.shadowColor = 'rgba(255, 224, 165, 0.95)';
        tc.shadowBlur = 22;
        tc.strokeStyle = 'rgba(255, 240, 200, 0.9)';
        tc.lineWidth = 5;
        tc.strokeRect(b.minX + 4, b.minY + 4, b.w - 8, b.h - 8);
        tc.restore();
      }
    } else if (S.cat === 'vitrin') {
      const tip = S.sel.tip || 'temperli10';
      const st = tip === 'lamine' ? { fill: '#2B3138', hi: '#4A525D', sh: '#14171B' } : { fill: '#AEB7C2', hi: '#E6ECF2', sh: '#687380' };
      const railH = Math.max(6, Math.min(18, Math.round(b.h * 0.045)));
      const panels = Math.max(1, Math.min(8, Math.round(enCm / 110)));

      for (let i = 1; i < panels; i++) {
        const px = b.minX + (b.w * i) / panels;
        tc.fillStyle = 'rgba(210, 235, 248, 0.45)';
        tc.fillRect(px - 1.5, b.minY, 3, b.h);
      }
      drawRail(tc, b, true, railH, st);
      drawRail(tc, b, false, railH, st);

      if (tip === 'kapi') {
        const doorX = b.minX + b.w * 0.52;
        const handleH = Math.round(b.h * 0.34);
        const handleY = b.minY + Math.round((b.h - handleH) * 0.5);
        tc.fillStyle = '#D8E0E8';
        tc.fillRect(doorX - 3, handleY, 6, handleH);
        tc.fillStyle = '#FFFFFF';
        tc.fillRect(doorX - 1.5, handleY, 2, handleH);
      }
    } else if (S.cat === 'masa') {
      tc.strokeStyle = 'rgba(215, 245, 255, 0.72)';
      tc.lineWidth = S.sel.islem === 'radus' ? 4 : 2.5;
      tc.strokeRect(b.minX + 2, b.minY + 2, b.w - 4, b.h - 4);
    }

    const clipMask = document.createElement('canvas');
    clipMask.width = w; clipMask.height = h;
    const cmCtx = clipMask.getContext('2d');
    cmCtx.filter = 'blur(1.5px)';
    cmCtx.drawImage(mask, 0, 0, w, h);

    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(clipMask, 0, 0, w, h);

    rc.drawImage(tech, 0, 0, w, h);
  }

  function syncSliderCanvases() {
    const oSrc = $('origCanvas'), mSrc = $('maskCanvas');
    const oSl = $('origSliderCanvas'), mSl = $('maskSliderCanvas');
    oSl.width = mSl.width = mSrc.width;
    oSl.height = mSl.height = mSrc.height;
    oSl.getContext('2d').drawImage(oSrc, 0, 0);
    mSl.getContext('2d').drawImage(mSrc, 0, 0);
    updateSliderPosition($('compareRange').value);
  }

  function updateSliderPosition(val) {
    const clamped = Math.max(0, Math.min(100, val));
    $('sliderBefore').style.width = clamped + '%';
    $('compareDivider').style.left = clamped + '%';
    $('compareRange').value = clamped;
  }
  $('compareRange').addEventListener('input', (e) => updateSliderPosition(e.target.value));

  /* Slider üzerinde doğrudan sürükleme desteği */
  let sliding = false;
  const sliderWrap = $('sliderWrap');
  function moveSliderByEvent(e) {
    const r = sliderWrap.getBoundingClientRect();
    const pct = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
    updateSliderPosition(pct);
  }
  sliderWrap.addEventListener('pointerdown', (e) => { sliding = true; sliderWrap.setPointerCapture(e.pointerId); moveSliderByEvent(e); });
  sliderWrap.addEventListener('pointermove', (e) => { if (sliding) moveSliderByEvent(e); });
  sliderWrap.addEventListener('pointerup', () => { sliding = false; });
  sliderWrap.addEventListener('pointercancel', () => { sliding = false; });

  $('viewSliderBtn').addEventListener('click', () => {
    $('sliderCompare').hidden = false; $('sideCompare').hidden = true;
    $('viewSliderBtn').classList.add('sel'); $('viewSideBtn').classList.remove('sel');
  });
  $('viewSideBtn').addEventListener('click', () => {
    $('sliderCompare').hidden = true; $('sideCompare').hidden = false;
    $('viewSideBtn').classList.add('sel'); $('viewSliderBtn').classList.remove('sel');
  });

  $('downloadBtn').addEventListener('click', () => {
    const c = $('maskCanvas');
    const a = document.createElement('a');
    a.download = 'reyhani-cam-tasarim.png';
    a.href = c.toDataURL('image/png');
    a.click();
    toast('Tasarım görseli indiriliyor.');
  });

  $('regenBtn').addEventListener('click', () => generate());

  /* ---------- Adım 4: Önizleme ve sonuç ---------- */
  let busy = false;
  async function generate() {
    if (busy) return;
    updateEstimate();
    if (!S.est || !S.est.ok) { toast('Lütfen geçerli bir en ve boy girin.'); return; }
    busy = true; $('nextBtn').disabled = true;
    let t = null;
    const svc = (typeof StudioService !== 'undefined') ? StudioService : null;
    try {
      go(4);
      $('result').hidden = true; $('loading').hidden = false;
      const msgs = ['Alan analiz ediliyor…', 'Katalog profilleri yerleştiriliyor…', 'AI cam render alınıyor…'];
      let i = 0; $('loadingText').textContent = msgs[0];
      t = setInterval(() => { $('loadingText').textContent = msgs[++i % msgs.length]; }, 850);

      let left = null;
      if (svc) {
        const q = await svc.useQuota();
        if (!q.ok) { clearInterval(t); go(3); showQuotaBlock(); return; }
        left = q.left;
      }

      const wait = new Promise((r) => setTimeout(r, 900));
      let ai = null;
      if (svc && svc.hasAiKey()) {
        try {
          const inp = svc.prepareAiInputs(img, mask);
          const prompt = svc.buildAiPrompt(S.cat, S.sel, S.selectedCatalog, { en: +$('widthCm').value, boy: +$('heightCm').value });
          ai = await svc.generateAiPreview(inp.originalImageBase64, inp.maskImageBase64, prompt, inp.size);
          ai.inp = inp;
        } catch (e) { ai = { ok: false, reason: 'hazırlık hatası: ' + e.message }; }
      }
      await wait;
      clearInterval(t);

      showResult();
      let cap = 'Teknik doğrama & cam önizlemesi';
      let badgeTxt = 'Teknik Önizleme' + (S.selectedCatalog ? ' • ' + S.selectedCatalog.title : '');
      if (ai && ai.ok) {
        try {
          await svc.renderAiResult(ai.dataUrl, ai.inp, img, mask, $('maskCanvas'));
          cap = 'AI ile giydirilmiş görsel';
          badgeTxt = 'AI FLUX-2-DEV Render' + (S.selectedCatalog ? ' • ' + S.selectedCatalog.title : '');
        } catch (e) { ai = { ok: false, reason: 'görsel işlenemedi' }; }
      }
      $('renderBadge').classList.remove('warn');
      if (ai && !ai.ok) {
        console.warn('AI kullanılamadı, teknik render gösterildi:', ai.reason);
        badgeTxt = 'Teknik Önizleme (AI Yanıt Vermedi: ' + (ai.reason || 'Bilinmeyen hata') + ')';
        $('renderBadge').classList.add('warn');
        toast('AI kullanılamadı (' + (ai.reason || 'sunucu hatası') + '), teknik önizleme gösterildi.');
      }
      $('maskCaption').textContent = cap;
      $('renderBadge').textContent = badgeTxt;
      syncSliderCanvases();

      if (left !== null && left < 900) toast(left > 0 ? 'Bugün ' + left + ' ücretsiz tasarım hakkınız kaldı.' : 'Bugünkü son ücretsiz tasarım hakkınızı kullandınız.');
    } catch (e) {
      console.error(e); clearInterval(t);
      toast('Tasarım oluşturulamadı: ' + (e && e.message ? e.message : 'bilinmeyen hata'));
      go(3);
    } finally { clearInterval(t); busy = false; updateNext(); }
  }

  function showQuotaBlock() {
    $('quotaWa').href = (typeof StudioService !== 'undefined') ? StudioService.buildQuotaWaUrl(S.est) : '#';
    $('quotaBox').hidden = false;
    $('quotaBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('Günlük ücretsiz tasarım limitinize ulaştınız.');
  }

  function showResult() {
    const o = $('origCanvas'), r = $('maskCanvas');
    o.width = r.width = view.width; o.height = r.height = view.height;
    o.getContext('2d').drawImage(img, 0, 0, o.width, o.height);

    renderTechnicalGlass(r);

    updateEstimate();
    const e = S.est;
    const rows = [['Kategori', e.modulAd]]
      .concat(S.selectedCatalog ? [['Referans Katalog', S.selectedCatalog.title]] : [])
      .concat(e.etiketler.map((x) => [x.grup, x.ad]))
      .concat([
        ['Ölçü', e.en + ' × ' + e.boy + ' cm'],
        ['Alan', fmtM2(e.netM2) + ' m²' + (e.minUygulandi ? ' (min. ' + fmtM2(e.faturaM2) + ' m² esas alınır)' : '')]
      ]);
    $('summary').innerHTML = rows.map((x) => '<li><span>' + x[0] + '</span><b>' + x[1] + '</b></li>').join('');
    $('estimateText').textContent = e.text;
    $('loading').hidden = true; $('result').hidden = false;
  }

  function readLead() {
    const ad = $('custName').value.trim(), tel = normalizePhone($('custPhone').value);
    if (ad.length < 2) { toast('Lütfen adınızı girin.'); $('custName').focus(); return null; }
    if (!tel) { toast('Geçerli bir cep telefonu girin (05xx xxx xx xx).'); $('custPhone').focus(); return null; }
    return { ad: ad, tel: '+' + tel };
  }
  async function persistOnce(lead) {
    const key = JSON.stringify([lead, S.est.text, S.est.en, S.est.boy, S.sel]);
    if (S.savedKey === key) return { ok: true, dup: true };
    const r = (typeof StudioService !== 'undefined') ? await StudioService.saveOffer(lead, S.est) : { ok: !!saveQuote(lead, est), local: true };
    if (r.ok && !r.local) S.savedKey = key;
    refreshQuotesBadge();
    return r;
  }
  $('waBtn').addEventListener('click', () => {
    const lead = readLead(); if (!lead || !S.est || !S.est.ok) return;
    const catTitle = S.selectedCatalog ? S.selectedCatalog.title : '';
    window.open(buildWhatsAppUrl(lead, S.est, catTitle), '_blank', 'noopener');
    persistOnce(lead);
  });
  $('saveBtn').addEventListener('click', async () => {
    const lead = readLead(); if (!lead || !S.est || !S.est.ok) return;
    $('saveBtn').disabled = true;
    const r = await persistOnce(lead);
    $('saveBtn').disabled = false;
    toast(!r.ok ? 'Kayıt yapılamadı, lütfen tekrar deneyin.'
      : r.local ? 'Sunucuya ulaşılamadı, teklif cihazınıza kaydedildi. Lütfen WhatsApp ile de iletin.'
      : r.dup ? 'Teklifiniz zaten kaydedildi.' : 'Teklifiniz kaydedildi. Sizinle iletişime geçeceğiz.');
  });

  /* ---------- Bildirim ---------- */
  let tt;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 3200);
  }

  refreshCatalogs();
  refreshQuotesBadge();
  go(1);
})();
