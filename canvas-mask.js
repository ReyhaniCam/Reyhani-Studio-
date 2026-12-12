(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  /* ---------- Kategori verileri ---------- */
  const COLORS = [
    { id: 'seffaf', ad: 'Şeffaf', rgb: [195, 232, 248], a: 0.24 },
    { id: 'fume', ad: 'Füme', rgb: [38, 43, 52], a: 0.56 },
    { id: 'bronz', ad: 'Bronz', rgb: [145, 96, 52], a: 0.48 },
    { id: 'yesil', ad: 'Yeşil', rgb: [38, 118, 88], a: 0.46 }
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
  const S = { step: 1, cat: null, color: COLORS[0], hasImage: false, hasPaint: false, brush: 30, sel: {} };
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

    /* Sol (%20) ve sağ (%80) bölgeden üst/alt kenar eğimini hesapla */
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
    return {
      minX, minY, maxX, maxY, w: bw, h: bh,
      topY: (x) => clamp(yTopL + (yTopR - yTopL) * ((x - xL) / span), minY, maxY),
      botY: (x) => clamp(yBotL + (yBotR - yBotL) * ((x - xL) / span), minY, maxY)
    };
  }

  function getProfileStyle(sistemId) {
    if (sistemId === 'katlanir-beyaz') return { fill: '#F1F4F8', hi: '#FFFFFF', sh: '#B8C2CC' };
    if (sistemId === 'ahsap') return { fill: '#8B5A2B', hi: '#B57B45', sh: '#4E2F12' };
    return { fill: '#2B3138', hi: '#4A525D', sh: '#14171B' }; // RAL 7016 Antrasit
  }

  function drawRail(ctx, b, isTop, thickness, st) {
    const x0 = b.minX - 4, x1 = b.maxX + 4;
    const y0 = isTop ? b.topY(x0) : b.botY(x0) - thickness;
    const y1 = isTop ? b.topY(x1) : b.botY(x1) - thickness;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1, y1 + thickness);
    ctx.lineTo(x0, y0 + thickness);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, Math.min(y0, y1), 0, Math.max(y0, y1) + thickness);
    grad.addColorStop(0, st.hi);
    grad.addColorStop(0.35, st.fill);
    grad.addColorStop(1, st.sh);
    ctx.fillStyle = grad;
    ctx.fill();

    /* Baza iç kenar gölgesi */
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
    const boyCm = +$('heightCm').value || 150;
    const [R, G, B] = S.color.rgb;
    const isMirror = S.cat === 'ayna';

    /* 1. Temel Cam / Ayna Yüzeyi */
    tc.fillStyle = 'rgba(' + R + ',' + G + ',' + B + ',' + (isMirror ? Math.max(0.42, S.color.a + 0.12) : S.color.a) + ')';
    tc.fillRect(b.minX, b.minY, b.w, b.h);

    /* 2. Çapraz Mimari Işık & Gökyüzü Yansıması */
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

    /* İnce diyagonal cam parlaması şeritleri */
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

    /* 2b. Fotoğraftan gerçek ortam yansıması (yatay aynalanmış, bulanık) */
    tc.save();
    tc.beginPath(); tc.rect(b.minX, b.minY, b.w, b.h); tc.clip();
    tc.globalAlpha = isMirror ? 0.40 : 0.17;
    tc.filter = 'blur(14px) saturate(1.2)';
    tc.translate(b.minX + b.maxX, 0); tc.scale(-1, 1);
    tc.drawImage(img, 0, 0, w, h);
    tc.restore();
    /* Üst ve alt kenarda hafif derinlik gölgesi */
    const dep = tc.createLinearGradient(0, b.minY, 0, b.maxY);
    dep.addColorStop(0, 'rgba(0,0,0,0.16)'); dep.addColorStop(0.12, 'rgba(0,0,0,0)');
    dep.addColorStop(0.88, 'rgba(0,0,0,0)'); dep.addColorStop(1, 'rgba(0,0,0,0.14)');
    tc.fillStyle = dep; tc.fillRect(b.minX, b.minY, b.w, b.h);

    /* 3. Kategoriye Özel Teknik İmalat Detayları */
    if (S.cat === 'balkon') {
      const sistem = S.sel.sistem || 'katlanir-beyaz';
      const st = getProfileStyle(sistem);
      const isSurme = sistem === 'surme-antrasit';
      const railH = Math.max(7, Math.min(20, Math.round(b.h * 0.055)));
      const panels = Math.max(2, Math.min(14, Math.round(enCm / (isSurme ? 85 : 60))));

      /* Dikey H-Fitil veya Sürme Kasa Bölmeleri */
      for (let i = 1; i < panels; i++) {
        const px = b.minX + (b.w * i) / panels;
        const py0 = b.topY(px), py1 = b.botY(px);

        if (isSurme) {
          tc.fillStyle = st.fill;
          tc.fillRect(px - 3, py0, 6, py1 - py0);
          tc.fillStyle = st.hi;
          tc.fillRect(px - 1, py0, 1.5, py1 - py0);
        } else {
          /* Şeffaf polikarbonat H-fitil */
          tc.fillStyle = 'rgba(225, 245, 255, 0.42)';
          tc.fillRect(px - 2, py0, 4, py1 - py0);
          tc.fillStyle = 'rgba(255, 255, 255, 0.72)';
          tc.fillRect(px - 0.5, py0, 1, py1 - py0);
          tc.fillStyle = 'rgba(15, 30, 45, 0.22)';
          tc.fillRect(px + 1.5, py0, 0.8, py1 - py0);
        }
      }

      /* Üst ve Alt Alüminyum Baza Profilleri */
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
          /* 45° Baklava V-Derz + Bizote Parlaması */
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
      /* 8-10 mm Temperli Rodaj / Bizote Parlak Kenar */
      tc.strokeStyle = 'rgba(215, 245, 255, 0.72)';
      tc.lineWidth = S.sel.islem === 'radus' ? 4 : 2.5;
      tc.strokeRect(b.minX + 2, b.minY + 2, b.w - 4, b.h - 4);
    }

    /* 4. Maske Alanıyla Kırp (duvar ve çevre piksellerine taşmaz) */
    const clipMask = document.createElement('canvas');
    clipMask.width = w; clipMask.height = h;
    const cmCtx = clipMask.getContext('2d');
    cmCtx.filter = 'blur(1.5px)';
    cmCtx.drawImage(mask, 0, 0, w, h);

    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(clipMask, 0, 0, w, h);

    rc.drawImage(tech, 0, 0, w, h);
  }

  /* ---------- Adım 4: Önizleme ve sonuç ---------- */
  let busy = false, techSnap = null, aiSnap = null;
  function setView(v) {
    const src = v === 'ai' && aiSnap ? aiSnap : techSnap; if (!src) return;
    const rc = $('maskCanvas'), c = rc.getContext('2d');
    c.clearRect(0, 0, rc.width, rc.height); c.drawImage(src, 0, 0);
    $('viewTech').classList.toggle('on', v !== 'ai'); $('viewAi').classList.toggle('on', v === 'ai');
    $('maskCaption').textContent = v === 'ai' ? 'AI ile giydirilmiş görsel (deneysel)' : 'Teknik doğrama & cam önizlemesi';
  }
  $('viewTech').addEventListener('click', () => setView('tech'));
  $('viewAi').addEventListener('click', () => setView('ai'));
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
      const msgs = ['Alan analiz ediliyor…', 'Profiller yerleştiriliyor…', 'Cam render alınıyor…'];
      let i = 0; $('loadingText').textContent = msgs[0];
      t = setInterval(() => { $('loadingText').textContent = msgs[++i % msgs.length]; }, 800);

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
          const prompt = svc.buildAiPrompt(S.cat, S.sel);
          ai = await svc.generateAiPreview(inp.originalImageBase64, inp.maskImageBase64, prompt, inp.size);
          ai.inp = inp;
        } catch (e) { ai = { ok: false, reason: 'hazırlık hatası: ' + e.message }; }
      }
      await wait;
      clearInterval(t);

      showResult();
      let cap = 'Teknik doğrama & cam önizlemesi';
      const rc = $('maskCanvas'), snap = () => { const c = document.createElement('canvas'); c.width = rc.width; c.height = rc.height; c.getContext('2d').drawImage(rc, 0, 0); return c; };
      techSnap = snap(); aiSnap = null; $('viewSeg').hidden = true;
      if (ai && ai.ok) {
        try {
          await svc.renderAiResult(ai.dataUrl, ai.inp, img, mask, rc);
          aiSnap = snap();
          setView('tech');
          $('viewSeg').hidden = false;
        } catch (e) { ai = { ok: false, reason: 'görsel işlenemedi' }; }
      }
      if (ai && !ai.ok) {
        console.warn('AI kullanılamadı, teknik render gösterildi:', ai.reason);
      }
      if (!aiSnap) $('maskCaption').textContent = cap;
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
    window.open(buildWhatsAppUrl(lead, S.est), '_blank', 'noopener');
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

  go(1);
})();
