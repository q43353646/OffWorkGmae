/* ==========================================================================
   核心配置数据：5位打工人、3位拦路BOSS、6大章节主题与36关路线数据
   ========================================================================== */
const CHARACTERS = [
  {
    id: 'xiaohe',
    name: '小贺',
    skillName: '拒绝加班',
    mechTag: '加速并撞飞所有障碍物',
    desc: '【拒绝加班】准点下班捍卫者！发动后大幅提速并进入无敌狂暴状态，直接撞飞前方一切障碍物与拦路同事。',
    duration: 6.0,
    shout: '拒绝加班！冲啊！',
    modelPath: './final/player/xiaohe.glb'
  },
  {
    id: 'yangyu',
    name: '洋芋',
    skillName: '偷偷摸鱼',
    mechTag: '穿墙隐身 + 全车道磁铁吸金币',
    desc: '【偷偷摸鱼】端着冰美式悄无声息溜走！进入带薪隐身状态直接穿透所有障碍物，同时开启全车道强力磁铁自动吸取金币。',
    duration: 6.5,
    shout: '偷偷摸鱼~看不见我！',
    modelPath: './final/player/yangyu.glb'
  },
  {
    id: 'xiaojiao',
    name: '小焦',
    skillName: '我开摆了',
    mechTag: '离地悬浮自动巡航，彻底解放双手',
    desc: '【我开摆了】彻底躺平，爱咋咋地！角色大字型离地悬浮高空自动巡航，无视一切地面与半空障碍并自动追逐金币，落地附带无敌保护。',
    duration: 6.5,
    shout: '我开摆了！Zzz...',
    modelPath: './final/player/xiaojiao.glb'
  },
  {
    id: 'xinyue',
    name: '新月',
    skillName: '感恩戴德',
    mechTag: '障碍物全变双倍金币，爆发刷分',
    desc: '【感恩戴德】用职场正能量感化一切困难！瞬间将场上已有及后续出现的障碍物全部转化为双倍金币，技能期间金币收益翻倍！',
    duration: 6.0,
    shout: '感恩戴德！全变金币！',
    modelPath: './final/player/xinyue.glb'
  },
  {
    id: 'wenwen',
    name: '雯雯',
    skillName: '任劳任怨',
    mechTag: '长效护盾 + 撞障不减速反加分',
    desc: '【任劳任怨】超强执行力打工人！生成长效旋转文件咖啡护盾，撞到障碍物不仅不减速，还能直接解决障碍并额外奖励金币与加分。',
    duration: 8.5,
    shout: '好的收到！马上解决！',
    modelPath: './final/player/wenwen.glb'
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
