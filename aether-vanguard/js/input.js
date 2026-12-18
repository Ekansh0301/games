// Keyboard, mouse and touch input. Holds raw state only; game rules live in game.js.

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const INTERACTIVE = 'button, input, select, a, .menu-card, .hud-actions';
const DOUBLE_TAP_MS = 270;
const STICK_RADIUS = 46;

export class Input {
  /**
   * @param {object} dom   touch control elements
   * @param {object} h     callbacks: isPlaying, onGesture, onEscape, onMute, onFullscreen,
   *                       onConfirm, onRoll(dir), onLook(dx, dy)
   */
  constructor(dom, handlers) {
    this.dom = dom;
    this.h = handlers;
    this.keys = new Set();
    this.mouseFiring = false;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.lastTap = { key: null, time: 0 };
    this.touch = { x: 0, y: 0, firing: false, boosting: false };
    this.touchEnabled =
      (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
      navigator.maxTouchPoints > 0;
    this.stickId = null;

    // Cleared flags used by tutorial hints.
    this.used = { move: false, fire: false, roll: false, boost: false };

    this._bindKeyboard();
    this._bindMouse();
    this._bindTouch();
    window.addEventListener('blur', () => this.reset());
  }

  /** Drop every held input. Called on blur, pause, restart and game over to avoid stuck keys. */
  reset() {
    this.keys.clear();
    this.mouseFiring = false;
    this.dragging = false;
    this.stickId = null;
    this.touch.x = 0;
    this.touch.y = 0;
    this.touch.firing = false;
    this.touch.boosting = false;
    this.dom.joystickKnob.style.transform = 'translate(0px, 0px)';
    for (const el of [this.dom.btnFire, this.dom.btnBoost, this.dom.btnRoll]) el.classList.remove('pressed');
  }

  /** Writes the combined steering axis (-1..1) into `out`. */
  readAxis(out) {
    let x = this.touch.x;
    let y = this.touch.y;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    if (mag > 0.1) this.used.move = true;
    out.x = x;
    out.y = y;
  }

  get firing() {
    const f = this.keys.has('Space') || this.mouseFiring || this.touch.firing;
    if (f) this.used.fire = true;
    return f;
  }

  get boosting() {
    const b = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.boosting;
    if (b) this.used.boost = true;
    return b;
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.h.onGesture();

      if (PREVENT_DEFAULT.has(code) && this.h.isPlaying()) e.preventDefault();

      if (code === 'Escape' || code === 'KeyP') {
        if (!e.repeat) this.h.onEscape();
        return;
      }
      if (code === 'KeyM') {
        if (!e.repeat) this.h.onMute();
        return;
      }
      if (code === 'KeyF') {
        if (!e.repeat) this.h.onFullscreen();
        return;
      }
      if (code === 'Enter') {
        // Enter on a focused button activates that button natively.
        const onControl = e.target instanceof Element && e.target.closest('button, a, input, select');
        if (!e.repeat && !onControl) this.h.onConfirm();
        return;
      }

      if (this.h.isPlaying() && !e.repeat) {
        if (code === 'KeyQ') this.h.onRoll(1);
        else if (code === 'KeyE') this.h.onRoll(-1);
        else if (code === 'KeyA' || code === 'ArrowLeft' || code === 'KeyD' || code === 'ArrowRight') {
          const key = code === 'KeyA' || code === 'ArrowLeft' ? 'LEFT' : 'RIGHT';
          const now = performance.now();
          if (this.lastTap.key === key && now - this.lastTap.time < DOUBLE_TAP_MS) {
            this.h.onRoll(key === 'LEFT' ? 1 : -1);
            this.lastTap.key = null;
          } else {
            this.lastTap.key = key;
            this.lastTap.time = now;
          }
        }
      }

      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _bindMouse() {
    window.addEventListener('mousedown', (e) => {
      if (e.target instanceof Element && e.target.closest(INTERACTIVE)) return;
      this.h.onGesture();
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (e.button === 0 && this.h.isPlaying()) this.mouseFiring = true;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.h.onLook(dx, dy);
    });

    window.addEventListener('mouseup', () => {
      this.dragging = false;
      this.mouseFiring = false;
    });

    window.addEventListener('contextmenu', (e) => {
      if (e.target instanceof Element && e.target.id === 'game-canvas') e.preventDefault();
    });
  }

  _bindTouch() {
    const d = this.dom;

    const updateStick = (clientX, clientY) => {
      const rect = d.joystickZone.getBoundingClientRect();
      let dx = clientX - (rect.left + rect.width / 2);
      let dy = clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist > STICK_RADIUS) {
        dx = (dx / dist) * STICK_RADIUS;
        dy = (dy / dist) * STICK_RADIUS;
      }
      d.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touch.x = dx / STICK_RADIUS;
      this.touch.y = -(dy / STICK_RADIUS);
    };

    const endStick = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stickId) {
          this.stickId = null;
          this.touch.x = 0;
          this.touch.y = 0;
          d.joystickKnob.style.transform = 'translate(0px, 0px)';
          break;
        }
      }
    };

    d.joystickZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.h.onGesture();
      if (this.stickId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this.stickId = t.identifier;
        updateStick(t.clientX, t.clientY);
      }
    }, { passive: false });

    d.joystickZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.stickId) {
          updateStick(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    d.joystickZone.addEventListener('touchend', endStick);
    d.joystickZone.addEventListener('touchcancel', endStick);

    const bindHold = (el, set) => {
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.h.onGesture();
        el.classList.add('pressed');
        set(true);
      }, { passive: false });
      const release = (e) => {
        e.preventDefault();
        el.classList.remove('pressed');
        set(false);
      };
      el.addEventListener('touchend', release);
      el.addEventListener('touchcancel', release);
    };

    bindHold(d.btnFire, (v) => { this.touch.firing = v; });
    bindHold(d.btnBoost, (v) => { this.touch.boosting = v; });

    d.btnRoll.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.h.onGesture();
      d.btnRoll.classList.add('pressed');
      this.h.onRoll(this.touch.x > 0.15 ? -1 : 1);
    }, { passive: false });
    const rollRelease = () => d.btnRoll.classList.remove('pressed');
    d.btnRoll.addEventListener('touchend', rollRelease);
    d.btnRoll.addEventListener('touchcancel', rollRelease);
  }
}
