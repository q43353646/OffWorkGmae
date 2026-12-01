/* ==========================================================================
   xiaohe3d.js —— 小贺 3D 模型加载与 Three.js 程序化骨骼动画控制器
   ========================================================================== */
(function (global) {
  'use strict';

  // 可按实际视觉微调的参数
  const XIAOHE_CONFIG = {
    modelPaths: [
      './final/final.fbx',
      './final.fbx',
      './final/final.glb',
      './final.glb'
    ],
    fbmFallbackDir: './final/final.fbm/',
    targetHeight: 1.0,      // 与原版 Q 版小贺身高一致
    facingOffsetX: -Math.PI / 2, // 新增：把趴着的模型沿 X 轴扶正 90°
    facingOffsetY: 0,        // 若模型背对镜头，可改为 Math.PI
    armRestSpread: 0.24      // 自然站立/跑步时手臂距竖直方向的角度（弧度）
  };

  let cachedTemplate = null;
  let loadStarted = false;
  let loadFailed = false;
  const activeWrappers = new Set();

  /* ------------------------------------------------------------------------
     1. 骨骼模糊识别与四元数空间转换动画控制器
     ------------------------------------------------------------------------ */
  class XiaoheRigController {
    constructor(modelPivot, modelRoot) {
      this.modelPivot = modelPivot;
      this.modelRoot = modelRoot;
      this.bones = {};
      this.rest = {};
      this.armDownQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
      this.armSideSign = { L: 1, R: -1 };
      this.runPhase = 0;

      // 复用临时对象，避免每帧 GC
      this._tmpEuler = new THREE.Euler();
      this._tmpCharQ = new THREE.Quaternion();
      this._tmpTargetQ = new THREE.Quaternion();

      this._detectAndCacheBones();
    }

    _detectAndCacheBones() {
      const allBones = [];
      this.modelRoot.traverse((obj) => {
        if (obj.isBone) allBones.push(obj);
      });

      const isIgnored = (name) =>
        /(twist|share|nub|end|finger|thumb|index|mid|ring|pinky|toe|eye|jaw|tongue|teeth|clavicle|shoulder)/i.test(name);

      const isLeft = (name) => /(^|[_.\-\s:])(l|left)([_.\-\s:]|$)|_l_|^l_/i.test(name);
      const isRight = (name) => /(^|[_.\-\s:])(r|right)([_.\-\s:]|$)|_r_|^r_/i.test(name);

      const pick = (matcher) => allBones.find((b) => !isIgnored(b.name) && matcher(b.name));

      this.bones.hips = pick((n) => /(hip|pelvis)/i.test(n) && !/(thigh|leg)/i.test(n));
      this.bones.spine = pick((n) => /(spine0?1|waist|^spine$)/i.test(n)) || pick((n) => /spine/i.test(n));
      this.bones.head = pick((n) => /head/i.test(n));

      this.bones.upperArmL = pick((n) => isLeft(n) && /(upperarm|uparm|arm)/i.test(n) && !/(fore|lower|hand)/i.test(n));
      this.bones.upperArmR = pick((n) => isRight(n) && /(upperarm|uparm|arm)/i.test(n) && !/(fore|lower|hand)/i.test(n));
      this.bones.forearmL = pick((n) => isLeft(n) && /(forearm|lowerarm|elbow)/i.test(n));
      this.bones.forearmR = pick((n) => isRight(n) && /(forearm|lowerarm|elbow)/i.test(n));

      this.bones.thighL = pick((n) => isLeft(n) && /(thigh|upleg|upperleg)/i.test(n));
      this.bones.thighR = pick((n) => isRight(n) && /(thigh|upleg|upperleg)/i.test(n));
      this.bones.calfL = pick((n) => isLeft(n) && /(calf|shin|lowerleg|(?<!up)leg)/i.test(n) && !/(up|upper|foot)/i.test(n));
      this.bones.calfR = pick((n) => isRight(n) && /(calf|shin|lowerleg|(?<!up)leg)/i.test(n) && !/(up|upper|foot)/i.test(n));

      // 记录每根骨骼在“角色局部空间”中的静息姿态
      this.modelPivot.updateMatrixWorld(true);
      const rootWorldQ = new THREE.Quaternion();
      this.modelPivot.getWorldQuaternion(rootWorldQ);
      const rootWorldQInv = rootWorldQ.clone().invert();

      const cacheBone = (key, bone) => {
        if (!bone || !bone.parent) return;
        const parentWorldQ = new THREE.Quaternion();
        bone.parent.getWorldQuaternion(parentWorldQ);
        const parentInCharQ = rootWorldQInv.clone().multiply(parentWorldQ);
        this.rest[key] = {
          bone,
          restLocalQ: bone.quaternion.clone(),
          parentInCharQ,
          parentInCharQInv: parentInCharQ.clone().invert()
        };
      };

      Object.keys(this.bones).forEach((k) => cacheBone(k, this.bones[k]));

      // 自动检测 T-Pose / A-Pose 并计算手臂自然下垂补偿四元数
      this._calibrateArmRestPose('L', 'upperArmL', 'forearmL');
      this._calibrateArmRestPose('R', 'upperArmR', 'forearmR');

      console.log(
        '[Xiaohe3D] 骨骼映射结果:',
        Object.fromEntries(Object.entries(this.bones).map(([k, v]) => [k, v ? v.name : null]))
      );
    }

    _calibrateArmRestPose(sideKey, upperKey, foreKey) {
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
        // 计算当前手臂与竖直向下 (-Y) 的夹角
        const angleFromDown = Math.atan2(vArm.x * sideSign, -vArm.y);
        downAngle = Math.max(0, angleFromDown - XIAOHE_CONFIG.armRestSpread);
      }

      // 将大臂从 T-Pose/A-Pose 压低至自然垂落姿态
      const armDownQ = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, 0, -sideSign * downAngle, 'XYZ')
      );
      this.armDownQ[sideKey] = armDownQ;

      // 同步修正小臂的参考父空间，确保小臂弯肘永远沿自然轴向前弯曲
      if (this.rest[foreKey]) {
        const adjustedParentQ = armDownQ.clone().multiply(this.rest[foreKey].parentInCharQ);
        this.rest[foreKey].parentInCharQ = adjustedParentQ;
        this.rest[foreKey].parentInCharQInv = adjustedParentQ.clone().invert();
      }
    }

    _applyBoneCharEuler(key, rx, ry, rz, blend = 0.28, baseQ = null) {
      const info = this.rest[key];
      if (!info) return;

      this._tmpEuler.set(rx, ry, rz, 'XYZ');
      this._tmpCharQ.setFromEuler(this._tmpEuler);
      if (baseQ) {
        this._tmpCharQ.multiply(baseQ);
      }

      // targetLocalQ = parentInCharQInv * charQ * parentInCharQ * restLocalQ
      this._tmpTargetQ
        .copy(info.parentInCharQInv)
        .multiply(this._tmpCharQ)
        .multiply(info.parentInCharQ)
        .multiply(info.restLocalQ);

      info.bone.quaternion.slerp(this._tmpTargetQ, blend);
    }

    update(animState, dt, nowSec, extra = {}) {
      const blend = Math.min(1, Math.max(0.14, dt * 16));
      const pivot = this.modelPivot;
      const sL = this.armSideSign.L;
      const sR = this.armSideSign.R;
      const baseL = this.armDownQ.L;
      const baseR = this.armDownQ.R;

      if (animState === 'idle') {
        // 主菜单 / 选人界面待机呼吸
        const breath = Math.sin(nowSec * 3.4);
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0, 0, 0);
        pivot.position.y = Math.abs(breath) * 0.05;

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
        return;
      }

      if (animState === 'cutscene') {
        // 开场漫画分镜站立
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
        // 贴地滑铲：复现原版后仰贴地、单腿前伸、另一腿屈膝收拢、双臂展开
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
        // 腾空跳跃：弹性拉伸 + 双臂上扬 + 一腿提膝一腿后伸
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

      if (animState === 'victory') {
        // 通关舞台：欢呼跳跃 + 双臂高举挥手
        const jumpWave = Math.abs(Math.sin(nowSec * 7.5));
        const wave = Math.sin(nowSec * 9.0);
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0, 0, 0);
        pivot.position.y = jumpWave * 0.24;

        this._applyBoneCharEuler('spine', -0.06, 0, 0, blend);
        this._applyBoneCharEuler('head', -0.08, 0, wave * 0.08, blend);
        this._applyBoneCharEuler('upperArmL', -2.35, 0, sL * (0.35 + wave * 0.20), blend, baseL);
        this._applyBoneCharEuler('upperArmR', -2.35, 0, sR * (0.35 - wave * 0.20), blend, baseR);
        this._applyBoneCharEuler('forearmL', -0.30, 0, 0, blend);
        this._applyBoneCharEuler('forearmR', -0.30, 0, 0, blend);
        this._applyBoneCharEuler('thighL', -jumpWave * 0.35, 0, sL * 0.08, blend);
        this._applyBoneCharEuler('thighR', -jumpWave * 0.35, 0, sR * 0.08, blend);
        this._applyBoneCharEuler('calfL', jumpWave * 0.65, 0, 0, blend);
        this._applyBoneCharEuler('calfR', jumpWave * 0.65, 0, 0, blend);
        return;
      }

      if (animState === 'fail') {
        // 被迫加班失败：垂头丧气摇头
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

      // 默认：run 奔跑循环（兼容【拒绝加班】狂暴冲刺）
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

      // 双腿交替迈步 + 屈膝
      this._applyBoneCharEuler('thighL', s * strideAmp, 0, 0, blend);
      this._applyBoneCharEuler('thighR', -s * strideAmp, 0, 0, blend);
      this._applyBoneCharEuler('calfL', Math.max(0.12, (s > 0 ? s * 0.85 : -s * 0.55) + 0.15), 0, 0, blend);
      this._applyBoneCharEuler('calfR', Math.max(0.12, (s < 0 ? -s * 0.85 : s * 0.55) + 0.15), 0, 0, blend);

      // 双臂反相摆动 + 屈肘
      this._applyBoneCharEuler('upperArmL', -s * armAmp, 0, sL * 0.08, blend, baseL);
      this._applyBoneCharEuler('upperArmR', s * armAmp, 0, sR * 0.08, blend, baseR);
      this._applyBoneCharEuler('forearmL', -0.65 - Math.max(0, -s) * 0.35, 0, 0, blend);
      this._applyBoneCharEuler('forearmR', -0.65 - Math.max(0, s) * 0.35, 0, 0, blend);
    }
  }

  /* ------------------------------------------------------------------------
     2. 材质亮度修正、包围盒归一化与 FBX/GLB 预加载
     ------------------------------------------------------------------------ */
  function normalizeLoadedModel(rawModel) {
    const wrapper = new THREE.Group();
    wrapper.add(rawModel);

    // 修正材质在无环境贴图卡通光照下发黑的问题，关闭蒙皮视锥裁切
    rawModel.traverse((child) => {
      if (!child.isMesh) return;
      child.frustumCulled = false;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m) return;
        if (m.isMeshStandardMaterial) {
          m.metalness = 0.05;
          m.roughness = Math.max(0.65, m.roughness || 0.78);
        }
        if (m.map) {
          m.color.setHex(0xffffff);
        }
        m.skinning = !!child.isSkinnedMesh;
        m.needsUpdate = true;
      });
    });

    // 归一化高度至 targetHeight，并将脚底精确贴齐 y = 0
    // 先扶正并转向，再测身高与脚底落地
        rawModel.rotation.order = 'YXZ';
        rawModel.rotation.x += CONFIG.XIAOHE_CONFIG;
        rawModel.rotation.y += CONFIG.XIAOHE_CONFIG;

        wrapper.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(rawModel);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = size.y > 0.001 ? CONFIG.XIAOHE_CONFIG / size.y : 0.014;
        rawModel.scale.multiplyScalar(scale);

        wrapper.updateMatrixWorld(true);
        const scaledBox = new THREE.Box3().setFromObject(rawModel);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);

        rawModel.position.x -= center.x;
        rawModel.position.y -= scaledBox.min.y;
        rawModel.position.z -= center.z;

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
        return XIAOHE_CONFIG.fbmFallbackDir + fileName;
      }
      return url;
    });
    return isFbx ? new THREE.FBXLoader(manager) : new THREE.GLTFLoader(manager);
  }

  function preload(notifyFn) {
    if (loadStarted) return;
    loadStarted = true;

    let pathIdx = 0;
    const tryNext = () => {
      if (pathIdx >= XIAOHE_CONFIG.modelPaths.length) {
        loadFailed = true;
        console.warn('[Xiaohe3D] 未能加载外部 3D 模型，已自动保留原版小贺。');
        if (location.protocol === 'file:' && typeof notifyFn === 'function') {
          notifyFn('请通过本地服务器打开以加载3D模型');
        }
        return;
      }

      const url = XIAOHE_CONFIG.modelPaths[pathIdx++];
      const isFbx = /\.fbx$/i.test(url);
      if (isFbx && !THREE.FBXLoader) return tryNext();
      if (!isFbx && !THREE.GLTFLoader) return tryNext();

      const loader = createManagedLoader(isFbx);
      loader.load(
        url,
        (asset) => {
          const raw = isFbx ? asset : asset.scene;
          cachedTemplate = normalizeLoadedModel(raw);
          console.log('[Xiaohe3D] 3D 模型加载成功:', url);
          // 热替换当前场景中已创建的所有小贺实例
          activeWrappers.forEach((w) => w._mount3DModel());
        },
        undefined,
        () => tryNext()
      );
    };

    tryNext();
  }

  /* ------------------------------------------------------------------------
     3. 包装原版小贺对象，无缝热替换并暴露统一动画接口
     ------------------------------------------------------------------------ */
  function wrapCharacter(fallbackChar) {
    const modelPivot = new THREE.Group();
    fallbackChar.root.add(modelPivot);

    const wrapper = {
      root: fallbackChar.root,
      parts: fallbackChar.parts,
      _mounted: false,
      _rig: null,
      _modelPivot: modelPivot,

      _mount3DModel() {
        if (this._mounted || !cachedTemplate) return;
        // 若实例已从场景移除则跳过并清理
        if (!this.root.parent && activeWrappers.size > 6) {
          activeWrappers.delete(this);
          return;
        }
        const cloned = THREE.SkeletonUtils
          ? THREE.SkeletonUtils.clone(cachedTemplate)
          : cachedTemplate.clone(true);

        modelPivot.add(cloned);
        // 隐藏原版积木小贺，保留接地阴影圈
        fallbackChar.parts.bodyPivot.visible = false;
        // 让原代码里的 parts.bodyPivot 也指向 3D 模型主容器，兼容 endSkill() 等调用
        this.parts = Object.assign({}, fallbackChar.parts, { bodyPivot: modelPivot });
        this._rig = new XiaoheRigController(modelPivot, cloned);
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
          if (!obj.isMesh || !obj.material) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            m.transparent = isGhost;
            m.opacity = isGhost ? 0.42 : 1.0;
          });
        });
      },

      updateAnim(animState, dt, nowSec, extra) {
        if (this._mounted && this._rig) {
          this._rig.update(animState, dt, nowSec, extra);
          return true;
        }
        return false; // 尚未加载完成时，交回原版代码驱动兜底模型
      }
    };

    activeWrappers.add(wrapper);
    if (cachedTemplate) {
      wrapper._mount3DModel();
    } else if (!loadStarted && !loadFailed) {
      preload();
    }
    return wrapper;
  }

  global.Xiaohe3D = {
    config: XIAOHE_CONFIG,
    preload,
    wrapCharacter
  };
})(window);