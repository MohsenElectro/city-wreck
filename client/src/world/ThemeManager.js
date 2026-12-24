import * as THREE from 'three';

const THEMES = {
  neon_night: {
    id: 'neon_night',
    name: 'Neon Night',
    sky: 0x161b2e,
    skyTop: 0x0b1022,
    skyHorizon: 0x3b3556,
    stars: 0.75,
    fog: 0x202a42,
    fogNear: 150,
    fogFar: 820,
    road: 0x1c2232,
    roadRoughness: 0.14,
    roadMetalness: 0.68,
    ground: 0x182032,
    buildingBase: 0x232f48,
    accentPrimary: 0x00e5ff,
    accentSecondary: 0xff5a2c,
    lampGlow: 0xffe4b8,
    sunColor: 0xffcfa3,
    sunIntensity: 1.55,
    hemiSky: 0x7ea0d8,
    hemiGround: 0x1e2538,
    hemiIntensity: 1.38,
    rampColor: 0x2f3b58,
    exposure: 1.24,
  },
  iron_dust: {
    id: 'iron_dust',
    name: 'Iron Dust',
    sky: 0x452b1c,
    skyTop: 0x2c1b18,
    skyHorizon: 0xc9743c,
    stars: 0.0,
    fog: 0x633b24,
    fogNear: 160,
    fogFar: 860,
    road: 0x35302c,
    roadRoughness: 0.85,
    roadMetalness: 0.12,
    ground: 0x3f2d20,
    buildingBase: 0x5c493b,
    accentPrimary: 0xff9d2e,
    accentSecondary: 0xd94f2b,
    lampGlow: 0xffb347,
    sunColor: 0xffc380,
    sunIntensity: 1.55,
    hemiSky: 0xe39b62,
    hemiGround: 0x3b2618,
    hemiIntensity: 1.35,
    rampColor: 0x6b5241,
    exposure: 1.18,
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

    this.hemiLight = new THREE.HemisphereLight(0x6f7cff, 0x1b1233, 1.35);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xb6d0ff, 1.45);
    this.dirLight.position.set(220, 340, 180);
    this.scene.add(this.dirLight);

    this._skyUniforms = {
      uTopColor: { value: new THREE.Color(THEMES.neon_night.skyTop) },
      uHorizonColor: { value: new THREE.Color(THEMES.neon_night.skyHorizon) },
      uSunColor: { value: new THREE.Color(0xff4fd8) },
      uSunCore: { value: new THREE.Color(0xfff0a8) },
      uStarStrength: { value: THEMES.neon_night.stars },
    };
    const skyGeo = new THREE.SphereGeometry(1800, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this._skyUniforms,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunCore;
        uniform float uStarStrength;
        varying vec3 vDir;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));

          // Soft atmospheric horizon glow band
          float band = exp(-abs(d.y) * 14.0);
          col += uSunColor * band * 0.28;

          // Synthwave giant glowing sun / moon on the northern horizon
          vec3 sunDir = normalize(vec3(0.18, 0.14, -1.0));
          float sd = max(dot(d, sunDir), 0.0);
          float sunDisc = smoothstep(0.986, 0.990, sd);
          float sunHalo = pow(sd, 18.0) * 0.55 + pow(sd, 90.0) * 0.45;
          col += mix(uSunColor, uSunCore, clamp((d.y - 0.04) * 5.0, 0.0, 1.0)) * sunHalo;
          if (sunDisc > 0.0) {
            float stripe = step(0.32, fract(d.y * 95.0)) + step(0.15, d.y);
            vec3 discCol = mix(uSunColor, uSunCore, clamp((d.y - 0.05) * 6.0, 0.0, 1.0));
            col = mix(col, discCol, sunDisc * clamp(stripe, 0.0, 1.0));
          }

          if (uStarStrength > 0.01 && h > 0.08) {
            vec2 grid = floor(d.xz / max(0.15, h) * 180.0);
            float n = hash(grid);
            if (n > 0.9955) {
              col += vec3(0.85, 0.93, 1.0) * smoothstep(0.08, 0.35, h) * uStarStrength;
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this._skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this._skyDome);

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

    if (this._skyUniforms) {
      this._skyUniforms.uTopColor.value.setHex(palette.skyTop);
      this._skyUniforms.uHorizonColor.value.setHex(palette.skyHorizon);
      this._skyUniforms.uSunColor.value.setHex(palette.accentSecondary);
      this._skyUniforms.uSunCore.value.setHex(palette.id === 'iron_dust' ? 0xffe49e : 0x7ef9ff);
      this._skyUniforms.uStarStrength.value = palette.stars;
    }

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
