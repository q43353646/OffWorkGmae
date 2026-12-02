/* ==========================================================================
   角色 2D 头像系统：直接读取本地图片（兼容 .png / .jpg）+ 高清手绘风 Canvas 兜底
   ========================================================================== */
const LOCAL_IMG_FILES = {
  xiaohe: ['./images/xh.png', './images/xh.jpg'],
  yangyu: ['./images/yy.png', './images/yy.jpg'],
  xiaojiao: ['./images/xj.png', './images/xj.jpg'],
  xinyue: ['./images/xy.png', './images/xy.jpg'],
  wenwen: ['./images/ww.png', './images/ww.jpg'],
  najie: ['./images/nj.png', './images/nj.jpg'],
  jingjie: ['./images/jj.png', './images/jj.jpg'],
  feizhuren: ['./images/fzr.png', './images/fzr.jpg']
};

const portraitMap = {};

function smartCropToPortraitDataUrl(img, id) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const bgColors = {
    xiaohe: '#d3f9d8', yangyu: '#d0ebff', xiaojiao: '#e9ecef', xinyue: '#ffe3e3',
    wenwen: '#fff3bf', jingjie: '#e9ecef', najie: '#fff0f6', feizhuren: '#dbe4ff'
  };
  ctx.fillStyle = bgColors[id] || '#fff9db';
  ctx.fillRect(0, 0, 512, 512);

  const ratio = img.width / img.height;
  if (ratio > 1.25) {
    const sw = Math.floor(img.width * 0.39);
    const sh = img.height;
    const scale = Math.min(512 / sw, 512 / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(img, 0, 0, sw, sh, (512 - dw) / 2, (512 - dh) / 2, dw, dh);
  } else {
    const size = Math.min(img.width, img.height);
    const sx = (img.width - size) / 2;
    const sy = (img.height - size) / 2;
    ctx.drawImage(img, sx, sy, size, size, 0, 0, 512, 512);
  }

  try {
    const imgData = ctx.getImageData(0, 0, 512, 512);
    const d = imgData.data;
    const isBlack = (idx) => d[idx] < 14 && d[idx + 1] < 14 && d[idx + 2] < 14;
    if (isBlack(0) && isBlack(511 * 4)) {
      const visited = new Uint8Array(512 * 512);
      const stack = [0, 511, 511 * 512, 511 * 512 + 511];
      while (stack.length) {
        const p = stack.pop();
        if (visited[p]) continue;
        visited[p] = 1;
        const i = p * 4;
        if (!isBlack(i)) continue;
        d[i] = 255; d[i + 1] = 243; d[i + 2] = 191; d[i + 3] = 255;
        const x = p % 512, y = (p / 512) | 0;
        if (x > 0) stack.push(p - 1);
        if (x < 511) stack.push(p + 1);
        if (y > 0) stack.push(p - 512);
        if (y < 511) stack.push(p + 512);
      }
      ctx.putImageData(imgData, 0, 0);
    }
  } catch (e) {}

  return c.toDataURL('image/png');
}

function refreshAllPortraitImages(id) {
  const src = portraitMap[id];
  if (!src) return;
  document.querySelectorAll(`img[data-portrait-id="${id}"]`).forEach((el) => {
    el.src = src;
  });
}

function loadLocalDirectoryPortraits() {
  Object.keys(LOCAL_IMG_FILES).forEach((id) => {
    const candidates = LOCAL_IMG_FILES[id];
    let idx = 0;
    const tryNext = () => {
      if (idx >= candidates.length) return;
      const fileUrl = candidates[idx++];
      const img = new Image();
      img.onload = () => {
        try {
          portraitMap[id] = smartCropToPortraitDataUrl(img, id);
        } catch (e) {
          portraitMap[id] = fileUrl;
        }
        refreshAllPortraitImages(id);
      };
      img.onerror = tryNext;
      img.src = fileUrl;
    };
    tryNext();
  });
}

