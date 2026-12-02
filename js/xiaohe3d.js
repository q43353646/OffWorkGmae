/* ==========================================================================
   多角色 3D 模型加载与程序化骨骼动画控制引擎（兼容 Xiaohe3D 接口）
   ========================================================================== */
const Xiaohe3D = (function () {
  const CONFIG = {
    // 在这里登记所有拥有外部 GLB/FBX 模型的角色（按角色 id 对应）
    models: {
      xiaohe: [
        './final/xiaohe.glb'
      ],
      xinyue: [
        './final/xinyue.glb'
      ],
      yangyu: [
        './final/yangyu.glb'
      ],
      xiaojiao: [
        './final/xiaojiao.glb'
      ],
      wenwen: [
        './final/wenwen.glb'
      ]
      // 后续新增角色直接按同样格式加一行即可，例如：
      // yangyu: ['./final/yangyu.glb'],
    },
    fbmFallbackDir: './final/final.fbm/',
    fallbackDiffuse: '',   // GLB 已内置贴图，留空避免旧 FBX 路径 404
    targetHeight: 1.55,
    facingOffsetX: 0,      // Blender 导出 GLB 已勾选 +Y 向上
    facingOffsetY: 0,      // 如果某模型加载后背对镜头，可改为 Math.PI
    armRestSpread: 0.24,
    targetHeight: 1.55,
    scaleOverrides: {
      xiaohe: 1.1,
      xinyue: 1.0, // 如果归一化后还想微调大小，直接改这个倍率，比如 0.95
      yangyu: 0.92,
      xiaojiao: 0.98,
      wenwen: 1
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
      this.armDownQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
      this.armSideSign = { L: 1, R: -1 };
      this.runPhase = 0;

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

      const isLeft = (name) => /left|(^|[_.\-\s:])l([_.\-\s:]|$)/i.test(name);
      const isRight = (name) => /right|(^|[_.\-\s:])r([_.\-\s:]|$)/i.test(name);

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
      this.bones.calfL = pick((n) =>
        isLeft(n) && (/(calf|shin|lowerleg)/i.test(n) || (/leg/i.test(n) && !/(upleg|upperleg|thigh|foot)/i.test(n)))
      );
      this.bones.calfR = pick((n) =>
        isRight(n) && (/(calf|shin|lowerleg)/i.test(n) || (/leg/i.test(n) && !/(upleg|upperleg|thigh|foot)/i.test(n)))
      );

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

      this._calibrateArmRestPose('L', 'upperArmL', 'forearmL');
      this._calibrateArmRestPose('R', 'upperArmR', 'forearmR');

      console.log(
        `[Xiaohe3D:${this.charId}] 骨骼映射结果:`,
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
        const angleFromDown = Math.atan2(vArm.x * sideSign, -vArm.y);
        downAngle = Math.max(0, angleFromDown - CONFIG.armRestSpread);
      }

      const armDownQ = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, 0, -sideSign * downAngle, 'XYZ')
      );
      this.armDownQ[sideKey] = armDownQ;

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

      if (animState === 'victory') {
        const jumpWave = Math.abs(Math.sin(nowSec * 7.5));
        const wave = Math.sin(nowSec * 9.0);
        pivot.scale.set(1, 1, 1);
        pivot.rotation.set(0, 0, 0);
        pivot.position.y = jumpWave * 0.24;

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
      dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/libs/draco/gltf/');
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