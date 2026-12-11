(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  /* ---------- Kategori verileri ---------- */
  const COLORS = [
    { id: 'seffaf', ad: 'Şeffaf', rgb: [200, 235, 250], a: 0.28 },
    { id: 'fume', ad: 'Füme', rgb: [45, 50, 58], a: 0.55 },
    { id: 'bronz', ad: 'Bronz', rgb: [150, 100, 55], a: 0.5 },
    { id: 'yesil', ad: 'Yeşil', rgb: [40, 120, 90], a: 0.5 }
  ];
  const CATS = {
    balkon: { ad: 'Cam Balkon', tipAd: 'Profil Tipi',
      tipler: ['Çerçevesiz Katlanır Cam Balkon', 'Isıcamlı Sürme Sistem', 'Alüminyum Profilli Sürme', 'Sabit Cam Panel'], en: 400, boy: 240 },
    ayna: { ad: 'Dekoratif Ayna', tipAd: 'İşlem Tipi',
      tipler: ['Düz Kesim', 'Fasetli (Pahlı) Kenar', 'Ledli Işıklı Ayna', 'Çerçeveli Ayna'], en: 80, boy: 160 },
    masa: { ad: 'Masa & Sehpa Camı', tipAd: 'İşlem Tipi',
      tipler: ['Temperli 8 mm - Düz Kenar', 'Temperli 10 mm - Pahlı Kenar', 'Temperli 12 mm - Yuvarlak Köşe', 'Sehpa Camı 6 mm'], en: 120, boy: 80 },
    vitrin: { ad: 'Mağaza Vitrini & Kapı', tipAd: 'Profil Tipi',
      tipler: ['Temperli Vitrin Camı', 'Otomatik Sürme Kapı', 'Menteşeli Temperli Cam Kapı', 'Alüminyum Çerçeveli Vitrin'], en: 200, boy: 250 }
  };

  /* ---------- Durum ---------- */
  const S = { step: 1, cat: null, color: COLORS[0], hasImage: false, hasPaint: false, brush: 30 };
  let img = null;
  const MAX_W = 1280, MAX_UNDO = 25;
  const view = $('paintCanvas'), vctx = view.getContext('2d');
  const mask = document.createElement('canvas'), mctx = mask.getContext('2d', { willReadFrequently: true });
  let undoStack = [], drawing = false, last = null;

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
    $('nextBtn').textContent = n === 3 ? 'Tasarımı Oluştur' : 'Devam';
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
  document.querySelectorAll('#catCards .card').forEach((c) => {
    c.addEventListener('click', () => {
      S.cat = c.dataset.cat;
      document.querySelectorAll('#catCards .card').forEach((x) => x.classList.toggle('sel', x === c));
      buildStep3();
      updateNext();
    });
  });

  /* ---------- Adım 3: Dinamik form ---------- */
  function buildStep3() {
    const c = CATS[S.cat], m = REYHANI_MODULES[S.cat];
    $('catLabel').textContent = 'Seçilen kategori: ' + c.ad;
    $('widthCm').value = c.en;
    $('heightCm').value = c.boy;
    S.sel = {};
    $('optionGroups').innerHTML = m.groups.map((g) => {
      S.sel[g.key] = g.options[0].id;
      return '<fieldset><legend>' + g.ad + '</legend><div class="opts" data-g="' + g.key + '">' +
        g.options.map((o, i) => '<button type="button" class="opt' + (i === 0 ? ' sel' : '') + '" data-id="' + o.id + '">' + o.ad + '</button>').join('') +
        '</div></fieldset>';
    }).join('');
    document.querySelectorAll('#optionGroups .opt').forEach((b) => b.addEventListener('click', () => {
      S.sel[b.parentElement.dataset.g] = b.dataset.id;
      b.parentElement.querySelectorAll('.opt').forEach((x) => x.classList.toggle('sel', x === b));
      updateEstimate();
    }));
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

  /* ---------- Adım 2: Fotoğraf yükleme ---------- */
  const box = $('uploadBox');
  $('fileInput').addEventListener('change', (e) => loadFile(e.target.files[0]));
  $('changePhoto').addEventListener('click', () => { $('stage').hidden = $('tools').hidden = true; box.hidden = false; $('fileInput').value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.remove('drag'); }));
  box.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

  function loadFile(file) {
    if (!file || !file.type.startsWith('image/')) return toast('Lütfen bir fotoğraf dosyası seçin.');
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      img = im;
      const k = Math.min(1, MAX_W / im.naturalWidth);
      const w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
      view.width = mask.width = w; view.height = mask.height = h;
      mctx.clearRect(0, 0, w, h);
      undoStack = []; S.hasPaint = false; S.hasImage = true;
      box.hidden = true; $('stage').hidden = $('tools').hidden = false;
      render(); syncButtons(); updateNext();
    };
    im.onerror = () => toast('Fotoğraf açılamadı. Başka bir dosya deneyin.');
    im.src = url;
  }

  /* ---------- Çizim ---------- */
  function render() {
    vctx.clearRect(0, 0, view.width, view.height);
    vctx.drawImage(img, 0, 0, view.width, view.height);
    vctx.globalAlpha = 0.5;
    vctx.drawImage(mask, 0, 0);
    vctx.globalAlpha = 1;
  }
  function pos(e) {
    const r = view.getBoundingClientRect();
    return { x: (e.clientX - r.left) * view.width / r.width, y: (e.clientY - r.top) * view.height / r.height };
  }
  function dot(p, q) {
    const scale = view.width / view.getBoundingClientRect().width;
    mctx.strokeStyle = mctx.fillStyle = '#1E90FF';
    mctx.lineCap = mctx.lineJoin = 'round';
    mctx.lineWidth = S.brush * scale;
    mctx.beginPath(); mctx.moveTo(q.x, q.y); mctx.lineTo(p.x, p.y); mctx.stroke();
  }
  view.addEventListener('pointerdown', (e) => {
    if (!img) return;
    e.preventDefault();
    view.setPointerCapture(e.pointerId);
    undoStack.push(mctx.getImageData(0, 0, mask.width, mask.height));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    drawing = true; last = pos(e);
    dot(last, last); render();
  });
  view.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    e.preventDefault();
    const p = pos(e); dot(p, last); last = p; render();
  });
  const stop = () => { if (!drawing) return; drawing = false; S.hasPaint = true; syncButtons(); updateNext(); };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => view.addEventListener(ev, stop));
  view.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  $('brushSize').addEventListener('input', (e) => { S.brush = +e.target.value; $('brushOut').textContent = S.brush; });
  $('undoBtn').addEventListener('click', () => {
    if (!undoStack.length) return;
    mctx.putImageData(undoStack.pop(), 0, 0);
    S.hasPaint = hasPixels(); render(); syncButtons(); updateNext();
  });
  $('clearBtn').addEventListener('click', () => {
    undoStack.push(mctx.getImageData(0, 0, mask.width, mask.height));
    mctx.clearRect(0, 0, mask.width, mask.height);
    S.hasPaint = false; render(); syncButtons(); updateNext();
  });
  function hasPixels() {
    const d = mctx.getImageData(0, 0, mask.width, mask.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) return true;
    return false;
  }
  function syncButtons() {
    $('undoBtn').disabled = !undoStack.length;
    $('clearBtn').disabled = !S.hasPaint;
  }

  /* ---------- Adım 4: Sahte üretim ve sonuç ---------- */
  let busy = false;
  async function generate() {
    if (busy) return;
    updateEstimate();
    if (!S.est || !S.est.ok) { toast('Lütfen geçerli bir en ve boy girin.'); return; }
    busy = true; $('nextBtn').disabled = true;
    let t = null;
    const svc = (typeof StudioService !== 'undefined') ? StudioService : null;   // yoksa site yine çalışır
    try {
      go(4);                                              // yükleniyor ekranı hemen açılır
      $('result').hidden = true; $('loading').hidden = false;
      const msgs = ['Alan analiz ediliyor…', 'Cam yerleştiriliyor…', 'Görsel hazırlanıyor…'];
      let i = 0; $('loadingText').textContent = msgs[0];
      t = setInterval(() => { $('loadingText').textContent = msgs[++i % msgs.length]; }, 900);

      let left = null;
      if (svc) {
        const q = await svc.useQuota();                   // günlük 3 hak kontrolü
        if (!q.ok) { clearInterval(t); go(3); showQuotaBlock(); return; }
        left = q.left;
      }

      const wait = new Promise((r) => setTimeout(r, 2700));
      let ai = null;
      if (svc && svc.hasAiKey()) {
        try {
          const inp = svc.prepareAiInputs(img, mask);
          const prompt = svc.buildAiPrompt(S.cat, S.sel);
          ai = await svc.generateAiPreview(inp.originalImageBase64, inp.maskImageBase64, prompt, inp.size);
          ai.inp = inp;
        } catch (e) { ai = { ok: false, reason: 'hazırlık hatası: ' + e.message }; }
      }
      await wait;
      clearInterval(t);

      showResult();                                       // akıllı önizleme HER ZAMAN çizilir (fallback)
      let cap = 'Cam uygulanmış alan (akıllı önizleme)';
      if (ai && ai.ok) {
        try {
          await svc.renderAiResult(ai.dataUrl, ai.inp, img, mask, $('maskCanvas'));
          cap = 'AI ile giydirilmiş görsel';
        } catch (e) { ai = { ok: false, reason: 'görsel işlenemedi' }; }
      }
      if (ai && !ai.ok) {
        console.warn('AI görseli kullanılamadı:', ai.reason);
        if (svc.debug()) cap += ' – AI kullanılamadı: ' + ai.reason;
      }
      $('maskCaption').textContent = cap;
      if (left !== null) toast(left > 0 ? 'Bugün ' + left + ' ücretsiz tasarım hakkınız kaldı.' : 'Bugünkü son ücretsiz tasarım hakkınızı kullandınız.');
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

    // Maske alanını seçilen cam rengiyle boya
    const tint = document.createElement('canvas');
    tint.width = mask.width; tint.height = mask.height;
    const tc = tint.getContext('2d'), [R, G, B] = S.color.rgb;
    tc.drawImage(mask, 0, 0);
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = 'rgb(' + R + ',' + G + ',' + B + ')';
    tc.fillRect(0, 0, tint.width, tint.height);

    const rc = r.getContext('2d');
    rc.drawImage(img, 0, 0, r.width, r.height);
    rc.globalAlpha = S.color.a + 0.15;
    rc.drawImage(tint, 0, 0);
    rc.globalAlpha = 0.18; // cam parlaması
    const gr = rc.createLinearGradient(0, 0, r.width, r.height);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, '#ffffff');
    const g2 = document.createElement('canvas'); g2.width = r.width; g2.height = r.height;
    const gc = g2.getContext('2d'); gc.fillStyle = gr; gc.fillRect(0, 0, g2.width, g2.height);
    gc.globalCompositeOperation = 'destination-in'; gc.drawImage(mask, 0, 0);
    rc.drawImage(g2, 0, 0); rc.globalAlpha = 1;

    updateEstimate();
    const e = S.est;
    const rows = [['Kategori', e.modulAd]]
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
    const r = (typeof StudioService !== 'undefined') ? await StudioService.saveOffer(lead, S.est) : { ok: !!saveQuote(lead, S.est), local: true };
    if (r.ok && !r.local) S.savedKey = key;
    return r;
  }
  $('waBtn').addEventListener('click', () => {
    const lead = readLead(); if (!lead || !S.est || !S.est.ok) return;
    window.open(buildWhatsAppUrl(lead, S.est), '_blank', 'noopener');   // önce aç (popup engeline takılmasın)
    persistOnce(lead);                                                  // kayıt arka planda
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

  go(1);
})();
