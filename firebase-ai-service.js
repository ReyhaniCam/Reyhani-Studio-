(function () {
  'use strict';

  /* 1. AYARLAR: WhatsApp numaran eklendi, sadece Firebase bilgilerini doldur */
  const AYARLAR = {
    whatsapp: '905323160133',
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

  /* Ana Uygulama Bağlantı Servisi */
  window.StudioService = {
    hasAiKey: () => false,
    debug: () => false,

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
