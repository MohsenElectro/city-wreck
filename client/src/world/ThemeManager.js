import * as THREE from 'three';

const THEMES = {
  neon_night: {
    id: 'neon_night',
    name: 'Neon Night',
    sky: 0x0a0620,
    fog: 0x0c0726,
    fogNear: 120,
    fogFar: 680,
    road: 0x151726,
    roadRoughness: 0.28,
    roadMetalness: 0.45,
    ground: 0x0b0d18,
    buildingBase: 0x14162b,
    accentPrimary: 0x00e5ff,
    accentSecondary: 0xff2bd6,
    lampGlow: 0x00f0ff,
    sunColor: 0x7799ff,
    sunIntensity: 0.55,
    hemiSky: 0x2d2a7a,
    hemiGround: 0x090614,
    hemiIntensity: 0.9,
    rampColor: 0x232946,
    exposure: 1.15,
  },
  iron_dust: {
    id: 'iron_dust',
    name: 'Iron Dust',
    sky: 0x2a1d15,
    fog: 0x3b2619,
    fogNear: 100,
    fogFar: 620,
    road: 0x2c2825,
    roadRoughness: 0.85,
    roadMetalness: 0.12,
    ground: 0x332419,
    buildingBase: 0x4b3b30,
    accentPrimary: 0xff9d2e,
    accentSecondary: 0xd94f2b,
    lampGlow: 0xffb347,
    sunColor: 0xffa85c,
    sunIntensity: 1.15,
    hemiSky: 0xc27b48,
    hemiGround: 0x291a10,
    hemiIntensity: 0.95,
    rampColor: 0x5c4637,
    exposure: 1.08,
  },
};

/**
 * Manages live switching between visual city themes (neon_night, iron_dust).
 */
export class ThemeManager {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.WebGLRenderer} renderer
   */
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this._themeId = 'neon_night';
    this._listeners = new Set();

    this.hemiLight = new THREE.HemisphereLight(0x2d2a7a, 0x090614, 0.9);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0x7799ff, 0.55);
    this.dirLight.position.set(220, 340, 180);
    this.scene.add(this.dirLight);

    this.applyTheme('neon_night');
  }

  /**
   * Apply a theme by id.
   * @param {'neon_night' | 'iron_dust'} themeId
   */
  applyTheme(themeId) {
    const palette = THEMES[themeId] || THEMES.neon_night;
    this._themeId = palette.id;

    this.scene.background = new THREE.Color(palette.sky);
    this.scene.fog = new THREE.Fog(palette.fog, palette.fogNear, palette.fogFar);

    this.hemiLight.color.setHex(palette.hemiSky);
    this.hemiLight.groundColor.setHex(palette.hemiGround);
    this.hemiLight.intensity = palette.hemiIntensity;

    this.dirLight.color.setHex(palette.sunColor);
    this.dirLight.intensity = palette.sunIntensity;

    if (this.renderer) {
      this.renderer.toneMappingExposure = palette.exposure;
    }

    for (const cb of this._listeners) {
      cb(palette);
    }
  }

  /**
   * Subscribe to theme changes.
   * @param {(palette: object) => void} cb
   * @returns {() => void} unsubscribe
   */
  onChange(cb) {
    this._listeners.add(cb);
    return () => this._listeners.delete(cb);
  }

  /**
   * Get active theme id.
   * @returns {string}
   */
  getTheme() {
    return this._themeId;
  }

  /**
   * Get active color palette object.
   * @returns {object}
   */
  getPalette() {
    return THEMES[this._themeId] || THEMES.neon_night;
  }
}
