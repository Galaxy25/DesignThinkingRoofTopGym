import * as THREE from 'three';
import { CAL_POLY_REC_ANCHOR } from './layout.js';

const GOOGLE_3D_TILES_ROOT = 'https://tile.googleapis.com/v1/3dtiles/root.json';
const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

// WGS84 Ellipsoid parameters (meters)
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const METERS_TO_FEET = 3.280839895013123;
const FEET_TO_METERS = 1 / METERS_TO_FEET;

// Cal Poly SLO Recreation Center (Building 43) ground-grade WGS84 ellipsoidal baseline (~106m MSL - 34.5m geoid)
const CAL_POLY_BASE_ELLIPSOID_M = 71.5;

// Rooftop terrace center in local scene feet (so heading rotation pivots cleanly around the rooftop gym)
const ROOFTOP_PIVOT_FT = new THREE.Vector3(56, 0, 20);

function geodeticToEcefMeters(latDeg, lngDeg, ellipsoidHeightMeters) {
  const lat = THREE.MathUtils.degToRad(latDeg);
  const lng = THREE.MathUtils.degToRad(lngDeg);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLng = Math.sin(lng);
  const cosLng = Math.cos(lng);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const x = (N + ellipsoidHeightMeters) * cosLat * cosLng;
  const y = (N + ellipsoidHeightMeters) * cosLat * sinLng;
  const z = (N * (1 - WGS84_E2) + ellipsoidHeightMeters) * sinLat;
  return new THREE.Vector3(x, y, z);
}

/**
 * Builds the similarity transform matrix mapping WGS84 ECEF coordinates (meters)
 * into the local Three.js scene frame (feet, Y-up, +X East, +Y Up, +Z South)
 * anchored at the Cal Poly Rec Center rooftop terrace.
 */
function buildEcefToLocalFeetMatrix(anchor) {
  const lat = Number.isFinite(anchor.lat) ? anchor.lat : CAL_POLY_REC_ANCHOR.lat;
  const lng = Number.isFinite(anchor.lng) ? anchor.lng : CAL_POLY_REC_ANCHOR.lng;
  const elevationOffsetFt = Number.isFinite(anchor.elevationOffsetFt)
    ? anchor.elevationOffsetFt
    : CAL_POLY_REC_ANCHOR.elevationOffsetFt;
  const headingDeg = Number.isFinite(anchor.headingDeg)
    ? anchor.headingDeg
    : CAL_POLY_REC_ANCHOR.headingDeg;
  const baseEllipsoidM = Number.isFinite(anchor.ellipsoidBaseM)
    ? anchor.ellipsoidBaseM
    : CAL_POLY_BASE_ELLIPSOID_M;

  const anchorHeightM = baseEllipsoidM + elevationOffsetFt * FEET_TO_METERS;
  const anchorEcef = geodeticToEcefMeters(lat, lng, anchorHeightM);

  const latRad = THREE.MathUtils.degToRad(lat);
  const lngRad = THREE.MathUtils.degToRad(lng);
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLng = Math.sin(lngRad);
  const cosLng = Math.cos(lngRad);

  // Right-handed ECEF -> local scene basis:
  // Row 0 (+X = East):  (-sinLng, cosLng, 0)
  // Row 1 (+Y = Up):    (cosLat * cosLng, cosLat * sinLng, sinLat)
  // Row 2 (+Z = South): (sinLat * cosLng, sinLat * sinLng, -cosLat)  [= -North]
  const ecefToEnuRot = new THREE.Matrix4().set(
    -sinLng,
    cosLng,
    0,
    0,
    cosLat * cosLng,
    cosLat * sinLng,
    sinLat,
    0,
    sinLat * cosLng,
    sinLat * sinLng,
    -cosLat,
    0,
    0,
    0,
    0,
    1
  );

  const translateNegAnchor = new THREE.Matrix4().makeTranslation(
    -anchorEcef.x,
    -anchorEcef.y,
    -anchorEcef.z
  );
  const scaleToFeet = new THREE.Matrix4().makeScale(
    METERS_TO_FEET,
    METERS_TO_FEET,
    METERS_TO_FEET
  );
  const headingRot = new THREE.Matrix4().makeRotationY(
    THREE.MathUtils.degToRad(headingDeg)
  );
  const translateToRooftopPivot = new THREE.Matrix4().makeTranslation(
    ROOFTOP_PIVOT_FT.x,
    ROOFTOP_PIVOT_FT.y,
    ROOFTOP_PIVOT_FT.z
  );

  // Compose M = T_pivot * R_heading * S_feet * R_ecefToEnu * T(-anchorEcef)
  const mat = new THREE.Matrix4();
  mat.multiply(translateToRooftopPivot);
  mat.multiply(headingRot);
  mat.multiply(scaleToFeet);
  mat.multiply(ecefToEnuRot);
  mat.multiply(translateNegAnchor);
  return mat;
}

