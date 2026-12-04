/* ==========================================================================
   3D 场景初始化、走廊环境、北京16区主题换肤、障碍物与金币工厂
   ========================================================================== */
let scene, camera, renderer;
let runnerGroup, showcaseGroup, stageGroup, overtimeGroup;
let playerObj = null, npcObj = null, showcaseObj = null;
let stageVictoryChar = null, stageSunburst = null;
let overtimeBossObj = null, overtimePlayerObj = null;
let dirLight, hemiLight;

const CORRIDOR_SEGS = [];
const SEG_LEN = 14;
const SEG_COUNT = 8;
let floorMeshMat, wallMeshMat, ceilMeshMat, trimMeshMat, sidePropMat;

const activeObstacles = [];
const activeCoins = [];
const smashedParticles = [];
let exitGateGroup = null;
let skillShieldMesh = null;

function initThree() {
  const canvas = document.getElementById('game-canvas');
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd99b52);
  scene.fog = new THREE.Fog(0xd99b52, 22, 74);

  camera = new THREE.PerspectiveCamera(56, 9 / 16, 0.1, 140);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  hemiLight = new THREE.HemisphereLight(0xffffff, 0x8d6e63, 0.96);
  scene.add(hemiLight);
  dirLight = new THREE.DirectionalLight(0xfff9db, 0.85);
  dirLight.position.set(6, 16, 10);
  scene.add(dirLight);

  runnerGroup = new THREE.Group();
  showcaseGroup = new THREE.Group();
  stageGroup = new THREE.Group();
  overtimeGroup = new THREE.Group();
  scene.add(runnerGroup, showcaseGroup, stageGroup, overtimeGroup);

  buildCorridor();
  buildVictoryStage();
  buildOvertimeStage();
  resizeViewport();
  window.addEventListener('resize', resizeViewport);
  Xiaohe3D.preload(showToast);
}

function resizeViewport() {
  const shell = document.getElementById('app-shell');
  const w = shell.clientWidth || 360;
  const h = shell.clientHeight || 640;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

function buildCorridor() {
  floorMeshMat = new THREE.MeshToonMaterial({ color: 0xffe885, gradientMap: getToonGradient() });
  wallMeshMat = new THREE.MeshToonMaterial({ color: 0xd98a3c, gradientMap: getToonGradient() });
  ceilMeshMat = new THREE.MeshToonMaterial({ color: 0x5c3c24, gradientMap: getToonGradient() });
  trimMeshMat = new THREE.MeshToonMaterial({ color: 0xffd43b, gradientMap: getToonGradient() });
  sidePropMat = new THREE.MeshToonMaterial({ color: 0x8d5524, gradientMap: getToonGradient() });
  const laneStripeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const screenMat = toonMat(0x4dabf7);

  for (let i = 0; i < SEG_COUNT; i++) {
    const seg = new THREE.Group();
    seg.position.z = -i * SEG_LEN + 8;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.4, SEG_LEN), floorMeshMat);
    floor.position.y = -0.2;
    seg.add(floor);

    [-3.52, -1.17, 1.17, 3.52].forEach((lx) => {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, SEG_LEN), laneStripeMat);
      line.position.set(lx, 0.015, 0);
      seg.add(line);
    });

    [-4.9, 4.9].forEach((wx) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.2, SEG_LEN), wallMeshMat);
      wall.position.set(wx, 2.9, 0);
      seg.add(wall);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, SEG_LEN), trimMeshMat);
      trim.position.set(wx, 1.35, 0);
      seg.add(trim);

      [-3.5, 3.5].forEach((dz) => {
        const desk = createOutlinedMesh(new THREE.BoxGeometry(1.1, 0.88, 2.2), sidePropMat, 1.04);
        desk.position.set(wx > 0 ? 4.05 : -4.05, 0.44, dz);
        seg.add(desk);

        const monitor = createOutlinedMesh(new THREE.BoxGeometry(0.16, 0.55, 0.72), screenMat, 1.06);
        monitor.position.set(wx > 0 ? 3.85 : -3.85, 1.14, dz);
        seg.add(monitor);
      });
    });

    const ceil = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.4, SEG_LEN), ceilMeshMat);
    ceil.position.y = 6.0;
    seg.add(ceil);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.25, 0.45), trimMeshMat);
    beam.position.set(0, 5.75, 0);
    seg.add(beam);

    runnerGroup.add(seg);
    CORRIDOR_SEGS.push(seg);
  }

  skillShieldMesh = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.055, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x51cf66 })
  );
  ring.rotation.x = Math.PI / 2;
  skillShieldMesh.add(ring);
  for (let k = 0; k < 4; k++) {
    const icon = createOutlinedMesh(new THREE.BoxGeometry(0.22, 0.28, 0.08), toonMat(0xfff9db), 1.1);
    const ang = (k / 4) * Math.PI * 2;
    icon.position.set(Math.cos(ang) * 0.92, 0.14, Math.sin(ang) * 0.92);
    skillShieldMesh.add(icon);
  }
  skillShieldMesh.visible = false;
  runnerGroup.add(skillShieldMesh);
}

