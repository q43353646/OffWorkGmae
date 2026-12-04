/* ==========================================================================
   核心状态机、分镜流程、6角色差异化技能机制、5格追击距离与跑酷物理循环
   ========================================================================== */
const DEFAULT_CHASE_GAP = (typeof CHASE_DISTANCE_CONFIG !== 'undefined' && CHASE_DISTANCE_CONFIG.defaultGap) || 3;
const MAX_CHASE_GAP = (typeof CHASE_DISTANCE_CONFIG !== 'undefined' && CHASE_DISTANCE_CONFIG.maxGap) || 5;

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

  // 技能细分状态
  pushAnimTimer: 0,          // 小贺：单手随机推开障碍动作计时
  pushAnimDuration: 0.36,
  pushSide: 1,               // -1 左手，1 右手
  yangyuGhostCharges: 0,     // 洋芋：剩余可隐身穿障次数（固定 1 次）
  volvoCrashed: false,       // 河南少爷：驾驶沃尔沃期间是否撞车
  volvoBlockedTipTimer: 0,   // 河南少爷：禁跳/禁滑铲提示冷却

  // 追击距离系统（默认 3 格，河南少爷最高可拉到 5 格；hits 始终 >= 0 兼容旧 HUD）
  chaseGap: DEFAULT_CHASE_GAP,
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

function getSelectedCharConfig() {
  return CHARACTERS.find((c) => c.id === saveData.selectedChar) || CHARACTERS[0];
}

function isVehicleDriving() {
  return state.phase === 'running' && state.skillActive && saveData.selectedChar === 'henanshaoye';
}

/**
 * 所有角色发动技能时使用的顶部横幅漫画弹窗（位于 HUD 下方红框区，总时长 1.9 秒）
 */
function showSkillBannerPopup(text, variant = 'big') {
  const container = document.getElementById('comic-popups');
  if (!container) {
    if (typeof showComicPopup === 'function') showComicPopup(text, variant);
    return;
  }
  // 连续触发技能提示时先清理旧横幅，防止红框区文字重叠
  container.querySelectorAll('.skill-stay').forEach((oldEl) => oldEl.remove());

  const el = document.createElement('div');
  el.className = `comic-popup ${variant} skill-stay`;
  el.textContent = text;
  container.appendChild(el);

  const extraSec = (typeof SKILL_BANNER_CONFIG !== 'undefined' && typeof SKILL_BANNER_CONFIG.extraDuration === 'number')
    ? SKILL_BANNER_CONFIG.extraDuration
    : 0.5;
  const totalMs = Math.max(800, 1400 + extraSec * 1000); // 1.4s + 0.5s = 1.9s（较原 2.9s 降低 1 秒）
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, totalMs);
}

/**
 * 统一修改追击者距离格数（0 ~ 5 格），并同步非负的 state.hits 与危险警示边
 */
function setChaseGap(nextGap) {
  state.chaseGap = Math.max(0, Math.min(MAX_CHASE_GAP, nextGap));
  // 保持 state.hits 在 0~3 范围内，确保 ui.js 中原 updateHudUI 的 repeat() 绝不报错
  state.hits = Math.max(0, DEFAULT_CHASE_GAP - state.chaseGap);

  const dangerEl = document.getElementById('danger-vignette');
  if (dangerEl) {
    if (state.chaseGap === 1) dangerEl.classList.add('active');
    else dangerEl.classList.remove('active');
  }
}

function changeChaseGap(delta) {
  const prev = state.chaseGap;
  setChaseGap(prev + delta);
  return state.chaseGap - prev;
}

/**
 * 在原 updateHudUI() 之后同步 4~5 格扩展距离心标与顶部进度条 BOSS 位置
 */
