import * as THREE from 'three';

/**
 * Renders the target sky-beam beacon, checkpoint ring, shrinking hazard zone,
 * and a 3D directional arrow above the player vehicle.
 */
export class BeaconSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./ThemeManager.js').ThemeManager} themeManager
   */
  constructor(scene, themeManager) {
    this.scene = scene;
    this.themeManager = themeManager;
    this._targetPos = null;
    this._time = 0;

    const palette = themeManager ? themeManager.getPalette() : { accentPrimary: 0x00e5ff, accentSecondary: 0xff2bd6 };

    // Target beacon group
    this._beaconGroup = new THREE.Group();
    this._beaconGroup.visible = false;

    const beamGeo = new THREE.CylinderGeometry(3.2, 10, 320, 14, 1, true);
    this._beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd76a,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const beamMesh = new THREE.Mesh(beamGeo, this._beamMat);
    beamMesh.position.y = 160;
    this._beaconGroup.add(beamMesh);

    const haloGeo = new THREE.TorusGeometry(12, 1.4, 8, 28);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffd76a,
      transparent: true,
      opacity: 0.85,
      fog: false,
    });
    this._haloMesh = new THREE.Mesh(haloGeo, haloMat);
    this._haloMesh.position.y = 26;
    this._beaconGroup.add(this._haloMesh);

    const ringGeo = new THREE.RingGeometry(0.82, 1, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this._ringMat = new THREE.MeshBasicMaterial({
      color: palette.accentPrimary,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._ringMesh = new THREE.Mesh(ringGeo, this._ringMat);
    this._ringMesh.position.y = 0.25;
    this._beaconGroup.add(this._ringMesh);

    this.scene.add(this._beaconGroup);

    // Shrinking hazard zone ring for last_car_standing
    const zoneGeo = new THREE.RingGeometry(0.97, 1, 64);
    zoneGeo.rotateX(-Math.PI / 2);
    this._zoneMat = new THREE.MeshBasicMaterial({
      color: 0xff3b3b,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._zoneMesh = new THREE.Mesh(zoneGeo, this._zoneMat);
    this._zoneMesh.position.y = 0.6;
    this._zoneMesh.visible = false;
    this.scene.add(this._zoneMesh);

    // Sleek low-profile directional chevron arrow orbiting at bumper level
    const arrowGeo = new THREE.ConeGeometry(0.42, 1.2, 3);
    arrowGeo.rotateX(Math.PI / 2);
    this._arrowMat = new THREE.MeshBasicMaterial({
      color: palette.accentSecondary,
      transparent: true,
      opacity: 0.9,
    });
    this._arrowMesh = new THREE.Mesh(arrowGeo, this._arrowMat);
    this._arrowMesh.visible = false;
    this.scene.add(this._arrowMesh);

    if (this.themeManager && this.themeManager.onChange) {
      this.themeManager.onChange((p) => {
        this._beamMat.color.setHex(p.accentPrimary);
        this._ringMat.color.setHex(p.accentPrimary);
        this._arrowMat.color.setHex(p.accentSecondary);
      });
    }
  }

  /**
   * Show or hide the target sky-beam beacon and ground ring.
   * @param {{ x: number, z: number } | null} posOrNull
   * @param {number} [radius=14]
   */
  setTarget(posOrNull, radius = 14) {
    if (!posOrNull) {
      this._targetPos = null;
      this._beaconGroup.visible = false;
      this._arrowMesh.visible = false;
      return;
    }

    this._targetPos = { x: posOrNull.x, z: posOrNull.z };
    this._beaconGroup.position.set(posOrNull.x, 0, posOrNull.z);
    this._ringMesh.scale.set(radius, 1, radius);
    this._beaconGroup.visible = true;
    this._arrowMesh.visible = true;
  }

  /**
   * Show or hide the shrinking hazard zone ring.
   * @param {{ x: number, z: number } | null} center
   * @param {number | null} radiusOrNull
   */
  setZone(center, radiusOrNull) {
    if (!center || !radiusOrNull || radiusOrNull <= 0) {
      this._zoneMesh.visible = false;
      return;
    }
    this._zoneMesh.position.set(center.x, 0.6, center.z);
    this._zoneMesh.scale.set(radiusOrNull, 1, radiusOrNull);
    this._zoneMesh.visible = true;
  }

  /**
   * Animate beacon pulse and orient directional arrow above the player.
   * @param {number} dt
   * @param {{ x: number, y?: number, z: number } | null} playerPos
   */
  update(dt, playerPos = null) {
    this._time += dt;

    if (this._beaconGroup.visible) {
      this._beamMat.opacity = 0.36 + Math.sin(this._time * 3.5) * 0.14;
      this._ringMat.opacity = 0.72 + Math.sin(this._time * 4.5) * 0.22;
      if (this._haloMesh) {
        this._haloMesh.position.y = 26 + Math.sin(this._time * 2.5) * 4;
        this._haloMesh.rotation.z += dt * 1.4;
      }
    }

    if (this._zoneMesh.visible) {
      this._zoneMat.opacity = 0.42 + Math.sin(this._time * 5.0) * 0.18;
    }

    if (this._targetPos && playerPos) {
      this._arrowMesh.visible = true;
      const dx = this._targetPos.x - playerPos.x;
      const dz = this._targetPos.z - playerPos.z;
      const dist = Math.hypot(dx, dz) || 1;
      const nx = dx / dist;
      const nz = dz / dist;
      const orbitDist = 4.2;
      this._arrowMesh.position.set(
        playerPos.x + nx * orbitDist,
        (playerPos.y || 0) + 0.4,
        playerPos.z + nz * orbitDist
      );
      const angle = Math.atan2(dx, dz);
      this._arrowMesh.rotation.set(0, angle, 0);
    } else {
      this._arrowMesh.visible = false;
    }
  }
}
