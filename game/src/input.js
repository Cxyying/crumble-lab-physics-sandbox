import { HEIGHT, WIDTH, clamp } from './config.js';
import { TOOL_RACK } from './tools.js';

export class SurveyCamera {
  constructor() {
    this.home();
  }

  home() {
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
  }

  project(x, y) {
    return { x: (x - this.x) * this.zoom, y: (y - this.y) * this.zoom };
  }

  unproject(x, y) {
    return { x: x / this.zoom + this.x, y: y / this.zoom + this.y };
  }

  pan(dx, dy) {
    this.x = clamp(this.x + dx / this.zoom, -610, 800);
    this.y = clamp(this.y + dy / this.zoom, -610, 700);
  }

  zoomAt(x, y, factor) {
    const before = this.unproject(x, y);
    this.zoom = clamp(this.zoom * factor, .52, 2.2);
    this.x = before.x - x / this.zoom;
    this.y = before.y - y / this.zoom;
  }

  apply(ctx) {
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }
}

export class WorkbenchInput {
  constructor(canvas, camera, tools, actions) {
    Object.assign(this, { canvas, camera, tools, actions });
    this.active = null;
    this.keys = new Set();
    this.shift = false;
    this.shortcut = new Map(TOOL_RACK.map(tool => [tool.key.toLowerCase(), tool.id]));
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('pointerdown', event => this.down(event));
    canvas.addEventListener('pointermove', event => this.move(event));
    canvas.addEventListener('pointerup', event => this.up(event));
    canvas.addEventListener('pointercancel', () => this.reset());
    canvas.addEventListener('lostpointercapture', () => {
      if (this.active) this.reset();
    });
    canvas.addEventListener('pointerleave', () => {
      if (!this.active) this.tools.update(null);
    });
    canvas.addEventListener('wheel', event => this.wheel(event), { passive: false });
    window.addEventListener('keydown', event => this.key(event));
    window.addEventListener('keyup', event => this.releaseKey(event));
    window.addEventListener('blur', () => this.reset());
  }

  screen(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * WIDTH / rect.width,
      y: (event.clientY - rect.top) * HEIGHT / rect.height,
    };
  }

  world(event, point = this.screen(event)) {
    return { ...this.camera.unproject(point.x, point.y), shiftKey: event.shiftKey };
  }

  down(event) {
    if (this.active || this.actions.helpOpen()) return;
    if (![0, 1, 2].includes(event.button)) return;
    event.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.actions.unlock();
    const point = this.screen(event);
    const pan = event.button !== 0 || event.altKey;
    this.active = { id: event.pointerId, point, pan };
    this.canvas.setPointerCapture(event.pointerId);
    if (pan) {
      this.canvas.classList.add('panning');
      this.tools.update(null);
    } else {
      this.tools.down(this.world(event, point));
    }
  }

  move(event) {
    if (this.actions.helpOpen()) return;
    if (this.active && this.active.id !== event.pointerId) return;
    const point = this.screen(event);
    if (this.active?.pan) {
      this.camera.pan(this.active.point.x - point.x, this.active.point.y - point.y);
      this.active.point = point;
    } else {
      this.tools.update(this.world(event, point));
    }
  }

  up(event) {
    if (this.active?.id !== event.pointerId) return;
    const active = this.active;
    this.active = null;
    if (!active.pan) this.tools.up(this.world(event));
    this.canvas.classList.remove('panning');
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
  }

  wheel(event) {
    if (this.actions.helpOpen()) return;
    event.preventDefault();
    const { x, y } = this.screen(event);
    this.camera.zoomAt(x, y, Math.exp(-clamp(event.deltaY, -230, 230) * .0018));
    this.tools.update(this.world(event));
  }

  key(event) {
    const key = event.key.toLowerCase();
    this.shift = event.shiftKey;
    if (this.tools.pointer) this.tools.pointer.shiftKey = this.shift;
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (key === 'escape') {
      this.tools.cancel();
      this.actions.closeHelp();
      return;
    }
    if (this.actions.helpOpen() || /^(input|select|textarea|button)$/i.test(event.target.tagName)) return;
    this.actions.unlock();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
      event.preventDefault();
      this.keys.add(key);
      return;
    }
    if (event.repeat) return;
    const id = this.shortcut.get(key) ?? (key === ' ' ? 'pause' : key === 't' ? 'slow' : '');
    if (id) {
      event.preventDefault();
      this.tools.select(id);
      return;
    }
    const shortcuts = {
      b: 'build', g: 'grid', v: 'vision', f: 'flood', m: 'storm',
      r: 'reset', l: 'launch', '?': 'help', h: 'help', '0': 'home',
    };
    const action = shortcuts[key];
    if (action) {
      event.preventDefault();
      this.actions[action]();
    }
  }

  releaseKey(event) {
    this.keys.delete(event.key.toLowerCase());
    this.shift = event.shiftKey;
    if (this.tools.pointer) this.tools.pointer.shiftKey = this.shift;
  }

  tick(dt) {
    const has = key => Number(this.keys.has(key));
    const drive = has('arrowright') - has('arrowleft');
    this.tools.lab.vehicles.driveInput(drive);
    if (!this.tools.lab.vehicles.selected) this.camera.pan(drive * dt * 390, 0);
    this.camera.pan(0, (has('arrowdown') - has('arrowup')) * dt * 390);
  }

  reset() {
    this.keys.clear();
    const prior = this.active;
    if (!prior) return;
    this.active = null;
    this.tools.cancel();
    this.canvas.classList.remove('panning');
    if (this.canvas.hasPointerCapture(prior.id)) this.canvas.releasePointerCapture(prior.id);
  }
}
