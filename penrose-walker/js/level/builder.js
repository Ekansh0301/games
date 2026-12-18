// Level construction DSL. Levels are built from tiles on an integer grid,
// "optical edges" (seams that only connect when the camera sits at an exact
// azimuth) and quantum switches that lift whole groups of tiles into place.

import { DIRS, ISO_RAY } from '../geometry.js';

export class LevelBuilder {
  constructor(meta) {
    this.meta = meta;
    this.tiles = [];
    this.pillars = [];
    this.opticalEdges = [];
    this.switches = [];
    this.tileMap = new Map();
    this.coordSet = new Set();
    this.nextId = 1;
    this.startId = null;
    this.goalId = null;
  }

  key(x, y, z) {
    return `${x},${y},${z}`;
  }

  hasTileAt(x, y, z) {
    return this.coordSet.has(this.key(x, y, z));
  }

  /** type: 'deck' | 'stair' | 'switch' | 'goal'. Stairs rise toward `dir`. */
  addTile(x, y, z, type = 'deck', opts = {}) {
    const id = opts.id || `t${this.nextId++}`;
    const tile = {
      id, x, y, z, type,
      dir: opts.dir || null,
      group: opts.group || 'static',
      switchId: opts.switchId || null
    };
    this.tiles.push(tile);
    this.tileMap.set(id, tile);
    this.coordSet.add(this.key(x, y, z));
    if (opts.isStart) this.startId = id;
    if (type === 'goal') this.goalId = id;
    return tile;
  }

  addPillarBelow(x, y, z, depth = 3, group = 'static') {
    for (let d = 1; d <= depth; d++) {
      const py = y - d;
      if (this.hasTileAt(x, py, z)) break;
      this.pillars.push({ x, y: py, z, group, isTip: d === depth });
    }
  }

  /** Height of the tile's edge when leaving it in direction `dir`. */
  exitHeight(tile, dir) {
    if (tile.type === 'stair') {
      if (dir === tile.dir) return tile.y + 1;
      if (dir === DIRS[tile.dir].opp) return tile.y;
    }
    return tile.y;
  }

  /** Adds a physically adjacent tile next to `fromTile`. */
  stepFrom(fromTile, stepDir, type = 'deck', opts = {}) {
    const d = DIRS[stepDir];
    const boundaryY = this.exitHeight(fromTile, stepDir);
    let ty = boundaryY;
    let stairDir = opts.dir || null;
    if (type === 'stair') {
      if (!stairDir) stairDir = stepDir;
      if (stairDir === DIRS[stepDir].opp) ty = boundaryY - 1;
    }
    return this.addTile(
      fromTile.x + d.dx, ty, fromTile.z + d.dz, type,
      Object.assign({ group: fromTile.group, dir: stairDir }, opts)
    );
  }

  /**
   * Adds a tile that appears adjacent to `fromTile` only when viewed from
   * `lockAngle`. It is displaced along the isometric view ray by k units, which
   * changes depth but leaves the projected screen position untouched.
   */
  opticalJumpFrom(fromTile, stepDir, lockAngle, kMag = 3, type = 'deck', opts = {}) {
    const d = DIRS[stepDir];
    const r = ISO_RAY[lockAngle];
    const dot = d.dx * r.x + d.dz * r.z;
    const k = (dot >= 0 ? 1 : -1) * Math.abs(kMag);

    const boundaryY = this.exitHeight(fromTile, stepDir);
    let apparentY = boundaryY;
    let stairDir = opts.dir || null;
    if (type === 'stair') {
      if (!stairDir) stairDir = stepDir;
      if (stairDir === DIRS[stepDir].opp) apparentY = boundaryY - 1;
    }

    const target = this.addTile(
      fromTile.x + d.dx + k * r.x,
      apparentY + k * r.y,
      fromTile.z + d.dz + k * r.z,
      type,
      Object.assign({ dir: stairDir }, opts)
    );

    this.opticalEdges.push({
      id: `opt_${this.opticalEdges.length + 1}`,
      from: fromTile.id,
      to: target.id,
      stepDir,
      oppDir: d.opp,
      lockAngle,
      k,
      requiresSwitches: opts.requiresSwitches || []
    });
    return target;
  }

  /** Makes `tile` a pad that, once stepped on, moves `targetGroup` from `restOffset` to its home. */
  registerSwitch(switchId, tile, targetGroup, restOffset, activeOffset = [0, 0, 0]) {
    tile.type = 'switch';
    tile.switchId = switchId;
    this.switches.push({ id: switchId, tileId: tile.id, targetGroup, restOffset, activeOffset });
  }

  build() {
    const physicalEdges = [];
    const groupSwitch = new Map();
    for (const sw of this.switches) groupSwitch.set(sw.targetGroup, sw.id);

    for (let i = 0; i < this.tiles.length; i++) {
      for (let j = i + 1; j < this.tiles.length; j++) {
        const a = this.tiles[i];
        const b = this.tiles[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        if (Math.abs(dx) + Math.abs(dz) !== 1) continue;

        const dirAB = dx === 1 ? 'px' : dx === -1 ? 'nx' : dz === 1 ? 'pz' : 'nz';
        const dirBA = DIRS[dirAB].opp;

        if (a.type === 'stair' && dirAB !== a.dir && dirAB !== DIRS[a.dir].opp) continue;
        if (b.type === 'stair' && dirBA !== b.dir && dirBA !== DIRS[b.dir].opp) continue;
        if (this.exitHeight(a, dirAB) !== this.exitHeight(b, dirBA)) continue;

        const reqs = [];
        if (a.group !== b.group) {
          if (groupSwitch.has(a.group)) reqs.push(groupSwitch.get(a.group));
          if (groupSwitch.has(b.group)) reqs.push(groupSwitch.get(b.group));
        }
        physicalEdges.push({ a: a.id, b: b.id, dirAB, dirBA, requiresSwitches: reqs });
      }
    }

    // An optical seam touching a movable group needs that group's switch.
    for (const oe of this.opticalEdges) {
      const a = this.tileMap.get(oe.from);
      const b = this.tileMap.get(oe.to);
      const reqs = new Set(oe.requiresSwitches);
      if (groupSwitch.has(a.group)) reqs.add(groupSwitch.get(a.group));
      if (groupSwitch.has(b.group)) reqs.add(groupSwitch.get(b.group));
      oe.requiresSwitches = Array.from(reqs);
    }

    return {
      ...this.meta,
      startId: this.startId,
      goalId: this.goalId,
      tiles: this.tiles,
      pillars: this.pillars,
      physicalEdges,
      opticalEdges: this.opticalEdges,
      switches: this.switches
    };
  }
}
