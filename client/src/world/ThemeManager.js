import * as THREE from 'three';

const THEMES = {
  neon_night: {
    id: 'neon_night',
    name: 'Neon Night',
    sky: 0x0e0a2a,
    skyTop: 0x07051c,
    skyHorizon: 0x26144d,
    stars: 1.0,
    fog: 0x160e38,
    fogNear: 180,
    fogFar: 900,
    road: 0x201c3a,
    roadRoughness: 0.28,
    roadMetalness: 0.45,
    ground: 0x14162c,
    buildingBase: 0x242646,
    accentPrimary: 0x00e5ff,
    accentSecondary: 0xff2bd6,
    lampGlow: 0x00f0ff,
    sunColor: 0xb6d0ff,
    sunIntensity: 1.45,
    hemiSky: 0x6f7cff,
    hemiGround: 0x1b1233,
    hemiIntensity: 1.35,
    rampColor: 0x2f375e,
    exposure: 1.25,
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
      uStarStrength: { value: THEMES.neon_night.stars },
    };
    const skyGeo = new THREE.SphereGeometry(1800, 24, 14);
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
        uniform float uStarStrength;
        varying vec3 vDir;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));
          if (uStarStrength > 0.01 && h > 0.08) {
            vec2 grid = floor(vDir.xz / max(0.15, h) * 180.0);
            float n = hash(grid);
            if (n > 0.996) {
              col += vec3(0.85, 0.92, 1.0) * smoothstep(0.08, 0.35, h) * uStarStrength;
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
