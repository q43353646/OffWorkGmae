/* ==========================================================================
   界面渲染、HUD 更新、单行4人横向滑动选人栏、通关/失败结算与操控绑定
   ========================================================================== */
function showComicPopup(text, variant = '') {
  const layer = document.getElementById('comic-popups');
  const el = document.createElement('div');
  el.className = 'comic-pop' + (variant ? ' ' + variant : '');
  el.textContent = text;
  const isSkillStay = variant.includes('skill-stay');
  el.style.left = isSkillStay ? '50%' : (44 + Math.random() * 12) + '%';
  el.style.top = isSkillStay ? '23%' : (34 + Math.random() * 12) + '%';
  layer.appendChild(el);
  const durationMs = isSkillStay ? 1900 : 900;
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, durationMs);
}

function showZoneBanner(text) {
  const el = document.getElementById('zone-banner');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function updateHudUI() {
  // 兼容默认 3 格与河南少爷突破上限的 4~5 格追击距离
  const gap = typeof state.chaseGap === 'number' ? state.chaseGap : Math.max(0, 3 - state.hits);
  const baseRemain = Math.max(0, Math.min(3, gap));
  const baseLost = 3 - baseRemain;
  const extraGap = Math.max(0, gap - 3);
  const hpBox = document.getElementById('hud-hp-box');
  if (extraGap > 0) {
    hpBox.innerHTML = '❤️'.repeat(baseRemain) + '🖤'.repeat(baseLost) + `<span class="extra-gap-badge">🚘+${extraGap}</span>`;
  } else {
    hpBox.textContent = '❤️'.repeat(baseRemain) + '🖤'.repeat(baseLost);
  }

  document.getElementById('hud-coins').textContent = state.coins;
  document.getElementById('hud-combo-text').textContent =
    `连击 ${state.combo} · 金币×${state.multiplier}`;

  const scoreEl = document.getElementById('hud-score-text');
  const prevScore = Number(scoreEl.dataset.val || 0);
  scoreEl.textContent = state.score;
  if (state.score !== prevScore) {
    scoreEl.dataset.val = state.score;
    const banner = document.getElementById('hud-score-banner');
    banner.classList.add('bump');
    clearTimeout(banner._t);
    banner._t = setTimeout(() => banner.classList.remove('bump'), 110);
  }

  let pct = 0;
  if (state.mode === 'endless') {
    pct = ((state.distance % ENDLESS_ZONE_STEP) / ENDLESS_ZONE_STEP) * 100;
    document.getElementById('hud-dist-text').textContent = `已跑 ${Math.floor(state.distance)}m`;
  } else {
    pct = Math.min(100, (state.distance / state.targetDistance) * 100);
    document.getElementById('hud-dist-text').textContent =
      `距离 ${Math.floor(state.distance)} / ${state.targetDistance}m`;
  }

  document.getElementById('hud-progress-fill').style.width = pct.toFixed(1) + '%';
  const playerMarkerPct = 14 + pct * 0.78;
  const bossGapPct = Math.max(2, (state.bossZ / 12.0) * 14);
  const bossMarkerPct = Math.max(3, playerMarkerPct - bossGapPct);

  document.getElementById('player-marker').style.left = playerMarkerPct.toFixed(1) + '%';
  document.getElementById('boss-marker').style.left = bossMarkerPct.toFixed(1) + '%';

  const skillBtn = document.getElementById('skill-btn');
  const charCfg = CHARACTERS.find((c) => c.id === saveData.selectedChar) || CHARACTERS[0];
  if (state.skillActive) {
    const remPct = Math.max(0, (state.skillTimer / state.skillDuration) * 100);
    document.getElementById('energy-bar-fill').style.width = remPct.toFixed(0) + '%';
    document.getElementById('energy-pct-text').textContent = `${state.skillTimer.toFixed(1)}s`;
    skillBtn.classList.remove('ready');
    skillBtn.textContent = '生效中';
  } else {
    const ePct = Math.floor(state.energy);
    document.getElementById('energy-bar-fill').style.width = ePct + '%';
    document.getElementById('energy-pct-text').textContent = `${ePct}%`;
    if (ePct >= 100) {
      skillBtn.classList.add('ready');
      skillBtn.textContent = charCfg.skillName;
    } else {
      skillBtn.classList.remove('ready');
      skillBtn.textContent = '蓄能中';
    }
  }
}

function triggerVictoryStage() {
  state.phase = 'victory';
  audio.stopBgm();
  audio.victory();
  hideAllScreens();

  const stars = state.hits === 0 ? 3 : (state.hits === 1 ? 2 : 1);
  saveData.stars[state.level] = Math.max(saveData.stars[state.level] || 0, stars);
  if (state.level >= saveData.unlockedLevel && state.level < 36) {
    saveData.unlockedLevel = state.level + 1;
  }
  saveData.unlockedChapter = Math.max(
    saveData.unlockedChapter || 0,
    Math.floor((saveData.unlockedLevel - 1) / 6)
  );
  saveData.lastPlayedLevel = saveData.unlockedLevel;
  saveData.lastPlayedChapter = Math.floor((saveData.unlockedLevel - 1) / 6);
  saveData.totalCoins += state.coins;
  writeSave();

  runnerGroup.visible = false;
  showcaseGroup.visible = false;
  overtimeGroup.visible = false;
  stageGroup.visible = true;

  if (stageVictoryChar && stageVictoryChar.root.parent) {
    stageVictoryChar.root.parent.remove(stageVictoryChar.root);
  }
  stageVictoryChar = buildPlayableCharacter(saveData.selectedChar);
  stageVictoryChar.root.position.set(0, 0.14, 0);
  stageVictoryChar.root.rotation.set(0, 0, 0);
  stageVictoryChar.setMood('happy');
  stageGroup.add(stageVictoryChar.root);

  scene.background.setHex(0x364fc7);
  scene.fog.color.setHex(0x364fc7);
  camera.fov = 44;
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.25, 4.15);
  camera.lookAt(0, 0.82, 0);

  document.getElementById('stage-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  document.getElementById('stage-coins').textContent = state.coins;
  document.getElementById('stage-score').textContent = state.score;
  document.getElementById('stage-combo').textContent = state.combo;
  document.getElementById('stage-next-btn').textContent =
    state.level < 36 ? `第${state.level + 1}关 >` : '再刷第36关';
  document.getElementById('victory-stage-ui').classList.add('show');
}

function triggerOvertimeFail() {
  state.phase = 'overtime_fail';
  audio.stopBgm();
  audio.caught();
  hideAllScreens();

  saveData.totalCoins += state.coins;
  if (state.mode === 'endless') {
    if (state.score > saveData.bestEndlessScore) saveData.bestEndlessScore = state.score;
    if (Math.floor(state.distance) > saveData.bestEndlessDist) {
      saveData.bestEndlessDist = Math.floor(state.distance);
    }
  }
  writeSave();

  runnerGroup.visible = false;
  showcaseGroup.visible = false;
  stageGroup.visible = false;
  overtimeGroup.visible = true;

  if (overtimeBossObj && overtimeBossObj.root.parent) {
    overtimeBossObj.root.parent.remove(overtimeBossObj.root);
  }
  if (overtimePlayerObj && overtimePlayerObj.root.parent) {
    overtimePlayerObj.root.parent.remove(overtimePlayerObj.root);
  }

  overtimeBossObj = buildNpcCharacter(state.currentNpcId);
  overtimeBossObj.root.position.set(-0.68, 0, 0.2);
  overtimeBossObj.root.rotation.set(0, 0.35, 0);
  overtimeBossObj.setMood('smug');
  overtimeGroup.add(overtimeBossObj.root);

  overtimePlayerObj = buildPlayableCharacter(saveData.selectedChar);
  overtimePlayerObj.root.position.set(0.62, 0, -0.35);
  overtimePlayerObj.root.rotation.set(0, -0.25, 0);
  overtimePlayerObj.setMood('hurt');
  overtimeGroup.add(overtimePlayerObj.root);

  scene.background.setHex(0x2b2633);
  scene.fog.color.setHex(0x2b2633);
  camera.fov = 46;
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.35, 4.35);
  camera.lookAt(0, 0.72, 0);

  const npcInfo = NPCS[state.currentNpcId] || NPCS.jingjie;
  document.getElementById('fail-banner-title').textContent =
    state.mode === 'endless' ? '无尽逃亡结束！' : '被迫加班！';
  document.getElementById('fail-quote').textContent = `“${npcInfo.catchLine}”`;
  document.getElementById('fail-dist').textContent = `${Math.floor(state.distance)}m`;
  document.getElementById('fail-coins').textContent = state.coins;
  document.getElementById('fail-score').textContent = state.score;
  document.getElementById('overtime-fail-ui').classList.add('show');
}

