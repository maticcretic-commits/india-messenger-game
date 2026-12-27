/**
 * Simple collision — circle + axis-aligned box colliders on the flat
 * gameplay plane (x = lonDeg, z = -latDeg). Buildings register a solid;
 * player movement resolves against them with sliding, so the player can
 * never cross a building, stall, monument or boundary wall.
 */

/** A circle collider: { x, z, r } */
export interface Collider {
  x: number;
  z: number;
  r: number;
}

/** An axis-aligned box collider: centre {x,z}, half extents {hx,hz}. */
export interface BoxCollider {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

const colliders: Collider[] = [];
const boxes: BoxCollider[] = [];

/** Oriented box: centre, unit axes a/b in plane, half extents along them. */
export interface OrientedBox {
  x: number; z: number;
  ax: number; az: number; bx: number; bz: number;
  hx: number; hz: number;
}
const oboxes: OrientedBox[] = [];
export function addOrientedBoxCollider(
  x: number, z: number, ax: number, az: number, bx: number, bz: number,
  hx: number, hz: number,
): void {
  const la = Math.hypot(ax, az) || 1;
  const lb = Math.hypot(bx, bz) || 1;
  oboxes.push({ x, z, ax: ax / la, az: az / la, bx: bx / lb, bz: bz / lb, hx, hz });
}

/** Register a circle collider. Call during biome construction. */
export function addCollider(x: number, z: number, r: number): void {
  colliders.push({ x, z, r });
}

/** Register a box collider (building footprint). */
export function addBoxCollider(x: number, z: number, hx: number, hz: number): void {
  boxes.push({ x, z, hx: Math.abs(hx), hz: Math.abs(hz) });
}

/** Clear all colliders (e.g. on world rebuild). */
export function clearColliders(): void {
  colliders.length = 0;
  boxes.length = 0;
  oboxes.length = 0;
}

/**
 * Resolve a position against all colliders.
 * Pushes the point out of any overlapping solid, sliding along walls.
 * Two passes so corners (two solids meeting) settle instead of snagging.
 * Returns true if any collision was resolved.
 */
export function resolveCollision(px: number, pz: number, playerR = 0.42): { x: number; z: number; hit: boolean } {
  let x = px;
  let z = pz;
  let hit = false;

  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      const dx = x - c.x;
      const dz = z - c.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const minDist = c.r + playerR;
      if (dist < minDist && dist > 0.0001) {
        const push = minDist - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
        hit = true;
      } else if (dist <= 0.0001) {
        x = c.x + minDist;
        hit = true;
      }
    }

    for (const b of boxes) {
      // Closest point on the box to the player centre.
      const cx = Math.max(b.x - b.hx, Math.min(x, b.x + b.hx));
      const cz = Math.max(b.z - b.hz, Math.min(z, b.z + b.hz));
      const dx = x - cx;
      const dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > playerR * playerR) continue;
      hit = true;
      if (d2 > 0.000001) {
        // Outside (or on an edge): push out along the closest-point normal.
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * playerR;
        z = cz + (dz / d) * playerR;
      } else {
        // Centre inside the box: exit through the shallowest side.
        const left = x - (b.x - b.hx);
        const right = b.x + b.hx - x;
        const top = z - (b.z - b.hz);
        const bottom = b.z + b.hz - z;
        const m = Math.min(left, right, top, bottom);
        if (m === left) x = b.x - b.hx - playerR;
        else if (m === right) x = b.x + b.hx + playerR;
        else if (m === top) z = b.z - b.hz - playerR;
        else z = b.z + b.hz + playerR;
      }
    }

    for (const b of oboxes) {
      // Player in box frame, clamp, push out along closest-point normal.
      const rx = x - b.x;
      const rz = z - b.z;
      // Dual-basis transform (axes are near- but not exactly orthogonal).
      const det = b.ax * b.bz - b.az * b.bx;
      const lx = (rx * b.bz - rz * b.bx) / det;
      const lz = (b.ax * rz - b.az * rx) / det;
      const cx = Math.max(-b.hx, Math.min(lx, b.hx));
      const cz = Math.max(-b.hz, Math.min(lz, b.hz));
      const dx = lx - cx;
      const dz = lz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > playerR * playerR) continue;
      hit = true;
      let nx = lx;
      let nz = lz;
      if (d2 > 0.000001) {
        const d = Math.sqrt(d2);
        nx = cx + (dx / d) * playerR;
        nz = cz + (dz / d) * playerR;
      } else {
        const left = lx + b.hx;
        const right = b.hx - lx;
        const top = lz + b.hz;
        const bottom = b.hz - lz;
        const m = Math.min(left, right, top, bottom);
        if (m === left) nx = -b.hx - playerR;
        else if (m === right) nx = b.hx + playerR;
        else if (m === top) nz = -b.hz - playerR;
        else nz = b.hz + playerR;
      }
      x = b.x + nx * b.ax + nz * b.bx;
      z = b.z + nx * b.az + nz * b.bz;
    }
  }

  return { x, z, hit };
}

/**
 * Swept move: substep the segment so a lag frame / fast run can never
 * tunnel through a thin wall (kinematic-controller pattern, GitHub research
 * 28 Dec 2026). Step <= playerR/2, resolve each substep, wall sliding kept.
 */
export function resolveSweep(
  fromX: number, fromZ: number, toX: number, toZ: number, playerR = 0.42,
): { x: number; z: number; hit: boolean } {
  const dist = Math.hypot(toX - fromX, toZ - fromZ);
  const steps = Math.max(1, Math.min(24, Math.ceil(dist / (playerR * 0.5))));
  let x = fromX; let z = fromZ; let hit = false;
  const stepX = (toX - fromX) / steps;
  const stepZ = (toZ - fromZ) / steps;
  for (let i = 1; i <= steps; i++) {
    // Incremental from resolved pos: a wall push-out is never undone by
    // the next absolute target (that would tunnel through the far side).
    const r = resolveCollision(x + stepX, z + stepZ, playerR);
    x = r.x; z = r.z; hit = hit || r.hit;
  }
  return { x, z, hit };
}

/** True if a point (with radius) overlaps any solid — for QA/tests. */
export function isBlocked(px: number, pz: number, playerR = 0.42): boolean {
  for (const c of colliders) {
    const dx = px - c.x;
    const dz = pz - c.z;
    if (dx * dx + dz * dz < (c.r + playerR) * (c.r + playerR)) return true;
  }
  for (const b of boxes) {
    const cx = Math.max(b.x - b.hx, Math.min(px, b.x + b.hx));
    const cz = Math.max(b.z - b.hz, Math.min(pz, b.z + b.hz));
    const dx = px - cx;
    const dz = pz - cz;
    if (dx * dx + dz * dz < playerR * playerR) return true;
  }
  for (const b of oboxes) {
    const rx = px - b.x;
    const rz = pz - b.z;
    const det = b.ax * b.bz - b.az * b.bx;
    const lx = (rx * b.bz - rz * b.bx) / det;
    const lz = (b.ax * rz - b.az * rx) / det;
    const cx = Math.max(-b.hx, Math.min(lx, b.hx));
    const cz = Math.max(-b.hz, Math.min(lz, b.hz));
    const dx = lx - cx;
    const dz = lz - cz;
    if (dx * dx + dz * dz < playerR * playerR) return true;
  }
  return false;
}

/** Get collider counts (for debugging). */
export function colliderCount(): number {
  return colliders.length + boxes.length + oboxes.length;
}
export function boxColliderCount(): number {
  return boxes.length + oboxes.length;
}
