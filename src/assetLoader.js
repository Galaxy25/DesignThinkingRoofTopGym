import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

/**
 * Manifest of all verified, compressed open-licensed binary .glb 3D models in public/assets/models/.
 * All URLs use relative './assets/...' paths compatible with Vite base: './'.
 */
export const DOWNLOADED_MODELS = {
  // Poolside & perimeter architectural props (Poly Haven CC0, 512px compressed embedded textures)
  planter_box: {
    url: './assets/models/planter_box.glb',
    category: 'world',
    defaultSizeFt: 4.5,
    license: 'CC0',
    source: 'https://polyhaven.com/a/planter_box_01'
  },
  potted_plant_04: {
    url: './assets/models/potted_plant_04.glb',
    category: 'world',
    defaultSizeFt: 3.6,
    license: 'CC0',
    source: 'https://polyhaven.com/a/potted_plant_04'
  },
  // Backward-compatible alias routing entrance potted foliage to lightweight 8.9k-tri succulent (355 KB vs 6.2 MB / 176k tris)
  potted_plant_01: {
    url: './assets/models/potted_plant_04.glb',
    category: 'world',
    defaultSizeFt: 3.8,
    license: 'CC0',
    source: 'https://polyhaven.com/a/potted_plant_04'
  },

  // Generic gym equipment models (Icosa Gallery / Google Poly CC-BY)
  dumbbell: {
    url: './assets/models/dumbbell.glb',
    category: 'equipment',
    defaultSizeFt: 1.25,
    rawAspect: [1.0, 0.42, 0.42],
    longAxis: 'x',
    author: 'Google',
    license: 'CC-BY',
    source: 'https://icosa.gallery/view/6nGMIxBENld'
  },
  kettlebell: {
    url: './assets/models/kettlebell.glb',
    category: 'equipment',
    defaultSizeFt: 0.95,
    rawAspect: [0.66, 1.0, 0.6],
    longAxis: 'y',
    author: 'Google',
    license: 'CC-BY',
    source: 'https://icosa.gallery/view/08Gs4e3L1N8'
  }
};

const gltfLoader = new GLTFLoader();
const templateCache = new Map();

function loadTemplateScene(url) {
  if (!templateCache.has(url)) {
    const promise = new Promise((resolve, reject) => {
      gltfLoader.load(
        url,
        (gltf) => {
          const root = gltf.scene || new THREE.Group();
          const toRemove = [];
          root.traverse((child) => {
            // Strip embedded KHR_lights_punctual lights or cameras so external models never blow out scene lighting
            if (child.isLight || child.isCamera) {
              toRemove.push(child);
              return;
            }
            if (!child.isMesh) return;
            child.castShadow = true;
            child.receiveShadow = true;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) {
              if (!m) continue;
              if (m.map) m.map.anisotropy = 8;
              if (m.normalMap) m.normalMap.anisotropy = 8;
              if (m.roughnessMap) m.roughnessMap.anisotropy = 8;
            }
          });
          for (const node of toRemove) {
            if (node.parent) node.parent.remove(node);
          }
          resolve(root);
        },
        undefined,
        (err) => {
          templateCache.delete(url);
          reject(err);
        }
      );
    });
    templateCache.set(url, promise);
  }
  return templateCache.get(url);
}

/**
 * Loads a .glb model (cached by URL), clones it into a fresh THREE.Group,
 * enables castShadow/receiveShadow on all meshes, scales uniformly to fit targetSizeFt,
 * centers X/Z around 0, and grounds the lowest vertex at Y = 0.
 *
 * @param {string} url - Path to the .glb file (e.g. DOWNLOADED_MODELS.dumbbell.url)
 * @param {number | { width?: number, height?: number, depth?: number, maxDim?: number }} [targetSizeFt]
 * @returns {Promise<THREE.Group>}
 */
export async function loadNormalizedGLB(url, targetSizeFt) {
  const template = await loadTemplateScene(url);
  const instance = template.clone(true);

  instance.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  const wrapper = new THREE.Group();
  wrapper.add(instance);
  wrapper.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(instance);
  const size = new THREE.Vector3();
  initialBox.getSize(size);

  let scale = 1;
  if (typeof targetSizeFt === 'number' && targetSizeFt > 0) {
    const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
    scale = targetSizeFt / maxDim;
  } else if (targetSizeFt && typeof targetSizeFt === 'object') {
    if (targetSizeFt.height > 0) {
      scale = targetSizeFt.height / Math.max(size.y, 1e-5);
    } else if (targetSizeFt.width > 0) {
      scale = targetSizeFt.width / Math.max(size.x, 1e-5);
    } else if (targetSizeFt.depth > 0) {
      scale = targetSizeFt.depth / Math.max(size.z, 1e-5);
    } else if (targetSizeFt.maxDim > 0) {
      scale = targetSizeFt.maxDim / Math.max(size.x, size.y, size.z, 1e-5);
    }
  }

  if (scale !== 1) {
    instance.scale.multiplyScalar(scale);
    wrapper.updateMatrixWorld(true);
  }

  const finalBox = new THREE.Box3().setFromObject(instance);
  const center = new THREE.Vector3();
  finalBox.getCenter(center);

  // Center X/Z at 0 and ground bottom at Y = 0
  instance.position.x -= center.x;
  instance.position.z -= center.z;
  instance.position.y -= finalBox.min.y;
  wrapper.updateMatrixWorld(true);

  return wrapper;
}

/**
 * Loads a downloaded equirectangular .hdr environment map via RGBELoader
 * and prefilters it with PMREMGenerator for photorealistic PBR reflections.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {string} [url='./assets/hdri/slo_sky_1k.hdr']
 * @returns {Promise<THREE.Texture>} PMREM environment texture (assign to scene.environment)
 */
export function loadDaylightHDRI(renderer, url = './assets/hdri/slo_sky_1k.hdr') {
  const rgbeLoader = new RGBELoader();
  rgbeLoader.setDataType(THREE.HalfFloatType);

  return new Promise((resolve, reject) => {
    rgbeLoader.load(
      url,
      (hdrTexture) => {
        hdrTexture.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envRT = pmrem.fromEquirectangular(hdrTexture);
        hdrTexture.dispose();
        pmrem.dispose();

        const envTexture = envRT.texture;
        envTexture.userData.renderTarget = envRT;
        envTexture.userData.disposeRenderTarget = () => envRT.dispose();
        resolve(envTexture);
      },
      undefined,
      (err) => reject(err)
    );
  });
}
