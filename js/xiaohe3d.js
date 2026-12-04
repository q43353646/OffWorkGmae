/* ==========================================================================
   多角色 3D 模型加载、程序化骨骼动画与黑色沃尔沃载具变身引擎（兼容 Xiaohe3D 接口）
   ========================================================================== */
const Xiaohe3D = (function () {
  const CONFIG = {
    // 在这里登记所有拥有外部 GLB/FBX 模型的角色（按角色 id 对应）
    models: {
      xiaohe: [
        './final/player/xiaohe.glb'
      ],
      xinyue: [
        './final/player/xinyue.glb'
      ],
      yangyu: [
        './final/player/yangyu.glb'
      ],
      xiaojiao: [
        './final/player/xiaojiao.glb'
      ],
      wenwen: [
        './final/player/wenwen.glb'
      ],
      henanshaoye: [
        './final/player/henanshaoye.glb'
      ],
      najie: [
        './final/npc/najie.glb'
      ]
      // 后续新增角色或 NPC 直接按同样格式加一行即可
    },
    fbmFallbackDir: './final/final.fbm/',
    fallbackDiffuse: '',   // GLB 已内置贴图，留空避免旧 FBX 路径 404
    targetHeight: 1.55,
    facingOffsetX: 0,      // Blender 导出 GLB 已勾选 +Y 向上
    facingOffsetY: 0,      // 如果某模型加载后背对镜头，可改为 Math.PI
    armRestSpread: 0.24,
    scaleOverrides: {
      xiaohe: 1.1,
      xinyue: 1.0,
      yangyu: 0.92,
      xiaojiao: 0.98,
      wenwen: 1.0,
      henanshaoye: 1.0,
      najie: 1.02
    },
    // 河南少爷技能载具：黑色沃尔沃 GLB 配置
    vehicle: {
      url: './final/prop/wew_256.glb',
      targetLength: 2.55,    // 目标车长（自动贴合单车道比例）
      maxWidth: 1.72,        // 最大车宽限制（防止超出跑道宽度）
      facingY: 0,            // 车头朝向校准：车尾朝前改 Math.PI；横着开改 Math.PI / 2 或 -Math.PI / 2
      scaleMultiplier: 1.0   // 觉得车偏大或偏小，直接微调这个倍率（如 0.9 / 1.1）
    }
  };

  // 按角色 ID 分桶缓存模板与加载状态
  const cachedTemplates = {};   // { xiaohe: THREE.Group, ... }
  const loadStates = {};        // { xiaohe: { started, failed, loading }, ... }
  const activeWrappers = new Set();
  let cachedVehicleTemplate = null;
  const vehicleLoadState = { started: false, loading: false, failed: false };

  /* ------------------------------------------------------------------------
     河南少爷专属座驾：黑色沃尔沃轿车 3D 卡通低模构建器（+Z 为车头方向）
     ------------------------------------------------------------------------ */
  function createPlateTexture(text = '豫A·88888') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1565c0';
    ctx.fillRect(0, 0, 256, 80);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 246, 70);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 42);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  function createVolvoCarMesh() {
    const carGroup = new THREE.Group();
    const chassis = new THREE.Group();
    carGroup.add(chassis);

    const blackPaint = new THREE.MeshStandardMaterial({
      color: 0x15181e,
      metalness: 0.35,
      roughness: 0.28
    });
    const darkTrim = new THREE.MeshStandardMaterial({
      color: 0x0b0d10,
      metalness: 0.15,
      roughness: 0.72
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1e2c3a,
      metalness: 0.55,
      roughness: 0.15
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdce3ec,
      metalness: 0.8,
      roughness: 0.2
    });
    const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff7d6 });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.88 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.25 });

    // 1. 底部护板与车身主体（宽 1.48，长 2.48，高度低趴稳重）
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.44, 2.48), blackPaint);
    lowerBody.position.set(0, 0.46, 0);
    chassis.add(lowerBody);

    // 2. 引擎盖略微前倾线条
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.86), blackPaint);
    hood.position.set(0, 0.69, 0.72);
    hood.rotation.x = 0.06;
    chassis.add(hood);

    // 3. 乘员舱与车顶
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.46, 1.18), blackPaint);
    cabin.position.set(0, 0.90, -0.10);
    chassis.add(cabin);

    // 4. 前挡风、后挡风与左右车窗
    const frontWindshield = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.38, 0.06), glassMat);
    frontWindshield.position.set(0, 0.88, 0.50);
    frontWindshield.rotation.x = -0.34;
    chassis.add(frontWindshield);

    const rearWindshield = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.36, 0.06), glassMat);
    rearWindshield.position.set(0, 0.88, -0.70);
    rearWindshield.rotation.x = 0.32;
    chassis.add(rearWindshield);

    const sideWindowL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.30, 1.00), glassMat);
    sideWindowL.position.set(0.65, 0.90, -0.10);
    chassis.add(sideWindowL);

    const sideWindowR = sideWindowL.clone();
    sideWindowR.position.x = -0.65;
    chassis.add(sideWindowR);

    // 左右后视镜
    [-0.78, 0.78].forEach((mx) => {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.12), blackPaint);
      mirror.position.set(mx, 0.75, 0.34);
      chassis.add(mirror);
    });

    // 5. 标志性沃尔沃前脸：直瀑镀铬中网 + 斜杠车标 + 雷神之锤 LED 大灯（+Z 方向）
    const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.24, 0.06), chromeMat);
    grilleFrame.position.set(0, 0.50, 1.24);
    chassis.add(grilleFrame);

    const grilleCore = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.18, 0.07), darkTrim);
    grilleCore.position.set(0, 0.50, 1.245);
    chassis.add(grilleCore);

    const volvoSlash = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.08), chromeMat);
    volvoSlash.position.set(0, 0.50, 1.252);
    volvoSlash.rotation.z = 0.34;
    chassis.add(volvoSlash);

    const volvoRing = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 8, 18), chromeMat);
    volvoRing.position.set(0, 0.50, 1.29);
    chassis.add(volvoRing);

    // 左右“雷神之锤”T形 LED 日行灯
    [-0.50, 0.50].forEach((hx) => {
      const hlBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.06), headLightMat);
      hlBar.position.set(hx, 0.54, 1.245);
      chassis.add(hlBar);
      const hlStem = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.06), headLightMat);
      hlStem.position.set(hx + (hx > 0 ? -0.10 : 0.10), 0.54, 1.248);
      chassis.add(hlStem);
    });

    // 6. 标志性沃尔沃车尾：维京战斧双 C 尾灯 + 镀铬饰条 + 豫A·88888 车牌 + 双出排气（-Z 方向，跑步时正对玩家）
    [-0.56, 0.56].forEach((tx) => {
      const tlVert = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.30, 0.06), tailLightMat);
      tlVert.position.set(tx, 0.56, -1.245);
      chassis.add(tlVert);
      const tlHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.06), tailLightMat);
      tlHoriz.position.set(tx + (tx > 0 ? -0.10 : 0.10), 0.45, -1.245);
      chassis.add(tlHoriz);
    });

    const plateMat = new THREE.MeshBasicMaterial({ map: createPlateTexture('豫A·88888') });
    const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), plateMat);
    rearPlate.position.set(0, 0.40, -1.255);
    rearPlate.rotation.y = Math.PI;
    chassis.add(rearPlate);

    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13), plateMat);
    frontPlate.position.set(0, 0.31, 1.255);
    chassis.add(frontPlate);

    // 双出镀铬排气管
    [-0.44, 0.44].forEach((ex) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 12), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.25, -1.24);
      chassis.add(pipe);
    });

    // 7. 四个可旋转轮胎 + 轮毂
    const wheels = [];
    const wheelPositions = [
      [-0.74, 0.27, 0.76],
      [0.74, 0.27, 0.76],
      [-0.74, 0.27, -0.76],
      [0.74, 0.27, -0.76]
    ];
    wheelPositions.forEach(([wx, wy, wz]) => {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, wy, wz);

      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.20, 18), tireMat);
      tire.rotation.z = Math.PI / 2;
      wGroup.add(tire);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.215, 12), rimMat);
      rim.rotation.z = Math.PI / 2;
      wGroup.add(rim);

      // 辐条便于观察车轮高速滚动
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.225, 0.26, 0.05), darkTrim);
      wGroup.add(spoke);

      carGroup.add(wGroup);
      wheels.push(wGroup);
    });

    // 8. 撞车安全气囊弹窗特效球（默认隐藏）
    const airbag = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 14),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 })
    );
    airbag.position.set(0, 1.15, 0.35);
    airbag.visible = false;
    chassis.add(airbag);

    carGroup.userData = {
      chassis,
      wheels,
      airbag,
      wheelAngle: 0,
      airbagTimer: 0
    };

    return carGroup;
  }

  /* ------------------------------------------------------------------------
     骨骼动画控制器（新增单手推开动作、河南少爷待机/胜利姿态）
     ------------------------------------------------------------------------ */
  class XiaoheRigController {
    constructor(modelPivot, modelRoot, charId = 'xiaohe') {
      this.modelPivot = modelPivot;
      this.modelRoot = modelRoot;
      this.charId = charId;
      this.bones = {};
      this.rest = {};
      this.fingerKeys = [];
      this.armDownQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
      this.autoBaseQ = {};
      this.handFrame = { L: null, R: null };
      this.armSideSign = { L: 1, R: -1 };
      this.runPhase = 0;
      this.victoryTime = 0;
      this._lastAnimState = null;

      // 单手推开障碍动作状态（用于小贺【拒绝加班】随机左右手推开）
      this.pushSide = 1;       // -1 左手推开，1 右手推开
      this.pushTimer = 0;
      this.pushDuration = 0.36;

      this._tmpEuler = new THREE.Euler();
      this._tmpCharQ = new THREE.Quaternion();
      this._tmpTargetQ = new THREE.Quaternion();
      this._tmpAuxQ = new THREE.Quaternion();
      this._tmpAuxQ2 = new THREE.Quaternion();
      this._tmpVec = new THREE.Vector3();
      this._tmpTargetPos = new THREE.Vector3();

      this._detectAndCacheBones();
    }

    /**
     * 触发单手把障碍向侧方推开的骨骼动作
     * @param {number} [side] -1 表示左手推开，1 表示右手推开；不传则随机左右手
     * @param {number} [duration=0.36] 动作持续秒数
     * @returns {number} 实际使用的推开方向 (-1 或 1)
     */
    triggerPush(side, duration = 0.36) {
      this.pushSide = (side === -1 || side === 1) ? side : (Math.random() < 0.5 ? -1 : 1);
      this.pushDuration = Math.max(0.18, duration);
      this.pushTimer = this.pushDuration;
      return this.pushSide;
    }

    _detectAndCacheBones() {
      const allBones = [];
      this.modelRoot.traverse((obj) => {
        if (obj.isBone) allBones.push(obj);
      });

      const isIgnoredBody = (name) =>
        /(twist|share|nub|end|finger|thumb|index|mid|middle|ring|pinky|toe|eye|jaw|tongue|teeth|clavicle|shoulder)/i.test(name);
      const isIgnoredFinger = (name) =>
        /(twist|share|nub|end|toe)/i.test(name);

      const isLeft = (name) => /left|(^|[_.\-\s:])l([_.\-\s:]|$)/i.test(name);
      const isRight = (name) => /right|(^|[_.\-\s:])r([_.\-\s:]|$)/i.test(name);

      const pick = (matcher) => allBones.find((b) => !isIgnoredBody(b.name) && matcher(b.name));
      const pickAny = (matcher) => allBones.find((b) => !/(share|nub|end)/i.test(b.name) && matcher(b.name));

      this.bones.hips = pick((n) => /hip/i.test(n) && !/(thigh|leg)/i.test(n))
        || pick((n) => /pelvis/i.test(n) && !/(thigh|leg)/i.test(n));
      this.bones.pelvis = pick((n) => /pelvis/i.test(n) && !/(thigh|leg)/i.test(n));
      if (this.bones.pelvis === this.bones.hips) this.bones.pelvis = null;

      this.bones.spine01 = pick((n) => /(spine0?1|waist|^spine$)/i.test(n)) || pick((n) => /spine/i.test(n));
      this.bones.spine02 = pick((n) => /spine0?2/i.test(n));
      this.bones.spine = this.bones.spine01;
      this.bones.neck = pickAny((n) => /neck(twist)?0?1$|^neck$/i.test(n)) || pickAny((n) => /neck/i.test(n));
      this.bones.head = pick((n) => /head/i.test(n));

      this.bones.upperArmL = pick((n) => isLeft(n) && /(upperarm|uparm|arm)/i.test(n) && !/(fore|lower|hand)/i.test(n));
      this.bones.upperArmR = pick((n) => isRight(n) && /(upperarm|uparm|arm)/i.test(n) && !/(fore|lower|hand)/i.test(n));
      this.bones.forearmL = pick((n) => isLeft(n) && /(forearm|lowerarm|elbow)/i.test(n));
      this.bones.forearmR = pick((n) => isRight(n) && /(forearm|lowerarm|elbow)/i.test(n));
      this.bones.handL = pick((n) => isLeft(n) && /hand/i.test(n));
      this.bones.handR = pick((n) => isRight(n) && /hand/i.test(n));

      this.bones.thighL = pick((n) => isLeft(n) && /(thigh|upleg|upperleg)/i.test(n));
      this.bones.thighR = pick((n) => isRight(n) && /(thigh|upleg|upperleg)/i.test(n));
      this.bones.calfL = pick((n) =>
        isLeft(n) && (/(calf|shin|lowerleg)/i.test(n) || (/leg/i.test(n) && !/(upleg|upperleg|thigh|foot)/i.test(n)))
      );
      this.bones.calfR = pick((n) =>
        isRight(n) && (/(calf|shin|lowerleg)/i.test(n) || (/leg/i.test(n) && !/(upleg|upperleg|thigh|foot)/i.test(n)))
      );

      // 采集双侧五指骨骼（Thumb / Index / Mid / Ring / Pinky，各 1~3 节）
      const fingerDefs = [
        ['thumb', /thumb/i],
        ['index', /index/i],
        ['mid', /(mid|middle)/i],
        ['ring', /ring/i],
        ['pinky', /pinky/i]
      ];
      ['L', 'R'].forEach((side) => {
        const sideCheck = side === 'L' ? isLeft : isRight;
        fingerDefs.forEach(([fname, regex]) => {
          for (let seg = 1; seg <= 3; seg++) {
            const segRegex = new RegExp(`0?${seg}$`);
            const bone = allBones.find(
              (b) => !isIgnoredFinger(b.name) && sideCheck(b.name) && regex.test(b.name) && segRegex.test(b.name)
            );
            if (bone) {
              const key = `finger${side}_${fname}${seg}`;
              this.bones[key] = bone;
              this.fingerKeys.push(key);
            }
          }
        });
      });

      this.modelPivot.updateMatrixWorld(true);
      const rootWorldQ = new THREE.Quaternion();
      this.modelPivot.getWorldQuaternion(rootWorldQ);
      const rootWorldQInv = rootWorldQ.clone().invert();
      const rootWorldScale = new THREE.Vector3();
      this.modelPivot.getWorldScale(rootWorldScale);

      const cacheBone = (key, bone) => {
        if (!bone || !bone.parent) return;
        const parentWorldQ = new THREE.Quaternion();
        bone.parent.getWorldQuaternion(parentWorldQ);
        const parentInCharQ = rootWorldQInv.clone().multiply(parentWorldQ);
        const parentWorldScale = new THREE.Vector3();
        bone.parent.getWorldScale(parentWorldScale);
        this.rest[key] = {
          bone,
          restLocalQ: bone.quaternion.clone(),
          restLocalEuler: bone.rotation.clone(),
          restLocalPos: bone.position.clone(),
          parentInCharQ,
          parentInCharQInv: parentInCharQ.clone().invert(),
          posScaleFromChar: new THREE.Vector3(
            parentWorldScale.x > 1e-6 ? rootWorldScale.x / parentWorldScale.x : 1,
            parentWorldScale.y > 1e-6 ? rootWorldScale.y / parentWorldScale.y : 1,
            parentWorldScale.z > 1e-6 ? rootWorldScale.z / parentWorldScale.z : 1
          )
        };
      };

      Object.keys(this.bones).forEach((k) => cacheBone(k, this.bones[k]));

      this._calibrateArmRestPose('L', 'upperArmL', 'forearmL', 'handL');
      this._calibrateArmRestPose('R', 'upperArmR', 'forearmR', 'handR');
      this._calibrateHandFrame('L', 'forearmL', 'handL');
      this._calibrateHandFrame('R', 'forearmR', 'handR');

      console.log(
        `[Xiaohe3D:${this.charId}] 骨骼映射结果:`,
        Object.fromEntries(
          Object.entries(this.bones)
            .filter(([k]) => !k.startsWith('finger'))
            .map(([k, v]) => [k, v ? v.name : null])
        ),
        `手指骨骼数: ${this.fingerKeys.length}`
      );
    }

    _calibrateArmRestPose(sideKey, upperKey, foreKey, handKey) {
      const upper = this.bones[upperKey];
      const fore = this.bones[foreKey];
      if (!upper) return;

      const pUp = new THREE.Vector3();
      upper.getWorldPosition(pUp);
      this.modelPivot.worldToLocal(pUp);
      const sideSign = pUp.x >= 0 ? 1 : -1;
      this.armSideSign[sideKey] = sideSign;

      let downAngle = 0;
      if (fore) {
        const pFore = new THREE.Vector3();
        fore.getWorldPosition(pFore);
        this.modelPivot.worldToLocal(pFore);
        const vArm = pFore.sub(pUp);
        const angleFromDown = Math.atan2(vArm.x * sideSign, -vArm.y);
        downAngle = Math.max(0, angleFromDown - CONFIG.armRestSpread);
      }

      const armDownQ = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, 0, -sideSign * downAngle, 'XYZ')
      );
      this.armDownQ[sideKey] = armDownQ;

      [foreKey, handKey].forEach((k) => {
        if (k && this.rest[k]) {
          const adjustedParentQ = armDownQ.clone().multiply(this.rest[k].parentInCharQ);
          this.rest[k].parentInCharQ = adjustedParentQ;
          this.rest[k].parentInCharQInv = adjustedParentQ.clone().invert();
        }
      });
    }

    _calibrateHandFrame(sideKey, foreKey, handKey) {
      const s = this.armSideSign[sideKey];
      const getLocalPos = (boneKey) => {
        const b = this.bones[boneKey];
        if (!b) return null;
        const v = new THREE.Vector3();
        b.getWorldPosition(v);
        this.modelPivot.worldToLocal(v);
        return v;
      };

      const pHand = getLocalPos(handKey);
      const pIdx1 = getLocalPos(`finger${sideKey}_index1`);
      const pIdx2 = getLocalPos(`finger${sideKey}_index2`);
      const pMid1 = getLocalPos(`finger${sideKey}_mid1`);
      const pMid2 = getLocalPos(`finger${sideKey}_mid2`);
      const pPnk1 = getLocalPos(`finger${sideKey}_pinky1`);
      const pThm1 = getLocalPos(`finger${sideKey}_thumb1`);

      let af = null;
      if (pMid1 && pMid2) af = pMid2.clone().sub(pMid1);
      else if (pIdx1 && pIdx2) af = pIdx2.clone().sub(pIdx1);
      else if (pHand && pIdx1) af = pIdx1.clone().sub(pHand);
      if (!af || af.lengthSq() < 1e-8) {
        af = new THREE.Vector3(s, 0, 0);
      } else {
        af.normalize();
      }

      let rawT = null;
      if (pIdx1 && pPnk1) rawT = pIdx1.clone().sub(pPnk1);
      else if (pThm1 && pIdx1) rawT = pThm1.clone().sub(pIdx1);
      let at = rawT ? rawT.addScaledVector(af, -rawT.dot(af)) : new THREE.Vector3(0, 0, 1);
      if (at.lengthSq() < 1e-8) at.set(0, 0, 1);
      else at.normalize();

      const ap = new THREE.Vector3();
      if (s > 0) ap.crossVectors(af, at);
      else ap.crossVectors(at, af);
      if (ap.lengthSq() < 1e-8) ap.set(0, -1, 0);
      else ap.normalize();

      const curlAxis = at.clone().multiplyScalar(-s);
      const splayAxis = ap.clone().multiplyScalar(s);
      const thumbFoldAxis = af.clone().multiplyScalar(s);
      const thumbAcrossAxis = ap.clone().multiplyScalar(-s);

      this.handFrame[sideKey] = { af, at, ap, curlAxis, splayAxis, thumbFoldAxis, thumbAcrossAxis };

      const apDown = ap.clone().applyQuaternion(this.armDownQ[sideKey]);
      const curTwist = Math.atan2(s * apDown.z, -s * apDown.x);
      if (Math.abs(curTwist) > 0.38) {
        const halfFix = -curTwist * 0.5;
        const foreAlignQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, halfFix, 0, 'XYZ'));
        const handAlignQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, halfFix, 0, 'XYZ'));
        this.autoBaseQ[foreKey] = foreAlignQ;
        this.autoBaseQ[handKey] = handAlignQ;
        if (this.rest[handKey]) {
          const adjustedHandParentQ = foreAlignQ.clone().multiply(this.rest[handKey].parentInCharQ);
          this.rest[handKey].parentInCharQ = adjustedHandParentQ;
          this.rest[handKey].parentInCharQInv = adjustedHandParentQ.clone().invert();
        }
      }
    }

    _applyBoneCharQuat(key, charQ, blend = 0.28) {
      const info = this.rest[key];
      if (!info) return;

      this._tmpTargetQ
        .copy(info.parentInCharQInv)
        .multiply(charQ)
        .multiply(info.parentInCharQ)
        .multiply(info.restLocalQ);

      info.bone.quaternion.slerp(this._tmpTargetQ, blend);
    }

    _applyBoneCharEuler(key, rx, ry, rz, blend = 0.28, baseQ = null) {
      const info = this.rest[key];
      if (!info) return;

      this._tmpEuler.set(rx, ry, rz, 'XYZ');
      this._tmpCharQ.setFromEuler(this._tmpEuler);
      const effectiveBaseQ = baseQ || this.autoBaseQ[key];
      if (effectiveBaseQ) {
        this._tmpCharQ.multiply(effectiveBaseQ);
      }

      this._tmpTargetQ
        .copy(info.parentInCharQInv)
        .multiply(this._tmpCharQ)
        .multiply(info.parentInCharQ)
        .multiply(info.restLocalQ);

      info.bone.quaternion.slerp(this._tmpTargetQ, blend);
    }

    _applyBoneCharPosOffset(key, dx, dy, dz, blend = 0.28) {
      const info = this.rest[key];
      if (!info) return;
      this._tmpVec.set(dx, dy, dz).applyQuaternion(info.parentInCharQInv).multiply(info.posScaleFromChar);
      this._tmpTargetPos.copy(info.restLocalPos).add(this._tmpVec);
      info.bone.position.lerp(this._tmpTargetPos, blend);
    }

    _applyFingerCurl(sideKey, fingerName, curlRad, splayRad = 0, blend = 0.28) {
      const hf = this.handFrame[sideKey];
      if (!hf) return;

      if (fingerName === 'thumb') {
        this._tmpCharQ.setFromAxisAngle(hf.thumbFoldAxis, curlRad * 0.62);
        this._tmpAuxQ.setFromAxisAngle(hf.thumbAcrossAxis, curlRad * 0.50 + splayRad);
        this._tmpAuxQ2.setFromAxisAngle(hf.curlAxis, curlRad * 0.36);
        this._tmpCharQ.multiply(this._tmpAuxQ).multiply(this._tmpAuxQ2);
        this._applyBoneCharQuat(`finger${sideKey}_thumb1`, this._tmpCharQ, blend);

        this._tmpCharQ.setFromAxisAngle(hf.thumbFoldAxis, curlRad * 0.42);
        this._tmpAuxQ.setFromAxisAngle(hf.curlAxis, curlRad * 0.44);
        this._tmpCharQ.multiply(this._tmpAuxQ);
        this._applyBoneCharQuat(`finger${sideKey}_thumb2`, this._tmpCharQ, blend);

        this._tmpCharQ.setFromAxisAngle(hf.curlAxis, curlRad * 0.42);
        this._applyBoneCharQuat(`finger${sideKey}_thumb3`, this._tmpCharQ, blend);
        return;
      }

      this._tmpCharQ.setFromAxisAngle(hf.curlAxis, curlRad * 0.85);
      if (Math.abs(splayRad) > 1e-4) {
        this._tmpAuxQ.setFromAxisAngle(hf.splayAxis, splayRad);
        this._tmpCharQ.multiply(this._tmpAuxQ);
      }
      this._applyBoneCharQuat(`finger${sideKey}_${fingerName}1`, this._tmpCharQ, blend);

      this._tmpCharQ.setFromAxisAngle(hf.curlAxis, curlRad * 1.05);
      this._applyBoneCharQuat(`finger${sideKey}_${fingerName}2`, this._tmpCharQ, blend);

      this._tmpCharQ.setFromAxisAngle(hf.curlAxis, curlRad * 0.85);
      this._applyBoneCharQuat(`finger${sideKey}_${fingerName}3`, this._tmpCharQ, blend);
    }

    _applyHandPose(sideKey, preset, blend = 0.28) {
      if (preset === 'fist') {
        this._applyFingerCurl(sideKey, 'thumb', 1.15, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 1.66, -0.08, blend);
        this._applyFingerCurl(sideKey, 'mid', 1.72, -0.02, blend);
        this._applyFingerCurl(sideKey, 'ring', 1.74, 0.05, blend);
        this._applyFingerCurl(sideKey, 'pinky', 1.70, 0.14, blend);
      } else if (preset === 'run') {
        this._applyFingerCurl(sideKey, 'thumb', 0.56, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.72, -0.06, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.80, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.86, 0.04, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.90, 0.08, blend);
      } else if (preset === 'push') {
        // 单手推开障碍时的有力张掌
        this._applyFingerCurl(sideKey, 'thumb', 0.12, 0.18, blend);
        this._applyFingerCurl(sideKey, 'index', 0.05, 0.10, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.05, 0.02, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.08, -0.05, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.10, -0.12, blend);
      } else if (preset === 'peace') {
        this._applyFingerCurl(sideKey, 'thumb', 1.05, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.04, 0.20, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.04, -0.18, blend);
        this._applyFingerCurl(sideKey, 'ring', 1.62, 0.05, blend);
        this._applyFingerCurl(sideKey, 'pinky', 1.64, 0.12, blend);
      } else if (preset === 'cup') {
        this._applyFingerCurl(sideKey, 'thumb', 0.44, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.72, -0.02, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.78, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.82, 0.02, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.86, 0.04, blend);
      } else if (preset === 'thumbsup') {
        this._applyFingerCurl(sideKey, 'thumb', -0.16, 0.08, blend);
        this._applyFingerCurl(sideKey, 'index', 1.72, -0.10, blend);
        this._applyFingerCurl(sideKey, 'mid', 1.76, -0.02, blend);
        this._applyFingerCurl(sideKey, 'ring', 1.78, 0.06, blend);
        this._applyFingerCurl(sideKey, 'pinky', 1.76, 0.16, blend);
      } else if (preset === 'point') {
        this._applyFingerCurl(sideKey, 'thumb', 0.96, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.02, 0, blend);
        this._applyFingerCurl(sideKey, 'mid', 1.66, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 1.72, 0.05, blend);
        this._applyFingerCurl(sideKey, 'pinky', 1.70, 0.12, blend);
      } else if (preset === 'salute') {
        this._applyFingerCurl(sideKey, 'thumb', 0.28, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.02, -0.08, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.02, -0.02, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.02, 0.04, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.02, 0.10, blend);
      } else if (preset === 'hip') {
        this._applyFingerCurl(sideKey, 'thumb', 0.28, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.42, -0.05, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.46, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.48, 0.03, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.50, 0.06, blend);
      } else if (preset === 'limp') {
        this._applyFingerCurl(sideKey, 'thumb', 0.20, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.26, -0.06, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.30, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.34, 0.04, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.36, 0.08, blend);
      } else {
        this._applyFingerCurl(sideKey, 'thumb', 0.24, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.32, -0.06, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.38, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.42, 0.04, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.46, 0.08, blend);
      }
    }

    _resetIdleExtraBones(blend = 1.0, resetFingers = true) {
      this._applyBoneCharEuler('hips', 0, 0, 0, blend);
      this._applyBoneCharPosOffset('hips', 0, 0, 0, blend);
      if (this.rest.pelvis) {
        this._applyBoneCharEuler('pelvis', 0, 0, 0, blend);
        this._applyBoneCharPosOffset('pelvis', 0, 0, 0, blend);
      }
      this._applyBoneCharEuler('spine02', 0, 0, 0, blend);
      this._applyBoneCharEuler('neck', 0, 0, 0, blend);
      this._applyBoneCharEuler('handL', 0, 0, 0, blend);
      this._applyBoneCharEuler('handR', 0, 0, 0, blend);
      if (resetFingers) {
        for (let i = 0; i < this.fingerKeys.length; i++) {
          const info = this.rest[this.fingerKeys[i]];
          if (!info) continue;
          if (blend >= 0.999) info.bone.quaternion.copy(info.restLocalQ);
          else info.bone.quaternion.slerp(info.restLocalQ, blend);
        }
      }
    }

    _updateIdleByChar(dt, nowSec, blend) {
      const pivot = this.modelPivot;
      const sL = this.armSideSign.L;
      const sR = this.armSideSign.R;
      const baseL = this.armDownQ.L;
      const baseR = this.armDownQ.R;
      const DEG = Math.PI / 180;
      const TAU = Math.PI * 2;
      const smoothstep = (edge0, edge1, x) => {
        const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
      };

      pivot.scale.set(1, 1, 1);
      pivot.rotation.set(0, 0, 0);
      pivot.position.set(0, 0, 0);

      // 1. 小贺（xiaohe）：单手叉腰 + 歪头踩节拍 + 右手比耶摇晃
      if (this.charId === 'xiaohe') {
        const beat = Math.sin(nowSec * TAU * 1.8);
        const bounce = 0.5 - 0.5 * Math.cos(nowSec * TAU * 1.8);
        const slow = Math.sin(nowSec * TAU * 0.45);

        pivot.position.y = 0;
        this._applyBoneCharPosOffset('hips', -0.028 + slow * 0.006, 0, 0, blend);
        this._applyBoneCharEuler('hips', 0, -4 * DEG, (4 + slow * 1.2) * DEG, blend);
        this._applyBoneCharEuler('spine01', (-3 - bounce * 1.5) * DEG, 3 * DEG, -2 * DEG, blend);
        this._applyBoneCharEuler('spine02', (-2.5 + beat * 1.2) * DEG, 3 * DEG, -1.5 * DEG, blend);
        this._applyBoneCharEuler('neck', (-2 + beat * 2.0) * DEG, 0, 4 * DEG, blend);
        this._applyBoneCharEuler('head', (beat * 5.0) * DEG, (-4 + slow * 4) * DEG, (11 + slow * 2.0) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', -4 * DEG, -8 * DEG, sL * (40 * DEG), blend, baseL);
        this._applyBoneCharEuler('forearmL', (-18 - bounce * 2) * DEG, 0, -sL * 44 * DEG, blend);
        this._applyBoneCharEuler('handL', 4 * DEG, 0, sL * 24 * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        this._applyBoneCharEuler('upperArmR', (-32 - bounce * 2.5) * DEG, -8 * DEG, sR * (58 + beat * 3) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-58 - beat * 3.5) * DEG, 0, sR * 28 * DEG, blend);
        this._applyBoneCharEuler('handR', (-6 + beat * 4) * DEG, 105 * DEG, (beat * 12) * DEG, blend);
        this._applyHandPose('R', 'peace', blend);

        this._applyBoneCharEuler('thighL', (-3 - bounce * 3.5) * DEG, 0, sL * 7 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-2 - bounce * 2.5) * DEG, 0, sR * 5 * DEG, blend);
        this._applyBoneCharEuler('calfL', (6 + bounce * 6.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (5 + bounce * 5.0) * DEG, 0, 0, blend);
        return;
      }

      // 2. 小焦（xiaojiao）：含胸驼背 + 垂头丧气 + 面条垂臂晃荡
      if (this.charId === 'xiaojiao') {
        const breath = Math.sin(nowSec * TAU * 0.45);
        const exhale = 0.5 - 0.5 * breath;
        const sighShake = Math.sin(nowSec * TAU * 0.22);
        const armLag = Math.sin(nowSec * TAU * 0.45 - 0.65);

        this._applyBoneCharPosOffset('hips', 0, -0.036 - exhale * 0.016, 0, blend);
        this._applyBoneCharEuler('hips', 3 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine01', (7.5 + exhale * 2.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine02', (8.5 + exhale * 2.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('neck', (7 + exhale * 1.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('head', (14 + exhale * 3.0) * DEG, (sighShake * 6.0) * DEG, (sighShake * 2.5) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (-16 + breath * 3.5) * DEG, 0, sL * 10 * DEG, blend, baseL);
        this._applyBoneCharEuler('upperArmR', (-16 + breath * 3.5) * DEG, 0, sR * 10 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmL', (-10 + armLag * 4.0) * DEG, 0, sL * 2 * DEG, blend);
        this._applyBoneCharEuler('forearmR', (-10 + armLag * 4.0) * DEG, 0, sR * 2 * DEG, blend);
        this._applyBoneCharEuler('handL', (10 + armLag * 4.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('handR', (10 + armLag * 4.0) * DEG, 0, 0, blend);
        this._applyHandPose('L', 'relax', blend);
        this._applyHandPose('R', 'relax', blend);

        this._applyBoneCharEuler('thighL', (-10 - exhale * 3.0) * DEG, -4 * DEG, -sL * 3.5 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 - exhale * 3.0) * DEG, 4 * DEG, -sR * 3.5 * DEG, blend);
        this._applyBoneCharEuler('calfL', (16 + exhale * 4.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (16 + exhale * 4.5) * DEG, 0, 0, blend);
        return;
      }

      // 3. 洋芋（yangyu）：左手背身后 + 右手端咖啡定时小酌 + 淡定望风
      if (this.charId === 'yangyu') {
        const sway = Math.sin(nowSec * TAU * 0.8);
        const breath = Math.sin(nowSec * TAU * 0.4);

        const lookPeriod = 7.6;
        const lt = nowSec % lookPeriod;
        let headYawDeg = 0;
        if (lt >= 1.2 && lt < 3.4) {
          headYawDeg = 15 * smoothstep(1.2, 1.9, lt) * (1 - smoothstep(2.7, 3.4, lt));
        } else if (lt >= 4.8 && lt < 7.0) {
          headYawDeg = -15 * smoothstep(4.8, 5.5, lt) * (1 - smoothstep(6.3, 7.0, lt));
        }

        const sipPeriod = 4.2;
        const st = nowSec % sipPeriod;
        let sip = 0;
        if (st >= 1.8 && st < 2.4) sip = smoothstep(1.8, 2.4, st);
        else if (st >= 2.4 && st < 3.2) sip = 1;
        else if (st >= 3.2 && st < 3.9) sip = 1 - smoothstep(3.2, 3.9, st);

        this._applyBoneCharPosOffset('hips', sway * 0.008, 0, 0, blend);
        this._applyBoneCharEuler('hips', 0, 0, (sway * 1.5) * DEG, blend);
        this._applyBoneCharEuler('spine01', (-2.2 + breath * 0.6) * DEG, 0, (sway * 1.8) * DEG, blend);
        this._applyBoneCharEuler('spine02', (-2.0 + breath * 0.8) * DEG, 0, (sway * 1.2) * DEG, blend);
        this._applyBoneCharEuler('neck', (-2.5 - sip * 2.0) * DEG, (headYawDeg * 0.35) * DEG, 0, blend);
        this._applyBoneCharEuler('head', (-4.5 - sip * 5.0 + breath * 1.0) * DEG, (headYawDeg * 0.65) * DEG, (-sway * 1.5) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (38 + breath * 1.2) * DEG, -8 * DEG, sL * 12 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-14 - breath * 2.0) * DEG, 0, -sL * 18 * DEG, blend);
        this._applyBoneCharEuler('handL', 6 * DEG, 0, sL * 10 * DEG, blend);
        this._applyHandPose('L', 'relax', blend);

        this._applyBoneCharEuler(
          'upperArmR',
          (-36 - sip * 24 + breath * 1.2) * DEG,
          (4 + sip * 6) * DEG,
          sR * (14 - sip * 4) * DEG,
          blend,
          baseR
        );
        this._applyBoneCharEuler(
          'forearmR',
          (-64 + sip * 10 + breath * 1.5) * DEG,
          (sip * 10) * DEG,
          -sR * (6 + sip * 4) * DEG,
          blend
        );
        this._applyBoneCharEuler(
          'handR',
          (-6 - sip * 8) * DEG,
          (sip * 10) * DEG,
          -sR * (4 + sip * 14) * DEG,
          blend
        );
        this._applyHandPose('R', 'cup', blend);

        this._applyBoneCharEuler('thighL', -1.5 * DEG, 0, sL * 3.5 * DEG, blend);
        this._applyBoneCharEuler('thighR', -1.5 * DEG, 0, sR * 3.5 * DEG, blend);
        this._applyBoneCharEuler('calfL', 3.0 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 3.0 * DEG, 0, 0, blend);
        return;
      }

      // 4. 新月（xinyue）：右手紧扶后腰 + 弯腰左侧倾 + 左手瘫垂 + 喘气
      if (this.charId === 'xinyue') {
        const pant = Math.sin(nowSec * TAU * 1.3);
        const pantUp = 0.5 + 0.5 * pant;
        const armLag = Math.sin(nowSec * TAU * 1.3 - 0.5);

        this._applyBoneCharPosOffset('hips', 0.012, -0.032 - (1 - pantUp) * 0.010, 0, blend);
        this._applyBoneCharEuler('hips', 2 * DEG, 0, -2.5 * DEG, blend);
        this._applyBoneCharEuler('spine01', (6.0 + pant * 1.8) * DEG, 0, (-4.2 - pant * 0.8) * DEG, blend);
        this._applyBoneCharEuler('spine02', (6.5 + pant * 2.4) * DEG, 0, (-4.0 - pant * 0.8) * DEG, blend);
        this._applyBoneCharEuler('neck', (4.5 + pant * 1.4) * DEG, 0, -3.0 * DEG, blend);
        this._applyBoneCharEuler('head', (8.5 + pant * 2.8) * DEG, 0, (-5.5 - pant * 1.0) * DEG, blend);

        this._applyBoneCharEuler('upperArmR', (28 + pant * 1.2) * DEG, 8 * DEG, sR * 22 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-14 - pant * 2.0) * DEG, 0, -sR * 100 * DEG, blend);
        this._applyBoneCharEuler('handR', (pant * 4.0) * DEG, (-70 + pant * 5.0) * DEG, sR * 10 * DEG, blend);
        this._applyHandPose('R', 'hip', blend);

        this._applyBoneCharEuler('upperArmL', (-12 + armLag * 3.5) * DEG, 0, sL * 12 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-10 + armLag * 4.5) * DEG, 0, sL * 4 * DEG, blend);
        this._applyBoneCharEuler('handL', (20 + armLag * 6.0) * DEG, 0, 0, blend);
        this._applyHandPose('L', 'limp', blend);

        this._applyBoneCharEuler('thighL', (-10 - (1 - pantUp) * 2.5) * DEG, 0, sL * 4 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 - (1 - pantUp) * 2.5) * DEG, 0, sR * 4 * DEG, blend);
        this._applyBoneCharEuler('calfL', (18 + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (18 + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        return;
      }

      // 5. 雯雯（wenwen）：双拳加油 + 挺胸抬头 + 2.2Hz 原地小弹跳
      if (this.charId === 'wenwen') {
        const phase = nowSec * TAU * 2.2;
        const beatSin = Math.sin(phase);
        const hop = 0.5 - 0.5 * Math.cos(phase);
        const punchWave = Math.sin(phase - 0.35);

        const lookPeriod = 5.4;
        const lt = nowSec % lookPeriod;
        let headYawDeg = 0;
        if (lt >= 1.0 && lt < 2.2) {
          headYawDeg = 10 * smoothstep(1.0, 1.35, lt) * (1 - smoothstep(1.85, 2.2, lt));
        } else if (lt >= 3.2 && lt < 4.4) {
          headYawDeg = -10 * smoothstep(3.2, 3.55, lt) * (1 - smoothstep(4.05, 4.4, lt));
        }

        pivot.position.y = 0;
        this._applyBoneCharPosOffset('hips', 0, 0, 0, blend);
        this._applyBoneCharEuler('hips', 0, (beatSin * 2.0) * DEG, 0, blend);
        this._applyBoneCharEuler('spine01', (-3.2 - hop * 1.2) * DEG, (-beatSin * 2.5) * DEG, 0, blend);
        this._applyBoneCharEuler('spine02', (-3.0 - hop * 1.5) * DEG, (-beatSin * 2.0) * DEG, 0, blend);
        this._applyBoneCharEuler('neck', (-3.0 + beatSin * 2.0) * DEG, (headYawDeg * 0.35) * DEG, 0, blend);
        this._applyBoneCharEuler('head', (-4.0 + beatSin * 6.0) * DEG, (headYawDeg * 0.65) * DEG, (beatSin * 2.0) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (-54 - punchWave * 5) * DEG, 0, sL * 18 * DEG, blend, baseL);
        this._applyBoneCharEuler('upperArmR', (-54 + punchWave * 5) * DEG, 0, sR * 18 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmL', (-46 - punchWave * 8) * DEG, -12 * DEG, -sL * 2 * DEG, blend);
        this._applyBoneCharEuler('forearmR', (-46 + punchWave * 8) * DEG, 12 * DEG, -sR * 2 * DEG, blend);
        this._applyBoneCharEuler('handL', (-4 - punchWave * 6) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('handR', (-4 + punchWave * 6) * DEG, 0, 0, blend);
        this._applyHandPose('L', 'fist', blend);
        this._applyHandPose('R', 'fist', blend);

        const kneeBend = 1 - hop;
        this._applyBoneCharEuler('thighL', (-5 - kneeBend * 6.5) * DEG, 0, sL * 8 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-5 - kneeBend * 6.5) * DEG, 0, sR * 8 * DEG, blend);
        this._applyBoneCharEuler('calfL', (8 + kneeBend * 12.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (8 + kneeBend * 12.0) * DEG, 0, 0, blend);
        return;
      }

      // 6. 河南少爷（henanshaoye）：酷炫少爷范 —— 左手叉腰 + 右手轻甩沃尔沃车钥匙 + 自信微仰头
      if (this.charId === 'henanshaoye') {
        const sway = Math.sin(nowSec * TAU * 0.65);
        const keyFlip = Math.sin(nowSec * TAU * 1.4);

        this._applyBoneCharPosOffset('hips', -0.016 + sway * 0.008, 0, 0, blend);
        this._applyBoneCharEuler('hips', 0, -5 * DEG, (2.5 + sway * 1.2) * DEG, blend);
        this._applyBoneCharEuler('spine01', -3.0 * DEG, 4 * DEG, -1.5 * DEG, blend);
        this._applyBoneCharEuler('spine02', -2.5 * DEG, 3 * DEG, -1.2 * DEG, blend);
        this._applyBoneCharEuler('neck', -2.0 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('head', (-3.5 + sway * 2.0) * DEG, (sway * 5.0) * DEG, (-4.0 + sway * 2.0) * DEG, blend);

        // 左手潇洒叉腰
        this._applyBoneCharEuler('upperArmL', -4 * DEG, -8 * DEG, sL * 38 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', -18 * DEG, 0, -sL * 42 * DEG, blend);
        this._applyBoneCharEuler('handL', 4 * DEG, 0, sL * 22 * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        // 右手抬起轻晃车钥匙
        this._applyBoneCharEuler('upperArmR', (-36 + keyFlip * 4) * DEG, 6 * DEG, sR * 22 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-52 - keyFlip * 8) * DEG, 0, sR * 8 * DEG, blend);
        this._applyBoneCharEuler('handR', (keyFlip * 14) * DEG, -18 * DEG, (keyFlip * 10) * DEG, blend);
        this._applyHandPose('R', 'thumbsup', blend);

        this._applyBoneCharEuler('thighL', -2 * DEG, 0, sL * 6 * DEG, blend);
        this._applyBoneCharEuler('thighR', -2 * DEG, 0, sR * 6 * DEG, blend);
        this._applyBoneCharEuler('calfL', 4 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 4 * DEG, 0, 0, blend);
        return;
      }

      // 7. NPC 娜姐（najie）：温婉优雅的报告部主管
      if (this.charId === 'najie') {
        const sway = Math.sin(nowSec * TAU * 0.72);
        const wave = Math.sin(nowSec * TAU * 1.15);
        const breath = Math.sin(nowSec * TAU * 0.42);

        pivot.position.y = 0;
        this._applyBoneCharPosOffset('hips', sway * 0.008, 0, 0, blend);
        this._applyBoneCharEuler('hips', 0, (sway * 2.0) * DEG, (sway * 1.4) * DEG, blend);
        this._applyBoneCharEuler('spine01', (-1.8 + breath * 0.6) * DEG, 0, (sway * 1.5) * DEG, blend);
        this._applyBoneCharEuler('spine02', (-1.6 + breath * 0.8) * DEG, 0, (sway * 1.2) * DEG, blend);
        this._applyBoneCharEuler('neck', (-1.5 + breath * 1.0) * DEG, (sway * 2.5) * DEG, (2.0) * DEG, blend);
        this._applyBoneCharEuler('head', (-2.5 + breath * 1.8) * DEG, (sway * 4.5) * DEG, (4.5 - sway * 1.8) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (-32 + breath * 1.2) * DEG, 0, sL * 18 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-58 - breath * 1.5) * DEG, 0, -sL * 6 * DEG, blend);
        this._applyBoneCharEuler('handL', -6 * DEG, 12 * DEG, 0, blend);
        this._applyHandPose('L', 'relax', blend);

        this._applyBoneCharEuler('upperArmR', (-38 - wave * 2.5) * DEG, 4 * DEG, sR * (22 + wave * 2.0) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-56 - wave * 5.0) * DEG, 0, sR * 6 * DEG, blend);
        this._applyBoneCharEuler('handR', (-6 + wave * 8.0) * DEG, -24 * DEG, (wave * 6.0) * DEG, blend);
        this._applyHandPose('R', 'relax', blend);

        this._applyBoneCharEuler('thighL', -2.0 * DEG, 0, sL * 3.5 * DEG, blend);
        this._applyBoneCharEuler('thighR', -2.0 * DEG, 0, sR * 3.5 * DEG, blend);
        this._applyBoneCharEuler('calfL', 4.0 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 4.0 * DEG, 0, 0, blend);
        return;
      }

      // 兜底默认 idle
      const breath = Math.sin(nowSec * 3.4);
      pivot.position.y = 0;
      this._resetIdleExtraBones(blend);
      this._applyBoneCharEuler('spine', 0.02 + breath * 0.02, 0, 0, blend);
      this._applyBoneCharEuler('head', -0.02, Math.sin(nowSec * 1.6) * 0.08, Math.sin(nowSec * 1.2) * 0.04, blend);
      this._applyBoneCharEuler('upperArmL', breath * 0.14, 0, 0, blend, baseL);
      this._applyBoneCharEuler('upperArmR', -breath * 0.14, 0, 0, blend, baseR);
      this._applyBoneCharEuler('forearmL', -0.18, 0, 0, blend);
      this._applyBoneCharEuler('forearmR', -0.18, 0, 0, blend);
      this._applyBoneCharEuler('thighL', 0, 0, 0, blend);
      this._applyBoneCharEuler('thighR', 0, 0, 0, blend);
      this._applyBoneCharEuler('calfL', 0, 0, 0, blend);
      this._applyBoneCharEuler('calfR', 0, 0, 0, blend);
    }

    _updateVictoryByChar(dt, nowSec, blend) {
      const pivot = this.modelPivot;
      const sL = this.armSideSign.L;
      const sR = this.armSideSign.R;
      const baseL = this.armDownQ.L;
      const baseR = this.armDownQ.R;
      const DEG = Math.PI / 180;
      const TAU = Math.PI * 2;
      const lerp = (a, b, t) => a + (b - a) * t;
      const smoothstep = (edge0, edge1, x) => {
        const u = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
        return u * u * (3 - 2 * u);
      };

      this.victoryTime += dt;
      const vt = this.victoryTime;
      const enter = smoothstep(0.0, 0.6, vt);
      const loopMix = smoothstep(0.54, 0.80, vt);
      const loopT = Math.max(0, vt - 0.6);

      pivot.scale.set(1, 1, 1);
      pivot.rotation.set(0, 0, 0);
      pivot.position.set(0, 0, 0);

      // 1. 小贺（xiaohe）
      if (this.charId === 'xiaohe') {
        const jumpPhase = Math.min(1, vt / 0.6);
        const jumpArc = Math.sin(jumpPhase * Math.PI);
        const beat = Math.sin(loopT * TAU * 1.8) * loopMix;
        const bounce = (0.5 - 0.5 * Math.cos(loopT * TAU * 1.8)) * loopMix;

        this._applyBoneCharPosOffset('hips', -0.022 * enter, jumpArc * 0.20, 0, blend);
        this._applyBoneCharEuler('hips', 0, -4 * DEG * enter, (3 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine01', (-3.2 * enter - bounce * 1.0) * DEG, 2 * DEG * enter, (-2.6 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine02', (-2.8 * enter + beat * 1.0) * DEG, 2 * DEG * enter, (-2.4 * enter) * DEG, blend);
        this._applyBoneCharEuler('neck', (-2 * enter + beat * 2.0) * DEG, 0, (3 * enter) * DEG, blend);
        this._applyBoneCharEuler('head', (-4 * (1 - loopMix) * enter + beat * 5.0) * DEG, (-4 * enter) * DEG, (10 * enter + beat * 1.8) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (-4 * enter) * DEG, (-8 * enter) * DEG, sL * (40 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-18 * enter - bounce * 2) * DEG, 0, -sL * (44 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', (4 * enter) * DEG, 0, sL * (24 * enter) * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        const rUpX = lerp(-12, -16, loopMix) * enter - bounce * 2.5;
        const rUpY = lerp(24, 26, loopMix) * enter;
        const rUpZ = lerp(86, 72, loopMix) * enter + beat * 3.0;
        const rForeX = lerp(-22, -42, loopMix) * enter - beat * 3.0;
        const rForeZ = lerp(24, 24, loopMix) * enter;
        this._applyBoneCharEuler('upperArmR', rUpX * DEG, rUpY * DEG, sR * rUpZ * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', rForeX * DEG, 0, sR * rForeZ * DEG, blend);
        this._applyBoneCharEuler('handR', (beat * 4) * DEG, (-75 * enter) * DEG, (beat * 12) * DEG, blend);
        this._applyHandPose('R', vt < 0.56 ? 'fist' : 'peace', blend);

        this._applyBoneCharEuler('thighL', (-14 * jumpArc - 3 * enter - bounce * 2.5) * DEG, 0, sL * (7 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 * jumpArc - 2 * enter - bounce * 2.0) * DEG, 0, sR * (6 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (24 * jumpArc + 5 * enter + bounce * 4.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (18 * jumpArc + 4 * enter + bounce * 4.0) * DEG, 0, 0, blend);
        return;
      }

      // 2. 小焦（xiaojiao）
      if (this.charId === 'xiaojiao') {
        const sigh = Math.sin(loopT * TAU * 0.4) * loopMix;
        const exhale = (0.5 - 0.5 * Math.cos(loopT * TAU * 0.4)) * loopMix;

        this._applyBoneCharPosOffset('hips', 0, -0.31 * enter - exhale * 0.008, 0.04 * enter, blend);
        this._applyBoneCharEuler('hips', (-18 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine01', (-7.5 * enter - sigh * 1.8) * DEG, 0, (1.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine02', (-7.5 * enter - sigh * 2.2) * DEG, 0, (1.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('neck', (-5 * enter - sigh * 1.2) * DEG, 0, (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('head', (-11 * enter - sigh * 2.5) * DEG, (sigh * 4) * DEG, (10 * enter + sigh * 1.8) * DEG, blend);

        this._applyBoneCharEuler('thighL', (-72 * enter) * DEG, (6 * enter) * DEG, sL * (13 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-72 * enter) * DEG, (-6 * enter) * DEG, sR * (13 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (20 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (20 * enter) * DEG, 0, 0, blend);

        this._applyBoneCharEuler('upperArmL', (22 * enter + sigh * 2.0) * DEG, 0, sL * (26 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('upperArmR', (22 * enter + sigh * 2.0) * DEG, 0, sR * (26 * enter) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmL', (-8 * enter) * DEG, 0, sL * (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('forearmR', (-8 * enter) * DEG, 0, sR * (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', (12 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('handR', (12 * enter) * DEG, 0, 0, blend);
        this._applyHandPose('L', 'limp', blend);
        this._applyHandPose('R', 'limp', blend);
        return;
      }

      // 3. 洋芋（yangyu）
      if (this.charId === 'yangyu') {
        const toastPeak = Math.sin(Math.min(1, vt / 0.6) * Math.PI);
        const sway = Math.sin(loopT * TAU * 0.7) * loopMix;
        const headLook = Math.sin(loopT * TAU * 0.22) * loopMix;

        let sip = 0;
        if (vt > 0.6) {
          const st = loopT % 3.5;
          if (st >= 1.2 && st < 1.8) sip = smoothstep(1.2, 1.8, st);
          else if (st >= 1.8 && st < 2.6) sip = 1;
          else if (st >= 2.6 && st < 3.2) sip = 1 - smoothstep(2.6, 3.2, st);
          sip *= loopMix;
        }

        this._applyBoneCharPosOffset('hips', sway * 0.008, 0, 0, blend);
        this._applyBoneCharEuler('hips', 0, 0, (sway * 1.4) * DEG, blend);
        this._applyBoneCharEuler('spine01', (3.5 * toastPeak - 2.0 * loopMix) * DEG, 0, (sway * 1.8) * DEG, blend);
        this._applyBoneCharEuler('spine02', (3.5 * toastPeak - 1.8 * loopMix) * DEG, 0, (sway * 1.2) * DEG, blend);
        this._applyBoneCharEuler('neck', (3.0 * toastPeak - 2.0 * loopMix - sip * 2.0) * DEG, (headLook * 3.0) * DEG, 0, blend);
        this._applyBoneCharEuler('head', (5.0 * toastPeak - 3.5 * loopMix - sip * 4.5) * DEG, (headLook * 5.0) * DEG, (headLook * 4.0 - sway * 1.5) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (38 * enter) * DEG, (-8 * enter) * DEG, sL * (12 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-14 * enter) * DEG, 0, -sL * (18 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', (6 * enter) * DEG, 0, sL * (10 * enter) * DEG, blend);
        this._applyHandPose('L', 'relax', blend);

        const cupUpX = lerp(-52, -36, loopMix) * enter - sip * 24;
        const cupUpY = lerp(6, 4, loopMix) * enter + sip * 6;
        const cupUpZ = lerp(14, 14, loopMix) * enter - sip * 4;
        const cupForeX = lerp(-56, -64, loopMix) * enter + sip * 10;
        const cupForeZ = lerp(6, 6, loopMix) * enter + sip * 4;
        this._applyBoneCharEuler('upperArmR', cupUpX * DEG, cupUpY * DEG, sR * cupUpZ * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', cupForeX * DEG, (sip * 10) * DEG, -sR * cupForeZ * DEG, blend);
        this._applyBoneCharEuler('handR', (-8 * enter - sip * 8) * DEG, (sip * 10) * DEG, -sR * (4 * enter + sip * 14) * DEG, blend);
        this._applyHandPose('R', 'cup', blend);

        this._applyBoneCharEuler('thighL', (-1.5 * enter) * DEG, 0, sL * (3.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-1.5 * enter) * DEG, 0, sR * (3.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (3.0 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (3.0 * enter) * DEG, 0, 0, blend);
        return;
      }

      // 4. 新月（xinyue）
      if (this.charId === 'xinyue') {
        const pant = Math.sin(loopT * TAU * 1.8) * loopMix;
        const pantUp = (0.5 + 0.5 * Math.sin(loopT * TAU * 1.8)) * loopMix;
        const tremble = Math.sin(loopT * TAU * 5.2) * loopMix;

        this._applyBoneCharPosOffset('hips', 0.014 * enter, -0.045 * enter - (1 - pantUp) * 0.012, 0, blend);
        this._applyBoneCharEuler('hips', (3 * enter) * DEG, 0, (-2 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine01', (13.5 * enter + pant * 2.5) * DEG, 0, (-5.2 * enter - pant * 0.8) * DEG, blend);
        this._applyBoneCharEuler('spine02', (14.5 * enter + pant * 3.5) * DEG, 0, (-4.8 * enter - pant * 0.8) * DEG, blend);

        this._applyBoneCharEuler('neck', (-9 * enter + pant * 1.8) * DEG, 0, (2 * enter) * DEG, blend);
        this._applyBoneCharEuler('head', (-15 * enter + pant * 3.0) * DEG, (Math.sin(loopT * TAU * 0.7) * 4.5 * loopMix) * DEG, (3 * enter + pant * 1.5) * DEG, blend);

        this._applyBoneCharEuler('upperArmR', (28 * enter + pant * 1.5) * DEG, (8 * enter) * DEG, sR * (22 * enter) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-14 * enter - pant * 2.5) * DEG, 0, -sR * (100 * enter) * DEG, blend);
        this._applyBoneCharEuler('handR', (pant * 4.5) * DEG, (-70 * enter + pant * 6.0) * DEG, sR * (10 * enter) * DEG, blend);
        this._applyHandPose('R', 'hip', blend);

        const thumbMix = smoothstep(0.32, 0.72, vt);
        this._applyBoneCharEuler('upperArmL', (-56 * thumbMix + pant * 3.0) * DEG, 0, sL * (18 * thumbMix + 10 * (1 - thumbMix)) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-68 * thumbMix + pant * 3.5) * DEG, 0, sL * (6 * thumbMix) * DEG, blend);
        this._applyBoneCharEuler('handL', ((pant * 4.5 + tremble * 1.5) * thumbMix) * DEG, 0, (tremble * 2.5 * thumbMix) * DEG, blend);
        this._applyHandPose('L', thumbMix > 0.35 ? 'thumbsup' : 'limp', blend);

        this._applyBoneCharEuler('thighL', (-18 * enter - (1 - pantUp) * 2.5) * DEG, 0, sL * (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-18 * enter - (1 - pantUp) * 2.5) * DEG, 0, sR * (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (32 * enter + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (32 * enter + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        return;
      }

      // 5. 雯雯（wenwen）
      if (this.charId === 'wenwen') {
        const jumpArc = Math.sin(Math.min(1, vt / 0.6) * Math.PI);
        const beatPhase = loopT * TAU * 2.2;
        const beatSin = Math.sin(beatPhase) * loopMix;
        const hop = (0.5 - 0.5 * Math.cos(beatPhase)) * loopMix;

        this._applyBoneCharPosOffset('hips', 0, jumpArc * 0.16 + hop * 0.022, 0, blend);
        this._applyBoneCharEuler('hips', 0, 0, 0, blend);
        this._applyBoneCharEuler('spine01', (-3.2 * enter - hop * 1.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine02', (-2.8 * enter - hop * 1.2) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('neck', (-2.5 * enter + beatSin * 1.8) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('head', (-3.5 * enter + beatSin * 5.0) * DEG, 0, (beatSin * 1.5) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (-4 * enter) * DEG, 0, sL * (12 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-6 * enter) * DEG, 0, sL * (2 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', 0, 0, 0, blend);
        this._applyHandPose('L', 'salute', blend);

        this._applyBoneCharEuler('upperArmR', (-32 * enter - hop * 2.5) * DEG, (34 * enter) * DEG, sR * (84 * enter + beatSin * 2.0) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-28 * enter - hop * 2.0) * DEG, 0, sR * (24 * enter) * DEG, blend);
        this._applyBoneCharEuler('handR', (beatSin * 2.5) * DEG, (-45 * enter) * DEG, (-22 * enter) * DEG, blend);
        this._applyHandPose('R', 'salute', blend);

        const kneeElastic = (1 - hop) * loopMix;
        this._applyBoneCharEuler('thighL', (-10 * jumpArc - kneeElastic * 4.5) * DEG, 0, sL * (2.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 * jumpArc - kneeElastic * 4.5) * DEG, 0, sR * (2.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (18 * jumpArc + kneeElastic * 8.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (18 * jumpArc + kneeElastic * 8.5) * DEG, 0, 0, blend);
        return;
      }

      // 6. 河南少爷（henanshaoye）：优雅挥手致意 + 酷炫竖大拇指
      if (this.charId === 'henanshaoye') {
        const beat = Math.sin(loopT * TAU * 1.3) * loopMix;
        this._applyBoneCharPosOffset('hips', -0.015 * enter, 0, 0, blend);
        this._applyBoneCharEuler('hips', 0, -5 * DEG * enter, 2 * DEG * enter, blend);
        this._applyBoneCharEuler('spine01', -3 * DEG * enter, 3 * DEG * enter, 0, blend);
        this._applyBoneCharEuler('head', (-4 * enter + beat * 3.0) * DEG, (beat * 5.0) * DEG, (-5 * enter) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (-4 * enter) * DEG, (-8 * enter) * DEG, sL * (38 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-18 * enter) * DEG, 0, -sL * (42 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', (4 * enter) * DEG, 0, sL * (22 * enter) * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        this._applyBoneCharEuler('upperArmR', (-46 * enter) * DEG, (12 * enter) * DEG, sR * (48 * enter + beat * 6) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-44 * enter) * DEG, 0, sR * (18 * enter) * DEG, blend);
        this._applyBoneCharEuler('handR', (beat * 10) * DEG, (-30 * enter) * DEG, 0, blend);
        this._applyHandPose('R', 'thumbsup', blend);

        this._applyBoneCharEuler('thighL', (-2 * enter) * DEG, 0, sL * (6 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-2 * enter) * DEG, 0, sR * (6 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (4 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (4 * enter) * DEG, 0, 0, blend);
        return;
      }

      // 兜底默认 victory
      const jumpWave = Math.abs(Math.sin(nowSec * 7.5));
      const wave = Math.sin(nowSec * 9.0);
      pivot.position.y = jumpWave * 0.24;
      this._resetIdleExtraBones(blend);
      this._applyBoneCharEuler('spine', -0.05, 0, 0, blend);
      this._applyBoneCharEuler('head', -0.06, 0, wave * 0.06, blend);
      this._applyBoneCharEuler('upperArmL', 0.5, +sL * 0.5, sL * (1.15 + wave * 0.08), blend, baseL);
      this._applyBoneCharEuler('upperArmR', 0.5, +sR * 0.5, sR * (1.15 - wave * 0.08), blend, baseR);
      this._applyBoneCharEuler('forearmL', -1.5, 0, sL * (0.75 + wave * 0.12), blend);
      this._applyBoneCharEuler('forearmR', -1.5, 0, sR * (0.75 - wave * 0.12), blend);
      this._applyBoneCharEuler('thighL', -jumpWave * 0.22, 0, sL * 0.22, blend);
      this._applyBoneCharEuler('thighR', -jumpWave * 0.22, 0, sR * 0.22, blend);
      this._applyBoneCharEuler('calfL', jumpWave * 0.38, 0, 0, blend);
      this._applyBoneCharEuler('calfR', jumpWave * 0.38, 0, 0, blend);
    }

    resetPose() {
      this.victoryTime = 0;
      this.pushTimer = 0;
      this._lastAnimState = null;
      this.modelPivot.position.set(0, 0, 0);
      this.modelPivot.rotation.set(0, 0, 0);
      this.modelPivot.scale.set(1, 1, 1);
      Object.keys(this.rest).forEach((k) => {
        const info = this.rest[k];
        if (!info || !info.bone) return;
        info.bone.quaternion.copy(info.restLocalQ);
        info.bone.position.copy(info.restLocalPos);
      });
    }

    update(animState, dt, nowSec, extra = {}) {
      const blend = Math.min(1, Math.max(0.14, dt * 16));
      const pivot = this.modelPivot;
      const sL = this.armSideSign.L;
      const sR = this.armSideSign.R;
      const baseL = this.armDownQ.L;
      const baseR = this.armDownQ.R;

      // 更新单手推开计时器
      if (this.pushTimer > 0) {
        this.pushTimer = Math.max(0, this.pushTimer - dt);
      }

      const prevState = this._lastAnimState;
      const leftIdle = prevState === 'idle' && animState !== 'idle';
      const leftVictory = prevState === 'victory' && animState !== 'victory';
      const enteredVictory = prevState !== 'victory' && animState === 'victory';
      this._lastAnimState = animState;

      if (leftVictory) {
        this.victoryTime = 0;
        pivot.position.set(0, 0, 0);
        pivot.rotation.set(0, 0, 0);
        pivot.scale.set(1, 1, 1);
        this._resetIdleExtraBones(1.0);
      }

      if (animState === 'idle') {
        this._updateIdleByChar(dt, nowSec, blend);
        return;
      }

      if (animState === 'victory') {
        if (enteredVictory) {
          this.victoryTime = 0;
          this._resetIdleExtraBones(1.0);
        }
        this._updateVictoryByChar(dt, nowSec, blend);
        return;
      }

      const immediateReset = (leftIdle && animState !== 'walk') || leftVictory;
      this._resetIdleExtraBones(immediateReset ? 1.0 : blend, immediateReset);

      // NPC 专属状态（开场分镜说辞 / 跑道追击 / 加班失败说教）
      if (animState === 'npc_cutscene') {
        const DEG = Math.PI / 180;
        const talk = Math.sin(nowSec * 7.2);
        const bob = Math.abs(Math.sin(nowSec * 4.2));
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0, 0, 0);
        pivot.position.set(0, bob * 0.035, 0);

        this._applyBoneCharEuler('spine01', (2 + bob * 1.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine02', (2 + talk * 1.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('head', (talk * 4.5) * DEG, (Math.sin(nowSec * 2.4) * 5.0) * DEG, (3.0) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', (-26 + bob * 2) * DEG, 0, sL * 18 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-46 - bob * 3) * DEG, 0, -sL * 8 * DEG, blend);
        this._applyBoneCharEuler('handL', 0, 0, 0, blend);
        this._applyHandPose('L', 'relax', blend);

        this._applyBoneCharEuler('upperArmR', (-48 - talk * 4) * DEG, 6 * DEG, sR * 20 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-52 - talk * 12) * DEG, 0, sR * 6 * DEG, blend);
        this._applyBoneCharEuler('handR', (talk * 8) * DEG, -18 * DEG, 0, blend);
        this._applyHandPose('R', 'relax', blend);

        this._applyBoneCharEuler('thighL', -2 * DEG, 0, sL * 4 * DEG, blend);
        this._applyBoneCharEuler('thighR', -2 * DEG, 0, sR * 4 * DEG, blend);
        this._applyBoneCharEuler('calfL', 4 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 4 * DEG, 0, 0, blend);
        return;
      }

      if (animState === 'npc_chase') {
        const speed = extra.speed || 18;
        const freq = 14.0 * (speed / 18);
        this.runPhase += dt * freq;
        const s = Math.sin(this.runPhase);
        const strideAmp = 0.80;
        const armAmp = 0.68;

        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0.14, 0, -s * 0.04);
        pivot.position.set(0, Math.abs(s) * 0.10, 0);

        this._applyBoneCharEuler('spine', 0.10, -s * 0.12, 0, blend);
        this._applyBoneCharEuler('head', -0.10, s * 0.08, 0, blend);

        this._applyBoneCharEuler('thighL', s * strideAmp, 0, sL * 0.04, blend);
        this._applyBoneCharEuler('thighR', -s * strideAmp, 0, sR * 0.04, blend);
        this._applyBoneCharEuler('calfL', Math.max(0.14, (s > 0 ? s * 0.92 : -s * 0.45) + 0.18), 0, 0, blend);
        this._applyBoneCharEuler('calfR', Math.max(0.14, (s < 0 ? -s * 0.92 : s * 0.45) + 0.18), 0, 0, blend);

        this._applyBoneCharEuler('upperArmL', -s * armAmp, 0, sL * 0.16, blend, baseL);
        this._applyBoneCharEuler('upperArmR', s * (armAmp * 0.72) - 0.36, 0, sR * 0.18, blend, baseR);
        this._applyBoneCharEuler('forearmL', -0.65 - Math.max(0, -s) * 0.35, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', -0.58 - Math.max(0, s) * 0.28, 0, 0, blend);
        this._applyHandPose('L', 'run', blend);
        this._applyHandPose('R', 'run', blend);
        return;
      }

      if (animState === 'npc_scold') {
        const DEG = Math.PI / 180;
        const wag = Math.sin(nowSec * 9.5);
        const bob = Math.abs(Math.sin(nowSec * 4.8));
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0, 0, 0);
        pivot.position.set(0, 0, 0);

        this._applyBoneCharEuler('spine01', (3 + bob * 1.5) * DEG, -4 * DEG, -2 * DEG, blend);
        this._applyBoneCharEuler('spine02', (3 + wag * 1.5) * DEG, -3 * DEG, -1.5 * DEG, blend);
        this._applyBoneCharEuler('head', (2 + wag * 5.0) * DEG, 4 * DEG, (4 + wag * 2.0) * DEG, blend);

        this._applyBoneCharEuler('upperArmL', -4 * DEG, -8 * DEG, sL * 38 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', -18 * DEG, 0, -sL * 44 * DEG, blend);
        this._applyBoneCharEuler('handL', 4 * DEG, 0, sL * 24 * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        this._applyBoneCharEuler('upperArmR', (-54 - wag * 5.0) * DEG, 8 * DEG, sR * 22 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-46 - wag * 14.0) * DEG, 0, sR * 6 * DEG, blend);
        this._applyBoneCharEuler('handR', (-4 - wag * 8.0) * DEG, 0, 0, blend);
        this._applyHandPose('R', 'point', blend);

        this._applyBoneCharEuler('thighL', -2 * DEG, 0, sL * 5 * DEG, blend);
        this._applyBoneCharEuler('thighR', -2 * DEG, 0, sR * 5 * DEG, blend);
        this._applyBoneCharEuler('calfL', 4 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 4 * DEG, 0, 0, blend);
        return;
      }

      const motionHandPreset = animState === 'layflat'
        ? 'limp'
        : ((animState === 'walk' || animState === 'cutscene' || animState === 'fail') ? 'relax' : 'run');
      this._applyHandPose('L', motionHandPreset, blend);
      this._applyHandPose('R', motionHandPreset, blend);

      if (animState === 'layflat') {
        const dx = extra.dx || 0;
        const poseLerp = Math.min(1, Math.max(0.16, dt * 11));
        const wave = Math.sin(nowSec * 4.5);

        pivot.scale.set(1, 1, 1);
        const targetRotX = -Math.PI * 0.46 + Math.sin(nowSec * 3.2) * 0.04;
        const targetRotY = Math.max(-0.28, Math.min(0.28, dx * 0.14)) + Math.sin(nowSec * 2.8) * 0.08;
        const targetRotZ = Math.sin(nowSec * 4.2) * 0.08;
        const targetPosY = 0.28 + Math.sin(nowSec * 5.5) * 0.12;
        const targetPosZ = 0.72;

        pivot.rotation.x += (targetRotX - pivot.rotation.x) * poseLerp;
        pivot.rotation.y += (targetRotY - pivot.rotation.y) * poseLerp;
        pivot.rotation.z += (targetRotZ - pivot.rotation.z) * poseLerp;
        pivot.position.x = 0;
        pivot.position.y += (targetPosY - pivot.position.y) * poseLerp;
        pivot.position.z += (targetPosZ - pivot.position.z) * poseLerp;

        this._applyBoneCharEuler('spine', -0.05, 0, wave * 0.04, blend);
        this._applyBoneCharEuler('head', 0.08, Math.sin(nowSec * 2.4) * 0.10, wave * 0.05, blend);

        this._applyBoneCharEuler('upperArmL', 0.06, 0, sL * (1.42 + wave * 0.07), blend, baseL);
        this._applyBoneCharEuler('upperArmR', 0.06, 0, sR * (1.42 - wave * 0.07), blend, baseR);
        this._applyBoneCharEuler('forearmL', 0, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', 0, 0, 0, blend);

        this._applyBoneCharEuler('thighL', 0.04 + wave * 0.05, 0, sL * (0.56 + wave * 0.04), blend);
        this._applyBoneCharEuler('thighR', 0.04 - wave * 0.05, 0, sR * (0.56 - wave * 0.04), blend);
        this._applyBoneCharEuler('calfL', 0.06, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 0.06, 0, 0, blend);
        return;
      }

      pivot.position.x = 0;
      pivot.position.z = 0;

      if (animState === 'walk') {
        const walkScale = extra.walkScale !== undefined ? extra.walkScale : 1;
        const walkFreq = extra.walkFreq || 9.0;
        this.runPhase += dt * walkFreq;
        const s = Math.sin(this.runPhase);
        const strideAmp = 0.54 * walkScale;
        const armAmp = 0.44 * walkScale;

        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0.04 * walkScale, 0, -s * 0.04 * walkScale);
        pivot.position.y = Math.abs(s) * 0.055 * walkScale;

        this._applyBoneCharEuler('spine', 0.03 * walkScale, -s * 0.07 * walkScale, 0, blend);
        this._applyBoneCharEuler('head', -0.02 * walkScale, s * 0.05 * walkScale, 0, blend);

        this._applyBoneCharEuler('thighL', s * strideAmp, 0, sL * 0.04, blend);
        this._applyBoneCharEuler('thighR', -s * strideAmp, 0, sR * 0.04, blend);
        this._applyBoneCharEuler('calfL', Math.max(0.06, (s > 0 ? s * 0.56 : -s * 0.22) + 0.08) * walkScale, 0, 0, blend);
        this._applyBoneCharEuler('calfR', Math.max(0.06, (s < 0 ? -s * 0.56 : s * 0.22) + 0.08) * walkScale, 0, 0, blend);

        this._applyBoneCharEuler('upperArmL', -s * armAmp, 0, sL * 0.14, blend, baseL);
        this._applyBoneCharEuler('upperArmR', s * armAmp, 0, sR * 0.14, blend, baseR);
        this._applyBoneCharEuler('forearmL', (-0.22 - Math.max(0, -s) * 0.22) * walkScale, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', (-0.22 - Math.max(0, s) * 0.22) * walkScale, 0, 0, blend);
        return;
      }

      if (animState === 'cutscene') {
        const breath = Math.sin(nowSec * 3.5 + 1);
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0, 0, 0);
        pivot.position.y = Math.abs(breath) * 0.035;

        this._applyBoneCharEuler('spine', 0.03, 0, 0, blend);
        this._applyBoneCharEuler('head', Math.sin(nowSec * 3.5) * 0.05, 0, 0, blend);
        this._applyBoneCharEuler('upperArmL', 0.06, 0, 0, blend, baseL);
        this._applyBoneCharEuler('upperArmR', -0.06, 0, 0, blend, baseR);
        this._applyBoneCharEuler('forearmL', -0.22, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', -0.22, 0, 0, blend);
        this._applyBoneCharEuler('thighL', 0, 0, 0, blend);
        this._applyBoneCharEuler('thighR', 0, 0, 0, blend);
        this._applyBoneCharEuler('calfL', 0, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 0, 0, 0, blend);
        return;
      }

      if (animState === 'slide') {
        const dx = extra.dx || 0;
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(-1.08, 0.18, -dx * 0.14);
        pivot.position.y = 0.24;

        this._applyBoneCharEuler('spine', 0.12, 0, 0, blend);
        this._applyBoneCharEuler('head', 0.62, -0.12, 0, blend);
        this._applyBoneCharEuler('thighR', -0.24, 0, sR * 0.06, blend);
        this._applyBoneCharEuler('calfR', 0.10, 0, 0, blend);
        this._applyBoneCharEuler('thighL', 0.68, 0, sL * 0.18, blend);
        this._applyBoneCharEuler('calfL', 0.95, 0, 0, blend);
        this._applyBoneCharEuler('upperArmL', 0.28, 0, sL * 0.72, blend, baseL);
        this._applyBoneCharEuler('upperArmR', -0.35, 0, sR * 0.72, blend, baseR);
        this._applyBoneCharEuler('forearmL', -0.35, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', -0.45, 0, 0, blend);
        return;
      }

      if (animState === 'jump') {
        const velY = extra.velY || 0;
        const dx = extra.dx || 0;
        const stretch = 1 + Math.min(0.16, Math.abs(velY) * 0.011);
        pivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
        pivot.rotation.set(velY * 0.022, 0, -dx * 0.16);
        pivot.position.y = 0;

        this._applyBoneCharEuler('spine', 0.08, 0, 0, blend);
        this._applyBoneCharEuler('head', -0.06, 0, 0, blend);
        this._applyBoneCharEuler('upperArmL', -0.95, 0, sL * 0.30, blend, baseL);
        this._applyBoneCharEuler('upperArmR', -0.95, 0, sR * 0.30, blend, baseR);
        this._applyBoneCharEuler('forearmL', -0.55, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', -0.55, 0, 0, blend);
        this._applyBoneCharEuler('thighL', -0.68, 0, 0, blend);
        this._applyBoneCharEuler('calfL', 0.85, 0, 0, blend);
        this._applyBoneCharEuler('thighR', 0.42, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 0.38, 0, 0, blend);
        return;
      }

      if (animState === 'fail') {
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0.06, 0, 0);
        pivot.position.y = 0;

        this._applyBoneCharEuler('spine', 0.14, 0, 0, blend);
        this._applyBoneCharEuler('head', 0.32, 0, Math.sin(nowSec * 6) * 0.12, blend);
        this._applyBoneCharEuler('upperArmL', 0.15, 0, 0, blend, baseL);
        this._applyBoneCharEuler('upperArmR', 0.15, 0, 0, blend, baseR);
        this._applyBoneCharEuler('forearmL', -0.15, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', -0.15, 0, 0, blend);
        this._applyBoneCharEuler('thighL', 0, 0, 0, blend);
        this._applyBoneCharEuler('thighR', 0, 0, 0, blend);
        this._applyBoneCharEuler('calfL', 0, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 0, 0, 0, blend);
        return;
      }

      // 默认：run 奔跑循环（叠加小贺单手推开障碍物动作）
      const speed = extra.speed || 18;
      const dx = extra.dx || 0;
      const isSkill = !!extra.isSkill;
      const freq = 13.5 * (speed / 18);
      this.runPhase += dt * freq;
      const s = Math.sin(this.runPhase);
      const strideAmp = isSkill ? 0.92 : 0.78;
      const armAmp = isSkill ? 0.88 : 0.68;

      // 单手推开进度计算（支持内部 triggerPush 或外部 extra.pushAlpha/extra.pushSide）
      let pushAlpha = this.pushTimer > 0 ? (this.pushTimer / this.pushDuration) : 0;
      let pushSide = this.pushSide;
      if (typeof extra.pushAlpha === 'number' && extra.pushAlpha > pushAlpha) {
        pushAlpha = Math.max(0, Math.min(1, extra.pushAlpha));
        if (extra.pushSide === -1 || extra.pushSide === 1) pushSide = extra.pushSide;
      }
      const isPushing = pushAlpha > 0.01;
      const pushProgress = 1 - pushAlpha; // 0 -> 1
      const pushStrike = isPushing ? Math.sin(pushProgress * Math.PI) : 0;
      const pushSweep = isPushing ? Math.min(1, pushProgress * 1.45) : 0;

      pivot.scale.set(1, 1, 1);
      pivot.rotation.set(
        isSkill ? 0.22 : 0.10,
        isPushing ? -pushSide * 0.22 * pushStrike : 0,
        -dx * 0.18 + (isPushing ? -pushSide * 0.12 * pushStrike : 0)
      );
      pivot.position.y = Math.abs(s) * 0.10;

      this._applyBoneCharEuler(
        'spine',
        isSkill ? 0.16 : 0.08,
        -s * 0.12 + (isPushing ? -pushSide * 0.34 * pushStrike : 0),
        0,
        blend
      );
      this._applyBoneCharEuler(
        'head',
        isSkill ? -0.16 : -0.08,
        s * 0.08 + (isPushing ? pushSide * 0.18 * pushStrike : 0),
        0,
        blend
      );

      this._applyBoneCharEuler('thighL', s * strideAmp, 0, 0, blend);
      this._applyBoneCharEuler('thighR', -s * strideAmp, 0, 0, blend);
      this._applyBoneCharEuler('calfL', Math.max(0.14, (s > 0 ? s * 0.92 : -s * 0.45) + 0.18), 0, 0, blend);
      this._applyBoneCharEuler('calfR', Math.max(0.14, (s < 0 ? -s * 0.92 : s * 0.45) + 0.18), 0, 0, blend);

      if (isPushing) {
        const pushBlend = Math.min(1, dt * 26);
        if (pushSide < 0) {
          // 左手单手大力向左侧外推障碍
          this._applyBoneCharEuler(
            'upperArmL',
            -1.15 * pushStrike,
            -0.35 * pushSweep,
            sL * (0.28 + 0.92 * pushSweep),
            pushBlend,
            baseL
          );
          this._applyBoneCharEuler('forearmL', -0.16 * pushStrike, 0, -sL * 0.12 * pushStrike, pushBlend);
          this._applyBoneCharEuler('handL', -0.35 * pushStrike, 0, sL * 0.22 * pushStrike, pushBlend);
          this._applyHandPose('L', 'push', pushBlend);

          // 右手自然向后收拢维持平衡
          this._applyBoneCharEuler('upperArmR', s * armAmp + 0.24 * pushStrike, 0, sR * 0.14, blend, baseR);
          this._applyBoneCharEuler('forearmR', -0.65 - Math.max(0, s) * 0.35, 0, 0, blend);
        } else {
          // 右手单手大力向右侧外推障碍
          this._applyBoneCharEuler(
            'upperArmR',
            -1.15 * pushStrike,
            0.35 * pushSweep,
            sR * (0.28 + 0.92 * pushSweep),
            pushBlend,
            baseR
          );
          this._applyBoneCharEuler('forearmR', -0.16 * pushStrike, 0, -sR * 0.12 * pushStrike, pushBlend);
          this._applyBoneCharEuler('handR', -0.35 * pushStrike, 0, sR * 0.22 * pushStrike, pushBlend);
          this._applyHandPose('R', 'push', pushBlend);

          // 左手自然向后收拢维持平衡
          this._applyBoneCharEuler('upperArmL', -s * armAmp + 0.24 * pushStrike, 0, sL * 0.14, blend, baseL);
          this._applyBoneCharEuler('forearmL', -0.65 - Math.max(0, -s) * 0.35, 0, 0, blend);
        }
      } else {
        this._applyBoneCharEuler('upperArmL', -s * armAmp, 0, sL * 0.08, blend, baseL);
        this._applyBoneCharEuler('upperArmR', s * armAmp, 0, sR * 0.08, blend, baseR);
        this._applyBoneCharEuler('forearmL', -0.65 - Math.max(0, -s) * 0.35, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', -0.65 - Math.max(0, s) * 0.35, 0, 0, blend);
      }
    }
  }

  function computeSkinnedBox3(root) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();

    root.traverse((child) => {
      if (!child.isMesh || !child.geometry || !child.geometry.attributes.position) return;
      const pos = child.geometry.attributes.position;
      const isSkinned = child.isSkinnedMesh && child.skeleton && typeof child.boneTransform === 'function';
      if (isSkinned) child.skeleton.update();

      const step = pos.count > 3000 ? 2 : 1;
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i);
        if (isSkinned) child.boneTransform(i, v);
        v.applyMatrix4(child.matrixWorld);
        box.expandByPoint(v);
      }
    });

    return box.isEmpty() ? new THREE.Box3().setFromObject(root) : box;
  }

  function normalizeLoadedModel(rawModel, charId) {
    const wrapper = new THREE.Group();
    const orientGroup = new THREE.Group();
    orientGroup.rotation.order = 'YXZ';
    orientGroup.rotation.set(CONFIG.facingOffsetX, CONFIG.facingOffsetY, 0);
    orientGroup.add(rawModel);
    wrapper.add(orientGroup);

    let hasAnyMap = false;
    rawModel.traverse((child) => {
      if (!child.isMesh) return;
      child.frustumCulled = false;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m) return;
        if (m.map) {
          hasAnyMap = true;
          m.color.setHex(0xffffff);
          if (m.emissive) {
            m.emissive.setHex(0xffffff);
            m.emissiveMap = m.map;
            m.emissiveIntensity = 0.22;
          }
        }
        if (m.isMeshStandardMaterial) {
          m.metalness = 0.05;
          m.roughness = Math.max(0.65, m.roughness || 0.78);
        } else if (m.isMeshPhongMaterial) {
          m.shininess = 12;
          if (m.specular) m.specular.setHex(0x1a1a1a);
        }
        if (m.transparent && !m.alphaMap && (m.opacity === undefined || m.opacity >= 0.99)) {
          m.transparent = false;
          m.depthWrite = true;
        }
        m.skinning = !!child.isSkinnedMesh;
        m.needsUpdate = true;
      });
    });

    if (!hasAnyMap && CONFIG.fallbackDiffuse) {
      const texLoader = new THREE.TextureLoader();
      texLoader.load(CONFIG.fallbackDiffuse, (tex) => {
        rawModel.traverse((child) => {
          if (!child.isMesh) return;
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m && !m.map) {
              m.map = tex;
              m.color.setHex(0xffffff);
              if (m.emissive) {
                m.emissive.setHex(0xffffff);
                m.emissiveMap = tex;
                m.emissiveIntensity = 0.22;
              }
              m.needsUpdate = true;
            }
          });
        });
      });
    }

    wrapper.updateMatrixWorld(true);
    const box = computeSkinnedBox3(orientGroup);
    const size = new THREE.Vector3();
    box.getSize(size);
    const extraScale = (CONFIG.scaleOverrides && CONFIG.scaleOverrides[charId]) || 1.0;
    const scale = (size.y > 0.001 ? CONFIG.targetHeight / size.y : 0.014) * extraScale;
    orientGroup.scale.multiplyScalar(scale);

    wrapper.updateMatrixWorld(true);
    const scaledBox = computeSkinnedBox3(orientGroup);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    orientGroup.position.x -= center.x;
    orientGroup.position.y -= scaledBox.min.y;
    orientGroup.position.z -= center.z;

    console.log(`[Xiaohe3D:${charId}] 扶正并归一化完成，包围盒尺寸:`, {
      w: +(scaledBox.max.x - scaledBox.min.x).toFixed(2),
      h: +(scaledBox.max.y - scaledBox.min.y).toFixed(2),
      d: +(scaledBox.max.z - scaledBox.min.z).toFixed(2)
    });

    return wrapper;
  }

  function createManagedLoader(isFbx) {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      if (
        isFbx &&
        /\.(png|jpe?g|webp)$/i.test(url) &&
        !url.includes('.fbm') &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:')
      ) {
        const fileName = url.split(/[\\/]/).pop();
        return CONFIG.fbmFallbackDir + fileName;
      }
      return url;
    });

    if (isFbx) {
      return new THREE.FBXLoader(manager);
    }

    const loader = new THREE.GLTFLoader(manager);
    if (THREE.DRACOLoader) {
      const dracoLoader = new THREE.DRACOLoader();
      dracoLoader.setDecoderPath('./libs/draco/');
      loader.setDRACOLoader(dracoLoader);
    }
    return loader;
  }

  function normalizeVehicleModel(rawModel) {
    const wrapper = new THREE.Group();
    const orientGroup = new THREE.Group();
    orientGroup.rotation.order = 'YXZ';
    orientGroup.rotation.set(0, CONFIG.vehicle.facingY || 0, 0);
    orientGroup.add(rawModel);
    wrapper.add(orientGroup);

    rawModel.traverse((child) => {
      if (!child.isMesh) return;
      child.frustumCulled = false;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m) return;
        if (m.map) {
          m.color.setHex(0xffffff);
          if (m.emissive) {
            m.emissive.setHex(0xffffff);
            m.emissiveMap = m.map;
            m.emissiveIntensity = 0.18;
          }
        }
        if (m.isMeshStandardMaterial) {
          // 无环境贴图场景下压低金属度，防止黑色车漆发死黑
          m.metalness = Math.min(0.25, m.metalness || 0.18);
          m.roughness = Math.max(0.52, m.roughness || 0.62);
        }
        if (m.transparent && !m.alphaMap && (m.opacity === undefined || m.opacity >= 0.99)) {
          m.transparent = false;
          m.depthWrite = true;
        }
        m.needsUpdate = true;
      });
    });

    // 按车长/车宽自动归一化，并将车底贴齐地面 y = 0、水平居中
    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(orientGroup);
    const size = new THREE.Vector3();
    box.getSize(size);

    const targetLen = CONFIG.vehicle.targetLength || 2.55;
    const maxWidth = CONFIG.vehicle.maxWidth || 1.72;
    const baseLen = size.z > 0.001 ? size.z : Math.max(size.x, size.y, 1);
    let scale = targetLen / baseLen;
    if (size.x * scale > maxWidth) {
      scale = maxWidth / size.x;
    }
    scale *= (CONFIG.vehicle.scaleMultiplier || 1.0);
    orientGroup.scale.multiplyScalar(scale);

    wrapper.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(orientGroup);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    orientGroup.position.x -= center.x;
    orientGroup.position.y -= scaledBox.min.y;
    orientGroup.position.z -= center.z;

    console.log('[Xiaohe3D:vehicle] 沃尔沃 GLB 归一化完成，包围盒尺寸:', {
      w: +(scaledBox.max.x - scaledBox.min.x).toFixed(2),
      h: +(scaledBox.max.y - scaledBox.min.y).toFixed(2),
      d: +(scaledBox.max.z - scaledBox.min.z).toFixed(2)
    });

    return wrapper;
  }

  function createGlbVolvoCarMesh(template) {
    const carGroup = new THREE.Group();
    const chassis = new THREE.Group();
    carGroup.add(chassis);

    const cloned = template.clone(true);
    cloned.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      obj.frustumCulled = false;
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((m) => (m ? m.clone() : m))
        : obj.material.clone();
    });
    chassis.add(cloned);

    // 保留撞车安全气囊特效球，兼容 triggerVehicleAirbag()
    const airbag = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 14),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 })
    );
    airbag.position.set(0, 1.15, 0.35);
    airbag.visible = false;
    chassis.add(airbag);

    carGroup.userData = {
      chassis,
      wheels: [],
      airbag,
      wheelAngle: 0,
      airbagTimer: 0,
      isGlbVehicle: true
    };
    return carGroup;
  }

  function preloadVehicle(onDone) {
    const url = CONFIG.vehicle && CONFIG.vehicle.url;
    if (!url || cachedVehicleTemplate || vehicleLoadState.loading || !THREE.GLTFLoader) {
      if (typeof onDone === 'function') onDone();
      return;
    }

    vehicleLoadState.started = true;
    vehicleLoadState.loading = true;
    vehicleLoadState.failed = false;

    const loader = createManagedLoader(false);
    loader.load(
      url,
      (asset) => {
        cachedVehicleTemplate = normalizeVehicleModel(asset.scene);
        vehicleLoadState.loading = false;
        vehicleLoadState.failed = false;
        console.log('[Xiaohe3D:vehicle] 黑色沃尔沃 GLB 加载成功:', url);
        activeWrappers.forEach((w) => {
          if (typeof w._mountVehicleGlb === 'function') w._mountVehicleGlb();
        });
        if (typeof onDone === 'function') onDone();
      },
      undefined,
      (err) => {
        vehicleLoadState.loading = false;
        vehicleLoadState.failed = true;
        console.warn('[Xiaohe3D:vehicle] 沃尔沃 GLB 加载失败，回退程序化模型:', url, err);
        if (typeof onDone === 'function') onDone();
      }
    );
  }

  function hasModel(charId) {
    return Array.isArray(CONFIG.models[charId]) && CONFIG.models[charId].length > 0;
  }

  function preloadOne(charId, notifyFn, onDone) {
    if (!hasModel(charId)) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    if (!loadStates[charId]) {
      loadStates[charId] = { started: false, failed: false, loading: false };
    }
    const state = loadStates[charId];
    if (cachedTemplates[charId] || state.loading) {
      if (typeof onDone === 'function') onDone();
      return;
    }

    state.started = true;
    state.failed = false;
    state.loading = true;

    const paths = CONFIG.models[charId];
    let pathIdx = 0;
    let retryCount = 0;
    const MAX_RETRY = 2;

    const finish = () => {
      if (typeof onDone === 'function') onDone();
    };

    const tryNext = () => {
      if (pathIdx >= paths.length) {
        state.loading = false;
        state.failed = true;
        finish();
        return;
      }

      const url = paths[pathIdx];
      const isFbx = /\.fbx$/i.test(url);
      if ((isFbx && !THREE.FBXLoader) || (!isFbx && !THREE.GLTFLoader)) {
        pathIdx++;
        retryCount = 0;
        return tryNext();
      }

      const loader = createManagedLoader(isFbx);
      loader.load(
        url,
        (asset) => {
          const raw = isFbx ? asset : asset.scene;
          cachedTemplates[charId] = normalizeLoadedModel(raw, charId);
          state.loading = false;
          state.failed = false;
          console.log(`[Xiaohe3D:${charId}] 3D 模型加载成功:`, url);
          activeWrappers.forEach((w) => {
            if (w._charId === charId) w._mount3DModel();
          });
          finish();
        },
        undefined,
        (err) => {
          console.warn(`[Xiaohe3D:${charId}] 加载异常(${retryCount + 1}/${MAX_RETRY + 1}):`, url, err);
          if (retryCount < MAX_RETRY) {
            retryCount++;
            setTimeout(tryNext, 1200);
          } else {
            pathIdx++;
            retryCount = 0;
            tryNext();
          }
        }
      );
    };

    tryNext();
  }

  function preload(notifyFn, charId) {
    const targetId =
      charId ||
      (typeof saveData !== 'undefined' && saveData.selectedChar) ||
      'xiaohe';

    const restIds = Object.keys(CONFIG.models).filter((id) => id !== targetId);
    const loadNextIdle = () => {
      if (!restIds.length) {
        preloadVehicle();
        return;
      }
      const nextId = restIds.shift();
      setTimeout(() => preloadOne(nextId, null, loadNextIdle), 600);
    };

    if (targetId === 'henanshaoye') preloadVehicle();
    preloadOne(targetId, notifyFn, loadNextIdle);
  }

  function wrapCharacter(fallbackChar, charId = 'xiaohe') {
    const modelPivot = new THREE.Group();
    fallbackChar.root.add(modelPivot);

    const wrapper = {
      root: fallbackChar.root,
      parts: fallbackChar.parts,
      _charId: charId,
      _mounted: false,
      _rig: null,
      _modelPivot: modelPivot,
      _vehiclePivot: null,
      _vehicleMode: false,

      _mount3DModel() {
        const template = cachedTemplates[charId];
        if (this._mounted || !template) return;
        const cloned = THREE.SkeletonUtils
          ? THREE.SkeletonUtils.clone(template)
          : template.clone(true);

        cloned.traverse((obj) => {
          if (!obj.isMesh || !obj.material) return;
          obj.frustumCulled = false;
          obj.material = Array.isArray(obj.material)
            ? obj.material.map((m) => (m ? m.clone() : m))
            : obj.material.clone();
        });

        modelPivot.add(cloned);
        fallbackChar.parts.bodyPivot.visible = false;
        if (this._vehicleMode) modelPivot.visible = false;
        this.parts = Object.assign({}, fallbackChar.parts, { bodyPivot: modelPivot });
        this._rig = new XiaoheRigController(modelPivot, cloned, charId);
        this._mounted = true;
      },

      /**
       * 触发小贺单手随机推开障碍动作
       * @param {number} [side] -1 左手，1 右手；省略则随机
       * @param {number} [duration=0.36]
       */
      triggerPush(side, duration = 0.36) {
        const chosen = (side === -1 || side === 1) ? side : (Math.random() < 0.5 ? -1 : 1);
        if (this._mounted && this._rig) {
          this._rig.triggerPush(chosen, duration);
        }
        return chosen;
      },

      _mountVehicleGlb() {
        if (!cachedVehicleTemplate) return;
        if (this._vehiclePivot && this._vehiclePivot.userData && this._vehiclePivot.userData.isGlbVehicle) {
          return;
        }
        const wasVisible = !!(this._vehiclePivot && this._vehiclePivot.visible);
        if (this._vehiclePivot && this._vehiclePivot.parent) {
          this._vehiclePivot.parent.remove(this._vehiclePivot);
        }
        this._vehiclePivot = createGlbVolvoCarMesh(cachedVehicleTemplate);
        this._vehiclePivot.visible = wasVisible || this._vehicleMode;
        fallbackChar.root.add(this._vehiclePivot);
      },

      /**
       * 切换河南少爷的“黑色沃尔沃小汽车”变身形态
       * @param {boolean} enabled
       */
      setVehicleMode(enabled) {
        this._vehicleMode = !!enabled;
        if (this._vehicleMode) {
          if (!this._vehiclePivot) {
            this._vehiclePivot = cachedVehicleTemplate
              ? createGlbVolvoCarMesh(cachedVehicleTemplate)
              : createVolvoCarMesh();
            fallbackChar.root.add(this._vehiclePivot);
          } else if (cachedVehicleTemplate && (!this._vehiclePivot.userData || !this._vehiclePivot.userData.isGlbVehicle)) {
            this._mountVehicleGlb();
          }
          if (!cachedVehicleTemplate && !vehicleLoadState.loading && !vehicleLoadState.failed) {
            preloadVehicle();
          }
          this._vehiclePivot.visible = true;
          this._vehiclePivot.rotation.set(0, 0, 0);
          this._vehiclePivot.position.set(0, 0, 0);
          if (this._vehiclePivot.userData && this._vehiclePivot.userData.airbag) {
            this._vehiclePivot.userData.airbag.visible = false;
            this._vehiclePivot.userData.airbagTimer = 0;
          }
          modelPivot.visible = false;
          fallbackChar.parts.bodyPivot.visible = false;
        } else {
          if (this._vehiclePivot) this._vehiclePivot.visible = false;
          if (this._mounted) {
            modelPivot.visible = true;
            fallbackChar.parts.bodyPivot.visible = false;
          } else {
            fallbackChar.parts.bodyPivot.visible = true;
          }
        }
      },

      /**
       * 沃尔沃撞车时触发安全气囊短暂弹出视觉效果
       */
      triggerVehicleAirbag() {
        if (this._vehiclePivot && this._vehiclePivot.userData && this._vehiclePivot.userData.airbag) {
          this._vehiclePivot.userData.airbag.visible = true;
          this._vehiclePivot.userData.airbagTimer = 0.45;
        }
      },

      setMood(mood) {
        if (!this._mounted && typeof fallbackChar.setMood === 'function') {
          fallbackChar.setMood(mood);
        }
      },

      setGhost(isGhost) {
        if (!this._mounted) {
          if (typeof fallbackChar.setGhost === 'function') fallbackChar.setGhost(isGhost);
          return;
        }
        modelPivot.traverse((obj) => {
          if (!obj.isMesh || !obj.material || obj.userData._isGhostDepthPass) return;

          if (isGhost && !obj.userData._ghostDepthMesh) {
            const depthMat = new THREE.MeshBasicMaterial({
              colorWrite: false,
              depthWrite: true,
              side: THREE.FrontSide,
              skinning: !!obj.isSkinnedMesh
            });
            const depthMesh = obj.isSkinnedMesh
              ? new THREE.SkinnedMesh(obj.geometry, depthMat)
              : new THREE.Mesh(obj.geometry, depthMat);
            if (obj.isSkinnedMesh && obj.skeleton) {
              depthMesh.bind(obj.skeleton, obj.bindMatrix);
            }
            depthMesh.position.copy(obj.position);
            depthMesh.quaternion.copy(obj.quaternion);
            depthMesh.scale.copy(obj.scale);
            depthMesh.frustumCulled = false;
            depthMesh.renderOrder = 1;
            depthMesh.userData._isGhostDepthPass = true;
            if (obj.parent) obj.parent.add(depthMesh);
            obj.userData._ghostDepthMesh = depthMesh;
          }

          if (obj.userData._ghostDepthMesh) {
            obj.userData._ghostDepthMesh.visible = isGhost;
          }

          obj.renderOrder = isGhost ? 2 : 0;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (!m) return;
            m.transparent = isGhost;
            m.opacity = isGhost ? 0.42 : 1.0;
            m.depthWrite = !isGhost;
            if (isGhost) m.side = THREE.FrontSide;
            m.needsUpdate = true;
          });
        });
      },

      resetPose() {
        this.setVehicleMode(false);
        if (this._mounted && this._rig) {
          this._rig.resetPose();
        }
      },

      updateAnim(animState, dt, nowSec, extra = {}) {
        // 黑色沃尔沃驾驶态动画（车轮高速滚动 + 发动机轻微起伏 + 变道转向倾角）
        if (this._vehicleMode || animState === 'drive') {
          if (!this._vehiclePivot) this.setVehicleMode(true);
          const car = this._vehiclePivot;
          const ud = car.userData;
          const speed = extra.speed || 22;
          const dx = extra.dx || 0;

          ud.wheelAngle += dt * speed * 1.4;
          for (let i = 0; i < ud.wheels.length; i++) {
            ud.wheels[i].rotation.x = ud.wheelAngle;
          }
          // 发动机怠速与颠簸微震 + 变道转向侧倾
          ud.chassis.position.y = Math.sin(nowSec * 28) * 0.015;
          car.rotation.y += (-dx * 0.18 - car.rotation.y) * Math.min(1, dt * 12);
          car.rotation.z += (dx * 0.08 - car.rotation.z) * Math.min(1, dt * 12);

          if (ud.airbagTimer > 0) {
            ud.airbagTimer = Math.max(0, ud.airbagTimer - dt);
            const pop = 1 + Math.sin((1 - ud.airbagTimer / 0.45) * Math.PI) * 0.35;
            ud.airbag.scale.setScalar(pop);
            if (ud.airbagTimer <= 0) ud.airbag.visible = false;
          }
          return true;
        }

        if (this._mounted && this._rig) {
          this._rig.update(animState, dt, nowSec, extra);
          return true;
        }
        return false;
      }
    };

    activeWrappers.forEach((w) => {
      if (w._mounted && !w.root.parent) activeWrappers.delete(w);
    });
    activeWrappers.add(wrapper);

    if (hasModel(charId)) {
      const state = loadStates[charId];
      if (cachedTemplates[charId]) {
        wrapper._mount3DModel();
      } else if (!state || !state.loading) {
        preloadOne(charId);
      }
    }
    if (charId === 'henanshaoye') {
      preloadVehicle();
    }
    return wrapper;
  }

  return {
    config: CONFIG,
    hasModel,
    preload,
    preloadVehicle,
    wrapCharacter,
    createVolvoCarMesh
  };
})();