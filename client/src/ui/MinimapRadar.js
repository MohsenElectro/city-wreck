import { CITY_CONFIG } from '../shared/Constants.js';

/**
 * 2D canvas minimap radar rendering the city grid, destination beacon,
 * shrinking zone circle, and up to 100 rival vehicle blips.
 */
export class MinimapRadar {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.worldHalf = CITY_CONFIG.worldHalfSize;
  }

  /**
   * Projects world (x, z) into canvas pixel coordinates.
   * @param {number} wx
   * @param {number} wz
   * @param {number} size
   * @returns {{ x: number, y: number }}
   */
  _toCanvas(wx, wz, size) {
    const pad = 10;
    const span = size - pad * 2;
    return {
      x: pad + ((wx + this.worldHalf) / (this.worldHalf * 2)) * span,
      y: pad + ((wz + this.worldHalf) / (this.worldHalf * 2)) * span
    };
  }

  /**
   * Draws a single radar frame.
   * @param {object} player
   * @param {Array<object>} rivals
   * @param {{ x:number, z:number }|null} target
   * @param {{ active:boolean, x:number, z:number, radius:number }|null} zone
   */
  render(player, rivals, target, zone) {
    const ctx = this.ctx;
    if (!ctx || !this.canvas) return;
    const s = this.canvas.width;

    ctx.clearRect(0, 0, s, s);

    // Background grid
    ctx.strokeStyle = 'rgba(92, 246, 255, 0.14)';
    ctx.lineWidth = 1;
    const cells = 6;
    for (let i = 1; i < cells; i++) {
      const p = (i / cells) * s;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }

    // Shrinking zone ring
    if (zone && zone.active) {
      const c = this._toCanvas(zone.x, zone.z, s);
      const r = (zone.radius / (this.worldHalf * 2)) * (s - 20);
      ctx.strokeStyle = 'rgba(255, 71, 87, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(2, r), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Target beacon
    if (target) {
      const tp = this._toCanvas(target.x, target.z, s);
      const pulse = 4 + Math.sin(performance.now() * 0.008) * 2;
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rivals (up to 100) with crisp outline
    const count = Math.min(100, rivals.length);
    for (let i = 0; i < count; i++) {
      const rv = rivals[i];
      if (!rv || !rv.alive) continue;
      const p = this._toCanvas(rv.x, rv.z, s);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rv.isBot ? 2.4 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = rv.isBot ? '#ff9f43' : '#ff4d8d';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Local player arrow with white border for instant readability
    if (player) {
      const pp = this._toCanvas(player.x, player.z, s);
      ctx.save();
      ctx.translate(pp.x, pp.y);
      ctx.rotate(Math.PI - (player.rotY ?? player.yaw ?? 0));
      ctx.fillStyle = '#5cf6ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 4.5);
      ctx.lineTo(0, 2);
      ctx.lineTo(-4.5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
