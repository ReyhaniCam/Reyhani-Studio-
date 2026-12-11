/* Reyhani Cam – Ürün verileri ve fiyat motoru */
const REYHANI_CONFIG = {
  whatsapp: '905XXXXXXXXX',   // Firma WhatsApp numarası (başında + ve boşluk olmadan)
  aralik: 0.08,               // ±%8 esneklik
  yuvarla: 10                 // Fiyatlar en yakın 10 TL'ye yuvarlanır
};

/* tint: canvas-mask.js içindeki COLORS id'si (önizleme boyaması için) */
const REYHANI_MODULES = {
  balkon: {
    ad: 'Cam Balkon', taban: 2800, minM2: 2,
    groups: [
      { key: 'renk', ad: 'Cam Rengi', options: [
        { id: 'seffaf', ad: 'Şeffaf', k: 1.00, tint: 'seffaf' },
        { id: 'fume', ad: 'Füme', k: 1.15, tint: 'fume' },
        { id: 'bronz', ad: 'Bronz', k: 1.15, tint: 'bronz' },
        { id: 'yesil', ad: 'Yeşil', k: 1.10, tint: 'yesil' },
        { id: 'konfor', ad: 'Konfor Isıcam', k: 1.35, tint: 'seffaf' }
      ]},
      { key: 'sistem', ad: 'Sistem / Profil', options: [
        { id: 'katlanir-beyaz', ad: 'Katlanır Sistem – Beyaz', k: 1.00 },
        { id: 'katlanir-antrasit', ad: 'Katlanır – Antrasit Gri', k: 1.10 },
        { id: 'surme-antrasit', ad: 'Sürme Sistem – Antrasit', k: 1.25 },
        { id: 'ahsap', ad: 'Ahşap Desen', k: 1.20 }
      ]}
    ]
  },
  ayna: {
    ad: 'Dekoratif Ayna', taban: 1600, minM2: 0.5,
    groups: [
      { key: 'renk', ad: 'Ayna Rengi', options: [
        { id: 'flotal', ad: 'Şeffaf Flotal', k: 1.00, tint: 'seffaf' },
        { id: 'fume', ad: 'Füme', k: 1.20, tint: 'fume' },
        { id: 'bronz', ad: 'Bronz', k: 1.20, tint: 'bronz' }
      ]},
      { key: 'iscilik', ad: 'İşçilik Tipi', options: [
        { id: 'rodajli', ad: 'Düz Rodajlı', k: 1.00 },
        { id: 'bizoteli', ad: 'Bizoteli', k: 1.25 },
        { id: 'baklava', ad: 'Baklava Dilim', k: 1.45 },
        { id: 'led', ad: 'LED Aydınlatmalı', k: 1.60 }
      ]}
    ]
  },
  masa: {
    ad: 'Masa & Sehpa Camı', taban: 1400, minM2: 0.5,
    groups: [
      { key: 'renk', ad: 'Cam Rengi & Kalınlık', options: [
        { id: '8-seffaf', ad: '8 mm Şeffaf Temperli', k: 1.00, tint: 'seffaf' },
        { id: '8-fume', ad: '8 mm Füme/Bronz Temperli', k: 1.20, tint: 'fume' },
        { id: '10-seffaf', ad: '10 mm Şeffaf Temperli', k: 1.25, tint: 'seffaf' },
        { id: '10-fume', ad: '10 mm Füme/Bronz Temperli', k: 1.45, tint: 'fume' }
      ]},
      { key: 'islem', ad: 'İşlem', options: [
        { id: 'rodaj', ad: 'Standart Rodaj', k: 1.00 },
        { id: 'radus', ad: 'Köşe Radüs + Bizote', k: 1.15 }
      ]}
    ]
  },
  vitrin: {
    ad: 'Mağaza Vitrini & Cam Kapı', taban: 2400, minM2: 0,   // minimum m² belirtilmedi
    groups: [
      { key: 'tip', ad: 'Cam Tipi', options: [
        { id: 'temperli10', ad: '10 mm Temperli Vitrin Camı', k: 1.00 },
        { id: 'lamine', ad: '5+5 mm Lamine Güvenlik Camı', k: 1.30 },
        { id: 'kapi', ad: 'Temperli Cam Kapı + Paslanmaz Aksesuar Seti', k: 1.55 }
      ]},
      { key: 'renk', ad: 'Renk', options: [
        { id: 'seffaf', ad: 'Şeffaf', k: 1.00, tint: 'seffaf' },
        { id: 'fume', ad: 'Füme/Reflekte', k: 1.20, tint: 'fume' }
      ]}
    ]
  }
};