function syncExtendedChaseHud() {
  const hpBox = document.getElementById('hud-hp-box');
  if (hpBox) {
    const baseRemain = Math.max(0, Math.min(DEFAULT_CHASE_GAP, state.chaseGap));
    const baseLost = DEFAULT_CHASE_GAP - baseRemain;
    const extraGap = Math.max(0, state.chaseGap - DEFAULT_CHASE_GAP);
    let html = '❤️'.repeat(baseRemain) + '🖤'.repeat(baseLost);
    if (extraGap > 0) {
      html += `<span class="extra-gap-badge">🚘+${extraGap}</span>`;
    }
    hpBox.innerHTML = html;
  }

  const bossMarker = document.getElementById('boss-marker');
  const playerMarker = document.getElementById('player-marker');
  if (bossMarker && playerMarker) {
    const pLeft = parseFloat(playerMarker.style.left);
    if (!Number.isNaN(pLeft)) {
      const gapPct = state.chaseGap * 4.4;
      const bLeft = Math.max(1.5, Math.min(pLeft - 1.5, pLeft - gapPct));
      bossMarker.style.left = `${bLeft.toFixed(1)}%`;
    }
  }
}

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
  // 确保所有角色（包含新增的河南少爷）均具备单手推开与黑色沃尔沃载具变身接口
  if (typeof Xiaohe3D !== 'undefined' && playerObj && typeof playerObj.setVehicleMode !== 'function') {
    playerObj = Xiaohe3D.wrapCharacter(playerObj, saveData.selectedChar);
  }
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
  const playerCfg = getSelectedCharConfig();
  document.getElementById('cutscene-time-chip').textContent = `${chInfo.timeLabel} · ${chInfo.area}`;
  state.cutsceneLines = [
    { speaker: NPCS[lvl.npcId].name, portraitId: lvl.npcId, isPlayer: false, text: lvl.npcLine },
    { speaker: playerCfg.name, portraitId: playerCfg.id, isPlayer: true, text: lvl.playerLine }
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

  const playerCfg = getSelectedCharConfig();
  document.getElementById('cutscene-time-chip').textContent = '无尽加班路 · 全章节大逃亡';
  state.cutsceneLines = [
    { speaker: '静姐', portraitId: 'jingjie', isPlayer: false, text: '全公司六个部门的加急需求都在后面追着你，看你能跑到第几站！' },
    { speaker: playerCfg.name, portraitId: playerCfg.id, isPlayer: true, text: '只要跑得够快，KPI就追不上我！冲啊！' }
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

  state.pushAnimTimer = 0;
  state.pushSide = 1;
  state.yangyuGhostCharges = 0;
  state.volvoCrashed = false;
  state.volvoBlockedTipTimer = 0;

  setChaseGap(DEFAULT_CHASE_GAP);
  state.noHitTimer = 0;
  state.invulnTimer = 0;
  state.hitSlowHold = 0;
  state.bossZ = 12.0;
  state.bossX = 0;
  state.spawnTimer = 0.7;
  state.exitSpawned = false;

  const focusEl = document.getElementById('focus-vignette');
  if (focusEl) focusEl.classList.remove('active');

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

  if (playerObj.setVehicleMode) playerObj.setVehicleMode(false);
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
  avEl.src = portraitMap[line.portraitId] || '';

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

  if (playerObj.setVehicleMode) playerObj.setVehicleMode(false);
  playerObj.root.position.set(0, 0, 0);
  playerObj.root.rotation.set(0, Math.PI, 0);
  playerObj.setMood('determined');
  playerObj.setGhost(false);

  npcObj.root.position.set(0, 0, state.bossZ);
  npcObj.root.rotation.set(0, Math.PI, 0);
  npcObj.setMood('smug');

  const charCfg = getSelectedCharConfig();
  document.getElementById('hud-level-badge').textContent =
    state.mode === 'endless' ? '无尽模式' : `第${state.level}关`;
  document.getElementById('hud-exit-flag').textContent =
    state.mode === 'endless' ? '无尽' : '出口';
  document.getElementById('energy-skill-name').textContent = `${charCfg.skillName}能量`;

  const pAv = document.getElementById('player-progress-avatar');
  pAv.dataset.portraitId = saveData.selectedChar;
  pAv.src = portraitMap[saveData.selectedChar] || '';

  const bAv = document.getElementById('boss-progress-avatar');
  bAv.dataset.portraitId = state.currentNpcId;
  bAv.src = portraitMap[state.currentNpcId] || '';

  document.getElementById('speed-lines').classList.remove('active');
  document.getElementById('danger-vignette').classList.remove('active');
  const focusEl = document.getElementById('focus-vignette');
  if (focusEl) focusEl.classList.remove('active');
  skillShieldMesh.visible = false;

  updateHudUI();
  syncExtendedChaseHud();
  document.getElementById('hud').classList.add('show');
  const chInfo = CHAPTER_THEMES[state.chapter % CHAPTER_THEMES.length];
  showZoneBanner(state.mode === 'endless' ? `无尽逃亡 · ${chInfo.area}` : `第${state.level}关 · ${chInfo.area}`);
}

/**
 * 新月技能转化出的普通金币（取消双倍加分、取消转化金币的充能效果）
 */
function spawnConvertedCoinAt(x, y, z) {
  spawnCoinAt(x, y, z, false);
  const lastCoin = activeCoins[activeCoins.length - 1];
  if (lastCoin) {
    lastCoin.isDouble = false;
    lastCoin.noEnergy = true;
  }
}

function spawnWave() {
  const zBase = -64;
  const xinyueActive = state.skillActive && saveData.selectedChar === 'xinyue';
  const volvoActive = isVehicleDriving();
  const lanes = [0, 1, 2];
  // 始终保证至少有 1 条安全空车道可供左右变道，黑色沃尔沃驾驶期间不会刷出无解三道封死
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
      // 新月技能：后续生成的障碍物也转化为普通金币（非双倍、不充能）
      for (let k = -1; k <= 1; k++) {
        spawnConvertedCoinAt(obsX, 0.85 + (k === 0 ? 0.25 : 0), obsZ + k * 1.35);
      }
      return;
    }

    const mesh = buildChapterObstacle(state.chapter, kind);
    mesh.position.set(obsX, 0, obsZ);
    runnerGroup.add(mesh);

    // 沃尔沃驾驶期间禁止同事横移封死唯一空车道
    const canMove = !volvoActive && kind === 'colleague' && Math.random() < state.movingChance;
    activeObstacles.push({
      mesh,
      kind,
      lane: laneIdx,
      x: obsX,
      z: obsZ,
      moving: canMove,
      moveDir: Math.random() < 0.5 ? -1 : 1,
      movePhase: Math.random() * Math.PI * 2,
      ghostMarked: false,
      wenwenStamped: false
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
      spawnCoinAt(sx, 0.72, zBase - k * 2.1, false);
    }
  }
}

