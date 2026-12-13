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
    tool: '3d-flat', // '3d-flat' | '3d-l' | 'poly' | 'magic' | 'rect' | 'brush' | 'eraser'
    quads: null,
    sel: {},
    catalogs: [],
    selectedCatalog: null,
    modalFilter: 'all',
    cadPanels: 0,
    cadRailMm: 35,
    cadFold: 0,
    cadGloss: 70,
    cadDims: true,
    cadLeftCm: 180,
    cadRightCm: 120,
    cadTopo: 'I',
    baked3dDataUrl: null,
    cadPosX: 0,
    cadPosY: 0,
    cadRotY: 0,
    cadScale3d: 1,
    cadPhotoDepth: 0.15,
    threePhotoMode: '3d-plane',
    viewMode: 'match',   // 'match' = fotoğrafa oturt | 'free' = serbest 3B | 'none' = sadece model
    cadFov: 0,           // 0 = otomatik lens
    autoSize: true       // ölçüleri fotoğraftan tahmin et
  };
  let img = null;
  const MAX_W = 1280, MAX_UNDO = 25;
  const view = $('paintCanvas'), vctx = view.getContext('2d');
  const mask = document.createElement('canvas'), mctx = mask.getContext('2d', { willReadFrequently: true });
  let undoStack = [], drawing = false, last = null, rectStart = null, rectCurrent = null, polyPoints = [], polyHover = null, dragCornerIdx = -1, corners3d = [];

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
    if (n === 2 || n === 4) { syncThreeStudio(); setTimeout(() => window.ThreeStudio && ThreeStudio.resizeAll(), 60); }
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
    if (S.selectedCatalog && S.selectedCatalog.cat !== catId) S.selectedCatalog = null;
    S.color = COLORS[0];
    document.querySelectorAll('#catCards .card').forEach((x) => x.classList.toggle('sel', x.dataset.cat === catId));
    document.querySelectorAll('.cad-cat-btn').forEach((x) => x.classList.toggle('sel', x.dataset.cat === catId));
    if ($('threeTopoGroup')) $('threeTopoGroup').hidden = catId !== 'balkon';
    buildStep3();
    syncCadPanelUI();
    if (img) render();
    updateNext();
  }

  document.querySelectorAll('.cad-cat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectCategory(btn.dataset.cat);
      toast('Aktif bölüm değiştirildi: ' + CATS[btn.dataset.cat].ad);
    });
  });

  document.querySelectorAll('#stepper li').forEach((li) => {
    li.addEventListener('click', () => {
      const target = +li.dataset.s;
      if (target === 1 || (S.cat && target <= 3 && (target !== 3 || (S.hasImage && S.hasPaint)))) {
        go(target);
      } else if (target === 2 && !S.cat) {
        selectCategory('balkon');
        go(2);
      }
    });
  });

  document.querySelectorAll('#catCards .card').forEach((c) => {
    c.addEventListener('click', () => selectCategory(c.dataset.cat));
  });

  function applyCatalogDefaultsToStep3(item) {
    if (!item) return;
    if (item.sistem && S.sel.sistem !== undefined) {
      S.sel.sistem = item.sistem;
    } else if (item.sistem && S.sel.tip !== undefined) {
      S.sel.tip = item.sistem;   // vitrin: katalogdaki "sistem" alanı cam tipidir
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
      if (img) render();
    }));

    const presetsEl = $('dimPresets');
    if (presetsEl && m.presets) {
      presetsEl.innerHTML = m.presets.map((p) =>
        '<button type="button" class="preset-btn" data-en="' + p.en + '" data-boy="' + p.boy + '">' + p.label + '</button>'
      ).join('');
      presetsEl.querySelectorAll('.preset-btn').forEach((btn) => btn.addEventListener('click', () => {
        $('widthCm').value = btn.dataset.en;
        $('heightCm').value = btn.dataset.boy;
        syncCadFromStep3();
        areaHint();
        updateNext();
      }));
    }

    if (S.selectedCatalog && S.selectedCatalog.cat === S.cat) {
      applyCatalogDefaultsToStep3(S.selectedCatalog);
    }
    renderStep3Catalogs();
    syncCadFromStep3();
    areaHint();
  }

  function updateEstimate() {
    if (!S.cat) return;
    const e = S.est = calculateEstimate(S.cat, +$('widthCm').value, +$('heightCm').value, S.sel);
    $('estimateBox').textContent = e.ok ? e.text : 'Ölçüleri girdiğinizde tahmini bütçe hesaplanır.';
    if (e.ok && e.tint) S.color = COLORS.find((k) => k.id === e.tint) || S.color;
    syncThreeStudio();
  }
  function areaHint() {
    const w = +$('widthCm').value, h = +$('heightCm').value;
    $('areaHint').innerHTML = w > 0 && h > 0
      ? 'Toplam alan: <b>' + (Math.round(w * h) / 10000).toFixed(2).replace('.', ',') + ' m²</b>'
      : 'Ölçüleri girdiğinizde alan hesaplanır.';
    updateEstimate();
  }
  ['widthCm', 'heightCm'].forEach((id) => $(id).addEventListener('input', () => { syncCadFromStep3(); areaHint(); updateNext(); }));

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
  $('changePhoto').addEventListener('click', () => { $('stage').hidden = $('tools').hidden = true; S.baked3dDataUrl = null; if (window.ThreeStudio) ThreeStudio.setPhotoMode(null, 'none', S.cadPhotoDepth); box.hidden = false; $('fileInput').value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.remove('drag'); }));
  box.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

  function setLoadedImage(im) {
    img = im;
    const k = Math.min(1, MAX_W / im.naturalWidth);
    const w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
    view.width = mask.width = w; view.height = mask.height = h;
    mctx.clearRect(0, 0, w, h);
    undoStack = []; polyPoints = []; S.quads = null; $('polyFinishBtn').hidden = true;
    if (S.tool === '3d-flat' || S.tool === '3d-l') init3dCorners(S.tool);
    S.hasPaint = false; S.hasImage = true;
    box.hidden = true; $('stage').hidden = $('tools').hidden = $('cadPanel').hidden = false;
    S.baked3dDataUrl = null;
    pushMatchQuad();
    applyViewMode('match', true);
    syncCadPanelUI();
    render(); syncButtons(); updateCoverage(); updateNext();
    autoDetectScene(true, false);   // yüklemede yalnızca piksel analizi: Cloudflare kotası harcanmaz
  }

  function loadFile(file) {
    if (!file) return;
    const isImgMime = file.type && file.type.startsWith('image/');
    const isImgExt = /\.(jpe?g|png|webp|gif|bmp|avif|jfif)$/i.test(file.name || '');
    if (!isImgMime && !isImgExt) return toast('Lütfen geçerli bir fotoğraf dosyası seçin (JPG, PNG, WEBP).');
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        setLoadedImage(im);
        if ($('fileInput')) $('fileInput').value = '';
      };
      im.onerror = () => toast('Fotoğraf çözümlenemedi. Lütfen JPG veya PNG formatında deneyin.');
      im.src = reader.result;
    };
    reader.onerror = () => toast('Fotoğraf dosyası okunamadı.');
    reader.readAsDataURL(file);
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
      if (S.tool === '3d-flat' || S.tool === '3d-l') {
        S.cadTopo = S.tool === '3d-l' ? 'L' : 'I';
        document.querySelectorAll('.topo-btn').forEach((t) => t.classList.toggle('sel', t.dataset.topo === S.cadTopo));
        init3dCorners(S.tool);
        toast(S.tool === '3d-l' ? '6 beyaz köşe noktasını L-balkon köşelerine sürükleyin.' : '4 beyaz köşe noktasını balkon köşelerine sürükleyin.');
      } else {
        S.quads = null;
        if (S.tool === 'poly') toast('Balkonun köşelerine sırayla tıklayın, sonra "Alanı Kapat"a basın.');
      }
      syncCadPanelUI();
      render();
      if (S.viewMode === 'match' && !canMatch()) applyViewMode('free', true);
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

  /* ---------- 3B Perspektif Balkon Motoru (4 Köşe Düz / 6 Köşe L-Balkon) ---------- */
  function bilerp(tl, tr, br, bl, u, v) {
    const x = (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x + u * v * br.x + (1 - u) * v * bl.x;
    const y = (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y + u * v * br.y + (1 - u) * v * bl.y;
    return { x, y };
  }

  function init3dCorners(mode) {
    if (!img) return;
    const w = view.width, h = view.height;
    if (mode === '3d-l') {
      corners3d = [
        { x: w * 0.22, y: h * 0.30, lbl: 'Sol Üst' },
        { x: w * 0.54, y: h * 0.22, lbl: 'Köşe Üst' },
        { x: w * 0.78, y: h * 0.34, lbl: 'Sağ Üst' },
        { x: w * 0.78, y: h * 0.68, lbl: 'Sağ Alt' },
        { x: w * 0.54, y: h * 0.64, lbl: 'Köşe Alt' },
        { x: w * 0.22, y: h * 0.68, lbl: 'Sol Alt' }
      ];
    } else {
      corners3d = [
        { x: w * 0.20, y: h * 0.25, lbl: 'Sol Üst' },
        { x: w * 0.80, y: h * 0.25, lbl: 'Sağ Üst' },
        { x: w * 0.80, y: h * 0.72, lbl: 'Sağ Alt' },
        { x: w * 0.20, y: h * 0.72, lbl: 'Sol Alt' }
      ];
    }
    sync3dMask();
  }

  function get3dQuads() {
    if (corners3d.length === 4) {
      return [[corners3d[0], corners3d[1], corners3d[2], corners3d[3]]];
    }
    if (corners3d.length === 6) {
      return [
        [corners3d[0], corners3d[1], corners3d[4], corners3d[5]],
        [corners3d[1], corners3d[2], corners3d[3], corners3d[4]]
      ];
    }
    return [];
  }

  function sync3dMask() {
    const quads = get3dQuads();
    S.quads = quads;
    mctx.clearRect(0, 0, mask.width, mask.height);
    mctx.save();
    mctx.fillStyle = '#1E90FF';
    quads.forEach(([tl, tr, br, bl]) => {
      mctx.beginPath();
      mctx.moveTo(tl.x, tl.y);
      mctx.lineTo(tr.x, tr.y);
      mctx.lineTo(br.x, br.y);
      mctx.lineTo(bl.x, bl.y);
      mctx.closePath();
      mctx.fill();
    });
    mctx.restore();
    S.hasPaint = quads.length > 0;
    updateCoverage();
    syncButtons();
    updateNext();
    pushMatchQuad();
  }

  function getEffectivePanelCounts(quadCount) {
    const sistem = S.sel.sistem || 'katlanir-antrasit';
    const enCm = +($('widthCm') && $('widthCm').value) || 300;
    const total = S.cadPanels > 0
      ? S.cadPanels
      : Math.max(2, Math.min(14, Math.round(enCm / (sistem === 'surme-antrasit' ? 85 : 60))));
    if (quadCount === 2) {
      const lCm = Math.max(30, S.cadLeftCm || 180);
      const rCm = Math.max(30, S.cadRightCm || 120);
      const ratio = lCm / (lCm + rCm);
      const p0 = total >= 2 ? Math.max(1, Math.min(total - 1, Math.round(total * ratio))) : 1;
      const p1 = Math.max(1, total - p0);
      return [p0, p1];
    }
    return [total];
  }

  function draw3dQuad(ctx, tl, tr, br, bl, panels, st, sistem, isLivePreview) {
    const [R, G, B] = S.color.rgb;
    const isMirror = S.cat === 'ayna';
    const isSurme = sistem === 'surme-antrasit';
    const isGiyotin = sistem === 'giyotin-antrasit';
    const glossK = (S.cadGloss || 70) / 70;
    const foldFrac = Math.max(0, Math.min(1, (S.cadFold || 0) / 100));
    const railV = 0.04 + ((S.cadRailMm || 35) - 20) * 0.0012;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y); ctx.lineTo(br.x, br.y); ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.clip();

    /* Açılma Simülasyonu: Cam alanı daralır (kanatlar kenara toplanır veya giyotin aşağı iner) */
    const glassU0 = 0;
    const glassU1 = (!isGiyotin && (S.cat === 'balkon' || S.cat === 'vitrin' || isLivePreview)) ? (1 - foldFrac * 0.82) : 1;
    const glassV0 = (isGiyotin && (S.cat === 'balkon' || isLivePreview)) ? (foldFrac * 0.55) : 0;
    const glassV1 = 1;

    const gTL = bilerp(tl, tr, br, bl, glassU0, glassV0);
    const gTR = bilerp(tl, tr, br, bl, glassU1, glassV0);
    const gBR = bilerp(tl, tr, br, bl, glassU1, glassV1);
    const gBL = bilerp(tl, tr, br, bl, glassU0, glassV1);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(gTL.x, gTL.y); ctx.lineTo(gTR.x, gTR.y); ctx.lineTo(gBR.x, gBR.y); ctx.lineTo(gBL.x, gBL.y);
    ctx.closePath();
    ctx.clip();

    /* 1. Cam Yüzeyi */
    ctx.fillStyle = 'rgba(' + R + ',' + G + ',' + B + ',' + (isLivePreview ? Math.max(0.32, S.color.a) : (isMirror ? Math.max(0.45, S.color.a + 0.12) : S.color.a)) + ')';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    /* 2. Çapraz Mimari Cam Yansıması (Parlaklık Kontrollü) */
    const minX = Math.min(gTL.x, gTR.x, gBR.x, gBL.x), maxX = Math.max(gTL.x, gTR.x, gBR.x, gBL.x);
    const minY = Math.min(gTL.y, gTR.y, gBR.y, gBL.y), maxY = Math.max(gTL.y, gTR.y, gBR.y, gBL.y);
    const refl = ctx.createLinearGradient(minX, minY, maxX, maxY);
    refl.addColorStop(0, 'rgba(255,255,255,' + Math.min(0.65, 0.30 * glossK).toFixed(2) + ')');
    refl.addColorStop(0.32, 'rgba(255,255,255,' + Math.min(0.25, 0.04 * glossK).toFixed(2) + ')');
    refl.addColorStop(0.58, 'rgba(255,255,255,' + Math.min(0.55, 0.22 * glossK).toFixed(2) + ')');
    refl.addColorStop(1, 'rgba(255,255,255,' + Math.min(0.30, 0.06 * glossK).toFixed(2) + ')');
    ctx.fillStyle = refl;
    ctx.fillRect(minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY));

    /* 3. Perspektif Dikey Kanatlar / Giyotin Yatay Kanatlar */
    if (S.cat === 'balkon' || S.cat === 'vitrin' || isLivePreview) {
      if (isGiyotin) {
        for (let r = 1; r <= 2; r++) {
          const rv = glassV0 + (glassV1 - glassV0) * (r / 3);
          const p0 = bilerp(tl, tr, br, bl, 0, rv);
          const p1 = bilerp(tl, tr, br, bl, 1, rv);
          ctx.strokeStyle = st.fill; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
          ctx.strokeStyle = st.hi; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y - 2); ctx.lineTo(p1.x, p1.y - 2); ctx.stroke();
        }
      } else {
        for (let i = 1; i < panels; i++) {
          const u = glassU1 * (i / panels);
          const pTop = bilerp(tl, tr, br, bl, u, railV * 0.9);
          const pBot = bilerp(tl, tr, br, bl, u, 1 - railV * 0.9);
          if (isSurme) {
            ctx.strokeStyle = st.fill; ctx.lineWidth = 5;
            ctx.beginPath(); ctx.moveTo(pTop.x, pTop.y); ctx.lineTo(pBot.x, pBot.y); ctx.stroke();
            ctx.strokeStyle = st.hi; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(pTop.x - 1, pTop.y); ctx.lineTo(pBot.x - 1, pBot.y); ctx.stroke();
          } else {
            ctx.strokeStyle = 'rgba(220,245,255,0.58)'; ctx.lineWidth = 3.5;
            ctx.beginPath(); ctx.moveTo(pTop.x, pTop.y); ctx.lineTo(pBot.x, pBot.y); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.88)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(pTop.x, pTop.y); ctx.lineTo(pBot.x, pBot.y); ctx.stroke();
          }
        }
        if (foldFrac > 0.05) {
          const pEdgeTop = bilerp(tl, tr, br, bl, glassU1, railV * 0.9);
          const pEdgeBot = bilerp(tl, tr, br, bl, glassU1, 1 - railV * 0.9);
          ctx.strokeStyle = st.fill; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(pEdgeTop.x, pEdgeTop.y); ctx.lineTo(pEdgeBot.x, pEdgeBot.y); ctx.stroke();
        }
      }
    }
    ctx.restore();

    /* 4. 3B Üst ve Alt Alüminyum Baza Profilleri (Ray boyunca tam) */
    if (S.cat === 'balkon' || S.cat === 'vitrin' || isLivePreview) {
      const tL1 = bilerp(tl, tr, br, bl, 0, railV), tR1 = bilerp(tl, tr, br, bl, 1, railV);
      const bL0 = bilerp(tl, tr, br, bl, 0, 1 - railV), bR0 = bilerp(tl, tr, br, bl, 1, 1 - railV);

      const drawPolyRail = (a, b, c, d) => {
        const g = ctx.createLinearGradient(a.x, a.y, d.x, d.y);
        g.addColorStop(0, st.hi); g.addColorStop(0.4, st.fill); g.addColorStop(1, st.sh);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1; ctx.stroke();
      };
      drawPolyRail(tl, tr, tR1, tL1);
      drawPolyRail(bL0, bR0, br, bl);
    }

    ctx.restore();
  }

  function draw3dDimensions(ctx, quads, panelCounts, rScale) {
    if (!S.cadDims || !quads || !quads.length) return;
    const enCm = +($('widthCm') && $('widthCm').value) || 300;
    const boyCm = +($('heightCm') && $('heightCm').value) || 220;

    const drawDimLine = (p1, p2, nx, ny, label) => {
      const off = 18 * rScale;
      const a = { x: p1.x + nx * off, y: p1.y + ny * off };
      const b = { x: p2.x + nx * off, y: p2.y + ny * off };
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.8 * rScale;
      ctx.setLineDash([5 * rScale, 3 * rScale]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(a.x, a.y);
      ctx.moveTo(p2.x, p2.y); ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();

      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const fs = Math.round(12 * rScale);
      ctx.font = '700 ' + fs + 'px "Plus Jakarta Sans", sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 12 * rScale, ph = fs + 8 * rScale;
      ctx.fillStyle = 'rgba(7, 13, 24, 0.88)';
      ctx.strokeStyle = 'rgba(92, 200, 242, 0.75)';
      ctx.lineWidth = 1.2 * rScale;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 5 * rScale) : ctx.rect(mx - pw / 2, my - ph / 2, pw, ph);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#E2F4FF';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
      ctx.restore();
    };

    quads.forEach(([tl, tr, br, bl], idx) => {
      const dx = tr.x - tl.x, dy = tr.y - tl.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = dy / len, ny = -dx / len; // dışarı (yukarı) normal
      const lbl = quads.length === 2
        ? (idx === 0 ? 'Sol: ' + S.cadLeftCm + ' cm (' + panelCounts[0] + ' Kanat)' : 'Sağ: ' + S.cadRightCm + ' cm (' + panelCounts[1] + ' Kanat)')
        : 'En: ' + enCm + ' cm (' + panelCounts[0] + ' Kanat)';
      drawDimLine(tl, tr, nx, ny, lbl);

      if (idx === 0) {
        const vdx = bl.x - tl.x, vdy = bl.y - tl.y;
        const vlen = Math.max(1, Math.hypot(vdx, vdy));
        const vnx = -vdy / vlen, vny = vdx / vlen;
        drawDimLine(tl, bl, vnx, vny, 'Boy: ' + boyCm + ' cm');
      }
    });
  }

  /* ---------- Akıllı Alan Seçici (Flood-Fill) ---------- */
  function floodFillMagic(startPt) {
    const w = mask.width, h = mask.height;
    const sx = Math.max(0, Math.min(w - 1, Math.round(startPt.x)));
    const sy = Math.max(0, Math.min(h - 1, Math.round(startPt.y)));

    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });
    tctx.drawImage(img, 0, 0, w, h);
    const src = tctx.getImageData(0, 0, w, h).data;
    const mImg = mctx.getImageData(0, 0, w, h);
    const dst = mImg.data;

    const i0 = (sy * w + sx) * 4;
    const r0 = src[i0], g0 = src[i0 + 1], b0 = src[i0 + 2];
    const tol = Math.max(18, Math.min(85, S.brush * 1.1));
    const tolSq = tol * tol * 3;

    const visited = new Uint8Array(w * h);
    const stack = [sx, sy];
    visited[sy * w + sx] = 1;

    while (stack.length) {
      const y = stack.pop();
      const x = stack.pop();
      const idx = (y * w + x) * 4;
      dst[idx] = 30; dst[idx + 1] = 144; dst[idx + 2] = 255; dst[idx + 3] = 255;

      const neighbors = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
      for (let n = 0; n < 4; n++) {
        const nx = neighbors[n][0], ny = neighbors[n][1];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const pIdx = ny * w + nx;
        if (visited[pIdx]) continue;
        const cIdx = pIdx * 4;
        const dr = src[cIdx] - r0, dg = src[cIdx + 1] - g0, db = src[cIdx + 2] - b0;
        if (dr * dr + dg * dg + db * db <= tolSq) {
          visited[pIdx] = 1;
          stack.push(nx, ny);
        }
      }
    }
    mctx.putImageData(mImg, 0, 0);
  }

  function render() {
    vctx.clearRect(0, 0, view.width, view.height);
    vctx.drawImage(img, 0, 0, view.width, view.height);

    if ((S.tool === '3d-flat' || S.tool === '3d-l') && S.quads && S.quads.length) {
      const sistem = S.sel.sistem || 'katlanir-antrasit';
      const st = getProfileStyle(sistem);
      const panelCounts = getEffectivePanelCounts(S.quads.length);

      vctx.save();
      vctx.globalAlpha = Math.max(0.45, S.opacity + 0.2);
      S.quads.forEach(([tl, tr, br, bl], idx) => draw3dQuad(vctx, tl, tr, br, bl, panelCounts[idx] || panelCounts[0], st, sistem, true));
      vctx.restore();

      /* L-Balkon köşe dikmesi */
      if (corners3d.length === 6) {
        vctx.save();
        vctx.strokeStyle = st.fill; vctx.lineWidth = 7;
        vctx.beginPath(); vctx.moveTo(corners3d[1].x, corners3d[1].y); vctx.lineTo(corners3d[4].x, corners3d[4].y); vctx.stroke();
        vctx.restore();
      }

      const rScale = Math.max(1, view.width / Math.max(300, view.getBoundingClientRect().width));
      draw3dDimensions(vctx, S.quads, panelCounts, rScale);

      /* Köşe tutamaçları */
      const hr = 11 * rScale;
      vctx.save();
      corners3d.forEach((pt, idx) => {
        vctx.beginPath(); vctx.arc(pt.x, pt.y, hr, 0, Math.PI * 2);
        vctx.fillStyle = dragCornerIdx === idx ? '#34D399' : '#FFFFFF';
        vctx.fill();
        vctx.lineWidth = 3 * rScale;
        vctx.strokeStyle = '#0EA5E9';
        vctx.stroke();
      });
      vctx.restore();
      return;
    }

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
      if (polyHover && !drawing) {
        vctx.lineTo(polyHover.x, polyHover.y);
      }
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

    if (S.tool === '3d-flat' || S.tool === '3d-l') {
      const rScale = Math.max(1, view.width / Math.max(300, view.getBoundingClientRect().width));
      const hitR = 26 * rScale;
      let best = -1, bestD = hitR;
      corners3d.forEach((pt, idx) => {
        const d = Math.hypot(p.x - pt.x, p.y - pt.y);
        if (d < bestD) { bestD = d; best = idx; }
      });
      if (best !== -1) {
        dragCornerIdx = best;
        view.setPointerCapture(e.pointerId);
        render();
      }
      return;
    }

    if (S.tool === 'magic') {
      undoStack.push(mctx.getImageData(0, 0, mask.width, mask.height));
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      floodFillMagic(p);
      S.hasPaint = hasPixels();
      render(); syncButtons(); updateCoverage(); updateNext();
      return;
    }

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
    if ((S.tool === '3d-flat' || S.tool === '3d-l') && dragCornerIdx !== -1) {
      e.preventDefault();
      const p = pos(e);
      corners3d[dragCornerIdx].x = Math.max(0, Math.min(view.width, p.x));
      corners3d[dragCornerIdx].y = Math.max(0, Math.min(view.height, p.y));
      sync3dMask();
      render();
      return;
    }
    if (S.tool === 'poly' && polyPoints.length && !drawing) {
      polyHover = pos(e);
      render();
      return;
    }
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
    if (dragCornerIdx !== -1) { dragCornerIdx = -1; render(); return; }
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


  /* ---------- Parametrik Boyutlandırma & 3B Bölüm Kontrolleri ---------- */

  function syncThreeStudio() {
    if (typeof window.ThreeStudio === 'undefined') return;
    const counts = getEffectivePanelCounts(S.cadTopo === 'L' ? 2 : 1);
    window.ThreeStudio.sync({
      cat: S.cat || 'balkon',
      sel: S.sel || {},
      enCm: +($('widthCm') && $('widthCm').value) || 300,
      boyCm: +($('heightCm') && $('heightCm').value) || 220,
      leftCm: S.cadLeftCm,
      rightCm: S.cadRightCm,
      topo: S.cadTopo,
      panelCounts: counts,
      railMm: S.cadRailMm,
      fold: S.cadFold,
      gloss: S.cadGloss,
      sistem: S.sel.sistem || 'katlanir-antrasit',
      colorId: S.color ? S.color.id : 'seffaf',
      showDims: S.cadDims,
      posX: S.cadPosX,
      posY: S.cadPosY,
      rotY: S.cadRotY,
      scale3d: S.cadScale3d,
      autoSize: S.autoSize
    });
  }

  document.querySelectorAll('.topo-btn').forEach((b) => b.addEventListener('click', () => {
    S.cadTopo = b.dataset.topo;
    document.querySelectorAll('.topo-btn').forEach((x) => x.classList.toggle('sel', x === b));
    if (S.cadTopo === 'L' && S.tool === '3d-flat' && img) {
      S.tool = '3d-l';
      document.querySelectorAll('.tool-modes .mode-btn').forEach((x) => x.classList.toggle('sel', x.dataset.tool === '3d-l'));
      init3dCorners('3d-l');
      render();
    } else if (S.cadTopo === 'I' && S.tool === '3d-l' && img) {
      S.tool = '3d-flat';
      document.querySelectorAll('.tool-modes .mode-btn').forEach((x) => x.classList.toggle('sel', x.dataset.tool === '3d-flat'));
      init3dCorners('3d-flat');
      render();
    }
    syncCadPanelUI();
  }));

  document.querySelectorAll('.cam-btn').forEach((b) => b.addEventListener('click', () => {
    if (!window.ThreeStudio) return;
    const active = window.ThreeStudio.setCamera(+b.dataset.vp, b.dataset.cam);
    if (b.dataset.cam === 'auto') b.classList.toggle('sel', active);
  }));

  /* ---------- Otomatik Sahne Algılama (yapay zekâ + piksel analizi) ---------- */
  let detectToken = 0;

  function setDetectBusy(busy) {
    const b = $('autoDetectBtn');
    if (!b) return;
    b.disabled = busy;
    b.textContent = busy ? '⏳ Balkon algılanıyor…' : '✨ Balkonu Otomatik Algıla';
  }

  async function autoDetectScene(announce, useAi) {
    if (!img || !window.SceneAnalyzer) return;
    const token = ++detectToken;
    setDetectBusy(true);
    let res = null;
    try { res = await window.SceneAnalyzer.analyze(img, view.width, view.height, { noAi: !useAi }); } catch (e) { res = null; }
    if (token !== detectToken) return;           // yeni fotoğraf yüklendi, eski sonucu at
    setDetectBusy(false);
    if (!res || !res.ok) {
      if (announce) toast('Balkon otomatik algılanamadı. Beyaz köşe noktalarını balkonun köşelerine sürükleyin.');
      return;
    }
    applyDetected(res);
  }

  function applyDetected(res) {
    const isL = res.type === 'L' && res.corners.length === 6;
    S.tool = isL ? '3d-l' : '3d-flat';
    S.cadTopo = isL ? 'L' : 'I';
    S.autoSize = true;
    if ($('cadAutoSize')) $('cadAutoSize').checked = true;
    document.querySelectorAll('.tool-modes .mode-btn').forEach((x) => x.classList.toggle('sel', x.dataset.tool === S.tool));
    document.querySelectorAll('.topo-btn').forEach((t) => t.classList.toggle('sel', t.dataset.topo === S.cadTopo));
    const labels = isL
      ? ['Sol Üst', 'Köşe Üst', 'Sağ Üst', 'Sağ Alt', 'Köşe Alt', 'Sol Alt']
      : ['Sol Üst', 'Sağ Üst', 'Sağ Alt', 'Sol Alt'];
    corners3d = res.corners.map((c, i) => ({ x: c.x, y: c.y, lbl: labels[i] }));
    S.baked3dDataUrl = null;
    sync3dMask();
    syncCadPanelUI();
    render();
    applyViewMode('match', true);
    toast((isL ? 'L-balkon' : 'Düz balkon') + ' algılandı' + (res.source === 'ai' ? ' (yapay zekâ ile)' : '') +
      '. 3B model fotoğrafa oturtuldu; gerekirse köşeleri sürükleyerek düzeltebilirsiniz.');
  }

  if ($('autoDetectBtn')) $('autoDetectBtn').addEventListener('click', () => {
    if (!img) return toast('Önce bir fotoğraf yükleyin veya “Örnek Balkon Yükle”ye basın.');
    autoDetectScene(true, true);    // düğmeye basınca yapay zekâ da denenir
  });

  /* Fotoğrafın perspektifinden çıkan ölçüler: arayüz alanlarına yazılır */
  function setAutoSize(on, silent) {
    S.autoSize = !!on;
    if ($('cadAutoSize')) $('cadAutoSize').checked = S.autoSize;
    if (S.autoSize) syncCadPanelUI();
    else if (!silent) toast('Ölçüler elle belirleniyor: 3B model, girdiğiniz ölçüye göre yaklaşık oturur.');
  }
  if ($('cadAutoSize')) $('cadAutoSize').addEventListener('change', (e) => setAutoSize(e.target.checked, false));

  if (window.ThreeStudio && ThreeStudio.onEstimate) {
    ThreeStudio.onEstimate((e) => {
      /* 3B sahne kurulurken çağrılır; arayüzü hemen değil, sahne bitince güncelle */
      Promise.resolve().then(() => {
        if (!S.autoSize || S.viewMode === 'none') return;
        if (![e.leftM, e.rightM, e.widthM].some((v) => isFinite(v))) return;
        let leftCm, rightCm, widthCm;
        if (e.topo === 'L') { leftCm = e.leftM * 100; rightCm = e.rightM * 100; widthCm = leftCm + rightCm; }
        else { widthCm = e.widthM * 100; }
        let boyCm = +$('heightCm').value || 220;
        /* Ölçüler sınırların dışına çıkıyorsa tüm sahneyi orantılı küçült/büyüt (oranlar bozulmaz) */
        const k = widthCm > 900 ? 900 / widthCm : (widthCm < 100 ? 100 / widthCm : 1);
        widthCm *= k; boyCm *= k;
        if (leftCm) { leftCm *= k; rightCm *= k; }
        if (boyCm < 60) return;
        if (e.topo === 'L') { S.cadLeftCm = Math.max(30, Math.round(leftCm)); S.cadRightCm = Math.max(30, Math.round(rightCm)); widthCm = S.cadLeftCm + S.cadRightCm; }
        $('widthCm').value = Math.round(widthCm);
        $('heightCm').value = Math.round(boyCm);
        areaHint(); updateNext(); syncCadPanelUI();
        if (img) render();
        updateLensOut();
      });
    });
  }

  /* ---------- 3B Görünüm Modu: Fotoğrafa Oturt / Serbest 3B / Sadece Model ---------- */
  const VIEW_HINTS = {
    match: 'Köşe noktalarını 2B alanda sürükleyin, model fotoğrafa otomatik oturur • Döndürmek için “Serbest 3B”',
    free: 'Sol tık: 360° döndür • Tekerlek: yakınlaş • Sağ tık: kaydır • Geri dönmek için “Fotoğrafa Oturt”',
    none: 'Sol tık: 360° döndür • Tekerlek: yakınlaş • Sağ tık: kaydır'
  };

  function canMatch() {
    return !!(img && S.quads && S.quads.length && (S.tool === '3d-flat' || S.tool === '3d-l') &&
      (!S.cat || S.cat === 'balkon' || S.cat === 'ayna' || S.cat === 'vitrin'));
  }

  function pushMatchQuad() {
    if (!window.ThreeStudio || !img || !S.quads || !S.quads.length) return;
    const q = S.quads[0];                       // ön yüz: Düz/U için tek dörtgen, L için sol dörtgen
    const q2 = S.quads[1];                      // L-balkonun sağ yüzü
    window.ThreeStudio.setMatchQuad({
      pts: q.map((p) => ({ x: p.x, y: p.y })),
      pts2: q2 ? q2.map((p) => ({ x: p.x, y: p.y })) : null,
      w: view.width, h: view.height, fov: S.cadFov
    });
    updateLensOut();
  }

  function updateLensOut() {
    const out = $('cadFovOut');
    if (!out) return;
    if (S.cadFov > 0) { out.textContent = S.cadFov + '°'; return; }
    const info = window.ThreeStudio && ThreeStudio.getMatchInfo && ThreeStudio.getMatchInfo();
    out.textContent = info ? 'Oto (' + Math.round(info.fov) + '°)' : 'Oto';
  }

  function applyViewMode(mode, silent) {
    if (window.ThreeStudio && ThreeStudio.setSway) { ThreeStudio.setSway(false); S.swaying = false; if ($('swayBtn')) $('swayBtn').classList.remove('sel'); }
    let m = mode;
    if (m !== 'none' && !img) { if (!silent) toast('Önce bir fotoğraf yükleyin veya “Örnek Balkon Yükle”ye basın.'); m = 'none'; }
    if (m === 'match' && !canMatch()) {
      if (!silent) toast('Fotoğrafa oturtmak için “3B Düz / L-Balkon” aracıyla köşeleri işaretleyin (Cam Balkon, Ayna veya Vitrin).');
      m = img ? 'free' : 'none';
    }
    S.viewMode = m;
    S.threePhotoMode = m === 'match' ? 'flat-bg' : (m === 'free' ? '3d-plane' : 'none');
    document.querySelectorAll('.view-mode-btn').forEach((b) => b.classList.toggle('sel', b.dataset.mode === m));
    document.querySelectorAll('.three-hint').forEach((h) => { h.textContent = VIEW_HINTS[m] || VIEW_HINTS.none; });
    document.querySelectorAll('.cam-btn[data-cam="auto"]').forEach((b) => b.classList.remove('sel'));
    if (window.ThreeStudio) {
      ThreeStudio.setPhotoMode(img, m, S.cadPhotoDepth);
      pushMatchQuad();
    }
    updateLensOut();
  }

  document.querySelectorAll('.view-mode-btn').forEach((b) => b.addEventListener('click', () => applyViewMode(b.dataset.mode, false)));

  /* 🎬 Canlandır: fotoğraftaki balkon eşleşmişse kamera hafifçe salınır (2.5B animasyon) */
  if ($('swayBtn')) $('swayBtn').addEventListener('click', () => {
    if (S.swaying) { applyViewMode(canMatch() ? 'match' : 'free', true); return; }
    if (!canMatch()) { toast('Önce balkonu algılayın veya köşeleri fotoğrafa oturtun.'); return; }
    applyViewMode('free', true);
    const ok = window.ThreeStudio && ThreeStudio.setSway(true);
    if (!ok) { applyViewMode('match', true); toast('Animasyon başlatılamadı: köşeleri kontrol edin.'); return; }
    S.swaying = true; $('swayBtn').classList.add('sel');
    document.querySelectorAll('.view-mode-btn').forEach((b) => b.classList.remove('sel'));
  });

  /* Kamera butonları oturtma modundayken serbest moda geçirir (tek tıkla döndürmeye başlanır) */
  document.querySelectorAll('.cam-btn').forEach((b) => b.addEventListener('click', () => {
    if (S.viewMode === 'match' && img && b.dataset.cam !== 'fit') applyViewMode('free', true);
  }, true));

  if ($('cadFov')) {
    $('cadFov').addEventListener('input', (e) => {
      S.cadFov = +e.target.value;
      pushMatchQuad();
    });
  }

  if ($('bake3dBtn')) {
    $('bake3dBtn').addEventListener('click', () => {
      if (!img) { toast('Önce bir fotoğraf yükleyin veya “Örnek Balkon Yükle”ye basın.'); return; }
      if (S.swaying) applyViewMode(canMatch() ? 'match' : 'free', true);
      if (S.viewMode === 'none') applyViewMode(canMatch() ? 'match' : 'free', true);
      if (!window.ThreeStudio) return;
      const dataUrl = window.ThreeStudio.captureComposite(img, view.width, view.height);
      if (dataUrl) {
        S.baked3dDataUrl = dataUrl;
        S.hasPaint = true;
        updateNext();
        toast('3B model fotoğrafa sabitlendi! “Devam →” ile sonuca geçebilirsiniz.');
      }
    });
  }

  $('cadPosX').addEventListener('input', (e) => { S.cadPosX = +e.target.value; $('cadPosXOut').textContent = S.cadPosX.toFixed(2) + ' m'; syncThreeStudio(); });
  $('cadPosY').addEventListener('input', (e) => { S.cadPosY = +e.target.value; $('cadPosYOut').textContent = S.cadPosY.toFixed(2) + ' m'; syncThreeStudio(); });
  $('cadRotY').addEventListener('input', (e) => { S.cadRotY = +e.target.value; $('cadRotYOut').textContent = S.cadRotY + '°'; syncThreeStudio(); });
  $('cadScale3d').addEventListener('input', (e) => { S.cadScale3d = +e.target.value; $('cadScale3dOut').textContent = '%' + Math.round(S.cadScale3d * 100); syncThreeStudio(); });
  $('cadPhotoDepth').addEventListener('input', (e) => {
    S.cadPhotoDepth = +e.target.value;
    $('cadPhotoDepthOut').textContent = Math.round(S.cadPhotoDepth * 100) + '%';
    if (img && S.viewMode === 'free' && window.ThreeStudio) window.ThreeStudio.setPhotoMode(img, 'free', S.cadPhotoDepth);
  });

  if ($('threeFold4')) {
    $('threeFold4').addEventListener('input', (e) => {
      S.cadFold = +e.target.value;
      syncCadPanelUI();
    });
  }

  function syncCadPanelUI() {
    if (!$('cadPanel')) return;
    const en = Math.max(10, +$('widthCm').value || 300);
    const boy = Math.max(10, +$('heightCm').value || 220);
    $('cadWidthRange').value = Math.min(800, Math.max(60, en));
    $('cadWidthNum').value = en;
    $('cadWidthOut').textContent = en + ' cm';
    $('cadHeightRange').value = Math.min(400, Math.max(60, boy));
    $('cadHeightNum').value = boy;
    $('cadHeightOut').textContent = boy + ' cm';

    const counts = getEffectivePanelCounts(S.tool === '3d-l' ? 2 : 1);
    const totalP = counts.reduce((a, b) => a + b, 0);
    $('cadPanelsRange').value = S.cadPanels;
    $('cadPanelsOut').textContent = S.cadPanels === 0 ? 'Oto (' + totalP + ' Kanat)' : S.cadPanels + ' Kanat';
    $('cadRailRange').value = S.cadRailMm;
    $('cadRailOut').textContent = S.cadRailMm + ' mm';
    $('cadFoldRange').value = S.cadFold;
    $('cadFoldOut').textContent = S.cadFold === 0 ? '%0 (Kapalı)' : '%' + S.cadFold + ' Açık';
    $('cadGlossRange').value = S.cadGloss;
    $('cadGlossOut').textContent = '%' + S.cadGloss;
    $('cadDimsChk').checked = S.cadDims;

    if ($('threeTopoGroup')) $('threeTopoGroup').hidden = (S.cat && S.cat !== 'balkon');
    $('cadLWidths').hidden = ((S.cat && S.cat !== 'balkon') || (S.tool !== '3d-l' && S.cadTopo !== 'L'));
    $('cadLeftCm').value = S.cadLeftCm;
    $('cadRightCm').value = S.cadRightCm;

    const m2 = ((en * boy) / 10000).toFixed(2).replace('.', ',');
    const perKanat = Math.round(en / Math.max(1, totalP));
    $('cadLiveSummary').textContent = 'Alan: ' + m2 + ' m² • ' + totalP + ' Kanat (~' + perKanat + ' cm/kanat) • Baza: ' + S.cadRailMm + ' mm';
    if ($('threeFold4')) $('threeFold4').value = S.cadFold;
    syncThreeStudio();
  }

  function syncCadFromStep3() {
    const en = +$('widthCm').value || 300;
    if (S.tool === '3d-l') {
      const sum = Math.max(60, S.cadLeftCm + S.cadRightCm);
      const r = S.cadLeftCm / sum;
      S.cadLeftCm = Math.max(30, Math.round(en * r));
      S.cadRightCm = Math.max(30, en - S.cadLeftCm);
    }
    syncCadPanelUI();
    if (img) render();
  }

  function bindCadDimPair(rangeId, numId, targetId) {
    const syncVal = (raw) => {
      const v = Math.max(10, Math.min(1000, +raw || 10));
      $(targetId).value = v;
      if (targetId === 'widthCm' && S.autoSize) setAutoSize(false, false);
      if (targetId === 'widthCm' && S.tool === '3d-l') {
        const sum = Math.max(60, S.cadLeftCm + S.cadRightCm);
        const r = S.cadLeftCm / sum;
        S.cadLeftCm = Math.max(30, Math.round(v * r));
        S.cadRightCm = Math.max(30, v - S.cadLeftCm);
      }
      areaHint(); updateNext(); syncCadPanelUI();
      if (img) render();
    };
    $(rangeId).addEventListener('input', (e) => syncVal(e.target.value));
    $(numId).addEventListener('input', (e) => syncVal(e.target.value));
  }
  bindCadDimPair('cadWidthRange', 'cadWidthNum', 'widthCm');
  bindCadDimPair('cadHeightRange', 'cadHeightNum', 'heightCm');

  $('cadPanelsRange').addEventListener('input', (e) => { S.cadPanels = +e.target.value; syncCadPanelUI(); if (img) render(); });
  $('cadRailRange').addEventListener('input', (e) => { S.cadRailMm = +e.target.value; syncCadPanelUI(); if (img) render(); });
  $('cadFoldRange').addEventListener('input', (e) => { S.cadFold = +e.target.value; syncCadPanelUI(); if (img) render(); });
  $('cadGlossRange').addEventListener('input', (e) => { S.cadGloss = +e.target.value; syncCadPanelUI(); if (img) render(); });
  $('cadDimsChk').addEventListener('change', (e) => { S.cadDims = e.target.checked; if (img) render(); });

  ['cadLeftCm', 'cadRightCm'].forEach((id) => $(id).addEventListener('input', () => {
    if (S.autoSize) setAutoSize(false, false);
    S.cadLeftCm = Math.max(30, +$('cadLeftCm').value || 180);
    S.cadRightCm = Math.max(30, +$('cadRightCm').value || 120);
    $('widthCm').value = S.cadLeftCm + S.cadRightCm;
    areaHint(); updateNext(); syncCadPanelUI();
    if (img) render();
  }));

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

    if (S.quads && S.quads.length) {
      const sistem = S.sel.sistem || 'katlanir-antrasit';
      const st = getProfileStyle(sistem);
      const panelCounts = getEffectivePanelCounts(S.quads.length);
      S.quads.forEach(([tl, tr, br, bl], idx) => draw3dQuad(rc, tl, tr, br, bl, panelCounts[idx] || panelCounts[0], st, sistem, false));
      if (S.quads.length === 2) {
        const cTop = S.quads[0][1], cBot = S.quads[0][2];
        rc.save();
        rc.strokeStyle = st.fill; rc.lineWidth = 8;
        rc.beginPath(); rc.moveTo(cTop.x, cTop.y); rc.lineTo(cBot.x, cBot.y); rc.stroke();
        rc.strokeStyle = st.hi; rc.lineWidth = 2;
        rc.beginPath(); rc.moveTo(cTop.x - 1, cTop.y); rc.lineTo(cBot.x - 1, cBot.y); rc.stroke();
        rc.restore();
      }
      return;
    }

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

  function setStep4View(mode) {
    $('sliderCompare').hidden = mode !== 'slider';
    $('sideCompare').hidden = mode !== 'side';
    $('threeCompare').hidden = mode !== '3d';
    $('viewSliderBtn').classList.toggle('sel', mode === 'slider');
    $('viewSideBtn').classList.toggle('sel', mode === 'side');
    $('view3dBtn').classList.toggle('sel', mode === '3d');
    if (mode === '3d') { syncThreeStudio(); setTimeout(() => window.ThreeStudio && ThreeStudio.resizeAll(), 40); }
  }
  $('viewSliderBtn').addEventListener('click', () => setStep4View('slider'));
  $('viewSideBtn').addEventListener('click', () => setStep4View('side'));
  $('view3dBtn').addEventListener('click', () => setStep4View('3d'));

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
      S.lastGuide = null;
      let guideDataUrl = S.baked3dDataUrl || null;
      if (!guideDataUrl && window.ThreeStudio && img && (S.tool === '3d-flat' || S.tool === '3d-l')) {
        const prevMode = S.viewMode;
        try {
          if (canMatch() && S.viewMode !== 'match') applyViewMode('match', true);
          syncThreeStudio();
          guideDataUrl = window.ThreeStudio.captureComposite(img, view.width, view.height);
        } catch (e) { guideDataUrl = null; }
        if (prevMode !== S.viewMode) applyViewMode(prevMode, true);
      }
      S.lastGuide = guideDataUrl || null;
      let ai = null;
      if (svc && svc.hasAiKey()) {
        try {
          const inp = await svc.prepareAiInputs(img, mask, guideDataUrl);
          const prompt = svc.buildAiPrompt(S.cat, S.sel, S.selectedCatalog, { en: +$('widthCm').value, boy: +$('heightCm').value });
          ai = await svc.generateAiPreview(inp.originalImageBase64, inp.maskImageBase64, prompt, inp.size, inp.has3dGuide);
          ai.inp = inp;
        } catch (e) { ai = { ok: false, reason: 'hazırlık hatası: ' + e.message }; }
      }
      await wait;
      clearInterval(t);

      showResult(!!(ai && ai.ok));
      let cap = 'Teknik doğrama & cam önizlemesi';
      let badgeTxt = ((S.baked3dDataUrl || S.lastGuide) ? '3B Model + Fotoğraf Birleşimi' : 'Teknik Önizleme') + (S.selectedCatalog ? ' • ' + S.selectedCatalog.title : '');
      if (ai && ai.ok) {
        try {
          await svc.renderAiResult(ai.dataUrl, ai.inp, img, mask, $('maskCanvas'));
          cap = 'AI ile giydirilmiş görsel';
          badgeTxt = 'AI FLUX-2 Klein Render' + (S.selectedCatalog ? ' • ' + S.selectedCatalog.title : '');
        } catch (e) { ai = { ok: false, reason: 'görsel işlenemedi' }; }
      }
      $('renderBadge').classList.remove('warn');
      $('aiAlert').hidden = true;
      if (ai && !ai.ok) {
        console.warn('AI kullanılamadı, teknik render gösterildi:', ai.reason);
        badgeTxt = ((S.baked3dDataUrl || S.lastGuide) ? '3B Model + Fotoğraf Birleşimi' : '3B Teknik Önizleme') + ' (AI Yanıt Vermedi)';
        $('renderBadge').classList.add('warn');
        $('aiAlert').textContent = (/4006|neurons|allocation/i.test(String(ai.reason || ''))
          ? '⚠️ Yapay zekânın günlük ücretsiz kotası doldu (Cloudflare). Yarın yenilenir. Şimdilik fotoğrafa oturtulmuş 3B model birleşimi gösteriliyor.'
          : '⚠️ Yapay zeka sunucusundan yanıt alınamadı (' + (ai.reason || 'Bilinmeyen hata') + '). 3B perspektif teknik önizleme gösteriliyor.');
        $('aiAlert').hidden = false;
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

  function showResult(hasAiResult) {
    const o = $('origCanvas'), r = $('maskCanvas');
    o.width = r.width = view.width; o.height = r.height = view.height;
    o.getContext('2d').drawImage(img, 0, 0, o.width, o.height);

    const fallbackComposite = S.baked3dDataUrl || S.lastGuide;
    if (fallbackComposite && !hasAiResult) {
      const bImg = new Image();
      bImg.onload = () => {
        r.getContext('2d').drawImage(bImg, 0, 0, r.width, r.height);
        syncSliderCanvases();
      };
      bImg.src = fallbackComposite;
    } else {
      renderTechnicalGlass(r);
    }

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
