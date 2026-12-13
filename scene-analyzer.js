/* Reyhani Cam – Otomatik Sahne Algılama
   Fotoğraftaki balkon açıklığını bulur, tipini (düz / L) ve köşe noktalarını çıkarır.
   1) Yapay zekâ (Cloudflare Moondream) balkonun yaklaşık yerini söyler (tohum kutu)
   2) Piksel analizi kenar çizgilerini bulup kutuyu gerçek perspektif köşelerine oturtur
   Yapay zekâ ulaşılamazsa yalnızca piksel analizi ile denenir. */
(function (root) {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- Piksel işlemleri ---------- */
  function toGray(rgba, w, h) {
    const g = new Float32Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
    return g;
  }

  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let acc = 0, cnt = 0;
      for (let x = -r; x <= r; x++) { if (x >= 0 && x < w) { acc += src[y * w + x]; cnt++; } }
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = acc / cnt;
        const add = x + r + 1, sub = x - r;
        if (add < w) { acc += src[y * w + add]; cnt++; }
        if (sub >= 0) { acc -= src[y * w + sub]; cnt--; }
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0, cnt = 0;
      for (let y = -r; y <= r; y++) { if (y >= 0 && y < h) { acc += tmp[y * w + x]; cnt++; } }
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / cnt;
        const add = y + r + 1, sub = y - r;
        if (add < h) { acc += tmp[add * w + x]; cnt++; }
        if (sub >= 0) { acc -= tmp[sub * w + x]; cnt--; }
      }
    }
    return out;
  }

  function sobel(g, w, h) {
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const a = g[i - w - 1], b = g[i - w], c = g[i - w + 1];
        const d = g[i - 1], f = g[i + 1];
        const gg = g[i + w - 1], hh = g[i + w], k = g[i + w + 1];
        gx[i] = (c + 2 * f + k) - (a + 2 * d + gg);
        gy[i] = (gg + 2 * hh + k) - (a + 2 * b + c);
      }
    }
    return { gx, gy };
  }

  /* ---------- Parçalı doğru uydurma ---------- */
  /* pts: [{x,y,w}]; xk verilirse xk'de kırılan sürekli iki doğru, verilmezse tek doğru */
  function fitLines(pts, xk, tau) {
    const L = xk !== undefined;
    const n = L ? 3 : 2;
    let wts = pts.map((p) => p.w);
    let sol = null;
    for (let it = 0; it < 4; it++) {
      const A = Array.from({ length: n }, () => new Float64Array(n + 1));
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], dx = p.x - (L ? xk : 0);
        const row = L ? [1, p.x < xk ? dx : 0, p.x >= xk ? dx : 0] : [1, p.x];
        const wi = wts[i];
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) A[r][c] += wi * row[r] * row[c];
          A[r][n] += wi * row[r] * p.y;
        }
      }
      for (let c = 0; c < n; c++) {
        let piv = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
        if (Math.abs(A[piv][c]) < 1e-9) return null;
        const t = A[c]; A[c] = A[piv]; A[piv] = t;
        for (let r = 0; r < n; r++) {
          if (r === c) continue;
          const k = A[r][c] / A[c][c];
          for (let j = c; j <= n; j++) A[r][j] -= k * A[c][j];
        }
      }
      sol = A.map((row, i) => row[n] / row[i]);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const yh = L ? sol[0] + (p.x < xk ? sol[1] : sol[2]) * (p.x - xk) : sol[0] + sol[1] * p.x;
        const r = (p.y - yh) / tau;
        wts[i] = pts[i].w / (1 + r * r);
      }
    }
    let cost = 0;
    for (const p of pts) {
      const yh = L ? sol[0] + (p.x < xk ? sol[1] : sol[2]) * (p.x - xk) : sol[0] + sol[1] * p.x;
      const r = (p.y - yh) / tau;
      cost += p.w * Math.min(r * r, 9);
    }
    const f = L
      ? (x) => sol[0] + (x < xk ? sol[1] : sol[2]) * (x - xk)
      : (x) => sol[0] + sol[1] * x;
    return { cost, f, s1: L ? sol[1] : sol[1], s2: L ? sol[2] : sol[1], yk: L ? sol[0] : null };
  }

  /* ---------- Ana algılama: tohum kutu -> köşeler ---------- */
  function refineFromBox(gray, w, h, box, hintShape) {
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    if (bw < w * 0.1 || bh < h * 0.05) return null;

    const sm = boxBlur(gray, w, h, 1);
    const { gx, gy } = sobel(sm, w, h);
    const agy = new Float32Array(w * h), agx = new Float32Array(w * h);
    for (let i = 0; i < agy.length; i++) { agy[i] = Math.abs(gy[i]); agx[i] = Math.abs(gx[i]); }
    const sy = boxBlur(agy, w, h, 2);
    const sx = boxBlur(agx, w, h, 2);

    const xa = Math.round(box.x0 + 0.04 * bw), xb = Math.round(box.x1 - 0.04 * bw);
    const collect = (yLo, yHi) => {
      const pts = [];
      const lo = clamp(Math.round(yLo), 2, h - 3), hi = clamp(Math.round(yHi), 2, h - 3);
      for (let x = Math.max(2, xa); x <= Math.min(w - 3, xb); x += 2) {
        let best = -1, by = lo;
        for (let y = lo; y <= hi; y++) { const v = sy[y * w + x]; if (v > best) { best = v; by = y; } }
        pts.push({ x, y: by, w: best });
      }
      const mean = pts.reduce((s, p) => s + p.w, 0) / Math.max(1, pts.length);
      pts.forEach((p) => { p.w = Math.min(3, p.w / (mean || 1)); });
      return pts.filter((p) => p.w > 0.25);
    };

    const top = collect(box.y0 - 0.08 * bh, box.y0 + 0.22 * bh);
    const bot = collect(box.y1 - 0.22 * bh, box.y1 + 0.08 * bh);
    if (top.length < 12 || bot.length < 12) return null;

    const tau = Math.max(2.5, 0.02 * bh);
    const tI = fitLines(top, undefined, tau), bI = fitLines(bot, undefined, tau);
    if (!tI || !bI) return null;
    const costI = tI.cost + bI.cost;

    let bestL = null;
    for (let xk = box.x0 + 0.15 * bw; xk <= box.x1 - 0.15 * bw; xk += 3) {
      const tL = fitLines(top, xk, tau), bL = fitLines(bot, xk, tau);
      if (!tL || !bL) continue;
      const c = tL.cost + bL.cost;
      if (!bestL || c < bestL.cost) bestL = { cost: c, xk, t: tL, b: bL };
    }

    let isL = false, conf = 0.5;
    if (bestL) {
      const ratio = hintShape === 'L' ? 0.9 : hintShape === 'FLAT' ? 0.45 : 0.7;
      const slopeJump = Math.max(Math.abs(bestL.t.s2 - bestL.t.s1), Math.abs(bestL.b.s2 - bestL.b.s1));
      const oppositeKinks = (bestL.t.s2 - bestL.t.s1) * (bestL.b.s2 - bestL.b.s1) < 0;
      isL = bestL.cost < ratio * costI && slopeJump > 0.05 && oppositeKinks;
    }

    const topF = isL ? bestL.t.f : tI.f, botF = isL ? bestL.b.f : bI.f;
    /* Güven: seçilen çizgi modeline uyan kenar noktalarının oranı (düz balkonda da anlamlı) */
    const inl = (pts, f) => pts.filter((p) => Math.abs(p.y - f(p.x)) < 2 * tau).length / pts.length;
    conf = (inl(top, topF) + inl(bot, botF)) / 2;

    const sideX = (target, lo, hi) => {
      let best = -1, bx = target;
      for (let x = Math.round(lo); x <= Math.round(hi); x++) {
        if (x < 2 || x > w - 3) continue;
        let acc = 0, n = 0;
        const y0 = Math.min(topF(x), botF(x)), y1 = Math.max(topF(x), botF(x));
        const ya = Math.round(y0 + 0.2 * (y1 - y0)), yb = Math.round(y1 - 0.2 * (y1 - y0));
        for (let y = clamp(ya, 1, h - 2); y <= clamp(yb, 1, h - 2); y += 2) { acc += sx[y * w + x]; n++; }
        /* tohum kenara yakın olan kuvvetli kenar tercih edilir (iç dikmeler / yan bina kenarları elensin) */
        const d = (x - target) / (0.025 * bw);
        const v = (n ? acc / n : 0) * Math.exp(-0.5 * d * d);
        if (v > best) { best = v; bx = x; }
      }
      return bx;
    };
    const xl = sideX(box.x0, box.x0 - 0.06 * bw, box.x0 + 0.06 * bw);
    const xr = sideX(box.x1, box.x1 - 0.06 * bw, box.x1 + 0.06 * bw);
    if (xr - xl < 0.1 * w) return null;

    const P = (x, f) => ({ x, y: f(x) });
    let corners;
    if (isL) {
      const xk = bestL.xk;
      corners = [P(xl, topF), P(xk, topF), P(xr, topF), P(xr, botF), P(xk, botF), P(xl, botF)];
    } else {
      corners = [P(xl, topF), P(xr, topF), P(xr, botF), P(xl, botF)];
    }
    corners.forEach((c) => { c.x = clamp(c.x, 0, w - 1); c.y = clamp(c.y, 0, h - 1); });
    return { type: isL ? 'L' : 'I', corners, conf, xk: isL ? bestL.xk : null };
  }

  /* ---------- Yapay zekâsız tohum kutu: dikey kenarların yoğun olduğu bölge ---------- */
  function fallbackBox(gray, w, h) {
    const sm = boxBlur(gray, w, h, 1);
    const { gx } = sobel(sm, w, h);
    const gw = 64, gh = Math.max(24, Math.round(64 * h / w));
    const cell = new Float32Array(gw * gh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const cx = Math.min(gw - 1, (x * gw / w) | 0), cy = Math.min(gh - 1, (y * gh / h) | 0);
      cell[cy * gw + cx] += Math.abs(gx[y * w + x]);
    }
    const sorted = Array.from(cell).sort((a, b) => a - b);
    const thr = sorted[Math.floor(sorted.length * 0.82)];
    const mask = Array.from(cell, (v) => (v > thr ? 1 : 0));
    const seen = new Uint8Array(gw * gh);
    let best = null;
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || seen[s]) continue;
      const stack = [s]; seen[s] = 1;
      let minx = gw, maxx = 0, miny = gh, maxy = 0, n = 0;
      while (stack.length) {
        const i = stack.pop(), x = i % gw, y = (i / gw) | 0;
        n++; minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const j = ny * gw + nx;
          if (mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
        }
      }
      if (!best || n > best.n) best = { n, minx, maxx, miny, maxy };
    }
    if (!best) return { x0: w * 0.2, y0: h * 0.25, x1: w * 0.8, y1: h * 0.72 };
    return { x0: best.minx * w / gw, x1: (best.maxx + 1) * w / gw, y0: best.miny * h / gh, y1: (best.maxy + 1) * h / gh };
  }

  /* Yapay zekâ kutuları (0-1 normalize) içinden balkon için en makul olanı seç */
  function pickBox(boxes, w, h) {
    const order = ['enclosure', 'opening', 'balcony'];
    for (const key of order) {
      const list = (boxes && boxes[key]) || [];
      const cand = list
        .map((b) => ({ x0: b.x_min * w, y0: b.y_min * h, x1: b.x_max * w, y1: b.y_max * h }))
        .filter((b) => { const a = ((b.x1 - b.x0) * (b.y1 - b.y0)) / (w * h); return a >= 0.04 && a <= 0.97 && (b.x1 - b.x0) > (b.y1 - b.y0) * 0.6; })
        .sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
      if (cand.length) return { box: cand[0], label: key };
    }
    return null;
  }

  /* ---------- Tarayıcı tarafı: görseli küçült, yapay zekâya sor, piksel analiziyle netleştir ---------- */
  async function analyze(imgEl, viewW, viewH, opts) {
    const noAi = !!(opts && opts.noAi);
    const maxDim = 640;
    const k = Math.min(1, maxDim / Math.max(imgEl.naturalWidth || imgEl.width, imgEl.naturalHeight || imgEl.height));
    const w = Math.max(32, Math.round((imgEl.naturalWidth || imgEl.width) * k));
    const h = Math.max(32, Math.round((imgEl.naturalHeight || imgEl.height) * k));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(imgEl, 0, 0, w, h);
    const gray = toGray(ctx.getImageData(0, 0, w, h).data, w, h);

    let seed = null, shape = null, source = 'cv';
    const svc = root.StudioService;
    if (!noAi && svc && svc.analyzeScene) {
      try {
        const ai = await svc.analyzeScene(cv.toDataURL('image/jpeg', 0.85), w, h);
        if (ai && ai.ok) {
          shape = ai.shape || null;
          const p = pickBox(ai.boxes, w, h);
          if (p) { seed = p.box; source = 'ai'; }
        }
      } catch (e) { /* ağ yoksa piksel analizi devam eder */ }
    }
    let res = null;
    if (seed) res = refineFromBox(gray, w, h, seed, shape);
    if (res && res.conf < 0.45) res = null;   // yapay zekâ kutusu kenarlara oturmadıysa güvenme, piksel analizine geç
    /* Yapay zekâ yoksa ya da kutusu işe yaramadıysa: birkaç aday kutu dene, en iyi oturanı seç */
    if (!res) {
      source = 'cv';
      const cands = [fallbackBox(gray, w, h)];
      for (const fx of [0.1, 0.15, 0.2]) for (const fy of [0.2, 0.25, 0.3]) {
        cands.push({ x0: w * fx, x1: w * (1 - fx), y0: h * fy, y1: h * (1 - fy - 0.05) });
      }
      let bestScore = -1;
      for (const c of cands) {
        const r = refineFromBox(gray, w, h, c, shape);
        if (r && r.conf > bestScore) { bestScore = r.conf; res = r; seed = c; }
      }
      if (res && res.conf < 0.7) res = null;   // güven düşükse tahmin uydurma (açık korkuluk gibi çerçevesiz sahneler yanlış modele çevrilmesin)
    }
    if (!res) return { ok: false, source };

    const sx = viewW / w, sy = viewH / h;
    return {
      ok: true, source, type: res.type, conf: res.conf, shape,
      corners: res.corners.map((c) => ({ x: c.x * sx, y: c.y * sy })),
      seed: { x0: seed.x0 * sx, y0: seed.y0 * sy, x1: seed.x1 * sx, y1: seed.y1 * sy }
    };
  }

  root.SceneAnalyzer = { analyze, refineFromBox, fallbackBox, pickBox, toGray };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SceneAnalyzer;
})(typeof window !== 'undefined' ? window : globalThis);
