/* ==========================================================================
   多角色 3D 模型加载与程序化骨骼动画控制引擎（兼容 Xiaohe3D 接口）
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
      xinyue: 1.0, // 如果归一化后还想微调大小，直接改这个倍率，比如 0.95
      yangyu: 0.92,
      xiaojiao: 0.98,
      wenwen: 1,
      najie: 1.02
    },
  };

  // 按角色 ID 分桶缓存模板与加载状态
  const cachedTemplates = {};   // { xiaohe: THREE.Group, xinyue: THREE.Group }
  const loadStates = {};        // { xiaohe: { started, failed }, ... }
  const activeWrappers = new Set();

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

      this._tmpEuler = new THREE.Euler();
      this._tmpCharQ = new THREE.Quaternion();
      this._tmpTargetQ = new THREE.Quaternion();
      this._tmpAuxQ = new THREE.Quaternion();
      this._tmpAuxQ2 = new THREE.Quaternion();
      this._tmpVec = new THREE.Vector3();
      this._tmpTargetPos = new THREE.Vector3();

      this._detectAndCacheBones();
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

      // 手掌法线（指向握拳掌心内侧）：左手 af × at，右手 at × af
      const ap = new THREE.Vector3();
      if (s > 0) ap.crossVectors(af, at);
      else ap.crossVectors(at, af);
      if (ap.lengthSq() < 1e-8) ap.set(0, -1, 0);
      else ap.normalize();

      // 任意初始手掌朝向（T-Pose 掌心朝下 / A-Pose 掌心朝前）统一的弯曲轴与张开轴
      const curlAxis = at.clone().multiplyScalar(-s);   // +curlRad 令手指弯向掌心 ap
      const splayAxis = ap.clone().multiplyScalar(s);   // +splayRad 令手指朝拇指侧 at 张开
      const thumbFoldAxis = af.clone().multiplyScalar(s);     // +angle 令拇指向掌心折入
      const thumbAcrossAxis = ap.clone().multiplyScalar(-s);  // +angle 令拇指横跨掌心向小指靠拢

      this.handFrame[sideKey] = { af, at, ap, curlAxis, splayAxis, thumbFoldAxis, thumbAcrossAxis };

      // 校验经过 armDownQ 垂放后，手掌是否因模型初始 A-Pose 旋后而偏离自然内扣（标准为 [-s, 0, 0]）
      const apDown = ap.clone().applyQuaternion(this.armDownQ[sideKey]);
      const curTwist = Math.atan2(s * apDown.z, -s * apDown.x);
      if (Math.abs(curTwist) > 0.38) {
        // 将旋正角度 50%/50% 均摊给前臂与手腕，避免手腕蒙皮拧麻花，同时统一所有手势朝向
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
        // 节1：向掌心折入 + 横跨掌心 + 轻度向掌心卷曲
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

      // 其余四指：围绕自动标定的真实指关节轴 curlAxis 弯曲入掌心，围绕 splayAxis 控制指缝开合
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
        // 跑步/跳跃/滑铲时的自然半握拳，避免初始张指模型在跑酷中僵硬摊掌
        this._applyFingerCurl(sideKey, 'thumb', 0.56, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.72, -0.06, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.80, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.86, 0.04, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.90, 0.08, blend);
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
        // 食指点指说教（BOSS 追上加班结算手势）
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
        // 疲惫松弛微曲，同时轻微收拢指缝，避免初始张指模型显得僵硬
        this._applyFingerCurl(sideKey, 'thumb', 0.20, 0, blend);
        this._applyFingerCurl(sideKey, 'index', 0.26, -0.06, blend);
        this._applyFingerCurl(sideKey, 'mid', 0.30, 0, blend);
        this._applyFingerCurl(sideKey, 'ring', 0.34, 0.04, blend);
        this._applyFingerCurl(sideKey, 'pinky', 0.36, 0.08, blend);
      } else {
        // relax：日常自然放松微曲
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

      // 1. 小贺（xiaohe）：洒脱个性、搞怪调皮 —— 单手叉腰 + 歪头踩节拍 + 右手比耶摇晃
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

        // 左手叉腰：Q版外衣偏宽，上臂外展留足边距，手掌轻搭在左腰外侧，避免穿入外套
        this._applyBoneCharEuler('upperArmL', -4 * DEG, -8 * DEG, sL * (40 * DEG), blend, baseL);
        this._applyBoneCharEuler('forearmL', (-18 - bounce * 2) * DEG, 0, -sL * 44 * DEG, blend);
        this._applyBoneCharEuler('handL', 4 * DEG, 0, sL * 24 * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        // 右手搞怪比耶：Q版大头宽约 ±0.39，上臂充分外展并前抬，使手掌与V指完整露在右脸/右耳外侧不穿模
        this._applyBoneCharEuler('upperArmR', (-32 - bounce * 2.5) * DEG, -8 * DEG, sR * (58 + beat * 3) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-58 - beat * 3.5) * DEG, 0, sR * 28 * DEG, blend);
        this._applyBoneCharEuler('handR', (-6 + beat * 4) * DEG, 105 * DEG, (beat * 12) * DEG, blend);
        this._applyHandPose('R', 'peace', blend);

        // 腿部微开站稳，膝盖随节拍极其轻微弹性屈伸
        this._applyBoneCharEuler('thighL', (-3 - bounce * 3.5) * DEG, 0, sL * 7 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-2 - bounce * 2.5) * DEG, 0, sR * 5 * DEG, blend);
        this._applyBoneCharEuler('calfL', (6 + bounce * 6.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (5 + bounce * 5.0) * DEG, 0, 0, blend);
        return;
      }

      // 2. 小焦（xiaojiao）：消极颓废、彻底摆烂 —— 含胸驼背 + 垂头丧气 + 面条垂臂晃荡
      if (this.charId === 'xiaojiao') {
        const breath = Math.sin(nowSec * TAU * 0.45);
        const exhale = 0.5 - 0.5 * breath; // 呼气时塌陷
        const sighShake = Math.sin(nowSec * TAU * 0.22);
        const armLag = Math.sin(nowSec * TAU * 0.45 - 0.65);

        this._applyBoneCharPosOffset('hips', 0, -0.036 - exhale * 0.016, 0, blend);
        this._applyBoneCharEuler('hips', 3 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine01', (7.5 + exhale * 2.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine02', (8.5 + exhale * 2.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('neck', (7 + exhale * 1.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('head', (14 + exhale * 3.0) * DEG, (sighShake * 6.0) * DEG, (sighShake * 2.5) * DEG, blend);

        // 双臂自然垂放在裤腿外侧（保留外展余量与微前倾，避免穿入宽松裤腿），随慢呼吸惯性 ±4° 晃荡
        this._applyBoneCharEuler('upperArmL', (-16 + breath * 3.5) * DEG, 0, sL * 10 * DEG, blend, baseL);
        this._applyBoneCharEuler('upperArmR', (-16 + breath * 3.5) * DEG, 0, sR * 10 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmL', (-10 + armLag * 4.0) * DEG, 0, sL * 2 * DEG, blend);
        this._applyBoneCharEuler('forearmR', (-10 + armLag * 4.0) * DEG, 0, sR * 2 * DEG, blend);
        this._applyBoneCharEuler('handL', (10 + armLag * 4.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('handR', (10 + armLag * 4.0) * DEG, 0, 0, blend);
        this._applyHandPose('L', 'relax', blend);
        this._applyHandPose('R', 'relax', blend);

        // 双膝微屈略内扣，随慢呼吸小幅沉浮
        this._applyBoneCharEuler('thighL', (-10 - exhale * 3.0) * DEG, -4 * DEG, -sL * 3.5 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 - exhale * 3.0) * DEG, 4 * DEG, -sR * 3.5 * DEG, blend);
        this._applyBoneCharEuler('calfL', (16 + exhale * 4.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (16 + exhale * 4.5) * DEG, 0, 0, blend);
        return;
      }

      // 3. 洋芋（yangyu）：淡定从容、带薪摸鱼 —— 左手背身后 + 右手端咖啡定时小酌 + 淡定望风
      if (this.charId === 'yangyu') {
        const sway = Math.sin(nowSec * TAU * 0.8);
        const breath = Math.sin(nowSec * TAU * 0.4);

        // 每 ~3.8s 淡定望风：左看 15° -> 回正 -> 右看 15° -> 回正
        const lookPeriod = 7.6;
        const lt = nowSec % lookPeriod;
        let headYawDeg = 0;
        if (lt >= 1.2 && lt < 3.4) {
          headYawDeg = 15 * smoothstep(1.2, 1.9, lt) * (1 - smoothstep(2.7, 3.4, lt));
        } else if (lt >= 4.8 && lt < 7.0) {
          headYawDeg = -15 * smoothstep(4.8, 5.5, lt) * (1 - smoothstep(6.3, 7.0, lt));
        }

        // 每 ~4.2s 触发一次平滑端杯小酌（靠近嘴边停留 0.8s 后缓缓放回）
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

        // 左手自然下垂并向后背在左后腰外侧（避免穿入腰胯）
        this._applyBoneCharEuler('upperArmL', (38 + breath * 1.2) * DEG, -8 * DEG, sL * 12 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-14 - breath * 2.0) * DEG, 0, -sL * 18 * DEG, blend);
        this._applyBoneCharEuler('handL', 6 * DEG, 0, sL * 10 * DEG, blend);
        this._applyHandPose('L', 'relax', blend);

        // 右手端冰美式在右胸前外侧，周期性缓缓抬至下巴前方小酌（与脸部/下巴保持安全前距）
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

        // 腿部稳如泰山
        this._applyBoneCharEuler('thighL', -1.5 * DEG, 0, sL * 3.5 * DEG, blend);
        this._applyBoneCharEuler('thighR', -1.5 * DEG, 0, sR * 3.5 * DEG, blend);
        this._applyBoneCharEuler('calfL', 3.0 * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', 3.0 * DEG, 0, 0, blend);
        return;
      }

      // 4. 新月（xinyue）：扶腰腰疼、瘫软无力 —— 右手紧扶后腰 + 弯腰左侧倾 + 左手瘫垂 + 喘气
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

        // 右手紧扶后腰：上臂向后外展，前臂大幅向内弯折贴近右侧后腰，掌心朝前轻贴腰部并随呼吸微揉
        this._applyBoneCharEuler('upperArmR', (28 + pant * 1.2) * DEG, 8 * DEG, sR * 22 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-14 - pant * 2.0) * DEG, 0, -sR * 100 * DEG, blend);
        this._applyBoneCharEuler('handR', (pant * 4.0) * DEG, (-70 + pant * 5.0) * DEG, sR * 10 * DEG, blend);
        this._applyHandPose('R', 'hip', blend);

        // 左手瘫软无力垂在身侧外缘（留出腿胯边距不穿模），手腕下垂约 20°，五指松散微张随喘息晃动
        this._applyBoneCharEuler('upperArmL', (-12 + armLag * 3.5) * DEG, 0, sL * 12 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-10 + armLag * 4.5) * DEG, 0, sL * 4 * DEG, blend);
        this._applyBoneCharEuler('handL', (20 + armLag * 6.0) * DEG, 0, 0, blend);
        this._applyHandPose('L', 'limp', blend);

        // 双膝发软明显微屈（Thigh 前倾 10°，Calf 后屈 18°）
        this._applyBoneCharEuler('thighL', (-10 - (1 - pantUp) * 2.5) * DEG, 0, sL * 4 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 - (1 - pantUp) * 2.5) * DEG, 0, sR * 4 * DEG, blend);
        this._applyBoneCharEuler('calfL', (18 + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (18 + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        return;
      }

      // 5. 雯雯（wenwen）：干劲十足、元气满满 —— 双拳加油 + 挺胸抬头 + 2.2Hz 原地小弹跳
      if (this.charId === 'wenwen') {
        const phase = nowSec * TAU * 2.2;
        const beatSin = Math.sin(phase);
        const hop = 0.5 - 0.5 * Math.cos(phase); // 2.2 Hz 干脆弹跳波
        const punchWave = Math.sin(phase - 0.35);

        // 间隔性精神小幅左右转头（±10°）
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

        // 双拳加油：上臂充分前抬并外展，前臂屈肘使双拳位于胸前偏外且远低于下巴（避免穿入脸颊/长发）
        this._applyBoneCharEuler('upperArmL', (-54 - punchWave * 5) * DEG, 0, sL * 18 * DEG, blend, baseL);
        this._applyBoneCharEuler('upperArmR', (-54 + punchWave * 5) * DEG, 0, sR * 18 * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmL', (-46 - punchWave * 8) * DEG, -12 * DEG, -sL * 2 * DEG, blend);
        this._applyBoneCharEuler('forearmR', (-46 + punchWave * 8) * DEG, 12 * DEG, -sR * 2 * DEG, blend);
        this._applyBoneCharEuler('handL', (-4 - punchWave * 6) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('handR', (-4 + punchWave * 6) * DEG, 0, 0, blend);
        this._applyHandPose('L', 'fist', blend);
        this._applyHandPose('R', 'fist', blend);

        // 敏捷运动预备站姿 + 膝盖富有弹性轻快屈伸
        const kneeBend = 1 - hop;
        this._applyBoneCharEuler('thighL', (-5 - kneeBend * 6.5) * DEG, 0, sL * 8 * DEG, blend);
        this._applyBoneCharEuler('thighR', (-5 - kneeBend * 6.5) * DEG, 0, sR * 8 * DEG, blend);
        this._applyBoneCharEuler('calfL', (8 + kneeBend * 12.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (8 + kneeBend * 12.0) * DEG, 0, 0, blend);
        return;
      }

      // 6. NPC 娜姐（najie）：温婉优雅的报告部主管 —— 端庄站姿 + 左手托报告姿 + 右手温柔催改轻招手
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

        // 左手优雅轻托于胸前外侧（仿佛捧着周报文件夹，避开躯干不穿模）
        this._applyBoneCharEuler('upperArmL', (-32 + breath * 1.2) * DEG, 0, sL * 18 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-58 - breath * 1.5) * DEG, 0, -sL * 6 * DEG, blend);
        this._applyBoneCharEuler('handL', -6 * DEG, 12 * DEG, 0, blend);
        this._applyHandPose('L', 'relax', blend);

        // 右手轻抬至右胸前外侧温柔招呼“宝子改下周报嘛~”（低于下巴不穿脸）
        this._applyBoneCharEuler('upperArmR', (-38 - wave * 2.5) * DEG, 4 * DEG, sR * (22 + wave * 2.0) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-56 - wave * 5.0) * DEG, 0, sR * 6 * DEG, blend);
        this._applyBoneCharEuler('handR', (-6 + wave * 8.0) * DEG, -24 * DEG, (wave * 6.0) * DEG, blend);
        this._applyHandPose('R', 'relax', blend);

        // 端庄稳健站姿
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

      // 1. 小贺（xiaohe）：潇洒下班、高调狂喜 —— 冲线跃起握拳欢呼 -> 单手叉腰 + 头侧比耶摇摆
      if (this.charId === 'xiaohe') {
        const jumpPhase = Math.min(1, vt / 0.6);
        const jumpArc = Math.sin(jumpPhase * Math.PI); // 0~0.6s 干净起跳再落地
        const beat = Math.sin(loopT * TAU * 1.8) * loopMix;
        const bounce = (0.5 - 0.5 * Math.cos(loopT * TAU * 1.8)) * loopMix;

        this._applyBoneCharPosOffset('hips', -0.022 * enter, jumpArc * 0.20, 0, blend);
        this._applyBoneCharEuler('hips', 0, -4 * DEG * enter, (3 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine01', (-3.2 * enter - bounce * 1.0) * DEG, 2 * DEG * enter, (-2.6 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine02', (-2.8 * enter + beat * 1.0) * DEG, 2 * DEG * enter, (-2.4 * enter) * DEG, blend);
        this._applyBoneCharEuler('neck', (-2 * enter + beat * 2.0) * DEG, 0, (3 * enter) * DEG, blend);
        this._applyBoneCharEuler('head', (-4 * (1 - loopMix) * enter + beat * 5.0) * DEG, (-4 * enter) * DEG, (10 * enter + beat * 1.8) * DEG, blend);

        // 左手全程叉腰（外展避开绿色外套不穿模）
        this._applyBoneCharEuler('upperArmL', (-4 * enter) * DEG, (-8 * enter) * DEG, sL * (40 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-18 * enter - bounce * 2) * DEG, 0, -sL * (44 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', (4 * enter) * DEG, 0, sL * (24 * enter) * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        // 右手：阶段一高举握拳振臂 -> 阶段二略下放至右耳外侧比耶以 1.8Hz 轻快摆动（保持在头外侧不穿模）
        const rUpX = lerp(-12, -16, loopMix) * enter - bounce * 2.5;
        const rUpY = lerp(24, 26, loopMix) * enter;
        const rUpZ = lerp(86, 72, loopMix) * enter + beat * 3.0;
        const rForeX = lerp(-22, -42, loopMix) * enter - beat * 3.0;
        const rForeZ = lerp(24, 24, loopMix) * enter;
        this._applyBoneCharEuler('upperArmR', rUpX * DEG, rUpY * DEG, sR * rUpZ * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', rForeX * DEG, 0, sR * rForeZ * DEG, blend);
        this._applyBoneCharEuler('handR', (beat * 4) * DEG, (-75 * enter) * DEG, (beat * 12) * DEG, blend);
        this._applyHandPose('R', vt < 0.56 ? 'fist' : 'peace', blend);

        // 起跳时微收膝，落地后双腿稳健微开并随节拍极轻微弹性律动
        this._applyBoneCharEuler('thighL', (-14 * jumpArc - 3 * enter - bounce * 2.5) * DEG, 0, sL * (7 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 * jumpArc - 2 * enter - bounce * 2.0) * DEG, 0, sR * (6 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (24 * jumpArc + 5 * enter + bounce * 4.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (18 * jumpArc + 4 * enter + bounce * 4.0) * DEG, 0, 0, blend);
        return;
      }

      // 2. 小焦（xiaojiao）：彻底瘫倒、就地开摆 —— 平稳坐地后仰 -> 双臂斜后撑地 + 0.4Hz 长叹咸鱼摊平
      if (this.charId === 'xiaojiao') {
        const sigh = Math.sin(loopT * TAU * 0.4) * loopMix;
        const exhale = (0.5 - 0.5 * Math.cos(loopT * TAU * 0.4)) * loopMix;

        // 结合小焦 hipY ≈ 0.52m，下沉 -0.31m 令臀部刚好贴近领奖台地面，杜绝穿地
        this._applyBoneCharPosOffset('hips', 0, -0.31 * enter - exhale * 0.008, 0.04 * enter, blend);
        this._applyBoneCharEuler('hips', (-18 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('spine01', (-7.5 * enter - sigh * 1.8) * DEG, 0, (1.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine02', (-7.5 * enter - sigh * 2.2) * DEG, 0, (1.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('neck', (-5 * enter - sigh * 1.2) * DEG, 0, (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('head', (-11 * enter - sigh * 2.5) * DEG, (sigh * 4) * DEG, (10 * enter + sigh * 1.8) * DEG, blend);

        // 双腿前伸坐姿 + 外八微张（避免宽松黑裤互相穿模），小腿微屈松垮着地
        this._applyBoneCharEuler('thighL', (-72 * enter) * DEG, (6 * enter) * DEG, sL * (13 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-72 * enter) * DEG, (-6 * enter) * DEG, sR * (13 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (20 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (20 * enter) * DEG, 0, 0, blend);

        // 双臂斜后方外展垂放摊开（手掌距地 > 0.12m 不穿地，外展避开躯干大腿）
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

      // 3. 洋芋（yangyu）：优雅谢幕、淡定举杯 —— 递杯致意点头 -> 0.7Hz 淡定晃动 + 每 3.5s 小酌咖啡
      if (this.charId === 'yangyu') {
        const toastPeak = Math.sin(Math.min(1, vt / 0.6) * Math.PI); // 0~0.6s 礼貌举杯点头弧线
        const sway = Math.sin(loopT * TAU * 0.7) * loopMix;
        const headLook = Math.sin(loopT * TAU * 0.22) * loopMix;

        // 阶段二每 3.5s 触发一次平滑端杯小酌（靠近嘴边停留 0.8s）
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

        // 左臂背在左后腰外侧
        this._applyBoneCharEuler('upperArmL', (38 * enter) * DEG, (-8 * enter) * DEG, sL * (12 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-14 * enter) * DEG, 0, -sL * (18 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', (6 * enter) * DEG, 0, sL * (10 * enter) * DEG, blend);
        this._applyHandPose('L', 'relax', blend);

        // 右臂：阶段一向前上方递杯致意 -> 阶段二收至右胸前并周期性抬杯小酌（保持在胸/下巴前方不穿模）
        const cupUpX = lerp(-52, -36, loopMix) * enter - sip * 24;
        const cupUpY = lerp(6, 4, loopMix) * enter + sip * 6;
        const cupUpZ = lerp(14, 14, loopMix) * enter - sip * 4;
        const cupForeX = lerp(-56, -64, loopMix) * enter + sip * 10;
        const cupForeZ = lerp(6, 6, loopMix) * enter + sip * 4;
        this._applyBoneCharEuler('upperArmR', cupUpX * DEG, cupUpY * DEG, sR * cupUpZ * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', cupForeX * DEG, (sip * 10) * DEG, -sR * cupForeZ * DEG, blend);
        this._applyBoneCharEuler('handR', (-8 * enter - sip * 8) * DEG, (sip * 10) * DEG, -sR * (4 * enter + sip * 14) * DEG, blend);
        this._applyHandPose('R', 'cup', blend);

        // 笔直稳健站姿
        this._applyBoneCharEuler('thighL', (-1.5 * enter) * DEG, 0, sL * (3.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-1.5 * enter) * DEG, 0, sR * (3.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (3.0 * enter) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (3.0 * enter) * DEG, 0, 0, blend);
        return;
      }

      // 4. 新月（xinyue）：劫后余生、扶腰虚弱点赞 —— 弯腰扶腰刹停 -> 1.8Hz 大喘气 + 颤巍巍左手比赞
      if (this.charId === 'xinyue') {
        const pant = Math.sin(loopT * TAU * 1.8) * loopMix;
        const pantUp = (0.5 + 0.5 * Math.sin(loopT * TAU * 1.8)) * loopMix;
        const tremble = Math.sin(loopT * TAU * 5.2) * loopMix;

        // 膝盖微屈对应轻度下沉 -0.045m，保证双脚稳踩地面不穿地
        this._applyBoneCharPosOffset('hips', 0.014 * enter, -0.045 * enter - (1 - pantUp) * 0.012, 0, blend);
        this._applyBoneCharEuler('hips', (3 * enter) * DEG, 0, (-2 * enter) * DEG, blend);
        this._applyBoneCharEuler('spine01', (13.5 * enter + pant * 2.5) * DEG, 0, (-5.2 * enter - pant * 0.8) * DEG, blend);
        this._applyBoneCharEuler('spine02', (14.5 * enter + pant * 3.5) * DEG, 0, (-4.8 * enter - pant * 0.8) * DEG, blend);

        // 弯腰 28° 的同时抬头看向镜头勉强微笑，略带虚弱摇晃
        this._applyBoneCharEuler('neck', (-9 * enter + pant * 1.8) * DEG, 0, (2 * enter) * DEG, blend);
        this._applyBoneCharEuler('head', (-15 * enter + pant * 3.0) * DEG, (Math.sin(loopT * TAU * 0.7) * 4.5 * loopMix) * DEG, (3 * enter + pant * 1.5) * DEG, blend);

        // 右手死死扶住右侧后腰（复用已验证贴合零穿模角度）并随喘息轻揉
        this._applyBoneCharEuler('upperArmR', (28 * enter + pant * 1.5) * DEG, (8 * enter) * DEG, sR * (22 * enter) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-14 * enter - pant * 2.5) * DEG, 0, -sR * (100 * enter) * DEG, blend);
        this._applyBoneCharEuler('handR', (pant * 4.5) * DEG, (-70 * enter + pant * 6.0) * DEG, sR * (10 * enter) * DEG, blend);
        this._applyHandPose('R', 'hip', blend);

        // 左臂在阶段二颤巍巍抬至身前比“大拇指点赞”（补偿弯腰前倾使手稳稳露在身前外侧不穿模）
        const thumbMix = smoothstep(0.32, 0.72, vt);
        this._applyBoneCharEuler('upperArmL', (-56 * thumbMix + pant * 3.0) * DEG, 0, sL * (18 * thumbMix + 10 * (1 - thumbMix)) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-68 * thumbMix + pant * 3.5) * DEG, 0, sL * (6 * thumbMix) * DEG, blend);
        this._applyBoneCharEuler('handL', ((pant * 4.5 + tremble * 1.5) * thumbMix) * DEG, 0, (tremble * 2.5 * thumbMix) * DEG, blend);
        this._applyHandPose('L', thumbMix > 0.35 ? 'thumbsup' : 'limp', blend);

        // 双膝发软微屈（Thigh 18°、Calf 32°）
        this._applyBoneCharEuler('thighL', (-18 * enter - (1 - pantUp) * 2.5) * DEG, 0, sL * (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-18 * enter - (1 - pantUp) * 2.5) * DEG, 0, sR * (4 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (32 * enter + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (32 * enter + (1 - pantUp) * 4.0) * DEG, 0, 0, blend);
        return;
      }

      // 5. 雯雯（wenwen）：完美打卡、元气敬礼 —— 活力弹跳立正 -> 2.2Hz 元气弹性律动 + 右手标准敬礼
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

        // 左臂立正贴左腿外侧（保留安全外展余量避免穿入裤腿），五指并拢伸直
        this._applyBoneCharEuler('upperArmL', (-4 * enter) * DEG, 0, sL * (12 * enter) * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', (-6 * enter) * DEG, 0, sL * (2 * enter) * DEG, blend);
        this._applyBoneCharEuler('handL', 0, 0, 0, blend);
        this._applyHandPose('L', 'salute', blend);

        // 右臂高抬至右额角/太阳穴前外侧（避开 Q 版大头与长发不穿模），五指并拢标准敬礼并随节拍轻微共振
        this._applyBoneCharEuler('upperArmR', (-32 * enter - hop * 2.5) * DEG, (34 * enter) * DEG, sR * (84 * enter + beatSin * 2.0) * DEG, blend, baseR);
        this._applyBoneCharEuler('forearmR', (-28 * enter - hop * 2.0) * DEG, 0, sR * (24 * enter) * DEG, blend);
        this._applyBoneCharEuler('handR', (beatSin * 2.5) * DEG, (-45 * enter) * DEG, (-22 * enter) * DEG, blend);
        this._applyHandPose('R', 'salute', blend);

        // 双脚并拢笔直立正，阶段二随 2.2Hz 节拍做轻快弹性微屈伸
        const kneeElastic = (1 - hop) * loopMix;
        this._applyBoneCharEuler('thighL', (-10 * jumpArc - kneeElastic * 4.5) * DEG, 0, sL * (2.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('thighR', (-10 * jumpArc - kneeElastic * 4.5) * DEG, 0, sR * (2.5 * enter) * DEG, blend);
        this._applyBoneCharEuler('calfL', (18 * jumpArc + kneeElastic * 8.5) * DEG, 0, 0, blend);
        this._applyBoneCharEuler('calfR', (18 * jumpArc + kneeElastic * 8.5) * DEG, 0, 0, blend);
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

      // 从 idle / victory 切入其他状态时彻底清空专属骨骼偏移（含 Pelvis.position 归位 initPelvisPos），杜绝残留与穿地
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

        // 左臂全力摆臂，右臂略前伸追人催报告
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

        // 左手叉腰（外展避开躯干不穿模）
        this._applyBoneCharEuler('upperArmL', -4 * DEG, -8 * DEG, sL * 38 * DEG, blend, baseL);
        this._applyBoneCharEuler('forearmL', -18 * DEG, 0, -sL * 44 * DEG, blend);
        this._applyBoneCharEuler('handL', 4 * DEG, 0, sL * 24 * DEG, blend);
        this._applyHandPose('L', 'hip', blend);

        // 右手抬起食指点指说教“陪姐姐一起改完报告吧！”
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

      // 非待机/非结算状态也按动作类型赋予自然手型，避免初始张指模型（如新月）在跑酷/行走中僵硬摊掌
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

      // 默认：run 奔跑循环
      const speed = extra.speed || 18;
      const dx = extra.dx || 0;
      const isSkill = !!extra.isSkill;
      const freq = 13.5 * (speed / 18);
      this.runPhase += dt * freq;
      const s = Math.sin(this.runPhase);
      const strideAmp = isSkill ? 0.92 : 0.78;
      const armAmp = isSkill ? 0.88 : 0.68;

      pivot.scale.set(1, 1, 1);
      pivot.rotation.set(isSkill ? 0.22 : 0.10, 0, -dx * 0.18);
      pivot.position.y = Math.abs(s) * 0.10;

      this._applyBoneCharEuler('spine', isSkill ? 0.16 : 0.08, -s * 0.12, 0, blend);
      this._applyBoneCharEuler('head', isSkill ? -0.16 : -0.08, s * 0.08, 0, blend);

      this._applyBoneCharEuler('thighL', s * strideAmp, 0, 0, blend);
      this._applyBoneCharEuler('thighR', -s * strideAmp, 0, 0, blend);
      this._applyBoneCharEuler('calfL', Math.max(0.14, (s > 0 ? s * 0.92 : -s * 0.45) + 0.18), 0, 0, blend);
      this._applyBoneCharEuler('calfR', Math.max(0.14, (s < 0 ? -s * 0.92 : s * 0.45) + 0.18), 0, 0, blend);

      this._applyBoneCharEuler('upperArmL', -s * armAmp, 0, sL * 0.08, blend, baseL);
      this._applyBoneCharEuler('upperArmR', s * armAmp, 0, sR * 0.08, blend, baseR);
      this._applyBoneCharEuler('forearmL', -0.65 - Math.max(0, -s) * 0.35, 0, 0, blend);
      this._applyBoneCharEuler('forearmR', -0.65 - Math.max(0, s) * 0.35, 0, 0, blend);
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

      // 每隔 2 个顶点采样一次即可精准算出真实渲染尺寸，兼顾加载速度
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

    // 用真实蒙皮顶点计算包围盒，彻底解决 Armature 缩放导致的巨人/偏小问题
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
      dracoLoader.setDecoderPath('./libs/draco/');;
      loader.setDRACOLoader(dracoLoader);
    }
    return loader;
  }

  function hasModel(charId) {
    return Array.isArray(CONFIG.models[charId]) && CONFIG.models[charId].length > 0;
  }

  // 1. 在 preloadOne 的加载成功回调里，新增一个可选的 onDone 参数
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

  // 2. 替换原来的 preload：先下当前角色，完成后间隔 600ms 串行静默拉取其余角色
  function preload(notifyFn, charId) {
    const targetId =
      charId ||
      (typeof saveData !== 'undefined' && saveData.selectedChar) ||
      'xiaohe';

    const restIds = Object.keys(CONFIG.models).filter((id) => id !== targetId);
    const loadNextIdle = () => {
      if (!restIds.length) return;
      const nextId = restIds.shift();
      setTimeout(() => preloadOne(nextId, null, loadNextIdle), 600);
    };

    preloadOne(targetId, notifyFn, loadNextIdle);
  }

  function wrapCharacter(fallbackChar, charId = 'xiaohe') {
    if (!hasModel(charId)) return fallbackChar;

    const modelPivot = new THREE.Group();
    fallbackChar.root.add(modelPivot);

    const wrapper = {
      root: fallbackChar.root,
      parts: fallbackChar.parts,
      _charId: charId,
      _mounted: false,
      _rig: null,
      _modelPivot: modelPivot,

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
        this.parts = Object.assign({}, fallbackChar.parts, { bodyPivot: modelPivot });
        this._rig = new XiaoheRigController(modelPivot, cloned, charId);
        this._mounted = true;
      },

      setMood(mood) {
        if (!this._mounted) fallbackChar.setMood(mood);
      },

      setGhost(isGhost) {
        if (!this._mounted) {
          fallbackChar.setGhost(isGhost);
          return;
        }
        modelPivot.traverse((obj) => {
          if (!obj.isMesh || !obj.material || obj.userData._isGhostDepthPass) return;

          // 首次隐身时创建同步深度预写入网格，遮挡自身内部与脸部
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
        if (this._mounted && this._rig) {
          this._rig.resetPose();
        }
      },

      updateAnim(animState, dt, nowSec, extra) {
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

    const state = loadStates[charId];
    if (cachedTemplates[charId]) {
      wrapper._mount3DModel();
    } else if (!state || !state.loading) {
      preloadOne(charId);
    }
    return wrapper;
  }

  return { config: CONFIG, hasModel, preload, wrapCharacter };
})();