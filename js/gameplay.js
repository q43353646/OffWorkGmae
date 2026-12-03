/* ==========================================================================
   核心状态机、分镜流程、技能机制、追击与跑酷物理循环
   ========================================================================== */
const state = {
  phase: 'menu',
  mode: 'level',
  level: 1,
  chapter: 0,
  targetBg: new THREE.Color(0xd99b52),
  codexNpcId: 'jingjie',
  importTargetId: 'xiaohe',

  lane: 1,
  playerX: 0,
  playerY: 0,
  velY: 0,
  isGrounded: true,
  jumpBufferTimer: 0,
  slideTimer: 0,
  laneHopTimer: 0,

  baseSpeed: 18,
  curSpeed: 18,
  distance: 0,
  targetDistance: 920,
  coins: 0,
  score: 0,
  combo: 0,
  multiplier: 1,
  energy: 0,

  skillActive: false,
  skillTimer: 0,
  skillDuration: 6.0,
  postSkillInvuln: 0,

  hits: 0,
  noHitTimer: 0,
  invulnTimer: 0,
  hitSlowHold: 0,
  bossZ: 12.0,
  bossX: 0,
  currentNpcId: 'jingjie',

  spawnTimer: 0.8,
  spawnInterval: 1.25,
  doubleObsChance: 0.3,
  movingChance: 0.1,
  exitSpawned: false,
  endlessZoneIdx: 0,

  cutsceneLines: [],
  cutsceneIdx: 0,
  cutsceneTyped: 0,
  cutsceneTypeTimer: 0
};

let bonusScore = 0;
let camShakeTimer = 0;
let lastTimeMs = 0;

function clearTrackEntities() {
  while (activeObstacles.length) {
    const o = activeObstacles.pop();
    if (o.mesh.parent) o.mesh.parent.remove(o.mesh);
  }
  while (activeCoins.length) {
    const c = activeCoins.pop();
    if (c.mesh.parent) c.mesh.parent.remove(c.mesh);
  }
  while (smashedParticles.length) {
    const p = smashedParticles.pop();
    if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
  }
  if (exitGateGroup && exitGateGroup.parent) {
    exitGateGroup.parent.remove(exitGateGroup);
    exitGateGroup = null;
  }
}

function setupRunnerActors(npcId) {
  if (playerObj && playerObj.root.parent) playerObj.root.parent.remove(playerObj.root);
  if (npcObj && npcObj.root.parent) npcObj.root.parent.remove(npcObj.root);

  playerObj = buildPlayableCharacter(saveData.selectedChar);
  playerObj.root.position.set(0, 0, 0);
  runnerGroup.add(playerObj.root);

  state.currentNpcId = npcId;
  npcObj = buildNpcCharacter(npcId);
  npcObj.root.position.set(-0.9, 0, 0);
  runnerGroup.add(npcObj.root);
}

function launchLevel(lvlNum) {
  audio.unlock();
  audio.startBgm();
  clearTrackEntities();

  const lvl = LEVELS[lvlNum - 1] || LEVELS[0];
  state.mode = 'level';
  state.level = lvl.num;
  state.chapter = lvl.chapter;
  saveData.lastPlayedLevel = lvl.num;
  saveData.lastPlayedChapter = lvl.chapter;
  writeSave();
  state.baseSpeed = lvl.speed;
  state.curSpeed = lvl.speed;
  state.targetDistance = lvl.length;
  state.spawnInterval = lvl.spawnInterval;
  state.doubleObsChance = lvl.doubleObsChance;
  state.movingChance = lvl.movingChance;

  resetRunCommon(lvl.npcId);
  applyChapterTheme(lvl.chapter, true);

  const chInfo = CHAPTER_THEMES[lvl.chapter];
  document.getElementById('cutscene-time-chip').textContent = `${chInfo.timeLabel} · ${chInfo.area}`;
  state.cutsceneLines = [
    { speaker: NPCS[lvl.npcId].name, portraitId: lvl.npcId, isPlayer: false, text: lvl.npcLine },
    { speaker: CHARACTERS.find((c) => c.id === saveData.selectedChar).name, portraitId: saveData.selectedChar, isPlayer: true, text: lvl.playerLine }
  ];
  startCutscene();
}

