import {
  ROOFTOP_POLY,
  YARD_MARKS,
  BENCH_CENTERS,
  BENCH_Z,
  PLATE_SETS,
  MAT_RACK,
  PLYO_STACK,
  PLATE_TREE,
  PUSH_SLED,
  isInsideRooftop,
  isWalkable
} from './layout.js';

// World-space bounds shown in the minimap (includes a sliver of the pools to the west for spatial context)
const WORLD_MIN_X = -26;
const WORLD_MAX_X = 122;
const WORLD_MIN_Z = -60;
const WORLD_MAX_Z = 158;

export function createMinimap(canvas, options = {}) {
  const { onTeleport = () => {} } = options;
  const ctx = canvas.getContext('2d');

  let cssWidth = 176;
  let cssHeight = 252;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  let hoverWorld = null;
  let lastProposed = true;
  let lastPlayerState = null;
  let dirty = true;
  let initialized = false;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const hasLayout = rect.width > 0 && rect.height > 0;
    if (!hasLayout && initialized) {
      return;
    }
    initialized = true;
    cssWidth = hasLayout ? Math.max(64, Math.round(rect.width)) : 176;
    cssHeight = hasLayout ? Math.max(88, Math.round(rect.height)) : 252;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      dirty = true;
    }

    const pad = 10;
    const worldW = WORLD_MAX_X - WORLD_MIN_X;
    const worldH = WORLD_MAX_Z - WORLD_MIN_Z;
    scale = Math.min((cssWidth - pad * 2) / worldW, (cssHeight - pad * 2) / worldH);
    offsetX = (cssWidth - worldW * scale) / 2 - WORLD_MIN_X * scale;
    offsetY = (cssHeight - worldH * scale) / 2 - WORLD_MIN_Z * scale;
  }

  function toCanvas(wx, wz) {
    return [offsetX + wx * scale, offsetY + wz * scale];
  }

  function toWorld(cx, cy) {
    return [(cx - offsetX) / scale, (cy - offsetY) / scale];
  }

  function traceRooftopPath() {
    ctx.beginPath();
    ROOFTOP_POLY.forEach(([x, z], idx) => {
      const [px, py] = toCanvas(x, z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  }

  function drawPoolHint(cx, cz, w, h, label) {
    const [x0, y0] = toCanvas(cx - w / 2, cz - h / 2);
    const pw = w * scale;
    const ph = h * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(42, 140, 185, 0.22)';
    ctx.strokeStyle = 'rgba(116, 205, 238, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x0, y0, pw, ph, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(165, 224, 245, 0.55)';
    ctx.font = '600 7.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x0 + pw / 2, y0 + ph / 2);
    ctx.restore();
  }

  function drawEquipmentFootprints() {
    // 1. Pull-up / Squat Rig along east wall (x: 106.5..111, z: -34..-7)
    {
      const [x, y] = toCanvas(106.5, -34);
      ctx.fillStyle = '#20262b';
      ctx.strokeStyle = '#9ca8a3';
      ctx.lineWidth = 0.8;
      ctx.fillRect(x, y, 4.4 * scale, 27 * scale);
      ctx.strokeRect(x, y, 4.4 * scale, 27 * scale);
    }

    // 2. Dumbbell rack along north wall (x: 74.5..96, z: -47..-44.5)
    {
      const [x, y] = toCanvas(74.5, -47);
      ctx.fillStyle = '#252b30';
      ctx.fillRect(x, y, 21.5 * scale, 2.5 * scale);
    }

    // 3. 3 Commercial Flat Benches
    ctx.fillStyle = '#1f2529';
    ctx.strokeStyle = 'rgba(243, 188, 116, 0.55)';
    ctx.lineWidth = 0.7;
    BENCH_CENTERS.forEach((bx) => {
      const [x, y] = toCanvas(bx - 1.0, BENCH_Z - 2.2);
      ctx.fillRect(x, y, 2.0 * scale, 4.4 * scale);
      ctx.strokeRect(x, y, 2.0 * scale, 4.4 * scale);
    });

    // 4. Med ball rack (x: 108.4..110.6, z: -41.5..-36.5)
    {
      const [x, y] = toCanvas(108.4, -41.5);
      ctx.fillStyle = '#5c4b3b';
      ctx.fillRect(x, y, 2.2 * scale, 5.0 * scale);
    }

    // 5. Wall Barbell Rack + Bumper Plate Racks along east wall
    {
      const [x, y] = toCanvas(108.5, -3.5);
      ctx.fillStyle = '#73818c';
      ctx.fillRect(x, y, 2.2 * scale, 5.2 * scale);

      PLATE_SETS.forEach((set, idx) => {
        const zc = 5 + idx * 3.9;
        const [px, py] = toCanvas(108.4, zc - 1.3);
        ctx.fillStyle = set.accent;
        ctx.fillRect(px, py, 2.3 * scale, 2.6 * scale);
      });
    }

    // 6. Stacked Plyometric Boxes at PLYO_STACK
    {
      PLYO_STACK.boxes.forEach((box) => {
        const [x, y] = toCanvas(PLYO_STACK.x - box.width / 2, PLYO_STACK.z - box.depth / 2);
        ctx.fillStyle = box.color;
        ctx.fillRect(x, y, box.width * scale, box.depth * scale);
      });
    }

    // 7. Rolled Mat Rack + unrolled mat + kettlebell at MAT_RACK
    {
      const [mx, my] = toCanvas(MAT_RACK.x, MAT_RACK.z);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(-MAT_RACK.rotationY);
      ctx.fillStyle = '#3b6f63';
      ctx.fillRect(-4.2 * scale, -2.1 * scale, 8.4 * scale, 2.2 * scale);
      // Unrolled mat
      ctx.fillStyle = '#589785';
      ctx.fillRect(
        (MAT_RACK.matLocalX - 1.4) * scale,
        (MAT_RACK.matLocalZ - 3.0) * scale,
        2.8 * scale,
        6.0 * scale
      );
      // Kettlebell dot
      ctx.fillStyle = '#1b1f22';
      ctx.beginPath();
      ctx.arc(MAT_RACK.bellLocalX * scale, MAT_RACK.bellLocalZ * scale, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Freestanding Plate Tree at PLATE_TREE
    {
      const [px, py] = toCanvas(PLATE_TREE.x, PLATE_TREE.z);
      ctx.fillStyle = '#2c343a';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2.2, 1.5 * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 9. Push Sled at PUSH_SLED
    {
      const [sx, sy] = toCanvas(PUSH_SLED.x - 1.6, PUSH_SLED.z - 2.1);
      ctx.fillStyle = '#c83434';
      ctx.strokeStyle = '#f8d3d3';
      ctx.lineWidth = 0.7;
      ctx.fillRect(sx, sy, 3.2 * scale, 4.2 * scale);
      ctx.strokeRect(sx, sy, 3.2 * scale, 4.2 * scale);
    }

    // 10. Entry door marker on north wall (105, -47.4)
    {
      const [dx, dy] = toCanvas(103.2, -48.1);
      ctx.fillStyle = '#f3bc74';
      ctx.fillRect(dx, dy, 3.8 * scale, 2.0);
    }
  }

  function drawBareRoofDetails() {
    // Subtle existing HVAC air handlers to match bareRoofGroup
    ctx.fillStyle = 'rgba(130, 140, 146, 0.75)';
    ctx.strokeStyle = 'rgba(200, 210, 215, 0.45)';
    ctx.lineWidth = 0.8;
    const units = [
      [84, -22, 10, 7],
      [62, 2, 9, 6],
      [6, 66, 6, 8]
    ];
    units.forEach(([x, z, w, h]) => {
      const [px, py] = toCanvas(x, z);
      ctx.fillRect(px, py, w * scale, h * scale);
      ctx.strokeRect(px, py, w * scale, h * scale);
    });
  }

  function draw(playerState, proposedActive = true) {
    lastPlayerState = playerState;
    lastProposed = proposedActive;
    dirty = false;
    resize();

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    // Subtle architectural coordinate grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    for (let x = -20; x <= 120; x += 20) {
      const [px] = toCanvas(x, 0);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, cssHeight);
      ctx.stroke();
    }
    for (let z = -40; z <= 140; z += 20) {
      const [, py] = toCanvas(0, z);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(cssWidth, py);
      ctx.stroke();
    }

    // Subtle pool hints on west courtyard side
    drawPoolHint(-14, -37, 48, 40, 'LAP');
    drawPoolHint(-18, 107, 26, 52, 'POOL');

    // Rooftop polygon base fill
    traceRooftopPath();
    if (proposedActive) {
      const grad = ctx.createLinearGradient(0, 0, cssWidth, cssHeight);
      grad.addColorStop(0, '#2a6b48');
      grad.addColorStop(1, '#1e5237');
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = '#535a5f';
    }
    ctx.fill();

    // Clip interior details to rooftop polygon
    ctx.save();
    traceRooftopPath();
    ctx.clip();

    if (proposedActive) {
      // Yard markings along both turf runs
      YARD_MARKS.forEach(({ n, z, left, right }) => {
        const isMajor = n % 5 === 0;
        const [x1, y1] = toCanvas(left, z);
        const [x2] = toCanvas(right, z);
        ctx.strokeStyle = isMajor ? 'rgba(255, 255, 255, 0.52)' : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = isMajor ? 1.0 : 0.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y1);
        ctx.stroke();
      });

      drawEquipmentFootprints();
    } else {
      drawBareRoofDetails();
    }
    ctx.restore();

    // Perimeter edges: structural walls vs. glass railings
    for (let i = 0; i < ROOFTOP_POLY.length; i++) {
      const [x1, z1] = ROOFTOP_POLY[i];
      const [x2, z2] = ROOFTOP_POLY[(i + 1) % ROOFTOP_POLY.length];
      const [px1, py1] = toCanvas(x1, z1);
      const [px2, py2] = toCanvas(x2, z2);

      const isWall = i === 0 || i === 1 || i === 3 || i === 4;
      ctx.beginPath();
      ctx.moveTo(px1, py1);
      ctx.lineTo(px2, py2);
      if (isWall) {
        ctx.strokeStyle = i === 3 || i === 4 ? '#c77f62' : '#d5d0c5';
        ctx.lineWidth = 2.4;
      } else {
        ctx.strokeStyle = proposedActive ? '#7de0f5' : '#9aa4ab';
        ctx.lineWidth = 1.6;
      }
      ctx.stroke();
    }

    // Hover teleport preview ring
    if (hoverWorld) {
      const [hx, hy] = toCanvas(hoverWorld[0], hoverWorld[1]);
      const ok = isWalkable(hoverWorld[0], hoverWorld[1], proposedActive);
      ctx.beginPath();
      ctx.arc(hx, hy, 5.2, 0, Math.PI * 2);
      ctx.strokeStyle = ok ? 'rgba(243, 188, 116, 0.92)' : 'rgba(255, 110, 110, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Player / Camera indicator
    if (playerState) {
      const inFirst = playerState.mode === 'first';
      const pxWorld = inFirst ? playerState.x : playerState.targetX;
      const pzWorld = inFirst ? playerState.z : playerState.targetZ;

      const [px, py] = toCanvas(pxWorld, pzWorld);
      const angle = Math.atan2(playerState.forwardZ, playerState.forwardX);

      // Subtle FOV wedge
      const fovHalf = 0.54; // ~31 deg each side
      const wedgeLen = inFirst ? 28 : 20;
      const wedgeGrad = ctx.createRadialGradient(px, py, 2, px, py, wedgeLen);
      wedgeGrad.addColorStop(0, inFirst ? 'rgba(243, 188, 116, 0.48)' : 'rgba(130, 224, 245, 0.36)');
      wedgeGrad.addColorStop(1, 'rgba(243, 188, 116, 0)');

      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, wedgeLen, angle - fovHalf, angle + fovHalf);
      ctx.closePath();
      ctx.fillStyle = wedgeGrad;
      ctx.fill();

      // Crisp directional cone / arrow
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(7.5, 0);
      ctx.lineTo(-4.8, -4.4);
      ctx.lineTo(-2.6, 0);
      ctx.lineTo(-4.8, 4.4);
      ctx.closePath();
      ctx.fillStyle = inFirst ? '#f3bc74' : '#7de0f5';
      ctx.strokeStyle = '#0e241b';
      ctx.lineWidth = 1.3;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // North indicator (top-left)
    ctx.save();
    ctx.fillStyle = 'rgba(243, 188, 116, 0.9)';
    ctx.font = '700 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('N ▲', 8, 7);

    // 50 ft scale bar (bottom-right)
    const barPx = 50 * scale;
    const bx = cssWidth - barPx - 9;
    const by = cssHeight - 10;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx, by - 3);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + barPx, by);
    ctx.lineTo(bx + barPx, by - 3);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '600 8px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('50 ft', bx + barPx / 2, by - 2);
    ctx.restore();

    ctx.restore();
  }

  function handlePointerMove(e) {
    if (e.pointerType === 'touch') return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const [wx, wz] = toWorld(cx, cy);
    if (isInsideRooftop(wx, wz)) {
      hoverWorld = [wx, wz];
      canvas.style.cursor = isWalkable(wx, wz, lastProposed) ? 'pointer' : 'crosshair';
      dirty = true;
      if (lastPlayerState) draw(lastPlayerState, lastProposed);
    } else if (hoverWorld !== null) {
      hoverWorld = null;
      canvas.style.cursor = 'default';
      dirty = true;
      if (lastPlayerState) draw(lastPlayerState, lastProposed);
    }
  }

  function handlePointerLeave() {
    if (hoverWorld !== null) {
      hoverWorld = null;
      canvas.style.cursor = 'default';
      dirty = true;
      if (lastPlayerState) draw(lastPlayerState, lastProposed);
    }
  }

  function handleClick(e) {
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const [wx, wz] = toWorld(cx, cy);
    if (isInsideRooftop(wx, wz)) {
      onTeleport(wx, wz);
    }
  }

  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  canvas.addEventListener('click', handleClick);

  resize();

  return {
    draw,
    resize,
    isDirty: () => dirty,
    markDirty: () => {
      dirty = true;
    },
    dispose() {
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('click', handleClick);
    }
  };
}
