/* ==========================================================================
   三阶卡通着色器工具 + 2.2 头身 Q版盲盒手办 3D 建模工厂（6位打工人 + 3位BOSS）
   ========================================================================== */
const toonCache = new Map();
const outlineBlackMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.BackSide });
let sharedToonGradient = null;

function getToonGradient() {
  if (sharedToonGradient) return sharedToonGradient;
  const data = new Uint8Array([155, 215, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.LuminanceFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

function toonMat(hex) {
  if (toonCache.has(hex)) return toonCache.get(hex);
  const mat = new THREE.MeshToonMaterial({
    color: hex,
    gradientMap: getToonGradient()
  });
  toonCache.set(hex, mat);
  return mat;
}

function createOutlinedMesh(geo, mat, scaleFactor = 1.055) {
  const group = new THREE.Group();
  const main = new THREE.Mesh(geo, mat);
  group.add(main);
  const out = new THREE.Mesh(geo, outlineBlackMat);
  out.scale.setScalar(scaleFactor);
  group.add(out);
  return group;
}

function createLatheOutlined(points, mat, scaleFactor = 1.032, segments = 20) {
  const ordered = points[0][1] > points[points.length - 1][1] ? [...points].reverse() : [...points];
  const yMin = ordered[0][1];
  const yMax = ordered[ordered.length - 1][1];
  const yMid = (yMin + yMax) * 0.5;

  const closedPts = [];
  if (ordered[0][0] > 0.001) closedPts.push(new THREE.Vector2(0, yMin));
  ordered.forEach(([r, y]) => closedPts.push(new THREE.Vector2(r, y)));
  const last = ordered[ordered.length - 1];
  if (last[0] > 0.001) closedPts.push(new THREE.Vector2(0, yMax));

  const geo = new THREE.LatheGeometry(closedPts, segments);
  const group = new THREE.Group();
  const main = new THREE.Mesh(geo, mat);
  const out = new THREE.Mesh(geo, outlineBlackMat);
  const yScale = 1.025;
  out.scale.set(scaleFactor, yScale, scaleFactor);
  out.position.y = yMid * (1 - yScale);
  group.add(main, out);
  return group;
}

function create3DFaceTexture(mood = 'normal', opts = {}) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  const INK = '#2B1810';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 眉毛
  ctx.strokeStyle = INK;
  ctx.lineWidth = 14;
  if (mood === 'determined' || mood === 'smug') {
    ctx.beginPath(); ctx.moveTo(132, 186); ctx.lineTo(212, 204); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(380, 186); ctx.lineTo(300, 204); ctx.stroke();
  } else if (mood === 'hurt') {
    ctx.beginPath(); ctx.moveTo(136, 206); ctx.lineTo(210, 188); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(376, 206); ctx.lineTo(302, 188); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(136, 194); ctx.quadraticCurveTo(176, 174, 214, 192); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(298, 192); ctx.quadraticCurveTo(336, 174, 376, 194); ctx.stroke();
  }

  // 眼睛（河南少爷支持酷黑墨镜贴图）
  if (opts.sunglasses && mood !== 'hurt') {
    ctx.fillStyle = '#14171f';
    ctx.strokeStyle = '#090b0f';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.roundRect(114, 216, 122, 82, 18); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(276, 216, 122, 82, 18); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(236, 248); ctx.lineTo(276, 248); ctx.stroke();

    // 墨镜漫画斜高光
    ctx.fillStyle = 'rgba(116, 192, 252, 0.72)';
    ctx.beginPath();
    ctx.moveTo(132, 228); ctx.lineTo(166, 228); ctx.lineTo(144, 286); ctx.lineTo(124, 286);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(294, 228); ctx.lineTo(328, 228); ctx.lineTo(306, 286); ctx.lineTo(286, 286);
    ctx.closePath(); ctx.fill();
  } else if (mood === 'hurt') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 14;
    [[176, 260], [336, 260]].forEach(([ex, ey]) => {
      ctx.beginPath();
      ctx.moveTo(ex - 26, ey - 22); ctx.lineTo(ex + 26, ey + 22);
      ctx.moveTo(ex + 26, ey - 22); ctx.lineTo(ex - 26, ey + 22);
      ctx.stroke();
    });
  } else if (mood === 'happy') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 15;
    [[176, 266], [336, 266]].forEach(([ex, ey]) => {
      ctx.beginPath(); ctx.arc(ex, ey + 8, 30, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    });
  } else {
    [[176, 262], [336, 262]].forEach(([ex, ey]) => {
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(ex, ey, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7a4424';
      ctx.beginPath(); ctx.arc(ex, ey + 8, 20, 0, Math.PI); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ex - 11, ey - 11, 11, 0, Math.PI * 2); ctx.arc(ex + 12, ey + 10, 5.5, 0, Math.PI * 2); ctx.fill();

      if (opts.lashes) {
        ctx.strokeStyle = INK; ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(ex - 32, ey - 8); ctx.lineTo(ex - 44, ey - 20);
        ctx.moveTo(ex + 32, ey - 8); ctx.lineTo(ex + 44, ey - 20);
        ctx.stroke();
      }
    });
  }

  // 费主任圆角方形眼镜
  if (opts.glasses) {
    ctx.strokeStyle = INK; ctx.lineWidth = 11;
    ctx.beginPath(); ctx.roundRect(120, 218, 112, 86, 16); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(280, 218, 112, 86, 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(232, 258); ctx.lineTo(280, 258); ctx.stroke();
  }

  // 额头红三瓣古风花钿（洋芋、雯雯）
  if (opts.huadian) {
    ctx.fillStyle = '#e03131';
    ctx.beginPath();
    ctx.ellipse(256, 152, 7, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(238, 164, 11, 6, -0.4, 0, Math.PI * 2);
    ctx.ellipse(274, 164, 11, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 粉嫩腮红
  ctx.fillStyle = 'rgba(255, 135, 135, 0.62)';
  ctx.beginPath();
  ctx.ellipse(122, 316, 34, 20, 0, 0, Math.PI * 2);
  ctx.ellipse(390, 316, 34, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  // 嘴巴
  ctx.strokeStyle = INK; ctx.lineWidth = 11;
  if (mood === 'happy' || (mood === 'normal' && opts.openMouth)) {
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath(); ctx.arc(256, 330, 30, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (mood === 'hurt') {
    ctx.fillStyle = '#ff8787';
    ctx.beginPath(); ctx.ellipse(256, 346, 18, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (mood === 'smug') {
    ctx.beginPath(); ctx.moveTo(228, 348); ctx.quadraticCurveTo(256, 328, 286, 348); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(256, 326, 26, 0.14 * Math.PI, 0.86 * Math.PI); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createChibiBase(faceOpts = {}) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const headR = 0.43;
  const skinMat = toonMat(0xffdfc4);
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xff9e9e, transparent: true, opacity: 0.65 });
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.18, 0);
  bodyPivot.add(headGroup);

  const headGeo = new THREE.SphereGeometry(headR, 32, 24);
  const headMain = new THREE.Mesh(headGeo, skinMat);
  headMain.scale.set(1.05, 0.96, 0.98);
  const headOutline = new THREE.Mesh(new THREE.SphereGeometry(headR + 0.014, 32, 24), outlineBlackMat);
  headOutline.scale.set(1.05, 0.96, 0.98);
  headGroup.add(headMain, headOutline);

  [-1, 1].forEach((s) => {
    const ear = createOutlinedMesh(new THREE.SphereGeometry(0.088, 14, 12), skinMat, 1.05);
    ear.scale.set(0.75, 1.05, 0.85);
    ear.position.set(s * (headR * 1.04), -0.03, -0.02);
    headGroup.add(ear);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), blushMat);
    cheek.scale.set(1.2, 0.75, 0.4);
    cheek.position.set(s * 0.23, -0.09, headR * 0.90);
    headGroup.add(cheek);
  });

  const textures = {
    normal: create3DFaceTexture('normal', faceOpts),
    happy: create3DFaceTexture('happy', faceOpts),
    determined: create3DFaceTexture('determined', faceOpts),
    hurt: create3DFaceTexture('hurt', faceOpts),
    smug: create3DFaceTexture('smug', faceOpts)
  };

  const faceMat = new THREE.MeshBasicMaterial({
    map: textures.normal,
    transparent: true,
    alphaTest: 0.05,
    side: THREE.FrontSide,
    depthWrite: false
  });

  const faceGeo = new THREE.SphereGeometry(
    headR + 0.016,
    28,
    18,
    Math.PI / 2 - 0.60,
    1.20,
    Math.PI / 2 - 0.46,
    0.92
  );
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.scale.set(1.05, 0.96, 0.98);
  faceMesh.rotation.set(0, 0, 0);
  faceMesh.renderOrder = 5;
  headGroup.add(faceMesh);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 24),
    new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.26 })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.01;
  root.add(shadowDisc);

  return { root, bodyPivot, headGroup, skinMat, faceMat, textures, headR, shadowDisc };
}

function createClosedHairVolume(hairMat, backDrop = 0.14) {
  const capGroup = new THREE.Group();
  const crown = createOutlinedMesh(new THREE.SphereGeometry(0.452, 28, 22), hairMat, 1.03);
  crown.scale.set(1.07, 1.00, 1.02);
  crown.position.set(0, 0.055, -0.088);
  capGroup.add(crown);

  if (backDrop > 0) {
    const nape = createOutlinedMesh(new THREE.SphereGeometry(0.42, 22, 16), hairMat, 1.03);
    nape.scale.set(1.05, 0.90, 0.86);
    nape.position.set(0, -backDrop, -0.14);
    capGroup.add(nape);
  }
  return capGroup;
}

function attachStandardLimbs(bodyPivot, skinMat, sleeveMat, pantsMat, shoeMat, isSkirt = false) {
  const armL = new THREE.Group();
  armL.position.set(-0.27, 0.74, 0);
  bodyPivot.add(armL);
  const sleeveL = createLatheOutlined([[0.055, 0.04], [0.088, -0.02], [0.098, -0.17], [0.072, -0.18]], sleeveMat, 1.04, 16);
  sleeveL.rotation.z = -0.14;
  const handL = createOutlinedMesh(new THREE.SphereGeometry(0.068, 14, 12), skinMat, 1.05);
  handL.position.set(-0.02, -0.22, 0);
  armL.add(sleeveL, handL);

  const armR = new THREE.Group();
  armR.position.set(0.27, 0.74, 0);
  bodyPivot.add(armR);
  const sleeveR = createLatheOutlined([[0.055, 0.04], [0.088, -0.02], [0.098, -0.17], [0.072, -0.18]], sleeveMat, 1.04, 16);
  sleeveR.rotation.z = 0.14;
  const handR = createOutlinedMesh(new THREE.SphereGeometry(0.068, 14, 12), skinMat, 1.05);
  handR.position.set(0.02, -0.22, 0);
  armR.add(sleeveR, handR);

  const legL = new THREE.Group();
  legL.position.set(-0.125, 0.34, 0);
  bodyPivot.add(legL);
  if (!isSkirt) {
    const pantL = createLatheOutlined([[0.082, 0.02], [0.092, -0.10], [0.086, -0.20], [0.065, -0.21]], pantsMat, 1.04, 16);
    legL.add(pantL);
  }
  const shoeL = createOutlinedMesh(new THREE.SphereGeometry(0.095, 14, 10), shoeMat, 1.05);
  shoeL.scale.set(0.95, 0.62, 1.38);
  shoeL.position.set(0, -0.25, 0.035);
  const soleL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.23), toonMat(0xffffff));
  soleL.position.set(0, -0.295, 0.035);
  legL.add(shoeL, soleL);

  const legR = new THREE.Group();
  legR.position.set(0.125, 0.34, 0);
  bodyPivot.add(legR);
  if (!isSkirt) {
    const pantR = createLatheOutlined([[0.082, 0.02], [0.092, -0.10], [0.086, -0.20], [0.065, -0.21]], pantsMat, 1.04, 16);
    legR.add(pantR);
  }
  const shoeR = createOutlinedMesh(new THREE.SphereGeometry(0.095, 14, 10), shoeMat, 1.05);
  shoeR.scale.set(0.95, 0.62, 1.38);
  shoeR.position.set(0, -0.25, 0.035);
  const soleR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.23), toonMat(0xffffff));
  soleR.position.set(0, -0.295, 0.035);
  legR.add(shoeR, soleR);

  return { armL, armR, legL, legR };
}

