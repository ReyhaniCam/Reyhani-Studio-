(function () {
  'use strict';

  const AYARLAR = {
    whatsapp: '905323160133',
    AI_KOPRU_URL: 'https://reyhani-ai.emirryhni.workers.dev',
    AI_KAPALI: false,        // true = hiçbir yapay zekâ çağrısı yapılmaz
    AI_SAHNE_KAPALI: true,   // true = sahne algılama (Moondream) kapalı, kota yalnızca render'a gider; piksel analizi yeterli
    firebase: {
      apiKey: 'BURAYA_FIREBASE_API_KEY',
      authDomain: 'BURAYA_AUTH_DOMAIN',
      databaseURL: 'BURAYA_DATABASE_URL',
      projectId: 'BURAYA_PROJECT_ID',
      appId: 'BURAYA_APP_ID'
    }
  };

  if (typeof REYHANI_CONFIG !== 'undefined') REYHANI_CONFIG.whatsapp = AYARLAR.whatsapp;

  let db = null;
  try {
    if (typeof firebase !== 'undefined' && AYARLAR.firebase.apiKey !== 'BURAYA_FIREBASE_API_KEY') {
      if (!firebase.apps.length) firebase.initializeApp(AYARLAR.firebase);
      db = firebase.database();
    }
  } catch (e) {}

  /* Teknik İmalat Sözlüğü (profil kalınlığı, RAL kodu, cam kalınlığı, fitil ve aksesuar detayları) */
  const AI_DESC = {
    balkon: {
      renk: {
        seffaf: '8mm crystal-clear monolithic tempered glass panels with subtle green edge tint and natural exterior visibility',
        fume: '8mm smoked euro-grey tinted tempered glass panels with crisp architectural daylight reflections',
        bronz: '8mm warm bronze tinted tempered glass panels with subtle metallic reflections',
        yesil: '8mm light bottle-green architectural tinted tempered glass panels',
        konfor: '24mm (4+16+4mm) insulated double-glazed Low-E solar-control glass panels with black warm-edge spacer bars'
      },
      sistem: {
        'katlanir-beyaz': 'frameless folding glass balcony system with 35mm-thick top and bottom powder-coated pure white (RAL 9016) aluminum base tracks, 2mm vertical transparent polycarbonate H-profile seals between 60cm wide glass panes, and concealed stainless steel pivot hinges',
        'katlanir-antrasit': 'frameless folding glass balcony system with 35mm-thick top and bottom matte anthracite grey (RAL 7016) powder-coated aluminum base tracks, 2mm vertical transparent polycarbonate H-profile seals between 60cm wide glass panes, and integrated water drainage channels',
        'surme-antrasit': 'multi-track sliding glass balcony enclosure with slim 28mm matte anthracite grey (RAL 7016) aluminum sash profiles, overlapping tempered glass panels, brushed aluminum interlock stiles, and recessed bottom roller track',
        'giyotin-antrasit': 'motorized vertical guillotine glass balcony system with heavy-duty matte anthracite (RAL 7016) aluminum side channels, slim horizontal aluminum sash bars, and sleek architectural glass panels',
        ahsap: 'folding glass balcony system with realistic golden oak wood-grain transfer-coated aluminum top and bottom 35mm base tracks and vertical transparent polycarbonate H-gasket seals between glass panes'
      }
    },
    ayna: {
      renk: {
        flotal: '4mm high-clarity silver float wall mirror (Flotal) reflecting the room interior accurately without distortion',
        fume: '4mm smoked euro-grey tinted decorative wall mirror with deep moody reflection',
        bronz: '4mm warm bronze tinted luxury decorative wall mirror with rich reflection'
      },
      iscilik: {
        rodajli: 'frameless rectangular wall mirror with precision 45-degree machine-polished flat edges (rodaj)',
        bizoteli: 'frameless wall mirror with wide 20mm angled perimeter bevel (bizote) catching ambient light',
        baklava: 'bespoke diamond-pattern (baklava dilim) beveled mirror tiles with 15mm perimeter bevels, crisp 1mm V-groove joints, and symmetrical grid alignment',
        led: 'modern floating wall mirror with recessed 3000K warm-white indirect perimeter LED backlighting casting a soft halo onto the wall'
      }
    },
    masa: {
      renk: {
        '8-seffaf': '8mm ultra-clear tempered glass tabletop resting cleanly on the table with visible polished edge',
        '8-fume': '8mm smoked grey-bronze tinted tempered glass tabletop',
        '10-seffaf': 'heavy-duty 10mm thick clear tempered glass tabletop with crisp polished glass edge',
        '10-fume': 'heavy-duty 10mm thick smoked bronze tempered glass tabletop with polished edge'
      },
      islem: {
        rodaj: 'with precision straight machine-polished flat edges (düz rodaj) and clean 90-degree corners',
        radus: 'with smoothly rounded R20 radius corners and 10mm beveled edges (bizote)'
      }
    },
    vitrin: {
      tip: {
        temperli10: '10mm monolithic tempered glass shopfront facade mounted in 40mm slim anodized aluminum U-channels at floor and ceiling with 3mm clear structural silicone vertical butt joints',
        lamine: '10.76mm (5+5mm PVB) laminated safety glass commercial storefront facade with heavy-duty matte anthracite (RAL 7016) aluminum perimeter framing',
        kapi: '10mm frameless tempered glass commercial entrance door with brushed 304 stainless steel top and bottom patch fittings, hydraulic floor closer, and 120cm vertical tubular stainless steel pull handle'
      },
      renk: {
        seffaf: 'ultra-clear high-transparency low-iron architectural glass',
        fume: 'dark smoked reflective architectural storefront glass'
      }
    }
  };

  /* Kategori ve seçime göre GitHub Pages üzerindeki yedek referans montaj fotoğrafı eşlemesi */
  const REF_MAP = {
    balkon: (sel) => (sel && sel.sistem === 'surme-antrasit') ? 'refs/balkon-surme.jpg' : 'refs/balkon-katlanir.jpg',
    vitrin: () => 'refs/vitrin-aluminyum.jpg',
    ayna: () => 'refs/ayna-dekoratif.jpg',
    masa: () => 'refs/masa-cami.jpg'
  };

  let aiSceneBlocked = false;
  let lastContext = { catId: null, sel: {}, catalogItem: null };
  const refCache = {};

  function resizeImageToDataUrl(imgSource, maxDim, quality) {
    const scale = Math.min(1, maxDim / Math.max(imgSource.naturalWidth || imgSource.width, imgSource.naturalHeight || imgSource.height));
    const w = Math.max(1, Math.round((imgSource.naturalWidth || imgSource.width) * scale));
    const h = Math.max(1, Math.round((imgSource.naturalHeight || imgSource.height) * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(imgSource, 0, 0, w, h);
    return c.toDataURL('image/jpeg', quality || 0.88);
  }

  async function fileToResizedDataUrl(file, maxDim) {
    const url = URL.createObjectURL(file);
    try {
      return await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => {
          URL.revokeObjectURL(url);
          resolve(resizeImageToDataUrl(im, maxDim || 512, 0.88));
        };
        im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Görsel okunamadı')); };
        im.src = url;
      });
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
  }

  /* Hazır seri seçildiğinde ve refs/ klasöründe fotoğraf yoksa gerçekçi mimari referans üretir */
  function generateBuiltinRefImage(catalogItem) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, '#d8d5cf'); bg.addColorStop(0.65, '#c7c2ba'); bg.addColorStop(1, '#9c968d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 512);

    /* İç mekan perde / derinlik silüeti */
    for (let x = 40; x < 472; x += 22) {
      ctx.fillStyle = (x % 44 === 0) ? 'rgba(255,255,255,0.22)' : 'rgba(90,85,78,0.08)';
      ctx.fillRect(x, 54, 12, 404);
    }

    const accent = (catalogItem && catalogItem.accent) || '#2B3138';
    const glass = (catalogItem && catalogItem.glass) || 'rgba(35,50,62,0.38)';

    ctx.fillStyle = glass;
    ctx.fillRect(24, 36, 464, 440);

    /* Diyagonal cam yansıması */
    const refl = ctx.createLinearGradient(24, 36, 488, 476);
    refl.addColorStop(0, 'rgba(255,255,255,0.22)');
    refl.addColorStop(0.45, 'rgba(255,255,255,0.04)');
    refl.addColorStop(0.55, 'rgba(255,255,255,0.16)');
    refl.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = refl;
    ctx.fillRect(24, 36, 464, 440);

    /* Alüminyum üst, alt baza ve yan dikmeler */
    ctx.fillStyle = accent;
    ctx.fillRect(18, 24, 476, 26);
    ctx.fillRect(18, 462, 476, 26);
    ctx.fillRect(18, 24, 16, 464);
    ctx.fillRect(478, 24, 16, 464);

    if (catalogItem && catalogItem.sistem === 'giyotin-antrasit') {
      ctx.fillRect(24, 180, 464, 14);
      ctx.fillRect(24, 330, 464, 14);
    } else {
      const isSurme = catalogItem && catalogItem.sistem === 'surme-antrasit';
      for (let i = 1; i <= 4; i++) {
        const x = 34 + (444 * i) / 5;
        ctx.fillStyle = isSurme ? accent : 'rgba(235,248,255,0.65)';
        ctx.fillRect(x - (isSurme ? 5 : 2), 50, isSurme ? 10 : 4, 412);
      }
    }
    return c.toDataURL('image/jpeg', 0.90);
  }

  async function loadReferenceBase64(catId, sel) {
    if (lastContext.catalogItem) {
      if (lastContext.catalogItem.imageDataUrl) return lastContext.catalogItem.imageDataUrl;
      if (lastContext.catalogItem.builtin) return generateBuiltinRefImage(lastContext.catalogItem);
    }

    const resolver = REF_MAP[catId];
    const itemPath = lastContext.catalogItem && lastContext.catalogItem.refPath;
    if (!resolver && !itemPath) return null;
    const path = itemPath || resolver(sel);
    if (!path) return null;
    if (Object.prototype.hasOwnProperty.call(refCache, path)) return refCache[path];

    try {
      const res = await fetch(path, { cache: 'force-cache' });
      if (!res.ok) { refCache[path] = null; return null; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      const dataUrl = await new Promise((resolve) => {
        const im = new Image();
        im.onload = () => {
          URL.revokeObjectURL(url);
          resolve(resizeImageToDataUrl(im, 512, 0.88));
        };
        im.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
        im.src = url;
      });

      refCache[path] = dataUrl;
      return dataUrl;
    } catch (e) {
      return null;
    }
  }

  /* ---------- Katalog Kalıcı Depolama (IndexedDB + localStorage + Opsiyonel Firebase & catalog-data.json) ---------- */
  const DB_NAME = 'ReyhaniCatalogDB';
  const STORE_NAME = 'catalogs';
  const LS_KEY = 'reyhani_user_catalogs_v1';

  function openCatalogDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('no-idb'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const idb = e.target.result;
        if (!idb.objectStoreNames.contains(STORE_NAME)) {
          idb.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function getUserCatalogs() {
    let localItems = [];
    try {
      const idb = await openCatalogDb();
      localItems = await new Promise((resolve, reject) => {
        const tx = idb.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      try { localItems = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (_) { localItems = []; }
    }

    /* Firebase aktifse buluttaki katalogları da birleştir */
    if (db) {
      try {
        const snap = await db.ref('studio_kataloglar').once('value');
        const val = snap.val();
        if (val) {
          const map = new Map(localItems.map((x) => [x.id, x]));
          Object.values(val).forEach((item) => { if (item && item.id && !map.has(item.id)) map.set(item.id, item); });
          localItems = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        }
      } catch (e) {}
    }

    /* Opsiyonel repo içi catalog-data.json desteği */
    try {
      const res = await fetch('catalog-data.json', { cache: 'no-cache' });
      if (res.ok) {
        const jsonList = await res.json();
        if (Array.isArray(jsonList)) {
          const map = new Map(localItems.map((x) => [x.id, x]));
          jsonList.forEach((item) => { if (item && item.id && !map.has(item.id)) map.set(item.id, item); });
          localItems = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        }
      }
    } catch (e) {}

    return localItems;
  }

  async function saveUserCatalogItem(item) {
    if (db) {
      try { await db.ref('studio_kataloglar/' + item.id).set(item); } catch (e) {}
    }
    try {
      const idb = await openCatalogDb();
      await new Promise((resolve, reject) => {
        const tx = idb.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch (e) {
      try {
        const list = JSON.parse(localStorage.getItem(LS_KEY) || '[]').filter((x) => x.id !== item.id);
        list.unshift(item);
        localStorage.setItem(LS_KEY, JSON.stringify(list));
        return true;
      } catch (_) { return false; }
    }
  }

  async function removeUserCatalogItem(id) {
    if (db) {
      try { await db.ref('studio_kataloglar/' + id).remove(); } catch (e) {}
    }
    try {
      const idb = await openCatalogDb();
      await new Promise((resolve, reject) => {
        const tx = idb.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch (e) {
      try {
        const list = JSON.parse(localStorage.getItem(LS_KEY) || '[]').filter((x) => x.id !== id);
        localStorage.setItem(LS_KEY, JSON.stringify(list));
        return true;
      } catch (_) { return false; }
    }
  }

  window.StudioService = {
    hasAiKey: () => !AYARLAR.AI_KAPALI && AYARLAR.AI_KOPRU_URL.startsWith('https://'),
    debug: () => true,

    useQuota: async () => ({ ok: true, left: 999 }),

    buildQuotaWaUrl: (est) => {
      const metin = 'Merhaba Reyhani Cam, günlük tasarım limitime ulaştım. ' + (est && est.ok ? (est.modulAd + ' (' + est.en + 'x' + est.boy + ' cm) için ') : '') + 'teklif almak istiyorum.';
      return 'https://wa.me/' + AYARLAR.whatsapp + '?text=' + encodeURIComponent(metin);
    },

    /* Katalog API */
    getAllCatalogs: async () => {
      const userItems = await getUserCatalogs();
      const defaults = (typeof REYHANI_DEFAULT_CATALOG !== 'undefined') ? REYHANI_DEFAULT_CATALOG : [];
      return userItems.concat(defaults);
    },

    addCatalogItem: async ({ file, title, cat, spec, promptDesc, sistem, renk }) => {
      const imageDataUrl = file ? await fileToResizedDataUrl(file, 512) : null;
      const item = {
        id: 'cat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        builtin: false,
        cat: cat || 'balkon',
        sistem: sistem || '',
        renk: renk || '',
        title: (title || 'Alüminyum Cam Balkon Çalışmamız').trim(),
        spec: (spec || 'Özel Alüminyum Profil • Temperli Cam').trim(),
        promptDesc: (promptDesc || spec || title || '').trim(),
        imageDataUrl,
        createdAt: Date.now()
      };
      const ok = await saveUserCatalogItem(item);
      if (!ok) throw new Error('Katalog tarayıcı belleğine kaydedilemedi.');
      return item;
    },

    exportCatalogsJson: async () => {
      const all = await getUserCatalogs();
      return JSON.stringify(all, null, 2);
    },

    importCatalogsJson: async (jsonText) => {
      const list = JSON.parse(jsonText);
      if (!Array.isArray(list)) throw new Error('Geçersiz katalog JSON formatı.');
      let count = 0;
      for (const item of list) {
        if (item && item.title) {
          if (!item.id) item.id = 'cat-' + Date.now() + '-' + count;
          item.builtin = false;
          await saveUserCatalogItem(item);
          count++;
        }
      }
      return count;
    },

    deleteCatalogItem: async (id) => removeUserCatalogItem(id),

    fileToResizedDataUrl,

    buildAiPrompt: (catId, sel, catalogItem, dims) => {
      lastContext = { catId: catId || null, sel: sel || {}, catalogItem: catalogItem || null };
      const d = AI_DESC[catId] || {}, s = sel || {};
      const baseParts = Object.keys(d).map(k => (d[k] && d[k][s[k]]) || '').filter(Boolean);
      if (catId === 'balkon' && dims && dims.en) {
        const isSurme = s.sistem === 'surme-antrasit';
        const panels = Math.max(2, Math.min(12, Math.round(dims.en / (isSurme ? 85 : 60))));
        baseParts.push('divided evenly into ' + panels + ' vertical glass panels spanning full width of the opening');
      }
      if (catalogItem && catalogItem.promptDesc) {
        baseParts.push('matching aluminum profile color and glass finish of: ' + catalogItem.promptDesc);
      }
      return baseParts.join(', ');
    },

    /* 3B rehber varsa 1024px birleşik görseli, yoksa yarı saydam #FF00FF maskeli görseli üretir */
    prepareAiInputs: async (img, mask, guideDataUrl) => {
      const inScale = Math.min(1, 1024 / Math.max(mask.width, mask.height));
      const w = Math.max(16, Math.round(mask.width * inScale));
      const h = Math.max(16, Math.round(mask.height * inScale));

      const c1 = document.createElement('canvas'); c1.width = w; c1.height = h;
      const ctx1 = c1.getContext('2d', { willReadFrequently: true });

      const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
      const ctx2 = c2.getContext('2d', { willReadFrequently: true });
      ctx2.drawImage(mask, 0, 0, w, h);

      const mData = ctx2.getImageData(0, 0, w, h);
      const outMask = ctx2.createImageData(w, h);
      for (let i = 0; i < mData.data.length; i += 4) {
        const masked = mData.data[i + 3] > 20;
        outMask.data[i] = outMask.data[i + 1] = outMask.data[i + 2] = masked ? 255 : 0;
        outMask.data[i + 3] = 255;
      }
      ctx2.putImageData(outMask, 0, 0);

      let has3dGuide = false;
      if (guideDataUrl) {
        try {
          const gImg = await new Promise((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = reject;
            im.src = guideDataUrl;
          });
          ctx1.drawImage(gImg, 0, 0, w, h);
          has3dGuide = true;
        } catch (e) { has3dGuide = false; }
      }

      if (!has3dGuide) {
        ctx1.drawImage(img, 0, 0, w, h);
        const imgData = ctx1.getImageData(0, 0, w, h);
        /* İç mekan derinliğini ve kenarları kaybetmemek için %70 yarı saydam magenta uygula */
        const alpha = 0.70;
        for (let i = 0; i < mData.data.length; i += 4) {
          if (mData.data[i + 3] > 20) {
            imgData.data[i] = Math.round(imgData.data[i] * (1 - alpha) + 255 * alpha);
            imgData.data[i + 1] = Math.round(imgData.data[i + 1] * (1 - alpha));
            imgData.data[i + 2] = Math.round(imgData.data[i + 2] * (1 - alpha) + 255 * alpha);
            imgData.data[i + 3] = 255;
          }
        }
        ctx1.putImageData(imgData, 0, 0);
      }

      const outScale = Math.min(1, 1024 / Math.max(mask.width, mask.height));
      const outW = Math.max(256, Math.min(1024, Math.round((mask.width * outScale) / 16) * 16));
      const outH = Math.max(256, Math.min(1024, Math.round((mask.height * outScale) / 16) * 16));

      return {
        originalImageBase64: c1.toDataURL('image/jpeg', 0.94),
        maskImageBase64: c2.toDataURL('image/png'),
        has3dGuide,
        size: { w: outW, h: outH }
      };
    },

    generateAiPreview: async (imageBase64, maskImageBase64, prompt, size, has3dGuide) => {
      if (AYARLAR.AI_KAPALI) return { ok: false, reason: 'AI kapalı (ücretsiz mod)' };
      try {
        const refImageBase64 = await loadReferenceBase64(lastContext.catId, lastContext.sel);
        const payload = {
          prompt,
          imageBase64,
          maskImageBase64,
          has3dGuide: !!has3dGuide,
          refImageBase64: refImageBase64 || null,
          width: size && size.w ? size.w : 1024,
          height: size && size.h ? size.h : 768
        };

        const r = await fetch(AYARLAR.AI_KOPRU_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const text = await r.text();
        try {
          return JSON.parse(text);
        } catch (e) {
          return { ok: false, reason: 'Sunucu yaniti gecersiz (' + r.status + ')' };
        }
      } catch (err) {
        return { ok: false, reason: 'Baglanti hatasi: ' + err.message };
      }
    },

    /* Fotoğraftaki balkonun yerini/tipini yapay zekâya sorar (köşe algılama için tohum bilgisi) */
    analyzeScene: async (imageDataUrl, w, h) => {
      if (AYARLAR.AI_KAPALI || AYARLAR.AI_SAHNE_KAPALI || aiSceneBlocked) return { ok: false };   // kota dolduysa tekrar tekrar sorma
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20000);
      try {
        const r = await fetch(AYARLAR.AI_KOPRU_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'scene', imageBase64: imageDataUrl, width: w, height: h }),
          signal: ctl.signal
        });
        const text = await r.text();
        try {
          const j = JSON.parse(text);
          if (j && Array.isArray(j.errors) && j.errors.some((x) => /4006|neurons|allocation/i.test(String(x)))) aiSceneBlocked = true;
          return j;
        } catch (e) { return { ok: false }; }
      } catch (err) {
        return { ok: false };
      } finally {
        clearTimeout(timer);
      }
    },

    /* Sadece boyanan maske alanına AI sonucunu yerleştirir, geri kalan fotoğrafı %100 orijinal tutar */
    renderAiResult: (dataUrl, inp, origImg, mask, targetCanvas) => new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        const w = targetCanvas.width;
        const h = targetCanvas.height;

        const aiLayer = document.createElement('canvas');
        aiLayer.width = w; aiLayer.height = h;
        const aiCtx = aiLayer.getContext('2d');
        aiCtx.drawImage(im, 0, 0, w, h);

        const softMask = document.createElement('canvas');
        softMask.width = w; softMask.height = h;
        const mCtx = softMask.getContext('2d');
        mCtx.filter = 'blur(2px)';
        mCtx.drawImage(mask, 0, 0, w, h);

        aiCtx.globalCompositeOperation = 'destination-in';
        aiCtx.drawImage(softMask, 0, 0, w, h);

        const ctx = targetCanvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(origImg, 0, 0, w, h);
        ctx.drawImage(aiLayer, 0, 0, w, h);
        resolve();
      };
      im.onerror = reject;
      im.src = dataUrl;
    }),

    saveOffer: async (lead, est) => {
      const kayit = {
        musteriAdi: lead.ad, telefon: lead.tel, kategori: est.modulAd,
        referansKatalog: lastContext.catalogItem ? lastContext.catalogItem.title : 'Standart',
        secimler: est.etiketler.map(x => x.grup + ': ' + x.ad).join(' | '),
        enCm: est.en, boyCm: est.boy, netMetrekare: est.netM2,
        tahminiFiyatAraligi: est.text, tarih: new Date().toISOString(), durum: 'Yeni Teklif'
      };
      if (db) {
        try { await db.ref('studio_teklifler').push(kayit); return { ok: true, local: false }; } catch (e) {}
      }
      if (typeof saveQuote === 'function') saveQuote(lead, est);
      return { ok: true, local: true };
    }
  };
})();
