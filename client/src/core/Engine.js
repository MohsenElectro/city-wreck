import * as THREE from 'three';

/**
 * Core WebGL rendering and fixed-timestep simulation loop manager.
 */
export class Engine {
  /**
   * @param {HTMLCanvasElement} canvasEl
   */
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.scene = new THREE.Scene();

    const width = canvasEl.clientWidth || window.innerWidth || 1280;
    const height = canvasEl.clientHeight || window.innerHeight || 720;

    this.camera = new THREE.PerspectiveCamera(65, width / height, 0.5, 2200);

    this.renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      powerPreference: 'high-performance',
    });

    this.quality = 'high';
    this.maxDpr = 1.75;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr));
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;

    this._running = false;
    this._rafId = null;
    this._lastTime = 0;
    this._accumulator = 0;
    this._fixedDt = 1 / 60;
    this._maxFrameDt = 0.05;
    this._callbacks = { fixedUpdate: null, renderUpdate: null };

    this._onResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  /**
   * Start the fixed-timestep simulation and render loop.
   * @param {{ fixedUpdate?: (dt: number) => void, renderUpdate?: (dt: number, alpha: number) => void }} callbacks
   */
  start({ fixedUpdate = null, renderUpdate = null } = {}) {
    this._callbacks = { fixedUpdate, renderUpdate };
    if (this._running) return;
    this._running = true;
    this._lastTime = performance.now();
    this._accumulator = 0;

    const tick = (now) => {
      if (!this._running) return;
      this._rafId = requestAnimationFrame(tick);

      let frameDt = (now - this._lastTime) / 1000;
      this._lastTime = now;
      if (frameDt < 0) frameDt = 0;
      if (frameDt > this._maxFrameDt) frameDt = this._maxFrameDt;

      this._accumulator += frameDt;
      let steps = 0;
      while (this._accumulator >= this._fixedDt && steps < 5) {
        if (this._callbacks.fixedUpdate) {
          this._callbacks.fixedUpdate(this._fixedDt);
        }
        this._accumulator -= this._fixedDt;
        steps++;
      }

      const alpha = Math.min(1, this._accumulator / this._fixedDt);
      if (this._callbacks.renderUpdate) {
        this._callbacks.renderUpdate(frameDt, alpha);
      }

      this.renderer.render(this.scene, this.camera);
    };

    this._rafId = requestAnimationFrame(tick);
  }

  /**
   * Stop the simulation loop.
   */
  stop() {
    this._running = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  /**
   * Adjust rendering quality preset.
   * @param {'low' | 'medium' | 'high'} level
   */
  setQuality(level) {
    this.quality = level;
    const dpr = window.devicePixelRatio || 1;
    if (level === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = false;
    } else if (level === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.35));
      this.renderer.shadowMap.enabled = false;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, this.maxDpr));
      this.renderer.shadowMap.enabled = false;
    }
    this._handleResize();
  }

  /**
   * Handle viewport resize events.
   */
  _handleResize() {
    const width = this.canvas.clientWidth || window.innerWidth || 1280;
    const height = this.canvas.clientHeight || window.innerHeight || 720;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  /**
   * Clean up event listeners and GPU resources.
   */
  dispose() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}