function formatLoadErrorMessage(error) {
  const raw = String(error?.message || error || '');
  if (/\b403\b|forbidden|permission|api key/i.test(raw)) {
    return 'Google API key rejected (HTTP 403). Verify Map Tiles API is enabled and billing is active.';
  }
  if (/\b400\b|invalid/i.test(raw)) {
    return 'Invalid Google Maps API key or malformed tileset request (HTTP 400).';
  }
  if (/\b401\b|unauthorized/i.test(raw)) {
    return 'Unauthorized Google Maps API key (HTTP 401).';
  }
  if (/network|failed to fetch|offline|abort/i.test(raw)) {
    return 'Network error while reaching Google Photorealistic 3D Tiles.';
  }
  return raw ? `Failed to load Google 3D Tiles: ${raw}` : 'Failed to load Google Photorealistic 3D Tiles.';
}

// Lazy-load 3d-tiles-renderer + DRACOLoader only when a user provides a Google Maps API key
// so the default no-key walkthrough pays zero startup bundle or parse cost.
let tilesModulesPromise = null;
function loadTilesModules() {
  if (!tilesModulesPromise) {
    tilesModulesPromise = Promise.all([
      import('3d-tiles-renderer'),
      import('3d-tiles-renderer/plugins'),
      import('three/addons/loaders/DRACOLoader.js')
    ]).then(([rendererMod, pluginsMod, dracoMod]) => ({
      TilesRenderer: rendererMod.TilesRenderer,
      GoogleCloudAuthPlugin: pluginsMod.GoogleCloudAuthPlugin,
      GLTFExtensionsPlugin: pluginsMod.GLTFExtensionsPlugin,
      DRACOLoader: dracoMod.DRACOLoader
    }));
  }
  return tilesModulesPromise;
}

