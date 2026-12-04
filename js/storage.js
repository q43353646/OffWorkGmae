/* ==========================================================================
   存档、北京16区解锁判定与提示系统
   ========================================================================== */
const STORAGE_KEY = 'offwork_parkour_save_v5';
const STORAGE_COOKIE_KEY = 'offwork_parkour_save_v5_ck';

const saveData = {
  selectedChar: 'xiaohe',
  selectedRegionId: 'fengtai',
  unlockedLevel: 1,
  unlockedChapter: 0,
  lastPlayedLevel: 1,
  lastPlayedChapter: 0,
  stars: {},
  totalCoins: 0,
  bestEndlessScore: 0,
  bestEndlessDist: 0,
  previewAllLevels: false,
  updatedAt: 0
};

/* --- 区域与关卡查询 / 解锁辅助函数 --- */
function getRegionByIndex(regionIdx) {
  if (typeof REGIONS === 'undefined' || !REGIONS.length) return null;
  const idx = Math.max(0, Math.min(REGIONS.length - 1, regionIdx | 0));
  return REGIONS[idx];
}

function getRegionIndexById(regionId) {
  if (typeof REGIONS === 'undefined' || !REGIONS.length) return 0;
  const idx = REGIONS.findIndex((r) => r.id === regionId);
  return idx >= 0 ? idx : 0;
}

function getLevelsByRegionIndex(regionIdx) {
  return LEVELS.filter((lv) => lv.regionIndex === regionIdx);
}

function getRegionClearedCount(regionIdx) {
  const list = getLevelsByRegionIndex(regionIdx);
  let cleared = 0;
  for (let i = 0; i < list.length; i++) {
    if ((saveData.stars[list[i].num] || 0) >= 1) cleared++;
  }
  return cleared;
}

function getRegionStarCount(regionIdx) {
  const list = getLevelsByRegionIndex(regionIdx);
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    total += saveData.stars[list[i].num] || 0;
  }
  return total;
}

function isRegionCleared(regionIdx) {
  const list = getLevelsByRegionIndex(regionIdx);
  if (!list.length) return false;
  return getRegionClearedCount(regionIdx) >= list.length;
}

/**
 * 区域解锁规则：第 1 个区域（丰台区）默认解锁；其余区域必须在上一个区域全部通关后解锁
 * @param {number} regionIdx 0 ~ 15
 * @param {boolean} [ignorePreview=false] 是否忽略「全关试玩」开关
 */
function isRegionUnlocked(regionIdx, ignorePreview = false) {
  if (regionIdx <= 0) return true;
  if (!ignorePreview && saveData.previewAllLevels) return true;
  return isRegionCleared(regionIdx - 1);
}

/**
 * 单关解锁规则：所属区域必须先解锁；区域内第 1 关直接可玩，后续关卡需通关本区前一关
 */
function isLevelUnlocked(lvlNum, ignorePreview = false) {
  if (!ignorePreview && saveData.previewAllLevels) return true;
  const lv = LEVELS[lvlNum - 1];
  if (!lv) return false;
  if (!isRegionUnlocked(lv.regionIndex, ignorePreview)) return false;
  if (lv.stageInRegion <= 1) return true;
  return (saveData.stars[lvlNum - 1] || 0) >= 1;
}

function getHighestUnlockedRegionIndex(ignorePreview = false) {
  if (typeof REGIONS === 'undefined' || !REGIONS.length) return 0;
  let maxIdx = 0;
  for (let i = 0; i < REGIONS.length; i++) {
    if (isRegionUnlocked(i, ignorePreview)) maxIdx = i;
  }
  return maxIdx;
}

function getUnlockedRegionCount(ignorePreview = false) {
  if (typeof REGIONS === 'undefined' || !REGIONS.length) return 1;
  let count = 0;
  for (let i = 0; i < REGIONS.length; i++) {
    if (isRegionUnlocked(i, ignorePreview)) count++;
  }
  return count;
}

/**
 * 获取指定区域内下一关可玩关卡（优先未通关的第一关；全通则返回该区第 1 关）
 */
function getNextPlayableLevelInRegion(regionIdx) {
  const list = getLevelsByRegionIndex(regionIdx);
  if (!list.length) return 1;
  for (let i = 0; i < list.length; i++) {
    const lv = list[i];
    if ((saveData.stars[lv.num] || 0) < 1 && isLevelUnlocked(lv.num)) {
      return lv.num;
    }
  }
  return list[0].num;
}

function getQuickPlayLevel() {
  const selIdx = getRegionIndexById(saveData.selectedRegionId);
  if (isRegionUnlocked(selIdx)) {
    return getNextPlayableLevelInRegion(selIdx);
  }
  const hiIdx = getHighestUnlockedRegionIndex(false);
  return getNextPlayableLevelInRegion(hiIdx);
}

