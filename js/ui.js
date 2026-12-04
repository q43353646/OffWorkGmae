/* ==========================================================================
   界面渲染、HUD 更新、北京16区地图总览、单行4人选人栏、结算与操控绑定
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

  const curLv = LEVELS[state.level - 1] || LEVELS[0];
  const nextRegionIdx = curLv.regionIndex + 1;
  const hadNextRegionUnlocked = nextRegionIdx < REGIONS.length ? isRegionUnlocked(nextRegionIdx, true) : true;

  const stars = state.hits === 0 ? 3 : (state.hits === 1 ? 2 : 1);
  saveData.stars[state.level] = Math.max(saveData.stars[state.level] || 0, stars);

  const newlyUnlockedRegion = (nextRegionIdx < REGIONS.length && !hadNextRegionUnlocked && isRegionUnlocked(nextRegionIdx, true))
    ? REGIONS[nextRegionIdx]
    : null;

  if (newlyUnlockedRegion) {
    saveData.selectedRegionId = newlyUnlockedRegion.id;
  }

  const nextLevelNum = Math.min(LEVELS.length, state.level + 1);
  const nextLv = LEVELS[nextLevelNum - 1] || curLv;
  saveData.lastPlayedLevel = nextLevelNum;
  saveData.lastPlayedChapter = nextLv.regionIndex;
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

  const unlockNotice = document.getElementById('stage-unlock-notice');
  if (unlockNotice) {
    if (newlyUnlockedRegion) {
      unlockNotice.textContent = `🎉 已通关${curLv.regionName}！解锁新地图：${newlyUnlockedRegion.name}！`;
      unlockNotice.classList.add('show');
    } else if (state.level >= LEVELS.length) {
      unlockNotice.textContent = '🏆 恭喜！北京16区全部制霸，准点下班之王！';
      unlockNotice.classList.add('show');
    } else {
      unlockNotice.textContent = '';
      unlockNotice.classList.remove('show');
    }
  }

  const nextBtn = document.getElementById('stage-next-btn');
  if (state.level >= LEVELS.length) {
    nextBtn.textContent = '再战终极关';
  } else if (nextLv.regionIndex !== curLv.regionIndex) {
    nextBtn.textContent = `前往${nextLv.regionShortName} >`;
  } else {
    nextBtn.textContent = `${nextLv.regionShortName} 第${nextLv.stageInRegion}关 >`;
  }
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

  shell.addEventListener('pointerdown', (e) => e.stopPropagation());
  shell.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  shell.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });

  const scrollByStep = (dir) => {
    audio.unlock();
    audio.click();
    const step = Math.max(120, tabs.clientWidth * 0.52);
    tabs.scrollBy({ left: dir * step, behavior: 'smooth' });
  };
  leftBtn.addEventListener('click', () => scrollByStep(-1));
  rightBtn.addEventListener('click', () => scrollByStep(1));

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
  const starsTotalEl = document.getElementById('menu-stars-total');
  if (starsTotalEl) starsTotalEl.textContent = TOTAL_STARS;
  document.getElementById('menu-coins').textContent = saveData.totalCoins;
  document.getElementById('menu-progress').textContent = `${cleared}/${TOTAL_LEVELS}`;
  document.getElementById('menu-endless-score').textContent = saveData.bestEndlessScore;
  document.getElementById('menu-endless-dist').textContent = `${saveData.bestEndlessDist}m`;

  const curChar = CHARACTERS.find((c) => c.id === saveData.selectedChar) || CHARACTERS[0];
  const av = document.getElementById('menu-char-avatar');
  av.dataset.portraitId = curChar.id;
  av.src = portraitMap[curChar.id] || '';
  document.getElementById('menu-char-name').textContent = curChar.name;
  document.getElementById('menu-char-skill').textContent = `技能【${curChar.skillName}】${curChar.mechTag}`;

  const curRegionIdx = getRegionIndexById(saveData.selectedRegionId);
  const curRegion = getRegionByIndex(isRegionUnlocked(curRegionIdx) ? curRegionIdx : getHighestUnlockedRegionIndex(false));
  const regionChip = document.getElementById('menu-region-chip');
  if (regionChip && curRegion) {
    regionChip.textContent = `📍 ${curRegion.name}`;
  }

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

/* ==========================================================================
   北京 16 区「地图总览」：欧美漫画风交互矢量地图 + 难度展示 + 选图与闯关
   ========================================================================== */
let mapViewRegionIdx = 0;