export function createGoogleTilesController(scene, camera, renderer) {
  const group = new THREE.Group();
  group.name = 'google-3d-tiles';
  if (scene) {
    scene.add(group);
  }

  let tiles = null;
  let dracoLoader = null;
  let loadedModels = 0;
  let loadSeq = 0;
  let currentAnchor = { ...CAL_POLY_REC_ANCHOR };
  let status = {
    state: 'idle',
    message: 'Enter a Google Maps Map Tiles API key to stream Photorealistic 3D Tiles.',
    attribution: ''
  };

  const scratchPos = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchScale = new THREE.Vector3();
  const attributionBuffer = [];

  function applyAnchorToTiles() {
    if (!tiles) return;
    const mat = buildEcefToLocalFeetMatrix(currentAnchor);
    mat.decompose(scratchPos, scratchQuat, scratchScale);
    tiles.group.position.copy(scratchPos);
    tiles.group.quaternion.copy(scratchQuat);
    tiles.group.scale.copy(scratchScale);
    tiles.group.updateMatrixWorld(true);
  }

  function setAnchor(anchor) {
    if (anchor && typeof anchor === 'object') {
      currentAnchor = {
        ...currentAnchor,
        ...anchor
      };
    }
    applyAnchorToTiles();
  }

  function dispose() {
    loadSeq += 1;
    if (tiles) {
      try {
        group.remove(tiles.group);
        tiles.dispose();
      } catch (err) {
        console.warn('Google 3D Tiles dispose warning:', err);
      }
      tiles = null;
    }
    if (dracoLoader) {
      try {
        dracoLoader.dispose();
      } catch {
        // ignore
      }
      dracoLoader = null;
    }
    loadedModels = 0;
    status = {
      state: 'idle',
      message: 'Google 3D Tiles unloaded.',
      attribution: ''
    };
  }

  async function load(apiKey, anchor) {
    const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    if (anchor && typeof anchor === 'object') {
      currentAnchor = { ...CAL_POLY_REC_ANCHOR, ...anchor };
    }

    // Always clean up previous tileset before loading or clearing
    dispose();
    const mySeq = ++loadSeq;

    if (!cleanKey) {
      status = {
        state: 'idle',
        message: 'No Google Maps API key configured.',
        attribution: ''
      };
      return false;
    }

    status = {
      state: 'loading',
      message: 'Connecting to Google Photorealistic 3D Tiles…',
      attribution: 'Google'
    };

    try {
      const {
        TilesRenderer,
        GoogleCloudAuthPlugin,
        GLTFExtensionsPlugin,
        DRACOLoader
      } = await loadTilesModules();

      // Abort if dispose() or another load() occurred while fetching modules
      if (mySeq !== loadSeq) return false;

      tiles = new TilesRenderer(GOOGLE_3D_TILES_ROOT);

      tiles.registerPlugin(
        new GoogleCloudAuthPlugin({
          apiToken: cleanKey,
          autoRefreshToken: true,
          useRecommendedSettings: true
        })
      );

      dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath(DRACO_DECODER_PATH);

      // Pass autoDispose: false to avoid 3d-tiles-renderer@0.4.28 null ktxLoader dispose bug; we dispose dracoLoader manually
      tiles.registerPlugin(
        new GLTFExtensionsPlugin({
          dracoLoader,
          autoDispose: false
        })
      );

      tiles.errorTarget = 12;
      tiles.errorThreshold = 60;
      tiles.maxDepth = 20;

      if (camera) {
        tiles.setCamera(camera);
        if (renderer) {
          tiles.setResolutionFromRenderer(camera, renderer);
        }
      }

      tiles.addEventListener('load-root-tileset', () => {
        if (mySeq !== loadSeq) return;
        if (status.state !== 'error') {
          status = {
            state: 'ready',
            message: 'Streaming Google Photorealistic 3D Tiles',
            attribution: status.attribution || 'Google'
          };
        }
      });

      tiles.addEventListener('load-model', (event) => {
        if (mySeq !== loadSeq) return;
        loadedModels += 1;
        if (event?.scene) {
          event.scene.traverse((obj) => {
            if (obj.isMesh) {
              obj.receiveShadow = true;
            }
          });
        }
        status = {
          state: 'ready',
          message: `Google 3D Tiles active (${loadedModels} tile${loadedModels === 1 ? '' : 's'} loaded)`,
          attribution: status.attribution || 'Google'
        };
      });

      tiles.addEventListener('load-error', (event) => {
        if (mySeq !== loadSeq) return;
        // Root tileset failure (tile === null) is fatal (bad API key, 403, network failure)
        if (!event?.tile) {
          status = {
            state: 'error',
            message: formatLoadErrorMessage(event?.error),
            attribution: ''
          };
        } else if (loadedModels === 0 && status.state === 'loading') {
          status = {
            state: 'error',
            message: formatLoadErrorMessage(event?.error),
            attribution: ''
          };
        }
      });

      group.add(tiles.group);
      applyAnchorToTiles();
      return true;
    } catch (err) {
      if (mySeq !== loadSeq) return false;
      dispose();
      status = {
        state: 'error',
        message: formatLoadErrorMessage(err),
        attribution: ''
      };
      return false;
    }
  }

  function setVisible(bool) {
    group.visible = Boolean(bool);
  }

  function update() {
    if (!tiles || !group.visible || !camera || status.state === 'error') {
      return;
    }

    try {
      camera.updateMatrixWorld();
      if (renderer) {
        tiles.setResolutionFromRenderer(camera, renderer);
      }
      tiles.update();

      // Collect dynamic Google copyright / imagery provider attributions
      if (typeof tiles.getAttributions === 'function') {
        attributionBuffer.length = 0;
        tiles.getAttributions(attributionBuffer);
        const texts = [];
        for (let i = 0; i < attributionBuffer.length; i++) {
          const item = attributionBuffer[i];
          if (item && item.type === 'string' && item.value) {
            texts.push(item.value.trim());
          }
        }
        if (texts.length > 0) {
          const unique = Array.from(new Set(texts));
          const joined = unique.join(' · ');
          status.attribution = joined.includes('Google') ? joined : `Google · ${joined}`;
        }
      }
    } catch (err) {
      console.warn('Google 3D Tiles update warning:', err);
    }
  }

  function getStatus() {
    return { ...status };
  }

  return {
    group,
    load,
    setAnchor,
    setVisible,
    dispose,
    update,
    getStatus
  };
}