/**
 * 障碍物被撞飞/单手推飞动画
 * @param {object} obs 障碍对象
 * @param {number} [pushSide] -1 推向左侧，1 推向右侧；不传则随机方向
 */
function launchSmashedObstacle(obs, pushSide) {
  const mesh = obs.mesh;
  const dir = (pushSide === -1 || pushSide === 1) ? pushSide : (Math.random() < 0.5 ? -1 : 1);
  smashedParticles.push({
    mesh,
    vx: dir * (11 + Math.random() * 5),
    vy: 8.5 + Math.random() * 4.5,
    vz: -11 - Math.random() * 7,
    rx: (Math.random() - 0.5) * 10,
    ry: dir * (7 + Math.random() * 5),
    life: 1.05
  });
}

function convertAllObstaclesToCoins() {
  while (activeObstacles.length) {
    const obs = activeObstacles.pop();
    if (obs.mesh.parent) obs.mesh.parent.remove(obs.mesh);
    for (let k = -1; k <= 1; k++) {
      spawnConvertedCoinAt(obs.x, 0.85 + (k === 0 ? 0.25 : 0), obs.z + k * 1.2);
    }
  }
}

function activateSkill() {
  if (state.phase !== 'running' || state.skillActive || state.energy < 100) return;
  const charCfg = getSelectedCharConfig();
  const sCfg = charCfg.skillConfig || {};

  state.energy = 0;
  state.skillActive = true;
  state.skillDuration = charCfg.duration;
  state.skillTimer = charCfg.duration;
  state.pushAnimTimer = 0;
  state.yangyuGhostCharges = 0;
  state.volvoCrashed = false;

  audio.skill();
  playerObj.setMood('happy');
  // 所有角色发动技能弹出文字停留时间增加 1.5 秒
  showSkillBannerPopup(charCfg.shout, 'big');

  if (charCfg.id === 'xiaohe') {
    document.getElementById('speed-lines').classList.add('active');
  } else if (charCfg.id === 'yangyu') {
    state.yangyuGhostCharges = sCfg.ghostCharges || 1;
    playerObj.setGhost(true);
  } else if (charCfg.id === 'xiaojiao') {
    document.getElementById('speed-lines').classList.add('active');
    state.isGrounded = false;
    state.velY = 0;
    state.slideTimer = 0;
  } else if (charCfg.id === 'xinyue') {
    convertAllObstaclesToCoins();
  } else if (charCfg.id === 'wenwen') {
    // 方案 A：【冷静分析】子弹时间专注滤镜，关闭旧版无敌护盾球
    skillShieldMesh.visible = false;
    const focusEl = document.getElementById('focus-vignette');
    if (focusEl) focusEl.classList.add('active');
  } else if (charCfg.id === 'henanshaoye') {
    // 河南少爷：【上车跑路】召唤黑色沃尔沃轿车，立即落地并禁止跳跃/滑铲
    state.playerY = 0;
    state.velY = 0;
    state.isGrounded = true;
    state.slideTimer = 0;
    state.jumpBufferTimer = 0;
    if (playerObj.setVehicleMode) playerObj.setVehicleMode(true);
    document.getElementById('speed-lines').classList.add('active');

    // 变身瞬间拉开 1 格距离（上限可扩至 5 格）
    const initGain = sCfg.initialDistanceGain !== undefined ? sCfg.initialDistanceGain : 1;
    const gained = changeChaseGap(initGain);
    if (gained > 0) {
      state.bossZ = Math.max(state.bossZ, getTargetBossZByGap(state.chaseGap));
    }
  }

  updateHudUI();
  syncExtendedChaseHud();
}

