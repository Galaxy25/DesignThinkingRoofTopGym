// Exact rooftop footprint and equipment layout (all units in feet)
// Preserved from the original Cal Poly Recreation Center rooftop walkthrough (~6,600 sq ft)

export const ROOFTOP_POLY = [
  [70.4, -48.3],  // 0 -> 1: North concrete/stucco wall (entry door)
  [112.1, -47.4], // 1 -> 2: East concrete/stucco wall (rig, barbells, plates)
  [111.0, 19.9],  // 2 -> 3: Short glass return corner
  [111.0, 24.7],  // 3 -> 4: South terracotta Rec Center gym wall with clerestory windows
  [15.1, 29.1],   // 4 -> 5: East terracotta gym wall along 35-yd sprint track
  [13.2, 147.2],  // 5 -> 6: South end of sprint track (glass railing)
  [-0.1, 147.0],  // 6 -> 7: West edge of sprint track overlooking pools (glass railing)
  [0.0, 0.0],     // 7 -> 8: Pool deck overlook (glass railing)
  [27.4, 8.3],    // 8 -> 9: Terrace jog (glass railing)
  [27.2, 14.3],   // 9 -> 10: Terrace edge (glass railing)
  [50.1, 14.4]    // 10 -> 0: Angled overlook facing lap pool (glass railing)
];

export const CAP_HEIGHT = 1 / 12; // 1 inch perimeter curb above turf

export const BENCH_CENTERS = [78.5, 85, 91.5];
export const BENCH_Z = -39.2;

export const PLATE_SETS = [
  { weight: 45, thickness: 0.23, radius: 0.75, accent: '#2563eb' },
  { weight: 35, thickness: 0.19, radius: 0.69, accent: '#eab308' },
  { weight: 25, thickness: 0.15, radius: 0.60, accent: '#16a34a' },
  { weight: 10, thickness: 0.10, radius: 0.46, accent: '#e2e8f0' }
];

export const MAT_RACK = {
  x: 95,
  z: 24.7 + ((111 - 95) * 4.4) / 95.9,
  rotationY: Math.atan2(4.4, 95.9),
  matLocalX: -15.1,
  matLocalZ: -4.1,
  bellLocalX: -17.0,
  bellLocalZ: -5.8
};

export const PLYO_STACK = {
  x: 104.7,
  z: 22.7,
  boxes: [
    { width: 5.0, depth: 3.4, inches: 30, color: '#a94438' },
    { width: 4.5, depth: 3.0, inches: 24, color: '#286ab2' },
    { width: 4.0, depth: 2.6, inches: 20, color: '#297d67' }
  ]
};

export const PLATE_TREE = { x: 13, z: 27 };
export const PUSH_SLED = { x: 11, z: 37 };

// Yard markings along both turf runs
export function computeYardMarks() {
  const marks = [];
  const addRun = (startZ, yards, edges, runId) => {
    for (let n = 0; n <= yards; n++) {
      const z = startZ + n * 3;
      const [left, right] = edges(z);
      marks.push({ n, z, left, right, runId });
    }
  };
  addRun(-39, 20, (z) => [Math.max(55, 69 - (z + 39) * 0.32), 103], 'main');
  addRun(34, 35, () => [1.4, 12], 'sled');
  return marks;
}

export const YARD_MARKS = computeYardMarks();

// Point-in-polygon check
export function isInsideRooftop(a, b) {
  let ok = false;
  for (let i = 0, j = ROOFTOP_POLY.length - 1; i < ROOFTOP_POLY.length; j = i++) {
    const [u, v] = ROOFTOP_POLY[i];
    const [s, t] = ROOFTOP_POLY[j];
    if ((v > b) !== (t > b) && a < ((s - u) * (b - v)) / (t - v) + u) {
      ok = !ok;
    }
  }
  return ok;
}

// Collision check matching all rooftop railings and equipment footprints
export function isWalkable(a, b, proposedActive = true) {
  const inBounds = [
    [0.85, 0],
    [-0.85, 0],
    [0, 0.85],
    [0, -0.85]
  ].every(([u, v]) => isInsideRooftop(a + u, b + v));

  if (!inBounds) return false;
  if (!proposedActive) return true; // Bare roof has no gym equipment

  const plyoClear = !(
    Math.abs(a - PLYO_STACK.x) < PLYO_STACK.boxes[0].width / 2 + 0.65 &&
    Math.abs(b - PLYO_STACK.z) < PLYO_STACK.boxes[0].depth / 2 + 0.65
  );
  const treeClear = !(
    Math.abs(a - PLATE_TREE.x) < 2.1 && Math.abs(b - PLATE_TREE.z) < 1.8
  );
  const eastStorageClear = !(a > 107.8 && b >= -5.3 && b < 18.5);
  const benchClear = !(
    Math.abs(b - BENCH_Z) < 2.8 &&
    BENCH_CENTERS.some((cx) => Math.abs(a - cx) < 1.45)
  );
  const matRackClear = !(
    Math.abs(a - MAT_RACK.x) < 4.7 && b > MAT_RACK.z - 3.65
  );
  const rigClear = !(a > 106 && b < -6 && b > -42);
  const dbClear = !(b < -43.8 && a > 72 && a < 98);
  const sledClear = !(a > 8.8 && a < 13.2 && b > 34 && b < 40);

  return (
    plyoClear &&
    treeClear &&
    eastStorageClear &&
    benchClear &&
    matRackClear &&
    rigClear &&
    dbClear &&
    sledClear
  );
}

// Curated camera presets for walkthrough & stakeholder presentations
export const VIEWPOINTS = {
  entry: {
    label: 'Entry Deck',
    mode: 'first',
    pos: [103, 5.65, -43],
    yaw: 2.86,
    pitch: -0.07
  },
  rig: {
    label: 'Strength Zone',
    mode: 'orbit',
    pos: [67, 14, -12],
    target: [99, 3.5, -24]
  },
  sled: {
    label: '35-Yd Sled Track',
    mode: 'orbit',
    pos: [-16, 17, 15],
    target: [9, 2, 70]
  },
  poolside: {
    label: 'Pool Overlook',
    mode: 'orbit',
    pos: [14, 15, -24],
    target: [72, 2, -6]
  },
  aerial: {
    label: 'Aerial Overview',
    mode: 'overview',
    pos: [-92, 145, 165],
    target: [52, 0, 40]
  }
};

// Approximate real-world anchor for Cal Poly Recreation Center (Building 43) rooftop terrace
export const CAL_POLY_REC_ANCHOR = {
  lat: 35.30095,
  lng: -120.65945,
  elevationOffsetFt: 24,
  headingDeg: 18
};
