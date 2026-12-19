/**
 * Fast AABB building/perimeter collision resolver and ramp ground height sampler.
 */
export class SpatialCollider {
  /**
   * @param {import('./CityMap.js').CityMap} cityMap
   */
  constructor(cityMap) {
    this.cityMap = cityMap;
  }

  /**
   * Resolve a car's horizontal position and velocity against world bounds and buildings.
   * @param {{ x: number, y?: number, z: number, vx?: number, vz?: number, speed?: number }} carState
   * @param {number} [radius=2.2]
   * @returns {{ collided: boolean, impactSpeed: number, normalX: number, normalZ: number }}
   */
  resolveCarWorldCollision(carState, radius = 2.2) {
    const result = { collided: false, impactSpeed: 0, normalX: 0, normalZ: 0 };
    if (!carState || !this.cityMap) return result;

    const halfWorld = this.cityMap.config.worldSize * 0.5 - radius - 2;
    const vx = carState.vx || 0;
    const vz = carState.vz || 0;

    // Outer world bounds
    if (carState.x < -halfWorld) {
      carState.x = -halfWorld;
      result.collided = true;
      result.normalX = 1;
      result.impactSpeed = Math.abs(vx);
    } else if (carState.x > halfWorld) {
      carState.x = halfWorld;
      result.collided = true;
      result.normalX = -1;
      result.impactSpeed = Math.abs(vx);
    }

    if (carState.z < -halfWorld) {
      carState.z = -halfWorld;
      result.collided = true;
      result.normalZ = 1;
      result.impactSpeed = Math.max(result.impactSpeed, Math.abs(vz));
    } else if (carState.z > halfWorld) {
      carState.z = halfWorld;
      result.collided = true;
      result.normalZ = -1;
      result.impactSpeed = Math.max(result.impactSpeed, Math.abs(vz));
    }

    // Building AABBs
    const boxes = this.cityMap.buildingAABBs || [];
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const closestX = Math.max(b.minX, Math.min(carState.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(carState.z, b.maxZ));

      const dx = carState.x - closestX;
      const dz = carState.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        let nx = 0;
        let nz = 0;
        let dist = Math.sqrt(distSq);

        if (dist > 0.0001) {
          nx = dx / dist;
          nz = dz / dist;
          const push = radius - dist;
          carState.x += nx * push;
          carState.z += nz * push;
        } else {
          // Center inside AABB: push out along nearest edge
          const left = Math.abs(carState.x - b.minX);
          const right = Math.abs(b.maxX - carState.x);
          const front = Math.abs(carState.z - b.minZ);
          const back = Math.abs(b.maxZ - carState.z);
          const minEdge = Math.min(left, right, front, back);
          if (minEdge === left) {
            carState.x = b.minX - radius;
            nx = -1;
          } else if (minEdge === right) {
            carState.x = b.maxX + radius;
            nx = 1;
          } else if (minEdge === front) {
            carState.z = b.minZ - radius;
            nz = -1;
          } else {
            carState.z = b.maxZ + radius;
            nz = 1;
          }
        }

        const impact = Math.abs(vx * nx + vz * nz);
        result.collided = true;
        result.normalX = nx;
        result.normalZ = nz;
        result.impactSpeed = Math.max(result.impactSpeed, impact || Math.abs(carState.speed || 0));
      }
    }

    if (result.collided) {
      const vn = (carState.vx || 0) * result.normalX + (carState.vz || 0) * result.normalZ;
      if (vn < 0) {
        carState.vx -= 1.35 * vn * result.normalX;
        carState.vz -= 1.35 * vn * result.normalZ;
      }
    }

    return result;
  }

  /**
   * Sample ground height and ramp slope at a world (x, z) position.
   * @param {number} x
   * @param {number} z
   * @returns {{ y: number, onRamp: boolean, slopePitch: number }}
   */
  getGroundHeight(x, z) {
    const ramps = this.cityMap ? this.cityMap.ramps : [];
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const cos = Math.cos(-r.rotY);
      const sin = Math.sin(-r.rotY);
      const dx = x - r.x;
      const dz = z - r.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;

      const hw = r.width * 0.5;
      const hl = r.length * 0.5;
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hl) {
        const t = (lz + hl) / r.length; // 0..1
        return {
          y: t * r.height,
          onRamp: true,
          slopePitch: r.slopePitch,
        };
      }
    }

    return { y: 0, onRamp: false, slopePitch: 0 };
  }
}