function launchEndlessMode() {
  audio.unlock();
  audio.startBgm();
  clearTrackEntities();

  state.mode = 'endless';
  state.level = 1;
  state.chapter = 0;
  state.baseSpeed = 18.5;
  state.curSpeed = 18.5;
  state.targetDistance = TOTAL_ALL_LEVELS_LENGTH;
  state.spawnInterval = 1.28;
  state.doubleObsChance = 0.28;
  state.movingChance = 0.10;
  state.endlessZoneIdx = 0;

  resetRunCommon('jingjie');
  applyChapterTheme(0, true);

  document.getElementById('cutscene-time-chip').textContent = '无尽加班路 · 全章节大逃亡';
  state.cutsceneLines = [
    { speaker: '静姐', portraitId: 'jingjie', isPlayer: false, text: '全公司六个部门的加急需求都在后面追着你，看你能跑到第几站！' },
    { speaker: CHARACTERS.find((c) => c.id === saveData.selectedChar).name, portraitId: saveData.selectedChar, isPlayer: true, text: '只要跑得够快，KPI就追不上我！冲啊！' }
  ];
  startCutscene();
}

function resetRunCommon(npcId) {
  state.lane = 1;
  state.playerX = 0;
  state.playerY = 0;
  state.velY = 0;
  state.isGrounded = true;
  state.jumpBufferTimer = 0;
  state.slideTimer = 0;
  state.laneHopTimer = 0;

  state.distance = 0;
  state.coins = 0;
  state.score = 0;
  state.combo = 0;
  state.multiplier = 1;
  state.energy = 0;

  state.skillActive = false;
  state.skillTimer = 0;
  state.postSkillInvuln = 0;

  state.hits = 0;
  state.noHitTimer = 0;
  state.invulnTimer = 0;
  state.hitSlowHold = 0;
  state.bossZ = 12.0;
  state.bossX = 0;
  state.spawnTimer = 0.7;
  state.exitSpawned = false;

  setupRunnerActors(npcId);
}

/* --- 开场漫画分镜 & 镜头平滑过渡 --- */
function startCutscene() {
  hideAllScreens();
  state.phase = 'cutscene';
  showcaseGroup.visible = false;
  stageGroup.visible = false;
  overtimeGroup.visible = false;
  runnerGroup.visible = true;

  playerObj.root.position.set(0.76, 0, 0);
  playerObj.root.rotation.set(0, -0.18, 0);
  playerObj.setMood('normal');

  npcObj.root.position.set(-0.76, 0, 0);
  npcObj.root.rotation.set(0, 0.20, 0);
  npcObj.setMood('smug');

  camera.fov = 46;
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.05, 4.45);
  camera.lookAt(0, 0.62, 0);

  state.cutsceneIdx = 0;
  loadCutsceneLine(0);
  document.getElementById('cutscene-ui').classList.add('show');
}

function loadCutsceneLine(idx) {
  const line = state.cutsceneLines[idx];
  const spEl = document.getElementById('cutscene-speaker');
  spEl.textContent = line.speaker;
  spEl.classList.toggle('player', !!line.isPlayer);
  const avEl = document.getElementById('cutscene-avatar');
  avEl.dataset.portraitId = line.portraitId;
  avEl.src = portraitMap[line.portraitId];

  state.cutsceneTyped = 0;
  state.cutsceneTypeTimer = 0;
  document.getElementById('cutscene-text').textContent = '';
  document.getElementById('cutscene-hint').textContent =
    idx < state.cutsceneLines.length - 1 ? '点击继续 >' : '开始下班冲刺！ >';
  if (line.isPlayer) playerObj.setMood('determined');
}

function advanceCutscene() {
  audio.unlock();
  const line = state.cutsceneLines[state.cutsceneIdx];
  if (state.cutsceneTyped < line.text.length) {
    state.cutsceneTyped = line.text.length;
    document.getElementById('cutscene-text').textContent = line.text;
    return;
  }
  audio.click();
  if (state.cutsceneIdx < state.cutsceneLines.length - 1) {
    state.cutsceneIdx++;
    loadCutsceneLine(state.cutsceneIdx);
  } else {
    beginCameraTransitionToRun();
  }
}

function beginCameraTransitionToRun() {
  hideAllScreens();
  state.phase = 'camera_transition';
  state.transTimer = 0;
  showComicPopup('下班！', 'big');
}

