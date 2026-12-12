(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  function createViewport(canvasId, overlayId) {
    const canvas = $(canvasId);
    const overlay = $(overlayId);
    if (!canvas || typeof THREE === 'undefined') return null;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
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
        opacity: forceOp !== undefined ? forceOp : glassCfg.op,
        roughness: Math.max(0.03, 0.25 - gloss * 0.2),
        metalness: 0.14,
        reflectivity: gloss,
        side: THREE.DoubleSide
      });
    }

    /* Yüklenen fotoğrafı 3B kabartmalı sahne duvarına dök */
    function rebuildPhotoBackdrop() {
      disposeGroup(photoGroup);
      const bgImg = canvas.parentElement && canvas.parentElement.querySelector('.three-bg-img');

      if (!currentPhotoImg || photoMode === 'none') {
        if (bgImg) bgImg.hidden = true;
        grid.visible = true;
        renderer.setClearColor(0x070d18, 1);
        return;
      }

      if (photoMode === 'flat-bg') {
        if (bgImg) {
          bgImg.src = currentPhotoImg.src;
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
      const planeH = 4.2;
      const planeW = planeH * aspect;

      const texCanvas = document.createElement('canvas');
      texCanvas.width = Math.min(1024, iw);
      texCanvas.height = Math.round(texCanvas.width / aspect);
      const tctx = texCanvas.getContext('2d');
      tctx.drawImage(currentPhotoImg, 0, 0, texCanvas.width, texCanvas.height);

      /* Parlaklık tabanlı 3B derinlik haritası (aydınlık alanlar önde, karanlık boşluklar derin) */
      const depthCanvas = document.createElement('canvas');
      depthCanvas.width = 160;
      depthCanvas.height = Math.max(80, Math.round(160 / aspect));
      const dctx = depthCanvas.getContext('2d');
      dctx.drawImage(currentPhotoImg, 0, 0, depthCanvas.width, depthCanvas.height);
      const imgData = dctx.getImageData(0, 0, depthCanvas.width, depthCanvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        d[i] = d[i + 1] = d[i + 2] = lum;
      }
      dctx.putImageData(imgData, 0, 0);

      const colorTex = new THREE.CanvasTexture(texCanvas);
      const dispTex = new THREE.CanvasTexture(depthCanvas);

      const geo = new THREE.PlaneGeometry(planeW, planeH, 64, 48);
      const mat = new THREE.MeshStandardMaterial({
        map: colorTex,
        displacementMap: dispTex,
        displacementScale: photoDepth,
        roughness: 0.88,
        metalness: 0.04,
        side: THREE.DoubleSide
      });

      const backdrop = new THREE.Mesh(geo, mat);
      backdrop.position.set(0, planeH / 2 - 0.15, -1.1);
      backdrop.receiveShadow = true;
      photoGroup.add(backdrop);
    }

    /* 1. CAM BALKON SEGMENTİ */
    function buildBalkonSegment(segW, segH, panels, cfg, isCornerLeft, isCornerRight) {
      const seg = new THREE.Group();
      const railH = Math.max(0.02, Math.min(0.07, (cfg.railMm || 35) / 1000));
      const railD = 0.055;
      const frameColor = getPalette(cfg.sistem);

      const aluMat = new THREE.MeshStandardMaterial({
        color: frameColor,
        metalness: cfg.sistem === 'ahsap' ? 0.15 : 0.7,
        roughness: cfg.sistem === 'ahsap' ? 0.65 : 0.32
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
        targetY = res.targetY;
        lastDimAnchors = [
          { a: new THREE.Vector3(-enM / 2, boyM + 0.18, 0.08), b: new THREE.Vector3(enM / 2, boyM + 0.18, 0.08), text: 'Vitrin En: ' + Math.round(enM * 100) + ' cm' },
          { a: new THREE.Vector3(-enM / 2 - 0.14, 0, 0.08), b: new THREE.Vector3(-enM / 2 - 0.14, boyM, 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
        ];
      } else if (cat === 'ayna') {
        const res = buildAyna(enM, boyM, cfg);
        modelGroup.add(res.grp);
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

          lastDimAnchors = [
            { a: new THREE.Vector3(-frontM / 2, boyM + 0.22, sideM / 2 + 0.08), b: new THREE.Vector3(frontM / 2, boyM + 0.22, sideM / 2 + 0.08), text: 'Ön: ' + Math.round(frontM * 100) + ' cm (' + pF + ' Kanat)' },
            { a: new THREE.Vector3(-frontM / 2 - 0.14, 0, sideM / 2 + 0.08), b: new THREE.Vector3(-frontM / 2 - 0.14, boyM, sideM / 2 + 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
          ];
        } else {
          const p0 = cfg.panelCounts[0] || 5;
          modelGroup.add(buildBalkonSegment(enM, boyM, p0, cfg, true, true));
          lastDimAnchors = [
            { a: new THREE.Vector3(-enM / 2, boyM + 0.22, 0.08), b: new THREE.Vector3(enM / 2, boyM + 0.22, 0.08), text: 'En: ' + Math.round(enM * 100) + ' cm (' + p0 + ' Kanat)' },
            { a: new THREE.Vector3(-enM / 2 - 0.14, 0, 0.08), b: new THREE.Vector3(-enM / 2 - 0.14, boyM, 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
          ];
        }
      }

      if (controls) {
        controls.target.set(cfg.posX || 0, targetY + (cfg.posY || 0), cfg.posZ || 0);
        controls.update();
      }
    }

    function setCameraView(mode) {
      if (mode === 'auto') {
        autoRotate = !autoRotate;
        if (controls) controls.autoRotate = autoRotate;
        return autoRotate;
      }
      autoRotate = false;
      if (controls) controls.autoRotate = false;
      const t = controls ? controls.target.clone() : new THREE.Vector3(0, 1.05, 0);
      if (mode === 'front') camera.position.set(t.x, t.y + 0.05, 4.6);
      else if (mode === 'side') camera.position.set(4.6, t.y + 0.2, t.z);
      else if (mode === 'top') camera.position.set(t.x, 5.4, t.z + 0.4);
      else camera.position.set(2.8, t.y + 0.9, 4.4);
      if (controls) controls.update();
      return false;
    }

    function setPhotoMode(imgEl, mode, depthVal) {
      currentPhotoImg = imgEl || null;
      photoMode = (imgEl && mode && mode !== 'none') ? mode : 'none';
      if (typeof depthVal === 'number') photoDepth = depthVal;
      rebuildPhotoBackdrop();
    }

    function updateDimOverlay() {
      if (!overlay) return;
      if (!showDims || !lastDimAnchors.length) { overlay.innerHTML = ''; return; }
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      overlay.innerHTML = lastDimAnchors.map((d) => {
        const mid = d.a.clone().add(d.b).multiplyScalar(0.5).applyMatrix4(modelGroup.matrixWorld);
        mid.project(camera);
        if (mid.z > 1) return '';
        const x = (mid.x * 0.5 + 0.5) * w;
        const y = (-mid.y * 0.5 + 0.5) * h;
        return '<span class="three-dim-pill" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px">' + d.text + '</span>';
      }).join('');
    }

    function resize() {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = parent.clientWidth || 640;
      const h = parent.clientHeight || 380;
      if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
      }
    }

    function animate() {
      requestAnimationFrame(animate);
      if (canvas.offsetParent === null) return;
      resize();
      if (controls) controls.update();
      renderer.render(scene, camera);
      updateDimOverlay();
    }

    function captureComposite(imgEl, outW, outH) {
      if (!imgEl) return null;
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

    return { rebuild, setCameraView, setPhotoMode, resize, captureComposite };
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