function wrapCharacterAPI(base, limbs) {
  return {
    root: base.root,
    parts: {
      bodyPivot: base.bodyPivot,
      headGroup: base.headGroup,
      shadowDisc: base.shadowDisc,
      armL: limbs.armL,
      armR: limbs.armR,
      legL: limbs.legL,
      legR: limbs.legR
    },
    setMood(mood) {
      if (base.textures[mood]) {
        base.faceMat.map = base.textures[mood];
        base.faceMat.needsUpdate = true;
      }
    },
    setGhost(isGhost) {
      base.root.traverse((obj) => {
        if (obj.isMesh && obj.material && obj !== base.shadowDisc && obj.material !== outlineBlackMat && obj.material !== base.faceMat) {
          obj.material.transparent = isGhost;
          obj.material.opacity = isGhost ? 0.42 : 1.0;
        }
      });
    }
  };
}

function buildPlayableCharacter(charId) {
  const fallback = _buildPlayableFallback(charId);
  if (typeof Xiaohe3D !== 'undefined' && typeof Xiaohe3D.wrapCharacter === 'function') {
    if ((Xiaohe3D.hasModel && Xiaohe3D.hasModel(charId)) || charId === 'henanshaoye') {
      return Xiaohe3D.wrapCharacter(fallback, charId);
    }
  }
  return fallback;
}