const charSwitchState = {
  exiting: [],
  entering: null,
  idleElapsed: 0
};

const showcaseDrag = {
  active: false,
  pointerId: null,
  lastX: 0,
  lastTime: 0,
  yaw: 0,
  vel: 0
};

/* --- 打工人选择页单行4人横向滑动栏（左右箭头分居两侧、无文案提示） --- */
const charTabsCarousel = {
  initialized: false,
  viewport: null,
  leftBtn: null,
  rightBtn: null,
  dragActive: false,
  dragMoved: false,
  dragStartX: 0,
  dragStartScroll: 0,
  suppressClickUntil: 0
};

function ensureCharTabsCarousel() {
  if (charTabsCarousel.initialized) return;
  const tabs = document.getElementById('char-tabs');
  if (!tabs || !tabs.parentNode) return;

  const shell = document.createElement('div');
  shell.className = 'char-tabs-shell';

  const leftBtn = document.createElement('button');
  leftBtn.type = 'button';
  leftBtn.className = 'char-scroll-arrow prev';
  leftBtn.setAttribute('aria-label', '向左查看打工人');
  leftBtn.textContent = '‹';

  const viewport = document.createElement('div');
  viewport.className = 'char-tabs-viewport';

  const rightBtn = document.createElement('button');
  rightBtn.type = 'button';
  rightBtn.className = 'char-scroll-arrow next';
  rightBtn.setAttribute('aria-label', '向右查看打工人');
  rightBtn.textContent = '›';

  tabs.parentNode.insertBefore(shell, tabs);
  viewport.appendChild(tabs);
  shell.append(leftBtn, viewport, rightBtn);

  // 阻止横向滑动栏的触控/指针事件冒泡到 3D 画布，避免与人物 360° 旋转冲突
  shell.addEventListener('pointerdown', (e) => e.stopPropagation());
  shell.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  shell.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });

  // 点击左右箭头平滑滚动（每次约滚动 2 个卡片宽度）
  const scrollByStep = (dir) => {
    audio.unlock();
    audio.click();
    const step = Math.max(120, tabs.clientWidth * 0.52);
    tabs.scrollBy({ left: dir * step, behavior: 'smooth' });
  };
  leftBtn.addEventListener('click', () => scrollByStep(-1));
  rightBtn.addEventListener('click', () => scrollByStep(1));

  // 桌面端鼠标横向拖拽滚动（不干扰点击选人）
  tabs.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    charTabsCarousel.dragActive = true;
    charTabsCarousel.dragMoved = false;
    charTabsCarousel.dragStartX = e.clientX;
    charTabsCarousel.dragStartScroll = tabs.scrollLeft;
    tabs.classList.add('dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (!charTabsCarousel.dragActive) return;
    const dx = e.clientX - charTabsCarousel.dragStartX;
    if (Math.abs(dx) > 6) {
      charTabsCarousel.dragMoved = true;
    }
    if (charTabsCarousel.dragMoved) {
      tabs.scrollLeft = charTabsCarousel.dragStartScroll - dx;
    }
  });

  const endMouseDrag = () => {
    if (!charTabsCarousel.dragActive) return;
    charTabsCarousel.dragActive = false;
    tabs.classList.remove('dragging');
    if (charTabsCarousel.dragMoved) {
      charTabsCarousel.suppressClickUntil = performance.now() + 140;
    }
    charTabsCarousel.dragMoved = false;
    updateCharTabsScrollState();
  };
  window.addEventListener('mouseup', endMouseDrag);

  // 鼠标滚轮支持直接横向滑动列表
  tabs.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && tabs.scrollWidth > tabs.clientWidth + 2) {
      e.preventDefault();
      tabs.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  tabs.addEventListener('scroll', updateCharTabsScrollState, { passive: true });
  window.addEventListener('resize', updateCharTabsScrollState);

  charTabsCarousel.initialized = true;
  charTabsCarousel.viewport = viewport;
  charTabsCarousel.leftBtn = leftBtn;
  charTabsCarousel.rightBtn = rightBtn;
}

