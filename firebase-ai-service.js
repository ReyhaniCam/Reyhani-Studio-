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
      renk: { seffaf: 'clear transparent glass', fume: 'smoked grey tinted glass', bronz: 'bronze tinted glass', yesil: 'green tinted glass', konfor: 'low-e insulated double glazing' },
      sistem: { 'katlanir-beyaz': 'folding glass balcony with white aluminum profiles', 'katlanir-antrasit': 'folding glass balcony with anthracite grey profiles', 'surme-antrasit': 'sliding glass balcony with anthracite frames', ahsap: 'glass balcony with wood-grain aluminum profiles' }
    },
    ayna: {
      renk: { flotal: 'clear float mirror', fume: 'smoked grey mirror', bronz: 'bronze tinted mirror' },
      iscilik: { rodajli: 'polished flat edge', bizoteli: 'beveled edge', baklava: 'diamond-cut beveled pattern', led: 'warm backlit LED illumination' }
    },
    masa: {
      renk: { '8-seffaf': '8mm clear tempered glass', '8-fume': '8mm smoked bronze tempered glass', '10-seffaf': '10mm clear tempered glass', '10-fume': '10mm smoked bronze tempered glass' },
      islem: { rodaj: 'polished flat edges', radus: 'rounded corners with beveled edges' }
    },
    vitrin: {
      tip: { temperli10: '10mm tempered glass storefront window', lamine: '5+5mm laminated safety glass storefront', kapi: 'tempered glass door with stainless steel hardware' },
      renk: { seffaf: 'clear transparent', fume: 'smoked reflective tinted' }
    }
  };

  window.StudioService = {
    hasAiKey: () => AYARLAR.AI_KOPRU_URL.startsWith('https://'),
    debug: () => true,

    /* Test süreci için limit kaldırıldı */
    useQuota: async () => {
      return { ok: true, left: 999 };
    },

    buildQuotaWaUrl: (est) => {
      const metin = 'Merhaba Reyhani Cam, günlük tasarım limitime ulaştım. ' + (est && est.ok ? (est.modulAd + ' (' + est.en + 'x' + est.boy + ' cm) için ') : '') + 'teklif almak istiyorum.';
      return 'https://wa.me/' + AYARLAR.whatsapp + '?text=' + encodeURIComponent(metin);
    },

    buildAiPrompt: (catId, sel) => {
      const d = AI_DESC[catId] || {}, s = sel || {};
      const vals = Object.keys(d).map(k => d[k][s[k]] || '').filter(Boolean).join(', ');
      return 'Keep existing walls, room, and lighting unchanged. Inside the white masked area only, realistically install ' + vals + ', natural reflections, photorealistic architectural photo. First image is original, second is black-and-white mask (WHITE = edit area, BLACK = keep untouched).';
    },

    prepareAiInputs: (img, mask) => {
      const scale = Math.min(1, 768 / mask.width);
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

      return { originalImageBase64: c1.toDataURL('image/jpeg', 0.8), maskImageBase64: c2.toDataURL('image/png'), size: { w, h } };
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
          return { ok: false, reason: 'Sunucu yaniti gecersiz (' + r.status + '): ' + text.slice(0, 80) };
        }
      } catch (err) {
        return { ok: false, reason: 'Baglanti engellendi (DNS/Ag): ' + err.message };
      }
    },

    renderAiResult: (dataUrl, inp, origImg, mask, targetCanvas) => new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        const ctx = targetCanvas.getContext('2d');
        ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
        ctx.drawImage(im, 0, 0, targetCanvas.width, targetCanvas.height);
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
