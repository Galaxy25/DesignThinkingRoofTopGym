import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VIEWPOINTS, isWalkable } from './layout.js';

const EYE_HEIGHT = 5.65;
const WALK_SPEED = 11.5; // ft/s
const SPRINT_SPEED = 19.5; // ft/s
const LOOK_SENSITIVITY = 0.0022;
const DRAG_SENSITIVITY = 0.0042;
const TOUCH_LOOK_SENSITIVITY = 0.0052;
const PITCH_LIMIT = Math.PI * 0.44;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function normalizeAngle(a) {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(a, b, t) {
  return a + normalizeAngle(b - a) * t;
}

function findNearestWalkable(x, z, proposedActive) {
  if (isWalkable(x, z, proposedActive)) return { x, z };
  for (let r = 0.75; r <= 12; r += 0.75) {
    const steps = Math.max(12, Math.round(r * 6));
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const tx = x + Math.cos(ang) * r;
      const tz = z + Math.sin(ang) * r;
      if (isWalkable(tx, tz, proposedActive)) {
        return { x: tx, z: tz };
      }
    }
  }
  const [ex, , ez] = VIEWPOINTS.entry.pos;
  return { x: ex, z: ez };
}

export function createControls(camera, domElement, options = {}) {
  const {
    onModeChange = () => {},
    onPointerLockChange = () => {},
    onViewpointChange = () => {},
    touchStickEl = null,
    touchKnobEl = null
  } = options;

  camera.rotation.order = 'YXZ';

  // OrbitControls for 'orbit' and 'overview' modes
  const orbit = new OrbitControls(camera, domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.07;
  orbit.enablePan = true;
  orbit.screenSpacePanning = false;
  orbit.rotateSpeed = 0.75;
  orbit.panSpeed = 0.9;
  orbit.zoomSpeed = 1.05;
  orbit.minDistance = 8;
  orbit.maxDistance = 720;
  orbit.minPolarAngle = 0.08;
  orbit.maxPolarAngle = Math.PI * 0.485; // Keep camera above horizon/ground
  orbit.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  orbit.enabled = false;

  let mode = 'first';
  let proposedActive = true;
  let isPointerLocked = false;

  // Persistent first-person state
  const entry = VIEWPOINTS.entry;
  const fpPos = new THREE.Vector3(entry.pos[0], EYE_HEIGHT, entry.pos[2]);
  let fpYaw = entry.yaw;
  let fpPitch = entry.pitch;
  let walkPhase = 0;
  let bobAmount = 0;

  // Initialize camera at entry viewpoint
  camera.position.copy(fpPos);
  camera.rotation.set(fpPitch, fpYaw, 0, 'YXZ');

  // Keyboard movement state
  const keys = new Set();

  // Unified mouse/touch look state (first-person mode when not pointer-locked)
  let lookPointerId = null;
  let lookPointerType = null;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let dragMoved = false;
  let lastLookX = 0;
  let lastLookY = 0;

  // Touch virtual joystick state
  let stickPointerId = null;
  let stickVecX = 0;
  let stickVecY = 0;

  // Active smooth camera transition
  let transition = null;
  const tempDir = new THREE.Vector3();
  const tempTarget = new THREE.Vector3();

  function cancelTransition() {
    transition = null;
  }

  function isTypingInInput() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function releasePointerLock() {
    if (document.pointerLockElement === domElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore browser exitPointerLock errors
      }
    }
  }

  function requestPointerLockSafe() {
    if (mode !== 'first') return;
    if (document.pointerLockElement === domElement) return;
    if (domElement.requestPointerLock) {
      try {
        const maybePromise = domElement.requestPointerLock();
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      } catch {
        // Fallback drag look remains available
      }
    }
  }

  function startOrbitTransition(toPos, toTarget, duration = 0.85) {
    const fromPos = camera.position.clone();
    let fromTarget;
    if (orbit.enabled) {
      fromTarget = orbit.target.clone();
    } else {
      camera.getWorldDirection(tempDir);
      fromTarget = camera.position.clone().addScaledVector(tempDir, 28);
    }

    transition = {
      type: 'orbit',
      elapsed: 0,
      duration,
      fromPos,
      toPos: toPos.clone(),
      fromTarget,
      toTarget: toTarget.clone()
    };
  }

  function startFirstPersonTransition(toPos, toYaw, toPitch, duration = 0.75) {
    const fromPos = camera.position.clone();
    const fromEuler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    transition = {
      type: 'first',
      elapsed: 0,
      duration,
      fromPos,
      toPos: toPos.clone(),
      fromYaw: fromEuler.y,
      toYaw,
      fromPitch: THREE.MathUtils.clamp(fromEuler.x, -PITCH_LIMIT, PITCH_LIMIT),
      toPitch: THREE.MathUtils.clamp(toPitch, -PITCH_LIMIT, PITCH_LIMIT)
    };
  }

  function setMode(nextMode, { animate = true, silent = false } = {}) {
    if (!['first', 'orbit', 'overview'].includes(nextMode)) return;
    const prevMode = mode;
    mode = nextMode;
    resetStick();
    resetLookPointer();

    if (nextMode === 'first') {
      orbit.enabled = false;
      const safe = findNearestWalkable(fpPos.x, fpPos.z, proposedActive);
      fpPos.set(safe.x, EYE_HEIGHT, safe.z);
      if (animate && prevMode !== 'first') {
        startFirstPersonTransition(fpPos, fpYaw, fpPitch, 0.7);
      } else {
        cancelTransition();
        camera.position.copy(fpPos);
        camera.rotation.set(fpPitch, fpYaw, 0, 'YXZ');
      }
    } else {
      releasePointerLock();
      orbit.enabled = true;

      if (nextMode === 'overview') {
        const aerial = VIEWPOINTS.aerial;
        const toPos = new THREE.Vector3(...aerial.pos);
        const toTarget = new THREE.Vector3(...aerial.target);
        if (animate) {
          startOrbitTransition(toPos, toTarget, 0.9);
        } else {
          cancelTransition();
          camera.position.copy(toPos);
          orbit.target.copy(toTarget);
          orbit.update();
        }
      } else if (nextMode === 'orbit') {
        // Pull back cleanly from current first-person spot (or overview) into a comfortable 3D orbit
        if (prevMode === 'first') {
          camera.getWorldDirection(tempDir);
          const focus = new THREE.Vector3(
            THREE.MathUtils.clamp(fpPos.x + tempDir.x * 16, 0, 108),
            3.5,
            THREE.MathUtils.clamp(fpPos.z + tempDir.z * 16, -42, 130)
          );
          const pullPos = new THREE.Vector3(
            fpPos.x - tempDir.x * 22 - 8,
            19,
            fpPos.z - tempDir.z * 22 + 8
          );
          if (animate) {
            startOrbitTransition(pullPos, focus, 0.8);
          } else {
            cancelTransition();
            camera.position.copy(pullPos);
            orbit.target.copy(focus);
            orbit.update();
          }
        } else if (prevMode === 'overview') {
          const vp = VIEWPOINTS.rig;
          const toPos = new THREE.Vector3(...vp.pos);
          const toTarget = new THREE.Vector3(...vp.target);
          if (animate) {
            startOrbitTransition(toPos, toTarget, 0.85);
          } else {
            cancelTransition();
            camera.position.copy(toPos);
            orbit.target.copy(toTarget);
            orbit.update();
          }
        }
      }
    }

    if (!silent) {
      onModeChange(mode);
    }
  }

  function goToViewpoint(key) {
    const vp = VIEWPOINTS[key];
    if (!vp) return;
    resetStick();
    resetLookPointer();

    if (vp.mode === 'first') {
      releasePointerLock();
      orbit.enabled = false;
      mode = 'first';
      const safe = findNearestWalkable(vp.pos[0], vp.pos[2], proposedActive);
      fpPos.set(safe.x, vp.pos[1] ?? EYE_HEIGHT, safe.z);
      fpYaw = vp.yaw ?? 0;
      fpPitch = vp.pitch ?? 0;
      startFirstPersonTransition(fpPos, fpYaw, fpPitch, 0.8);
    } else {
      releasePointerLock();
      orbit.enabled = true;
      mode = vp.mode === 'overview' ? 'overview' : 'orbit';
      const toPos = new THREE.Vector3(...vp.pos);
      const toTarget = new THREE.Vector3(...vp.target);
      startOrbitTransition(toPos, toTarget, 0.9);
    }

    onModeChange(mode);
    onViewpointChange(key);
  }

  function teleportTo(x, z) {
    resetStick();
    resetLookPointer();
    const safe = findNearestWalkable(x, z, proposedActive);
    fpPos.set(safe.x, EYE_HEIGHT, safe.z);

    if (mode !== 'first') {
      releasePointerLock();
      orbit.enabled = false;
      mode = 'first';
      onModeChange(mode);
    }

    startFirstPersonTransition(fpPos, fpYaw, fpPitch, 0.42);
    return true;
  }

  function setProposedActive(active) {
    proposedActive = Boolean(active);
    if (proposedActive && !isWalkable(fpPos.x, fpPos.z, true)) {
      const safe = findNearestWalkable(fpPos.x, fpPos.z, true);
      fpPos.set(safe.x, EYE_HEIGHT, safe.z);
      if (mode === 'first' && !transition) {
        camera.position.set(fpPos.x, EYE_HEIGHT, fpPos.z);
      }
    }
  }

  // Event Handlers
  function onKeyDown(e) {
    if (isTypingInInput()) return;
    const code = e.code;
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ShiftLeft' ||
      code === 'ShiftRight'
    ) {
      keys.add(code);
      if (mode === 'first' && code.startsWith('Arrow')) {
        e.preventDefault();
      }
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onBlur() {
    keys.clear();
    resetStick();
    resetLookPointer();
  }

  function onVisibilityChange() {
    if (document.hidden) {
      keys.clear();
      resetStick();
      resetLookPointer();
    }
  }

  function onPointerLockChangeEvent() {
    isPointerLocked = document.pointerLockElement === domElement;
    if (isPointerLocked) {
      resetLookPointer();
    }
    onPointerLockChange(isPointerLocked);
  }

  function resetLookPointer() {
    if (lookPointerId !== null && domElement.hasPointerCapture?.(lookPointerId)) {
      try {
        domElement.releasePointerCapture(lookPointerId);
      } catch {
        // Ignore release errors
      }
    }
    lookPointerId = null;
    lookPointerType = null;
    dragMoved = false;
  }

  function onPointerLockedMouseMove(e) {
    if (mode !== 'first' || !isPointerLocked) return;
    cancelTransition();
    fpYaw -= e.movementX * LOOK_SENSITIVITY;
    fpPitch = THREE.MathUtils.clamp(
      fpPitch - e.movementY * LOOK_SENSITIVITY,
      -PITCH_LIMIT,
      PITCH_LIMIT
    );
  }

  function onCanvasPointerDown(e) {
    if (mode !== 'first' || isPointerLocked) return;
    if (e.pointerId === stickPointerId || lookPointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    lookPointerId = e.pointerId;
    lookPointerType = e.pointerType || 'mouse';
    dragMoved = false;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    lastLookX = e.clientX;
    lastLookY = e.clientY;

    try {
      domElement.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  }

  function onWindowPointerMove(e) {
    if (e.pointerId === stickPointerId) {
      if (mode !== 'first') {
        resetStick();
        return;
      }
      updateStickFromPoint(e.clientX, e.clientY);
      e.preventDefault();
      return;
    }

    if (e.pointerId === lookPointerId) {
      if (mode !== 'first' || isPointerLocked) return;
      const dx = e.clientX - lastLookX;
      const dy = e.clientY - lastLookY;
      lastLookX = e.clientX;
      lastLookY = e.clientY;

      if (lookPointerType === 'mouse') {
        if (!dragMoved && Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) <= 5) {
          return;
        }
        dragMoved = true;
        cancelTransition();
        fpYaw -= dx * DRAG_SENSITIVITY;
        fpPitch = THREE.MathUtils.clamp(
          fpPitch - dy * DRAG_SENSITIVITY,
          -PITCH_LIMIT,
          PITCH_LIMIT
        );
      } else {
        dragMoved = true;
        cancelTransition();
        fpYaw -= dx * TOUCH_LOOK_SENSITIVITY;
        fpPitch = THREE.MathUtils.clamp(
          fpPitch - dy * TOUCH_LOOK_SENSITIVITY,
          -PITCH_LIMIT,
          PITCH_LIMIT
        );
        e.preventDefault();
      }
    }
  }

  function onWindowPointerUp(e) {
    if (e.pointerId === stickPointerId) {
      resetStick();
    }
    if (e.pointerId === lookPointerId) {
      const wasMouseClick =
        lookPointerType === 'mouse' && !dragMoved && !isPointerLocked && mode === 'first';
      resetLookPointer();
      // Simple mouse click without dragging engages Pointer Lock (never on touch)
      if (wasMouseClick) {
        requestPointerLockSafe();
      }
    }
  }

  function onCanvasLostPointerCapture(e) {
    if (e.pointerId === lookPointerId) {
      resetLookPointer();
    }
  }

  function onCanvasTouchMove(e) {
    if (mode === 'first') {
      e.preventDefault();
    }
  }

  // Virtual thumbstick for mobile touch
  function updateStickFromPoint(clientX, clientY) {
    if (!touchStickEl) return;
    const rect = touchStickEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(24, rect.width * 0.36);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    stickVecX = dx / maxR;
    stickVecY = dy / maxR;
    if (touchKnobEl) {
      touchKnobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    }
  }

  function resetStick() {
    if (touchStickEl && stickPointerId !== null && touchStickEl.hasPointerCapture?.(stickPointerId)) {
      try {
        touchStickEl.releasePointerCapture(stickPointerId);
      } catch {
        // Ignore release errors
      }
    }
    stickPointerId = null;
    stickVecX = 0;
    stickVecY = 0;
    if (touchStickEl) {
      touchStickEl.classList.remove('active');
    }
    if (touchKnobEl) {
      touchKnobEl.style.transform = 'translate(0px, 0px)';
    }
  }

  function onStickPointerDown(e) {
    if (mode !== 'first') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (stickPointerId !== null && stickPointerId !== e.pointerId) return;

    stickPointerId = e.pointerId;
    try {
      touchStickEl?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
    touchStickEl?.classList.add('active');
    cancelTransition();
    updateStickFromPoint(e.clientX, e.clientY);
    e.preventDefault();
  }

  function onStickLostPointerCapture(e) {
    if (e.pointerId === stickPointerId) {
      resetStick();
    }
  }

  function onStickTouchPrevent(e) {
    if (mode === 'first') {
      e.preventDefault();
    }
  }

  function onOrbitStart() {
    if (transition && transition.type === 'orbit') {
      cancelTransition();
    }
  }

  orbit.addEventListener('start', onOrbitStart);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('pointerlockchange', onPointerLockChangeEvent);
  window.addEventListener('mousemove', onPointerLockedMouseMove);
  domElement.addEventListener('pointerdown', onCanvasPointerDown);
  domElement.addEventListener('lostpointercapture', onCanvasLostPointerCapture);
  domElement.addEventListener('touchmove', onCanvasTouchMove, { passive: false });
  window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerUp);

  if (touchStickEl) {
    touchStickEl.addEventListener('pointerdown', onStickPointerDown);
    touchStickEl.addEventListener('lostpointercapture', onStickLostPointerCapture);
    touchStickEl.addEventListener('touchstart', onStickTouchPrevent, { passive: false });
    touchStickEl.addEventListener('touchmove', onStickTouchPrevent, { passive: false });
  }

  function update(dt) {
    const safeDt = Math.min(dt || 0.016, 0.08);

    // Handle active smooth camera transition
    if (transition) {
      transition.elapsed += safeDt;
      const rawT = Math.min(transition.elapsed / transition.duration, 1);
      const t = easeInOutCubic(rawT);

      if (transition.type === 'orbit') {
        camera.position.lerpVectors(transition.fromPos, transition.toPos, t);
        orbit.target.lerpVectors(transition.fromTarget, transition.toTarget, t);
        orbit.update();
      } else if (transition.type === 'first') {
        camera.position.lerpVectors(transition.fromPos, transition.toPos, t);
        const curYaw = lerpAngle(transition.fromYaw, transition.toYaw, t);
        const curPitch = THREE.MathUtils.lerp(transition.fromPitch, transition.toPitch, t);
        camera.rotation.set(curPitch, curYaw, 0, 'YXZ');
      }

      if (rawT >= 1) {
        if (transition.type === 'first') {
          fpPos.copy(transition.toPos);
          fpYaw = transition.toYaw;
          fpPitch = transition.toPitch;
          camera.position.copy(fpPos);
          camera.rotation.set(fpPitch, fpYaw, 0, 'YXZ');
        }
        transition = null;
      }
      return;
    }

    if (mode === 'first') {
      // Gather keyboard + touch stick movement
      let moveForward = 0;
      let moveRight = 0;

      if (keys.has('KeyW') || keys.has('ArrowUp')) moveForward += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveForward -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveRight += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveRight -= 1;

      const stickMag = Math.hypot(stickVecX, stickVecY);
      if (stickMag > 0.1) {
        const scaled = (stickMag - 0.1) / 0.9;
        moveRight += (stickVecX / stickMag) * scaled;
        moveForward -= (stickVecY / stickMag) * scaled;
      }

      const mag = Math.hypot(moveForward, moveRight);
      const isSprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');

      if (mag > 0.01) {
        const norm = mag > 1 ? 1 / mag : 1;
        const fwd = moveForward * norm;
        const rgt = moveRight * norm;
        const speed = isSprinting ? SPRINT_SPEED : WALK_SPEED;

        const fx = -Math.sin(fpYaw);
        const fz = -Math.cos(fpYaw);
        const rx = Math.cos(fpYaw);
        const rz = -Math.sin(fpYaw);

        const stepX = (fx * fwd + rx * rgt) * speed * safeDt;
        const stepZ = (fz * fwd + rz * rgt) * speed * safeDt;

        const nextX = fpPos.x + stepX;
        const nextZ = fpPos.z + stepZ;

        // Smooth wall-sliding collision check
        if (isWalkable(nextX, nextZ, proposedActive)) {
          fpPos.x = nextX;
          fpPos.z = nextZ;
        } else if (isWalkable(nextX, fpPos.z, proposedActive)) {
          fpPos.x = nextX;
        } else if (isWalkable(fpPos.x, nextZ, proposedActive)) {
          fpPos.z = nextZ;
        }

        walkPhase += safeDt * (isSprinting ? 11.5 : 8.2);
        bobAmount = THREE.MathUtils.lerp(bobAmount, isSprinting ? 0.1 : 0.065, safeDt * 10);
      } else {
        bobAmount = THREE.MathUtils.lerp(bobAmount, 0, safeDt * 10);
      }

      camera.position.set(fpPos.x, EYE_HEIGHT + Math.sin(walkPhase) * bobAmount, fpPos.z);
      camera.rotation.set(fpPitch, fpYaw, 0, 'YXZ');
    } else {
      orbit.update();
      // Keep orbit target within reasonable vertical limits
      if (orbit.target.y < -12) orbit.target.y = -12;
      if (orbit.target.y > 160) orbit.target.y = 160;
      if (camera.position.y < -8) camera.position.y = -8;
    }
  }

  function getPlayerState() {
    camera.getWorldDirection(tempDir);
    const flatLen = Math.hypot(tempDir.x, tempDir.z) || 1;
    tempTarget.copy(orbit.target);
    return {
      x: fpPos.x,
      y: fpPos.y,
      z: fpPos.z,
      yaw: fpYaw,
      pitch: fpPitch,
      mode,
      isPointerLocked,
      cameraX: camera.position.x,
      cameraZ: camera.position.z,
      forwardX: tempDir.x / flatLen,
      forwardZ: tempDir.z / flatLen,
      targetX: tempTarget.x,
      targetZ: tempTarget.z
    };
  }

  function dispose() {
    resetStick();
    resetLookPointer();
    releasePointerLock();
    orbit.removeEventListener('start', onOrbitStart);
    orbit.dispose();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('pointerlockchange', onPointerLockChangeEvent);
    window.removeEventListener('mousemove', onPointerLockedMouseMove);
    domElement.removeEventListener('pointerdown', onCanvasPointerDown);
    domElement.removeEventListener('lostpointercapture', onCanvasLostPointerCapture);
    domElement.removeEventListener('touchmove', onCanvasTouchMove);
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerUp);
    if (touchStickEl) {
      touchStickEl.removeEventListener('pointerdown', onStickPointerDown);
      touchStickEl.removeEventListener('lostpointercapture', onStickLostPointerCapture);
      touchStickEl.removeEventListener('touchstart', onStickTouchPrevent);
      touchStickEl.removeEventListener('touchmove', onStickTouchPrevent);
    }
  }

  return {
    getMode: () => mode,
    setMode,
    goToViewpoint,
    teleportTo,
    setProposedActive,
    getPlayerState,
    update,
    dispose
  };
}