function updateCharTabsScrollState() {
  if (!charTabsCarousel.initialized) return;
  const tabs = document.getElementById('char-tabs');
  if (!tabs) return;

  const showArrows = CHARACTERS.length > 4;
  charTabsCarousel.leftBtn.classList.toggle('hidden', !showArrows);
  charTabsCarousel.rightBtn.classList.toggle('hidden', !showArrows);

  const hasOverflow = showArrows && (tabs.scrollWidth > tabs.clientWidth + 4);
  const maxScroll = Math.max(0, tabs.scrollWidth - tabs.clientWidth);
  const canLeft = tabs.scrollLeft > 4;
  const canRight = tabs.scrollLeft < maxScroll - 4;

  charTabsCarousel.viewport.classList.toggle('can-scroll-left', hasOverflow && canLeft);
  charTabsCarousel.viewport.classList.toggle('can-scroll-right', hasOverflow && canRight);
  charTabsCarousel.leftBtn.disabled = !canLeft;
  charTabsCarousel.rightBtn.disabled = !canRight;
}

function scrollActiveCharTabIntoView(activeEl, instant = false) {
  const tabs = document.getElementById('char-tabs');
  if (!tabs || !activeEl) return;
  const pad = 4;
  const itemLeft = activeEl.offsetLeft;
  const itemRight = itemLeft + activeEl.offsetWidth;
  const viewLeft = tabs.scrollLeft;
  const viewRight = viewLeft + tabs.clientWidth;

  let target = null;
  if (itemLeft < viewLeft + pad) {
    target = Math.max(0, itemLeft - pad);
  } else if (itemRight > viewRight - pad) {
    target = itemRight - tabs.clientWidth + pad;
  }
  if (target !== null) {
    tabs.scrollTo({ left: target, behavior: instant ? 'auto' : 'smooth' });
  }
}