function updateCutscene(dt, nowSec) {
  const line = state.cutsceneLines[state.cutsceneIdx];
  if (line && state.cutsceneTyped < line.text.length) {
    state.cutsceneTypeTimer += dt;
    while (state.cutsceneTypeTimer >= 0.032 && state.cutsceneTyped < line.text.length) {
      state.cutsceneTypeTimer -= 0.032;
      state.cutsceneTyped++;
      document.getElementById('cutscene-text').textContent = line.text.slice(0, state.cutsceneTyped);
      if (state.cutsceneTyped % 2 === 0) audio.typeTick();
    }
  }

  if (!npcObj.updateAnim || !npcObj.updateAnim('npc_cutscene', dt, nowSec)) {
    npcObj.parts.bodyPivot.position.y = Math.abs(Math.sin(nowSec * 4.5)) * 0.05;
    npcObj.parts.armR.rotation.x = -0.6 + Math.sin(nowSec * 8) * 0.25;
  }
  if (!playerObj.updateAnim || !playerObj.updateAnim('cutscene', dt, nowSec)) {
    playerObj.parts.bodyPivot.position.y = Math.abs(Math.sin(nowSec * 3.5 + 1)) * 0.04;
  }
}

function updateCameraTransition(dt) {
  state.transTimer += dt;
  const t = Math.min(1, state.transTimer / 0.55);
  const ease = 1 - Math.pow(1 - t, 3);

  camera.fov = 46 + (60 - 46) * ease;
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.05 + (3.55 - 1.05) * ease, 4.45 + (6.5 - 4.45) * ease);
  camera.lookAt(0, 0.62 + (1.0 - 0.62) * ease, -6 * ease);

  const nowSec = performance.now() * 0.001;
  playerObj.root.position.set(0.76 * (1 - ease), 0, 0);
  playerObj.root.rotation.set(0, -0.18 + (Math.PI + 0.18) * ease, 0);
  if (playerObj.updateAnim) playerObj.updateAnim('cutscene', dt, nowSec);

  npcObj.root.position.set(-0.76 * (1 - ease), 0, 12.0 * ease);
  npcObj.root.rotation.set(0, 0.20 + (Math.PI - 0.20) * ease, 0);
  if (npcObj.updateAnim) npcObj.updateAnim('npc_cutscene', dt, nowSec);

  if (t >= 1) {
    startRunningPhase();
  }
}

/* --- 刷怪与跑酷主循环 --- */
function startRunningPhase() {
  state.phase = 'running';
  bonusScore = 0;
  camShakeTimer = 0;

  playerObj.root.position.set(0, 0, 0);
  playerObj.root.rotation.set(0, Math.PI, 0);
  playerObj.setMood('determined');
  playerObj.setGhost(false);

  npcObj.root.position.set(0, 0, state.bossZ);
  npcObj.root.rotation.set(0, Math.PI, 0);
  npcObj.setMood('smug');

  const charCfg = CHARACTERS.find((c) => c.id === saveData.selectedChar) || CHARACTERS[0];
  document.getElementById('hud-level-badge').textContent =
    state.mode === 'endless' ? '无尽模式' : `第${state.level}关`;
  document.getElementById('hud-exit-flag').textContent =
    state.mode === 'endless' ? '无尽' : '出口';
  document.getElementById('energy-skill-name').textContent = `${charCfg.skillName}能量`;

  const pAv = document.getElementById('player-progress-avatar');
  pAv.dataset.portraitId = saveData.selectedChar;
  pAv.src = portraitMap[saveData.selectedChar];

  const bAv = document.getElementById('boss-progress-avatar');
  bAv.dataset.portraitId = state.currentNpcId;
  bAv.src = portraitMap[state.currentNpcId];

  document.getElementById('speed-lines').classList.remove('active');
  document.getElementById('danger-vignette').classList.remove('active');
  skillShieldMesh.visible = false;

  updateHudUI();
  document.getElementById('hud').classList.add('show');
  const chInfo = CHAPTER_THEMES[state.chapter % CHAPTER_THEMES.length];
  showZoneBanner(state.mode === 'endless' ? `无尽逃亡 · ${chInfo.area}` : `第${state.level}关 · ${chInfo.area}`);
}

