/* ==========================================================================
   核心配置数据：6位打工人、3位拦路BOSS、6大章节主题与36关路线数据
   ========================================================================== */

// 技能发动弹出文字默认停留时长配置（总计约 1.9 秒，较原 2.9 秒降低 1 秒）
const SKILL_BANNER_CONFIG = {
  extraDuration: 0.5,    // 在基础 1.4s 上增加 0.5s，总显示时长 1.9s
  defaultDuration: 1.9   // 技能弹窗总停留时长
};

// 追击者距离格数配置（默认 3 格容错，河南少爷技能最高可扩至 5 格）
const CHASE_DISTANCE_CONFIG = {
  defaultGap: 3,         // 开局默认与追击者的距离格数（碰撞 3 次被追上）
  maxGap: 5              // 河南少爷【上车跑路】可突破的最高距离格数上限
};

const CHARACTERS = [
  {
    id: 'xiaohe',
    name: '小贺',
    skillName: '拒绝加班',
    mechTag: '短时极速无敌 + 推飞障碍',
    desc: '【拒绝加班】准点下班捍卫者！短时间大幅提速并进入无敌冲刺，触碰障碍时把障碍推向两侧。',
    duration: 3.8,
    shout: '拒绝加班！都别挡路！',
    modelPath: './final/player/xiaohe.glb',
    portraitFile: 'xh.png',
    skillConfig: {
      speedMult: 1.55,
      grantSmashScore: false,       // 取消撞飞加分
      smashScore: 0,
      enableSingleHandPush: true,   // 开启随机左右手单手推开动作
      pushAnimDuration: 0.36
    }
  },
  {
    id: 'yangyu',
    name: '洋芋',
    skillName: '偷偷摸鱼',
    mechTag: '全车道金币磁吸 + 1次障碍穿模隐身',
    desc: '【偷偷摸鱼】端着冰美式悄无声息溜走！全程开启全车道强力磁铁自动吸取金币，并附带1次隐身穿障护身，穿透1个障碍后立刻解除隐身但磁吸持续至结束。',
    duration: 6.5,
    shout: '偷偷摸鱼~看不见我！',
    modelPath: './final/player/yangyu.glb',
    portraitFile: 'yy.png',
    skillConfig: {
      magnetAllLanes: true,         // 保持全车道金币磁吸
      ghostCharges: 1,              // 隐身仅对 1 次障碍物生效，生效后取消隐身
      ghostBreakShout: '差点被抓！现形啦！'
    }
  },
  {
    id: 'xiaojiao',
    name: '小焦',
    skillName: '我开摆了',
    mechTag: '超长离地悬浮巡航',
    desc: '【我开摆了】彻底躺平，爱咋咋地！角色大字型离地悬浮高空超长自动巡航，无视一切地面与半空障碍，落地附带无敌保护。',
    duration: 8.5,
    shout: '我开摆了！Zzz...',
    modelPath: './final/player/xiaojiao.glb',
    portraitFile: 'xj.png',
    skillConfig: {
      autoCollectCoins: false,      // 取消自动吸取金币
      floatHeight: 2.35,
      landInvulnDuration: 1.2
    }
  },
  {
    id: 'xinyue',
    name: '新月',
    skillName: '感恩戴德',
    mechTag: '障碍物全变普通金币（无双倍、不充能）',
    desc: '【感恩戴德】用职场正能量感化一切困难！瞬间将场上已有及后续出现的障碍物全部转化为普通金币且不增加技能能量。',
    duration: 6.0,
    shout: '感恩戴德！烦恼变金币！',
    modelPath: './final/player/xinyue.glb',
    portraitFile: 'xy.png',
    skillConfig: {
      convertObstaclesToCoins: true,
      coinMultiplier: 1,                  // 取消双倍加分
      convertedCoinGrantsEnergy: false    // 取消转化金币的充能效果
    }
  },
  {
    id: 'wenwen',
    name: '雯雯',
    skillName: '冷静分析',
    mechTag: '子弹时间降速45% + 闪避障碍盖章DONE!',
    desc: '【冷静分析】临危不乱、高效拆解！进入6秒专注子弹时间，跑道与障碍物逼近速度减缓45%而自身变道/跳铲响应不变；每安全躲过一个障碍自动拍出DONE!印章并额外加分。',
    duration: 6.0,
    shout: '冷静分析！逐个击破！',
    modelPath: './final/player/wenwen.glb',
    portraitFile: 'ww.png',
    skillConfig: {
      worldTimeScale: 0.55,         // 全场跑道与障碍流速减缓 45%
      playerControlNormal: true,    // 自身左右变道/跳铲响应速度保持正常
      dodgeStampText: 'DONE!',      // 安全躲过障碍后盖章文本
      dodgeBonusScore: 15           // 每次成功闪避盖章的额外加分
    }
  },
  {
    id: 'henanshaoye',
    name: '河南少爷',
    skillName: '上车跑路',
    mechTag: '变身黑沃尔沃，最多拉开2格追击距离（禁跳铲）',
    desc: '【上车跑路】召唤专属黑色沃尔沃轿车！上车瞬间拉开追击者1格距离，安全开完全程下车再拉开1格（可突破距离上限）；驾驶期间无法跳跃与滑铲，撞障触发安全气囊强制下车且不掉距离。',
    duration: 5.0,
    shout: '上车跑路！黑色沃尔沃启动！',
    modelPath: './final/player/henanshaoye.glb',
    portraitFile: 'hnsy.png',
    skillConfig: {
      vehicleType: 'volvo_black',
      speedMult: 1.24,
      initialDistanceGain: 1,       // 变身上车瞬间拉开 1 格距离
      cleanFinishDistanceGain: 1,   // 全程未撞车下车后再拉开 1 格距离（共 +2 格）
      maxDistanceGap: 5,            // 追击距离上限可扩展至 5 格
      allowJump: false,             // 驾驶期间无法跳跃
      allowSlide: false,            // 驾驶期间无法滑铲
      crashEjectNoLoss: true,       // 撞车后安全气囊弹出强制下车，不掉距离、不减速
      crashShout: '安全气囊护体！平安下车！',
      cleanFinishShout: '丝滑停车！再甩开追击者1格！'
    }
  }
];