function isShowcasePhase() {
  return state.phase === 'menu' || state.phase === 'char_select' || state.phase === 'npc_codex';
}

function setCharRotateBadgeVisible(visible) {
  const el = document.getElementById('char-rotate-badge');
  if (!el) return;
  el.classList.toggle('hidden', !visible);
}

function resetShowcaseDrag() {
  showcaseDrag.active = false;
  showcaseDrag.pointerId = null;
  showcaseDrag.yaw = 0;
  showcaseDrag.vel = 0;
  const canvas = document.getElementById('game-canvas');
  if (canvas) canvas.classList.remove('dragging');
}

function getShowcaseOffscreenX() {
  const aspect = (camera && camera.aspect) ? camera.aspect : (9 / 16);
  const halfH = Math.tan(THREE.MathUtils.degToRad((camera ? camera.fov : 46) * 0.5)) * 4.6;
  return Math.max(2.35, halfH * aspect + 1.05);
}

function clearCharSwitchTransition() {
  while (charSwitchState.exiting.length) {
    const item = charSwitchState.exiting.pop();
    if (item.actor && item.actor.root && item.actor.root.parent) {
      item.actor.root.parent.remove(item.actor.root);
    }
  }
  if (charSwitchState.entering) {
    const ent = charSwitchState.entering.actor;
    if (ent && ent !== showcaseObj && ent.root && ent.root.parent) {
      ent.root.parent.remove(ent.root);
    }
    charSwitchState.entering = null;
  }
}

function transitionCharSelectActor(newCharId) {
  runnerGroup.visible = false;
  stageGroup.visible = false;
  overtimeGroup.visible = false;
  showcaseGroup.visible = true;

  camera.fov = 46;
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.12, 4.5);
  camera.lookAt(0, 0.56, 0);

  const offscreenX = getShowcaseOffscreenX();

  if (charSwitchState.entering) {
    const prevEnter = charSwitchState.entering;
    charSwitchState.entering = null;
    if (prevEnter.actor && prevEnter.actor.root) {
      if (prevEnter.actor.root.position.x < offscreenX - 0.15) {
        charSwitchState.exiting.push({
          actor: prevEnter.actor,
          phase: prevEnter.phase === 'walk' ? 'walk' : 'turn',
          timer: 0,
          offscreenX
        });
      } else if (prevEnter.actor.root.parent) {
        prevEnter.actor.root.parent.remove(prevEnter.actor.root);
      }
    }
  } else if (showcaseObj && showcaseObj.root && showcaseObj.root.parent) {
    charSwitchState.exiting.push({
      actor: showcaseObj,
      phase: 'turn',
      timer: 0,
      offscreenX
    });
  }

  const nextActor = buildPlayableCharacter(newCharId);
  nextActor.root.position.set(offscreenX, 0.25, 0);
  nextActor.root.rotation.set(0, -Math.PI / 2, 0);
  nextActor.setMood('normal');
  showcaseGroup.add(nextActor.root);

  showcaseObj = nextActor;
  charSwitchState.entering = {
    actor: nextActor,
    phase: 'wait',
    delay: charSwitchState.exiting.length > 0 ? 0.22 : 0,
    maxWait: 0.42,
    waited: 0,
    offscreenX
  };
  charSwitchState.idleElapsed = 0;
  resetShowcaseDrag();
  setCharRotateBadgeVisible(false);
}