function spawnWave() {
  const zBase = -64;
  const xinyueActive = state.skillActive && saveData.selectedChar === 'xinyue';
  const lanes = [0, 1, 2];
  const obsCount = Math.random() < state.doubleObsChance ? 2 : 1;

  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  const chosenLanes = lanes.slice(0, obsCount);
  const safeLane = lanes[obsCount];

  chosenLanes.forEach((laneIdx, idx) => {
    const roll = Math.random();
    let kind = 'low';
    if (roll < 0.30) kind = 'low';
    else if (roll < 0.56) kind = 'high';
    else if (roll < 0.80) kind = 'tall';
    else kind = 'colleague';

    const obsZ = zBase - idx * 1.4;
    const obsX = LANE_X[laneIdx];

    if (xinyueActive) {
      for (let k = -1; k <= 1; k++) {
        spawnCoinAt(obsX, 0.85 + (k === 0 ? 0.25 : 0), obsZ + k * 1.35, true);
      }
      return;
    }

    const mesh = buildChapterObstacle(state.chapter, kind);
    mesh.position.set(obsX, 0, obsZ);
    runnerGroup.add(mesh);

    const canMove = kind === 'colleague' && Math.random() < state.movingChance;
    activeObstacles.push({
      mesh,
      kind,
      lane: laneIdx,
      x: obsX,
      z: obsZ,
      moving: canMove,
      moveDir: Math.random() < 0.5 ? -1 : 1,
      movePhase: Math.random() * Math.PI * 2,
      ghostMarked: false
    });

    if (kind === 'low' && Math.random() < 0.82) {
      const airDist = state.curSpeed * JUMP_AIRTIME * 0.48;
      for (let i = 0; i < 5; i++) {
        const u = -1 + i * 0.5;
        const t = (u + 1) * 0.5 * JUMP_AIRTIME;
        const arcY = 0.65 + (JUMP_VEL * t - 0.5 * GRAVITY * t * t);
        spawnCoinAt(obsX, arcY, obsZ + u * airDist, false);
      }
    }
  });

  if (Math.random() < 0.85) {
    const sx = LANE_X[safeLane];
    const count = 4 + Math.floor(Math.random() * 2);
    for (let k = 0; k < count; k++) {
      spawnCoinAt(sx, 0.72, zBase - k * 2.1, xinyueActive);
    }
  }
}

function launchSmashedObstacle(obs) {
  const mesh = obs.mesh;
  smashedParticles.push({
    mesh,
    vx: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 6),
    vy: 10 + Math.random() * 5,
    vz: -14 - Math.random() * 8,
    rx: (Math.random() - 0.5) * 12,
    ry: (Math.random() - 0.5) * 12,
    life: 1.1
  });
}

function convertAllObstaclesToCoins() {
  let converted = 0;
  while (activeObstacles.length) {
    const obs = activeObstacles.pop();
    if (obs.mesh.parent) obs.mesh.parent.remove(obs.mesh);
    for (let k = -1; k <= 1; k++) {
      spawnCoinAt(obs.x, 0.85 + (k === 0 ? 0.25 : 0), obs.z + k * 1.2, true);
    }
    converted++;
  }
  if (converted > 0) {
    bonusScore += converted * 40;
  }
}

function activateSkill() {
  if (state.phase !== 'running' || state.skillActive || state.energy < 100) return;
  const charCfg = CHARACTERS.find((c) => c.id === saveData.selectedChar) || CHARACTERS[0];
  state.energy = 0;
  state.skillActive = true;
  state.skillDuration = charCfg.duration;
  state.skillTimer = charCfg.duration;

  audio.skill();
  playerObj.setMood('happy');
  showComicPopup(charCfg.shout, 'big');

  if (charCfg.id === 'xiaohe') {
    document.getElementById('speed-lines').classList.add('active');
  } else if (charCfg.id === 'yangyu') {
    playerObj.setGhost(true);
  } else if (charCfg.id === 'xiaojiao') {
    document.getElementById('speed-lines').classList.add('active');
    state.isGrounded = false;
    state.velY = 0;
    state.slideTimer = 0;
  } else if (charCfg.id === 'xinyue') {
    convertAllObstaclesToCoins();
    showComicPopup('障碍全变双倍金币！');
  } else if (charCfg.id === 'wenwen') {
    skillShieldMesh.visible = true;
  }
  updateHudUI();
}

function endSkill() {
  const charId = saveData.selectedChar;
  state.skillActive = false;
  state.skillTimer = 0;
  document.getElementById('speed-lines').classList.remove('active');
  skillShieldMesh.visible = false;
  playerObj.setGhost(false);
  playerObj.setMood('determined');
  playerObj.parts.bodyPivot.rotation.set(0, 0, 0);
  playerObj.parts.bodyPivot.position.set(0, 0, 0);

  if (charId === 'xiaojiao') {
    state.postSkillInvuln = 1.2;
    showComicPopup('落地无敌保护！');
  }
}