const fmtTL = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const fmtM2 = (n) => n.toFixed(2).replace('.', ',');

/* secimler: { renk: 'fume', sistem: 'katlanir-beyaz', ... }  (grup key -> seçenek id) */
function calculateEstimate(catId, enCm, boyCm, secimler) {
  const m = REYHANI_MODULES[catId];
  if (!m || !(enCm >= 10) || !(boyCm >= 10)) return { ok: false };

  const netM2 = (enCm * boyCm) / 10000;
  const faturaM2 = Math.max(netM2, m.minM2);
  let carpan = 1, tint = null;
  const etiketler = [];

  m.groups.forEach((g) => {
    const o = g.options.find((x) => x.id === (secimler || {})[g.key]) || g.options[0];
    carpan *= o.k;
    if (o.tint) tint = o.tint;
    etiketler.push({ grup: g.ad, ad: o.ad });
  });

  const y = REYHANI_CONFIG.yuvarla;
  const net = faturaM2 * m.taban * carpan;
  const min = Math.round(net * (1 - REYHANI_CONFIG.aralik) / y) * y;
  const max = Math.round(net * (1 + REYHANI_CONFIG.aralik) / y) * y;

  return {
    ok: true, catId, modulAd: m.ad, en: enCm, boy: boyCm,
    netM2, faturaM2, minUygulandi: netM2 < m.minM2,
    carpan, net: Math.round(net), min, max, tint, etiketler,
    text: 'Tahmini Bütçe: ' + fmtTL(min) + ' TL - ' + fmtTL(max) + ' TL'
  };
}

/* Telefonu 90xxxxxxxxxx biçimine çevirir; geçersizse null */
function normalizePhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('90') && d.length === 12) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return d.length === 10 && d[0] === '5' ? '90' + d : null;
}

function buildWhatsAppUrl(lead, est) {
  const satirlar = [
    'Merhaba, Reyhani Cam Tasarım Stüdyosu üzerinden teklif istiyorum.', '',
    'Ad Soyad: ' + lead.ad,
    'Telefon: ' + lead.tel,
    'Modül: ' + est.modulAd
  ];
  est.etiketler.forEach((e) => satirlar.push(e.grup + ': ' + e.ad));
  satirlar.push('Ölçü: ' + est.en + ' × ' + est.boy + ' cm (' + fmtM2(est.netM2) + ' m²)');
  if (est.minUygulandi) satirlar.push('Not: Minimum ' + fmtM2(est.faturaM2) + ' m² üzerinden hesaplanmıştır.');
  satirlar.push(est.text, '', 'Fotoğrafı bu sohbetten ayrıca göndereceğim.');
  return 'https://wa.me/' + REYHANI_CONFIG.whatsapp + '?text=' + encodeURIComponent(satirlar.join('\n'));
}

/* Şimdilik tarayıcıda saklar (fotoğraf dahil değil). Firebase aşamasında burası değişecek. */
function saveQuote(lead, est) {
  try {
    const key = 'reyhani_teklifler';
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    const kayit = { id: Date.now(), tarih: new Date().toISOString(), musteri: lead, teklif: est };
    list.push(kayit);
    localStorage.setItem(key, JSON.stringify(list));
    return kayit;
  } catch (e) { return null; }
}