function hideAllScreens() {
  clearCharSwitchTransition();
  resetShowcaseDrag();
  if (stageVictoryChar && stageVictoryChar.resetPose) {
    stageVictoryChar.resetPose();
  }
  const canvas = document.getElementById('game-canvas');
  if (canvas) canvas.classList.remove('rotatable', 'dragging');
  ['main-menu-ui', 'char-select-ui', 'npc-codex-ui', 'level-select-ui',
    'cutscene-ui', 'hud', 'victory-stage-ui', 'overtime-fail-ui', 'pause-modal'].forEach((id) => {
    document.getElementById(id).classList.remove('show');
  });
  document.getElementById('speed-lines').classList.remove('active');
  document.getElementById('danger-vignette').classList.remove('active');
  const focusEl = document.getElementById('focus-vignette');
  if (focusEl) focusEl.classList.remove('active');
}

function showShowcaseActor(kind, id, camY = 1.05, camZ = 4.6, lookY = 0.52) {
  clearCharSwitchTransition();
  resetShowcaseDrag();
  charSwitchState.idleElapsed = 0;
  const canvas = document.getElementById('game-canvas');
  if (canvas) canvas.classList.add('rotatable');
  runnerGroup.visible = false;
  stageGroup.visible = false;
  overtimeGroup.visible = false;
  showcaseGroup.visible = true;

  if (showcaseObj && showcaseObj.root.parent) {
    showcaseObj.root.parent.remove(showcaseObj.root);
  }
  showcaseObj = kind === 'npc' ? buildNpcCharacter(id) : buildPlayableCharacter(id);
  showcaseObj.root.position.set(0, 0.25, 0);
  showcaseObj.root.rotation.set(0, 0, 0);
  showcaseObj.setMood('normal');
  showcaseGroup.add(showcaseObj.root);

  camera.fov = 46;
  camera.updateProjectionMatrix();
  camera.position.set(0, camY, camZ);
  camera.lookAt(0, lookY, 0);
}

function showMainMenu() {
  audio.stopBgm();
  hideAllScreens();
  state.phase = 'menu';

  scene.background.setHex(0xd99b52);
  scene.fog.color.setHex(0xd99b52);
  showShowcaseActor('char', saveData.selectedChar, 1.05, 5.1, 0.42);

  const totalStars = Object.values(saveData.stars).reduce((a, b) => a + b, 0);
  const cleared = Object.keys(saveData.stars).length;
  document.getElementById('menu-stars').textContent = totalStars;
  document.getElementById('menu-coins').textContent = saveData.totalCoins;
  document.getElementById('menu-progress').textContent = `${cleared}/36`;
  document.getElementById('menu-endless-score').textContent = saveData.bestEndlessScore;
  document.getElementById('menu-endless-dist').textContent = `${saveData.bestEndlessDist}m`;

  const curChar = CHARACTERS.find((c) => c.id === saveData.selectedChar) || CHARACTERS[0];
  const av = document.getElementById('menu-char-avatar');
  av.dataset.portraitId = curChar.id;
  av.src = portraitMap[curChar.id] || '';
  document.getElementById('menu-char-name').textContent = curChar.name;
  document.getElementById('menu-char-skill').textContent = `技能【${curChar.skillName}】${curChar.mechTag}`;

  const npcGrid = document.getElementById('menu-npc-preview-grid');
  npcGrid.innerHTML = '';
  NPC_LIST.forEach((npc) => {
    const card = document.createElement('div');
    card.className = 'npc-mini-card';
    card.innerHTML = `
      <img data-portrait-id="${npc.id}" src="${portraitMap[npc.id] || ''}" alt="${npc.name}" />
      <div style="min-width:0;">
        <div class="npc-mini-name">${npc.name}</div>
        <div class="npc-mini-title">${npc.title}</div>
      </div>
    `;
    card.addEventListener('click', () => {
      audio.unlock(); audio.click();
      showNpcCodex(npc.id);
    });
    npcGrid.appendChild(card);
  });

  document.getElementById('main-menu-ui').classList.add('show');
}

function showCharSelect() {
  hideAllScreens();
  state.phase = 'char_select';
  scene.background.setHex(0x3b5bdb);
  scene.fog.color.setHex(0x3b5bdb);

  const banner = document.querySelector('#char-select-ui .skew-banner');
  if (banner) banner.textContent = `选择打工人 · ${CHARACTERS.length}人`;

  document.getElementById('char-select-ui').classList.add('show');
  renderCharSelectUI(false);
  setCharRotateBadgeVisible(true);
}

