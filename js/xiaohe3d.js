/* ==========================================================================
   小贺 3D 模型加载与程序化骨骼动画控制引擎
   ========================================================================== */
const Xiaohe3D = (function () {
  const CONFIG = {
    modelPaths: [
      './final/xiaohe.glb',
      './xiaohe.glb',
      './final/final.glb',
      './final/final.fbx'
    ],
    fbmFallbackDir: './final/final.fbm/',
    fallbackDiffuse: './final/final.fbm/Material_002_Diffuse.png',
    targetHeight: 1.55,
    facingOffsetX: 0,      // Blender 导出 GLB 已勾选 +Y 向上，这里改回 0
    facingOffsetY: 0,      // 如果加载后背对镜头，再改为 Math.PI
    armRestSpread: 0.24
  };

  let cachedTemplate = null;
  let loadStarted = false;
  let loadFailed = false;
  const activeWrappers = new Set();

  class XiaoheRigController {
    constructor(modelPivot, modelRoot) {
      this.modelPivot = modelPivot;
      this.modelRoot = modelRoot;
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
      
        // 保持外展防穿模与向上折肘，同时调整扭转轴让手心朝前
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

  function normalizeLoadedModel(rawModel) {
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
    const box = new THREE.Box3().setFromObject(orientGroup);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = size.y > 0.001 ? CONFIG.targetHeight / size.y : 0.014;
    orientGroup.scale.multiplyScalar(scale);

    wrapper.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(orientGroup);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    orientGroup.position.x -= center.x;
    orientGroup.position.y -= scaledBox.min.y;
    orientGroup.position.z -= center.z;

    console.log('[Xiaohe3D] 扶正并归一化完成，包围盒尺寸:', {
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

  function preload(notifyFn) {
    if (loadStarted) return;
    loadStarted = true;

    let pathIdx = 0;
    const tryNext = () => {
      if (pathIdx >= CONFIG.modelPaths.length) {
        loadFailed = true;
        console.warn('[Xiaohe3D] 未能加载外部 3D 模型，已自动保留原版小贺。');
        if (location.protocol === 'file:' && typeof notifyFn === 'function') {
          notifyFn('请通过本地服务器打开以加载3D模型');
        }
        return;
      }

      const url = CONFIG.modelPaths[pathIdx++];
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
          activeWrappers.forEach((w) => w._mount3DModel());
        },
        undefined,
        () => tryNext()
      );
    };

    tryNext();
  }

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
        const cloned = THREE.SkeletonUtils
          ? THREE.SkeletonUtils.clone(cachedTemplate)
          : cachedTemplate.clone(true);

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
            if (!m) return;
            m.transparent = isGhost;
            m.opacity = isGhost ? 0.42 : 1.0;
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

    if (cachedTemplate) {
      wrapper._mount3DModel();
    } else if (!loadStarted && !loadFailed) {
      preload();
    }
    return wrapper;
  }

  return { config: CONFIG, preload, wrapCharacter };
})();