function endSkill(reason = 'natural') {
  const charId = saveData.selectedChar;
  const charCfg = getSelectedCharConfig();
  const sCfg = charCfg.skillConfig || {};

  state.skillActive = false;
  state.skillTimer = 0;
  state.yangyuGhostCharges = 0;
  state.pushAnimTimer = 0;

  document.getElementById('speed-lines').classList.remove('active');
  const focusEl = document.getElementById('focus-vignette');
  if (focusEl) focusEl.classList.remove('active');
  skillShieldMesh.visible = false;

  if (playerObj.setVehicleMode) playerObj.setVehicleMode(false);
  playerObj.setGhost(false);
  playerObj.setMood('determined');
  if (playerObj.parts && playerObj.parts.bodyPivot) {
    playerObj.parts.bodyPivot.rotation.set(0, 0, 0);
    playerObj.parts.bodyPivot.position.set(0, 0, 0);
  }

  if (charId === 'xiaojiao') {
    state.postSkillInvuln = sCfg.landInvulnDuration || 1.2;
    showComicPopup('落地无敌保护！');
  } else if (charId === 'henanshaoye') {
    if (reason === 'volvo_crash' || state.volvoCrashed) {
      // 撞车强制下车：不掉追击距离，附带短暂安全脱离无敌
      state.postSkillInvuln = 1.1;
      showSkillBannerPopup(sCfg.crashShout || '安全气囊护体！平安下车！', 'big');
    } else {
      // 全程未撞车安全下车：再拉开 1 格距离（共拉开 2 格，最高 5 格）
      const finishGain = sCfg.cleanFinishDistanceGain !== undefined ? sCfg.cleanFinishDistanceGain : 1;
      const gained = changeChaseGap(finishGain);
      if (gained > 0) {
        state.bossZ = Math.max(state.bossZ, getTargetBossZByGap(state.chaseGap));
        showSkillBannerPopup(sCfg.cleanFinishShout || '丝滑停车！再甩开追击者1格！', 'big');
      } else {
        showSkillBannerPopup('丝滑停车！距离已达上限5格！', 'big');
      }
    }
  }

  updateHudUI();
  syncExtendedChaseHud();
}