function renderCharSelectUI(animateSwitch = false) {
  ensureCharTabsCarousel();

  const curChar = CHARACTERS.find((c) => c.id === saveData.selectedChar) || CHARACTERS[0];
  if (animateSwitch) {
    transitionCharSelectActor(curChar.id);
  } else {
    showShowcaseActor('char', curChar.id, 1.12, 4.5, 0.56);
  }

  document.getElementById('char-detail-name').textContent = curChar.name;
  document.getElementById('char-skill-badge').textContent = `【${curChar.skillName}】`;
  document.getElementById('char-detail-desc').textContent = curChar.desc;

  const tabs = document.getElementById('char-tabs');
  const prevScrollLeft = tabs.scrollLeft;
  tabs.innerHTML = '';

  let activeBtn = null;
  CHARACTERS.forEach((ch) => {
    const btn = document.createElement('div');
    const isActive = ch.id === saveData.selectedChar;
    btn.className = 'char-tab' + (isActive ? ' active' : '');
    btn.innerHTML = `
      <img data-portrait-id="${ch.id}" src="${portraitMap[ch.id] || ''}" alt="${ch.name}" draggable="false" />
      <span>${ch.name}</span>
    `;
    btn.addEventListener('click', () => {
      if (performance.now() < charTabsCarousel.suppressClickUntil) return;
      audio.unlock(); audio.click();
      if (ch.id === saveData.selectedChar) return;
      saveData.selectedChar = ch.id;
      writeSave();
      renderCharSelectUI(true);
    });
    if (isActive) activeBtn = btn;
    tabs.appendChild(btn);
  });

  // 保持当前滚动位置，再平滑将选中项滚入可视区并刷新左右箭头状态
  tabs.scrollLeft = prevScrollLeft;
  requestAnimationFrame(() => {
    scrollActiveCharTabIntoView(activeBtn, !animateSwitch);
    updateCharTabsScrollState();
  });
}

function showNpcCodex(npcId) {
  hideAllScreens();
  state.phase = 'npc_codex';
  if (npcId) state.codexNpcId = npcId;
  scene.background.setHex(0x2b2633);
  scene.fog.color.setHex(0x2b2633);
  renderNpcCodexUI();
  document.getElementById('npc-codex-ui').classList.add('show');
}

function renderNpcCodexUI() {
  const npc = NPCS[state.codexNpcId] || NPCS.jingjie;
  showShowcaseActor('npc', npc.id, 1.12, 4.5, 0.56);

  const imgEl = document.getElementById('codex-portrait-img');
  imgEl.dataset.portraitId = npc.id;
  imgEl.src = portraitMap[npc.id] || '';
  document.getElementById('codex-name').textContent = `${npc.name} · ${npc.title}`;
  document.getElementById('codex-danger').textContent = npc.danger;
  document.getElementById('codex-bio').textContent = npc.bio;
  document.getElementById('codex-quote').textContent = npc.quote;

  const tabs = document.getElementById('codex-tabs');
  tabs.innerHTML = '';
  NPC_LIST.forEach((n) => {
    const tab = document.createElement('div');
    tab.className = 'codex-tab' + (n.id === state.codexNpcId ? ' active' : '');
    tab.textContent = n.name;
    tab.addEventListener('click', () => {
      audio.unlock(); audio.click();
      state.codexNpcId = n.id;
      renderNpcCodexUI();
    });
    tabs.appendChild(tab);
  });
}

function showRoadmap() {
  hideAllScreens();
  state.phase = 'roadmap';
  renderRoadmapUI();
  document.getElementById('level-select-ui').classList.add('show');
}

function renderRoadmapUI() {
  const toggleBtn = document.getElementById('unlock-all-btn');
  toggleBtn.textContent = `全关试玩:${saveData.previewAllLevels ? '开' : '关'}`;
  toggleBtn.classList.toggle('btn-green', saveData.previewAllLevels);
  toggleBtn.classList.toggle('btn-cream', !saveData.previewAllLevels);

  const container = document.getElementById('roadmap-scroll');
  container.innerHTML = '';

  CHAPTER_THEMES.forEach((ch) => {
    const block = document.createElement('div');
    block.className = 'chapter-block';
    block.innerHTML = `
      <div class="chapter-head">
        <div class="chapter-title">${ch.name}</div>
        <div class="chapter-tag">${ch.area}</div>
      </div>
    `;
    const list = document.createElement('div');
    list.className = 'level-list';

    LEVELS.filter((lv) => lv.chapter === ch.id).forEach((lv) => {
      const unlocked = saveData.previewAllLevels || lv.num <= saveData.unlockedLevel;
      const stars = saveData.stars[lv.num] || 0;
      const row = document.createElement('div');
      row.className = 'level-row' + (unlocked ? '' : ' locked');
      row.innerHTML = `
        <div class="lvl-num-badge">${String(lv.num).padStart(2, '0')}</div>
        <div class="lvl-meta">
          <div class="lvl-name">${lv.title}</div>
          <div class="lvl-sub">拦路：${NPCS[lv.npcId].name} · 跑道 ${lv.length}m</div>
        </div>
        <div class="lvl-stars">${unlocked ? ('★'.repeat(stars) + '☆'.repeat(3 - stars)) : '🔒'}</div>
      `;
      row.addEventListener('click', () => {
        audio.unlock();
        if (!unlocked) {
          showToast('通关前一关或开启右上角「全关试玩」');
          return;
        }
        audio.click();
        launchLevel(lv.num);
      });
      list.appendChild(row);
    });

    block.appendChild(list);
    container.appendChild(block);
  });
}