function handlePlayerHit(obs, obsIdx) {
  activeObstacles.splice(obsIdx, 1);
  launchSmashedObstacle(obs);

  state.hits++;
  state.noHitTimer = 0;
  state.combo = 0;
  state.multiplier = 1;
  state.invulnTimer = 1.35;
  state.hitSlowHold = 0.85;
  state.curSpeed = state.baseSpeed * 0.35;
  camShakeTimer = 0.35;

  audio.hit();
  playerObj.setMood('hurt');

  const trackWrap = document.getElementById('progress-track-wrap');
  trackWrap.classList.remove('warn-flash');
  void trackWrap.offsetWidth;
  trackWrap.classList.add('warn-flash');

  const npcInfo = NPCS[state.currentNpcId] || NPCS.jingjie;
  if (state.hits === 1) {
    state.bossZ = Math.min(state.bossZ, 5.8);
    showComicPopup(npcInfo.warn1);
  } else if (state.hits === 2) {
    state.bossZ = Math.min(state.bossZ, 2.35);
    document.getElementById('danger-vignette').classList.add('active');
    showComicPopup(npcInfo.warn2, 'big');
  } else if (state.hits >= 3) {
    state.bossZ = 0.7;
    triggerOvertimeFail();
  }
  updateHudUI();
}

function updateBossChase(dt, nowSec) {
  let targetBossZ = 11.5;
  if (state.hits === 1) targetBossZ = 5.6;
  else if (state.hits === 2) targetBossZ = 2.35;
  else if (state.hits >= 3) targetBossZ = 0.75;

  state.noHitTimer += dt;
  if (state.hits > 0 && state.noHitTimer > 12) {
    targetBossZ += Math.min(1.4, (state.noHitTimer - 12) * 0.14);
  }

  state.bossZ += (targetBossZ - state.bossZ) * Math.min(1, dt * 3.8);
  state.bossX += (state.playerX - state.bossX) * Math.min(1, dt * 6.0);

  npcObj.root.position.set(state.bossX, 0, state.bossZ);
  if (!npcObj.updateAnim || !npcObj.updateAnim('npc_chase', dt, nowSec, { speed: state.curSpeed })) {
    const stride = nowSec * 14;
    npcObj.parts.bodyPivot.position.y = Math.abs(Math.sin(stride)) * 0.10;
    npcObj.parts.legL.rotation.x = Math.sin(stride) * 0.75;
    npcObj.parts.legR.rotation.x = -Math.sin(stride) * 0.75;
    npcObj.parts.armL.rotation.x = -Math.sin(stride) * 0.65;
    npcObj.parts.armR.rotation.x = Math.sin(stride) * 0.65 - 0.35;
  }
}

function updateEndlessZones() {
  if (state.mode !== 'endless') return;
  const zoneIdx = Math.floor(state.distance / ENDLESS_ZONE_STEP);
  if (zoneIdx > state.endlessZoneIdx) {
    state.endlessZoneIdx = zoneIdx;
    state.chapter = zoneIdx % CHAPTER_THEMES.length;
    applyChapterTheme(state.chapter, false);

    state.baseSpeed = Math.min(29, 18.5 + zoneIdx * 1.15);
    state.spawnInterval = Math.max(0.56, 1.28 - zoneIdx * 0.06);
    state.doubleObsChance = Math.min(0.78, 0.28 + zoneIdx * 0.05);
    state.movingChance = Math.min(0.50, 0.10 + zoneIdx * 0.05);

    const npcOrder = ['jingjie', 'najie', 'feizhuren'];
    const nextNpcId = npcOrder[zoneIdx % npcOrder.length];
    if (nextNpcId !== state.currentNpcId) {
      state.currentNpcId = nextNpcId;
      const oldZ = npcObj.root.position.z;
      const oldX = npcObj.root.position.x;
      if (npcObj.root.parent) npcObj.root.parent.remove(npcObj.root);
      npcObj = buildNpcCharacter(nextNpcId);
      npcObj.root.position.set(oldX, 0, oldZ);
      npcObj.root.rotation.set(0, Math.PI, 0);
      npcObj.setMood('smug');
      runnerGroup.add(npcObj.root);

      const bAv = document.getElementById('boss-progress-avatar');
      bAv.dataset.portraitId = nextNpcId;
      bAv.src = portraitMap[nextNpcId];
    }

    const chInfo = CHAPTER_THEMES[state.chapter];
    showZoneBanner(`进入新区域：${chInfo.area}！`);
    showComicPopup(`${NPCS[state.currentNpcId].name}来追你了！`);
  }
}

