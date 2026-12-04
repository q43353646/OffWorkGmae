/* ==========================================================================
   渲染主循环、新角色头像兜底、沃尔沃操作拦截与启动入口
   ========================================================================== */
function shortestAngleDiff(from, to) {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * 为新增角色“河南少爷”提供自动同目录图片加载（hnsy.png / hnsy.jpg）与手绘漫画兜底头像
 */
function ensureHenanShaoyePortrait() {
  if (typeof portraitMap === 'undefined' || portraitMap.henanshaoye) return;

  // 1. 先绘制一份高清 Q 版少爷漫画兜底头像，确保任何时候不裂图
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // 酷黑金边框波普底
  ctx.fillStyle = '#fff3bf';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#ffd43b';
  for (let x = 16; x < 256; x += 28) {
    for (let y = 16; y < 256; y += 28) {
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 黑西装外套 + 白内搭
  ctx.fillStyle = '#1f242d';
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(52, 184, 152, 86, 36) : ctx.rect(52, 184, 152, 86);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(106, 186);
  ctx.lineTo(150, 186);
  ctx.lineTo(136, 256);
  ctx.lineTo(120, 256);
  ctx.closePath();
  ctx.fill();

  // 头部与酷炫墨镜
  ctx.fillStyle = '#ffe0c2';
  ctx.beginPath();
  ctx.arc(128, 122, 64, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 帅气背头短发
  ctx.fillStyle = '#1d1b1a';
  ctx.beginPath();
  ctx.arc(128, 102, 66, Math.PI * 1.04, Math.PI * 1.96);
  ctx.quadraticCurveTo(180, 62, 128, 52);
  ctx.quadraticCurveTo(78, 60, 62, 102);
  ctx.fill();
  ctx.stroke();

  // 墨镜 + 高光
  ctx.fillStyle = '#111318';
  ctx.fillRect(82, 104, 40, 24);
  ctx.fillRect(134, 104, 40, 24);
  ctx.fillRect(120, 110, 16, 6);
  ctx.fillStyle = '#74c0fc';
  ctx.fillRect(88, 109, 12, 5);
  ctx.fillRect(140, 109, 12, 5);

  // 自信微笑
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 146, 14, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  portraitMap.henanshaoye = canvas.toDataURL('image/png');

  // 2. 自动尝试加载同目录下 hnsy.png / hnsy.jpg，加载成功后实时替换所有头像槽
  const candidates = ['./hnsy.png', './hnsy.jpg', './img/hnsy.png', './images/hnsy.png'];
  let idx = 0;
  const tryLoad = () => {
    if (idx >= candidates.length) return;
    const img = new Image();
    img.onload = () => {
      portraitMap.henanshaoye = candidates[idx];
      document.querySelectorAll('img[data-portrait-id="henanshaoye"]').forEach((el) => {
        el.src = portraitMap.henanshaoye;
      });
    };
    img.onerror = () => {
      idx++;
      tryLoad();
    };
    img.src = candidates[idx];
  };
  tryLoad();
}

/**
 * 拦截全局 performJump：河南少爷驾驶黑色沃尔沃期间无法跳跃
 */
function installVehicleInputGuard() {
  if (typeof window.performJump === 'function' && !window.performJump._volvoGuarded) {
    const origPerformJump = window.performJump;
    const guardedJump = function (...args) {
      if (typeof isVehicleDriving === 'function' && isVehicleDriving()) {
        state.jumpBufferTimer = 0;
        if (state.volvoBlockedTipTimer <= 0) {
          state.volvoBlockedTipTimer = 0.9;
          if (typeof showComicPopup === 'function') showComicPopup('黑色沃尔沃不能起跳！');
        }
        return;
      }
      return origPerformJump.apply(this, args);
    };
    guardedJump._volvoGuarded = true;
    window.performJump = guardedJump;
  }
}

function animateShowcaseActor(actor, animState, dt, nowSec, extra) {
  if (!actor) return;
  if (actor.updateAnim && actor.updateAnim(animState, dt, nowSec, extra)) {
    return;
  }
  const p = actor.parts;
  if (!p) return;
  if (animState === 'walk') {
    const ws = extra && extra.walkScale !== undefined ? extra.walkScale : 1;
    const s = Math.sin(nowSec * 9.0);
    p.bodyPivot.position.y = Math.abs(s) * 0.06 * ws;
    p.bodyPivot.rotation.set(0.04 * ws, 0, -s * 0.04 * ws);
    p.legL.rotation.x = s * 0.52 * ws;
    p.legR.rotation.x = -s * 0.52 * ws;
    p.armL.rotation.x = -s * 0.44 * ws;
    p.armR.rotation.x = s * 0.44 * ws;
  } else {
    p.bodyPivot.position.y = 0;
    p.bodyPivot.rotation.set(0, 0, 0);
    p.legL.rotation.x = 0;
    p.legR.rotation.x = 0;
    p.armL.rotation.x = Math.sin(nowSec * 3.4) * 0.16;
    p.armR.rotation.x = -Math.sin(nowSec * 3.4) * 0.16;
  }
}

function updateShowcasePhase(dt, nowSec) {
  const walkSpeed = 4.2;

  // 1. 离场角色：向左转身 -> 走向左侧直到离开画面
  for (let i = charSwitchState.exiting.length - 1; i >= 0; i--) {
    const item = charSwitchState.exiting[i];
    const actor = item.actor;
    if (!actor || !actor.root || !actor.root.parent) {
      charSwitchState.exiting.splice(i, 1);
      continue;
    }
    item.timer += dt;
    const diffYaw = shortestAngleDiff(actor.root.rotation.y, -Math.PI / 2);
    actor.root.rotation.y += diffYaw * Math.min(1, dt * 15);

    if (item.phase === 'turn') {
      animateShowcaseActor(actor, 'walk', dt, nowSec, { walkScale: 0.45 });
      if (Math.abs(diffYaw) < 0.35 || item.timer >= 0.16) {
        item.phase = 'walk';
      }
    } else {
      actor.root.position.x -= walkSpeed * dt;
      animateShowcaseActor(actor, 'walk', dt, nowSec, { walkScale: 1.0 });
      if (actor.root.position.x <= -item.offscreenX) {
        actor.root.parent.remove(actor.root);
        charSwitchState.exiting.splice(i, 1);
      }
    }
  }

  // 2. 进场角色：从右侧画面外走进中间 -> 转身面向镜头进入专属待机
  if (state.phase === 'char_select' && charSwitchState.entering) {
    setCharRotateBadgeVisible(false);
    const ent = charSwitchState.entering;
    const actor = ent.actor;
    if (!actor || !actor.root || !actor.root.parent) {
      charSwitchState.entering = null;
    } else if (ent.phase === 'wait') {
      ent.waited += dt;
      actor.root.rotation.y = -Math.PI / 2;
      animateShowcaseActor(actor, 'walk', dt, nowSec, { walkScale: 0.6 });
      const centerBusy = charSwitchState.exiting.some(
        (e) => e.actor && e.actor.root && e.actor.root.position.x > -0.65
      );
      if (ent.waited >= ent.delay && (!centerBusy || ent.waited >= ent.maxWait)) {
        ent.phase = 'walk';
      }
    } else if (ent.phase === 'walk') {
      const x = actor.root.position.x;
      const stepSpeed = x < 0.55 ? Math.max(1.35, x * 5.8) : walkSpeed;
      const nextX = Math.max(0, x - stepSpeed * dt);
      actor.root.position.x = nextX;

      const walkScale = nextX < 0.42 ? Math.max(0.2, nextX / 0.42) : 1.0;
      if (nextX < 0.38) {
        actor.root.rotation.y += (0 - actor.root.rotation.y) * Math.min(1, dt * 10);
      } else {
        actor.root.rotation.y = -Math.PI / 2;
      }
      animateShowcaseActor(actor, 'walk', dt, nowSec, { walkScale });

      if (nextX <= 0.015) {
        actor.root.position.x = 0;
        ent.phase = 'turn';
      }
    } else if (ent.phase === 'turn') {
      actor.root.rotation.y += (0 - actor.root.rotation.y) * Math.min(1, dt * 13);
      animateShowcaseActor(actor, 'idle', dt, nowSec);
      if (Math.abs(actor.root.rotation.y) < 0.025) {
        actor.root.rotation.y = 0;
        charSwitchState.entering = null;
        charSwitchState.idleElapsed = 0;
        resetShowcaseDrag();
      }
    }
    return;
  }

  // 3. 正常展示待机状态：不自动旋转与上下抖动，仅播放专属待机动作并响应手动 360° 横向旋转
  if (state.phase === 'char_select') {
    setCharRotateBadgeVisible(charSwitchState.exiting.length === 0 && !!showcaseObj);
  }
  if (showcaseObj) {
    if (!showcaseDrag.active && Math.abs(showcaseDrag.vel) > 0.0001) {
      showcaseDrag.yaw += showcaseDrag.vel * dt;
      showcaseDrag.vel *= Math.exp(-7.5 * dt);
      if (Math.abs(showcaseDrag.vel) < 0.005) showcaseDrag.vel = 0;
    }
    showcaseObj.root.rotation.y += (showcaseDrag.yaw - showcaseObj.root.rotation.y) * Math.min(1, dt * 18);
    animateShowcaseActor(showcaseObj, 'idle', dt, nowSec);
  }
}

function animate(timeMs) {
  requestAnimationFrame(animate);
  const nowSec = (timeMs || 0) * 0.001;
  const dt = Math.min(0.05, lastTimeMs ? (timeMs - lastTimeMs) * 0.001 : 0.016);
  lastTimeMs = timeMs || 0;

  if (state.phase === 'menu' || state.phase === 'char_select' || state.phase === 'npc_codex') {
    updateShowcasePhase(dt, nowSec);
  } else if (state.phase === 'cutscene') {
    updateCutscene(dt, nowSec);
  } else if (state.phase === 'camera_transition') {
    updateCameraTransition(dt);
  } else if (state.phase === 'running') {
    updateRunning(dt, nowSec);
  } else if (state.phase === 'victory') {
    if (stageSunburst) stageSunburst.rotation.z += dt * 0.9;
    if (stageVictoryChar && (!stageVictoryChar.updateAnim || !stageVictoryChar.updateAnim('victory', dt, nowSec))) {
      stageVictoryChar.parts.bodyPivot.position.y = Math.abs(Math.sin(nowSec * 7.5)) * 0.24;
      stageVictoryChar.parts.armL.rotation.set(-2.3, 0, -0.35 + Math.sin(nowSec * 9) * 0.2);
      stageVictoryChar.parts.armR.rotation.set(-2.3, 0, 0.35 - Math.sin(nowSec * 9) * 0.2);
    }
  } else if (state.phase === 'overtime_fail') {
    if (overtimeBossObj && (!overtimeBossObj.updateAnim || !overtimeBossObj.updateAnim('npc_scold', dt, nowSec))) {
      overtimeBossObj.parts.armR.rotation.x = -0.9 + Math.sin(nowSec * 10) * 0.3;
    }
    if (overtimePlayerObj && (!overtimePlayerObj.updateAnim || !overtimePlayerObj.updateAnim('fail', dt, nowSec))) {
      overtimePlayerObj.parts.headGroup.rotation.z = Math.sin(nowSec * 6) * 0.12;
    }
  }

  renderer.render(scene, camera);
}

window.addEventListener('pagehide', flushActiveRunProgress);
window.addEventListener('beforeunload', flushActiveRunProgress);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushActiveRunProgress();
});

window.onload = function () {
  try {
    loadSave();
    initAllPortraits();
    ensureHenanShaoyePortrait();
    initThree();
    bindInputs();
    installVehicleInputGuard();
    showMainMenu();
    requestAnimationFrame(animate);
  } catch (err) {
    console.error('Game init error:', err);
  }
};