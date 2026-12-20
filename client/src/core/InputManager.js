/**
 * Unified keyboard, auto-drive, edge-steering touch, and #actionDock input manager.
 */
export class InputManager {
  /**
   * @param {HTMLElement} [domRoot=document.body]
   */
  constructor(domRoot = document.body) {
    this.domRoot = !domRoot || domRoot === document ? document.body : domRoot;
    this.autoDrive = true;
    this._keys = new Set();
    this._abilityQueued = false;

    this._dockState = {
      brake: false,
      nitro: false,
      handbrake: false,
    };

    this._isTouch =
      typeof window !== 'undefined' &&
      ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        'ontouchstart' in window);

    this._activeTouches = new Map();
    this._lastTapTime = 0;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = () => {
      this._keys.clear();
      this._activeTouches.clear();
      this._dockState.brake = false;
      this._dockState.nitro = false;
      this._dockState.handbrake = false;
    };
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onAbilityClick = (e) => {
      e.stopPropagation();
      this._abilityQueued = true;
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('pointerdown', this._onPointerDown, { passive: true });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    window.addEventListener('pointerup', this._onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this._onPointerUp, { passive: true });

    if (typeof document !== 'undefined') {
      this._steerLeftHint = document.getElementById('steerLeftHint');
      this._steerRightHint = document.getElementById('steerRightHint');

      const abilityHud = document.getElementById('hudAbility');
      if (abilityHud) {
        abilityHud.addEventListener('pointerdown', this._onAbilityClick);
        this._abilityHud = abilityHud;
      }

      this._bindActionDock();

      // Hide any legacy button-based touch controls container if present.
      const legacy = document.getElementById('touchControls');
      if (legacy) {
        legacy.style.display = 'none';
      }
    }
  }

  /**
   * Bind #actionDock [data-act] buttons for both touch and mouse input.
   */
  _bindActionDock() {
    const dock = document.getElementById('actionDock');
    if (!dock) return;
    this._dockCleanups = [];
    const buttons = dock.querySelectorAll('[data-act]');
    buttons.forEach((btn) => {
      const act = btn.getAttribute('data-act');
      const setDown = (down) => {
        if (act === 'ability') {
          if (down) {
            this._abilityQueued = true;
            if (this._isTouch && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(25);
            }
          }
        } else if (act in this._dockState) {
          if (down && !this._dockState[act] && act === 'nitro' && this._isTouch && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(15);
          }
          this._dockState[act] = down;
        }
        btn.classList.toggle('active', down);
      };

      const onDown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDown(true);
      };
      const onUp = (e) => {
        e.stopPropagation();
        setDown(false);
      };

      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('pointerleave', onUp);
      this._dockCleanups.push(() => {
        btn.removeEventListener('pointerdown', onDown);
        btn.removeEventListener('pointerup', onUp);
        btn.removeEventListener('pointercancel', onUp);
        btn.removeEventListener('pointerleave', onUp);
      });
    });
  }

  /**
   * Return the current normalized input state.
   * @returns {{ throttle: number, forward: number, brake: number, steer: number, handbrake: boolean, nitro: boolean, ability: boolean, abilityPressed: boolean, isTouch: boolean }}
   */
  getState() {
    let touchLeft = false;
    let touchRight = false;
    const width = window.innerWidth || 1;

    for (const x of this._activeTouches.values()) {
      if (x < width * 0.5) touchLeft = true;
      else touchRight = true;
    }

    const touchNitro = this._activeTouches.size >= 2;

    const down = this._keys.has('KeyS') || this._keys.has('ArrowDown') || this._dockState.brake;
    const left = this._keys.has('KeyA') || this._keys.has('ArrowLeft') || touchLeft;
    const right = this._keys.has('KeyD') || this._keys.has('ArrowRight') || touchRight;
    const handbrake =
      this._keys.has('ShiftLeft') || this._keys.has('ShiftRight') || this._dockState.handbrake;
    const nitro = this._keys.has('Space') || touchNitro || this._dockState.nitro;

    if (this._steerLeftHint) {
      this._steerLeftHint.classList.toggle('is-steering', left && !right);
    }
    if (this._steerRightHint) {
      this._steerRightHint.classList.toggle('is-steering', right && !left);
    }

    const throttle = down ? -1 : this.autoDrive || this._keys.has('KeyW') || this._keys.has('ArrowUp') ? 1 : 0;

    return {
      throttle,
      forward: throttle > 0 ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (left ? 1 : 0) - (right ? 1 : 0),
      handbrake,
      nitro,
      ability: this._abilityQueued,
      abilityPressed: this._abilityQueued,
      isTouch: this._isTouch,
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
   * No-op kept for API compatibility.
   * @param {boolean} _visible
   */
  setTouchVisible(_visible) {}

  /**
   * @param {KeyboardEvent} e
   */
  _handleKeyDown(e) {
    if (e.target?.matches?.('input, select, textarea')) return;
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
   * @param {PointerEvent} e
   */
  _handlePointerDown(e) {
    if (e.pointerType !== 'touch') return;
    const target = e.target;
    if (
      target &&
      typeof target.closest === 'function' &&
      (target.closest('#actionDock') ||
        target.closest('#overlay.show') ||
        target.closest('button, input, select, a, label'))
    ) {
      return;
    }
    this._isTouch = true;

    const now = performance.now();
    if (now - this._lastTapTime < 280) {
      this._abilityQueued = true;
    }
    this._lastTapTime = now;

    this._activeTouches.set(e.pointerId, e.clientX);
  }

  /**
   * @param {PointerEvent} e
   */
  _handlePointerMove(e) {
    if (e.pointerType !== 'touch') return;
    if (this._activeTouches.has(e.pointerId)) {
      this._activeTouches.set(e.pointerId, e.clientX);
    }
  }

  /**
   * @param {PointerEvent} e
   */
  _handlePointerUp(e) {
    if (e.pointerType !== 'touch') return;
    this._activeTouches.delete(e.pointerId);
  }

  /**
   * Remove all listeners.
   */
  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    if (this._abilityHud) {
      this._abilityHud.removeEventListener('pointerdown', this._onAbilityClick);
    }
    if (this._dockCleanups) {
      for (const fn of this._dockCleanups) fn();
    }
  }
}