const NPCS = {
  jingjie: {
    id: 'jingjie',
    name: '静姐',
    title: '运营部主管',
    danger: '危险度 ★★★★★',
    bio: '运营部主管，PUA当饭吃，小伙伴们的头号劲敌！噩梦来袭~~',
    quote: '“别跑呀，这个核心指标还需要再跑一遍验证，也就耽误两小时。”',
    warn1: '静姐：走这么早？复盘会还没开呢！',
    warn2: '静姐追上来了：跑得掉吗你！',
    catchLine: '抓到你了！今晚把运营复盘PPT改到凌晨再走！'
  },
  najie: {
    id: 'najie',
    name: '娜姐',
    title: '报告部主管',
    danger: '危险度 ★★★★☆',
    bio: '报告部主管，善良的大姐姐，可惜这并不能改变需要加班的事实。',
    quote: '“辛苦啦宝子，这个周报数据再帮忙润色一版嘛，很快的~”',
    warn1: '娜姐：等一下呀，数据口径还有点小调整~',
    warn2: '娜姐在身后：别跑太快，报表还没核对呢！',
    catchLine: '终于追上你啦~这份总结报告陪姐姐一起改完吧！',
    modelPath: './final/npc/najie.glb'
  },
  feizhuren: {
    id: 'feizhuren',
    name: '费主任',
    title: '公司副总',
    danger: '危险度 ★★★★★',
    bio: '公司副总，拖延症狂魔，经常会自作主张的提出一些奇怪需求促使你加班。',
    quote: '“我刚灵光一闪，把方案五彩斑斓的黑再调出点科技感，明早就要！”',
    warn1: '费主任：留步！我刚想到一个绝妙的新需求！',
    warn2: '费主任逼近：这个需求很简单，五分钟就能改好！',
    catchLine: '抓到你了！来，咱们聊聊五彩斑斓的黑怎么实现！'
  }
};

const NPC_LIST = [NPCS.jingjie, NPCS.najie, NPCS.feizhuren];

