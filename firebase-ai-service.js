(function () {
  'use strict';

  /* 1. AYARLAR: WhatsApp ve AI Köprü Adresin Eklendi */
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

  /* WhatsApp numarasını modules-data.js ile eşitle */
  if (typeof REYHANI_CONFIG !== 'undefined') {
    REYHANI_CONFIG.whatsapp = AYARLAR.whatsapp;
  }

  /* Firebase Başlatma */
  let db = null;
  try {
    if (typeof firebase !== 'undefined' && AYARLAR.firebase.apiKey !== 'BURAYA_FIREBASE_API_KEY') {
      if (!firebase.apps.length) firebase.initializeApp(AYARLAR.firebase);
      db = firebase.database();
    }
  } catch (e) { console.warn('Firebase başlatılamadı:', e); }

  /* Kategori ve Seçim Prompt Sözlüğü */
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

  /* Ana Uygulama Bağlantı Servisi */
  window.StudioService = {
    hasAiKey: () => AYARLAR.AI_KOPRU_URL.startsWith('https://'),
    debug: () => true,

    /* Günlük 3 ücretsiz tasarım kotası kontrolü */
    useQuota: async () => {
      const bugun = new Date().toISOString().slice(0, 10);
      const key = 'reyhani_kota_' + bugun;
      const kullanilan = +(localStorage.getItem(key) || 0);
      if (kullanilan >= 3) return { ok: false, left: 0 };
      localStorage.setItem(key, kullanilan + 1);
      return { ok: true, left: 2 - kullanilan };
    },

    buildQuotaWaUrl: (est) => {
      const metin = 'Merhaba Reyhani Cam, günlük tasarım limitime ulaştım. ' +
        (est && est.ok ? (est.modulAd + ' (' + est.en + 'x' + est.boy + ' cm) için ') : '') +
        'detaylı keşif ve teklif almak istiyorum.';
      return 'https://wa.me/' + AYARLAR.whatsapp + '?text=' + encodeURIComponent(metin);
    },

    /* Seçimlerden İngilizce AI komutu üretir */
    buildAiPrompt: (catId, sel) => {
      const d = AI_DESC[catId] || {}, s = sel || {};
      const vals = Object.keys(d).map((k) => d[k][s[k]] || '').filter(Boolean).join(', ');
      return 'Keep existing walls, room, and lighting unchanged. Inside the white masked area only, realistically install ' + vals + ', natural reflections, photorealistic architectural photo. First image is original, second is black-and-white mask (WHITE = edit area, BLACK = keep untouched).';
    },

    /* Orijinal görsel ve siyah-beyaz maskeyi hazırlar */
    prepareAiInputs: (img, mask) => {
      const w = mask.width, h = mask.height;
      const c1 = document.createElement('canvas'); c1.width = w; c1.height = h;
      c1.getContext('2d').drawImage(img, 0, 0, w, h);

      const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
      const ctx2 = c2.getContext('2d');
      ctx2.fillStyle = '#000000'; ctx2.fillRect(0, 0, w, h);
      const mData = mask.getContext('2d').getImageData(0, 0, w, h);
      const out = ctx2.getImageData(0, 0, w, h);
      for (let i = 0; i < mData.data.length; i += 4) {
        if (mData.data[i + 3] > 20) {
          out.data[i] = out.data[i + 1] = out.data[i + 2] = 255;
          out.data[i + 3] = 255;
        }
      }
      ctx2.putImageData(out, 0, 0);

      return {
        originalImageBase64: c1.toDataURL('image/jpeg', 0.85),
        maskImageBase64: c2.toDataURL('image/png'),
        size: { w, h }
      };
    },

    /* Cloudflare Worker üzerinden Gemini AI görselini ister */
    generateAiPreview: async (imageBase64, maskImageBase64, prompt) => {
      const r = await fetch(AYARLAR.AI_KOPRU_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, imageBase64, maskImageBase64 })
      });
      return await r.json();
    },

    /* AI'dan dönen görseli sonuç tuvaline çizer */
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

    /* Müşteri teklifini Firebase Realtime Database'e kaydet */
    saveOffer: async (lead, est) => {
      const kayit = {
        musteriAdi: lead.ad,
        telefon: lead.tel,
        kategori: est.modulAd,
        secimler: est.etiketler.map((x) => x.grup + ': ' + x.ad).join(' | '),
        enCm: est.en,
        boyCm: est.boy,
        netMetrekare: est.netM2,
        tahminiFiyatAraligi: est.text,
        tarih: new Date().toISOString(),
        durum: 'Yeni Teklif'
      };

      if (db) {
        try {
          await db.ref('studio_teklifler').push(kayit);
          return { ok: true, local: false };
        } catch (e) {
          console.error('Firebase kayıt hatası:', e);
        }
      }
      if (typeof saveQuote === 'function') saveQuote(lead, est);
      return { ok: true, local: true };
    }
  };
})();
