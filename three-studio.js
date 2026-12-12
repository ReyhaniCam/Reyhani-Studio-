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
    camera.position.set(3.2, 2.2, 4.4);

    const controls = typeof THREE.OrbitControls !== 'undefined'
      ? new THREE.OrbitControls(camera, canvas)
      : null;
    if (controls) {
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 1.4;
      controls.maxDistance = 14;
      controls.maxPolarAngle = Math.PI * 0.52;
      controls.target.set(0, 1.05, 0);
      controls.update();
    }

    /* Aydınlatma */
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

    /* Zemin ızgarası */
    const grid = new THREE.GridHelper(12, 24, 0x38bdf8, 0x1e293b);
    grid.position.y = -0.002;
    grid.material.opacity = 0.28;
    grid.material.transparent = true;
    scene.add(grid);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    let autoRotate = false;
    let transparentBg = false;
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

    function buildSegment(segW, segH, panels, cfg, isCornerLeft, isCornerRight) {
      const seg = new THREE.Group();
      const railH = Math.max(0.02, Math.min(0.07, (cfg.railMm || 35) / 1000));
      const railD = 0.055;
      const frameColor = getPalette(cfg.sistem);
      const glassCfg = getGlassColor(cfg.colorId);
      const gloss = Math.max(0.15, Math.min(1, (cfg.gloss || 70) / 100));

      const aluMat = new THREE.MeshStandardMaterial({
        color: frameColor,
        metalness: cfg.sistem === 'ahsap' ? 0.15 : 0.7,
        roughness: cfg.sistem === 'ahsap' ? 0.65 : 0.32
      });
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: glassCfg.hex,
        transparent: true,
        opacity: glassCfg.op,
        roughness: Math.max(0.04, 0.25 - gloss * 0.2),
        metalness: 0.12,
        reflectivity: gloss,
        side: THREE.DoubleSide
      });
      const sealMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.55, roughness: 0.2 });

      /* Üst ve Alt Alüminyum Baza Rayları */
      const railGeo = new THREE.BoxGeometry(segW, railH, railD);
      const topRail = new THREE.Mesh(railGeo, aluMat);
      topRail.position.set(0, segH - railH / 2, 0);
      topRail.castShadow = true;
      seg.add(topRail);

      const botRail = new THREE.Mesh(railGeo, aluMat);
      botRail.position.set(0, railH / 2, 0);
      botRail.receiveShadow = true;
      seg.add(botRail);

      /* Yan Dikmeler */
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
              /* Katlanır kanatlar sola toplanıp içe/dışa katlanır */
              const stackX = -segW / 2 + 0.04 + i * 0.028;
              px = closedX + (stackX - closedX) * foldFrac;
              rotY = (i === 0 ? 0 : (Math.PI * 0.44 * foldFrac));
              pz = Math.sin(rotY) * (pw * 0.45);
            }
          }

          const pivot = new THREE.Group();
          pivot.position.set(px, railH + innerH / 2, pz);
          pivot.rotation.y = rotY;

          const pane = new THREE.Mesh(pGeo, glassMat);
          pivot.add(pane);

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

      /* Alt Parapet / Balkon Döşemesi (Bağlam için) */
      const slabMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.05 });
      const floor = new THREE.Mesh(new THREE.BoxGeometry(segW + 0.16, 0.12, 0.55), slabMat);
      floor.position.set(0, -0.06, -0.22);
      floor.receiveShadow = true;
      seg.add(floor);

      const ceil = new THREE.Mesh(new THREE.BoxGeometry(segW + 0.16, 0.10, 0.55), slabMat);
      ceil.position.set(0, segH + 0.05, -0.22);
      seg.add(ceil);

      return seg;
    }

    function rebuild(cfg) {
      disposeGroup(modelGroup);
      lastDimAnchors = [];
      showDims = cfg.showDims !== false;

      const enM = Math.max(0.6, (cfg.enCm || 300) / 100);
      const boyM = Math.max(0.6, (cfg.boyCm || 220) / 100);
      const topo = cfg.topo || 'I';

      if (topo === 'L') {
        const lM = Math.max(0.5, (cfg.leftCm || 180) / 100);
        const rM = Math.max(0.5, (cfg.rightCm || 120) / 100);
        const p0 = cfg.panelCounts[0] || 3;
        const p1 = cfg.panelCounts[1] || 2;

        const segL = buildSegment(lM, boyM, p0, cfg, true, true);
        segL.position.set(-rM * 0.25, 0, 0);
        modelGroup.add(segL);

        const segR = buildSegment(rM, boyM, p1, cfg, false, true);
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

        const segF = buildSegment(frontM, boyM, pF, cfg, true, true);
        segF.position.set(0, 0, sideM / 2);
        modelGroup.add(segF);

        const segL = buildSegment(sideM, boyM, pS, cfg, true, false);
        segL.rotation.y = Math.PI / 2;
        segL.position.set(-frontM / 2, 0, 0);
        modelGroup.add(segL);

        const segR = buildSegment(sideM, boyM, pS, cfg, false, true);
        segR.rotation.y = -Math.PI / 2;
        segR.position.set(frontM / 2, 0, 0);
        modelGroup.add(segR);

        lastDimAnchors = [
          { a: new THREE.Vector3(-frontM / 2, boyM + 0.22, sideM / 2 + 0.08), b: new THREE.Vector3(frontM / 2, boyM + 0.22, sideM / 2 + 0.08), text: 'Ön: ' + Math.round(frontM * 100) + ' cm (' + pF + ' Kanat)' },
          { a: new THREE.Vector3(-frontM / 2 - 0.14, 0, sideM / 2 + 0.08), b: new THREE.Vector3(-frontM / 2 - 0.14, boyM, sideM / 2 + 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
        ];
      } else {
        const p0 = cfg.panelCounts[0] || 5;
        const seg = buildSegment(enM, boyM, p0, cfg, true, true);
        modelGroup.add(seg);

        lastDimAnchors = [
          { a: new THREE.Vector3(-enM / 2, boyM + 0.22, 0.08), b: new THREE.Vector3(enM / 2, boyM + 0.22, 0.08), text: 'En: ' + Math.round(enM * 100) + ' cm (' + p0 + ' Kanat)' },
          { a: new THREE.Vector3(-enM / 2 - 0.14, 0, 0.08), b: new THREE.Vector3(-enM / 2 - 0.14, boyM, 0.08), text: 'Boy: ' + Math.round(boyM * 100) + ' cm' }
        ];
      }

      if (controls) {
        controls.target.set(0, boyM * 0.5, 0);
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
      if (mode === 'front') camera.position.set(t.x, t.y + 0.1, 4.6);
      else if (mode === 'side') camera.position.set(4.6, t.y + 0.2, t.z);
      else if (mode === 'top') camera.position.set(t.x, 5.4, t.z + 0.4);
      else camera.position.set(3.2, t.y + 1.1, 4.2);
      if (controls) controls.update();
      return false;
    }

    function setPhotoBg(imgEl, enabled) {
      transparentBg = !!enabled;
      const bgImg = canvas.parentElement && canvas.parentElement.querySelector('.three-bg-img');
      if (bgImg) {
        if (transparentBg && imgEl && imgEl.src) {
          bgImg.src = imgEl.src;
          bgImg.hidden = false;
        } else {
          bgImg.hidden = true;
        }
      }
      grid.visible = !transparentBg;
      renderer.setClearColor(0x070d18, transparentBg ? 0 : 1);
    }

    function updateDimOverlay() {
      if (!overlay) return;
      if (!showDims || !lastDimAnchors.length) { overlay.innerHTML = ''; return; }
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      overlay.innerHTML = lastDimAnchors.map((d) => {
        const mid = d.a.clone().add(d.b).multiplyScalar(0.5);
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
    renderer.setClearColor(0x070d18, 1);
    animate();

    return { rebuild, setCameraView, setPhotoBg, resize };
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
    setPhotoBg(imgEl, enabled) {
      this.init();
      if (vpStep2) vpStep2.setPhotoBg(imgEl, enabled);
    },
    resizeAll() {
      if (vpStep2) vpStep2.resize();
      if (vpStep4) vpStep4.resize();
    }
  };
})();