const CHAPTER_THEMES = [
  { id: 0, name: '第一章 · 平日下班', area: '开放式办公区', timeLabel: '工作日 17:59', bgHex: 0xd99b52, floorHex: 0xffe885, wallHex: 0xd98a3c, ceilHex: 0x5c3c24, trimHex: 0xffd43b },
  { id: 1, name: '第二章 · 周五冲刺', area: '档案室备品库', timeLabel: '周五 18:01', bgHex: 0x6c8ead, floorHex: 0xd0ebff, wallHex: 0x5c7cfa, ceilHex: 0x2b3a55, trimHex: 0x74c0fc },
  { id: 2, name: '第三章 · 需求评审夜', area: '夕阳会议长廊', timeLabel: '周三 19:15', bgHex: 0xe87948, floorHex: 0xffd8a8, wallHex: 0xd9480f, ceilHex: 0x4a2518, trimHex: 0xffa94d },
  { id: 3, name: '第四章 · 上线攻坚战', area: '霓虹数据机房', timeLabel: '周四 20:30', bgHex: 0x2b2144, floorHex: 0x3b3355, wallHex: 0x231942, ceilHex: 0x140f26, trimHex: 0x22b8cf },
  { id: 4, name: '第五章 · 续命咖啡局', area: '复古茶水间', timeLabel: '周二 21:00', bgHex: 0x4ea885, floorHex: 0xd3f9d8, wallHex: 0x2f9e44, ceilHex: 0x1b4332, trimHex: 0x8ce99a },
  { id: 5, name: '第六章 · 末班车冲刺', area: '深夜地下车库', timeLabel: '周五 22:45', bgHex: 0x343a40, floorHex: 0x495057, wallHex: 0x212529, ceilHex: 0x141619, trimHex: 0xfcc419 }
];

const LEVEL_SCRIPTS = [
  { title: '还有一分钟下班', npc: 'jingjie', npcLine: '还有一分钟下班？先把今天的日活转化漏斗再拆三层！', playerLine: '到点了！表格明天再拆，我先撤了！' },
  { title: '领导说开个小会', npc: 'feizhuren', npcLine: '大家先别走，占大家五分钟快速对齐一下明年的大方向！', playerLine: '五分钟起步两小时，溜了溜了！' },
  { title: '甲方又改需求了', npc: 'najie', npcLine: '宝子，客户刚发来第18版反馈，帮忙顺手把报告改一下嘛~', playerLine: '娜姐对不起，我的电脑已经自动关机了！' },
  { title: '电梯满员了', npc: 'jingjie', npcLine: '电梯挤不上去正好回来把那个紧急排期表填完！', playerLine: '我走消防楼梯百米冲刺也绝不回头！' },
  { title: '赶上最后一班车', npc: 'feizhuren', npcLine: '年轻人要有狼性，把Logo放大十倍的同时再缩小一点！', playerLine: '末班地铁不等人，再见了费主任！' },
  { title: '周五临时盘点', npc: 'najie', npcLine: '周五下班前要把备品库的文具清单再核对一遍哦~', playerLine: '清单已发邮箱，周末愉快娜姐！' }
];

const LEVELS = Array.from({ length: 36 }, (_, idx) => {
  const num = idx + 1;
  const chapter = Math.floor(idx / 6);
  const tpl = LEVEL_SCRIPTS[idx % LEVEL_SCRIPTS.length];
  const npcOrder = ['jingjie', 'najie', 'feizhuren'];
  const npcId = idx < 6 ? tpl.npc : npcOrder[(idx + chapter) % npcOrder.length];
  return {
    num,
    chapter,
    title: idx < 6 ? tpl.title : `${CHAPTER_THEMES[chapter].area}·挑战${(idx % 6) + 1}`,
    npcId,
    npcLine: tpl.npcLine,
    playerLine: tpl.playerLine,
    length: 920 + idx * 110,
    speed: Math.min(28, 18 + idx * 0.28),
    spawnInterval: Math.max(0.62, 1.26 - idx * 0.017),
    doubleObsChance: Math.min(0.75, 0.25 + idx * 0.014),
    movingChance: Math.min(0.48, 0.08 + idx * 0.011)
  };
});

const TOTAL_ALL_LEVELS_LENGTH = LEVELS.reduce((sum, lv) => sum + lv.length, 0);
const ENDLESS_ZONE_STEP = 600;
const LANE_X = [-2.35, 0, 2.35];

// 干脆街机跳跃参数：腾空 0.56s，峰值 1.65
const JUMP_VEL = 11.8;
const GRAVITY = 42.1;
const JUMP_AIRTIME = (2 * JUMP_VEL) / GRAVITY;