function _buildPlayableFallback(charId) {
  if (charId === 'xiaohe') {
    const base = createChibiBase();
    const brownHair = toonMat(0x4b2c20);
    const capDark = toonMat(0x3c3e42);
    const greenJacket = toonMat(0x387d5c);
    const lapelGreen = toonMat(0x44966f);
    const whiteTee = toonMat(0xf7f7f7);
    const shoeDark = toonMat(0x2b2d30);

    base.headGroup.add(createClosedHairVolume(brownHair, 0.05));
    const cowlick = createOutlinedMesh(new THREE.SphereGeometry(0.15, 14, 12), brownHair, 1.04);
    cowlick.scale.set(1.25, 0.85, 1.0);
    cowlick.position.set(0.08, 0.46, -0.04);
    base.headGroup.add(cowlick);

    [-0.12, 0.02, 0.14].forEach((bx, idx) => {
      const bang = createOutlinedMesh(new THREE.ConeGeometry(0.075, 0.13, 10), brownHair, 1.04);
      bang.rotation.x = Math.PI * 0.86;
      bang.rotation.z = (idx - 1) * -0.18;
      bang.position.set(bx, 0.21, 0.39);
      base.headGroup.add(bang);
    });

    const visorRing = createOutlinedMesh(new THREE.TorusGeometry(0.45, 0.052, 12, 28), capDark, 1.04);
    visorRing.rotation.x = Math.PI * 0.48;
    visorRing.scale.set(1.06, 1.02, 1.15);
    visorRing.position.set(0, 0.24, -0.02);
    const brim = createOutlinedMesh(new THREE.SphereGeometry(0.36, 18, 12), capDark, 1.04);
    brim.scale.set(1.18, 0.14, 0.82);
    brim.position.set(0, 0.21, 0.34);
    brim.rotation.x = 0.14;
    base.headGroup.add(visorRing, brim);

    [0.24, 0.31].forEach((bx, idx) => {
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.025), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      badge.position.set(bx, 0.26 - idx * 0.015, 0.41 - idx * 0.04);
      badge.rotation.y = 0.55;
      base.headGroup.add(badge);
    });

    const jacket = createLatheOutlined([[0.15, 0.26], [0.21, 0.22], [0.26, 0.02], [0.29, -0.22], [0.25, -0.24]], greenJacket, 1.032, 20);
    jacket.position.y = 0.58;
    base.bodyPivot.add(jacket);

    const tee = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.235, 0.45, 14, 1, false, -0.52, 1.04), whiteTee);
    tee.position.set(0, 0.58, 0.072);
    base.bodyPivot.add(tee);

    [-1, 1].forEach((s) => {
      const lapel = createOutlinedMesh(new THREE.BoxGeometry(0.08, 0.18, 0.04), lapelGreen, 1.05);
      lapel.position.set(s * 0.12, 0.72, 0.21);
      lapel.rotation.z = s * -0.24;
      base.bodyPivot.add(lapel);
    });

    const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, greenJacket, greenJacket, shoeDark, false);
    return wrapCharacterAPI(base, limbs);
  }

  if (charId === 'yangyu') {
    const base = createChibiBase({ huadian: true, lashes: true });
    const blackHair = toonMat(0x1e1b22);
    const skyBlue = toonMat(0x5aa4df);
    const crimson = toonMat(0xd9383a);
    const creamSkirt = toonMat(0xf5e8c7);
    const goldMat = toonMat(0xfcc419);

    base.headGroup.add(createClosedHairVolume(blackHair, 0.08));

    [-1, 1].forEach((s) => {
      const loop = createOutlinedMesh(new THREE.TorusGeometry(0.16, 0.044, 10, 22), blackHair, 1.04);
      loop.scale.set(0.85, 1.35, 0.85);
      loop.position.set(s * 0.17, 0.52, -0.05);
      loop.rotation.z = s * -0.22;
      base.headGroup.add(loop);

      const tie = createOutlinedMesh(new THREE.CylinderGeometry(0.058, 0.058, 0.048, 12), crimson, 1.06);
      tie.position.set(s * 0.16, 0.36, -0.04);
      base.headGroup.add(tie);

      const f1 = createOutlinedMesh(new THREE.SphereGeometry(0.085, 12, 10), toonMat(0x74c0fc), 1.04);
      f1.position.set(s * 0.37, 0.28, 0.02);
      const f2 = createOutlinedMesh(new THREE.SphereGeometry(0.072, 12, 10), toonMat(0xb197fc), 1.04);
      f2.position.set(s * 0.44, 0.18, 0.0);
      base.headGroup.add(f1, f2);

      const pin = createOutlinedMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.30, 8), goldMat, 1.06);
      pin.position.set(s * 0.47, -0.04, 0.02);
      base.headGroup.add(pin);
    });

    const blouse = createLatheOutlined([[0.15, 0.24], [0.21, 0.18], [0.24, 0.02]], skyBlue, 1.032, 20);
    blouse.position.y = 0.58;
    const sash = createLatheOutlined([[0.235, 0.04], [0.245, -0.04]], crimson, 1.035, 20);
    sash.position.y = 0.58;
    const bow = createOutlinedMesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), crimson, 1.08);
    bow.position.set(0, 0.57, 0.24);
    const skirt = createLatheOutlined([[0.24, -0.03], [0.32, -0.28], [0.36, -0.48], [0.32, -0.50]], creamSkirt, 1.03, 22);
    skirt.position.y = 0.58;
    base.bodyPivot.add(blouse, sash, bow, skirt);

    const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, skyBlue, creamSkirt, crimson, true);
    const cup = createOutlinedMesh(new THREE.CylinderGeometry(0.068, 0.052, 0.16, 14), toonMat(0x4e2e1e), 1.05);
    cup.position.set(0.02, -0.20, 0.11);
    const lid = createOutlinedMesh(new THREE.CylinderGeometry(0.072, 0.072, 0.022, 14), toonMat(0xffffff), 1.05);
    lid.position.set(0.02, -0.115, 0.11);
    const straw = createOutlinedMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.12, 8), toonMat(0xffffff), 1.06);
    straw.position.set(0.02, -0.06, 0.11);
    limbs.armR.add(cup, lid, straw);

    return wrapCharacterAPI(base, limbs);
  }

  if (charId === 'xiaojiao') {
    const base = createChibiBase();
    const blackHair = toonMat(0x1e1b22);
    const beigeHoodie = toonMat(0xe2ddd0);
    const whiteTee = toonMat(0xffffff);
    const navyPants = toonMat(0x24303e);
    const brownShoe = toonMat(0x4a3525);

    base.headGroup.add(createClosedHairVolume(blackHair, 0.04));
    [-0.22, -0.11, 0, 0.11, 0.22].forEach((bx, idx) => {
      const bang = createOutlinedMesh(new THREE.ConeGeometry(0.075, 0.14, 8), blackHair, 1.04);
      bang.rotation.x = Math.PI * 0.88;
      bang.position.set(bx, 0.23 - (idx % 2) * 0.025, 0.38);
      base.headGroup.add(bang);
    });

    const hoodie = createLatheOutlined([[0.16, 0.25], [0.22, 0.20], [0.27, 0.0], [0.29, -0.22], [0.25, -0.24]], beigeHoodie, 1.032, 20);
    hoodie.position.y = 0.58;
    const tee = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.23, 0.45, 14, 1, false, -0.48, 0.96), whiteTee);
    tee.position.set(0, 0.58, 0.072);
    const hood = createOutlinedMesh(new THREE.TorusGeometry(0.19, 0.058, 10, 18), beigeHoodie, 1.04);
    hood.rotation.x = Math.PI * 0.42;
    hood.position.set(0, 0.78, -0.10);
    base.bodyPivot.add(hoodie, tee, hood);

    const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, beigeHoodie, navyPants, brownShoe, false);
    return wrapCharacterAPI(base, limbs);
  }

  if (charId === 'xinyue') {
    const base = createChibiBase({ lashes: true });
    const blackHair = toonMat(0x1e1b22);
    const crimsonDress = toonMat(0xc63d2d);
    const pearlWhite = toonMat(0xfff9eb);
    const tealSkirt = toonMat(0x4b7b96);
    const crownBlue = toonMat(0x74c0fc);
    const goldMat = toonMat(0xfcc419);

    base.headGroup.add(createClosedHairVolume(blackHair, 0.14));
    const bun = createOutlinedMesh(new THREE.SphereGeometry(0.22, 16, 14), blackHair, 1.035);
    bun.position.set(0, 0.44, -0.08);
    base.headGroup.add(bun);

    const crownBase = createOutlinedMesh(new THREE.BoxGeometry(0.32, 0.08, 0.12), crownBlue, 1.05);
    crownBase.position.set(0, 0.36, 0.12);
    const crownPeak = createOutlinedMesh(new THREE.ConeGeometry(0.11, 0.17, 8), goldMat, 1.05);
    crownPeak.position.set(0, 0.46, 0.12);
    const gem = createOutlinedMesh(new THREE.SphereGeometry(0.038, 10, 8), crimsonDress, 1.06);
    gem.position.set(0, 0.39, 0.19);
    base.headGroup.add(crownBase, crownPeak, gem);

    [-1, 1].forEach((s) => {
      const pearl = createOutlinedMesh(new THREE.SphereGeometry(0.032, 10, 8), pearlWhite, 1.08);
      pearl.position.set(s * 0.25, 0.25, 0.23);
      base.headGroup.add(pearl);
    });
    [0.14, 0.24].forEach((py) => {
      const pin = createOutlinedMesh(new THREE.CylinderGeometry(0.011, 0.011, 0.22, 8), goldMat, 1.08);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(-0.44, py, -0.06);
      base.headGroup.add(pin);
    });

    const top = createLatheOutlined([[0.15, 0.24], [0.22, 0.18], [0.25, -0.04]], crimsonDress, 1.032, 20);
    top.position.y = 0.58;
    const shawl = createLatheOutlined([[0.17, 0.23], [0.33, 0.09], [0.37, 0.01]], pearlWhite, 1.035, 22);
    shawl.position.y = 0.58;
    const skirt = createLatheOutlined([[0.25, -0.04], [0.33, -0.28], [0.37, -0.48], [0.33, -0.50]], tealSkirt, 1.03, 22);
    skirt.position.y = 0.58;
    base.bodyPivot.add(top, shawl, skirt);

    const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, crimsonDress, tealSkirt, toonMat(0x2b1d14), true);
    return wrapCharacterAPI(base, limbs);
  }

  if (charId === 'henanshaoye') {
    // 河南少爷专属 Q 版 3D 低模：大背头 + 炫酷黑墨镜 + 黑色高定西装 + 白衬衫 + 金表车钥匙
    const base = createChibiBase({ sunglasses: true });
    const blackHair = toonMat(0x1b1a20);
    const blackSuit = toonMat(0x20252e);
    const lapelDark = toonMat(0x2e3542);
    const whiteShirt = toonMat(0xffffff);
    const goldMat = toonMat(0xfcc419);
    const shoeBlack = toonMat(0x14161a);

    base.headGroup.add(createClosedHairVolume(blackHair, 0.04));

    // 帅气微挑背头顶部发浪
    const pompadour = createOutlinedMesh(new THREE.SphereGeometry(0.30, 16, 12), blackHair, 1.035);
    pompadour.scale.set(1.22, 0.52, 1.08);
    pompadour.position.set(0.04, 0.37, 0.04);
    pompadour.rotation.z = -0.10;
    base.headGroup.add(pompadour);

    // 立体墨镜镜框与镜腿
    const shadesMat = toonMat(0x12151c);
    [-0.14, 0.14].forEach((gx) => {
      const lens = createOutlinedMesh(new THREE.BoxGeometry(0.17, 0.105, 0.03), shadesMat, 1.06);
      lens.position.set(gx, 0.0, 0.445);
      base.headGroup.add(lens);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.03), shadesMat);
    bridge.position.set(0, 0.015, 0.45);
    base.headGroup.add(bridge);

    // 黑色修身西装外套 + 白色内搭 + 翻领 + 金色徽章
    const suit = createLatheOutlined([[0.155, 0.26], [0.215, 0.21], [0.26, 0.0], [0.285, -0.22], [0.245, -0.24]], blackSuit, 1.032, 20);
    suit.position.y = 0.58;
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.22, 0.45, 14, 1, false, -0.46, 0.92), whiteShirt);
    shirt.position.set(0, 0.58, 0.072);
    base.bodyPivot.add(suit, shirt);

    [-1, 1].forEach((s) => {
      const lapel = createOutlinedMesh(new THREE.BoxGeometry(0.075, 0.20, 0.038), lapelDark, 1.05);
      lapel.position.set(s * 0.115, 0.71, 0.215);
      lapel.rotation.z = s * -0.22;
      base.bodyPivot.add(lapel);
    });

    const goldPin = createOutlinedMesh(new THREE.SphereGeometry(0.026, 10, 8), goldMat, 1.08);
    goldPin.position.set(0.14, 0.67, 0.245);
    base.bodyPivot.add(goldPin);

    const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, blackSuit, blackSuit, shoeBlack, false);

    // 左腕金色名表 + 右手沃尔沃车钥匙小挂件
    const goldWatch = createOutlinedMesh(new THREE.CylinderGeometry(0.074, 0.074, 0.038, 12), goldMat, 1.06);
    goldWatch.position.set(-0.02, -0.185, 0);
    limbs.armL.add(goldWatch);

    const keyFob = createOutlinedMesh(new THREE.BoxGeometry(0.042, 0.072, 0.024), toonMat(0x1a1d24), 1.08);
    keyFob.position.set(0.02, -0.27, 0.055);
    const keyRing = createOutlinedMesh(new THREE.TorusGeometry(0.024, 0.006, 6, 12), goldMat, 1.1);
    keyRing.position.set(0.02, -0.225, 0.055);
    limbs.armR.add(keyFob, keyRing);

    return wrapCharacterAPI(base, limbs);
  }

  // 雯雯
  const base = createChibiBase({ huadian: true, openMouth: true, lashes: true });
  const blackHair = toonMat(0x1e1b22);
  const royalBlue = toonMat(0x2b6cb0);
  const coralOrange = toonMat(0xd95338);
  const peonyOrange = toonMat(0xff922b);
  const peonyPink = toonMat(0xffa8a8);
  const goldMat = toonMat(0xfcc419);

  base.headGroup.add(createClosedHairVolume(blackHair, 0.10));
  const bun = createOutlinedMesh(new THREE.SphereGeometry(0.24, 16, 14), blackHair, 1.035);
  bun.position.set(0, 0.44, -0.08);
  base.headGroup.add(bun);

  [-1, 1].forEach((s) => {
    const puff = createOutlinedMesh(new THREE.SphereGeometry(0.17, 14, 12), blackHair, 1.035);
    puff.scale.set(0.95, 1.25, 0.9);
    puff.position.set(s * 0.40, 0.08, -0.05);
    base.headGroup.add(puff);
  });

  const flower1 = createOutlinedMesh(new THREE.SphereGeometry(0.135, 14, 12), peonyOrange, 1.045);
  flower1.position.set(-0.22, 0.34, 0.14);
  const flower2 = createOutlinedMesh(new THREE.SphereGeometry(0.115, 12, 10), peonyPink, 1.045);
  flower2.position.set(-0.14, 0.48, 0.04);
  const flower3 = createOutlinedMesh(new THREE.SphereGeometry(0.075, 10, 8), toonMat(0xffffff), 1.05);
  flower3.position.set(0.26, 0.33, 0.12);
  const tassel = createOutlinedMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), goldMat, 1.06);
  tassel.position.set(-0.48, 0.02, 0.02);
  base.headGroup.add(flower1, flower2, flower3, tassel);

  const top = createLatheOutlined([[0.15, 0.24], [0.22, 0.18], [0.25, -0.02]], royalBlue, 1.032, 20);
  top.position.y = 0.58;
  const band = createLatheOutlined([[0.23, 0.06], [0.25, -0.02]], toonMat(0xfff9db), 1.035, 20);
  band.position.y = 0.58;
  const skirt = createLatheOutlined([[0.25, -0.02], [0.33, -0.28], [0.37, -0.48], [0.33, -0.50]], coralOrange, 1.03, 22);
  skirt.position.y = 0.58;
  base.bodyPivot.add(top, band, skirt);

  const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, royalBlue, coralOrange, toonMat(0x5c2b29), true);
  return wrapCharacterAPI(base, limbs);
}

