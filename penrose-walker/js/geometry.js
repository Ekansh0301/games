// Isometric projection maths and direction tables.
//
// Camera elevation is the canonical isometric angle atan(1/sqrt2). At azimuth
// theta the toward-camera vector is V = (cosPhi*cos t, sinPhi, cosPhi*sin t).
// Shifting any point by k * ISO_RAY[theta] (theta = 45/135/225/315) changes its
// depth but not its screen position: that is what makes an "optical seam" exact.

export const ELEVATION = Math.atan(1 / Math.SQRT2);
export const COS_PHI = Math.cos(ELEVATION);
export const SIN_PHI = Math.sin(ELEVATION);

export const ISO_RAY = {
  45:  { x:  1, y: 1, z:  1 },
  135: { x: -1, y: 1, z:  1 },
  225: { x: -1, y: 1, z: -1 },
  315: { x:  1, y: 1, z: -1 }
};

export const DIRS = {
  px: { dx:  1, dz:  0, opp: 'nx' },
  nx: { dx: -1, dz:  0, opp: 'px' },
  pz: { dx:  0, dz:  1, opp: 'nz' },
  nz: { dx:  0, dz: -1, opp: 'pz' }
};
export const DIR_LIST = ['px', 'nx', 'pz', 'nz'];

export function normAngle(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Shortest signed rotation (degrees) that takes `fromDeg` to `toDeg`. */
export function angleDelta(fromDeg, toDeg) {
  return normAngle(toDeg - fromDeg + 180) - 180;
}

/** Orthographic projection. Writes into `out` (or allocates) {u, v, depth}. */
export function project(x, y, z, cosT, sinT, out = {}) {
  const horizontal = x * cosT + z * sinT;
  out.u = x * sinT - z * cosT;
  out.v = y * COS_PHI - horizontal * SIN_PHI;
  out.depth = y * SIN_PHI + horizontal * COS_PHI;
  return out;
}