function applyChapterTheme(chapterIdx, instant = false) {
  const th = CHAPTER_THEMES[chapterIdx % CHAPTER_THEMES.length];
  state.targetBg.setHex(th.bgHex);
  floorMeshMat.color.setHex(th.floorHex);
  wallMeshMat.color.setHex(th.wallHex);
  ceilMeshMat.color.setHex(th.ceilHex);
  trimMeshMat.color.setHex(th.trimHex);
  const propColors = [0x8d5524, 0x6c757d, 0xc97a3a, 0x2b2d42, 0x40c057, 0x495057];
  sidePropMat.color.setHex(th.propHex !== undefined ? th.propHex : propColors[chapterIdx % propColors.length]);
  if (instant) {
    scene.background.copy(state.targetBg);
    scene.fog.color.copy(state.targetBg);
  }
}

function buildVictoryStage() {
  const base1 = createOutlinedMesh(new THREE.CylinderGeometry(2.0, 2.2, 0.34, 24), toonMat(0x7048e8), 1.03);
  base1.position.y = -0.17;
  const base2 = createOutlinedMesh(new THREE.CylinderGeometry(1.65, 1.75, 0.16, 24), toonMat(0xffd43b), 1.04);
  base2.position.y = 0.05;
  stageGroup.add(base1, base2);

  stageSunburst = new THREE.Group();
  stageSunburst.position.set(0, 1.5, -2.5);
  for (let i = 0; i < 12; i++) {
    const ray = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 3.6, 3),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe066 : 0xff922b })
    );
    const ang = (i / 12) * Math.PI * 2;
    ray.position.set(Math.cos(ang) * 1.6, Math.sin(ang) * 1.6, 0);
    ray.rotation.z = ang - Math.PI / 2;
    stageSunburst.add(ray);
  }
  stageGroup.add(stageSunburst);
  stageGroup.visible = false;
}

function buildOvertimeStage() {
  const floor = createOutlinedMesh(new THREE.CylinderGeometry(2.3, 2.3, 0.24, 24), toonMat(0x343a40), 1.03);
  floor.position.y = -0.12;
  const desk = createOutlinedMesh(new THREE.BoxGeometry(1.5, 0.74, 0.75), toonMat(0x8d5524), 1.04);
  desk.position.set(0.6, 0.37, 0.2);
  const laptop = createOutlinedMesh(new THREE.BoxGeometry(0.44, 0.30, 0.06), toonMat(0x74c0fc), 1.08);
  laptop.position.set(0.6, 0.89, 0.2);
  overtimeGroup.add(floor, desk, laptop);
  overtimeGroup.visible = false;
}

