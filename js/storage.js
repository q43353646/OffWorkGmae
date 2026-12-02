/* ==========================================================================
   存档与提示系统
   ========================================================================== */
const STORAGE_KEY = 'offwork_parkour_save_v5';
const STORAGE_COOKIE_KEY = 'offwork_parkour_save_v5_ck';

const saveData = {
  selectedChar: 'xiaohe',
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
  let maxClearedLevel = 0;
  if (parsed.stars && typeof parsed.stars === 'object') {
    Object.keys(parsed.stars).forEach((k) => {
      const lvlNum = parseInt(k, 10);
      const starVal = parseInt(parsed.stars[k], 10);
      if (lvlNum >= 1 && lvlNum <= LEVELS.length && starVal >= 1) {
        cleanStars[lvlNum] = Math.min(3, starVal);
        if (lvlNum > maxClearedLevel) maxClearedLevel = lvlNum;
      }
    });
  }
  saveData.stars = cleanStars;

  const parsedUnlocked = parseInt(parsed.unlockedLevel, 10);
  const minUnlockedFromStars = Math.min(LEVELS.length, maxClearedLevel + 1);
  saveData.unlockedLevel = Math.max(
    1,
    Math.min(LEVELS.length, Math.max(Number.isFinite(parsedUnlocked) ? parsedUnlocked : 1, minUnlockedFromStars))
  );

  const chapterFromLevel = Math.floor((saveData.unlockedLevel - 1) / 6);
  const parsedUnlockedChapter = parseInt(parsed.unlockedChapter, 10);
  saveData.unlockedChapter = Math.max(
    0,
    Math.min(CHAPTER_THEMES.length - 1, Math.max(Number.isFinite(parsedUnlockedChapter) ? parsedUnlockedChapter : 0, chapterFromLevel))
  );

  const parsedLastLevel = parseInt(parsed.lastPlayedLevel, 10);
  saveData.lastPlayedLevel = Number.isFinite(parsedLastLevel)
    ? Math.max(1, Math.min(LEVELS.length, parsedLastLevel))
    : saveData.unlockedLevel;

  const parsedLastChapter = parseInt(parsed.lastPlayedChapter, 10);
  saveData.lastPlayedChapter = Number.isFinite(parsedLastChapter)
    ? Math.max(0, Math.min(CHAPTER_THEMES.length - 1, parsedLastChapter))
    : Math.floor((saveData.lastPlayedLevel - 1) / 6);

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
  saveData.unlockedChapter = Math.max(
    saveData.unlockedChapter || 0,
    Math.floor((saveData.unlockedLevel - 1) / 6)
  );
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