/* --- 玩家操控绑定 --- */
function moveLane(dir) {
  if (state.phase !== 'running') return;
  if (state.skillActive && saveData.selectedChar === 'xiaojiao') return;
  const next = Math.max(0, Math.min(2, state.lane + dir));
  if (next !== state.lane) {
    state.lane = next;
    state.laneHopTimer = 0.16;
    audio.lane();
  }
}

function performJump() {
  if (state.phase !== 'running') return;
  if (state.skillActive && saveData.selectedChar === 'xiaojiao') return;
  // 河南少爷驾驶黑色沃尔沃期间禁止跳跃
  if (state.skillActive && saveData.selectedChar === 'henanshaoye') {
    state.jumpBufferTimer = 0;
    if ((state.volvoBlockedTipTimer || 0) <= 0) {
      state.volvoBlockedTipTimer = 0.9;
      showComicPopup('黑色沃尔沃不能起跳！');
    }
    return;
  }
  if (state.isGrounded) {
    state.isGrounded = false;
    state.velY = JUMP_VEL;
    state.slideTimer = 0;
    state.jumpBufferTimer = 0;
    audio.jump();
  } else {
    state.jumpBufferTimer = 0.14;
  }
}

function performSlide() {
  if (state.phase !== 'running') return;
  if (state.skillActive && saveData.selectedChar === 'xiaojiao') return;
  // 河南少爷驾驶黑色沃尔沃期间禁止滑铲
  if (state.skillActive && saveData.selectedChar === 'henanshaoye') {
    state.slideTimer = 0;
    if ((state.volvoBlockedTipTimer || 0) <= 0) {
      state.volvoBlockedTipTimer = 0.9;
      showComicPopup('黑色沃尔沃不能滑铲！');
    }
    return;
  }
  if (!state.isGrounded) {
    state.velY = Math.min(state.velY, -18);
  }
  state.slideTimer = 0.62;
  audio.slide();
}

function togglePause() {
  if (state.phase === 'running') {
    state.phase = 'paused';
    audio.stopBgm();
    document.getElementById('pause-modal').classList.add('show');
  } else if (state.phase === 'paused') {
    state.phase = 'running';
    audio.startBgm();
    document.getElementById('pause-modal').classList.remove('show');
  }
}

