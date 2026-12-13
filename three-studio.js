(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);


  /* ===== Fotoğrafa Oturtma Matematiği =====
     Fotoğraftaki 4 köşe (tl,tr,br,bl, piksel) ile modeldeki gerçek dikdörtgenin
     (metre) eşleşmesinden kamera konumu, yönü ve lens açısı hesaplanır. */
  const v3 = {
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm(a) { const l = v3.len(a) || 1; return v3.scale(a, 1 / l); }
  };

  function solveHomography(src, dst) {
    const A = [];
    for (let i = 0; i < 4; i++) {
      const x = src[i][0], y = src[i][1], u = dst[i][0], v = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    const n = 8;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      const tmp = A[c]; A[c] = A[p]; A[p] = tmp;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const k = A[r][c] / A[c][c];
        for (let j = c; j <= n; j++) A[r][j] -= k * A[c][j];
      }
    }
    const h = A.map((row, i) => row[8] / row[i]);
    h.push(1);
    return h;
  }

  /* rect: {x0,x1,y0,y1,z} model dikdörtgeni (metre). pts: [tl,tr,br,bl] piksel. w,h: fotoğraf boyutu.
     fovDeg > 0 ise lens elle verilir, değilse köşelerden tahmin edilir (olmazsa 50°). */
  function poseFromQuad(rect, pts, w, h, fovDeg) {
    if (!rect || !pts || pts.length !== 4 || !(w > 0) || !(h > 0)) return null;
    const src = [[rect.x0, rect.y1], [rect.x1, rect.y1], [rect.x1, rect.y0], [rect.x0, rect.y0]];
    const dst = pts.map((p) => [p.x, p.y]);
    const H = solveHomography(src, dst);
    if (!H || H.some((x) => !isFinite(x))) return null;
    const cx = w / 2, cy = h / 2;
    const c1 = [H[0], H[3], H[6]], c2 = [H[1], H[4], H[7]], c3 = [H[2], H[5], H[8]];

    let f = 0, auto = false;
    if (fovDeg > 0) f = (h / 2) / Math.tan((fovDeg * Math.PI) / 360);
    else {
      const p1x = c1[0] - cx * c1[2], p1y = c1[1] - cy * c1[2];
      const p2x = c2[0] - cx * c2[2], p2y = c2[1] - cy * c2[2];
      const den = c1[2] * c2[2];
      const f2 = Math.abs(den) > 1e-9 ? -(p1x * p2x + p1y * p2y) / den : -1;
      if (f2 > 0) {
        const fv = Math.sqrt(f2);
        const fd = (2 * Math.atan(h / (2 * fv)) * 180) / Math.PI;
        if (fd >= 30 && fd <= 80) { f = fv; auto = true; }
      }
      if (!f) f = (h / 2) / Math.tan((25 * Math.PI) / 180);
    }

    const kinv = (c) => [(c[0] - cx * c[2]) / f, (c[1] - cy * c[2]) / f, c[2]];
    const g1 = kinv(c1), g2 = kinv(c2), g3 = kinv(c3);
    const lam = 2 / (v3.len(g1) + v3.len(g2));
    let r1 = v3.scale(g1, lam), r2 = v3.scale(g2, lam), t = v3.scale(g3, lam);
    if (t[2] < 0) { r1 = v3.scale(r1, -1); r2 = v3.scale(r2, -1); t = v3.scale(t, -1); }
    r1 = v3.norm(r1);
    r2 = v3.norm(v3.sub(r2, v3.scale(r1, v3.dot(r2, r1))));
    const r3 = v3.cross(r1, r2);

    const tm = v3.sub(t, v3.scale(r3, rect.z || 0));      // model orijinine göre
    const pos = [-v3.dot(r1, tm), -v3.dot(r2, tm), -v3.dot(r3, tm)];
    return {
      pos,
      x: [r1[0], r2[0], r3[0]],
      y: [-r1[1], -r2[1], -r3[1]],
      z: [-r1[2], -r2[2], -r3[2]],
      fov: (2 * Math.atan(h / (2 * f)) * 180) / Math.PI,
      auto
    };
  }

  /* İki yüzün (L) kaçış noktalarından lens odağını, ön yüzden kamerayı ve yan kanat boyunu bulur.
     rect: ön yüz dikdörtgeni (metre) • q0: ön yüz köşeleri • q1: yan yüz köşeleri [kose-ust, sag-ust, sag-alt, kose-alt] */
  function lineX(a, b, c, d) {
    const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const v = cr(cr([a.x, a.y, 1], [b.x, b.y, 1]), cr([c.x, c.y, 1], [d.x, d.y, 1]));
    if (Math.abs(v[2]) < 1e-7 * (Math.abs(v[0]) + Math.abs(v[1]) + 1)) return null;
    return { x: v[0] / v[2], y: v[1] / v[2] };
  }

  /* Ön yüzün gerçek genişliğini (yükseklik sabit), lensi ve L'de yan kanat boyunu fotoğraftan tahmin eder.
     rect.x1, ön yüzün sağ ucudur (yan kanat orada başlar). Dönüş: rectC = görüntüyle tutarlı dikdörtgen */
  function sceneFromQuads(rect, q0, q1, w, h, fovOverride) {
    let fov = fovOverride > 0 ? fovOverride : 0, twoVP = false;
    if (!fov && q1) {
      const vL = lineX(q0[0], q0[1], q0[3], q0[2]);
      const vR = lineX(q1[0], q1[1], q1[3], q1[2]);
      if (vL && vR) {
        const f2 = -((vL.x - w / 2) * (vR.x - w / 2) + (vL.y - h / 2) * (vR.y - h / 2));
        if (f2 > 0) {
          const d = (2 * Math.atan(h / (2 * Math.sqrt(f2))) * 180) / Math.PI;
          if (d >= 20 && d <= 85) { fov = d; twoVP = true; }
        }
      }
    }
    const unit = { x0: rect.x1 - 1, x1: rect.x1, y0: rect.y0, y1: rect.y1, z: rect.z || 0 };
    const p0 = poseFromQuad(unit, q0, w, h, fov);
    if (!p0) return null;
    if (!fov) fov = p0.fov;

    /* Metrik ölçek: yükseklik sabitken genişlik = |g1| / |g2| */
    const src = [[unit.x0, unit.y1], [unit.x1, unit.y1], [unit.x1, unit.y0], [unit.x0, unit.y0]];
    const H = solveHomography(src, q0.map((p) => [p.x, p.y]));
    const f = (h / 2) / Math.tan((fov * Math.PI) / 360), cx = w / 2, cy = h / 2;
    const g = (c) => [(c[0] - cx * c[2]) / f, (c[1] - cy * c[2]) / f, c[2]];
    const g1 = g([H[0], H[3], H[6]]), g2 = g([H[1], H[4], H[7]]);
    const widthM = clampNum(v3.len(g1) / v3.len(g2), 0.3, 12);

    const rectC = { x0: rect.x1 - widthM, x1: rect.x1, y0: rect.y0, y1: rect.y1, z: rect.z || 0 };
    const pose = poseFromQuad(rectC, q0, w, h, fov);
    if (!pose) return null;

    let wingM = null;
    if (q1) {
      const est = [];
      [q1[1], q1[2]].forEach((pt) => {
        const dx = (pt.x - w / 2) / f, dy = -(pt.y - h / 2) / f;
        const d = [0, 1, 2].map((i) => dx * pose.x[i] + dy * pose.y[i] - pose.z[i]);
        if (Math.abs(d[0]) < 1e-6) return;
        const t = (rectC.x1 - pose.pos[0]) / d[0];
        if (t <= 0) return;
        const depth = rectC.z - (pose.pos[2] + t * d[2]);
        if (depth > 0.2 && depth < 40) est.push(depth);
      });
      if (est.length) wingM = est.reduce((a, b) => a + b, 0) / est.length;
    }
    return { pose, rectC, widthM, wingM, twoVP, fov };
  }

  function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }

  let estimateHandler = null;

  function createViewport(canvasId, overlayId) {
    const canvas = $(canvasId);
    const overlay = $(overlayId);
    if (!canvas || typeof THREE === 'undefined') return null;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
    }
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;

    const scene = new THREE.Scene();
    let defaultEnv = null, photoEnv = null, reflTex = null, shadeTex = null;
    /* Prosedurel çevre haritası: cam ve alüminyum profillerin gerçekçi yansıma alması için */
    if (typeof THREE.PMREMGenerator !== 'undefined') {
      try {
        const envCanvas = document.createElement('canvas');
        envCanvas.width = 256; envCanvas.height = 128;
        const ectx = envCanvas.getContext('2d');
        const grad = ectx.createLinearGradient(0, 0, 0, 128);
        grad.addColorStop(0.0, '#7cb8e8');
        grad.addColorStop(0.45, '#d9ecfa');
        grad.addColorStop(0.52, '#f5efe6');
        grad.addColorStop(0.65, '#8c857b');
        grad.addColorStop(1.0, '#363b42');
        ectx.fillStyle = grad;
        ectx.fillRect(0, 0, 256, 128);
        ectx.fillStyle = 'rgba(255,250,235,0.85)';
        ectx.beginPath(); ectx.arc(190, 32, 16, 0, Math.PI * 2); ectx.fill();
        const eqTex = new THREE.CanvasTexture(envCanvas);
        eqTex.mapping = THREE.EquirectangularReflectionMapping;
        if (THREE.sRGBEncoding) eqTex.encoding = THREE.sRGBEncoding;
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromEquirectangular(eqTex).texture;
        defaultEnv = scene.environment;
        eqTex.dispose();
        pmrem.dispose();
      } catch (e) {}
    }

    /* Fotoğrafın kendi renk ve ışığından çevre haritası: cam ve profiller sahnenin renklerini yansıtır */
    function setPhotoEnvironment(imgEl) {
      if (typeof THREE.PMREMGenerator === 'undefined') return;
      try {
        if (photoEnv) { photoEnv.dispose(); photoEnv = null; }
        if (!imgEl) { if (defaultEnv) scene.environment = defaultEnv; return; }
        const c = document.createElement('canvas'); c.width = 256; c.height = 128;
        const x = c.getContext('2d');
        try { x.filter = 'blur(10px)'; } catch (e) {}
        x.drawImage(imgEl, -20, -10, 296, 148);
        try { x.filter = 'none'; } catch (e) {}
        const g = x.createLinearGradient(0, 0, 0, 128);            // üst yarı gökyüzü aydınlığı, alt yarı zemin gölgesi
        g.addColorStop(0, 'rgba(210,230,250,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.0)'); g.addColorStop(1, 'rgba(30,30,34,0.45)');
        x.fillStyle = g; x.fillRect(0, 0, 256, 128);
        const tex = new THREE.CanvasTexture(c);
        tex.mapping = THREE.EquirectangularReflectionMapping;
        if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
        const pm = new THREE.PMREMGenerator(renderer);
        photoEnv = pm.fromEquirectangular(tex).texture;
        scene.environment = photoEnv;
        tex.dispose(); pm.dispose();
      } catch (e) {}
    }
    const camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.1, 100);
    camera.position.set(2.8, 1.9, 4.4);

    const controls = typeof THREE.OrbitControls !== 'undefined'
      ? new THREE.OrbitControls(camera, canvas)
      : null;
    if (controls) {
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 1.0;
      controls.maxDistance = 16;
      controls.maxPolarAngle = Math.PI * 0.58;
      controls.target.set(0, 1.05, 0);
      controls.update();
    }

    const hemi = new THREE.HemisphereLight(0xe6f4ff, 0x1e293b, 0.95);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(5, 8, 6);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    scene.add(dir);
    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.45);
    rim.position.set(-5, 3, -4);
    scene.add(rim);

    const grid = new THREE.GridHelper(12, 24, 0x38bdf8, 0x1e293b);
    grid.position.y = -0.002;
    grid.material.opacity = 0.28;
    grid.material.transparent = true;
    scene.add(grid);

    const photoGroup = new THREE.Group();
    scene.add(photoGroup);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    let autoRotate = false;
    let photoMode = 'none'; // 'none' | '3d-plane' | 'flat-bg'
    let currentPhotoImg = null;
    let photoDepth = 0.35;
    let lastDimAnchors = [];
    let showDims = true;
    let backdropMesh = null;      // fotoğraf düzlemi (modele göre yerleştirilir)
    let fittedRadius = 0;         // kamera en son bu model yarıçapına göre ayarlandı
    let fitKey = '';              // kategori + topoloji değişince kamerayı yeniden sığdır
    let pendingFit = null;        // gizli sekmede istenen sığdırma, görünür olunca yapılır
    let matchMode = false;        // 'Fotoğrafa Oturt' modu seçili mi
    let matchActive = false;      // köşe + model var, kamera fotoğrafa kilitli
    let matchQuad = null;         // { pts, w, h, fov }
    let matchInfo = null;         // son hesaplanan lens vb.
    let lastRect = null;          // modelin ön yüzü (köşelerle eşleşecek dikdörtgen)
    let camAnim = null;           // yumuşak kamera geçişi
    let facadeA = null, facadeB = null, facadeUniforms = null;   // fotoğraf yansıtma duvarları
    let lastCat = 'balkon', lastTopo = 'I', lastWing = null, lastAuto = true;
    let lastEstKey = '';

    function disposeGroup(grp) {
      while (grp.children.length) {
        const ch = grp.children[0];
        grp.remove(ch);
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) {
          if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose());
          else ch.material.dispose();
        }
        if (ch.children && ch.children.length) disposeGroup(ch);
      }
    }

    function getPalette(sistem) {
      if (sistem === 'katlanir-beyaz') return 0xe8edf2;
      if (sistem === 'ahsap') return 0x8b5a2b;
      return 0x262c34;
    }

    function getGlassColor(colorId) {
      if (colorId === 'fume') return { hex: 0x2c333d, op: 0.62 };
      if (colorId === 'bronz') return { hex: 0x916034, op: 0.54 };
      if (colorId === 'yesil') return { hex: 0x267658, op: 0.50 };
      return { hex: 0xb8e6fa, op: 0.32 };
    }

    function makeGlassMat(cfg, forceOp) {
      const glassCfg = getGlassColor(cfg.colorId);
      const gloss = Math.max(0.15, Math.min(1, (cfg.gloss || 70) / 100));
      return new THREE.MeshPhysicalMaterial({
        color: glassCfg.hex,
        transparent: true,
        opacity: forceOp !== undefined ? forceOp : (cfg.colorId === 'fume' || cfg.colorId === 'bronz' || cfg.colorId === 'yesil' ? glassCfg.op : 0.16),
        roughness: Math.max(0.02, 0.22 - gloss * 0.18),
        metalness: 0.0,
        reflectivity: Math.min(1, gloss + 0.15),
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.45,
        side: THREE.DoubleSide
      });
    }

    /* Yüklenen fotoğrafı 3B kabartmalı sahne duvarına dök */
    function rebuildPhotoBackdrop() {
      disposeGroup(photoGroup);
      setPhotoEnvironment(currentPhotoImg && photoMode !== 'none' ? currentPhotoImg : null);
      const bgImg = canvas.parentElement && canvas.parentElement.querySelector('.three-bg-img');

      if (!currentPhotoImg || photoMode === 'none') {
        if (bgImg) bgImg.hidden = true;
        grid.visible = true;
        renderer.setClearColor(0x070d18, 1);
        return;
      }

      if (photoMode === 'flat-bg') {
        if (bgImg) {
          if (bgImg.src !== currentPhotoImg.src) bgImg.src = currentPhotoImg.src;
          bgImg.hidden = false;
        }
        grid.visible = false;
        renderer.setClearColor(0x070d18, 0);
        return;
      }

      /* 3D-Plane Modu: Fotoğraf 3B uzayda derinlikli sahne olarak yer alır */
      if (bgImg) bgImg.hidden = true;
      grid.visible = true;
      renderer.setClearColor(0x070d18, 1);

      const iw = currentPhotoImg.naturalWidth || 960;
      const ih = currentPhotoImg.naturalHeight || 640;
      const aspect = iw / Math.max(1, ih);

      const texCanvas = document.createElement('canvas');
      texCanvas.width = Math.min(1024, iw);
      texCanvas.height = Math.round(texCanvas.width / aspect);
      texCanvas.getContext('2d').drawImage(currentPhotoImg, 0, 0, texCanvas.width, texCanvas.height);

      const colorTex = new THREE.CanvasTexture(texCanvas);

      /* Yedek: sahne çözülemezse modelin arkasında düz fotoğraf */
      backdropMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(aspect, 1),
        new THREE.MeshBasicMaterial({ map: colorTex, side: THREE.DoubleSide })
      );
      photoGroup.add(backdropMesh);

      /* Asıl: fotoğraf, eşleşen kamera açısından gerçek duvar düzlemlerine yansıtılır.
         Böylece döndürdükçe fotoğraftaki bina doğru perspektifle yerinde kalır. */
      facadeUniforms = { uMap: { value: colorTex }, uVP: { value: new THREE.Matrix4() } };
      const facadeMat = new THREE.ShaderMaterial({
        uniforms: facadeUniforms,
        side: THREE.DoubleSide,
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: 'uniform sampler2D uMap; uniform mat4 uVP; varying vec3 vW; void main(){ vec4 c = uVP * vec4(vW,1.0); if (c.w <= 0.0) discard; vec2 uv = c.xy / c.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard; gl_FragColor = vec4(texture2D(uMap, uv).rgb, 1.0); }'
      });
      facadeA = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), facadeMat);
      facadeB = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), facadeMat);
      photoGroup.add(facadeA, facadeB);
      placeBackdrop();
    }

    /* Fotoğraf yüzeylerini yerleştirir: sahne çözüldüyse yansıtmalı duvarlar, değilse düz yedek */
    function placeBackdrop() {
      if (!backdropMesh || photoMode !== '3d-plane') return;
      const sc = computeScene();
      const useFacade = !!(sc && facadeA && facadeUniforms);
      backdropMesh.visible = !useFacade;
      if (facadeA) { facadeA.visible = useFacade; facadeB.visible = useFacade && lastTopo === 'L' && !!matchQuad && !!matchQuad.pts2; }

      if (useFacade) {
        maybeEmitEstimate(sc);
        const r = sc.rectC || lastRect, P = sc.pose;
        const pc = new THREE.PerspectiveCamera(P.fov, matchQuad.w / matchQuad.h, 0.05, 1000);
        pc.position.set(P.pos[0], P.pos[1], P.pos[2]);
        pc.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
          new THREE.Vector3(P.x[0], P.x[1], P.x[2]), new THREE.Vector3(P.y[0], P.y[1], P.y[2]), new THREE.Vector3(P.z[0], P.z[1], P.z[2])));
        pc.updateMatrixWorld(true);
        facadeUniforms.uVP.value.multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse);

        const BIG = 60, z0 = (r.z || 0) - 0.03;
        if (lastTopo === 'L' && matchQuad.pts2) {
          facadeA.position.set(r.x1 - BIG / 2, 0, z0);
          facadeA.scale.set(BIG, BIG, 1);
          facadeA.rotation.set(0, 0, 0);
          facadeB.position.set(r.x1 - 0.03, 0, (r.z || 0) - BIG / 2);
          facadeB.scale.set(BIG, BIG, 1);
          facadeB.rotation.set(0, Math.PI / 2, 0);
        } else {
          facadeA.position.set((r.x0 + r.x1) / 2, 0, z0);
          facadeA.scale.set(BIG, BIG, 1);
          facadeA.rotation.set(0, 0, 0);
        }
        return;
      }

      modelGroup.updateMatrixWorld(true);
      const mb = new THREE.Box3().setFromObject(modelGroup);
      const has = !mb.isEmpty();
      const ph = Math.max(3.2, (has ? mb.max.y : 2.2) * 1.55);
      const asp = currentPhotoImg ? currentPhotoImg.naturalWidth / Math.max(1, currentPhotoImg.naturalHeight) : 1.5;
      backdropMesh.scale.set(ph, ph, ph);
      backdropMesh.position.set(has ? (mb.min.x + mb.max.x) / 2 : 0, ph * 0.38, (has ? mb.min.z : 0) - 0.4);
      void asp;
    }

    /* Camın üzerine gökyüzü yansıması ve çapraz ışık şeritleri (şeffaf cam tek başına "buğulu" görünür) */
    function getReflTex() {
      if (reflTex) return reflTex;
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const x = c.getContext('2d');
      const v = x.createLinearGradient(0, 0, 0, 256);
      v.addColorStop(0, 'rgba(225,238,250,0.30)'); v.addColorStop(0.45, 'rgba(225,238,250,0.07)'); v.addColorStop(1, 'rgba(20,24,30,0.10)');
      x.fillStyle = v; x.fillRect(0, 0, 256, 256);
      const d = x.createLinearGradient(0, 0, 256, 256);
      d.addColorStop(0.18, 'rgba(255,255,255,0)'); d.addColorStop(0.28, 'rgba(255,255,255,0.20)'); d.addColorStop(0.36, 'rgba(255,255,255,0)');
      d.addColorStop(0.58, 'rgba(255,255,255,0)'); d.addColorStop(0.64, 'rgba(255,255,255,0.12)'); d.addColorStop(0.70, 'rgba(255,255,255,0)');
      x.fillStyle = d; x.fillRect(0, 0, 256, 256);
      reflTex = new THREE.CanvasTexture(c);
      return reflTex;
    }
    function getShadeTex() {
      if (shadeTex) return shadeTex;
      const c = document.createElement('canvas'); c.width = 8; c.height = 128;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.35, 'rgba(0,0,0,0.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 8, 128);
      shadeTex = new THREE.CanvasTexture(c);
      return shadeTex;
    }

    /* 1. CAM BALKON SEGMENTİ */
    function buildBalkonSegment(segW, segH, panels, cfg, isCornerLeft, isCornerRight) {
      const seg = new THREE.Group();
      const railH = Math.max(0.02, Math.min(0.07, (cfg.railMm || 35) / 1000));
      const railD = 0.055;
      const frameColor = getPalette(cfg.sistem);

      const aluMat = new THREE.MeshStandardMaterial({
        color: frameColor,
        metalness: cfg.sistem === 'ahsap' ? 0.15 : 0.72,
        roughness: cfg.sistem === 'ahsap' ? 0.65 : 0.28,
        envMapIntensity: 1.15
      });
      const glassMat = makeGlassMat(cfg);
      const sealMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.55, roughness: 0.2 });

      const railGeo = new THREE.BoxGeometry(segW, railH, railD);
      const topRail = new THREE.Mesh(railGeo, aluMat);
      topRail.position.set(0, segH - railH / 2, 0);
      topRail.castShadow = true;
      seg.add(topRail);

      const botRail = new THREE.Mesh(railGeo, aluMat);
      botRail.position.set(0, railH / 2, 0);
      botRail.receiveShadow = true;
      seg.add(botRail);

      const postGeo = new THREE.BoxGeometry(0.038, segH, railD);
      if (isCornerLeft) {
        const pL = new THREE.Mesh(postGeo, aluMat);
        pL.position.set(-segW / 2, segH / 2, 0);
        seg.add(pL);
      }
      if (isCornerRight) {
        const pR = new THREE.Mesh(postGeo, aluMat);
        pR.position.set(segW / 2, segH / 2, 0);
        seg.add(pR);
      }

      const innerH = Math.max(0.2, segH - railH * 2);
      const foldFrac = Math.max(0, Math.min(1, (cfg.fold || 0) / 100));
      const isSurme = cfg.sistem === 'surme-antrasit';
      const isGiyotin = cfg.sistem === 'giyotin-antrasit';

      if (isGiyotin) {
        const sashH = innerH / 3;
        const sashGeo = new THREE.BoxGeometry(segW - 0.04, sashH - 0.015, 0.012);
        const barGeo = new THREE.BoxGeometry(segW - 0.02, 0.032, 0.038);
        for (let r = 0; r < 3; r++) {
          const baseV = railH + sashH * (r + 0.5);
          const drop = r === 0 ? 0 : foldFrac * (r * sashH * 0.85);
          const yPos = Math.max(railH + sashH * 0.5, baseV - drop);
          const gMesh = new THREE.Mesh(sashGeo, glassMat);
          gMesh.position.set(0, yPos, r * 0.014 - 0.014);
          seg.add(gMesh);

          const bMesh = new THREE.Mesh(barGeo, aluMat);
          bMesh.position.set(0, yPos + sashH / 2 - 0.016, r * 0.014 - 0.014);
          seg.add(bMesh);
        }
      } else {
        const pw = (segW - 0.04) / panels;
        const pGeo = new THREE.BoxGeometry(pw - 0.004, innerH, 0.01);
        const stGeo = new THREE.BoxGeometry(isSurme ? 0.028 : 0.008, innerH, isSurme ? 0.026 : 0.014);

        for (let i = 0; i < panels; i++) {
          const closedX = -segW / 2 + 0.02 + pw * (i + 0.5);
          let px = closedX;
          let pz = isSurme ? ((i % 2) * 0.022 - 0.011) : 0;
          let rotY = 0;

          if (foldFrac > 0) {
            if (isSurme) {
              const targetX = -segW / 2 + 0.02 + pw * 0.5;
              px = closedX + (targetX - closedX) * foldFrac * (i / Math.max(1, panels - 1));
            } else {
              const stackX = -segW / 2 + 0.04 + i * 0.028;
              px = closedX + (stackX - closedX) * foldFrac;
              rotY = (i === 0 ? 0 : (Math.PI * 0.44 * foldFrac));
              pz = Math.sin(rotY) * (pw * 0.45);
            }
          }

          const pivot = new THREE.Group();
          pivot.position.set(px, railH + innerH / 2, pz);
          pivot.rotation.y = rotY;
          pivot.add(new THREE.Mesh(pGeo, glassMat));

          const strip = new THREE.Mesh(stGeo, isSurme ? aluMat : sealMat);
          strip.position.set(pw / 2 - 0.003, 0, 0);
          pivot.add(strip);

          if (i === panels - 1) {
            const handle = new THREE.Mesh(
              new THREE.BoxGeometry(0.014, Math.min(0.18, innerH * 0.14), 0.032),
              new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
            );
            handle.position.set(pw / 2 - 0.04, 0, 0.016);
            pivot.add(handle);
          }
          seg.add(pivot);
        }
      }

      /* Üst tavan gölgesi (içeriye doğru kararan bant) ve cam yansıması: sadece fotoğraf üzerinde */
      if (photoMode !== 'none' && !isGiyotin) {
        const shade = new THREE.Mesh(new THREE.PlaneGeometry(segW - 0.04, Math.min(0.5, innerH * 0.3)),
          new THREE.MeshBasicMaterial({ map: getShadeTex(), transparent: true, depthWrite: false, toneMapped: false }));
        shade.position.set(0, segH - railH - Math.min(0.5, innerH * 0.3) / 2, -0.02);
        seg.add(shade);
        const refl = new THREE.Mesh(new THREE.PlaneGeometry(segW - 0.04, innerH),
          new THREE.MeshBasicMaterial({ map: getReflTex(), transparent: true, depthWrite: false, toneMapped: false }));
        refl.position.set(0, railH + innerH / 2, 0.016);
        seg.add(refl);
      }

      if (photoMode === 'none') {
        const slabMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.05 });
        const floor = new THREE.Mesh(new THREE.BoxGeometry(segW + 0.16, 0.12, 0.55), slabMat);
        floor.position.set(0, -0.06, -0.22);
        floor.receiveShadow = true;
        seg.add(floor);

        const ceil = new THREE.Mesh(new THREE.BoxGeometry(segW + 0.16, 0.10, 0.55), slabMat);
        ceil.position.set(0, segH + 0.05, -0.22);
        seg.add(ceil);
      }

      return seg;
    }

    /* 2. MAĞAZA VİTRİNİ & KAPI */
    function buildVitrin(enM, boyM, cfg) {
      const grp = new THREE.Group();
      const sel = cfg.sel || {};
      const isLamine = sel.tip === 'lamine';
      const isKapi = sel.tip === 'kapi';
      const railH = Math.max(0.03, Math.min(0.08, (cfg.railMm || 40) / 1000));
      const frameColor = isLamine ? 0x22272e : 0xcbd5e1;

      const aluMat = new THREE.MeshStandardMaterial({ color: frameColor, metalness: 0.82, roughness: 0.24 });
      const glassMat = makeGlassMat(cfg);
      const steelMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.92, roughness: 0.16 });

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(enM, railH, 0.06), aluMat);
      topBar.position.set(0, boyM - railH / 2, 0);
      grp.add(topBar);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(enM, railH, 0.06), aluMat);
      botBar.position.set(0, railH / 2, 0);
      grp.add(botBar);
      [-enM / 2, enM / 2].forEach((x) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, boyM, 0.06), aluMat);
        post.position.set(x, boyM / 2, 0);
        grp.add(post);
      });

      const innerH = Math.max(0.3, boyM - railH * 2);
      const panels = Math.max(2, cfg.panelCounts[0] || 3);
      const doorIdx = Math.floor(panels / 2);
      const pw = (enM - 0.045) / panels;
      const foldFrac = Math.max(0, Math.min(1, (cfg.fold || 0) / 100));

      for (let i = 0; i < panels; i++) {
        const xCenter = -enM / 2 + 0.022 + pw * (i + 0.5);
        if (i === doorIdx || (isKapi && i === 0)) {
          const pivot = new THREE.Group();
          pivot.position.set(xCenter - pw / 2, railH + innerH / 2, 0);
          pivot.rotation.y = foldFrac * (Math.PI * 0.48);

          const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.008, innerH - 0.01, 0.014), glassMat);
          doorMesh.position.set(pw / 2, 0, 0);
          pivot.add(doorMesh);

          const hLen = Math.min(0.85, innerH * 0.36);
          const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, hLen, 16), steelMat);
          handle.position.set(pw - 0.11, 0, 0.045);
          pivot.add(handle);

          [-innerH / 2 + 0.04, innerH / 2 - 0.04].forEach((hy) => {
            const patch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.03), steelMat);
            patch.position.set(0.045, hy, 0);
            pivot.add(patch);
          });
          grp.add(pivot);
        } else {
          const pane = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.006, innerH, 0.012), glassMat);
          pane.position.set(xCenter, railH + innerH / 2, 0);
          grp.add(pane);
        }
      }

      if (photoMode === 'none') {
        const floor = new THREE.Mesh(new THREE.BoxGeometry(enM + 0.4, 0.08, 1.0), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }));
        floor.position.set(0, -0.04, 0);
        grp.add(floor);
      }

      return { grp, targetY: boyM * 0.5 };
    }

    /* 3. DEKORATİF AYNA */
    function buildAyna(enM, boyM, cfg) {
      const grp = new THREE.Group();
      const sel = cfg.sel || {};
      const iscilik = sel.iscilik || 'rodajli';
      const gloss = Math.max(0.2, Math.min(1, (cfg.gloss || 70) / 100));

      if (photoMode === 'none') {
        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(enM + 0.8, boyM + 0.6, 0.12),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })
        );
        wall.position.set(0, boyM / 2 + 0.2, -0.08);
        grp.add(wall);
      }

      const glassCfg = getGlassColor(cfg.colorId);
      const mirrorMat = new THREE.MeshPhysicalMaterial({
        color: cfg.colorId === 'seffaf' ? 0xdbeafe : glassCfg.hex,
        metalness: 0.92,
        roughness: Math.max(0.02, 0.14 - gloss * 0.1),
        reflectivity: 1.0,
        clearcoat: 1.0
      });

      const mirror = new THREE.Mesh(new THREE.BoxGeometry(enM, boyM, 0.016), mirrorMat);
      mirror.position.set(0, boyM / 2 + 0.2, 0);
      grp.add(mirror);

      if (iscilik === 'led') {
        const ledMat = new THREE.MeshBasicMaterial({ color: 0xffdf9e });
        const frame = new THREE.Mesh(new THREE.BoxGeometry(enM + 0.05, boyM + 0.05, 0.01), ledMat);
        frame.position.set(0, boyM / 2 + 0.2, -0.012);
        grp.add(frame);
        const glow = new THREE.PointLight(0xffd28a, 1.4, 3.5);
        glow.position.set(0, boyM / 2 + 0.2, 0.35);
        grp.add(glow);
      } else if (iscilik === 'baklava') {
        const lineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.8, roughness: 0.2 });
        const count = Math.max(3, Math.round(enM * 4));
        for (let i = -count; i <= count; i++) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.008, Math.hypot(enM, boyM) * 0.45, 0.006), lineMat);
          bar.position.set((i / count) * (enM * 0.35), boyM / 2 + 0.2, 0.009);
          bar.rotation.z = Math.PI / 4;
          grp.add(bar);
          const bar2 = bar.clone();
          bar2.rotation.z = -Math.PI / 4;
          grp.add(bar2);
        }
      } else if (iscilik === 'bizoteli') {
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
        const bT = new THREE.Mesh(new THREE.BoxGeometry(enM + 0.03, 0.025, 0.022), frameMat);
        bT.position.set(0, boyM + 0.2, 0.002); grp.add(bT);
        const bB = bT.clone(); bB.position.y = 0.2; grp.add(bB);
      }

      return { grp, targetY: boyM * 0.5 + 0.2 };
    }

    /* 4. MASA & SEHPA CAMI */
    function buildMasa(enM, boyM, cfg) {
      const grp = new THREE.Group();
      const sel = cfg.sel || {};
      const legH = 0.74;
      const thick = sel.kalinlik === '12mm' ? 0.026 : (sel.kalinlik === '10mm' ? 0.020 : 0.015);
      const glassMat = makeGlassMat(cfg, Math.max(0.45, getGlassColor(cfg.colorId).op));

      const top = new THREE.Mesh(new THREE.BoxGeometry(enM, thick, boyM), glassMat);
      top.position.set(0, legH + thick / 2, 0);
      top.castShadow = true;
      grp.add(top);

      const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe2f4ff, transparent: true, opacity: 0.7, roughness: 0.1 });
      const rimBox = new THREE.Mesh(new THREE.BoxGeometry(enM + 0.006, thick * 0.7, boyM + 0.006), edgeMat);
      rimBox.position.copy(top.position);
      rimBox.material.wireframe = true;
      grp.add(rimBox);

      const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.35 });
      const legGeo = new THREE.BoxGeometry(0.055, legH, 0.055);
      const ox = Math.max(0.15, enM / 2 - 0.12), oz = Math.max(0.12, boyM / 2 - 0.10);
      [[-ox, -oz], [ox, -oz], [-ox, oz], [ox, oz]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(lx, legH / 2, lz);
        leg.castShadow = true;
        grp.add(leg);
      });

      return { grp, targetY: legH * 0.55 };
    }

    function rebuild(cfg) {
      disposeGroup(modelGroup);
      lastDimAnchors = [];
      lastRect = null;
      lastWing = null;
      lastCat = cfg.cat || 'balkon';
      lastTopo = cfg.topo || 'I';
      lastAuto = cfg.autoSize !== false;
      showDims = cfg.showDims !== false;

      const enM = Math.max(0.4, (cfg.enCm || 300) / 100);
      const boyM = Math.max(0.4, (cfg.boyCm || 220) / 100);
      const cat = cfg.cat || 'balkon';
      let targetY = boyM * 0.5;

      /* Kullanıcının 3B konum / dönüş / ölçek ayarları */
      modelGroup.position.set(cfg.posX || 0, cfg.posY || 0, cfg.posZ || 0);
      modelGroup.rotation.y = ((cfg.rotY || 0) * Math.PI) / 180;
      const sc = cfg.scale3d || 1;
      modelGroup.scale.set(sc, sc, sc);

      if (cat === 'vitrin') {
        const res = buildVitrin(enM, boyM, cfg);
        modelGroup.add(res.grp);
        lastRect = { x0: -enM / 2, x1: enM / 2, y0: 0, y1: boyM, z: 0 };
        targetY = res.targetY;
        lastDimAnchors = [
          { a: new THREE.Vector3(-enM / 2, boyM + 0.18, 0.08), b: new THREE.Vector3(enM / 2, boyM + 0.18, 0.08), text: 'Vitrin En: ' + Math.round(enM * 100) + ' cm' },
          { a: new THREE.Vector3(-enM / 2 - 0.14, 0, 0.08), b: new THREE.Vector3(-enM / 2 - 0.14, boyM, 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
        ];
      } else if (cat === 'ayna') {
        const res = buildAyna(enM, boyM, cfg);
        modelGroup.add(res.grp);
        lastRect = { x0: -enM / 2, x1: enM / 2, y0: 0.2, y1: boyM + 0.2, z: 0 };
        targetY = res.targetY;
        lastDimAnchors = [
          { a: new THREE.Vector3(-enM / 2, boyM + 0.34, 0.08), b: new THREE.Vector3(enM / 2, boyM + 0.34, 0.08), text: 'Ayna En: ' + Math.round(enM * 100) + ' cm' },
          { a: new THREE.Vector3(-enM / 2 - 0.14, 0.2, 0.08), b: new THREE.Vector3(-enM / 2 - 0.14, boyM + 0.2, 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
        ];
      } else if (cat === 'masa') {
        const res = buildMasa(enM, boyM, cfg);
        modelGroup.add(res.grp);
        targetY = res.targetY;
        lastDimAnchors = [
          { a: new THREE.Vector3(-enM / 2, 0.88, boyM / 2), b: new THREE.Vector3(enM / 2, 0.88, boyM / 2), text: 'Masa En: ' + Math.round(enM * 100) + ' cm' },
          { a: new THREE.Vector3(enM / 2 + 0.1, 0.88, -boyM / 2), b: new THREE.Vector3(enM / 2 + 0.1, 0.88, boyM / 2), text: 'Derinlik: ' + Math.round(boyM * 100) + ' cm' }
        ];
      } else {
        const topo = cfg.topo || 'I';
        if (topo === 'L') {
          const lM = Math.max(0.5, (cfg.leftCm || 180) / 100);
          const rM = Math.max(0.5, (cfg.rightCm || 120) / 100);
          const p0 = cfg.panelCounts[0] || 3;
          const p1 = cfg.panelCounts[1] || 2;

          const segL = buildBalkonSegment(lM, boyM, p0, cfg, true, true);
          segL.position.set(-rM * 0.25, 0, 0);
          modelGroup.add(segL);

          const segR = buildBalkonSegment(rM, boyM, p1, cfg, false, true);
          segR.rotation.y = -Math.PI / 2;
          segR.position.set(-rM * 0.25 + lM / 2, 0, -rM / 2);
          modelGroup.add(segR);
          lastRect = { x0: -rM * 0.25 - lM / 2, x1: -rM * 0.25 + lM / 2, y0: 0, y1: boyM, z: 0 };
          lastWing = rM;

          lastDimAnchors = [
            { a: new THREE.Vector3(-rM * 0.25 - lM / 2, boyM + 0.22, 0.08), b: new THREE.Vector3(-rM * 0.25 + lM / 2, boyM + 0.22, 0.08), text: 'Sol: ' + Math.round(lM * 100) + ' cm (' + p0 + ' Kanat)' },
            { a: new THREE.Vector3(-rM * 0.25 + lM / 2 + 0.08, boyM + 0.22, 0), b: new THREE.Vector3(-rM * 0.25 + lM / 2 + 0.08, boyM + 0.22, -rM), text: 'Sağ: ' + Math.round(rM * 100) + ' cm (' + p1 + ' Kanat)' },
            { a: new THREE.Vector3(-rM * 0.25 - lM / 2 - 0.14, 0, 0.08), b: new THREE.Vector3(-rM * 0.25 - lM / 2 - 0.14, boyM, 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
          ];
        } else if (topo === 'U') {
          const frontM = Math.max(0.8, enM * 0.55);
          const sideM = Math.max(0.6, enM * 0.225);
          const pF = Math.max(2, Math.round((cfg.panelCounts[0] || 5) * 0.55));
          const pS = Math.max(1, Math.round(((cfg.panelCounts[0] || 5) - pF) / 2));

          const segF = buildBalkonSegment(frontM, boyM, pF, cfg, true, true);
          segF.position.set(0, 0, sideM / 2);
          modelGroup.add(segF);

          const segL = buildBalkonSegment(sideM, boyM, pS, cfg, true, false);
          segL.rotation.y = Math.PI / 2;
          segL.position.set(-frontM / 2, 0, 0);
          modelGroup.add(segL);

          const segR = buildBalkonSegment(sideM, boyM, pS, cfg, false, true);
          segR.rotation.y = -Math.PI / 2;
          segR.position.set(frontM / 2, 0, 0);
          modelGroup.add(segR);
          lastRect = { x0: -frontM / 2, x1: frontM / 2, y0: 0, y1: boyM, z: sideM / 2 };

          lastDimAnchors = [
            { a: new THREE.Vector3(-frontM / 2, boyM + 0.22, sideM / 2 + 0.08), b: new THREE.Vector3(frontM / 2, boyM + 0.22, sideM / 2 + 0.08), text: 'Ön: ' + Math.round(frontM * 100) + ' cm (' + pF + ' Kanat)' },
            { a: new THREE.Vector3(-frontM / 2 - 0.14, 0, sideM / 2 + 0.08), b: new THREE.Vector3(-frontM / 2 - 0.14, boyM, sideM / 2 + 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
          ];
        } else {
          const p0 = cfg.panelCounts[0] || 5;
          modelGroup.add(buildBalkonSegment(enM, boyM, p0, cfg, true, true));
          lastRect = { x0: -enM / 2, x1: enM / 2, y0: 0, y1: boyM, z: 0 };
          lastDimAnchors = [
            { a: new THREE.Vector3(-enM / 2, boyM + 0.22, 0.08), b: new THREE.Vector3(enM / 2, boyM + 0.22, 0.08), text: 'En: ' + Math.round(enM * 100) + ' cm (' + p0 + ' Kanat)' },
            { a: new THREE.Vector3(-enM / 2 - 0.14, 0, 0.08), b: new THREE.Vector3(-enM / 2 - 0.14, boyM, 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
          ];
        }
      }

      placeBackdrop();
      if (matchMode && applyMatch(false)) return;   // fotoğrafa kilitli kamera

      /* Kamera yalnızca model türü/boyutu belirgin değişince yeniden sığdırılır;
         kullanıcı döndürürken kaydırıcılar kamerayı sıçratmaz. */
      modelGroup.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(modelGroup);
      const rNow = bb.isEmpty() ? 0 : bb.getSize(new THREE.Vector3()).length() / 2;
      const key = cat + '|' + (cfg.topo || 'I');
      const first = fitKey === '';
      const changed = key !== fitKey || !fittedRadius || rNow > fittedRadius * 1.3 || rNow < fittedRadius * 0.65;
      fitKey = key;
      if (changed) fitCamera(first ? 'iso' : 'keep');
    }

    /* Köşelerden sahneyi çözer: kamera, lens ve (balkonda) görüntüyle tutarlı ölçüler */
    function computeScene() {
      if (!matchQuad || !lastRect) return null;
      const q0 = matchQuad.pts, q1 = (lastTopo === 'L' && lastCat === 'balkon' && matchQuad.pts2) ? matchQuad.pts2 : null;
      if (lastCat === 'balkon') {
        const sc = sceneFromQuads(lastRect, q0, q1, matchQuad.w, matchQuad.h, matchQuad.fov);
        if (sc && lastAuto) return sc;
        if (sc) {   // ölçüler elle girildi: lens tahmini korunur, kamera kullanıcının ölçüsüne göre kurulur
          const pose = poseFromQuad(lastRect, q0, matchQuad.w, matchQuad.h, sc.fov);
          if (pose) return { pose, rectC: lastRect, widthM: null, wingM: null, fov: sc.fov, twoVP: sc.twoVP };
        }
      }
      const pose = poseFromQuad(lastRect, q0, matchQuad.w, matchQuad.h, matchQuad.fov);
      return pose ? { pose, rectC: lastRect, widthM: null, wingM: null, fov: pose.fov, twoVP: false } : null;
    }

    /* Ölçüler görüntüyle %4'ten fazla uyuşmuyorsa arayüze tahmini ölçüleri bildirir */
    function maybeEmitEstimate(sc) {
      if (!estimateHandler || canvasId !== 'threeCanvas2' || lastCat !== 'balkon' || !sc.widthM) return;
      const curW = lastRect.x1 - lastRect.x0;
      const wDiff = Math.abs(sc.widthM - curW) / sc.widthM;
      if (lastTopo === 'L' && !(sc.wingM && lastWing)) return;   // L'de yan yüz yoksa tahmin güvenilmez
      const isL = lastTopo === 'L' && sc.wingM && lastWing;
      const wingDiff = isL ? Math.abs(sc.wingM - lastWing) / sc.wingM : 0;
      if (wDiff < 0.04 && wingDiff < 0.04) return;
      const payload = isL
        ? { topo: 'L', leftM: sc.widthM, rightM: sc.wingM, fov: sc.fov, twoVP: sc.twoVP }
        : { topo: lastTopo, widthM: sc.widthM, fov: sc.fov, twoVP: sc.twoVP };
      const key = JSON.stringify(payload, (k, v) => (typeof v === 'number' ? Math.round(v * 20) / 20 : v));
      if (key === lastEstKey) return;      // aynı tahmin tekrar tekrar gönderilmesin
      lastEstKey = key;
      estimateHandler(payload);
    }


    function applyMatch(animate) {
      matchActive = false;
      if (!matchMode || !matchQuad || !lastRect) { if (controls) controls.enabled = true; return false; }
      const sc = computeScene();
      if (!sc) { if (controls) controls.enabled = true; return false; }
      const pose = sc.pose;
      matchActive = true;
      matchInfo = { fov: pose.fov, auto: sc.twoVP || pose.auto, twoVP: sc.twoVP };
      maybeEmitEstimate(sc);
      if (controls) controls.enabled = false;

      const pos = new THREE.Vector3(pose.pos[0], pose.pos[1], pose.pos[2]);
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(pose.x[0], pose.x[1], pose.x[2]),
        new THREE.Vector3(pose.y[0], pose.y[1], pose.y[2]),
        new THREE.Vector3(pose.z[0], pose.z[1], pose.z[2])
      ));
      camera.near = 0.05;
      camera.far = Math.max(100, pos.length() * 20);
      if (!animate && camAnim) {            // geçiş sürerken hedefi güncelle, sıçratma
        camAnim.p1 = pos; camAnim.q1 = q; camAnim.f1 = pose.fov;
      } else if (animate) {
        camAnim = {
          t0: performance.now(), dur: 650,
          p0: camera.position.clone(), q0: camera.quaternion.clone(), f0: camera.fov,
          p1: pos, q1: q, f1: pose.fov
        };
      } else {
        camAnim = null;
        camera.position.copy(pos);
        camera.quaternion.copy(q);
        camera.fov = pose.fov;
        camera.updateProjectionMatrix();
      }
      return true;
    }

    /* Serbest moda geçerken orbit merkezini modele al (kamera olduğu yerde kalır) */
    function syncOrbitToModel() {
      modelGroup.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(modelGroup);
      if (box.isEmpty() || !controls) return;
      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(0.7, box.getSize(new THREE.Vector3()).length() / 2);
      controls.enabled = true;
      controls.minDistance = radius * 0.4;
      controls.maxDistance = radius * 9;
      controls.target.copy(center);
      controls.update();
      fittedRadius = radius;
    }

    /* Kamerayı modelin tamamı ve ölçü etiketleri görünecek şekilde konumlar */
    const VIEW_DIRS = {
      iso: new THREE.Vector3(0.62, 0.42, 0.66),
      front: new THREE.Vector3(0, 0.06, 1),
      side: new THREE.Vector3(1, 0.1, 0),
      top: new THREE.Vector3(0.001, 1, 0.12)
    };

    function fitCamera(mode) {
      if (canvas.clientWidth < 10 || canvas.clientHeight < 10) { pendingFit = mode; return; }
      pendingFit = null;
      modelGroup.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(modelGroup);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(0.7, box.getSize(new THREE.Vector3()).length() / 2);

      camera.aspect = canvas.clientWidth / canvas.clientHeight;
      const vFov = (camera.fov * Math.PI) / 180;
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
      const dist = (radius * 1.08) / Math.sin(Math.min(vFov, hFov) / 2);

      let dir;
      if (VIEW_DIRS[mode]) dir = VIEW_DIRS[mode].clone();
      else {
        const t = controls ? controls.target : new THREE.Vector3();
        dir = camera.position.clone().sub(t);
        if (dir.lengthSq() < 1e-4) dir = VIEW_DIRS.iso.clone();
      }
      dir.normalize();

      camera.near = 0.05;
      camera.far = Math.max(100, dist * 12);
      camera.position.copy(center).addScaledVector(dir, dist);
      camera.updateProjectionMatrix();
      if (controls) {
        controls.minDistance = radius * 0.4;
        controls.maxDistance = radius * 9;
        controls.target.copy(center);
        controls.update();
      } else camera.lookAt(center);
      fittedRadius = radius;
    }

    function setCameraView(mode) {
      swayBase = null;
      if (mode === 'auto') {
        autoRotate = !autoRotate;
        if (controls) controls.autoRotate = autoRotate;
        return autoRotate;
      }
      autoRotate = false;
      if (controls) controls.autoRotate = false;
      camAnim = null;
      camera.fov = 42;
      fitCamera(mode === 'fit' ? 'keep' : mode);
      return false;
    }

    /* mode: 'match' (fotoğrafa oturt) | 'free' / '3d-plane' (serbest 3B) | 'flat-bg' | 'none' */
    function setPhotoMode(imgEl, mode, depthVal) {
      swayBase = null;
      const wasMatch = matchActive;
      currentPhotoImg = imgEl || null;
      if (typeof depthVal === 'number') photoDepth = depthVal;
      const m = (imgEl && mode) ? mode : 'none';
      matchMode = m === 'match';
      photoMode = m === 'none' ? 'none' : (m === 'match' || m === 'flat-bg') ? 'flat-bg' : '3d-plane';
      rebuildPhotoBackdrop();
      if (matchMode) {
        applyMatch(!wasMatch && !!lastRect);
      } else {
        matchActive = false;
        camAnim = null;
        if (wasMatch) syncOrbitToModel(); else if (controls) controls.enabled = true;
      }
    }

    /* Köşe noktaları değişince yalnızca kamera yeniden hesaplanır (modeli yeniden kurmaz) */
    function setMatchQuad(info) {
      matchQuad = info || null;
      lastEstKey = '';
      if (matchMode) applyMatch(false);
      else if (photoMode === '3d-plane') placeBackdrop();
    }

    function updateDimOverlay() {
      if (!overlay) return;
      if (!showDims || !lastDimAnchors.length) { overlay.innerHTML = ''; return; }
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const pad = 8, placed = [];
      overlay.innerHTML = lastDimAnchors.map((d) => {
        const mid = d.a.clone().add(d.b).multiplyScalar(0.5).applyMatrix4(modelGroup.matrixWorld);
        mid.project(camera);
        if (mid.z > 1) return '';
        const half = d.text.length * 3.6 + 10;           // etiket yarı genişliği (yaklaşık)
        let x = (mid.x * 0.5 + 0.5) * w;
        let y = (-mid.y * 0.5 + 0.5) * h;
        x = Math.min(w - half - pad, Math.max(half + pad, x));
        y = Math.min(h - 22, Math.max(18, y));
        for (let i = 0; i < 8 && placed.some((p) => Math.abs(p.x - x) < half + p.half && Math.abs(p.y - y) < 24); i++) y += 26;
        y = Math.min(h - 22, y);
        placed.push({ x, y, half });
        return '<span class="three-dim-pill" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px">' + d.text + '</span>';
      }).join('');
    }

    function resize() {
      const parent = canvas.parentElement;
      if (!parent) return;
      /* Oturtma modunda alan fotoğrafla aynı oranda olmalı ki 3B ile fotoğraf birebir çakışsın */
      if (matchActive && matchQuad && parent.parentElement && parent.parentElement.clientWidth > 40) {
        const aspect = matchQuad.w / matchQuad.h;
        const maxW = parent.parentElement.clientWidth;
        const hh = Math.round(Math.min(maxW / aspect, Math.max(320, window.innerHeight * 0.72)));
        const ww = Math.round(hh * aspect);
        parent.classList.add('fitted');
        if (parent.style.width !== ww + 'px') parent.style.width = ww + 'px';
        if (parent.style.height !== hh + 'px') parent.style.height = hh + 'px';
      } else if (parent.classList.contains('fitted')) {
        parent.classList.remove('fitted');
        parent.style.width = parent.style.height = '';
      }
      const w = parent.clientWidth || 640;
      const h = parent.clientHeight || 380;
      if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
      }
    }

    /* Fotoğraftan canlandırma: eşleşen kamerayı model etrafında hafifçe salındırır (fotoğraf gerçek duvara yansıtıldığı için derinlik hissi verir) */
    let swayBase = null, swayT0 = 0;
    function setSway(on) {
      if (!on) {
        const was = !!swayBase;
        swayBase = null;
        if (was && controls && photoMode !== 'flat-bg') syncOrbitToModel();
        return false;
      }
      const sc = computeScene();
      if (!sc || photoMode !== '3d-plane') return false;
      const P = sc.pose;
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(P.x[0], P.x[1], P.x[2]), new THREE.Vector3(P.y[0], P.y[1], P.y[2]), new THREE.Vector3(P.z[0], P.z[1], P.z[2])));
      modelGroup.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(modelGroup);
      swayBase = { pos: new THREE.Vector3(P.pos[0], P.pos[1], P.pos[2]), q, fov: P.fov, pivot: bb.isEmpty() ? new THREE.Vector3() : bb.getCenter(new THREE.Vector3()) };
      swayT0 = performance.now();
      camAnim = null;
      if (controls) controls.enabled = false;
      camera.near = 0.05; camera.far = Math.max(100, swayBase.pos.length() * 20);
      return true;
    }

    function animate() {
      requestAnimationFrame(animate);
      if (canvas.offsetParent === null) return;
      resize();
      if (camAnim) {
        const k = Math.min(1, (performance.now() - camAnim.t0) / camAnim.dur);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        camera.position.lerpVectors(camAnim.p0, camAnim.p1, e);
        camera.quaternion.copy(camAnim.q0).slerp(camAnim.q1, e);
        camera.fov = camAnim.f0 + (camAnim.f1 - camAnim.f0) * e;
        camera.updateProjectionMatrix();
        if (k >= 1) camAnim = null;
      }
      if (swayBase) {
        const s = (performance.now() - swayT0) / 1000;
        const ang = Math.sin(s * 0.8) * 0.20;                 // yaklaşık ±11°
        const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
        camera.position.copy(swayBase.pos).sub(swayBase.pivot).applyQuaternion(qy).add(swayBase.pivot);
        camera.position.y += Math.sin(s * 0.5) * 0.05;
        camera.quaternion.copy(qy).multiply(swayBase.q);
        camera.fov = swayBase.fov; camera.updateProjectionMatrix();
      }
      if (pendingFit && !matchActive && !swayBase) fitCamera(pendingFit);
      if (controls && !matchActive && !swayBase) controls.update();   // OrbitControls oturtulmuş kamerayı bozmasın
      renderer.render(scene, camera);
      updateDimOverlay();
    }

    function captureComposite(imgEl, outW, outH) {
      if (!imgEl) return null;
      resize();
      renderer.render(scene, camera);
      const out = document.createElement('canvas');
      out.width = outW; out.height = outH;
      const octx = out.getContext('2d');

      if (photoMode === '3d-plane') {
        /* 3B sahne içi fotoğraf zaten WebGL içinde render edildi */
        octx.drawImage(canvas, 0, 0, outW, outH);
        return out.toDataURL('image/png');
      }

      const vw = canvas.clientWidth || 640;
      const vh = canvas.clientHeight || 340;
      const iw = imgEl.naturalWidth || outW;
      const ih = imgEl.naturalHeight || outH;
      const scale = Math.min(vw / iw, vh / ih);
      const dw = iw * scale, dh = ih * scale;
      const dx = (vw - dw) / 2, dy = (vh - dh) / 2;
      const pr = canvas.width / Math.max(1, vw);
      octx.drawImage(imgEl, 0, 0, outW, outH);
      octx.drawImage(canvas, dx * pr, dy * pr, dw * pr, dh * pr, 0, 0, outW, outH);
      return out.toDataURL('image/png');
    }

    renderer.setClearColor(0x070d18, 1);
    animate();

    return { setSway, rebuild, setCameraView, setPhotoMode, setMatchQuad, resize, captureComposite, isMatched: () => matchActive, getMatchInfo: () => matchInfo, _debug: () => ({ camera, modelGroup, photoGroup }) };
  }

  let vpStep2 = null;
  let vpStep4 = null;

  window.ThreeStudio = {
    init() {
      if (!vpStep2) vpStep2 = createViewport('threeCanvas2', 'threeDimOverlay2');
      if (!vpStep4) vpStep4 = createViewport('threeCanvas4', 'threeDimOverlay4');
    },
    sync(cfg) {
      this.init();
      if (vpStep2) vpStep2.rebuild(cfg);
      if (vpStep4) vpStep4.rebuild(cfg);
    },
    setCamera(which, mode) {
      this.init();
      const vp = which === 4 ? vpStep4 : vpStep2;
      return vp ? vp.setCameraView(mode) : false;
    },
    setPhotoMode(imgEl, mode, depthVal) {
      this.init();
      if (vpStep2) vpStep2.setPhotoMode(imgEl, mode, depthVal);
      if (vpStep4) vpStep4.setPhotoMode(imgEl, mode, depthVal);
    },
    setSway(on) {
      this.init();
      return vpStep2 ? vpStep2.setSway(on) : false;
    },
    onEstimate(fn) { estimateHandler = fn; },
    _debug() { return vpStep2 ? vpStep2._debug() : null; },
    setMatchQuad(info) {
      this.init();
      if (vpStep2) vpStep2.setMatchQuad(info);
      if (vpStep4) vpStep4.setMatchQuad(info);
    },
    isMatched() { return !!(vpStep2 && vpStep2.isMatched()); },
    getMatchInfo() { return vpStep2 ? vpStep2.getMatchInfo() : null; },
    _poseFromQuad: poseFromQuad,
    _sceneFromQuads: sceneFromQuads,
    resizeAll() {
      if (vpStep2) vpStep2.resize();
      if (vpStep4) vpStep4.resize();
    },
    captureComposite(imgEl, outW, outH) {
      this.init();
      return vpStep2 ? vpStep2.captureComposite(imgEl, outW, outH) : null;
    }
  };
})();