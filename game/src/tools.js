import { clamp, TAU, unit } from './config.js';
import { HandSpring, JOINT_TYPES } from './constraints.js';
import { describeMaterial, materialFor } from './materials.js';

export const TOOL_RACK = [
  { id: 'box', title: 'Spawn Box', label: 'Box', key: '1', tip: 'Click to place a block, or drag to size it.' },
  { id: 'circle', title: 'Spawn Circle', label: 'Circle', key: '2', tip: 'Click for a wheel-sized disk, or drag to set the radius.' },
  { id: 'plank', title: 'Spawn Plank', label: 'Plank', key: '3', tip: 'Drag to size and rotate a long beam.' },
  { id: 'weld', title: 'Weld', label: 'Weld', key: '4', tip: 'Pick two anchor points. Shift makes a slider joint.' },
  { id: 'hinge', title: 'Hinge', label: 'Hinge', key: '5', tip: 'Join two parts with a freely rotating pin.' },
  { id: 'rope', title: 'Rope', label: 'Rope', key: '6', tip: 'Connect two anchors with a cable that can go slack.' },
  { id: 'spring', title: 'Spring', label: 'Spring', key: '7', tip: 'Connect two anchors with an elastic spring.' },
  { id: 'thruster', title: 'Thruster', label: 'Thruster', key: '8', tip: 'Drag from a part to aim. Click its mount again to toggle.' },
  { id: 'bomb', title: 'Bomb', label: 'Bomb', key: '9', tip: 'Click a TNT crate to light it, or plant a charge anywhere.' },
  { id: 'erase', title: 'Eraser', label: 'Eraser', key: 'Q', tip: 'Remove a part and its attachments.' },
  { id: 'hand', title: 'Drag / Hand', label: 'Hand', key: 'W', tip: 'Hold and drag a part. Release to throw it.' },
  { id: 'pause', title: 'Pause Time', label: 'Pause', key: 'P', tip: 'Freeze or resume the physics. Space works, too.' },
  { id: 'slow', title: 'Slow-Mo', label: 'Slow-Mo', key: 'S', tip: 'Run the simulation at quarter speed.' },
  { id: 'magnet', title: 'Magnet', label: 'Magnet', key: 'E', tip: 'Place an attractor for steel. Hold Shift to repel.' },
];

const JOINTS = new Set(['weld', 'hinge', 'rope', 'spring']);
const STOCK = new Set(['box', 'circle', 'plank']);

export class WorkshopTools {
  constructor(lab, actions) {
    this.lab = lab;
    this.actions = actions;
    this.selected = 'hand';
    this.material = 'pine';
    this.gesture = null;
    this.anchor = null;
    this.pointer = null;
    this.grid = false;
    this.snap = false;
  }

  get active() {
    return TOOL_RACK.find(tool => tool.id === this.selected);
  }

  bind(lab) {
    this.cancel();
    this.lab = lab;
    this.pointer = null;
  }

  select(id) {
    if (id === 'pause' || id === 'slow') {
      this.actions[id]();
      return;
    }
    if (!TOOL_RACK.some(tool => tool.id === id)) return;
    this.cancel();
    this.selected = id;
    this.actions.changed(this.active.tip);
  }

  chooseMaterial(id) {
    this.material = id;
    if (!STOCK.has(this.selected)) this.select('box');
    this.actions.changed(describeMaterial(id));
  }

  point(p) {
    return this.snap && STOCK.has(this.selected)
      ? { x: Math.round(p.x / 16) * 16, y: Math.round(p.y / 16) * 16 }
      : { x: p.x, y: p.y };
  }

  update(p) {
    this.pointer = p;
    if (!p) return;
    const target = this.point(p);
    this.lab.world.hand?.move(target.x, target.y);
    if (this.gesture) this.gesture.end = target;
  }

  down(p) {
    this.update(p);
    const q = this.point(p);
    const { world, chaos, blasts } = this.lab;
    const id = this.selected;
    const hit = world.pick(q.x, q.y, { fixed: JOINTS.has(id), margin: 4, fragments: id === 'erase' });
    if (STOCK.has(id)) {
      this.gesture = { start: q, end: q, id };
    } else if (JOINTS.has(id)) {
      this.connect(hit, q, p.shiftKey);
    } else if (id === 'hand' && hit) {
      world.hand = new HandSpring(hit, q);
    } else if (id === 'thruster' && hit) {
      this.gesture = { start: q, end: q, hit, id };
    } else if (id === 'bomb') {
      if (!hit || !blasts.ignite(hit, .13)) blasts.charge(q.x, q.y, 159, 670, .06);
      this.lab.effects.sparks(q.x, q.y, 8);
      this.actions.run();
    } else if (id === 'magnet') {
      chaos.addMagnet(q.x, q.y, { repel: p.shiftKey });
      this.actions.changed(p.shiftKey ? 'Repulsor placed.' : 'Attractor placed.');
    } else if (id === 'erase' && hit) {
      world.removeBody(hit, 'erased');
      this.actions.changed('Part removed.');
    }
  }

