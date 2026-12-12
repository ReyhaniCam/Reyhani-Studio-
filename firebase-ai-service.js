(function () {
  'use strict';

  const AYARLAR = {
    whatsapp: '905323160133',
    AI_KOPRU_URL: 'https://reyhani-ai.emirryhni.workers.dev',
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

  /* Kategori ve seçime göre GitHub Pages üzerindeki referans montaj fotoğrafı eşlemesi */
  const REF_MAP = {
    balkon: (sel) => (sel && sel.sistem === 'surme-antrasit') ? 'refs/balkon-surme.jpg' : 'refs/balkon-katlanir.jpg',
    vitrin: () => 'refs/vitrin-aluminyum.jpg',
    ayna: () => 'refs/ayna-dekoratif.jpg',
    masa: () => 'refs/masa-cami.jpg'
  };

  let lastContext = { catId: null, sel: {} };
  const refCache = {};

  async function loadReferenceBase64(catId, sel) {
    const resolver = REF_MAP[catId];
    if (!resolver) return null;
    const path = resolver(sel);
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
          /* flux-2-dev input_image_2 sınırı: max 512x512 */
          const scale = Math.min(1, 512 / Math.max(im.naturalWidth, im.naturalHeight));
          const w = Math.max(1, Math.round(im.naturalWidth * scale));
          const h = Math.max(1, Math.round(im.naturalHeight * scale));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(im, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.88));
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

  window.StudioService = {
    hasAiKey: () => AYARLAR.AI_KOPRU_URL.startsWith('https://'),
    debug: () => true,

    useQuota: async () => ({ ok: true, left: 999 }),

    buildQuotaWaUrl: (est) => {
      const metin = 'Merhaba Reyhani Cam, günlük tasarım limitime ulaştım. ' + (est && est.ok ? (est.modulAd + ' (' + est.en + 'x' + est.boy + ' cm) için ') : '') + 'teklif almak istiyorum.';
      return 'https://wa.me/' + AYARLAR.whatsapp + '?text=' + encodeURIComponent(metin);
    },

    buildAiPrompt: (catId, sel) => {
      lastContext = { catId: catId || null, sel: sel || {} };
      const d = AI_DESC[catId] || {}, s = sel || {};
      const parts = Object.keys(d).map(k => (d[k] && d[k][s[k]]) || '').filter(Boolean).join(', ');
      return parts;
    },

    prepareAiInputs: (img, mask) => {
      /* flux-2-dev tüm input görselleri <= 512x512 ister */
      const inScale = Math.min(1, 512 / Math.max(mask.width, mask.height));
      const w = Math.max(16, Math.round(mask.width * inScale));
      const h = Math.max(16, Math.round(mask.height * inScale));

      const c1 = document.createElement('canvas'); c1.width = w; c1.height = h;
      c1.getContext('2d').drawImage(img, 0, 0, w, h);

      /* Boyanan alan fotoğrafın üstüne düz macenta basılır (model ayrı maske okuyamaz) */
      const mk = document.createElement('canvas'); mk.width = w; mk.height = h;
      const mc = mk.getContext('2d');
      mc.drawImage(mask, 0, 0, w, h);
      const md = mc.getImageData(0, 0, w, h);
      for (let i = 0; i < md.data.length; i += 4) {
        const on = md.data[i + 3] > 60;
        md.data[i] = 255; md.data[i + 1] = 0; md.data[i + 2] = 255; md.data[i + 3] = on ? 255 : 0;
      }
      mc.putImageData(md, 0, 0);
      c1.getContext('2d').drawImage(mk, 0, 0);

      /* Çıktı boyutu orijinal en-boy oranında, 16'nın katı (256..1024 aralığı) */
      const outScale = Math.min(1, 1024 / Math.max(mask.width, mask.height));
      const outW = Math.max(256, Math.min(1024, Math.round((mask.width * outScale) / 16) * 16));
      const outH = Math.max(256, Math.min(1024, Math.round((mask.height * outScale) / 16) * 16));

      return {
        originalImageBase64: c1.toDataURL('image/png'),
        maskImageBase64: null,
        size: { w: outW, h: outH }
      };
    },

    generateAiPreview: async (imageBase64, maskImageBase64, prompt, size) => {
      try {
        const refImageBase64 = await loadReferenceBase64(lastContext.catId, lastContext.sel);
        const payload = {
          prompt,
          imageBase64,
          maskImageBase64,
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

        /* Yumuşak kenarlı maske uygula */
        const softMask = document.createElement('canvas');
        softMask.width = w; softMask.height = h;
        const mCtx = softMask.getContext('2d');
        mCtx.filter = 'blur(4px)';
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