function buildChapterObstacle(chapterIdx, kind) {
  const g = new THREE.Group();
  const th = CHAPTER_THEMES[chapterIdx % CHAPTER_THEMES.length];
  const ch = (th && typeof th.obstacleStyleIdx === 'number') ? (th.obstacleStyleIdx % 6) : (chapterIdx % 6);

  if (kind === 'low') {
    if (ch === 0) {
      const box1 = createOutlinedMesh(new THREE.BoxGeometry(1.45, 0.85, 0.95), toonMat(0xd4a373), 1.05);
      box1.position.y = 0.425;
      const tape = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.25), toonMat(0xfcc419));
      tape.position.y = 0.72;
      g.add(box1, tape);
    } else if (ch === 1) {
      const b1 = createOutlinedMesh(new THREE.BoxGeometry(1.5, 0.86, 0.9), toonMat(0x74c0fc), 1.05);
      b1.position.y = 0.43;
      const label = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.28, 0.94), toonMat(0xffffff));
      label.position.y = 0.48;
      g.add(b1, label);
    } else if (ch === 2) {
      const desk = createOutlinedMesh(new THREE.BoxGeometry(1.55, 0.72, 0.95), toonMat(0xe8590c), 1.05);
      desk.position.y = 0.36;
      const proj = createOutlinedMesh(new THREE.BoxGeometry(0.62, 0.24, 0.52), toonMat(0xf8f9fa), 1.07);
      proj.position.y = 0.84;
      g.add(desk, proj);
    } else if (ch === 3) {
      const box = createOutlinedMesh(new THREE.BoxGeometry(1.48, 0.88, 0.92), toonMat(0x2b2d42), 1.05);
      box.position.y = 0.44;
      const led = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 0.96), new THREE.MeshBasicMaterial({ color: 0x22b8cf }));
      led.position.y = 0.65;
      g.add(box, led);
    } else if (ch === 4) {
      [-0.36, 0.36].forEach((bx) => {
        const jug = createOutlinedMesh(new THREE.CylinderGeometry(0.32, 0.34, 0.86, 12), toonMat(0x74c0fc), 1.06);
        jug.position.set(bx, 0.43, 0);
        g.add(jug);
      });
    } else {
      const base = createOutlinedMesh(new THREE.BoxGeometry(1.62, 0.82, 0.85), toonMat(0xfcc419), 1.05);
      base.position.y = 0.41;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.84, 0.89), toonMat(0x1a1a1a));
      stripe.position.y = 0.41;
      g.add(base, stripe);
    }
  } else if (kind === 'high') {
    const pillarColors = [0xff6b6b, 0x339af0, 0xf76707, 0xf06595, 0x20c997, 0xfcc419];
    const pMat = toonMat(pillarColors[ch]);
    const darkMat = toonMat(0x2b2d42);

    [-0.86, 0.86].forEach((px) => {
      const post = createOutlinedMesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 10), darkMat, 1.08);
      post.position.set(px, 1.1, 0);
      g.add(post);
    });
    const bar = createOutlinedMesh(new THREE.BoxGeometry(1.9, 0.72, 0.38), pMat, 1.05);
    bar.position.y = 1.62;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 0.42), toonMat(0xfff9db));
    stripe.position.y = 1.62;
    g.add(bar, stripe);
  } else if (kind === 'tall') {
    if (ch === 0) {
      const chair = createOutlinedMesh(new THREE.BoxGeometry(1.3, 1.95, 1.0), toonMat(0x495057), 1.045);
      chair.position.y = 0.98;
      const papers = createOutlinedMesh(new THREE.BoxGeometry(0.95, 0.6, 0.8), toonMat(0xfff9db), 1.06);
      papers.position.y = 2.25;
      g.add(chair, papers);
    } else if (ch === 1) {
      const cab = createOutlinedMesh(new THREE.BoxGeometry(1.42, 2.35, 1.05), toonMat(0x868e96), 1.045);
      cab.position.y = 1.175;
      g.add(cab);
    } else if (ch === 2) {
      const board = createOutlinedMesh(new THREE.BoxGeometry(1.58, 2.25, 0.42), toonMat(0xf8f9fa), 1.05);
      board.position.y = 1.25;
      const chart = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.46), toonMat(0xff922b));
      chart.position.y = 1.45;
      g.add(board, chart);
    } else if (ch === 3) {
      const rack = createOutlinedMesh(new THREE.BoxGeometry(1.45, 2.45, 1.1), toonMat(0x1e1b33), 1.045);
      rack.position.y = 1.225;
      [0.7, 1.3, 1.9].forEach((ly, i) => {
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.12, 1.15),
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x22b8cf : 0xf06595 })
        );
        led.position.y = ly;
        g.add(led);
      });
      g.add(rack);
    } else if (ch === 4) {
      const cart = createOutlinedMesh(new THREE.BoxGeometry(1.45, 2.15, 1.05), toonMat(0x2f9e44), 1.045);
      cart.position.y = 1.075;
      const pot = createOutlinedMesh(new THREE.CylinderGeometry(0.32, 0.36, 0.65, 12), toonMat(0x5c3c24), 1.06);
      pot.position.y = 2.4;
      g.add(cart, pot);
    } else {
      const col = createOutlinedMesh(new THREE.CylinderGeometry(0.68, 0.72, 2.6, 14), toonMat(0x495057), 1.04);
      col.position.y = 1.3;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.73, 0.73, 0.42, 14), toonMat(0xfcc419));
      band.position.y = 1.05;
      g.add(col, band);
    }
  } else {
    const shirtColors = [0x339af0, 0x20c997, 0xff922b, 0x845ef7, 0xff6b6b, 0x495057];
    const shirtMat = toonMat(shirtColors[ch]);
    const head = createOutlinedMesh(new THREE.SphereGeometry(0.34, 14, 10), toonMat(0xffe2ce), 1.06);
    head.position.y = 1.36;
    const hair = createOutlinedMesh(new THREE.SphereGeometry(0.35, 12, 10), toonMat(0x211e26), 1.06);
    hair.position.set(0, 1.46, -0.05);
    const body = createOutlinedMesh(new THREE.CylinderGeometry(0.28, 0.34, 0.72, 12), shirtMat, 1.055);
    body.position.y = 0.72;
    const legs = createOutlinedMesh(new THREE.BoxGeometry(0.46, 0.4, 0.34), toonMat(0x2b3642), 1.06);
    legs.position.y = 0.20;
    const prop = createOutlinedMesh(new THREE.BoxGeometry(0.65, 0.36, 0.42), toonMat(0xfff9db), 1.06);
    prop.position.set(0, 0.84, 0.42);
    g.add(head, hair, body, legs, prop);
  }

  return g;
}

