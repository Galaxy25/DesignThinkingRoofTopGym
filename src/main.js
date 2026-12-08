import * as THREE from 'three';
import { CAL_POLY_REC_ANCHOR, VIEWPOINTS } from './layout.js';
import { createProceduralTextures } from './textures.js';
import { createSkyAndLighting, TIME_PRESETS } from './skyAndLighting.js';
import { createArchitecture } from './architecture.js';
import { createEquipment } from './equipment.js';
import { createCampusContext } from './campusContext.js';
import { createGoogleTilesController } from './googleTiles.js';
import { createControls } from './controls.js';
import { createMinimap } from './minimap.js';

const STORAGE_KEY_API = 'cp_rooftop_gmaps_key';
const STORAGE_KEY_ANCHOR = 'cp_rooftop_gmaps_anchor';

const MAX_DPR = 1.35;
const ACTIVE_WINDOW_MS = 1500;
const IDLE_FRAME_MS = 83; // ~12 fps background ambient update when camera is still

function loadSavedAnchor() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ANCHOR);
    if (!raw) return { ...CAL_POLY_REC_ANCHOR };
    const parsed = JSON.parse(raw);
    return {
      lat: Number.isFinite(parsed.lat) ? parsed.lat : CAL_POLY_REC_ANCHOR.lat,
      lng: Number.isFinite(parsed.lng) ? parsed.lng : CAL_POLY_REC_ANCHOR.lng,
      elevationOffsetFt: Number.isFinite(parsed.elevationOffsetFt)
        ? parsed.elevationOffsetFt
        : CAL_POLY_REC_ANCHOR.elevationOffsetFt,
      headingDeg: Number.isFinite(parsed.headingDeg)
        ? parsed.headingDeg
        : CAL_POLY_REC_ANCHOR.headingDeg
    };
  } catch {
    return { ...CAL_POLY_REC_ANCHOR };
  }
}

function saveAnchor(anchor) {
  try {
    localStorage.setItem(STORAGE_KEY_ANCHOR, JSON.stringify(anchor));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function freezeStaticMatrices(root, skipRoot = true) {
  if (!root) return;
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (skipRoot && obj === root) return;
    if (obj.isMesh || obj.isInstancedMesh) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    }
  });
}

