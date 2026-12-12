/* Reyhani Cam – Ürün verileri, alüminyum cam balkon katalog şablonları ve fiyat motoru */
const REYHANI_CONFIG = {
  whatsapp: '905323160133',   // Firma WhatsApp numarası (başında + ve boşluk olmadan)
  aralik: 0.08,               // ±%8 esneklik
  yuvarla: 10                 // Fiyatlar en yakın 10 TL'ye yuvarlanır
};

/* tint: canvas-mask.js içindeki COLORS id'si (önizleme boyaması için) */
const REYHANI_MODULES = {
  balkon: {
    ad: 'Cam Balkon & Alüminyum Doğrama', taban: 2800, minM2: 2,
    presets: [
      { label: 'Standart Balkon (300×150)', en: 300, boy: 150 },
      { label: 'Geniş Balkon (400×220)', en: 400, boy: 220 },
      { label: 'Teras / Boydan (500×240)', en: 500, boy: 240 }
    ],
    groups: [
      { key: 'renk', ad: 'Cam Rengi & Tipi', options: [
        { id: 'seffaf', ad: '8 mm Şeffaf Temperli', k: 1.00, tint: 'seffaf' },
        { id: 'fume', ad: '8 mm Füme Temperli', k: 1.15, tint: 'fume' },
        { id: 'bronz', ad: '8 mm Bronz Temperli', k: 1.15, tint: 'bronz' },
        { id: 'yesil', ad: '8 mm Yeşil Temperli', k: 1.10, tint: 'yesil' },
        { id: 'konfor', ad: 'Konfor Isıcam (24 mm)', k: 1.35, tint: 'seffaf' }
      ]},
      { key: 'sistem', ad: 'Alüminyum Sistem / Profil', options: [
        { id: 'katlanir-beyaz', ad: 'Katlanır Sistem – Beyaz (RAL 9016)', k: 1.00 },
        { id: 'katlanir-antrasit', ad: 'Katlanır – Antrasit Gri (RAL 7016)', k: 1.10 },
        { id: 'surme-antrasit', ad: 'Eşikli/Eşiksiz Sürme – Antrasit', k: 1.25 },
        { id: 'giyotin-antrasit', ad: 'Motorlu Giyotin Cam Balkon', k: 1.48 },
        { id: 'ahsap', ad: 'Ahşap Desen Transfer Profil', k: 1.20 }
      ]}
    ]
  },
  ayna: {
    ad: 'Dekoratif Ayna', taban: 1600, minM2: 0.5,
    presets: [
      { label: 'Boy Aynası (70×170)', en: 70, boy: 170 },
      { label: 'Konsol Üstü (120×80)', en: 120, boy: 80 },
      { label: 'Duvar Kaplama (220×240)', en: 220, boy: 240 }
    ],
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
    presets: [
      { label: 'Orta Sehpa (100×60)', en: 100, boy: 60 },
      { label: 'Yemek Masası (160×90)', en: 160, boy: 90 },
      { label: 'Toplantı Masası (220×100)', en: 220, boy: 100 }
    ],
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
    ad: 'Mağaza Vitrini & Cam Kapı', taban: 2400, minM2: 0,
    presets: [
      { label: 'Tek Kanat Kapı (100×220)', en: 100, boy: 220 },
      { label: 'Standart Vitrin (300×260)', en: 300, boy: 260 },
      { label: 'Geniş Cephe (500×280)', en: 500, boy: 280 }
    ],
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

/* Reyhani Cam – Hazır Alüminyum Cam Balkon & Uygulama Katalog Şablonları */
const REYHANI_DEFAULT_CATALOG = [
  {
    id: 'builtin-katlanir-antrasit',
    builtin: true,
    cat: 'balkon',
    sistem: 'katlanir-antrasit',
    renk: 'fume',
    title: 'Reyhani Seri-1: Antrasit Katlanır Cam Balkon',
    spec: 'RAL 7016 35mm Alüminyum Baza • 8mm Füme Temperli Cam • Şeffaf H-Fitil',
    promptDesc: 'Reyhani signature frameless folding glass balcony system with 35mm matte anthracite grey (RAL 7016) powder-coated aluminum top and bottom tracks, 8mm smoked tempered glass panels, transparent polycarbonate H-seals, and precision stainless steel rollers',
    accent: '#2B3138',
    glass: 'rgba(38,43,52,0.55)'
  },
  {
    id: 'builtin-isicam-surme',
    builtin: true,
    cat: 'balkon',
    sistem: 'surme-antrasit',
    renk: 'konfor',
    title: 'Reyhani Seri-2: Isıcamlı Alüminyum Sürme Sistem',
    spec: '24mm Konfor Isıcam • Slim 28mm Antrasit Alüminyum Kasa • Eşikli Ray',
    promptDesc: 'Reyhani insulated double-glazed sliding glass balcony enclosure with 24mm Low-E glass, slim 28mm matte anthracite (RAL 7016) aluminum sash frames, brushed aluminum interlock stiles, and recessed multi-track bottom rail',
    accent: '#1F2937',
    glass: 'rgba(180,225,245,0.35)'
  },
  {
    id: 'builtin-giyotin',
    builtin: true,
    cat: 'balkon',
    sistem: 'giyotin-antrasit',
    renk: 'seffaf',
    title: 'Reyhani Seri-3: Motorlu Giyotin Alüminyum Sistem',
    spec: 'Uzaktan Kumandalı Dikey Hareket • Alüminyum Yan Dikme • 8mm/Isıcam',
    promptDesc: 'Reyhani motorized vertical guillotine glass balcony system with heavy-duty matte anthracite aluminum side channels, horizontal slim aluminum sash rails, and crystal-clear tempered glass panes',
    accent: '#0F172A',
    glass: 'rgba(92,200,242,0.32)'
  },
  {
    id: 'builtin-ahsap-katlanir',
    builtin: true,
    cat: 'balkon',
    sistem: 'ahsap',
    renk: 'bronz',
    title: 'Reyhani Seri-4: Altın Meşe Ahşap Desen Katlanır',
    spec: 'Ahşap Transfer Baskılı Alüminyum Profil • 8mm Bronz Temperli Cam',
    promptDesc: 'Reyhani folding glass balcony system with golden oak wood-grain transfer-coated aluminum top and bottom base tracks and 8mm warm bronze tempered glass panels',
    accent: '#8B5A2B',
    glass: 'rgba(145,96,52,0.45)'
  }
];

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

function buildWhatsAppUrl(lead, est, catalogTitle) {
  const satirlar = [
    'Merhaba, Reyhani Cam Tasarım Stüdyosu üzerinden teklif istiyorum.', '',
    'Ad Soyad: ' + lead.ad,
    'Telefon: ' + lead.tel,
    'Modül: ' + est.modulAd
  ];
  if (catalogTitle) satirlar.push('Referans Katalog: ' + catalogTitle);
  est.etiketler.forEach((e) => satirlar.push(e.grup + ': ' + e.ad));
  satirlar.push('Ölçü: ' + est.en + ' × ' + est.boy + ' cm (' + fmtM2(est.netM2) + ' m²)');
  if (est.minUygulandi) satirlar.push('Not: Minimum ' + fmtM2(est.faturaM2) + ' m² üzerinden hesaplanmıştır.');
  satirlar.push(est.text, '', 'Fotoğrafı bu sohbetten ayrıca göndereceğim.');
  return 'https://wa.me/' + REYHANI_CONFIG.whatsapp + '?text=' + encodeURIComponent(satirlar.join('\n'));
}

/* Tarayıcıda teklif saklar */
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

function getSavedQuotes() {
  try { return JSON.parse(localStorage.getItem('reyhani_teklifler') || '[]').reverse(); }
  catch (e) { return []; }
}
