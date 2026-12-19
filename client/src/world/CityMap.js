import * as THREE from 'three';

export const CITY_CONFIG = {
  gridCount: 10,
  blockSize: 110,
  roadWidth: 34,
  worldSize: 1440,
};

/**
 * Deterministic mulberry32 PRNG.
 * @param {number} seed
 * @returns {() => number}
 */
function createRng(seed) {
  let a = (seed >>> 0) || 1337;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic seeded 1440m x 1440m city built with InstancedMesh for low draw calls.
 */
export class CityMap {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./ThemeManager.js').ThemeManager} themeManager
   */
  constructor(scene, themeManager) {
    this.scene = scene;
    this.themeManager = themeManager;
    this.config = { ...CITY_CONFIG };
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.blocks = [];
    this.roads = [];
    this.ramps = [];
    this.buildingAABBs = [];
    this.buildings = [];
    this._materials = {};
    this._mapSeed = 42;

    if (this.themeManager && this.themeManager.onChange) {
      this._unsubTheme = this.themeManager.onChange((palette) => this._applyPalette(palette));
    }
  }

  /**
   * Build the entire city layout for a given seed.
   * @param {number} [mapSeed=42]
   */
  build(mapSeed = 42) {
    this._mapSeed = mapSeed;
    this._clear();

    const { gridCount, blockSize, roadWidth, worldSize } = this.config;
    const cellSize = blockSize + roadWidth; // 144m
    const halfWorld = worldSize / 2;
    const rng = createRng(mapSeed);
    const palette = this.themeManager ? this.themeManager.getPalette() : {
      road: 0x151726,
      roadRoughness: 0.28,
      roadMetalness: 0.45,
      ground: 0x0b0d18,
      buildingBase: 0x14162b,
      accentPrimary: 0x00e5ff,
      accentSecondary: 0xff2bd6,
      lampGlow: 0x00f0ff,
      rampColor: 0x232946,
    };

    // Road grid plane (1 draw call)
    const roadMat = new THREE.MeshStandardMaterial({
      color: palette.road,
      roughness: palette.roadRoughness,
      metalness: palette.roadMetalness,
    });
    const roadGeo = new THREE.PlaneGeometry(worldSize, worldSize);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.y = 0;
    this.group.add(roadMesh);
    this._materials.road = roadMat;

    // Road metadata for minimap & route generation
    this.roads = [];
    for (let i = 0; i <= gridCount; i++) {
      const coord = -halfWorld + i * cellSize;
      this.roads.push({ axis: 'x', coord, width: roadWidth });
      this.roads.push({ axis: 'z', coord, width: roadWidth });
    }

    // Center ground pads for city blocks
    const groundMat = new THREE.MeshStandardMaterial({
      color: palette.ground,
      roughness: 0.9,
      metalness: 0.08,
    });
    this._materials.ground = groundMat;

    const padGeo = new THREE.BoxGeometry(blockSize, 0.35, blockSize);
    const padInst = new THREE.InstancedMesh(padGeo, groundMat, gridCount * gridCount);

    // Building data generation
    const buildingTransforms = [];
    const accentTransforms = [];
    const lampPoleTransforms = [];
    const lampGlowTransforms = [];
    const dummy = new THREE.Object3D();

    let padIdx = 0;
    for (let gx = 0; gx < gridCount; gx++) {
      for (let gz = 0; gz < gridCount; gz++) {
        const cx = -halfWorld + roadWidth * 0.5 + gx * cellSize + blockSize * 0.5;
        const cz = -halfWorld + roadWidth * 0.5 + gz * cellSize + blockSize * 0.5;

        this.blocks.push({ gx, gz, x: cx, z: cz, size: blockSize });

        dummy.position.set(cx, 0.17, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        padInst.setMatrixAt(padIdx++, dummy.matrix);

        // Place 2-3 buildings per block
        const count = 2 + Math.floor(rng() * 2);
        for (let b = 0; b < count; b++) {
          const bw = 24 + rng() * 22;
          const bd = 24 + rng() * 22;
          const bh = 18 + rng() * 68 + ((gx + gz) % 3 === 0 ? 22 : 0);

          const ox = (rng() - 0.5) * (blockSize - bw - 12);
          const oz = (rng() - 0.5) * (blockSize - bd - 12);
          const bx = cx + ox;
          const bz = cz + oz;

          buildingTransforms.push({ x: bx, y: bh * 0.5, z: bz, sx: bw, sy: bh, sz: bd });
          this.buildingAABBs.push({
            minX: bx - bw * 0.5,
            maxX: bx + bw * 0.5,
            minZ: bz - bd * 0.5,
            maxZ: bz + bd * 0.5,
            height: bh,
          });
          this.buildings.push({
            x: bx,
            z: bz,
            halfW: bw * 0.5,
            halfD: bd * 0.5,
          });

          // Rooftop emissive trim strip
          if (rng() > 0.3) {
            accentTransforms.push({
              x: bx,
              y: bh + 0.5,
              z: bz,
              sx: bw + 0.6,
              sy: 0.9,
              sz: bd + 0.6,
              primary: rng() > 0.45,
            });
          }
        }

        // Sparse streetlights at block corners
        if ((gx + gz) % 2 === 0) {
          const corners = [
            [cx - blockSize * 0.48, cz - blockSize * 0.48],
            [cx + blockSize * 0.48, cz + blockSize * 0.48],
          ];
          for (const [lx, lz] of corners) {
            lampPoleTransforms.push({ x: lx, y: 4.5, z: lz });
            lampGlowTransforms.push({ x: lx, y: 9.1, z: lz });
          }
        }
      }
    }

    padInst.instanceMatrix.needsUpdate = true;
    this.group.add(padInst);

    // Instanced Buildings (1 draw call)
    const buildingMat = new THREE.MeshStandardMaterial({
      color: palette.buildingBase,
      roughness: 0.6,
      metalness: 0.35,
    });
    this._materials.building = buildingMat;

    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bInst = new THREE.InstancedMesh(bGeo, buildingMat, buildingTransforms.length);
    for (let i = 0; i < buildingTransforms.length; i++) {
      const t = buildingTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    }
    bInst.instanceMatrix.needsUpdate = true;
    this.group.add(bInst);

    // Instanced Emissive Accent Strips (1 draw call)
    const accentMat = new THREE.MeshBasicMaterial({ color: palette.accentPrimary });
    this._materials.accent = accentMat;

    const aGeo = new THREE.BoxGeometry(1, 1, 1);
    const aInst = new THREE.InstancedMesh(aGeo, accentMat, accentTransforms.length);
    const colorA = new THREE.Color(palette.accentPrimary);
    const colorB = new THREE.Color(palette.accentSecondary);
    for (let i = 0; i < accentTransforms.length; i++) {
      const t = accentTransforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      aInst.setMatrixAt(i, dummy.matrix);
      aInst.setColorAt(i, t.primary ? colorA : colorB);
    }
    aInst.instanceMatrix.needsUpdate = true;
    if (aInst.instanceColor) aInst.instanceColor.needsUpdate = true;
    this.group.add(aInst);

    // Instanced Streetlight Poles & Glows (2 draw calls)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x333845, roughness: 0.7, metalness: 0.6 });
    const glowMat = new THREE.MeshBasicMaterial({ color: palette.lampGlow });
    this._materials.lampGlow = glowMat;

    const poleGeo = new THREE.BoxGeometry(0.45, 9, 0.45);
    const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPoleTransforms.length);
    const glowGeo = new THREE.BoxGeometry(1.4, 0.5, 1.4);
    const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, lampGlowTransforms.length);

    for (let i = 0; i < lampPoleTransforms.length; i++) {
      const p = lampPoleTransforms[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      const g = lampGlowTransforms[i];
      dummy.position.set(g.x, g.y, g.z);
      dummy.updateMatrix();
      glowInst.setMatrixAt(i, dummy.matrix);
    }
    poleInst.instanceMatrix.needsUpdate = true;
    glowInst.instanceMatrix.needsUpdate = true;
    this.group.add(poleInst);
    this.group.add(glowInst);

    // Jump ramps on major avenues
    const rampMat = new THREE.MeshStandardMaterial({
      color: palette.rampColor,
      roughness: 0.5,
      metalness: 0.4,
    });
    this._materials.ramp = rampMat;
    const rampGeo = new THREE.BoxGeometry(12, 1, 20);
    const rampPositions = [
      { x: -halfWorld + 2 * cellSize, z: 0, rotY: 0 },
      { x: -halfWorld + 5 * cellSize, z: -halfWorld + 4 * cellSize, rotY: 0 },
      { x: -halfWorld + 8 * cellSize, z: 0, rotY: Math.PI },
      { x: 0, z: -halfWorld + 6 * cellSize, rotY: Math.PI / 2 },
    ];
    const rampInst = new THREE.InstancedMesh(rampGeo, rampMat, rampPositions.length);
    this.ramps = [];
    for (let i = 0; i < rampPositions.length; i++) {
      const r = rampPositions[i];
      const slopePitch = 0.22;
      dummy.position.set(r.x, 1.8, r.z);
      dummy.rotation.set(-slopePitch, r.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rampInst.setMatrixAt(i, dummy.matrix);
      this.ramps.push({ x: r.x, z: r.z, width: 12, length: 20, height: 3.6, rotY: r.rotY, slopePitch });
    }
    rampInst.instanceMatrix.needsUpdate = true;
    this.group.add(rampInst);

    // Outer perimeter barrier ring (4 walls, 1 instanced draw call)
    const wallMat = new THREE.MeshStandardMaterial({ color: palette.accentSecondary, emissive: palette.accentSecondary, emissiveIntensity: 0.35 });
    const wallGeo = new THREE.BoxGeometry(1, 4, 1);
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, 4);
    const walls = [
      [0, 2, -halfWorld, worldSize, 1, 4],
      [0, 2, halfWorld, worldSize, 1, 4],
      [-halfWorld, 2, 0, 4, 1, worldSize],
      [halfWorld, 2, 0, 4, 1, worldSize],
    ];
    walls.forEach(([x, y, z, sx, sy, sz], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);
    });
    wallInst.instanceMatrix.needsUpdate = true;
    this.group.add(wallInst);
  }

  /**
   * Per-frame animation hook (subtle emissive pulse).
   * @param {number} dt
   * @param {number} time
   */
  update(dt, time) {
    if (this._materials.ramp && time > 0) {
      // Reserved for animated city props without incurring extra draw calls.
    }
  }

  /**
   * Compute spawn position and heading for a car index.
   * @param {number} index
   * @param {number} total
   * @param {number} [mapSeed]
   * @returns {{ x: number, y: number, z: number, rotY: number }}
   */
  getSpawnTransform(index = 0, total = 1, mapSeed = this._mapSeed) {
    const { gridCount, blockSize, roadWidth, worldSize } = this.config;
    const cellSize = blockSize + roadWidth;
    const halfWorld = worldSize / 2;

    const laneX = -halfWorld + Math.floor(gridCount / 2) * cellSize;
    const startZ = -halfWorld + cellSize * 2;
    const col = index % 3;
    const row = Math.floor(index / 3);
    const x = laneX + (col - 1) * 7.5;
    const z = startZ - row * 10;

    return { x, y: 0, z, rotY: 0 };
  }

  /**
   * Generate deterministic route checkpoints for the selected game mode.
   * @param {number} [mapSeed]
   * @param {string} [mode='race']
   * @returns {{ start: { x: number, z: number }, finish: { x: number, z: number }, checkpoints: Array<{ x: number, z: number }> }}
   */
  getRoute(mapSeed = this._mapSeed, mode = 'race') {
    const { gridCount, blockSize, roadWidth, worldSize } = this.config;
    const cellSize = blockSize + roadWidth;
    const halfWorld = worldSize / 2;
    const roadAt = (idx) => -halfWorld + idx * cellSize;

    const start = { x: roadAt(Math.floor(gridCount / 2)), z: roadAt(2) };
    if (mode === 'last_car_standing') {
      const center = { x: 0, z: 0 };
      return { start, finish: center, checkpoints: [center] };
    }

    const checkpoints = [
      { x: roadAt(5), z: roadAt(5) },
      { x: roadAt(8), z: roadAt(5) },
      { x: roadAt(8), z: roadAt(8) },
      { x: roadAt(3), z: roadAt(8) },
    ];
    const finish = checkpoints[checkpoints.length - 1];
    return { start, finish, checkpoints };
  }

  /**
   * Return lightweight minimap geometry metadata.
   * @returns {{ worldSize: number, roads: Array, blocks: Array, ramps: Array }}
   */
  getMinimapData() {
    return {
      worldSize: this.config.worldSize,
      roads: this.roads,
      blocks: this.blocks,
      ramps: this.ramps,
    };
  }

  /**
   * Apply live theme palette updates to existing city materials.
   * @param {object} palette
   */
  _applyPalette(palette) {
    if (this._materials.road) {
      this._materials.road.color.setHex(palette.road);
      this._materials.road.roughness = palette.roadRoughness;
      this._materials.road.metalness = palette.roadMetalness;
    }
    if (this._materials.ground) this._materials.ground.color.setHex(palette.ground);
    if (this._materials.building) this._materials.building.color.setHex(palette.buildingBase);
    if (this._materials.accent) this._materials.accent.color.setHex(palette.accentPrimary);
    if (this._materials.lampGlow) this._materials.lampGlow.color.setHex(palette.lampGlow);
    if (this._materials.ramp) this._materials.ramp.color.setHex(palette.rampColor);
  }

  /**
   * Clear previous city geometry from the scene.
   */
  _clear() {
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      if (child.geometry) child.geometry.dispose();
    }
    this.blocks = [];
    this.roads = [];
    this.ramps = [];
    this.buildingAABBs = [];
    this.buildings = [];
  }
}
