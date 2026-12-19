export class DriftCombo {
  constructor() {
    this.time = this.gap = this.fraction = 0;
    this.multiplier = 1;
  }

  step(active, dt) {
    if (!active) {
      this.gap += dt;
      if (this.gap > 0.55) {
        this.time = this.fraction = 0;
        this.multiplier = 1;
      }
      return 0;
    }
    this.gap = 0;
    this.time += dt;
    this.multiplier = Math.min(5, 1 + Math.floor(this.time / 0.8));
    this.fraction += dt * 12 * this.multiplier;
    const points = Math.floor(this.fraction);
    this.fraction -= points;
    return points;
  }
}