function showRoadmap() {
  hideAllScreens();
  state.phase = 'roadmap';
  const curIdx = getRegionIndexById(saveData.selectedRegionId);
  mapViewRegionIdx = isRegionUnlocked(curIdx) ? curIdx : getHighestUnlockedRegionIndex(false);
  renderRoadmapUI();
  document.getElementById('level-select-ui').classList.add('show');
}

function selectMapRegion(regionIdx, fromUserClick = false) {
  const idx = (regionIdx + REGIONS.length) % REGIONS.length;
  mapViewRegionIdx = idx;
  const region = REGIONS[idx];
  const unlocked = isRegionUnlocked(idx);

  if (fromUserClick) {
    audio.unlock();
    audio.click();
    if (unlocked) {
      saveData.selectedRegionId = region.id;
      writeSave();
      showToast(`已切换地图：${region.name}（难度 ${region.order}/16）`);
    } else {
      const prevRegion = REGIONS[idx - 1];
      showToast(`🔒 通关【${prevRegion ? prevRegion.name : '上一区'}】后解锁${region.name}`);
    }
  }
  renderRoadmapUI();
}

function buildBeijingMapSvg(selectedIdx) {
  const geo = BEIJING_MAP_GEO;
  const unlockedPts = [];
  const shadowPolys = [];
  const districtGroups = [];
  let selectedHaloHtml = '';

  REGIONS.forEach((region, idx) => {
    const g = geo.districts[region.id];
    if (!g) return;

    const unlocked = isRegionUnlocked(idx);
    const clearedCount = getRegionClearedCount(idx);
    const totalCount = region.levels.length;
    const cleared = clearedCount >= totalCount;
    const isSelected = idx === selectedIdx;
    const isCompact = !!g.compact;

    shadowPolys.push(`<polygon points="${g.points}" />`);

    if (unlocked) {
      unlockedPts.push(`${g.labelX},${g.labelY}`);
    }

    const fillColor = unlocked ? region.mapColor : '#ced4da';
    const overlayPattern = unlocked ? 'url(#bj-comic-dots)' : 'url(#bj-locked-hatch)';
    const strokeColor = unlocked ? '#1a1a1a' : '#6c757d';
    const strokeW = isSelected ? 4.2 : (unlocked ? 3.1 : 2.5);
    const displayName = isCompact ? region.shortName : region.name;
    const countText = unlocked ? `${clearedCount}/${totalCount}关` : `${totalCount}关`;
    const nameFontSize = isCompact ? 13 : 16.5;
    const subFontSize = isCompact ? 10 : 11.5;

    // 难度序号小圆标坐标（贴近标签顶部，紧凑区再微调避免出界）
    const badgeY = g.labelY - (isCompact ? 19 : 22);
    const badgeR = isCompact ? 8.5 : 10;
    const badgeFill = cleared ? '#2f9e44' : (unlocked ? '#ff922b' : '#868e96');
    const badgeText = cleared ? '✓' : String(region.order);

    // 未解锁锁头标记（灰色区域直观展示未解锁状态）
    const lockTagHtml = !unlocked
      ? `<g class="bj-lock-tag" transform="translate(${g.labelX + (isCompact ? 14 : 24)}, ${badgeY - 1})">
           <rect x="-8" y="-8" width="16" height="16" rx="4" fill="#495057" stroke="#1a1a1a" stroke-width="1.6" />
           <path d="M-3.5,-1 V-3.4 A3.5,3.5 0 0,1 3.5,-3.4 V-1" fill="none" stroke="#fff9db" stroke-width="1.7" stroke-linecap="round" />
           <rect x="-4.5" y="-1.2" width="9" height="6.8" rx="1.5" fill="#ffd43b" stroke="#1a1a1a" stroke-width="1.1" />
         </g>`
      : (cleared
        ? `<text x="${g.labelX + (isCompact ? 14 : 24)}" y="${badgeY + 4}" text-anchor="middle" font-size="13" fill="#fcc419" stroke="#1a1a1a" stroke-width="2.4" paint-order="stroke">★</text>`
        : '');

    districtGroups.push(`
      <g class="bj-district ${unlocked ? 'unlocked' : 'locked'} ${cleared ? 'cleared' : ''} ${isSelected ? 'selected' : ''}"
         data-region-idx="${idx}" role="button" tabindex="0" aria-label="${region.name} ${countText} ${unlocked ? '已解锁' : '未解锁'}">
        <polygon class="bj-poly-fill" points="${g.points}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeW}" stroke-linejoin="round" />
        <polygon class="bj-poly-tex" points="${g.points}" fill="${overlayPattern}" pointer-events="none" />
        <g class="bj-label-group" pointer-events="none">
          <circle cx="${g.labelX}" cy="${badgeY}" r="${badgeR}" fill="${badgeFill}" stroke="#1a1a1a" stroke-width="2" />
          <text x="${g.labelX}" y="${badgeY + (isCompact ? 3.5 : 4)}" text-anchor="middle" font-size="${isCompact ? 9.5 : 10.5}" font-weight="900" fill="#ffffff">${badgeText}</text>
          ${lockTagHtml}
          <text class="bj-name-text ${unlocked ? '' : 'is-locked'}" x="${g.labelX}" y="${g.labelY + 4}" text-anchor="middle" font-size="${nameFontSize}">${displayName}</text>
          <text class="bj-count-text ${unlocked ? '' : 'is-locked'}" x="${g.labelX}" y="${g.labelY + (isCompact ? 17 : 20)}" text-anchor="middle" font-size="${subFontSize}">${countText}</text>
        </g>
      </g>
    `);

    if (isSelected) {
      selectedHaloHtml = `
        <g class="bj-selected-overlay" pointer-events="none">
          <polygon class="bj-halo-outer" points="${g.points}" fill="none" stroke="#ffd43b" stroke-width="7.5" stroke-linejoin="round" />
          <polygon class="bj-halo-inner" points="${g.points}" fill="none" stroke="#1a1a1a" stroke-width="3.2" stroke-linejoin="round" stroke-dasharray="9 5" />
        </g>
      `;
    }
  });

  const routeLineHtml = unlockedPts.length >= 2
    ? `<polyline class="bj-unlock-trail" points="${unlockedPts.join(' ')}" fill="none" stroke="#1a1a1a" stroke-width="4.5" stroke-dasharray="8 6" stroke-linecap="round" stroke-linejoin="round" opacity="0.35" pointer-events="none" />
       <polyline class="bj-unlock-trail-top" points="${unlockedPts.join(' ')}" fill="none" stroke="#ffd43b" stroke-width="2.2" stroke-dasharray="8 6" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" pointer-events="none" />`
    : '';

  return `
    <svg class="bj-map-svg" viewBox="${geo.viewBox}" preserveAspectRatio="xMidYMid meet" aria-label="北京市16区漫画地图">
      <defs>
        <pattern id="bj-comic-dots" width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.25" fill="#1a1a1a" opacity="0.09" />
        </pattern>
        <pattern id="bj-locked-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="10" stroke="#495057" stroke-width="2.2" opacity="0.22" />
        </pattern>
      </defs>
      <!-- 美漫风格粗黑整图投影 -->
      <g class="bj-map-shadow" transform="translate(6, 7)" fill="#1a1a1a" opacity="0.88">
        ${shadowPolys.join('')}
      </g>
      <!-- 16个独立可交互行政区 -->
      <g class="bj-districts-layer">
        ${districtGroups.join('')}
      </g>
      <!-- 已解锁区域推进虚线轨迹 -->
      ${routeLineHtml}
      <!-- 当前选中区域顶层高亮边框 -->
      ${selectedHaloHtml}
    </svg>
  `;
}