function initApp() {
  const canvas = document.getElementById('scene-canvas');
  const minimapCanvas = document.getElementById('minimap-canvas');

  // Renderer with cached shadow maps & capped DPR for cool CPU/GPU usage
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Scene & Camera
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    58,
    window.innerWidth / window.innerHeight,
    0.35,
    12000
  );

  // Build modular 3D world
  const textures = createProceduralTextures();
  const skyLighting = createSkyAndLighting(scene, renderer);
  const architecture = createArchitecture(textures);
  const equipment = createEquipment(textures);
  const campus = createCampusContext(textures);
  const googleTiles = createGoogleTilesController(scene, camera, renderer);

  if (architecture.group && !architecture.group.parent) scene.add(architecture.group);
  if (equipment.group && !equipment.group.parent) scene.add(equipment.group);
  if (campus.group && !campus.group.parent) scene.add(campus.group);
  if (googleTiles.group && !googleTiles.group.parent) scene.add(googleTiles.group);

  // Freeze static matrices on built architecture & equipment geometry
  freezeStaticMatrices(architecture.group, true);
  freezeStaticMatrices(equipment.group, true);

  // App state
  let proposedActive = true;
  let currentTime = 'midday';
  let envMode = 'campus'; // 'campus' | 'google' | 'hybrid'
  let drawerOpen = false;
  let anchor = loadSavedAnchor();

  // Activity / throttling state
  let lastInteractionMs = performance.now();
  let lastRenderMs = 0;
  let forceRender = true;

  function markActive() {
    lastInteractionMs = performance.now();
    forceRender = true;
  }

  function requestShadowUpdate() {
    renderer.shadowMap.needsUpdate = true;
    markActive();
  }

  // Re-bake shadows & freeze late-mounted async .glb / real campus meshes
  setTimeout(() => {
    freezeStaticMatrices(equipment.group, true);
    requestShadowUpdate();
  }, 1200);
  setTimeout(() => {
    freezeStaticMatrices(equipment.group, true);
    requestShadowUpdate();
  }, 3000);

  // DOM References
  const modeButtons = Array.from(document.querySelectorAll('[data-mode]'));
  const viewpointButtons = Array.from(document.querySelectorAll('[data-viewpoint]'));
  const proposalButtons = Array.from(document.querySelectorAll('[data-proposal]'));
  const timeButtons = Array.from(document.querySelectorAll('[data-time]'));
  const envButtons = Array.from(document.querySelectorAll('[data-env]'));

  const controlsHintEl = document.getElementById('controls-hint');
  const touchStickEl = document.getElementById('touch-stick');
  const touchKnobEl = document.getElementById('touch-knob');
  const minimapCardEl = document.querySelector('.minimap-card');
  const minimapToggleBtn = document.getElementById('minimap-toggle');

  const drawerToggleBtn = document.getElementById('tiles-drawer-toggle');
  const drawerCloseBtn = document.getElementById('tiles-drawer-close');
  const drawerEl = document.getElementById('tiles-drawer');
  const apiKeyInput = document.getElementById('gmaps-api-key');
  const toggleKeyVisBtn = document.getElementById('btn-toggle-key-vis');
  const loadTilesBtn = document.getElementById('btn-load-tiles');
  const clearTilesBtn = document.getElementById('btn-clear-tiles');
  const resetAnchorBtn = document.getElementById('btn-reset-anchor');

  const tilesBtnDot = document.getElementById('tiles-btn-dot');
  const tilesStatusDot = document.getElementById('tiles-status-dot');
  const tilesStatusText = document.getElementById('tiles-status-text');
  const googleAttributionEl = document.getElementById('google-attribution');
  const googleAttributionText = document.getElementById('google-attribution-text');

  const sliderLat = document.getElementById('slider-lat');
  const sliderLng = document.getElementById('slider-lng');
  const sliderElev = document.getElementById('slider-elev');
  const sliderHeading = document.getElementById('slider-heading');
  const valLat = document.getElementById('val-lat');
  const valLng = document.getElementById('val-lng');
  const valElev = document.getElementById('val-elev');
  const valHeading = document.getElementById('val-heading');

  const coarsePointerMq = window.matchMedia('(pointer: coarse)');
  let isTouchUI = coarsePointerMq.matches;
  if (isTouchUI) {
    document.body.classList.add('touch-active');
  }

  // Hint text helper
  function updateControlsHint(mode, isPointerLocked) {
    if (!controlsHintEl) return;
    if (isTouchUI) {
      if (mode === 'first') {
        controlsHintEl.textContent = 'Stick to walk · Drag screen to look · Tap map to teleport';
      } else {
        controlsHintEl.textContent = 'Drag to orbit · Pinch to zoom · Two-finger pan';
      }
      return;
    }
    if (mode === 'first') {
      controlsHintEl.textContent = isPointerLocked
        ? 'Mouse to look · WASD / Arrows to walk · Shift to sprint · Esc to release cursor'
        : 'Click viewport to look · WASD / Arrows to walk · Shift to sprint · Click minimap to teleport';
    } else if (mode === 'overview') {
      controlsHintEl.textContent =
        'Aerial Overview · Drag to orbit · Right-drag to pan · Scroll to zoom · Click minimap to walk inside';
    } else {
      controlsHintEl.textContent =
        'Drag to orbit · Right-drag to pan · Scroll to zoom · Click minimap to jump to First Person';
    }
  }

  function enableTouchUI() {
    document.body.classList.add('touch-active');
    if (!isTouchUI) {
      isTouchUI = true;
      updateControlsHint(controls.getMode(), document.pointerLockElement === canvas);
      markActive();
    }
  }

  function syncModeUI(mode) {
    document.body.classList.remove('mode-first', 'mode-orbit', 'mode-overview');
    document.body.classList.add(`mode-${mode}`);
    modeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    updateControlsHint(mode, document.pointerLockElement === canvas);
    markActive();
  }

  function syncViewpointUI(activeKey) {
    viewpointButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.viewpoint === activeKey);
    });
    markActive();
  }

  // Camera controls & minimap
  const controls = createControls(camera, canvas, {
    touchStickEl,
    touchKnobEl,
    onModeChange: (mode) => {
      syncModeUI(mode);
      if (mode === 'overview') syncViewpointUI('');
    },
    onPointerLockChange: (locked) => {
      document.body.classList.toggle('pointer-locked', locked);
      updateControlsHint(controls.getMode(), locked);
      markActive();
    },
    onViewpointChange: (key) => {
      syncViewpointUI(key);
    }
  });

  const minimap = createMinimap(minimapCanvas, {
    onTeleport: (x, z) => {
      controls.teleportTo(x, z);
      syncViewpointUI('');
      markActive();
    }
  });

  // Before / After toggle
  function setProposedMode(active) {
    proposedActive = Boolean(active);
    architecture.setProposedVisible(proposedActive);
    if (equipment.group) {
      equipment.group.visible = proposedActive;
    }
    controls.setProposedActive(proposedActive);

    proposalButtons.forEach((btn) => {
      const isProposedBtn = btn.dataset.proposal === 'proposed';
      btn.classList.toggle('active', isProposedBtn === proposedActive);
    });
    minimap.markDirty();
    requestShadowUpdate();
  }

  // Time of Day toggle
  function setTimeOfDay(presetKey) {
    if (!TIME_PRESETS[presetKey]) return;
    currentTime = presetKey;
    skyLighting.applyTimeOfDay(presetKey);
    timeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.time === presetKey);
    });
    requestShadowUpdate();
  }

  // Environment layer toggle ('campus' | 'google' | 'hybrid')
  function setEnvironmentMode(nextEnv) {
    if (!['campus', 'google', 'hybrid'].includes(nextEnv)) return;
    envMode = nextEnv;
    const showCampus = envMode === 'campus' || envMode === 'hybrid';
    const showGoogle = envMode === 'google' || envMode === 'hybrid';

    if (campus.group) campus.group.visible = showCampus;
    googleTiles.setVisible(showGoogle);

    envButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.env === envMode);
    });
    syncTilesStatusUI(true);
    requestShadowUpdate();
  }

  // Drawer open/close
  function setDrawerOpen(open) {
    drawerOpen = Boolean(open);
    drawerEl.classList.toggle('open', drawerOpen);
    drawerEl.setAttribute('aria-hidden', String(!drawerOpen));
    drawerToggleBtn.classList.toggle('open', drawerOpen);
    drawerToggleBtn.setAttribute('aria-expanded', String(drawerOpen));
  }

  // Alignment Sliders
  function syncAnchorSliders() {
    sliderLat.value = String(anchor.lat);
    sliderLng.value = String(anchor.lng);
    sliderElev.value = String(anchor.elevationOffsetFt);
    sliderHeading.value = String(anchor.headingDeg);

    valLat.textContent = `${anchor.lat.toFixed(5)}°`;
    valLng.textContent = `${anchor.lng.toFixed(5)}°`;
    valElev.textContent = `${anchor.elevationOffsetFt.toFixed(1)} ft`;
    valHeading.textContent = `${anchor.headingDeg.toFixed(1)}°`;
  }

  function onAnchorInput() {
    anchor = {
      lat: parseFloat(sliderLat.value),
      lng: parseFloat(sliderLng.value),
      elevationOffsetFt: parseFloat(sliderElev.value),
      headingDeg: parseFloat(sliderHeading.value)
    };
    syncAnchorSliders();
    saveAnchor(anchor);
    googleTiles.setAnchor(anchor);
    markActive();
  }

  // Google Tiles Status Sync
  let lastStatusSig = '';
  function syncTilesStatusUI(force = false) {
    const status = googleTiles.getStatus ? googleTiles.getStatus() : { state: 'idle', message: '', attribution: '' };
    const state = status.state || 'idle';
    const message =
      state === 'idle'
        ? 'Using local Cal Poly 3D terrain & satellite imagery'
        : status.message ||
          (state === 'loading'
            ? 'Streaming Google Photorealistic 3D Tiles…'
            : state === 'ready'
              ? 'Google 3D Tiles active'
              : 'Unable to load Google 3D Tiles');
    const attribution = status.attribution || 'Map data © Google';
    const showAttribution = envMode !== 'campus' && (state === 'ready' || state === 'loading');

    const sig = `${state}|${message}|${attribution}|${showAttribution}`;
    if (!force && sig === lastStatusSig) return;
    lastStatusSig = sig;

    tilesBtnDot.className = `status-dot ${state}`;
    tilesStatusDot.className = `status-dot ${state}`;
    tilesStatusText.textContent = message;

    googleAttributionEl.classList.toggle('hidden', !showAttribution);
    if (showAttribution) {
      googleAttributionText.textContent = attribution;
    }
  }

  function triggerLoadTiles(key) {
    const trimmed = (key || '').trim();
    if (!trimmed) {
      tilesStatusDot.className = 'status-dot error';
      tilesBtnDot.className = 'status-dot error';
      tilesStatusText.textContent = 'Enter a Google Maps API key with Map Tiles API enabled.';
      return;
    }

    try {
      localStorage.setItem(STORAGE_KEY_API, trimmed);
    } catch {
      // Ignore storage errors
    }

    if (envMode === 'campus') {
      setEnvironmentMode('google');
    }

    Promise.resolve(googleTiles.load(trimmed, anchor))
      .then(() => {
        googleTiles.setAnchor(anchor);
        googleTiles.setVisible(envMode === 'google' || envMode === 'hybrid');
        syncTilesStatusUI(true);
        requestShadowUpdate();
      })
      .catch(() => {
        syncTilesStatusUI(true);
      });
    syncTilesStatusUI(true);
    markActive();
  }

  function triggerClearTiles() {
    googleTiles.dispose();
    apiKeyInput.value = '';
    try {
      localStorage.removeItem(STORAGE_KEY_API);
    } catch {
      // Ignore storage errors
    }
    setEnvironmentMode('campus');
    syncTilesStatusUI(true);
  }

  // Wire HUD listeners
  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      controls.setMode(btn.dataset.mode);
    });
  });

  viewpointButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.viewpoint;
      if (VIEWPOINTS[key]) {
        controls.goToViewpoint(key);
      }
    });
  });

  proposalButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setProposedMode(btn.dataset.proposal === 'proposed');
    });
  });

  timeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setTimeOfDay(btn.dataset.time);
    });
  });

  envButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setEnvironmentMode(btn.dataset.env);
    });
  });

  drawerToggleBtn.addEventListener('click', () => setDrawerOpen(!drawerOpen));
  drawerCloseBtn.addEventListener('click', () => setDrawerOpen(false));
  canvas.addEventListener('pointerdown', () => {
    if (drawerOpen) setDrawerOpen(false);
  });

  if (minimapToggleBtn && minimapCardEl) {
    minimapToggleBtn.addEventListener('click', () => {
      const collapsed = minimapCardEl.classList.toggle('collapsed');
      minimapToggleBtn.textContent = collapsed ? 'Map' : 'Hide';
      minimapToggleBtn.setAttribute('aria-expanded', String(!collapsed));
      if (!collapsed) {
        minimap.resize();
        minimap.markDirty();
      }
      markActive();
    });
  }

  coarsePointerMq.addEventListener?.('change', (e) => {
    isTouchUI = e.matches || document.body.classList.contains('touch-active');
    updateControlsHint(controls.getMode(), document.pointerLockElement === canvas);
  });
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') enableTouchUI();
    },
    { passive: true }
  );
  window.addEventListener('touchstart', enableTouchUI, { passive: true });

  toggleKeyVisBtn.addEventListener('click', () => {
    const isHidden = apiKeyInput.type === 'password';
    apiKeyInput.type = isHidden ? 'text' : 'password';
    toggleKeyVisBtn.textContent = isHidden ? 'Hide' : 'Show';
  });

  loadTilesBtn.addEventListener('click', () => triggerLoadTiles(apiKeyInput.value));
  clearTilesBtn.addEventListener('click', () => triggerClearTiles());

  apiKeyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerLoadTiles(apiKeyInput.value);
    }
  });

  [sliderLat, sliderLng, sliderElev, sliderHeading].forEach((el) => {
    el.addEventListener('input', onAnchorInput);
  });

  resetAnchorBtn.addEventListener('click', () => {
    anchor = { ...CAL_POLY_REC_ANCHOR };
    syncAnchorSliders();
    saveAnchor(anchor);
    googleTiles.setAnchor(anchor);
    markActive();
  });

  // Track user activity to stay 60fps during interaction and throttle cleanly when idle
  ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart', 'touchmove'].forEach((evt) => {
    window.addEventListener(evt, markActive, { passive: true });
  });

  // Global keyboard shortcuts (when not typing in inputs)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.key === 'Escape' && drawerOpen) setDrawerOpen(false);
      return;
    }
    if (e.code === 'Digit1') controls.setMode('first');
    else if (e.code === 'Digit2') controls.setMode('orbit');
    else if (e.code === 'Digit3') controls.setMode('overview');
    else if (e.code === 'KeyB') setProposedMode(!proposedActive);
    else if (e.code === 'KeyM') setDrawerOpen(!drawerOpen);
    else if (e.key === 'Escape' && drawerOpen) setDrawerOpen(false);
  });

  // Responsive Resize
  function handleResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    renderer.setSize(window.innerWidth, window.innerHeight);
    minimap.resize();
    minimap.markDirty();
    markActive();
  }
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => requestAnimationFrame(handleResize));
  window.visualViewport?.addEventListener('resize', handleResize);

  // Initialize UI & default state (zero prompts on startup; local Cal Poly map by default)
  syncAnchorSliders();
  setProposedMode(true);
  setTimeOfDay(currentTime);
  setEnvironmentMode('campus');
  syncModeUI('first');
  syncViewpointUI('entry');

  // Optional API key pre-fill (auto-load only when explicitly configured via .env)
  const envApiKey = (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  let savedApiKey = '';
  try {
    savedApiKey = (localStorage.getItem(STORAGE_KEY_API) || '').trim();
  } catch {
    savedApiKey = '';
  }

  if (envApiKey) {
    apiKeyInput.value = envApiKey;
    triggerLoadTiles(envApiKey);
  } else if (savedApiKey) {
    apiKeyInput.value = savedApiKey;
  }

  syncTilesStatusUI(true);
  requestShadowUpdate();

  // Pause rendering completely while tab is hidden
  const clock = new THREE.Clock();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      clock.getDelta(); // discard hidden time jump
      markActive();
    }
  });

  // Dirty-check state for camera motion & minimap redraws
  const prevCamPos = new THREE.Vector3(NaN, NaN, NaN);
  const prevCamQuat = new THREE.Quaternion(NaN, NaN, NaN, NaN);
  let lastMinimapSig = '';

  function maybeRedrawMinimap(state) {
    const px = state.mode === 'first' ? state.x : state.targetX;
    const pz = state.mode === 'first' ? state.z : state.targetZ;
    const sig = `${state.mode}|${proposedActive ? 1 : 0}|${px.toFixed(2)}|${pz.toFixed(2)}|${state.forwardX.toFixed(3)}|${state.forwardZ.toFixed(3)}`;
    if (sig !== lastMinimapSig || minimap.isDirty()) {
      lastMinimapSig = sig;
      minimap.draw(state, proposedActive);
    }
  }

  // Adaptive render loop: 60fps while active/moving, ~12fps idle ambient, 0fps hidden
  function animate(now) {
    requestAnimationFrame(animate);
    if (document.hidden) return;

    const dt = Math.min(clock.getDelta(), 0.1);
    const elapsed = clock.elapsedTime;

    controls.update(dt);

    const camMoved =
      prevCamPos.distanceToSquared(camera.position) > 1e-6 ||
      1 - Math.abs(prevCamQuat.dot(camera.quaternion)) > 1e-7;

    if (camMoved) {
      prevCamPos.copy(camera.position);
      prevCamQuat.copy(camera.quaternion);
      lastInteractionMs = now;
    }

    const tilesStatus = googleTiles.getStatus ? googleTiles.getStatus() : null;
    const tilesStreaming = envMode !== 'campus' && tilesStatus?.state === 'loading';
    const isActive = forceRender || camMoved || tilesStreaming || now - lastInteractionMs < ACTIVE_WINDOW_MS;

    if (!isActive && now - lastRenderMs < IDLE_FRAME_MS) {
      return;
    }

    forceRender = false;
    lastRenderMs = now;

    campus.update(elapsed);
    if (envMode !== 'campus') {
      googleTiles.update();
    }
    maybeRedrawMinimap(controls.getPlayerState());
    syncTilesStatusUI(false);

    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
}

initApp();