function getTargetBossZByGap(gap) {
  if (gap >= 5) return 19.5;
  if (gap === 4) return 15.5;
  if (gap === 3) return 11.5;
  if (gap === 2) return 5.6;
  if (gap === 1) return 2.35;
  return 0.75;
}

function handlePlayerHit(obs, obsIdx) {
  activeObstacles.splice(obsIdx, 1);
  launchSmashedObstacle(obs);

  changeChaseGap(-1);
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
  if (trackWrap) {
    trackWrap.classList.remove('warn-flash');
    void trackWrap.offsetWidth;
    trackWrap.classList.add('warn-flash');
  }

  const npcInfo = NPCS[state.currentNpcId] || NPCS.jingjie;
  if (state.chaseGap >= 3) {
    state.bossZ = Math.min(state.bossZ, getTargetBossZByGap(state.chaseGap));
    showComicPopup(`距离缩短！还剩 ${state.chaseGap} 格安全距`);
  } else if (state.chaseGap === 2) {
    state.bossZ = Math.min(state.bossZ, 5.8);
    showComicPopup(npcInfo.warn1);
  } else if (state.chaseGap === 1) {
    state.bossZ = Math.min(state.bossZ, 2.35);
    showComicPopup(npcInfo.warn2, 'big');
  } else {
    state.bossZ = 0.7;
    triggerOvertimeFail();
  }
  updateHudUI();
  syncExtendedChaseHud();
}

