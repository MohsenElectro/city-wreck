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
 * Generate a procedural skyscraper window-grid CanvasTexture.
 * @param {number} accentHex
 * @param {number} secondaryHex
 * @returns {THREE.CanvasTexture | null}
 */
function createBuildingWindowTexture(accentHex = 0x00e5ff, secondaryHex = 0xff2bd6) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Subtle vertical sky-reflection glass curtain wall gradient
  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#2a3a5c');
  grad.addColorStop(0.45, '#19263d');
  grad.addColorStop(1, '#101627');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  const a = '#' + accentHex.toString(16).padStart(6, '0');
  const b = '#' + secondaryHex.toString(16).padStart(6, '0');
  const cols = 10;
  const rows = 28;
  const cw = c.width / cols;
  const rh = c.height / rows;

  // Horizontal lit floor slabs & glass window mullions
  for (let r = 0; r < rows; r++) {
    const isMechFloor = r % 7 === 0;
    ctx.globalAlpha = 1;
    ctx.fillStyle = isMechFloor ? '#42526e' : '#2b3852';
    ctx.fillRect(0, r * rh, c.width, isMechFloor ? 4 : 2);

    const floorBright = (Math.sin(r * 3.7) * 0.5 + 0.5) > 0.35;
    for (let col = 0; col < cols; col++) {
      const seed = Math.sin(r * 19.7 + col * 73.1) * 43758.5453;
      const frac = seed - Math.floor(seed);

      // Base reflective glass pane
      ctx.fillStyle = '#152238';
      ctx.globalAlpha = 0.85;
      ctx.fillRect(col * cw + 2, r * rh + 3, cw - 4, rh - 5);

      if (!isMechFloor && floorBright && frac > 0.36) {
        const useTint = frac > 0.88 ? b : frac > 0.64 ? a : '#ffdca8';
        ctx.fillStyle = useTint;
        ctx.globalAlpha = 0.28 + (frac * 0.42);
        ctx.fillRect(col * cw + 2, r * rh + 3, cw - 4, rh - 5);
        // Window glint highlight along upper pane
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.14;
        ctx.fillRect(col * cw + 2, r * rh + 3, cw - 4, 2);
      }

      // Crisp vertical structural mullion
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0f1626';
      ctx.fillRect(col * cw, r * rh, 2, rh);
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBillboardTexture(accentHex = 0x00e5ff, secondaryHex = 0xff5a2c) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  const a = '#' + accentHex.toString(16).padStart(6, '0');
  const b = '#' + secondaryHex.toString(16).padStart(6, '0');
  const g = ctx.createLinearGradient(0, 0, 512, 160);
  g.addColorStop(0, '#0c1324');
  g.addColorStop(0.5, '#1b1026');
  g.addColorStop(1, '#0d1a2c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = a;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = b;
  ctx.fillRect(24, 122, 464, 12);
  ctx.font = 'italic 900 72px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = b;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('TURBO // NEON', 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generate a procedural asphalt road grid CanvasTexture with lane markings and glowing kerbs.
 * @param {number} accentHex
 * @param {number} secondaryHex
 * @returns {THREE.CanvasTexture | null}
 */
function createRoadGridTexture(accentHex = 0x00e5ff, secondaryHex = 0xff2bd6) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#27283a';
  ctx.fillRect(0, 0, c.width, c.height);
  let seed = 137;
  for (let i = 0; i < 110000; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    ctx.fillStyle = seed < 0 ? '#ffffff12' : '#00000030';
    ctx.fillRect(seed & 1023, (seed >>> 16) & 1023, 2, 2);
  }
  ctx.scale(4, 4);

  const a = '#' + accentHex.toString(16).padStart(6, '0');
  const b = '#' + secondaryHex.toString(16).padStart(6, '0');

  // Visible road strips occupy 0..30px and 226..256px; 30..226px is covered by the block pad.
  // Glowing sidewalk kerbs at 28..31px and 225..228px (X and Y axes)
  // Rotate one approach to draw all four sides without painting across the junction.
  for (let side = 0; side < 4; side++) {
    // Rain-slicked wet neon reflection streaks along road edges
    const refGrad = ctx.createLinearGradient(29, 0, 29, 28);
    refGrad.addColorStop(0, side % 2 ? 'rgba(255,90,44,0.0)' : 'rgba(0,229,255,0.0)');
    refGrad.addColorStop(0.75, side % 2 ? 'rgba(255,90,44,0.18)' : 'rgba(0,229,255,0.22)');
    refGrad.addColorStop(1, side % 2 ? 'rgba(255,90,44,0.42)' : 'rgba(0,229,255,0.46)');
    ctx.fillStyle = refGrad;
    ctx.fillRect(29, 2, 198, 28);

    ctx.save();
    ctx.shadowColor = ctx.fillStyle = side % 2 ? b : a;
    ctx.shadowBlur = 22;
    ctx.fillRect(29, 28, 198, 2);
    ctx.restore();
    // Double amber centerline
    ctx.fillStyle = '#ffcb47';
    ctx.fillRect(40, 0.25, 176, 0.55);
    ctx.fillRect(40, 1.35, 176, 0.55);
    ctx.fillStyle = '#e3edffaa';
    for (let t = 44; t < 214; t += 21) ctx.fillRect(t, 14, 9, 0.65);
    for (let t = 1; t < 26; t += 4) {
      ctx.fillRect(31, t, 6, 2);
      ctx.fillRect(219, t, 6, 2);
    }
    ctx.fillRect(39, 1, 0.7, 25);
    ctx.fillRect(40, 26, 176, 0.5);
    ctx.translate(256, 0);
    ctx.rotate(Math.PI / 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.repeat.set(CITY_CONFIG.gridCount, CITY_CONFIG.gridCount);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

    // Road grid plane (1 draw call) with procedural lane/kerb texture
    const roadTex = createRoadGridTexture(palette.accentPrimary, palette.accentSecondary);
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roadTex || null,
      emissive: 0xffffff,
      emissiveMap: roadTex || null,
      emissiveIntensity: 0.42,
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
    const roundTowerTransforms = [];
    const accentTransforms = [];
    const lampPoleTransforms = [];
    const lampGlowTransforms = [];
    const spireTransforms = [];
    const billboardTransforms = [];
    const treeTransforms = [];
    const dummy = new THREE.Object3D();

    let padIdx = 0;
    for (let gx = 0; gx < gridCount; gx++) {
      for (let gz = 0; gz < gridCount; gz++) {
        const cx = -halfWorld + roadWidth * 0.5 + gx * cellSize + blockSize * 0.5;
        const cz = -halfWorld + roadWidth * 0.5 + gz * cellSize + blockSize * 0.5;
        const distFromCenter = Math.hypot(gx - (gridCount - 1) * 0.5, gz - (gridCount - 1) * 0.5);
        const isDowntown = distFromCenter < 2.6;

        this.blocks.push({ gx, gz, x: cx, z: cz, size: blockSize });

        dummy.position.set(cx, 0.17, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        padInst.setMatrixAt(padIdx++, dummy.matrix);

        // Place 2-3 varied architectural buildings per block
        const count = 2 + Math.floor(rng() * 2);
        for (let b = 0; b < count; b++) {
          const bw = 22 + rng() * 24;
          const bd = 22 + rng() * 24;
          const heightBoost = isDowntown ? 38 + rng() * 45 : (rng() * 14);
          const bh = 18 + rng() * 52 + heightBoost;

          const ox = (rng() - 0.5) * (blockSize - bw - 12);
          const oz = (rng() - 0.5) * (blockSize - bd - 12);
          const bx = cx + ox;
          const bz = cz + oz;

          if (bh > 52 && rng() > 0.68) {
            roundTowerTransforms.push({ x: bx, y: bh * 0.5, z: bz, r: Math.min(bw, bd) * 0.5, h: bh });
          } else {
            buildingTransforms.push({ x: bx, y: bh * 0.5, z: bz, sx: bw, sy: bh, sz: bd });
          }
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

          // Stepped setback upper tier for taller skyscrapers
          const isStepped = bh > 52 && rng() > 0.35;
          if (isStepped) {
            const tw = bw * 0.62;
            const td = bd * 0.62;
            const th = 14 + rng() * 22;
            const topY = bh + th * 0.5;
            buildingTransforms.push({ x: bx, y: topY, z: bz, sx: tw, sy: th, sz: td });
            accentTransforms.push({
              x: bx,
              y: bh + th + 0.5,
              z: bz,
              sx: tw + 0.8,
              sy: 1.0,
              sz: td + 0.8,
              primary: rng() > 0.45,
            });
            // Glowing rooftop spire / antenna
            if (rng() > 0.35) {
              spireTransforms.push({ x: bx, y: bh + th + 9, z: bz, sy: 18, primary: rng() > 0.5 });
            }
          } else if (rng() > 0.25) {
            accentTransforms.push({
              x: bx,
              y: bh + 0.5,
              z: bz,
              sx: bw + 0.7,
              sy: 0.9,
              sz: bd + 0.7,
              primary: rng() > 0.45,
            });
          }

          // Mid-height neon band & glowing facade billboard on tall buildings
          if (bh > 42 && rng() > 0.45) {
            accentTransforms.push({
              x: bx,
              y: bh * 0.52,
              z: bz,
              sx: bw + 0.9,
              sy: 1.1,
              sz: bd + 0.9,
              primary: rng() > 0.5,
            });
            const faceZ = rng() > 0.5 ? bd * 0.5 + 0.7 : -(bd * 0.5 + 0.7);
            billboardTransforms.push({
              x: bx,
              y: bh * 0.35 + 6,
              z: bz + faceZ,
              sx: Math.min(bw * 0.7, 16),
              sy: 4.5 + rng() * 3.5,
              primary: rng() > 0.5,
            });
          }
        }

        // Sparse streetlights & stylized low-poly trees at block corners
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
        const treeSpots = [
          [cx - blockSize * 0.44, cz - blockSize * 0.22],
          [cx + blockSize * 0.44, cz + blockSize * 0.22],
        ];
        for (const [tx, tz] of treeSpots) {
          if (rng() > 0.28) {
            treeTransforms.push({ x: tx, z: tz, s: 0.85 + rng() * 0.55, rot: rng() * Math.PI * 2 });
          }
        }
      }
    }

    padInst.instanceMatrix.needsUpdate = true;
    this.group.add(padInst);

    // Instanced Buildings (1 draw call) with procedural lit window texture
    const winTex = createBuildingWindowTexture(palette.accentPrimary, palette.accentSecondary);
    const buildingMat = new THREE.MeshStandardMaterial({
      color: palette.buildingBase,
      map: winTex || null,
      emissive: 0xffffff,
      emissiveMap: winTex || null,
      emissiveIntensity: 0.45,
      roughness: 0.55,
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

    // Cylindrical glass skyscraper towers (1 draw call) for silhouette variety
    if (roundTowerTransforms.length > 0) {
      const rGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
      const rInst = new THREE.InstancedMesh(rGeo, buildingMat, roundTowerTransforms.length);
      for (let i = 0; i < roundTowerTransforms.length; i++) {
        const rt = roundTowerTransforms[i];
        dummy.position.set(rt.x, rt.y, rt.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(rt.r, rt.h, rt.r);
        dummy.updateMatrix();
        rInst.setMatrixAt(i, dummy.matrix);
      }
      rInst.instanceMatrix.needsUpdate = true;
      this.group.add(rInst);
    }

    // Stylized low-poly boulevard palms/trees (2 draw calls: trunks + crowns)
    if (treeTransforms.length > 0) {
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4634, roughness: 0.9, metalness: 0.05 });
      const leafColor = palette.id === 'iron_dust' ? 0x6b7a38 : 0x1e8f70;
      const leafMat = new THREE.MeshStandardMaterial({
        color: leafColor,
        roughness: 0.72,
        metalness: 0.08,
        flatShading: true,
      });
      this._materials.treeLeaf = leafMat;
      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 7.5, 6);
      const crownGeo = new THREE.ConeGeometry(3.4, 5.2, 6);
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTransforms.length);
      const crownInst = new THREE.InstancedMesh(crownGeo, leafMat, treeTransforms.length);
      for (let i = 0; i < treeTransforms.length; i++) {
        const tr = treeTransforms[i];
        dummy.position.set(tr.x, 3.75 * tr.s, tr.z);
        dummy.rotation.set(0, tr.rot, 0);
        dummy.scale.setScalar(tr.s);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tr.x, 8.2 * tr.s, tr.z);
        dummy.rotation.set(0, tr.rot + 0.5, 0);
        dummy.scale.set(tr.s, tr.s * 0.95, tr.s);
        dummy.updateMatrix();
        crownInst.setMatrixAt(i, dummy.matrix);
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      this.group.add(trunkInst);
      this.group.add(crownInst);
    }

    // Pink sakura accent trees alongside selected avenues (1 extra draw call)
    if (treeTransforms.length > 0 && palette.id === 'neon_night') {
      const sakuraMat = new THREE.MeshStandardMaterial({
        color: 0xff80b5,
        emissive: 0x3d1026,
        emissiveIntensity: 0.4,
        roughness: 0.75,
        flatShading: true,
      });
      const sakuraGeo = new THREE.DodecahedronGeometry(3.2, 0);
      const sakuraCount = Math.ceil(treeTransforms.length / 2);
      const sakuraInst = new THREE.InstancedMesh(sakuraGeo, sakuraMat, sakuraCount);
      for (let i = 0; i < sakuraCount; i++) {
        const tr = treeTransforms[i * 2];
        dummy.position.set(tr.x, 8.6 * tr.s, tr.z);
        dummy.rotation.set(0, tr.rot, 0);
        dummy.scale.set(tr.s * 1.15, tr.s * 0.85, tr.s * 1.15);
        dummy.updateMatrix();
        sakuraInst.setMatrixAt(i, dummy.matrix);
      }
      sakuraInst.instanceMatrix.needsUpdate = true;
      this.group.add(sakuraInst);
    }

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

    // Instanced rooftop spires / antennas (1 draw call)
    if (spireTransforms.length > 0) {
      const spireMat = new THREE.MeshBasicMaterial({ color: palette.accentPrimary });
      this._materials.spire = spireMat;
      const spireGeo = new THREE.CylinderGeometry(0.18, 0.55, 1, 6);
      const spireInst = new THREE.InstancedMesh(spireGeo, spireMat, spireTransforms.length);
      for (let i = 0; i < spireTransforms.length; i++) {
        const s = spireTransforms[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, s.sy, 1);
        dummy.updateMatrix();
        spireInst.setMatrixAt(i, dummy.matrix);
        spireInst.setColorAt(i, s.primary ? colorA : colorB);
      }
      spireInst.instanceMatrix.needsUpdate = true;
      if (spireInst.instanceColor) spireInst.instanceColor.needsUpdate = true;
      this.group.add(spireInst);
    }

    // Instanced glowing neon facade billboards with crisp signage texture (1 draw call)
    if (billboardTransforms.length > 0) {
      const billTex = createBillboardTexture(palette.accentPrimary, palette.accentSecondary);
      const billMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: billTex || null });
      this._materials.billboard = billMat;
      const billGeo = new THREE.BoxGeometry(1, 1, 0.45);
      const billInst = new THREE.InstancedMesh(billGeo, billMat, billboardTransforms.length);
      for (let i = 0; i < billboardTransforms.length; i++) {
        const bb = billboardTransforms[i];
        dummy.position.set(bb.x, bb.y, bb.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(bb.sx, bb.sy, 1);
        dummy.updateMatrix();
        billInst.setMatrixAt(i, dummy.matrix);
      }
      billInst.instanceMatrix.needsUpdate = true;
      this.group.add(billInst);
    }

    // Neon highway arches over major avenues (1 draw call)
    const archCoords = [];
    for (let i = 1; i < gridCount; i += 2) {
      const rx = -halfWorld + i * cellSize;
      for (let j = 2; j < gridCount - 1; j += 3) {
        const rz = -halfWorld + j * cellSize + blockSize * 0.5;
        archCoords.push({ x: rx, z: rz, rotY: 0 });
      }
    }
    if (archCoords.length > 0) {
      const archGeo = new THREE.BoxGeometry(roadWidth + 2, 1.4, 1.4);
      const archMat = new THREE.MeshBasicMaterial({ color: palette.accentPrimary });
      this._materials.arch = archMat;
      const archInst = new THREE.InstancedMesh(archGeo, archMat, archCoords.length);
      const legGeo = new THREE.BoxGeometry(1.4, 18, 1.4);
      const legInst = new THREE.InstancedMesh(legGeo, archMat, archCoords.length * 2);
      for (let i = 0; i < archCoords.length; i++) {
        const a = archCoords[i];
        dummy.position.set(a.x, 18, a.z);
        dummy.rotation.set(0, a.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        archInst.setMatrixAt(i, dummy.matrix);
        archInst.setColorAt(i, i % 2 === 0 ? colorA : colorB);

        dummy.position.set(a.x - roadWidth * 0.5, 9, a.z);
        dummy.updateMatrix();
        legInst.setMatrixAt(i * 2, dummy.matrix);
        legInst.setColorAt(i * 2, i % 2 === 0 ? colorA : colorB);

        dummy.position.set(a.x + roadWidth * 0.5, 9, a.z);
        dummy.updateMatrix();
        legInst.setMatrixAt(i * 2 + 1, dummy.matrix);
        legInst.setColorAt(i * 2 + 1, i % 2 === 0 ? colorA : colorB);
      }
      archInst.instanceMatrix.needsUpdate = true;
      legInst.instanceMatrix.needsUpdate = true;
      if (archInst.instanceColor) archInst.instanceColor.needsUpdate = true;
      if (legInst.instanceColor) legInst.instanceColor.needsUpdate = true;
      this.group.add(archInst);
      this.group.add(legInst);
    }

    // Distant low-poly horizon mountain ring (1 draw call)
    const mtnCount = 28;
    const mtnGeo = new THREE.ConeGeometry(1, 1, 5);
    const mtnMat = new THREE.MeshStandardMaterial({
      color: palette.ground,
      emissive: palette.accentSecondary,
      emissiveIntensity: 0.08,
      roughness: 0.9,
      metalness: 0.1,
    });
    this._materials.mountain = mtnMat;
    const mtnInst = new THREE.InstancedMesh(mtnGeo, mtnMat, mtnCount);
    for (let i = 0; i < mtnCount; i++) {
      const ang = (i / mtnCount) * Math.PI * 2;
      const dist = halfWorld + 220 + rng() * 140;
      const h = 110 + rng() * 150;
      const w = 130 + rng() * 90;
      dummy.position.set(Math.cos(ang) * dist, h * 0.45, Math.sin(ang) * dist);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(w, h, w);
      dummy.updateMatrix();
      mtnInst.setMatrixAt(i, dummy.matrix);
    }
    mtnInst.instanceMatrix.needsUpdate = true;
    this.group.add(mtnInst);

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
      const roadTex = createRoadGridTexture(palette.accentPrimary, palette.accentSecondary);
      if (this._materials.road.map && this._materials.road.map !== roadTex) {
        this._materials.road.map.dispose();
      }
      this._materials.road.color.setHex(0xffffff);
      this._materials.road.map = roadTex || null;
      this._materials.road.emissiveMap = roadTex || null;
      this._materials.road.roughness = palette.roadRoughness;
      this._materials.road.metalness = palette.roadMetalness;
      this._materials.road.needsUpdate = true;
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