function renderRoadmapUI() {
  const toggleBtn = document.getElementById('unlock-all-btn');
  toggleBtn.textContent = `全关试玩:${saveData.previewAllLevels ? '开' : '关'}`;
  toggleBtn.classList.toggle('btn-green', saveData.previewAllLevels);
  toggleBtn.classList.toggle('btn-cream', !saveData.previewAllLevels);

  const unlockedRegionsCount = getUnlockedRegionCount(false);
  const summaryEl = document.getElementById('map-unlocked-summary');
  if (summaryEl) {
    summaryEl.textContent = saveData.previewAllLevels
      ? `试玩全开 · 真实 ${unlockedRegionsCount}/${REGIONS.length}区`
      : `已解锁 ${unlockedRegionsCount}/${REGIONS.length}区`;
  }

  // 1. 渲染交互式北京 16 区漫画地图
  const mapStage = document.getElementById('bj-map-stage');
  if (mapStage) {
    mapStage.innerHTML = buildBeijingMapSvg(mapViewRegionIdx);
    mapStage.querySelectorAll('.bj-district').forEach((node) => {
      node.addEventListener('click', () => {
        const idx = parseInt(node.getAttribute('data-region-idx'), 10);
        if (!Number.isNaN(idx)) selectMapRegion(idx, true);
      });
    });
  }

  // 2. 渲染当前选中区域的难度与状态栏
  const region = REGIONS[mapViewRegionIdx] || REGIONS[0];
  const unlocked = isRegionUnlocked(mapViewRegionIdx);
  const clearedCount = getRegionClearedCount(mapViewRegionIdx);
  const totalCount = region.levels.length;
  const cleared = clearedCount >= totalCount;
  const isCurrentActiveMap = saveData.selectedRegionId === region.id;

  const orderPill = document.getElementById('region-order-pill');
  const nameEl = document.getElementById('region-detail-name');
  const statusPill = document.getElementById('region-status-pill');
  const areaSub = document.getElementById('region-area-sub');
  const diffBadge = document.getElementById('region-diff-badge');
  const lockBanner = document.getElementById('region-lock-banner');

  if (orderPill) orderPill.textContent = `难度 ${region.order}/${REGIONS.length}`;
  if (nameEl) nameEl.textContent = region.name;
  if (areaSub) areaSub.textContent = `${region.area} · ${clearedCount}/${totalCount}关`;

  if (diffBadge) {
    const starsStr = '★'.repeat(region.difficultyStars) + '☆'.repeat(5 - region.difficultyStars);
    diffBadge.textContent = `${starsStr} ${region.difficultyLabel}`;
    diffBadge.className = `region-diff-badge diff-lv-${region.difficultyStars}`;
  }

  if (statusPill) {
    statusPill.className = 'region-status-pill';
    if (!unlocked) {
      statusPill.textContent = '🔒 未解锁';
      statusPill.classList.add('locked');
    } else if (cleared) {
      statusPill.textContent = isCurrentActiveMap ? '✓ 已通关 · 当前' : '✓ 已通关';
      statusPill.classList.add('cleared');
    } else if (isCurrentActiveMap) {
      statusPill.textContent = '📍 当前地图';
      statusPill.classList.add('active');
    } else {
      statusPill.textContent = '已解锁';
      statusPill.classList.add('unlocked');
    }
  }

  if (lockBanner) {
    if (!unlocked && mapViewRegionIdx > 0) {
      const prevRegion = REGIONS[mapViewRegionIdx - 1];
      lockBanner.textContent = `🔒 需先通关【${prevRegion.name}】全部${prevRegion.levels.length}关解锁本区（右上角可开全关试玩）`;
      lockBanner.classList.add('show');
    } else {
      lockBanner.textContent = '';
      lockBanner.classList.remove('show');
    }
  }

  // 3. 渲染当前选中区域的关卡列表
  const container = document.getElementById('roadmap-scroll');
  container.innerHTML = '';
  const regionLevels = getLevelsByRegionIndex(mapViewRegionIdx);

  regionLevels.forEach((lv) => {
    const lvUnlocked = isLevelUnlocked(lv.num);
    const stars = saveData.stars[lv.num] || 0;
    const row = document.createElement('div');
    row.className = 'level-row' + (lvUnlocked ? '' : ' locked');
    row.innerHTML = `
      <div class="lvl-num-badge">${region.order}-${lv.stageInRegion}</div>
      <div class="lvl-meta">
        <div class="lvl-name">${lv.title}</div>
        <div class="lvl-sub">拦路：${NPCS[lv.npcId].name} · 跑道 ${lv.length}m · 速 ${lv.speed.toFixed(1)}</div>
      </div>
      <div class="lvl-stars">${lvUnlocked ? ('★'.repeat(stars) + '☆'.repeat(3 - stars)) : '🔒'}</div>
    `;
    row.addEventListener('click', () => {
      audio.unlock();
      if (!lvUnlocked) {
        if (!unlocked && mapViewRegionIdx > 0) {
          showToast(`请先通关【${REGIONS[mapViewRegionIdx - 1].name}】解锁本区`);
        } else {
          showToast('请先通关本区域前一关或开启「全关试玩」');
        }
        return;
      }
      audio.click();
      saveData.selectedRegionId = region.id;
      writeSave();
      launchLevel(lv.num);
    });
    container.appendChild(row);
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
    launchLevel(getQuickPlayLevel());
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

  const menuRegionChip = document.getElementById('menu-region-chip');
  if (menuRegionChip) {
    menuRegionChip.addEventListener('click', () => {
      audio.unlock(); audio.click();
      showRoadmap();
    });
  }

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

  const regionPrevBtn = document.getElementById('region-prev-btn');
  const regionNextBtn = document.getElementById('region-next-btn');
  if (regionPrevBtn) {
    regionPrevBtn.addEventListener('click', () => selectMapRegion(mapViewRegionIdx - 1, true));
  }
  if (regionNextBtn) {
    regionNextBtn.addEventListener('click', () => selectMapRegion(mapViewRegionIdx + 1, true));
  }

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
    launchLevel(Math.min(LEVELS.length, state.level + 1));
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