function updateBossChase(dt, nowSec, worldDt) {
  let targetBossZ = getTargetBossZByGap(state.chaseGap);

  state.noHitTimer += worldDt;
  if (state.chaseGap < DEFAULT_CHASE_GAP && state.chaseGap > 0 && state.noHitTimer > 12) {
    targetBossZ += Math.min(1.4, (state.noHitTimer - 12) * 0.14);
  }

  state.bossZ += (targetBossZ - state.bossZ) * Math.min(1, worldDt * 3.8);
  state.bossX += (state.playerX - state.bossX) * Math.min(1, worldDt * 6.0);

  npcObj.root.position.set(state.bossX, 0, state.bossZ);
  const bossAnimSpeed = state.curSpeed * (worldDt / Math.max(0.0001, dt));
  if (!npcObj.updateAnim || !npcObj.updateAnim('npc_chase', worldDt, nowSec, { speed: bossAnimSpeed })) {
    const stride = nowSec * 14 * (worldDt / Math.max(0.0001, dt));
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
      bAv.src = portraitMap[nextNpcId] || '';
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
  const charCfg = getSelectedCharConfig();
  const sCfg = charCfg.skillConfig || {};

  if (state.skillActive) {
    state.skillTimer -= dt;
    if (state.skillTimer <= 0) {
      endSkill('natural');
    }
  }

  const isXiaoheSkill = state.skillActive && charId === 'xiaohe';
  const isYangyuSkill = state.skillActive && charId === 'yangyu';
  const isXiaojiaoSkill = state.skillActive && charId === 'xiaojiao';
  const isXinyueSkill = state.skillActive && charId === 'xinyue';
  const isWenwenSkill = state.skillActive && charId === 'wenwen';
  const isHenanSkill = state.skillActive && charId === 'henanshaoye';

  // 雯雯【冷静分析】：全场跑道与障碍流速减缓 45%，自身操作保持原始 dt 速度
  const worldTimeScale = isWenwenSkill ? (sCfg.worldTimeScale || 0.55) : 1.0;
  const worldDt = dt * worldTimeScale;

  if (state.pushAnimTimer > 0) state.pushAnimTimer = Math.max(0, state.pushAnimTimer - dt);
  if (state.volvoBlockedTipTimer > 0) state.volvoBlockedTipTimer = Math.max(0, state.volvoBlockedTipTimer - dt);
  if (state.postSkillInvuln > 0) state.postSkillInvuln -= dt;
  if (state.invulnTimer > 0) {
    state.invulnTimer -= dt;
    if (state.invulnTimer <= 0 && !state.skillActive) {
      playerObj.setMood('determined');
    }
  }

  let targetSpeed = state.baseSpeed;
  if (isXiaoheSkill) targetSpeed = state.baseSpeed * (sCfg.speedMult || 1.55);
  else if (isXiaojiaoSkill) targetSpeed = state.baseSpeed * 1.24;
  else if (isHenanSkill) targetSpeed = state.baseSpeed * (sCfg.speedMult || 1.24);

  if (state.hitSlowHold > 0) {
    state.hitSlowHold -= dt;
    state.curSpeed = state.baseSpeed * 0.35;
  } else {
    state.curSpeed += (targetSpeed - state.curSpeed) * Math.min(1, dt * 4.2);
  }

  const stepDist = state.curSpeed * worldDt;
  state.distance += stepDist;
  state.score = Math.floor(state.distance) + state.coins * 15 + bonusScore;

  CORRIDOR_SEGS.forEach((seg) => {
    seg.position.z += stepDist;
    if (seg.position.z > 20) {
      seg.position.z -= SEG_LEN * SEG_COUNT;
    }
  });

  // 自身变道、跳跃、滑铲全部使用原始 dt（雯雯子弹时间期间自身响应不受减速影响）
  const targetX = LANE_X[state.lane];
  const dx = targetX - state.playerX;
  state.playerX += dx * Math.min(1, dt * 15);
  if (state.laneHopTimer > 0) state.laneHopTimer = Math.max(0, state.laneHopTimer - dt);
  const laneHopY = isHenanSkill ? 0 : Math.sin((state.laneHopTimer / 0.16) * Math.PI) * 0.22;

  if (isHenanSkill) {
    // 黑色沃尔沃禁止跳跃、禁止滑铲
    if ((state.jumpBufferTimer > 0 || state.slideTimer > 0) && state.volvoBlockedTipTimer <= 0) {
      state.volvoBlockedTipTimer = 0.9;
      showComicPopup('车车不能跳/铲！快变道！');
    }
    state.jumpBufferTimer = 0;
    state.slideTimer = 0;
    state.playerY = 0;
    state.velY = 0;
    state.isGrounded = true;
  } else if (isXiaojiaoSkill) {
    // 小焦：超长高空离地悬浮巡航，不自动追金币、不吸金币
    state.jumpBufferTimer = 0;
    state.slideTimer = 0;
    const floatH = sCfg.floatHeight || 2.15;
    state.playerY += (floatH - state.playerY) * Math.min(1, dt * 7);
    state.velY = 0;
    state.isGrounded = false;
  } else {
    if (state.jumpBufferTimer > 0) state.jumpBufferTimer -= dt;
    if (state.slideTimer > 0) state.slideTimer = Math.max(0, state.slideTimer - dt);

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
  if (p && p.shadowDisc) {
    p.shadowDisc.position.y = 0.01 - playerRootY;
    const shadowScale = isHenanSkill
      ? 1.7
      : (isXiaojiaoSkill ? 1.15 : Math.max(0.55, 1 - playerRootY * 0.16));
    p.shadowDisc.scale.set(
      shadowScale,
      isHenanSkill ? 2.4 : (isXiaojiaoSkill ? 1.55 : shadowScale),
      1
    );
    p.shadowDisc.material.opacity = Math.max(0.10, 0.26 - playerRootY * 0.045);
  }

  const charAnimState = isHenanSkill
    ? 'drive'
    : (isXiaojiaoSkill
      ? 'layflat'
      : (state.slideTimer > 0 && state.isGrounded
        ? 'slide'
        : (!state.isGrounded ? 'jump' : 'run')));

  const pushAlpha = state.pushAnimTimer > 0 ? (state.pushAnimTimer / state.pushAnimDuration) : 0;

  if (playerObj.updateAnim && playerObj.updateAnim(charAnimState, dt, nowSec, {
    speed: state.curSpeed * worldTimeScale,
    velY: state.velY,
    dx,
    isSkill: isXiaoheSkill,
    pushAlpha,
    pushSide: state.pushSide
  })) {
    // 已由 3D 骨骼动画或沃尔沃载具引擎驱动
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
    const freq = 13.5 * ((state.curSpeed * worldTimeScale) / 18);
    const s = Math.sin(nowSec * freq);
    const pushStrike = pushAlpha > 0 ? Math.sin((1 - pushAlpha) * Math.PI) : 0;
    p.bodyPivot.scale.set(1, 1, 1);
    p.bodyPivot.rotation.set(0.08, -state.pushSide * 0.25 * pushStrike, -dx * 0.18);
    p.bodyPivot.position.y = Math.abs(s) * 0.10;
    p.headGroup.rotation.x = 0;
    p.legL.rotation.set(s * 0.78, 0, 0);
    p.legR.rotation.set(-s * 0.78, 0, 0);

    // 回退低模也同步小贺单手随机左右推开动作
    if (pushStrike > 0.01) {
      if (state.pushSide < 0) {
        p.armL.rotation.set(-1.35 * pushStrike, 0, -1.15 * pushStrike);
        p.armR.rotation.set(s * 0.68, 0, 0);
      } else {
        p.armR.rotation.set(-1.35 * pushStrike, 0, 1.15 * pushStrike);
        p.armL.rotation.set(-s * 0.68, 0, 0);
      }
    } else {
      p.armL.rotation.set(-s * 0.68, 0, 0);
      p.armR.rotation.set(s * 0.68, 0, 0);
    }
  }

  const yangyuGhostActive = isYangyuSkill && state.yangyuGhostCharges > 0;
  if (state.invulnTimer > 0 && !yangyuGhostActive) {
    playerObj.root.visible = Math.floor(nowSec * 18) % 2 === 0;
  } else {
    playerObj.root.visible = true;
  }

  if (skillShieldMesh.visible) {
    skillShieldMesh.position.set(state.playerX, state.playerY + 0.85, 0);
    skillShieldMesh.rotation.y += dt * 4.8;
  }

  const targetFov = isXiaoheSkill ? 71 : (isHenanSkill ? 67 : (isWenwenSkill ? 55 : (isXiaojiaoSkill ? 65 : 60)));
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
    isHenanSkill ? 7.1 : 6.5
  );
  camera.lookAt(state.playerX * 0.25, 1.0 + state.playerY * 0.25, -6);

  if (state.mode === 'level' && state.targetDistance - state.distance <= 55) {
    spawnExitGate();
  } else {
    state.spawnTimer -= worldDt;
    if (state.spawnTimer <= 0) {
      spawnWave();
      state.spawnTimer = state.spawnInterval * (18 / Math.max(12, state.curSpeed));
    }
  }

  for (let i = activeObstacles.length - 1; i >= 0; i--) {
    const obs = activeObstacles[i];
    obs.z += stepDist;
    if (obs.moving) {
      obs.movePhase += worldDt * 2.4;
      obs.x = Math.sin(obs.movePhase) * 2.35;
    }
    obs.mesh.position.set(obs.x, 0, obs.z);

    // 雯雯【冷静分析】：安全躲过障碍物后自动拍出 DONE! 印章并额外加分
    if (isWenwenSkill && !obs.wenwenStamped && obs.z > 0.92) {
      obs.wenwenStamped = true;
      const dodgeBonus = sCfg.dodgeBonusScore || 15;
      bonusScore += dodgeBonus;
      audio.click();
      showComicPopup(`${sCfg.dodgeStampText || 'DONE!'} +${dodgeBonus}`, 'stamp');
    }

    if (obs.z > 12) {
      if (obs.mesh.parent) obs.mesh.parent.remove(obs.mesh);
      activeObstacles.splice(i, 1);
      continue;
    }

    const dz = Math.abs(obs.z);
    const dxObs = Math.abs(obs.x - state.playerX);
    const hitZRange = isHenanSkill ? 1.15 : 0.82;
    const hitXRange = isHenanSkill ? 1.02 : 0.92;

    if (dz < hitZRange && dxObs < hitXRange) {
      // 洋芋：当前障碍已由本次隐身穿透，放行避免重复触发
      if (obs.ghostMarked) continue;

      // 洋芋：隐身仅对 1 次障碍物生效，生效后立刻取消隐身（磁吸效果保持）
      if (isYangyuSkill && state.yangyuGhostCharges > 0) {
        obs.ghostMarked = true;
        state.yangyuGhostCharges--;
        if (state.yangyuGhostCharges <= 0) {
          playerObj.setGhost(false);
          showComicPopup(sCfg.ghostBreakShout || '差点被抓！现形啦！');
        }
        continue;
      }

      // 小焦：高空悬浮无视地面与半空障碍
      if (isXiaojiaoSkill) continue;

      // 常规躲避判定（黑色沃尔沃禁跳禁铲，不能靠跳跃/滑铲躲避）
      if (!isHenanSkill) {
        if (obs.kind === 'low' && state.playerY > 0.92) continue;
        if (obs.kind === 'high' && state.slideTimer > 0 && state.isGrounded) continue;
      }

      // 河南少爷驾驶沃尔沃撞车：触发安全气囊强制下车，不掉距离、不减速
      if (isHenanSkill) {
        activeObstacles.splice(i, 1);
        launchSmashedObstacle(obs);
        state.volvoCrashed = true;
        if (playerObj.triggerVehicleAirbag) playerObj.triggerVehicleAirbag();
        audio.smash();
        camShakeTimer = 0.24;
        endSkill('volvo_crash');
        continue;
      }

      // 小贺【拒绝加班】：加速无敌 + 随机左右手单手把障碍向两侧推开（取消撞飞加分）
      if (isXiaoheSkill) {
        activeObstacles.splice(i, 1);
        const pushSide = Math.random() < 0.5 ? -1 : 1;
        state.pushSide = pushSide;
        state.pushAnimDuration = sCfg.pushAnimDuration || 0.36;
        state.pushAnimTimer = state.pushAnimDuration;
        if (playerObj.triggerPush) playerObj.triggerPush(pushSide, state.pushAnimDuration);
        launchSmashedObstacle(obs, pushSide);
        audio.smash();
        camShakeTimer = 0.14;
        showComicPopup(pushSide < 0 ? '左手推开！' : '右手推开！');
        continue;
      }

      if (state.invulnTimer > 0 || state.postSkillInvuln > 0) continue;

      handlePlayerHit(obs, i);
      if (state.phase !== 'running') return;
    }
  }

  // 仅洋芋技能保留全车道金币磁吸（小焦已取消自动吸取金币）
  const magnetActive = isYangyuSkill;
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

    if (hitDistSq < (isHenanSkill ? 1.55 : 1.15)) {
      if (c.mesh.parent) c.mesh.parent.remove(c.mesh);
      activeCoins.splice(i, 1);

      // 新月取消双倍加分，所有转化金币均为普通 1 倍
      const gain = c.isDouble ? 2 : 1;
      state.coins += gain;
      state.combo++;
      state.multiplier = Math.min(5, 1 + Math.floor(state.combo / 10));

      // 新月转化出来的金币（c.noEnergy）取消充能效果
      if (!state.skillActive && !c.noEnergy) {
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
      if (playerObj.setVehicleMode) playerObj.setVehicleMode(false);
      triggerVictoryStage();
      return;
    }
  }

  updateEndlessZones();
  updateBossChase(dt, nowSec, worldDt);
  updateHudUI();
  syncExtendedChaseHud();
}