function computeTrueUnlockedLevel() {
  let maxUnlocked = 1;
  for (let i = 0; i < LEVELS.length; i++) {
    if (isLevelUnlocked(LEVELS[i].num, true)) {
      maxUnlocked = LEVELS[i].num;
    }
  }
  return maxUnlocked;
}

function readCookieSave() {
  try {
    const prefix = STORAGE_COOKIE_KEY + '=';
    const parts = document.cookie ? document.cookie.split(';') : [];
    for (let i = 0; i < parts.length; i++) {
      const item = parts[i].trim();
      if (item.indexOf(prefix) === 0) {
        return decodeURIComponent(item.slice(prefix.length));
      }
    }
  } catch (e) {}
  return null;
}

function writeCookieSave(payload) {
  try {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      document.cookie = `${STORAGE_COOKIE_KEY}=${encodeURIComponent(payload)}; max-age=31536000; path=/; SameSite=Lax`;
    }
  } catch (e) {}
}

function normalizeSaveData(parsed) {
  if (!parsed || typeof parsed !== 'object') return;
  if (CHARACTERS.some((c) => c.id === parsed.selectedChar)) {
    saveData.selectedChar = parsed.selectedChar;
  }

  const cleanStars = {};
  if (parsed.stars && typeof parsed.stars === 'object') {
    Object.keys(parsed.stars).forEach((k) => {
      const lvlNum = parseInt(k, 10);
      const starVal = parseInt(parsed.stars[k], 10);
      if (lvlNum >= 1 && lvlNum <= LEVELS.length && starVal >= 1) {
        cleanStars[lvlNum] = Math.min(3, starVal);
      }
    });
  }
  saveData.stars = cleanStars;

  // 严格按区域通关链重算真实解锁进度（兼容旧存档平滑迁移）
  saveData.unlockedLevel = computeTrueUnlockedLevel();
  saveData.unlockedChapter = getHighestUnlockedRegionIndex(true);

  if (typeof REGIONS !== 'undefined' && REGIONS.some((r) => r.id === parsed.selectedRegionId)) {
    const rIdx = getRegionIndexById(parsed.selectedRegionId);
    saveData.selectedRegionId = isRegionUnlocked(rIdx, true)
      ? parsed.selectedRegionId
      : REGIONS[saveData.unlockedChapter].id;
  } else if (typeof REGIONS !== 'undefined' && REGIONS.length) {
    saveData.selectedRegionId = REGIONS[saveData.unlockedChapter].id;
  }

  const parsedLastLevel = parseInt(parsed.lastPlayedLevel, 10);
  saveData.lastPlayedLevel = Number.isFinite(parsedLastLevel)
    ? Math.max(1, Math.min(LEVELS.length, parsedLastLevel))
    : saveData.unlockedLevel;

  const lastLv = LEVELS[saveData.lastPlayedLevel - 1];
  saveData.lastPlayedChapter = lastLv ? lastLv.regionIndex : saveData.unlockedChapter;

  const parsedCoins = parseInt(parsed.totalCoins, 10);
  saveData.totalCoins = Number.isFinite(parsedCoins) && parsedCoins >= 0 ? parsedCoins : 0;

  const parsedBestScore = parseInt(parsed.bestEndlessScore, 10);
  saveData.bestEndlessScore = Number.isFinite(parsedBestScore) && parsedBestScore >= 0 ? parsedBestScore : 0;

  const parsedBestDist = parseInt(parsed.bestEndlessDist, 10);
  saveData.bestEndlessDist = Number.isFinite(parsedBestDist) && parsedBestDist >= 0 ? parsedBestDist : 0;

  saveData.previewAllLevels = Boolean(parsed.previewAllLevels);
  saveData.updatedAt = Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0;
}

function loadSave() {
  let raw = null;
  let fromFallback = false;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (e) {}
  if (!raw) {
    raw = readCookieSave();
    fromFallback = Boolean(raw);
  }
  if (!raw) return;
  try {
    normalizeSaveData(JSON.parse(raw));
    if (fromFallback) writeSave();
  } catch (e) {}
}

function writeSave() {
  saveData.unlockedLevel = computeTrueUnlockedLevel();
  saveData.unlockedChapter = getHighestUnlockedRegionIndex(true);
  saveData.updatedAt = Date.now();
  const payload = JSON.stringify(saveData);
  try { localStorage.setItem(STORAGE_KEY, payload); } catch (e) {}
  writeCookieSave(payload);
}

function flushActiveRunProgress() {
  if (typeof state !== 'undefined' && state.mode === 'endless' && (state.phase === 'running' || state.phase === 'paused')) {
    if (state.score > saveData.bestEndlessScore) saveData.bestEndlessScore = state.score;
    if (Math.floor(state.distance) > saveData.bestEndlessDist) {
      saveData.bestEndlessDist = Math.floor(state.distance);
    }
  }
  writeSave();
}

function showToast(msg) {
  const el = document.getElementById('toast-msg');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2100);
}
