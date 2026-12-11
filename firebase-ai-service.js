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

  const AI_DESC = {
    balkon: {
      renk: {
        seffaf: 'crystal clear transparent tempered glass panels showing the outdoor view clearly',
        fume: 'modern smoked grey tinted tempered glass panels with subtle dark reflections',
        bronz: 'warm bronze tinted tempered glass panels with natural reflections',
        yesil: 'light green tinted architectural glass panels',
        konfor: 'insulated double-glazed low-e solar control glass panels'
      },
      sistem: {
        'katlanir-beyaz': 'frameless folding glass balcony system with top and bottom white powder-coated aluminum rail tracks and vertical transparent silicone seals between glass panes',
        'katlanir-antrasit': 'frameless folding glass balcony system with top and bottom matte anthracite grey (RAL 7016) aluminum rail tracks and slim vertical joints between glass panels',
        'surme-antrasit': 'sliding glass balcony enclosure system with sleek anthracite grey aluminum frames and overlapping glass panels',
        ahsap: 'folding glass balcony system with realistic oak wood-grain aluminum rail profiles'
      }
    },
    ayna: {
      renk: {
        flotal: 'high-clarity silver float wall mirror reflecting the room interior accurately',
        fume: 'modern smoked grey tinted decorative wall mirror',
        bronz: 'warm bronze tinted luxury decorative wall mirror'
      },
      iscilik: {
        rodajli: 'frameless rectangular mirror with clean flat-polished edges',
        bizoteli: 'frameless mirror with wide angled beveled edges',
        baklava: 'luxury diamond-pattern beveled mirror tiles arranged seamlessly on the wall',
        led: 'modern wall mirror with soft warm white indirect LED backlighting glowing onto the wall'
      }
    },
    masa: {
      renk: {
        '8-seffaf': '8mm crystal clear tempered glass tabletop resting cleanly on the table',
        '8-fume': '8mm smoked grey tinted tempered glass tabletop',
        '10-seffaf': 'thick 10mm clear tempered glass tabletop with polished edges',
        '10-fume': 'thick 10mm smoked bronze tempered glass tabletop'
      },
      islem: {
        rodaj: 'with straight machine-polished edges',
        radus: 'with smoothly rounded corners and beveled edges'
      }
    },
    vitrin: {
      tip: {
        temperli10: '10mm frameless tempered glass shopfront window with slim stainless steel floor and ceiling channels',
        lamine: 'heavy-duty laminated safety glass commercial storefront facade',
        kapi: 'frameless tempered glass commercial entrance door with brushed stainless steel patch fittings and long pull handle'
      },
      renk: {
        seffaf: 'ultra-clear transparent glass',
        fume: 'dark smoked tinted architectural glass'
      }
    }
  };

  window.StudioService = {
    hasAiKey: () => AYARLAR.AI_KOPRU_URL.startsWith('https://'),
    debug: () => true,

    useQuota: async () => ({ ok: true, left: 999 }),

    buildQuotaWaUrl: (est) => {
      const metin = 'Merhaba Reyhani Cam, günlük tasarım limitime ulaştım. ' + (est && est.ok ? (est.modulAd + ' (' + est.en + 'x' + est.boy + ' cm) için ') : '') + 'teklif almak istiyorum.';
      return 'https://wa.me/' + AYARLAR.whatsapp + '?text=' + encodeURIComponent(metin);
    },

    buildAiPrompt: (catId, sel) => {
      const d = AI_DESC[catId] || {}, s = sel || {};
      return Object.keys(d).map(k => d[k][s[k]] || '').filter(Boolean).join(', ');
    },

    prepareAiInputs: (img, mask) => {
      const scale = Math.min(1, 1024 / mask.width);
      const w = Math.round(mask.width * scale);
      const h = Math.round(mask.height * scale);

      const c1 = document.createElement('canvas'); c1.width = w; c1.height = h;
      c1.getContext('2d').drawImage(img, 0, 0, w, h);

      const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
      const ctx2 = c2.getContext('2d');
      ctx2.drawImage(mask, 0, 0, w, h);
      const mData = ctx2.getImageData(0, 0, w, h);
      const out = ctx2.createImageData(w, h);
      for (let i = 0; i < mData.data.length; i += 4) {
        const isWhite = mData.data[i + 3] > 20;
        out.data[i] = out.data[i + 1] = out.data[i + 2] = isWhite ? 255 : 0;
        out.data[i + 3] = 255;
      }
      ctx2.putImageData(out, 0, 0);

      return { originalImageBase64: c1.toDataURL('image/jpeg', 0.9), maskImageBase64: c2.toDataURL('image/png'), size: { w, h } };
    },

    generateAiPreview: async (imageBase64, maskImageBase64, prompt) => {
      try {
        const r = await fetch(AYARLAR.AI_KOPRU_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, imageBase64, maskImageBase64 })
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