function buildNpcCharacter(npcId) {
  const fallback = _buildNpcFallback(npcId);
  if (typeof Xiaohe3D !== 'undefined' && Xiaohe3D.hasModel && Xiaohe3D.hasModel(npcId)) {
    return Xiaohe3D.wrapCharacter(fallback, npcId);
  }
  return fallback;
}

function _buildNpcFallback(npcId) {
  const blackMat = toonMat(0x1e1b22);

  if (npcId === 'najie') {
    const base = createChibiBase({ lashes: true });
    const whiteBlazer = toonMat(0xffffff);
    const blackSlacks = toonMat(0x212529);
    const redLanyard = toonMat(0xe03131);
    const silverMat = toonMat(0xdee2e6);

    base.headGroup.add(createClosedHairVolume(blackMat, 0.18));
    const longWave = createLatheOutlined([[0.36, 0.05], [0.43, -0.22], [0.39, -0.46], [0.45, -0.68]], blackMat, 1.028, 22);
    longWave.scale.set(1.06, 1, 0.72);
    longWave.position.set(0, 0, -0.15);
    base.headGroup.add(longWave);

    [-1, 1].forEach((s) => {
      const sideHair = createLatheOutlined([[0.06, 0.16], [0.095, -0.08], [0.08, -0.34], [0.04, -0.44]], blackMat, 1.04, 14);
      sideHair.position.set(s * 0.42, 0.04, 0.01);
      sideHair.rotation.z = s * 0.08;
      base.headGroup.add(sideHair);

      const earring = createOutlinedMesh(new THREE.OctahedronGeometry(0.042), silverMat, 1.08);
      earring.position.set(s * 0.46, -0.15, 0.03);
      base.headGroup.add(earring);
    });

    const blazer = createLatheOutlined([[0.15, 0.25], [0.21, 0.20], [0.25, 0.0], [0.28, -0.22], [0.24, -0.24]], whiteBlazer, 1.032, 20);
    blazer.position.y = 0.58;
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.22, 0.44, 14, 1, false, -0.46, 0.92), blackSlacks);
    inner.position.set(0, 0.58, 0.072);
    const lanyard = createOutlinedMesh(new THREE.TorusGeometry(0.115, 0.018, 8, 16, Math.PI), redLanyard, 1.06);
    lanyard.rotation.z = Math.PI;
    lanyard.position.set(0, 0.73, 0.225);
    base.bodyPivot.add(blazer, inner, lanyard);

    const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, whiteBlazer, blackSlacks, blackSlacks, false);
    return wrapCharacterAPI(base, limbs);
  }

  if (npcId === 'feizhuren') {
    const base = createChibiBase({ glasses: true });
    const navySuit = toonMat(0x23334c);
    const lightShirt = toonMat(0xb7d4ea);
    const tieMat = toonMat(0x6c859e);
    const shoeMat = toonMat(0x1a1a1a);

    base.headGroup.add(createClosedHairVolume(blackMat, 0.04));
    const topWave = createOutlinedMesh(new THREE.SphereGeometry(0.32, 16, 12), blackMat, 1.03);
    topWave.scale.set(1.18, 0.48, 1.05);
    topWave.position.set(0.04, 0.36, 0.01);
    base.headGroup.add(topWave);

    const frameMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
    [-0.135, 0.135].forEach((gx) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.011, 8, 18), frameMat);
      rim.position.set(gx, 0.0, 0.45);
      base.headGroup.add(rim);
    });

    const suit = createLatheOutlined([[0.16, 0.25], [0.22, 0.20], [0.26, 0.0], [0.28, -0.22], [0.24, -0.24]], navySuit, 1.032, 20);
    suit.position.y = 0.58;
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.22, 0.44, 14, 1, false, -0.45, 0.90), lightShirt);
    shirt.position.set(0, 0.58, 0.072);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.30, 0.04), tieMat);
    tie.position.set(0, 0.56, 0.255);
    base.bodyPivot.add(suit, shirt, tie);

    const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, navySuit, navySuit, shoeMat, false);
    return wrapCharacterAPI(base, limbs);
  }

  // 静姐
  const base = createChibiBase({ openMouth: true, lashes: true });
  const charcoalMat = toonMat(0x2d2f34);
  const pantsMat = toonMat(0x2b3642);
  const blueLanyard = toonMat(0x364fc7);
  const silverMat = toonMat(0xdbe4ff);

  base.headGroup.add(createClosedHairVolume(blackMat, 0.12));

  [-1, 1].forEach((side) => {
    const bobSide = createLatheOutlined(
      [[0.04, 0.24], [0.11, 0.10], [0.12, -0.10], [0.09, -0.25], [0.03, -0.30]],
      blackMat,
      1.035,
      16
    );
    bobSide.scale.set(0.82, 1.0, 1.25);
    bobSide.position.set(side * 0.42, 0.02, -0.03);
    bobSide.rotation.z = side * -0.12;
    base.headGroup.add(bobSide);

    const earring = createOutlinedMesh(new THREE.BoxGeometry(0.026, 0.08, 0.026), silverMat, 1.08);
    earring.position.set(side * 0.46, -0.12, 0.03);
    base.headGroup.add(earring);
  });

  const shirt = createLatheOutlined([[0.15, 0.25], [0.21, 0.20], [0.25, 0.0], [0.27, -0.22], [0.24, -0.24]], charcoalMat, 1.032, 20);
  shirt.position.y = 0.58;
  const lanyard = createOutlinedMesh(new THREE.TorusGeometry(0.115, 0.018, 8, 16, Math.PI), blueLanyard, 1.06);
  lanyard.rotation.z = Math.PI;
  lanyard.position.set(0, 0.73, 0.205);
  base.bodyPivot.add(shirt, lanyard);

  const limbs = attachStandardLimbs(base.bodyPivot, base.skinMat, charcoalMat, pantsMat, blackMat, false);
  const watch = createOutlinedMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 12), toonMat(0x1a1a1a), 1.06);
  watch.position.set(-0.02, -0.19, 0);
  limbs.armL.add(watch);
  return wrapCharacterAPI(base, limbs);
}