function updateRunning(dt, nowSec) {
  scene.background.lerp(state.targetBg, Math.min(1, dt * 2.5));
  scene.fog.color.lerp(state.targetBg, Math.min(1, dt * 2.5));

  const charId = saveData.selectedChar;
  const isXiaoheSkill = state.skillActive && charId === 'xiaohe';
  const isYangyuSkill = state.skillActive && charId === 'yangyu';
  const isXiaojiaoSkill = state.skillActive && charId === 'xiaojiao';
  const isXinyueSkill = state.skillActive && charId === 'xinyue';
  const isWenwenSkill = state.skillActive && charId === 'wenwen';

  if (state.skillActive) {
    state.skillTimer -= dt;
    if (state.skillTimer <= 0) {
      endSkill();
    }
  }
  if (state.postSkillInvuln > 0) state.postSkillInvuln -= dt;
  if (state.invulnTimer > 0) {
    state.invulnTimer -= dt;
    if (state.invulnTimer <= 0 && !state.skillActive) {
      playerObj.setMood('determined');
    }
  }

  let targetSpeed = state.baseSpeed;
  if (isXiaoheSkill) targetSpeed = state.baseSpeed * 1.56;
  else if (isXiaojiaoSkill) targetSpeed = state.baseSpeed * 1.28;
  else if (isWenwenSkill) targetSpeed = state.baseSpeed * 1.12;

  if (state.hitSlowHold > 0) {
    state.hitSlowHold -= dt;
    state.curSpeed = state.baseSpeed * 0.35;
  } else {
    state.curSpeed += (targetSpeed - state.curSpeed) * Math.min(1, dt * 4.2);
  }

  const stepDist = state.curSpeed * dt;
  state.distance += stepDist;
  state.score = Math.floor(state.distance) + state.coins * 15 + bonusScore;

  CORRIDOR_SEGS.forEach((seg) => {
    seg.position.z += stepDist;
    if (seg.position.z > 20) {
      seg.position.z -= SEG_LEN * SEG_COUNT;
    }
  });

  if (isXiaojiaoSkill) {
    let bestLane = state.lane;
    let closestZ = -999;
    for (let i = 0; i < activeCoins.length; i++) {
      const c = activeCoins[i];
      if (!c.collected && c.z < 0 && c.z > -18 && c.z > closestZ) {
        closestZ = c.z;
        if (c.x < -1.1) bestLane = 0;
        else if (c.x > 1.1) bestLane = 2;
        else bestLane = 1;
      }
    }
    state.lane = bestLane;
  }

  const targetX = LANE_X[state.lane];
  const dx = targetX - state.playerX;
  state.playerX += dx * Math.min(1, dt * 15);
  if (state.laneHopTimer > 0) state.laneHopTimer = Math.max(0, state.laneHopTimer - dt);
  const laneHopY = Math.sin((state.laneHopTimer / 0.16) * Math.PI) * 0.22;

  if (state.jumpBufferTimer > 0) state.jumpBufferTimer -= dt;
  if (state.slideTimer > 0) state.slideTimer = Math.max(0, state.slideTimer - dt);

  if (isXiaojiaoSkill) {
    state.playerY += (2.15 - state.playerY) * Math.min(1, dt * 7);
    state.velY = 0;
    state.isGrounded = false;
  } else {
    if (!state.isGrounded) {
      state.velY -= GRAVITY * dt;
      state.playerY += state.velY * dt;
      if (state.playerY <= 0) {
        state.playerY = 0;
        state.velY = 0;
        state.isGrounded = true;
        if (state.jumpBufferTimer > 0) {
          performJump();
        }
      }
    } else if (state.jumpBufferTimer > 0) {
      performJump();
    }
  }

  const playerRootY = state.playerY + (state.isGrounded ? laneHopY : 0);
  playerObj.root.position.set(state.playerX, playerRootY, 0);
  const p = playerObj.parts;
  if (p.shadowDisc) {
    p.shadowDisc.position.y = 0.01 - playerRootY;
    const shadowScale = isXiaojiaoSkill
      ? 1.15
      : Math.max(0.55, 1 - playerRootY * 0.16);
    p.shadowDisc.scale.set(shadowScale, isXiaojiaoSkill ? 1.55 : shadowScale, 1);
    p.shadowDisc.material.opacity = Math.max(0.10, 0.26 - playerRootY * 0.045);
  }

  const charAnimState = isXiaojiaoSkill
    ? 'layflat'
    : (state.slideTimer > 0 && state.isGrounded
      ? 'slide'
      : (!state.isGrounded ? 'jump' : 'run'));

  if (playerObj.updateAnim && playerObj.updateAnim(charAnimState, dt, nowSec, {
    speed: state.curSpeed,
    velY: state.velY,
    dx,
    isSkill: isXiaoheSkill
  })) {
    // 已由 3D 骨骼动画控制器驱动角色动作
  } else if (isXiaojiaoSkill) {
    p.bodyPivot.rotation.set(-Math.PI * 0.48, 0, Math.sin(nowSec * 5) * 0.12);
    p.bodyPivot.scale.set(1, 1, 1);
    p.bodyPivot.position.y = Math.sin(nowSec * 6) * 0.10;
    p.armL.rotation.set(0, 0, -1.1);
    p.armR.rotation.set(0, 0, 1.1);
    p.legL.rotation.set(0, 0, -0.35);
    p.legR.rotation.set(0, 0, 0.35);
  } else if (state.slideTimer > 0 && state.isGrounded) {
    p.bodyPivot.scale.set(1, 1, 1);
    p.bodyPivot.rotation.set(-1.12, 0.18, -dx * 0.14);
    p.bodyPivot.position.y = 0.24;
    p.headGroup.rotation.x = 0.65;
    p.legR.rotation.set(-0.28, 0, 0.06);
    p.legL.rotation.set(0.88, 0, -0.28);
    p.armL.rotation.set(0.35, 0, -0.78);
    p.armR.rotation.set(-0.45, 0, 0.78);
  } else if (!state.isGrounded) {
    const stretch = 1 + Math.min(0.18, Math.abs(state.velY) * 0.012);
    p.bodyPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
    p.bodyPivot.rotation.set(state.velY * 0.025, 0, -dx * 0.16);
    p.bodyPivot.position.y = 0;
    p.headGroup.rotation.x = 0;
    p.armL.rotation.set(-0.9, 0, -0.25);
    p.armR.rotation.set(-0.9, 0, 0.25);
    p.legL.rotation.set(0.55, 0, 0);
    p.legR.rotation.set(-0.45, 0, 0);
  } else {
    const freq = 13.5 * (state.curSpeed / 18);
    const s = Math.sin(nowSec * freq);
    p.bodyPivot.scale.set(1, 1, 1);
    p.bodyPivot.rotation.set(0.08, 0, -dx * 0.18);
    p.bodyPivot.position.y = Math.abs(s) * 0.10;
    p.headGroup.rotation.x = 0;
    p.legL.rotation.set(s * 0.78, 0, 0);
    p.legR.rotation.set(-s * 0.78, 0, 0);
    p.armL.rotation.set(-s * 0.68, 0, 0);
    p.armR.rotation.set(s * 0.68, 0, 0);
  }

  if (state.invulnTimer > 0 && !isYangyuSkill) {
    playerObj.root.visible = Math.floor(nowSec * 18) % 2 === 0;
  } else {
    playerObj.root.visible = true;
  }

  if (skillShieldMesh.visible) {
    skillShieldMesh.position.set(state.playerX, state.playerY + 0.85, 0);
    skillShieldMesh.rotation.y += dt * 4.8;
  }

  const targetFov = isXiaoheSkill ? 71 : (isXiaojiaoSkill ? 65 : 60);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
  camera.updateProjectionMatrix();

  let shakeX = 0, shakeY = 0;
  if (camShakeTimer > 0) {
    camShakeTimer -= dt;
    shakeX = (Math.random() - 0.5) * 0.35;
    shakeY = (Math.random() - 0.5) * 0.35;
  }
  camera.position.set(
    state.playerX * 0.42 + shakeX,
    3.55 + state.playerY * 0.32 + shakeY,
    6.5
  );
  camera.lookAt(state.playerX * 0.25, 1.0 + state.playerY * 0.25, -6);

  if (state.mode === 'level' && state.targetDistance - state.distance <= 55) {
    spawnExitGate();
  } else {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnWave();
      state.spawnTimer = state.spawnInterval * (18 / Math.max(12, state.curSpeed));
    }
  }

  for (let i = activeObstacles.length - 1; i >= 0; i--) {
    const obs = activeObstacles[i];
    obs.z += stepDist;
    if (obs.moving) {
      obs.movePhase += dt * 2.4;
      obs.x = Math.sin(obs.movePhase) * 2.35;
    }
    obs.mesh.position.set(obs.x, 0, obs.z);

    if (obs.z > 12) {
      if (obs.mesh.parent) obs.mesh.parent.remove(obs.mesh);
      activeObstacles.splice(i, 1);
      continue;
    }

    const dz = Math.abs(obs.z);
    const dxObs = Math.abs(obs.x - state.playerX);
    if (dz < 0.82 && dxObs < 0.92) {
      if (isYangyuSkill) {
        if (!obs.ghostMarked) {
          obs.ghostMarked = true;
          if (obs.kind === 'colleague') showComicPopup('？看不见我~');
        }
        continue;
      }
      if (isXiaojiaoSkill) continue;
      if (obs.kind === 'low' && state.playerY > 0.92) continue;
      if (obs.kind === 'high' && state.slideTimer > 0 && state.isGrounded) continue;

      if (isXiaoheSkill) {
        activeObstacles.splice(i, 1);
        launchSmashedObstacle(obs);
        bonusScore += 45;
        audio.smash();
        camShakeTimer = 0.14;
        showComicPopup('撞飞！+45');
        continue;
      }

      if (isWenwenSkill) {
        activeObstacles.splice(i, 1);
        launchSmashedObstacle(obs);
        state.coins += 5;
        bonusScore += 80;
        state.curSpeed = Math.min(state.baseSpeed * 1.28, state.curSpeed + 1.8);
        audio.smash();
        showComicPopup('DONE! +5🪙', 'stamp');
        continue;
      }

      if (state.invulnTimer > 0 || state.postSkillInvuln > 0) continue;

      handlePlayerHit(obs, i);
      if (state.phase !== 'running') return;
    }
  }

  const magnetActive = isYangyuSkill || isXiaojiaoSkill;
  for (let i = activeCoins.length - 1; i >= 0; i--) {
    const c = activeCoins[i];
    c.z += stepDist;
    c.mesh.rotation.y += dt * 4.5;

    if (magnetActive && c.z > -15 && c.z < 2.2) {
      c.x += (state.playerX - c.x) * Math.min(1, dt * 11);
      c.y += ((state.playerY + 0.85) - c.y) * Math.min(1, dt * 11);
    }
    c.mesh.position.set(c.x, c.y, c.z);

    if (c.z > 10) {
      if (c.mesh.parent) c.mesh.parent.remove(c.mesh);
      activeCoins.splice(i, 1);
      continue;
    }

    const hitDistSq =
      Math.pow(c.x - state.playerX, 2) +
      Math.pow(c.y - (state.playerY + 0.78), 2) +
      Math.pow(c.z, 2);

    if (hitDistSq < 1.15) {
      if (c.mesh.parent) c.mesh.parent.remove(c.mesh);
      activeCoins.splice(i, 1);

      const gain = (c.isDouble || isXinyueSkill) ? 2 : 1;
      state.coins += gain;
      state.combo++;
      state.multiplier = Math.min(5, 1 + Math.floor(state.combo / 10));
      if (!state.skillActive) {
        state.energy = Math.min(100, state.energy + 2.5);
      }
      audio.coin(state.combo);
    }
  }

  for (let i = smashedParticles.length - 1; i >= 0; i--) {
    const sp = smashedParticles[i];
    sp.life -= dt;
    sp.vy -= 26 * dt;
    sp.mesh.position.x += sp.vx * dt;
    sp.mesh.position.y += sp.vy * dt;
    sp.mesh.position.z += sp.vz * dt;
    sp.mesh.rotation.x += sp.rx * dt;
    sp.mesh.rotation.y += sp.ry * dt;
    if (sp.life <= 0) {
      if (sp.mesh.parent) sp.mesh.parent.remove(sp.mesh);
      smashedParticles.splice(i, 1);
    }
  }

  if (exitGateGroup) {
    exitGateGroup.position.z += stepDist;
    if (exitGateGroup.position.z >= 0) {
      triggerVictoryStage();
      return;
    }
  }

  updateEndlessZones();
  updateBossChase(dt, nowSec);
  updateHudUI();
}
