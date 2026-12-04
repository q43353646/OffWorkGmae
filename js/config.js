/* ==========================================================================
   核心配置数据：6位打工人、3位拦路BOSS、北京16区地图总览与48关路线数据
   ========================================================================== */

// 技能发动弹出文字默认停留时长配置（总计约 1.9 秒，较原 2.9 秒降低 1 秒）
const SKILL_BANNER_CONFIG = {
  extraDuration: 0.5, // 在基础 1.4s 上增加 0.5s，总显示时长 1.9s
  defaultDuration: 1.9 // 技能弹窗总停留时长
};

// 追击者距离格数配置（默认 3 格容错，河南少爷技能最高可扩至 5 格）
const CHASE_DISTANCE_CONFIG = {
  defaultGap: 3, // 开局默认与追击者的距离格数（碰撞 3 次被追上）
  maxGap: 5 // 河南少爷【上车跑路】可突破的最高距离格数上限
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
      grantSmashScore: false, // 取消撞飞加分
      smashScore: 0,
      enableSingleHandPush: true, // 开启随机左右手单手推开动作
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
      magnetAllLanes: true, // 保持全车道金币磁吸
      ghostCharges: 1, // 隐身仅对 1 次障碍物生效，生效后取消隐身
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
      autoCollectCoins: false, // 取消自动吸取金币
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
      coinMultiplier: 1, // 取消双倍加分
      convertedCoinGrantsEnergy: false // 取消转化金币的充能效果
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
      worldTimeScale: 0.55, // 全场跑道与障碍流速减缓 45%
      playerControlNormal: true, // 自身左右变道/跳铲响应速度保持正常
      dodgeStampText: 'DONE!', // 安全躲过障碍后盖章文本
      dodgeBonusScore: 15 // 每次成功闪避盖章的额外加分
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
      initialDistanceGain: 1, // 变身上车瞬间拉开 1 格距离
      cleanFinishDistanceGain: 1, // 全程未撞车下车后再拉开 1 格距离（共 +2 格）
      maxDistanceGap: 5, // 追击距离上限可扩展至 5 格
      allowJump: false, // 驾驶期间无法跳跃
      allowSlide: false, // 驾驶期间无法滑铲
      crashEjectNoLoss: true, // 撞车后安全气囊弹出强制下车，不掉距离、不减速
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

/* --------------------------------------------------------------------------
   北京市 16 区交互地图几何数据（共享顶点无隙拼接 + 中心城六区卡通化防误触）
   -------------------------------------------------------------------------- */
const BEIJING_MAP_GEO = {
  viewBox: '0 0 600 536',
  districts: {
    "yanqing": {
        "points": "104,176 120,126 174,106 226,70 274,74 296,122 256,148 174,162",
        "labelX": 205,
        "labelY": 126,
        "compact": false
    },
    "huairou": {
        "points": "274,74 286,36 322,14 366,24 384,70 384,124 364,168 324,174 256,148 296,122",
        "labelX": 334,
        "labelY": 96,
        "compact": false
    },
    "miyun": {
        "points": "384,70 434,60 514,84 548,134 522,176 476,184 436,166 364,168 384,124",
        "labelX": 458,
        "labelY": 124,
        "compact": false
    },
    "pinggu": {
        "points": "476,184 522,176 562,184 578,224 548,264 498,264 482,244",
        "labelX": 528,
        "labelY": 222,
        "compact": false
    },
    "changping": {
        "points": "146,208 174,162 256,148 324,174 342,210 356,222 314,232 258,220 198,228",
        "labelX": 248,
        "labelY": 190,
        "compact": false
    },
    "shunyi": {
        "points": "324,174 364,168 436,166 476,184 482,244 470,272 420,246 356,222 342,210",
        "labelX": 414,
        "labelY": 210,
        "compact": false
    },
    "mentougou": {
        "points": "34,338 30,288 76,254 122,238 146,208 198,228 190,286 192,344 190,364 150,366 92,376",
        "labelX": 114,
        "labelY": 304,
        "compact": false
    },
    "haidian": {
        "points": "198,228 258,220 314,232 326,276 274,280 230,278 190,286",
        "labelX": 258,
        "labelY": 254,
        "compact": false
    },
    "shijingshan": {
        "points": "190,286 230,278 274,280 272,346 246,344 192,344",
        "labelX": 232,
        "labelY": 314,
        "compact": true
    },
    "xicheng": {
        "points": "274,280 326,276 324,350 272,346",
        "labelX": 300,
        "labelY": 314,
        "compact": true
    },
    "dongcheng": {
        "points": "326,276 378,282 374,346 324,350",
        "labelX": 352,
        "labelY": 314,
        "compact": true
    },
    "chaoyang": {
        "points": "314,232 356,222 420,246 442,310 426,366 386,378 374,346 378,282 326,276",
        "labelX": 409,
        "labelY": 310,
        "compact": true
    },
    "fengtai": {
        "points": "190,364 192,344 246,344 272,346 324,350 374,346 386,378 362,388 296,400 210,398",
        "labelX": 284,
        "labelY": 376,
        "compact": false
    },
    "fangshan": {
        "points": "46,412 92,376 150,366 190,364 210,398 250,412 266,454 220,476 190,514 112,500 60,460",
        "labelX": 152,
        "labelY": 438,
        "compact": false
    },
    "daxing": {
        "points": "250,412 210,398 296,400 362,388 386,378 398,426 400,470 348,506 284,500 266,454",
        "labelX": 330,
        "labelY": 448,
        "compact": false
    },
    "tongzhou": {
        "points": "420,246 470,272 502,286 524,338 490,412 438,438 398,426 386,378 426,366 442,310",
        "labelX": 460,
        "labelY": 354,
        "compact": false
    }
}
};

/* --------------------------------------------------------------------------
   北京 16 个行政区（严格按难度由低到高排序，每区 3 关，共 48 关）
   顺序：丰台 → 延庆 → 密云 → 怀柔 → 顺义 → 平谷 → 房山 → 门头沟 →
         大兴 → 通州 → 石景山 → 昌平 → 朝阳 → 海淀 → 西城 → 东城
   -------------------------------------------------------------------------- */
const REGIONS = [
  {
    id: 'fengtai',
    order: 1,
    name: '丰台区',
    shortName: '丰台',
    area: '总部基地起步区',
    timeLabel: '工作日 17:58',
    difficultyLabel: '新手热身',
    difficultyStars: 1,
    mapColor: '#ffe066',
    obstacleStyleIdx: 0,
    bgHex: 0xd99b52, floorHex: 0xffe885, wallHex: 0xd98a3c, ceilHex: 0x5c3c24, trimHex: 0xffd43b, propHex: 0x8d5524,
    levels: [
      { title: '丽泽早高峰', npcId: 'jingjie', npcLine: '还有一分钟下班？先把今天的日活转化漏斗再拆三层！', playerLine: '到点了！表格明天再拆，我先冲出丽泽！' },
      { title: '总部基地摸鱼', npcId: 'najie', npcLine: '宝子，园区的周报数据再帮忙顺手润色一版嘛~', playerLine: '娜姐对不起，班车还有三分钟就发车啦！' },
      { title: '丰台站冲刺', npcId: 'feizhuren', npcLine: '大家先别走，占五分钟快速对齐一下明年的大方向！', playerLine: '五分钟起步两小时，丰台站我来啦！' }
    ]
  },
  {
    id: 'yanqing',
    order: 2,
    name: '延庆区',
    shortName: '延庆',
    area: '郊游团建山庄',
    timeLabel: '周五 18:05',
    difficultyLabel: '轻松通勤',
    difficultyStars: 1,
    mapColor: '#a5d8ff',
    obstacleStyleIdx: 4,
    bgHex: 0x5c9ead, floorHex: 0xd0ebff, wallHex: 0x339af0, ceilHex: 0x1c3d5a, trimHex: 0x74c0fc, propHex: 0x2f9e44,
    levels: [
      { title: '团建破冰会', npcId: 'najie', npcLine: '周末团建虽然在延庆，但破冰总结报告今晚要交哦~', playerLine: '团建不是放假吗？我先溜出山庄！' },
      { title: '八达岭拉练', npcId: 'jingjie', npcLine: '爬长城能磨练狼性，山顶刚好开个复盘会！', playerLine: '好汉不加晚班，山顶见个鬼！' },
      { title: '拒写团建感想', npcId: 'feizhuren', npcLine: '每人写两千字团建心得，要有格局、有抓手！', playerLine: '大巴车马上关门，心得下辈子再交！' }
    ]
  },
  {
    id: 'miyun',
    order: 3,
    name: '密云区',
    shortName: '密云',
    area: '水库度假村外勤',
    timeLabel: '周四 18:15',
    difficultyLabel: '轻松通勤',
    difficultyStars: 1,
    mapColor: '#ffc078',
    obstacleStyleIdx: 1,
    bgHex: 0x6c8ead, floorHex: 0xd8f5a2, wallHex: 0x4dabf7, ceilHex: 0x243b53, trimHex: 0xffa94d, propHex: 0x5c7cfa,
    levels: [
      { title: '外勤出差日', npcId: 'feizhuren', npcLine: '密云这趟外勤顺便把下季度的立项方案也敲定了吧！', playerLine: '外勤补贴还没批呢，先打卡下班！' },
      { title: '密云水库巡检', npcId: 'najie', npcLine: '水库边风景这么好，正好把这18张报表核对完呀~', playerLine: '风景虽好，但我只想回市区躺平！' },
      { title: '连夜赶回市区', npcId: 'jingjie', npcLine: '别急着上高速，先把今天的客户回访录整理出来！', playerLine: '京承高速不堵车，谁都别想拦我！' }
    ]
  },
  {
    id: 'huairou',
    order: 4,
    name: '怀柔区',
    shortName: '怀柔',
    area: '影视城科学城',
    timeLabel: '周三 18:30',
    difficultyLabel: '常规加班',
    difficultyStars: 2,
    mapColor: '#b2f2bb',
    obstacleStyleIdx: 2,
    bgHex: 0x4ea885, floorHex: 0xd3f9d8, wallHex: 0x2f9e44, ceilHex: 0x1b4332, trimHex: 0x8ce99a, propHex: 0x37b24d,
    levels: [
      { title: '科学城调研', npcId: 'jingjie', npcLine: '调研数据颗粒度不够细，再留两小时深挖一下！', playerLine: '再挖就挖到明天早上了，撤退！' },
      { title: '怀柔片场赶通告', npcId: 'feizhuren', npcLine: '宣传片要五彩斑斓的黑，顺便带点科幻古风质感！', playerLine: '导演喊收工了，需求明天再聊！' },
      { title: '临时改脚本', npcId: 'najie', npcLine: '甲方刚发来第20版台词修改意见，很快的宝子~', playerLine: '第20版还是用第一版吧，拜拜啦您！' }
    ]
  },
  {
    id: 'shunyi',
    order: 5,
    name: '顺义区',
    shortName: '顺义',
    area: '空港保税仓',
    timeLabel: '周二 18:40',
    difficultyLabel: '常规加班',
    difficultyStars: 2,
    mapColor: '#fcc2d7',
    obstacleStyleIdx: 1,
    bgHex: 0x5c7cfa, floorHex: 0xd0ebff, wallHex: 0x4263eb, ceilHex: 0x1d2d50, trimHex: 0x74c0fc, propHex: 0x6c757d,
    levels: [
      { title: '机场接机冲刺', npcId: 'najie', npcLine: '接完客户顺路回公司把会议纪要发群里哦~', playerLine: '15号线马上进站，纪要明天补！' },
      { title: '展馆布展突围', npcId: 'jingjie', npcLine: '展台灯光角度差两度，今晚全部重新调一遍！', playerLine: '人眼根本看不出来，下班要紧！' },
      { title: '末班摆渡车', npcId: 'feizhuren', npcLine: '年轻人要有冲劲，错过摆渡车可以打车报销嘛！', playerLine: '报销单三个月才批，我宁愿百米冲刺！' }
    ]
  },
  {
    id: 'pinggu',
    order: 6,
    name: '平谷区',
    shortName: '平谷',
    area: '桃花物流园',
    timeLabel: '周五 18:50',
    difficultyLabel: '常规加班',
    difficultyStars: 2,
    mapColor: '#d0bfff',
    obstacleStyleIdx: 4,
    bgHex: 0xd66b93, floorHex: 0xffdeeb, wallHex: 0xc2255c, ceilHex: 0x4a152c, trimHex: 0xffa8a8, propHex: 0xe64980,
    levels: [
      { title: '仓储大盘点', npcId: 'feizhuren', npcLine: '仓库三万件备品今晚必须手数一遍核对库存！', playerLine: '扫码枪都冒烟了，下班比盘点重要！' },
      { title: '物流大促备战', npcId: 'jingjie', npcLine: '大促预案还差三套兜底方案，别想准点走！', playerLine: '我的兜底方案就是准点下班！' },
      { title: '桃园逃班路', npcId: 'najie', npcLine: '桃子礼盒的发货名单再复核一遍嘛，很快的~', playerLine: '名单已经核三遍啦，周末愉快娜姐！' }
    ]
  },
  {
    id: 'fangshan',
    order: 7,
    name: '房山区',
    shortName: '房山',
    area: '良乡产业长廊',
    timeLabel: '周一 19:05',
    difficultyLabel: '进阶突围',
    difficultyStars: 3,
    mapColor: '#f3b7c8',
    obstacleStyleIdx: 2,
    bgHex: 0xd97548, floorHex: 0xffd8a8, wallHex: 0xc94f26, ceilHex: 0x4a2518, trimHex: 0xffa94d, propHex: 0xc97a3a,
    levels: [
      { title: '房山线换乘', npcId: 'jingjie', npcLine: '刚到晚高峰地铁挤不上去，不如回来多干两小时！', playerLine: '哪怕挂在扶手上我也要挤上房山线！' },
      { title: '校招宣讲会', npcId: 'najie', npcLine: '良乡大学城宣讲完把两百份简历今晚初筛完吧~', playerLine: '简历明天慢慢筛，现在只想回家干饭！' },
      { title: '跨区送文件', npcId: 'feizhuren', npcLine: '这份纸质盖章件今晚必须人肉送到我桌上！', playerLine: '闪送已下单，我本人先下班啦！' }
    ]
  },
  {
    id: 'mentougou',
    order: 8,
    name: '门头沟区',
    shortName: '门头沟',
    area: '西山盘山通勤路',
    timeLabel: '周三 19:20',
    difficultyLabel: '进阶突围',
    difficultyStars: 3,
    mapColor: '#ffba7a',
    obstacleStyleIdx: 5,
    bgHex: 0x9c6644, floorHex: 0xffe8cc, wallHex: 0x7f4f24, ceilHex: 0x3b2314, trimHex: 0xfcc419, propHex: 0x6c584c,
    levels: [
      { title: 'S1线疾驰', npcId: 'najie', npcLine: '磁悬浮那么快，晚半小时下班也不耽误回家嘛~', playerLine: '越快越要准点坐，绝不耽误一秒！' },
      { title: '盘山公路外拍', npcId: 'feizhuren', npcLine: '趁着天黑再补拍一组山景延时摄影素材！', playerLine: '手机只剩3%电量，天意让我下班！' },
      { title: '山区断网交稿', npcId: 'jingjie', npcLine: '没信号就开热点传，今晚见不到终稿别想走！', playerLine: '您拨打的打工人已进入隧道失联！' }
    ]
  },
  {
    id: 'daxing',
    order: 9,
    name: '大兴区',
    shortName: '大兴',
    area: '生物医药与空港',
    timeLabel: '周四 19:40',
    difficultyLabel: '进阶突围',
    difficultyStars: 3,
    mapColor: '#b9c8f5',
    obstacleStyleIdx: 1,
    bgHex: 0x4c6ef5, floorHex: 0xdbe4ff, wallHex: 0x364fc7, ceilHex: 0x1b2654, trimHex: 0x74c0fc, propHex: 0x495057,
    levels: [
      { title: '亦庄南扩巡查', npcId: 'feizhuren', npcLine: '顺便把南区三个厂房的数字化改造蓝图画出来！', playerLine: '画饼归你，下班归我！' },
      { title: '大兴机场赶红眼', npcId: 'jingjie', npcLine: '登机前还有一小时，打开电脑拉个线上对齐会！', playerLine: '已过安检开启飞行模式，告辞！' },
      { title: '4号线大逃亡', npcId: 'najie', npcLine: '4号线直达不用换乘，再多帮姐姐改两页PPT嘛~', playerLine: '再不跑天宫院末班车都要开走啦！' }
    ]
  },
  {
    id: 'tongzhou',
    order: 10,
    name: '通州区',
    shortName: '通州',
    area: '副中心运河CBD',
    timeLabel: '周二 20:00',
    difficultyLabel: '高压预警',
    difficultyStars: 4,
    mapColor: '#a9e38c',
    obstacleStyleIdx: 5,
    bgHex: 0x2f7d68, floorHex: 0xc3fae8, wallHex: 0x1b6b56, ceilHex: 0x11362c, trimHex: 0x63e6be, propHex: 0x2b8a3e,
    levels: [
      { title: '6号线铁人赛', npcId: 'jingjie', npcLine: '现在6号线人山人海，留下来把季度OKR写完多清净！', playerLine: '清净个头，我要回通州撸串！' },
      { title: '运河商务区汇报', npcId: 'feizhuren', npcLine: '汇报材料格局再打开一点，要有副中心大视野！', playerLine: '视野太大装不下加班，先溜了！' },
      { title: '环球影城加班夜', npcId: 'najie', npcLine: '烟花九点才放，放完之前把这份周报定稿哦~', playerLine: '我要去看霸天虎，不看周报！' }
    ]
  },
  {
    id: 'shijingshan',
    order: 11,
    name: '石景山区',
    shortName: '石景山',
    area: '首钢园工业风',
    timeLabel: '周三 20:20',
    difficultyLabel: '高压预警',
    difficultyStars: 4,
    mapColor: '#a5b4fc',
    obstacleStyleIdx: 5,
    bgHex: 0x495057, floorHex: 0xced4da, wallHex: 0x343a40, ceilHex: 0x1a1d20, trimHex: 0xff922b, propHex: 0x5c677d,
    levels: [
      { title: '1号线极限挤车', npcId: 'najie', npcLine: '1号线这时候可挤了，不如等九点错峰再走呀~', playerLine: '一等九点就变十一点，我偏现在挤！' },
      { title: '首钢园发布会', npcId: 'feizhuren', npcLine: '明早发布会的主视觉大屏颜色再调得赛博一点！', playerLine: '屏幕已锁死，剩下的交给工业美学！' },
      { title: '滑雪大跳台撤离', npcId: 'jingjie', npcLine: '活动刚结束别急着散场，立刻现场拉通复盘！', playerLine: '借大跳台一滑到底，直接下班！' }
    ]
  },
  {
    id: 'changping',
    order: 12,
    name: '昌平区',
    shortName: '昌平',
    area: '回天睡城攻坚区',
    timeLabel: '周四 20:45',
    difficultyLabel: '高压预警',
    difficultyStars: 4,
    mapColor: '#fff380',
    obstacleStyleIdx: 3,
    bgHex: 0x5f4b8b, floorHex: 0xe5dbff, wallHex: 0x4c3a73, ceilHex: 0x221936, trimHex: 0xffd43b, propHex: 0x7048e8,
    levels: [
      { title: '13号线地狱高峰', npcId: 'feizhuren', npcLine: '龙泽站现在排队半小时，正好回来加个紧急需求！', playerLine: '排队半小时也比加班三小时香！' },
      { title: '未来科学城攻坚', npcId: 'jingjie', npcLine: '这个底层逻辑没闭环，今天谁都别想出园区！', playerLine: '我的下班打卡已经完成闭环！' },
      { title: '凌晨回天通苑', npcId: 'najie', npcLine: '回天通苑这么远，不如通宵干完明早坐首班车~', playerLine: '打车券已生效，天通苑我回来了！' }
    ]
  },
  {
    id: 'chaoyang',
    order: 13,
    name: '朝阳区',
    shortName: '朝阳',
    area: '国贸三里屯CBD',
    timeLabel: '周五 21:15',
    difficultyLabel: '地狱加班',
    difficultyStars: 5,
    mapColor: '#ff9e6d',
    obstacleStyleIdx: 2,
    bgHex: 0xe8590c, floorHex: 0xffe8cc, wallHex: 0xc92a2a, ceilHex: 0x3b1518, trimHex: 0xffd43b, propHex: 0xd9480f,
    levels: [
      { title: '国贸电梯争夺战', npcId: 'jingjie', npcLine: '电梯满员挤不上去，正好回来把紧急排期表填完！', playerLine: '走50层消防楼梯也要冲出CBD！' },
      { title: '10号线环线突围', npcId: 'najie', npcLine: '宝子，三里屯甲方爸爸发来紧急需求，顺手改一下嘛~', playerLine: '10号线内环外环我都上，先跑为敬！' },
      { title: '三里屯甲方案件', npcId: 'feizhuren', npcLine: 'Logo放大十倍的同时再缩小一点，明早九点要！', playerLine: '太古里夜宵摊在召唤我，明天见！' }
    ]
  },
  {
    id: 'haidian',
    order: 14,
    name: '海淀区',
    shortName: '海淀',
    area: '中关村西二旗大厂',
    timeLabel: '周四 21:50',
    difficultyLabel: '地狱加班',
    difficultyStars: 5,
    mapColor: '#f7a8b8',
    obstacleStyleIdx: 3,
    bgHex: 0x2b2144, floorHex: 0x3b3355, wallHex: 0x231942, ceilHex: 0x140f26, trimHex: 0x22b8cf, propHex: 0x364fc7,
    levels: [
      { title: '西二旗代码上线', npcId: 'feizhuren', npcLine: '上线前顺手把整个架构重构一下，也就十分钟的事！', playerLine: '周五不发版！电脑已合盖跑路！' },
      { title: '凌晨两点评审会', npcId: 'jingjie', npcLine: '西二旗的灯都还亮着，你怎么好意思十点就走？', playerLine: '那是保洁阿姨忘关灯，我先撤了！' },
      { title: '后厂村突围战', npcId: 'najie', npcLine: '后厂村路又堵死啦，不如回来再跑一遍测试报告~', playerLine: '骑共享单车杀出后厂村，绝不回头！' }
    ]
  },
  {
    id: 'xicheng',
    order: 15,
    name: '西城区',
    shortName: '西城',
    area: '金融街高压区',
    timeLabel: '周三 22:20',
    difficultyLabel: '噩梦级',
    difficultyStars: 5,
    mapColor: '#8ce99a',
    obstacleStyleIdx: 1,
    bgHex: 0x1e3a5f, floorHex: 0xc5d8f0, wallHex: 0x162b47, ceilHex: 0x0d1b2e, trimHex: 0xfcc419, propHex: 0x2b4c7e,
    levels: [
      { title: '金融街晨会风暴', npcId: 'najie', npcLine: '明早八点金融街晨会，这80页数据附件今晚必须齐！', playerLine: '数据已自动对齐，打工人先下线充电！' },
      { title: '财报红线审计', npcId: 'jingjie', npcLine: '小数点后第四位差了0.0001，全组今晚通宵查账！', playerLine: '四舍五入已经完美，我要准点下班！' },
      { title: '午夜路演PPT', npcId: 'feizhuren', npcLine: '把整套路演PPT字号全调大一号，还要一页不超！', playerLine: '交给自动排版吧，金融街晚安！' }
    ]
  },
  {
    id: 'dongcheng',
    order: 16,
    name: '东城区',
    shortName: '东城',
    area: '二环核心终极战',
    timeLabel: '周五 22:55',
    difficultyLabel: '终极决战',
    difficultyStars: 5,
    mapColor: '#ff8787',
    obstacleStyleIdx: 5,
    bgHex: 0x3b1824, floorHex: 0x5c2b36, wallHex: 0x261018, ceilHex: 0x14090d, trimHex: 0xffd43b, propHex: 0xa61e4d,
    levels: [
      { title: '东二环晚高峰', npcId: 'jingjie', npcLine: '都到二环核心终极战了，还想在我眼皮底下准点跑？', playerLine: '冲过东二环，全北京没人能拦我下班！' },
      { title: '王府井终极汇报', npcId: 'najie', npcLine: '最后一份年度总报告啦，改完这一版就彻底放你走~', playerLine: '每次都说是最后一版，今天我绝不上当！' },
      { title: '准点下班大决战', npcId: 'feizhuren', npcLine: '全公司终极需求压顶！今天你绝对逃不出东城！', playerLine: '北京16区全制霸！我要准点下班！！' }
    ]
  }
];

// 兼容旧代码对 CHAPTER_THEMES 的直接引用（自动映射自 16 区配置）
const CHAPTER_THEMES = REGIONS.map((r, idx) => ({
  id: idx,
  regionId: r.id,
  name: `${r.order}号区 · ${r.name}`,
  regionName: r.name,
  shortName: r.shortName,
  area: r.area,
  timeLabel: r.timeLabel,
  bgHex: r.bgHex,
  floorHex: r.floorHex,
  wallHex: r.wallHex,
  ceilHex: r.ceilHex,
  trimHex: r.trimHex,
  propHex: r.propHex,
  obstacleStyleIdx: r.obstacleStyleIdx
}));

// 由 16 区自动展开全部 48 关（难度从丰台区第 1 关平滑递增至东城区第 48 关）
const LEVELS = [];
REGIONS.forEach((region, rIdx) => {
  const totalInRegion = region.levels.length;
  region.levels.forEach((lvTpl, sIdx) => {
    const idx = LEVELS.length;
    const num = idx + 1;
    LEVELS.push({
      num,
      chapter: rIdx,
      regionIndex: rIdx,
      regionId: region.id,
      regionName: region.name,
      regionShortName: region.shortName,
      stageInRegion: sIdx + 1,
      regionTotalStages: totalInRegion,
      title: lvTpl.title,
      npcId: lvTpl.npcId,
      npcLine: lvTpl.npcLine,
      playerLine: lvTpl.playerLine,
      length: 860 + idx * 32,
      speed: Math.min(30, +(17.5 + idx * 0.265).toFixed(2)),
      spawnInterval: Math.max(0.56, +(1.28 - idx * 0.015).toFixed(3)),
      doubleObsChance: Math.min(0.80, +(0.22 + idx * 0.012).toFixed(3)),
      movingChance: Math.min(0.52, +(0.06 + idx * 0.0098).toFixed(3))
    });
  });
});

const TOTAL_LEVELS = LEVELS.length;
const TOTAL_STARS = LEVELS.length * 3;
const TOTAL_ALL_LEVELS_LENGTH = LEVELS.reduce((sum, lv) => sum + lv.length, 0);
const ENDLESS_ZONE_STEP = 600;
const LANE_X = [-2.35, 0, 2.35];

// 干脆街机跳跃参数：腾空 0.56s，峰值 1.65
const JUMP_VEL = 11.8;
const GRAVITY = 42.1;
const JUMP_AIRTIME = (2 * JUMP_VEL) / GRAVITY;
