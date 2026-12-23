// Third-person camera occlusion helper (pure math, no Three.js).
// Pulls the camera in front of any geometry between the look pivot and the desired camera spot.

import { rayBox } from './combat.ts';
import type { SolidBox } from './arena.ts';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraResolution {
  x: number;
  y: number;
  z: number;
  /** Distance from the pivot to the resolved camera position. */
  dist: number;
  /** True when geometry forced the camera closer than requested. */
  blocked: boolean;
}

/**
 * Cast a ray from the pivot toward the desired camera position. Every blocker is inflated by
 * `pad` so the camera never sits flush against a wall. On a hit the camera is placed `margin`
 * in front of the first surface; it is only kept `minDist` away from the pivot when the hit is
 * farther than that (a roof right above the pivot pulls the camera under it without a floor
 * pushing the camera through the geometry).
 */
export function resolveCamera(
  pivot: Point3,
  desired: Point3,
  blockers: SolidBox[],
  pad = 0.3,
  minDist = 0.7,
  margin = 0.25,
): CameraResolution {
  const dx = desired.x - pivot.x;
  const dy = desired.y - pivot.y;
  const dz = desired.z - pivot.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) return { x: desired.x, y: desired.y, z: desired.z, dist: 0, blocked: false };
  const nx = dx / dist;
  const ny = dy / dist;
  const nz = dz / dist;

  let best = dist;
  const probe: SolidBox = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  for (const b of blockers) {
    probe.minX = b.minX - pad;
    probe.maxX = b.maxX + pad;
    probe.minY = b.minY - pad;
    probe.maxY = b.maxY + pad;
    probe.minZ = b.minZ - pad;
    probe.maxZ = b.maxZ + pad;
    const t = rayBox(pivot.x, pivot.y, pivot.z, nx, ny, nz, probe);
    if (t != null && t < best) best = t;
  }
  if (best >= dist) return { x: desired.x, y: desired.y, z: desired.z, dist, blocked: false };

  const d = Math.min(dist, Math.max(Math.min(minDist, dist), best - margin));
  return { x: pivot.x + nx * d, y: pivot.y + ny * d, z: pivot.z + nz * d, dist: d, blocked: true };
}
