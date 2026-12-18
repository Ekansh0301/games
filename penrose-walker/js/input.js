// Pointer, touch and keyboard input. Gameplay input is only honoured while
// the game is in the 'playing' phase; menus are handled by the UI.

const TOUCH_DRAG_PX = 10;
const MOUSE_DRAG_PX = 6;
const CANVAS_DEG_PER_PX = 0.35;
const COMPASS_DEG_PER_PX = 0.42;

export class Input {
  constructor({ game, renderer, ui, audio, canvas, compassViewport }) {
    this.game = game;
    this.renderer = renderer;
    this.ui = ui;
    this.audio = audio;
    this.canvas = canvas;
    this.compass = compassViewport;
    this.pointer = null;
    this.wheelTimer = 0;

    this.bindCanvas();
    this.bindCompass();
    this.bindKeyboard();
    this.bindFocusLoss();
  }

  /** Drop any held input so keys/drags never stay "stuck" after focus changes. */
  releaseAll() {
    const g = this.game;
    const hadKeys = g.keys.left || g.keys.right;
    g.keys.left = g.keys.right = false;
    if (hadKeys) g.engageMagneticSnap();
    this.pointer = null;
    this.canvas.classList.remove('dragging');
    g.hoverTileId = null;
  }

  bindCanvas() {
    const c = this.canvas;
    const g = this.game;

    c.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (g.phase !== 'playing' || this.pointer || (e.pointerType === 'mouse' && e.button !== 0)) return;
      try { c.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.pointer = {
        id: e.pointerId,
        startX: e.clientX, startY: e.clientY,
        lastX: e.clientX,
        threshold: e.pointerType === 'mouse' ? MOUSE_DRAG_PX : TOUCH_DRAG_PX,
        dragged: false
      };
      g.beginDrag();
    });

    c.addEventListener('pointermove', (e) => {
      const p = this.pointer;
      if (p && e.pointerId === p.id) {
        const dx = e.clientX - p.lastX;
        p.lastX = e.clientX;
        if (!p.dragged && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > p.threshold) {
          p.dragged = true;
          c.classList.add('dragging');
        }
        if (p.dragged) g.rotateBy(-dx * CANVAS_DEG_PER_PX);
      } else if (!p && e.pointerType === 'mouse' && g.phase === 'playing' && !g.walking && !g.levelWon) {
        const hover = this.renderer.pick(e.clientX, e.clientY);
        g.hoverTileId = hover;
        c.classList.toggle('hover-tile', !!hover);
      }
    });

    const finish = (e, cancelled) => {
      const p = this.pointer;
      if (!p || e.pointerId !== p.id) return;
      this.pointer = null;
      c.classList.remove('dragging');
      try { c.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (g.phase !== 'playing') return;
      if (p.dragged) g.engageMagneticSnap();
      else if (!cancelled) g.tapTile(this.renderer.pick(e.clientX, e.clientY));
    };
    c.addEventListener('pointerup', (e) => finish(e, false));
    c.addEventListener('pointercancel', (e) => finish(e, true));
    c.addEventListener('pointerleave', () => {
      g.hoverTileId = null;
      c.classList.remove('hover-tile');
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    c.addEventListener('wheel', (e) => {
      if (!g.canRotate()) return;
      e.preventDefault();
      g.beginDrag();
      g.rotateBy(e.deltaY * 0.08);
      clearTimeout(this.wheelTimer);
      this.wheelTimer = setTimeout(() => g.engageMagneticSnap(), 220);
    }, { passive: false });
  }

  bindCompass() {
    const cv = this.compass;
    const g = this.game;
    let drag = null;

    cv.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (!g.canRotate() || drag) return;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      drag = { id: e.pointerId, lastX: e.clientX };
      g.beginDrag();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.lastX;
      drag.lastX = e.clientX;
      g.rotateBy(-dx * COMPASS_DEG_PER_PX);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      g.engageMagneticSnap();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }

  bindKeyboard() {
    const g = this.game;
    const ui = this.ui;

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target && e.target.tagName;
      const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';

      ui.trapFocus(e);
      if (e.key === 'Escape' || (!typing && e.key.toLowerCase() === 'p')) {
        if (e.repeat) return;
        if (ui.handleBack()) e.preventDefault();
        return;
      }
      if (typing) return;
      this.audio.unlock();

      const key = e.key.toLowerCase();
      if (key === 'f') { if (!e.repeat) ui.toggleFullscreen(); return; }
      if (key === 'm') { if (!e.repeat) ui.toggleMute(); return; }
      if (e.key === '?') { ui.showHelp(); return; }
      if (g.phase !== 'playing') return;

      if (key === 'a' || e.key === 'ArrowLeft') { g.setKey('left', true); e.preventDefault(); }
      else if (key === 'd' || e.key === 'ArrowRight') { g.setKey('right', true); e.preventDefault(); }
      else if (e.repeat) return;
      else if (key === 'q') g.stepSnap90(-1);
      else if (key === 'e') g.stepSnap90(1);
      else if (key === 'h') g.showHint();
      else if (key === 'r') ui.restartLevel();
    });

    window.addEventListener('keyup', (e) => {
      const key = e.key.toLowerCase();
      const wasLeft = key === 'a' || e.key === 'ArrowLeft';
      const wasRight = key === 'd' || e.key === 'ArrowRight';
      if (!wasLeft && !wasRight) return;
      g.keys[wasLeft ? 'left' : 'right'] = false;
      if (!g.keys.left && !g.keys.right) g.engageMagneticSnap();
    });
  }

  bindFocusLoss() {
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      this.releaseAll();
      this.audio.setBackgrounded(document.hidden);
      // Leaving the tab mid-level pauses the game so nothing happens unseen.
      if (document.hidden) this.game.pause();
    });
  }
}