  connect(hit, point, shift) {
    if (!hit && !this.anchor) {
      this.actions.changed('Pick a part to set the first anchor.');
      return;
    }
    if (!this.anchor || this.anchor.body.removed) {
      if (!hit) {
        this.anchor = null;
        return;
      }
      this.anchor = { body: hit, local: hit.localPoint(point) };
      this.actions.changed('First anchor set. Pick the second point.');
      return;
    }
    const first = this.anchor.body;
    if (hit === first || (first.fixed && (!hit || hit.fixed))) {
      this.actions.changed('Pick a different part with at least one movable body.');
      return;
    }
    const a = first.worldPoint(this.anchor.local);
    const type = this.selected === 'weld' && shift ? 'slider' : this.selected;
    const span = Math.hypot(point.x - a.x, point.y - a.y);
    const pin = type === 'hinge' || type === 'weld';
    const near = span < 38;
    const pivot = near && pin ? { x: (a.x + point.x) / 2, y: (a.y + point.y) / 2 } : point;
    const weldStock = Math.sqrt(first.material.breakStress * (hit?.material.breakStress ?? first.material.breakStress));
    const joint = this.lab.world.addJoint(type, first, hit, {
      fixed: pivot,
      atA: pin ? pivot : a,
      atB: pin ? pivot : point,
      axis: unit(point.x - a.x, point.y - a.y),
      collide: type !== 'weld' && type !== 'hinge',
      strength: type === 'weld' ? clamp(weldStock / 75, .55, 3.2) : 1,
    });
    this.lab.effects.sparks(pivot.x, pivot.y, 8, JOINT_TYPES[type].color);
    this.lab.audio?.play(type === 'spring' ? 'boing' : 'weld', .44);
    this.anchor = null;
    this.actions.changed(JOINT_TYPES[joint.type].label + ' set.');
  }

  stockSpec(gesture = null) {
    const start = gesture?.start ?? this.point(this.pointer);
    const end = gesture?.end ?? start;
    const id = gesture?.id ?? this.selected;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.hypot(dx, dy);
    const drag = distance > 9;
    if (id === 'circle') {
      return { ...start, shape: 'circle', radius: drag ? clamp(distance, 9, 63) : 21 };
    }
    if (id === 'plank') {
      return drag ? {
        x: start.x + dx * .5, y: start.y + dy * .5,
        w: clamp(distance, 20, 285), h: 15, angle: Math.atan2(dy, dx),
      } : { ...start, w: 123, h: 15 };
    }
    return drag ? {
      x: start.x + dx * .5, y: start.y + dy * .5,
      w: clamp(Math.abs(dx), 14, 150), h: clamp(Math.abs(dy), 14, 135),
    } : { ...start, w: 44, h: 38 };
  }

  up(p) {
    this.update(p);
    const { world, ledger, vehicles, audio } = this.lab;
    world.hand = null;
    const gesture = this.gesture;
    this.gesture = null;
    if (!gesture) return;
    if (STOCK.has(gesture.id)) {
      if (world.liveBodies >= 180) {
        this.actions.changed('The workbench is full. Erase a few parts.');
        return;
      }
      world.addBody({ ...this.stockSpec(gesture), material: this.material });
      ledger.register();
      audio?.play('place', .32);
      this.actions.changed(materialFor(this.material).name + ' placed.');
    } else if (!gesture.hit.removed) {
      const dx = gesture.end.x - gesture.start.x;
      const dy = gesture.end.y - gesture.start.y;
      const angle = Math.hypot(dx, dy) > 8 ? Math.atan2(dy, dx) : gesture.hit.angle;
      const local = gesture.hit.localPoint(gesture.start);
      const thruster = vehicles.toggleMounted(gesture.hit, local, angle - gesture.hit.angle);
      if (thruster.burn > 0) {
        audio?.play('launch', .45);
        this.actions.run();
      }
    }
  }

  cancel() {
    this.gesture = null;
    this.anchor = null;
    if (this.lab) this.lab.world.hand = null;
  }
}

export function drawCursorPreview(ctx, tools) {
  const point = tools.pointer;
  if (!point) return;
  const { x, y } = tools.point(point);
  const id = tools.selected;
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#fff3b7';
  ctx.fillStyle = '#fff3b7';
  if (STOCK.has(id)) {
    const stock = tools.stockSpec(tools.gesture);
    const material = materialFor(tools.material);
    ctx.translate(stock.x, stock.y);
    ctx.rotate(stock.angle ?? 0);
    ctx.beginPath();
    if (stock.shape === 'circle') ctx.arc(0, 0, stock.radius, 0, TAU);
    else ctx.rect(-stock.w / 2, -stock.h / 2, stock.w, stock.h);
    ctx.globalAlpha = .36;
    ctx.fillStyle = material.color;
    ctx.fill();
    ctx.globalAlpha = .95;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
  } else if (tools.anchor && !tools.anchor.body.removed) {
    const anchor = tools.anchor.body.worldPoint(tools.anchor.local);
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillRect(anchor.x - 3, anchor.y - 3, 6, 6);
  } else if (id === 'bomb' || id === 'magnet') {
    ctx.strokeStyle = id === 'bomb' ? '#ffae79' : '#80fff1';
    ctx.globalAlpha = .65;
    ctx.setLineDash([5, 8]);
    ctx.beginPath();
    ctx.arc(x, y, id === 'bomb' ? 150 : 190, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeRect(x - 7, y - 7, 14, 14);
  } else if (tools.gesture?.id === 'thruster') {
    const from = tools.gesture.start;
    const axis = unit(x - from.x, y - from.y);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(x, y);
    ctx.lineTo(x - axis.x * 12 + axis.y * 5, y - axis.y * 12 - axis.x * 5);
    ctx.moveTo(x, y);
    ctx.lineTo(x - axis.x * 12 - axis.y * 5, y - axis.y * 12 + axis.x * 5);
    ctx.stroke();
  } else {
    const body = tools.lab.world.pick(x, y, { fixed: JOINTS.has(id), margin: 3, fragments: id === 'erase' });
    if (body) {
      const b = body.bounds;
      ctx.strokeStyle = id === 'erase' ? '#ff6b6b' : '#fff5aa';
      ctx.setLineDash([3, 4]);
      ctx.strokeRect(b.minX - 4, b.minY - 4, b.maxX - b.minX + 8, b.maxY - b.minY + 8);
    }
  }
  ctx.restore();
}