function createCoinMesh(isDouble = false) {
  const r = isDouble ? 0.40 : 0.32;
  const g = new THREE.Group();
  const coinMat = toonMat(isDouble ? 0xffe066 : 0xfcc419);
  const disc = createOutlinedMesh(new THREE.CylinderGeometry(r, r, 0.11, 16), coinMat, 1.1);
  disc.rotation.x = Math.PI / 2;
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.13, 12),
    toonMat(isDouble ? 0xff922b : 0xfff3bf)
  );
  core.rotation.x = Math.PI / 2;
  g.add(disc, core);
  return g;
}

function spawnCoinAt(x, y, z, isDouble = false) {
  const mesh = createCoinMesh(isDouble);
  mesh.position.set(x, y, z);
  runnerGroup.add(mesh);
  activeCoins.push({ mesh, x, y, z, isDouble, collected: false });
}

function spawnExitGate() {
  if (exitGateGroup) return;
  exitGateGroup = new THREE.Group();
  const greenMat = toonMat(0x2f9e44);
  const brightMat = toonMat(0x69db7c);

  [-3.8, 3.8].forEach((gx) => {
    const col = createOutlinedMesh(new THREE.BoxGeometry(0.65, 4.4, 0.65), greenMat, 1.05);
    col.position.set(gx, 2.2, 0);
    exitGateGroup.add(col);
  });
  const beam = createOutlinedMesh(new THREE.BoxGeometry(8.4, 1.15, 0.75), brightMat, 1.04);
  beam.position.set(0, 4.2, 0);
  exitGateGroup.add(beam);

  const signC = document.createElement('canvas');
  signC.width = 512; signC.height = 128;
  const sctx = signC.getContext('2d');
  sctx.fillStyle = '#2b8a3e'; sctx.fillRect(0, 0, 512, 128);
  sctx.strokeStyle = '#ffd43b'; sctx.lineWidth = 10; sctx.strokeRect(8, 8, 496, 112);
  sctx.fillStyle = '#ffffff'; sctx.font = '900 56px "PingFang SC","Microsoft YaHei",sans-serif';
  sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
  sctx.fillText('下班出口 EXIT ➔', 256, 66);
  const signTex = new THREE.CanvasTexture(signC);
  const signPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 1.0),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  signPlane.position.set(0, 4.2, 0.42);
  exitGateGroup.add(signPlane);

  exitGateGroup.position.set(0, 0, -68);
  runnerGroup.add(exitGateGroup);
  state.exitSpawned = true;
}