function bindInputs() {
  document.getElementById('mute-btn').addEventListener('click', (e) => {
    audio.unlock();
    const muted = audio.toggleMute();
    e.currentTarget.textContent = muted ? '🔇' : '🔊';
  });
  document.getElementById('btn-quick-play').addEventListener('click', () => {
    audio.unlock(); audio.click();
    launchLevel(saveData.unlockedLevel);
  });
  document.getElementById('btn-endless-mode').addEventListener('click', () => {
    audio.unlock(); audio.click();
    launchEndlessMode();
  });
  document.getElementById('btn-open-roadmap').addEventListener('click', () => {
    audio.unlock(); audio.click();
    showRoadmap();
  });
  document.getElementById('btn-open-chars').addEventListener('click', () => {
    audio.unlock(); audio.click();
    showCharSelect();
  });
  document.getElementById('btn-open-codex').addEventListener('click', () => {
    audio.unlock(); audio.click();
    showNpcCodex('jingjie');
  });
  document.getElementById('menu-codex-link').addEventListener('click', () => {
    audio.unlock(); audio.click();
    showNpcCodex('jingjie');
  });

  document.getElementById('char-back-btn').addEventListener('click', () => { audio.click(); showMainMenu(); });
  document.getElementById('char-confirm-btn').addEventListener('click', () => { audio.click(); showMainMenu(); });
  document.getElementById('codex-back-btn').addEventListener('click', () => { audio.click(); showMainMenu(); });
  document.getElementById('roadmap-back-btn').addEventListener('click', () => { audio.click(); showMainMenu(); });
  document.getElementById('unlock-all-btn').addEventListener('click', () => {
    audio.click();
    saveData.previewAllLevels = !saveData.previewAllLevels;
    writeSave();
    renderRoadmapUI();
  });

  document.getElementById('cutscene-dialog-box').addEventListener('click', advanceCutscene);
  document.getElementById('cutscene-skip-btn').addEventListener('click', () => {
    audio.unlock(); audio.click();
    beginCameraTransitionToRun();
  });

  document.getElementById('skill-btn').addEventListener('click', activateSkill);
  document.getElementById('hud-pause-btn').addEventListener('click', () => { audio.click(); togglePause(); });
  document.getElementById('pause-resume-btn').addEventListener('click', () => { audio.click(); togglePause(); });
  document.getElementById('pause-restart-btn').addEventListener('click', () => {
    audio.click();
    if (state.mode === 'endless') launchEndlessMode();
    else launchLevel(state.level);
  });
  document.getElementById('pause-to-menu-btn').addEventListener('click', () => { audio.click(); flushActiveRunProgress(); showMainMenu(); });

  document.getElementById('stage-menu-btn').addEventListener('click', () => { audio.click(); showMainMenu(); });
  document.getElementById('stage-roadmap-btn').addEventListener('click', () => { audio.click(); showRoadmap(); });
  document.getElementById('stage-next-btn').addEventListener('click', () => {
    audio.click();
    launchLevel(Math.min(36, state.level + 1));
  });
  document.getElementById('fail-menu-btn').addEventListener('click', () => { audio.click(); showMainMenu(); });
  document.getElementById('fail-retry-btn').addEventListener('click', () => {
    audio.click();
    if (state.mode === 'endless') launchEndlessMode();
    else launchLevel(state.level);
  });

  window.addEventListener('keydown', (e) => {
    if (state.phase === 'cutscene' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      advanceCutscene();
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (state.phase === 'running' || state.phase === 'paused') togglePause();
      return;
    }
    if (state.phase !== 'running') return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') moveLane(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') moveLane(1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
      e.preventDefault();
      performJump();
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      performSlide();
    } else if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      activateSkill();
    }
  });

  const shell = document.getElementById('app-shell');
  const canvas = document.getElementById('game-canvas');

  // 展示界面（主菜单 / 选人 / NPC图鉴）支持横向 360° 拖拽自由旋转角色
  canvas.addEventListener('pointerdown', (e) => {
    if (!isShowcasePhase() || !showcaseObj) return;
    if (state.phase === 'char_select' && charSwitchState.entering) return;
    showcaseDrag.active = true;
    showcaseDrag.pointerId = e.pointerId;
    showcaseDrag.lastX = e.clientX;
    showcaseDrag.lastTime = performance.now();
    showcaseDrag.vel = 0;
    canvas.classList.add('dragging');
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!showcaseDrag.active || e.pointerId !== showcaseDrag.pointerId) return;
    if (!isShowcasePhase() || (state.phase === 'char_select' && charSwitchState.entering)) {
      showcaseDrag.active = false;
      showcaseDrag.pointerId = null;
      canvas.classList.remove('dragging');
      return;
    }
    const now = performance.now();
    const dx = e.clientX - showcaseDrag.lastX;
    const dtMs = Math.max(8, now - showcaseDrag.lastTime);
    const deltaYaw = dx * 0.012;
    showcaseDrag.yaw += deltaYaw;
    showcaseDrag.vel = (deltaYaw / dtMs) * 1000;
    showcaseDrag.lastX = e.clientX;
    showcaseDrag.lastTime = now;
  });

  const endShowcaseDrag = (e) => {
    if (!showcaseDrag.active) return;
    if (e && e.pointerId !== undefined && e.pointerId !== showcaseDrag.pointerId) return;
    showcaseDrag.active = false;
    showcaseDrag.pointerId = null;
    canvas.classList.remove('dragging');
    if (performance.now() - showcaseDrag.lastTime > 90) {
      showcaseDrag.vel = 0;
    }
  };
  window.addEventListener('pointerup', endShowcaseDrag);
  window.addEventListener('pointercancel', endShowcaseDrag);

  let touchStartX = 0, touchStartY = 0, touchHandled = false;
  shell.addEventListener('touchstart', (e) => {
    if (state.phase !== 'running' || !e.touches.length) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchHandled = false;
  }, { passive: true });

  shell.addEventListener('touchmove', (e) => {
    if (state.phase !== 'running' || touchHandled || !e.touches.length) return;
    const dx = e.touches[0].clientX - touchStartX;
    const dy = e.touches[0].clientY - touchStartY;
    if (Math.abs(dx) < 26 && Math.abs(dy) < 26) return;
    touchHandled = true;
    if (Math.abs(dx) > Math.abs(dy)) {
      moveLane(dx > 0 ? 1 : -1);
    } else {
      if (dy < 0) performJump();
      else performSlide();
    }
  }, { passive: true });
}