function generateHighResPortrait(id) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const INK = '#2B1810';

  const bgMap = {
    xiaohe: '#d3f9d8', yangyu: '#d0ebff', xiaojiao: '#e9ecef', xinyue: '#ffe3e3',
    wenwen: '#fff3bf', jingjie: '#e9ecef', najie: '#fff0f6', feizhuren: '#dbe4ff'
  };
  ctx.fillStyle = bgMap[id] || '#fff9db';
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = 'rgba(43,24,16,0.06)';
  for (let y = 14; y < 512; y += 22) {
    for (let x = 14; x < 512; x += 22) {
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1) 后发层
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  if (id === 'najie') {
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath();
    ctx.moveTo(118, 220);
    ctx.bezierCurveTo(75, 290, 95, 390, 82, 470);
    ctx.lineTo(430, 470);
    ctx.bezierCurveTo(417, 390, 437, 290, 394, 220);
    ctx.arc(256, 200, 148, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (id === 'jingjie') {
    ctx.fillStyle = '#211e26';
    ctx.beginPath();
    ctx.ellipse(256, 228, 154, 150, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  } else if (id === 'yangyu') {
    ctx.fillStyle = '#1f1c24';
    [-1, 1].forEach((s) => {
      ctx.beginPath();
      ctx.ellipse(256 + s * 64, 82, 34, 62, s * 0.35, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e03131';
      ctx.fillRect(256 + s * 54 - 16, 118, 32, 16);
      ctx.strokeRect(256 + s * 54 - 16, 118, 32, 16);
      ctx.fillStyle = '#1f1c24';
    });
    ctx.fillStyle = '#fcc2d7';
    ctx.fillRect(100, 220, 16, 240); ctx.strokeRect(100, 220, 16, 240);
    ctx.fillRect(396, 220, 16, 240); ctx.strokeRect(396, 220, 16, 240);
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath(); ctx.arc(256, 215, 138, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (id === 'xinyue') {
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath(); ctx.ellipse(256, 98, 72, 52, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(114, 150, 284, 300, 110); ctx.fill(); ctx.stroke();
  } else if (id === 'wenwen') {
    ctx.fillStyle = '#fcc2d7';
    ctx.beginPath(); ctx.ellipse(200, 88, 62, 40, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath(); ctx.ellipse(256, 118, 86, 56, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(256, 224, 144, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (id === 'xiaohe') {
    ctx.fillStyle = '#4e2e1e';
    ctx.beginPath(); ctx.arc(256, 200, 145, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = '#211e26';
    ctx.beginPath(); ctx.arc(256, 204, 142, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // 2) 脖子与服饰肩部
  ctx.fillStyle = '#ffdcc4';
  ctx.fillRect(228, 344, 56, 48);
  ctx.strokeRect(228, 344, 56, 48);

  if (id === 'xiaohe') {
    ctx.fillStyle = '#2f7d57';
    ctx.beginPath(); ctx.arc(256, 530, 180, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(208, 376); ctx.lineTo(304, 376); ctx.lineTo(294, 512); ctx.lineTo(218, 512); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#389166';
    ctx.beginPath(); ctx.moveTo(208, 376); ctx.lineTo(168, 422); ctx.lineTo(218, 466); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(304, 376); ctx.lineTo(344, 422); ctx.lineTo(294, 466); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (id === 'yangyu') {
    ctx.fillStyle = '#5aa9e6';
    ctx.beginPath(); ctx.arc(256, 535, 180, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f5e8c7';
    ctx.fillRect(190, 425, 132, 95); ctx.strokeRect(190, 425, 132, 95);
    ctx.fillStyle = '#e03131';
    ctx.fillRect(184, 412, 144, 24); ctx.strokeRect(184, 412, 144, 24);
  } else if (id === 'xiaojiao') {
    ctx.fillStyle = '#dcd6c8';
    ctx.beginPath(); ctx.arc(256, 530, 180, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(212, 378, 88, 136); ctx.strokeRect(212, 378, 88, 136);
    ctx.fillStyle = '#868e96';
    ctx.fillRect(326, 444, 24, 18); ctx.strokeRect(326, 444, 24, 18);
  } else if (id === 'xinyue') {
    ctx.fillStyle = '#c93b2b';
    ctx.beginPath(); ctx.arc(256, 535, 185, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff9eb';
    ctx.beginPath(); ctx.arc(256, 495, 142, Math.PI * 1.05, Math.PI * 1.95); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#d9b99b'; ctx.lineWidth = 4;
    for (let gx = 150; gx <= 360; gx += 26) {
      ctx.beginPath(); ctx.moveTo(gx, 386); ctx.lineTo(gx - 24, 495); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx, 386); ctx.lineTo(gx + 24, 495); ctx.stroke();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 10;
  } else if (id === 'wenwen') {
    ctx.fillStyle = '#2b6cb0';
    ctx.beginPath(); ctx.arc(256, 535, 185, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#d95338';
    ctx.fillRect(194, 420, 124, 96); ctx.strokeRect(194, 420, 124, 96);
    ctx.fillStyle = '#fff9db';
    ctx.fillRect(194, 412, 124, 20); ctx.strokeRect(194, 412, 124, 20);
  } else if (id === 'jingjie') {
    ctx.fillStyle = '#2f3136';
    ctx.beginPath(); ctx.arc(256, 530, 180, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#364fc7'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.moveTo(212, 378); ctx.lineTo(256, 476); ctx.lineTo(300, 378); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 10;
  } else if (id === 'najie') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(256, 530, 180, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#212529';
    ctx.beginPath(); ctx.moveTo(214, 376); ctx.lineTo(298, 376); ctx.lineTo(286, 512); ctx.lineTo(226, 512); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e03131'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.moveTo(216, 378); ctx.lineTo(256, 480); ctx.lineTo(296, 378); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 10;
  } else if (id === 'feizhuren') {
    ctx.fillStyle = '#23334c';
    ctx.beginPath(); ctx.arc(256, 530, 180, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b8d4eb';
    ctx.beginPath(); ctx.moveTo(214, 376); ctx.lineTo(298, 376); ctx.lineTo(256, 470); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6c859e';
    ctx.beginPath(); ctx.moveTo(240, 396); ctx.lineTo(272, 396); ctx.lineTo(266, 512); ctx.lineTo(246, 512); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // 3) 左右小圆耳 + 耳饰
  ctx.fillStyle = '#ffe2ce';
  ctx.beginPath(); ctx.arc(124, 272, 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(388, 272, 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  if (id === 'jingjie') {
    ctx.fillStyle = '#dee2e6';
    ctx.fillRect(114, 294, 14, 28); ctx.strokeRect(114, 294, 14, 28);
    ctx.fillRect(384, 294, 14, 28); ctx.strokeRect(384, 294, 14, 28);
  } else if (id === 'najie') {
    ctx.fillStyle = '#dee2e6';
    [118, 394].forEach((ex) => {
      ctx.beginPath(); ctx.moveTo(ex, 292); ctx.lineTo(ex - 14, 318); ctx.lineTo(ex, 344); ctx.lineTo(ex + 14, 318); ctx.closePath(); ctx.fill(); ctx.stroke();
    });
  } else if (id === 'xinyue' || id === 'yangyu') {
    ctx.fillStyle = '#fcc419';
    ctx.beginPath(); ctx.arc(120, 312, 10, 0, Math.PI * 2); ctx.arc(392, 312, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // 4) 圆润 Q 版脸蛋
  ctx.fillStyle = '#ffe2ce';
  ctx.beginPath();
  ctx.ellipse(256, 258, 128, 114, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  // 5) 前发刘海与头饰
  if (id === 'xiaohe') {
    ctx.fillStyle = '#4e2e1e';
    ctx.beginPath(); ctx.arc(256, 206, 132, Math.PI * 1.05, Math.PI * 1.95); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3b3e42';
    ctx.beginPath(); ctx.roundRect(116, 118, 280, 62, 28); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(336, 138, 16, 16); ctx.fillRect(356, 144, 16, 16);
  } else if (id === 'xiaojiao') {
    ctx.fillStyle = '#211e26';
    ctx.beginPath();
    ctx.moveTo(126, 212);
    ctx.lineTo(156, 178); ctx.lineTo(186, 214); ctx.lineTo(222, 174);
    ctx.lineTo(256, 212); ctx.lineTo(292, 176); ctx.lineTo(328, 212);
    ctx.lineTo(356, 180); ctx.lineTo(386, 212);
    ctx.arc(256, 200, 134, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (id === 'yangyu') {
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath(); ctx.arc(256, 202, 130, Math.PI * 1.08, Math.PI * 1.92); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#74c0fc';
    ctx.beginPath(); ctx.arc(136, 146, 30, 0, Math.PI * 2); ctx.arc(376, 146, 30, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b197fc';
    ctx.beginPath(); ctx.arc(114, 176, 24, 0, Math.PI * 2); ctx.arc(398, 176, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (id === 'xinyue') {
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath(); ctx.arc(256, 204, 130, Math.PI * 1.08, Math.PI * 1.92); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#66d9e8';
    ctx.beginPath(); ctx.moveTo(186, 128); ctx.lineTo(256, 68); ctx.lineTo(326, 128); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e03131';
    ctx.beginPath(); ctx.arc(256, 108, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(164, 166, 9, 0, Math.PI * 2); ctx.arc(348, 166, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (id === 'wenwen') {
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath(); ctx.arc(256, 204, 130, Math.PI * 1.08, Math.PI * 1.92); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffa94d';
    ctx.beginPath(); ctx.arc(178, 132, 46, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff922b';
    ctx.beginPath(); ctx.arc(178, 132, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#faa2c1';
    ctx.beginPath(); ctx.arc(286, 114, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (id === 'jingjie') {
    ctx.fillStyle = '#211e26';
    ctx.beginPath();
    ctx.moveTo(124, 240); ctx.quadraticCurveTo(160, 148, 256, 164);
    ctx.quadraticCurveTo(352, 148, 388, 240);
    ctx.arc(256, 208, 136, 0.24, Math.PI - 0.24, true);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(198, 168, 34, Math.PI * 1.15, Math.PI * 1.65); ctx.stroke();
    ctx.beginPath(); ctx.arc(314, 168, 34, Math.PI * 1.35, Math.PI * 1.85); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 10;
  } else if (id === 'najie') {
    ctx.fillStyle = '#1f1c24';
    ctx.beginPath();
    ctx.moveTo(124, 232); ctx.quadraticCurveTo(176, 148, 256, 164);
    ctx.quadraticCurveTo(336, 148, 388, 232);
    ctx.arc(256, 204, 136, 0.2, Math.PI - 0.2, true);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (id === 'feizhuren') {
    ctx.fillStyle = '#211e26';
    ctx.beginPath();
    ctx.moveTo(126, 212); ctx.quadraticCurveTo(220, 148, 386, 204);
    ctx.arc(256, 198, 134, 0.05, Math.PI - 0.08, true);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // 6) 五官
  const isFemale = ['yangyu', 'xinyue', 'wenwen', 'jingjie', 'najie'].includes(id);

  ctx.strokeStyle = INK; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(172, 224); ctx.quadraticCurveTo(202, 212, 228, 224); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(284, 224); ctx.quadraticCurveTo(310, 212, 340, 224); ctx.stroke();

  [[202, 266], [310, 266]].forEach(([ex, ey]) => {
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(ex, ey, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b3e26';
    ctx.beginPath(); ctx.arc(ex, ey + 6, 14, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex - 8, ey - 8, 8.5, 0, Math.PI * 2); ctx.arc(ex + 9, ey + 7, 4, 0, Math.PI * 2); ctx.fill();
    if (isFemale) {
      ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(ex - 24, ey - 5); ctx.lineTo(ex - 32, ey - 14);
      ctx.moveTo(ex + 24, ey - 5); ctx.lineTo(ex + 32, ey - 14);
      ctx.stroke();
    }
  });

  if (id === 'feizhuren') {
    ctx.strokeStyle = INK; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.roundRect(158, 234, 86, 62, 12); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(268, 234, 86, 62, 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(244, 262); ctx.lineTo(268, 262); ctx.stroke();
  }

  if (id === 'yangyu' || id === 'wenwen') {
    ctx.fillStyle = '#e03131';
    ctx.beginPath();
    ctx.ellipse(256, 198, 5, 10, 0, 0, Math.PI * 2);
    ctx.ellipse(244, 206, 8, 4.5, -0.4, 0, Math.PI * 2);
    ctx.ellipse(268, 206, 8, 4.5, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(255, 138, 138, 0.56)';
  ctx.beginPath(); ctx.ellipse(158, 298, 24, 14, 0, 0, Math.PI * 2); ctx.ellipse(354, 298, 24, 14, 0, 0, Math.PI * 2); ctx.fill();

  ctx.strokeStyle = INK; ctx.lineWidth = 7;
  if (id === 'wenwen' || id === 'jingjie') {
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath(); ctx.arc(256, 306, 20, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(256, 304, 18, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }

  if (id === 'yangyu') {
    ctx.fillStyle = '#5c3c24';
    ctx.beginPath(); ctx.moveTo(318, 412); ctx.lineTo(372, 412); ctx.lineTo(364, 488); ctx.lineTo(326, 488); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(341, 358, 9, 54); ctx.strokeRect(341, 358, 9, 54);
  }

  return c.toDataURL('image/png');
}

function initAllPortraits() {
  const allIds = ['xiaohe', 'yangyu', 'xiaojiao', 'xinyue', 'wenwen', 'jingjie', 'najie', 'feizhuren'];
  allIds.forEach((id) => {
    portraitMap[id] = generateHighResPortrait(id);
  });
  loadLocalDirectoryPortraits();
}
