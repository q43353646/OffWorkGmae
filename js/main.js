/* ==========================================================================
   渲染主循环与启动入口
   ========================================================================== */
function animate(timeMs) {
  requestAnimationFrame(animate);
  const nowSec = (timeMs || 0) * 0.001;
  const dt = Math.min(0.05, lastTimeMs ? (timeMs - lastTimeMs) * 0.001 : 0.016);
  lastTimeMs = timeMs || 0;

  if (state.phase === 'menu' || state.phase === 'char_select' || state.phase === 'npc_codex') {
    if (showcaseObj) {
      const rotSpeed = state.phase === 'menu' ? 0.55 : 0.95;
      showcaseObj.root.rotation.y = Math.sin(nowSec * rotSpeed) * 0.42;
      if (!showcaseObj.updateAnim || !showcaseObj.updateAnim('idle', dt, nowSec)) {
        showcaseObj.parts.bodyPivot.position.y = Math.abs(Math.sin(nowSec * 3.4)) * 0.06;
        showcaseObj.parts.armL.rotation.x = Math.sin(nowSec * 3.4) * 0.16;
        showcaseObj.parts.armR.rotation.x = -Math.sin(nowSec * 3.4) * 0.16;
      }
    }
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
    if (overtimeBossObj) {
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
    initThree();
    bindInputs();
    showMainMenu();
    requestAnimationFrame(animate);
  } catch (err) {
    console.error('Game init error:', err);
  }
};
