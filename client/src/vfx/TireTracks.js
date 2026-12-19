import * as THREE from 'three';

export class TireTracks {
  constructor(scene) {
    this.limit = matchMedia('(pointer: coarse)').matches ? 96 : 320;
    const geo = new THREE.PlaneGeometry(0.23, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
      color: 0x060609, transparent: true, opacity: 0.62, depthWrite: false
    }), this.limit);
    this.mesh.frustumCulled = false;
    this.segment = new THREE.Object3D();
    scene.add(this.mesh);
    this.reset();
  }

  reset() {
    this.mesh.count = this.cursor = 0;
    this.last = null;
  }

  update(car) {
    if (!car.alive || !car.grounded || !car.drifting || car.y > 0.05) {
      this.last = null;
      return;
    }
    const sin = Math.sin(car.rotY), cos = Math.cos(car.rotY);
    const x = car.x - sin * 1.5, z = car.z - cos * 1.5;
    const prev = this.last;
    if (prev) {
      const distance = Math.hypot(x - prev.x, z - prev.z);
      if (distance < 0.48) return;
      if (distance < 6) {
        for (const side of [-1, 1]) {
          const ax = prev.x + side * prev.cos, az = prev.z - side * prev.sin;
          const dx = x + side * cos - ax, dz = z - side * sin - az;
          const obj = this.segment;
          obj.position.set(ax + dx / 2, 0.024, az + dz / 2);
          obj.rotation.y = Math.atan2(dx, dz);
          obj.scale.z = Math.hypot(dx, dz) + 0.05;
          obj.updateMatrix();
          this.mesh.setMatrixAt(this.cursor, obj.matrix);
          this.cursor = (this.cursor + 1) % this.limit;
          this.mesh.count = Math.min(this.limit, this.mesh.count + 1);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    this.last = { x, z, sin, cos };
  }
}
