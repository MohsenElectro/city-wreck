/**
 * Unified keyboard and mobile touch input manager.
 */
export class InputManager {
  /**
   * @param {HTMLElement} [domRoot=document.body]
   */
  constructor(domRoot = document.body) {
    this.domRoot = !domRoot || domRoot === document ? document.body : domRoot;
    this._keys = new Set();
    this._abilityQueued = false;

    this._touchState = {
      throttle: false,
      brake: false,
      left: false,
      right: false,
      handbrake: false,
      nitro: false,
    };

    this._touchContainer = null;
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = () => this._keys.clear();

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);

    this._buildTouchControls();
  }

  /**
   * Return the current normalized input state.
   * @returns {{ throttle: number, brake: number, steer: number, handbrake: boolean, nitro: boolean, abilityPressed: boolean }}
   */
  getState() {
    const up = this._keys.has('KeyW') || this._keys.has('ArrowUp') || this._touchState.throttle;
    const down = this._keys.has('KeyS') || this._keys.has('ArrowDown') || this._touchState.brake;
    const left = this._keys.has('KeyA') || this._keys.has('ArrowLeft') || this._touchState.left;
    const right = this._keys.has('KeyD') || this._keys.has('ArrowRight') || this._touchState.right;
    const handbrake =
      this._keys.has('ShiftLeft') || this._keys.has('ShiftRight') || this._touchState.handbrake;
    const nitro = this._keys.has('Space') || this._touchState.nitro;

    return {
      throttle: (up ? 1 : 0) - (down ? 1 : 0),
      forward: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (left ? 1 : 0) - (right ? 1 : 0),
      handbrake,
      nitro,
      ability: this._abilityQueued,
      abilityPressed: this._abilityQueued,
    };
  }

  /**
   * Consume the edge-triggered ability press flag.
   * @returns {boolean}
   */
  consumeAbilityPress() {
    if (!this._abilityQueued) return false;
    this._abilityQueued = false;
    return true;
  }

  /**
   * Toggle visibility of on-screen mobile touch controls.
   * @param {boolean} visible
   */
  setTouchVisible(visible) {
    if (!this._touchContainer) return;
    this._touchContainer.style.display = visible ? 'flex' : 'none';
  }

  /**
   * @param {KeyboardEvent} e
   */
  _handleKeyDown(e) {
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.code === 'KeyE' && !e.repeat) {
      this._abilityQueued = true;
    }

    this._keys.add(e.code);
  }

  /**
   * @param {KeyboardEvent} e
   */
  _handleKeyUp(e) {
    this._keys.delete(e.code);
  }

  /**
   * Bind to existing #touchControls [data-ctrl] buttons in index.html if present;
   * otherwise create lightweight touch controls hidden by default on desktop.
   */
  _buildTouchControls() {
    if (typeof document === 'undefined') return;

    const existing = document.getElementById('touchControls');
    if (existing) {
      this._touchContainer = existing;
      const buttons = existing.querySelectorAll('[data-ctrl]');
      buttons.forEach((btn) => {
        const key = btn.getAttribute('data-ctrl');
        const isAbility = key === 'ability';
        const setDown = (down) => {
          if (isAbility) {
            if (down) this._abilityQueued = true;
          } else if (key in this._touchState) {
            this._touchState[key] = down;
          }
          btn.classList.toggle('active', down);
        };
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          setDown(true);
        });
        btn.addEventListener('pointerup', () => setDown(false));
        btn.addEventListener('pointercancel', () => setDown(false));
        btn.addEventListener('pointerleave', () => setDown(false));
      });
      return;
    }

    if (!this.domRoot) return;

    const container = document.createElement('div');
    container.className = 'touch-controls';
    container.style.cssText =
      'position:fixed;inset:auto 0 18px 0;display:none;justify-content:space-between;align-items:flex-end;padding:0 18px;pointer-events:none;z-index:40;user-select:none;';

    const makeGroup = () => {
      const g = document.createElement('div');
      g.style.cssText = 'display:flex;gap:10px;pointer-events:auto;';
      return g;
    };

    const makeBtn = (label, key, isAbility = false) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.style.cssText =
        'width:56px;height:56px;border-radius:14px;border:1px solid rgba(255,255,255,0.28);background:rgba(10,12,24,0.58);color:#fff;font:700 13px system-ui,sans-serif;touch-action:none;backdrop-filter:blur(6px);';

      const setDown = (down) => {
        if (isAbility) {
          if (down) this._abilityQueued = true;
        } else {
          this._touchState[key] = down;
        }
        btn.style.background = down ? 'rgba(0,229,255,0.45)' : 'rgba(10,12,24,0.58)';
      };

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        setDown(true);
      });
      btn.addEventListener('pointerup', () => setDown(false));
      btn.addEventListener('pointercancel', () => setDown(false));
      btn.addEventListener('pointerleave', () => setDown(false));
      return btn;
    };

    const leftGroup = makeGroup();
    leftGroup.appendChild(makeBtn('◀', 'left'));
    leftGroup.appendChild(makeBtn('▶', 'right'));

    const rightGroup = makeGroup();
    rightGroup.appendChild(makeBtn('E', 'ability', true));
    rightGroup.appendChild(makeBtn('NIT', 'nitro'));
    rightGroup.appendChild(makeBtn('DRF', 'handbrake'));
    rightGroup.appendChild(makeBtn('BRK', 'brake'));
    rightGroup.appendChild(makeBtn('GAS', 'throttle'));

    container.appendChild(leftGroup);
    container.appendChild(rightGroup);
    this.domRoot.appendChild(container);
    this._touchContainer = container;
  }

  /**
   * Remove listeners and touch DOM nodes.
   */
  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    if (this._touchContainer && this._touchContainer.parentNode) {
      this._touchContainer.parentNode.removeChild(this._touchContainer);
    }
  }
}
