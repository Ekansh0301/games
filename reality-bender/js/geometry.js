/**
 * Isometric projection and "optical illusion" geometry.
 *
 * The screen grid coordinates of a tile are (u, v) = (rx - z, ry - z), where
 * (rx, ry) is the tile's (x, y) rotated by the current view rotation.
 * Shifting a tile by (k, k, k) leaves it on the exact same screen pixel, which
 * is why tiles at different heights can visually meet edge to edge.
 */

/** Rotated x for a normalised rotation index 0..3 (no allocation). */
export function viewRx(x, y, r) {
  switch (r) {
    case 0: return x;
    case 1: return -y;
    case 2: return -x;
    default: return y;
  }
}

/** Rotated y for a normalised rotation index 0..3 (no allocation). */
export function viewRy(x, y, r) {
  switch (r) {
    case 0: return y;
    case 1: return x;
    case 2: return -y;
    default: return -x;
  }
}

export function normalizeRotation(rotIndex) {
  return ((rotIndex % 4) + 4) % 4;
}

export function rotateXY(x, y, rotIndex) {
  const r = normalizeRotation(rotIndex);
  return { rx: viewRx(x, y, r), ry: viewRy(x, y, r) };
}

export function inverseRotateXY(rx, ry, rotIndex) {
  const r = normalizeRotation(rotIndex);
  if (r === 0) return { x: rx, y: ry };
  if (r === 1) return { x: ry, y: -rx };
  if (r === 2) return { x: -rx, y: -ry };
  return { x: -ry, y: rx };
}

export function getScreenUV(x, y, z, rotIndex) {
  const { rx, ry } = rotateXY(x, y, rotIndex);
  return { u: rx - z, v: ry - z, depth: rx + ry + z };
}

/**
 * Level-construction helper: the 3D point that lines up optically with
 * `anchor` at view rotation `rot`, offset by (du, dv) on screen and `dz` in height.
 */
export function optPoint(anchor, rot, du, dv, dz) {
  const uv = getScreenUV(anchor.x, anchor.y, anchor.z, rot);
  const nz = anchor.z + dz;
  const rx = uv.u + du + nz;
  const ry = uv.v + dv + nz;
  const inv = inverseRotateXY(rx, ry, rot);
  return { x: inv.x, y: inv.y, z: nz };
}
