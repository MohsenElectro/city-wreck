/**
 * @file VehicleRenderer.js
 * Procedural multi-part 3D vehicle renderer for speedster, bruiser, and juggernaut
 * with wheels, spoilers, bullbars, armor plates, taillights, nitro flames,
 * damage deformation, and distance LOD.
 */

import * as THREE from 'three';
import { VEHICLE_SPECS } from './VehicleSpecs.js';

export class VehicleRenderer {
  /**
   * @param {THREE.Scene} scene
   * @param {Object|null} themeManager
   */
  constructor(scene, themeManager = null) {
    this.scene = scene;
    this.themeManager = themeManager;
    this.carMeshes = new Map();
    this.lightWash = this._createLightWash();
    this.scene.add(this.lightWash);

    // Shared geometries for low draw-call overhead
    this.wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.38, 12);
    this.wheelGeo.rotateZ(Math.PI / 2);
    this.rimGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.41, 10);
    this.rimGeo.rotateZ(Math.PI / 2);
    this.underglowGeo = new THREE.PlaneGeometry(2.6, 5.1);
    this.underglowGeo.rotateX(-Math.PI / 2);
    this.flameGeo = new THREE.ConeGeometry(0.24, 1.35, 7);
    this.flameGeo.rotateX(-Math.PI / 2);

    this.wheelMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.9, metalness: 0.1 });
    this.rimMat = new THREE.MeshStandardMaterial({ color: 0xc2d0e0, roughness: 0.22, metalness: 0.88, emissive: 0x1a3048, emissiveIntensity: 0.35 });
    this.fireMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x315576, emissive: 0x102337, roughness: 0.18, metalness: 0.32 });
    this.metalMat = new THREE.MeshStandardMaterial({ color: 0x454b54, roughness: 0.4, metalness: 0.78 });
    this.taillightMat = new THREE.MeshBasicMaterial({ color: 0xff3b52 });
    this.headlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.flameMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.contactShadowMat = this._createContactShadowMat();
    this.contactShadowGeo = new THREE.PlaneGeometry(3.2, 5.8);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.wingTextMat = this._createWingTextMat();
    this.plateMat = this._createPlateMat();
    this.exhaustRingMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
    this.exhaustGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.36, 10);
    this.exhaustGeo.rotateX(Math.PI / 2);
    this.wreckMat = new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.95, metalness: 0.15 });
  }

  /**
   * Build a multi-part procedural vehicle mesh group.
   * @param {string} carId
   * @param {number} [color]
   * @returns {THREE.Group}
   */
  createShowcaseMesh(carId, color) {
    const spec = VEHICLE_SPECS[carId] || VEHICLE_SPECS.bruiser;
    const bodyColor = color ?? spec.defaultColor;
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.35,
      metalness: 0.28,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      roughness: 0.3,
      metalness: 0.65,
    });

    const taperedBox = (width, height, length, roofScale) => {
      const geo = new THREE.BoxGeometry(width, height, length);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0) pos.setXYZ(i, pos.getX(i) * 0.86, pos.getY(i), pos.getZ(i) * roofScale);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const wheels = [];
    let bodyGroup = new THREE.Group();
    group.add(bodyGroup);

    if (spec.id === 'speedster') {
      // Sleek low-slung chassis
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.52, 4.35), bodyMat);
      chassis.position.set(0, 0.58, 0);
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      bodyGroup.add(chassis);

      // Sloped aero cabin
      const cabin = new THREE.Mesh(taperedBox(1.8, 0.55, 2.45, 0.54), this.glassMat);
      cabin.position.set(0, 0.98, -0.2);
      cabin.castShadow = true;
      bodyGroup.add(cabin);

      // Rear racing wing
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.3), this.metalMat);
      wingL.position.set(-0.72, 0.98, -1.9);
      const wingR = wingL.clone();
      wingR.position.x = 0.72;
      const wingTop = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.1, 0.52), accentMat);
      wingTop.position.set(0, 1.2, -1.95);
      const wingPlate = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 0.34), this.wingTextMat);
      wingPlate.position.set(0, 1.18, -2.22);
      wingPlate.rotation.y = Math.PI;
      bodyGroup.add(wingL, wingR, wingTop, wingPlate);

      // Front splitter
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.1, 0.45), accentMat);
      splitter.position.set(0, 0.36, 2.2);
      bodyGroup.add(splitter);

      this._addWheels(group, wheels, 0.96, 1.38, -1.35, 0.44, 0.92);
    } else if (spec.id === 'juggernaut') {
      // Heavy armored rig
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.88, 5.75), bodyMat);
      base.position.set(0, 0.92, 0);
      base.castShadow = true;
      base.receiveShadow = true;
      bodyGroup.add(base);

      // Tall armored cab
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.95, 2.15), bodyMat);
      cab.position.set(0, 1.72, 1.2);
      cab.castShadow = true;
      bodyGroup.add(cab);

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.48, 0.12), this.glassMat);
      windshield.position.set(0, 1.78, 2.26);
      bodyGroup.add(windshield);

      // Heavy steel ram plow
      const plow = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.72, 0.48), this.metalMat);
      plow.position.set(0, 0.78, 2.95);
      plow.castShadow = true;
      bodyGroup.add(plow);

      // Side armor skirts
      const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 3.8), accentMat);
      skirtL.position.set(-1.38, 0.88, -0.3);
      const skirtR = skirtL.clone();
      skirtR.position.x = 1.38;
      bodyGroup.add(skirtL, skirtR);

      // Twin exhaust stacks
      const stackL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 8), this.metalMat);
      stackL.position.set(-1.12, 2.15, 0.05);
      const stackR = stackL.clone();
      stackR.position.x = 1.12;
      bodyGroup.add(stackL, stackR);

      this._addWheels(group, wheels, 1.28, 1.9, -1.75, 0.62, 1.3);
      this._addWheels(group, wheels, 1.28, -0.35, -0.35, 0.62, 1.3, true);
    } else {
      // Bruiser: classic derby muscle car with front bullbar
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.68, 4.7), bodyMat);
      chassis.position.set(0, 0.68, 0);
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      bodyGroup.add(chassis);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.61, 0.09, 1.34), bodyMat);
      cabin.position.set(0, 1.51, -0.22);
      cabin.castShadow = true;
      bodyGroup.add(cabin);

      const glass = new THREE.Mesh(taperedBox(1.93, 0.54, 2.24, 0.62), this.glassMat);
      glass.position.set(0, 1.23, -0.22);
      bodyGroup.add(glass);

      // Supercharger hood blower
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.32, 0.8), this.metalMat);
      blower.position.set(0, 1.12, 1.22);
      bodyGroup.add(blower);

      // Heavy bullbar
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.48, 0.32), this.metalMat);
      bullbar.position.set(0, 0.68, 2.46);
      bodyGroup.add(bullbar);

      // Racing stripe
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 4.65), accentMat);
      stripe.position.set(0, 1.03, 0);
      bodyGroup.add(stripe);

      this._addWheels(group, wheels, 1.08, 1.5, -1.45, 0.5, 1.02);
    }

    // Headlights & Taillights
    const zFront = spec.dimensions.length * 0.5 + 0.02;
    const zBack = -spec.dimensions.length * 0.5 - 0.02;
    const lightX = spec.dimensions.width * 0.34;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), this.headlightMat);
    hlL.position.set(-lightX, 0.72, zFront);
    const hlR = hlL.clone();
    hlR.position.x = lightX;
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), this.taillightMat);
    tlL.position.set(-lightX, 0.74, zBack);
    const tlR = tlL.clone();
    tlR.position.x = lightX;
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(spec.dimensions.width * 0.88, 0.23, 0.18), this.metalMat);
    diffuser.position.set(0, 0.47, zBack);
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(lightX * 2, 0.046, 0.08), this.taillightMat);
    lightBar.position.set(0, 0.78, zBack);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.32), this.plateMat);
    plate.position.set(0, 0.62, zBack - 0.05);
    plate.rotation.y = Math.PI;
    // Quad sports exhausts with glowing amber inner rings (Shuto-style hero rear)
    for (const ex of [-0.68, -0.44, 0.44, 0.68]) {
      const pipe = new THREE.Mesh(this.exhaustGeo, this.metalMat);
      pipe.position.set(ex, 0.42, zBack - 0.11);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.12, 10), this.exhaustRingMat);
      ring.position.set(ex, 0.42, zBack - 0.30);
      ring.rotation.y = Math.PI;
      bodyGroup.add(pipe, ring);
    }
    bodyGroup.add(hlL, hlR, tlL, tlR, diffuser, lightBar, plate);

    // Nitro exhaust flames (hidden when inactive)
    const flameL = new THREE.Mesh(this.flameGeo, this.flameMat);
    flameL.position.set(-0.48, 0.45, zBack - 0.68);
    flameL.visible = false;
    const flameR = flameL.clone();
    flameR.position.x = 0.48;
    bodyGroup.add(flameL, flameR);

    // Soft contact shadow directly under the car (zero GPU shadowMap cost)
    const contactShadow = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    contactShadow.position.y = 0.04;
    group.add(contactShadow);

    // Neon underglow plane underneath car for crisp street contrast
    const underglowMat = new THREE.MeshBasicMaterial({
      color: spec.accentColor,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const underglow = new THREE.Mesh(this.underglowGeo, underglowMat);
    underglow.position.y = 0.08;
    group.add(underglow);

    // Engine fire glow mesh (becomes visible when HP < 45%)
    const fireMesh = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.2, 7), this.fireMat);
    fireMesh.position.set(0, 1.25, spec.dimensions.length * 0.22);
    fireMesh.visible = false;
    bodyGroup.add(fireMesh);

    // Shockwave shield shell (hidden unless active)
    const shieldGeo = new THREE.SphereGeometry(spec.radius * 1.18, 14, 10);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x33ddff,
      transparent: true,
      opacity: 0.24,
      wireframe: true,
    });
    const shield = new THREE.Mesh(shieldGeo, shieldMat);
    shield.position.y = 0.9;
    shield.visible = false;
    group.add(shield);

    group.userData = {
      bodyGroup,
      bumper: diffuser,
      mount: diffuser.position.clone(),
      lamps: [tlL, tlR, lightBar],
      damage: 0,
      bodyMat,
      originalColor: new THREE.Color(bodyColor),
      wheels,
      flames: [flameL, flameR],
      fireMesh,
      underglow,
      shield,
      carId: spec.id,
      isWrecked: false,
    };

    return group;
  }

  _createPlateMat() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f2f5f9';
    ctx.fillRect(0, 0, 128, 64);
    ctx.strokeStyle = '#1d2432';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 120, 56);
    ctx.fillStyle = '#0e7490';
    ctx.fillRect(4, 4, 120, 16);
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a';
    ctx.fillText('CW-88', 64, 42);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex });
  }

  _createContactShadowMat() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.48)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
    });
  }

  _createWingTextMat() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0e1118';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#ff2a6d';
    ctx.fillRect(0, 0, 16, 64);
    ctx.fillRect(240, 0, 16, 64);
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(0, 56, 256, 8);
    ctx.font = 'italic 900 32px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('/// WRECK ///', 128, 30);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex });
  }

  _createLightWash() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    for (const x of [44, 84]) {
      for (const front of [true, false]) {
        ctx.save();
        ctx.translate(x, front ? 103 : 23);
        ctx.scale(0.52, front ? 1 : 0.6);
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 44);
        gradient.addColorStop(0, front ? '#9addff80' : '#ff1434ce');
        gradient.addColorStop(1, 'transparent');
        ctx.fillStyle = gradient;
        ctx.fillRect(-44, -44, 88, 88);
        ctx.restore();
      }
    }
    const geo = new THREE.PlaneGeometry(5, 10);
    geo.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas), blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false
    });
    const wash = new THREE.Mesh(geo, material);
    wash.visible = false;
    return wash;
  }

  _addWheels(group, wheels, xOff, zFront, zBack, y, scale, onlyRear = false) {
    const positions = onlyRear
      ? [
          [-xOff, y, zFront],
          [xOff, y, zFront],
        ]
      : [
          [-xOff, y, zFront],
          [xOff, y, zFront],
          [-xOff, y, zBack],
          [xOff, y, zBack],
        ];
    for (const [x, wy, z] of positions) {
      const w = new THREE.Mesh(this.wheelGeo, this.wheelMat);
      const rim = new THREE.Mesh(this.rimGeo, this.rimMat);
      w.add(rim);
      w.position.set(x, wy, z);
      w.rotation.order = 'YXZ';
      w.userData = { rest: wy, travel: 0, velocity: 0 };
      w.scale.setScalar(scale);
      group.add(w);
      wheels.push(w);
    }
  }

  /**
   * Synchronize all active car states with Three.js meshes.
   * @param {Iterable<Object>} carsIterable
   * @param {string} localPlayerId
   * @param {THREE.Vector3|null} cameraPos
   * @param {number} dt
   */
  syncCars(carsIterable, localPlayerId, cameraPos = null, dt = 0.016, localPose = null) {
    const activeIds = new Set();
    this.lightWash.visible = false;

    for (const entity of carsIterable) {
      const car = localPose && entity?.id === localPlayerId ? localPose : entity;
      if (!car || !car.id) continue;
      activeIds.add(car.id);

      let mesh = this.carMeshes.get(car.id);
      if (mesh && (mesh.userData.model !== car.carId || car.color != null && mesh.userData.originalColor !== car.color)) {
        this.removeCar(car.id);
        mesh = null;
      }
      if (!mesh) {
        mesh = this.createShowcaseMesh(car.carId, car.color);
        mesh.userData.model = car.carId;
        this.scene.add(mesh);
        this.carMeshes.set(car.id, mesh);
      }

      mesh.position.set(car.x, car.y, car.z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = car.rotY;

      if (car.id === localPlayerId && car.alive && car.grounded && car.y < 0.06) {
        this.lightWash.visible = true;
        this.lightWash.position.set(car.x, 0.035, car.z);
        this.lightWash.rotation.y = car.rotY;
        this.lightWash.material.opacity = 0.65 + 0.35 * (car.brakeDive || 0);
      }
      const ud = mesh.userData;
      const body = ud.bodyGroup;

      // Visual damage tilt & wreck state
      const idStr = String(car.id);
      const hpRatio = Math.max(0, Math.min(1, car.hp / Math.max(1, car.maxHp)));
      const damage = hpRatio <= 0.25 ? 3 : hpRatio <= 0.5 ? 2 : hpRatio <= 0.75 ? 1 : 0;
      if (damage !== ud.damage) {
        ud.damage = damage;
        ud.bodyMat.color.set(ud.originalColor).multiplyScalar(1 - damage * 0.19);
        body.scale.z = 1 - damage * 0.025;
        ud.lamps.forEach((lamp, index) => { lamp.visible = index >= damage; });
        if (damage === 3) {
          this.scene.attach(ud.bumper);
          ud.fall = 0;
        } else {
          body.add(ud.bumper);
          ud.bumper.position.copy(ud.mount);
          ud.bumper.rotation.set(0, 0, damage * 0.065);
          ud.bumper.scale.setScalar(1);
          ud.bumper.visible = true;
        }
      }
      if (damage === 3 && ud.bumper.visible) {
        ud.fall += dt;
        ud.bumper.position.y = Math.max(0.13, ud.bumper.position.y + (3 - 15 * ud.fall) * dt);
        if (ud.bumper.position.y > 0.13) ud.bumper.rotation.x += 8 * dt;
        ud.bumper.visible = ud.fall < 2;
      }
      const damageTilt = (1 - hpRatio) * 0.08 * Math.sin(idStr.length * 3.1);
      body.rotation.x = car.pitch || 0;
      body.rotation.z = (car.roll || 0) + damageTilt;

      if (!car.alive && !ud.isWrecked) {
        ud.isWrecked = true;
        body.traverse((child) => {
          if (child.isMesh && child.material === ud.bodyMat) {
            child.material = this.wreckMat;
          }
        });
      } else if (car.alive && ud.isWrecked) {
        ud.isWrecked = false;
        body.traverse((child) => {
          if (child.isMesh && child.material === this.wreckMat) {
            child.material = ud.bodyMat;
          }
        });
      }

      // Distance LOD for wheels/flames
      let highDetail = true;
      if (cameraPos && car.id !== localPlayerId) {
        const dSq =
          (car.x - cameraPos.x) * (car.x - cameraPos.x) +
          (car.z - cameraPos.z) * (car.z - cameraPos.z);
        highDetail = dSq < 110 * 110;
      }

      if (highDetail) {
        const wheels = ud.wheels;
        const step = Math.min(dt, 1 / 30);
        const sin = Math.sin(car.rotY), cos = Math.cos(car.rotY);
        let compression = 0;
        for (let i = 0; i < wheels.length; i++) {
          const wheel = wheels[i], spring = wheel.userData;
          const { x, z } = wheel.position;
          const ground = car.id === localPlayerId && car.grounded
            ? this.terrain?.getGroundHeight(car.x + x*cos + z*sin, car.z + z*cos - x*sin).y ?? car.y
            : car.y;
          const target = car.grounded === false ? -0.15 : Math.max(-0.18, Math.min(0.22, ground - car.y));
          spring.velocity += (360 * (target - spring.travel) - 26 * spring.velocity) * step;
          spring.travel += spring.velocity * step;
          wheel.position.y = spring.rest + spring.travel;
          compression += spring.travel;
          wheels[i].rotation.x = car.wheelSpin || 0;
          if (i < 2) {
            wheels[i].rotation.y = (car.steerAngle || 0) * 0.45;
          }
        }
        body.position.y = compression / wheels.length * 0.5 - (car.brakeDive || 0) * 0.035;
      }

      // Hit flash tint, critical damage ember pulse & subtle arcade impact squash
      if (car.alive && car.hitFlash > 0.05) {
        ud.bodyMat.emissive.setHex(0xff5500);
        ud.bodyMat.emissiveIntensity = car.hitFlash * 0.9;
        const squash = 1 + car.hitFlash * 0.035;
        body.scale.set(squash, 1 - car.hitFlash * 0.025, squash);
      } else if (car.alive && hpRatio < 0.25) {
        // Critical HP visual warning: subtle pulsing red/orange engine glow
        ud.bodyMat.emissive.setHex(0xff2a00);
        ud.bodyMat.emissiveIntensity = 0.14 + Math.sin(performance.now() * 0.015) * 0.1;
        body.scale.set(1, 1, 1);
      } else {
        ud.bodyMat.emissiveIntensity = 0;
        body.scale.set(1, 1, 1);
      }

      // Nitro flames (dual-axis flicker for livelier exhaust)
      const showFlame = car.alive && (car.nitroActive || (car.abilityActive && car.abilityType === 'overdrive'));
      for (let i = 0; i < ud.flames.length; i++) {
        const f = ud.flames[i];
        f.visible = showFlame;
        if (showFlame) {
          const pulseZ = 0.8 + Math.random() * 0.65;
          const pulseXY = 0.9 + Math.random() * 0.25;
          f.scale.set(pulseXY, pulseXY, pulseZ);
        }
      }

      // Dynamic brake/drift taillights
      if (ud.lamps && ud.lamps.length > 0) {
        const braking = car.alive && ((car.brakeDive || 0) > 0.12 || car.drifting);
        const lampScale = braking ? 1.22 : 1.0;
        for (let i = 0; i < ud.lamps.length; i++) {
          ud.lamps[i].scale.set(lampScale, lampScale, 1);
        }
      }

      // Shockwave shield & spawnShield visual aura
      if (ud.shield) {
        const isAbilityShield = car.alive && car.abilityActive && car.abilityType === 'shockwave_shield';
        const isSpawnShield = car.alive && (car.spawnShield || 0) > 0;
        const showShield = isAbilityShield || isSpawnShield;
        ud.shield.visible = showShield;
        if (showShield) {
          ud.shield.rotation.y += dt * (isAbilityShield ? 3.2 : 1.6);
          if (ud.shield.material) {
            ud.shield.material.color.setHex(isAbilityShield ? 0x33ddff : 0xffd166);
            const pulse = 0.18 + Math.sin(performance.now() * (isSpawnShield ? 0.012 : 0.008)) * 0.1;
            ud.shield.material.opacity = isSpawnShield && car.spawnShield < 0.8 ? pulse * 0.6 : pulse;
          }
        }
      }
    }

    // Remove meshes for cars no longer present
    for (const id of this.carMeshes.keys()) {
      if (!activeIds.has(id)) {
        this.removeCar(id);
      }
    }
  }

  /**
   * Remove a single car mesh from the scene.
   * @param {string} id
   */
  removeCar(id) {
    const mesh = this.carMeshes.get(id);
    if (!mesh) return;
    mesh.userData.bumper.removeFromParent();
    this.scene.remove(mesh);
    this.carMeshes.delete(id);
  }

  /**
   * Remove all car meshes from the scene.
   */
  clear() {
    for (const mesh of this.carMeshes.values()) {
      mesh.userData.bumper.removeFromParent();
      this.scene.remove(mesh);
    }
    this.carMeshes.clear();
  }
}
