import { clamp, TAU, unit } from './config.js';

export class ChaosFields {
  constructor(world, effects, rng, audio) {
    Object.assign(this, { world, effects, rng, audio });
    this.water = null;
    this.magnets = [];
    this.wind = null;
    this.zero = null;
    this.fireworks = null;
    this.wet = new Map();
    this.ripples = [];
  }

  flood(bounds = {}) {
    this.water = {
      left: 102, right: 962, surface: 482, bottom: 630,
      target: 482, level: bounds.surface ?? 482, tide: 0, ...bounds,
    };
    this.water.target = this.water.surface;
    this.wet.clear();
    return this.water;
  }

  addMagnet(x, y, options = {}) {
    const magnet = { x, y, radius: 190, strength: 870, repel: false, life: Infinity, ...options };
    this.magnets.push(magnet);
    return magnet;
  }

  storm(x = 740, y = 384) {
    this.magnets = this.magnets.filter(magnet => !magnet.storm);
    return this.addMagnet(x, y, { radius: 298, strength: 1780, life: 13, storm: true });
  }

  setWind(direction = 1) {
    this.wind = { direction, strength: 425, left: 7, phase: this.rng.range(0, TAU) };
  }

  setZero(x, y, radius = 112) {
    this.zero = { x, y, radius, left: 15 };
  }

  setFireworks(seconds = 12, x = 670, y = 253) {
    this.fireworks = { left: seconds, next: .035, x, y };
  }

  surfaceAt(x, time = this.world.time) {
    return this.water.level + Math.sin(x / 33 + time * 2.8) * 3 + Math.sin(x / 81 - time * 4.7) * 2.5;
  }

  applyWater(body, dt) {
    const water = this.water;
    if (body.bounds.maxX < water.left || body.bounds.minX > water.right || body.bounds.minY >= water.bottom) {
      this.wet.delete(body.id);
      return;
    }
    const next = this.surfaceAt(body.x);
    const height = Math.max(6, body.bounds.maxY - body.bounds.minY);
    const depth = clamp((body.bounds.maxY - next) / height, 0, 1);
    const width = Math.max(1, body.bounds.maxX - body.bounds.minX);
    const inside = Math.max(0, Math.min(water.right, body.bounds.maxX) - Math.max(water.left, body.bounds.minX)) / width;
    const submerged = depth * inside;
    const previous = this.wet.get(body.id) ?? 0;
    if ((previous < .13 && submerged >= .13) && body.vy > 45) {
      const strength = clamp(body.vy / 240, .2, 2);
      this.effects.splash(body.x, next, strength);
      this.ripples.push({ x: body.x, strength, age: 0 });
      this.audio?.play('splash', .45);
    }
    if (submerged <= 0) {
      this.wet.delete(body.id);
      return;
    }
    this.wet.set(body.id, submerged);
    const gravity = this.world.gravity;
    const buoyancy = gravity * body.mass * submerged * (1.20 / body.material.density);
    const flow = Math.sin(this.world.time * 1.9 + body.y / 40) * 78;
    const lateral = (flow - body.vx * 2.8) * body.mass * submerged;
    body.force(lateral, -buoyancy - body.vy * 3.3 * body.mass * submerged);
    body.spin /= 1 + dt * submerged * 3.5;
  }

  applyMagnet(body, magnet) {
    if (!body.material.magnetic) return;
    const dx = magnet.x - body.x;
    const dy = magnet.y - body.y;
    const distance = Math.hypot(dx, dy);
    if (distance > magnet.radius) return;
    const radial = unit(dx, dy);
    const pull = magnet.strength * (1 - distance / magnet.radius) * body.mass;
    const sign = magnet.repel ? -1 : 1;
    const drag = magnet.repel ? .16 : .95;
    body.force(sign * radial.x * pull - body.vx * body.mass * drag,
      sign * radial.y * pull - body.vy * body.mass * drag, body.h * .13, 0);
  }

  firework(x, y) {
    const colors = this.rng.pick([
      ['#ffeea0', '#f9be61', '#ff775e'],
      ['#f4dcff', '#fa8efd', '#ab81ff'],
      ['#b8ffee', '#42ebe8', '#66a1ff'],
    ]);
    this.effects.waves.push({ x, y, age: 0, life: .56, radius: 95, color: colors[1] });
    for (let spoke = 0; spoke < 57; spoke++) {
      const angle = spoke * TAU / 57;
      const speed = this.rng.range(108, 225);
      this.effects.emit(x, y, {
        kind: 'firework', vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        gravity: 83, drag: .55, color: this.rng.pick(colors),
        life: this.rng.range(.62, 1.27), size: this.rng.range(1.8, 3.1),
      });
    }
    this.audio?.play('firework', .38);
  }

  tick(dt) {
    this.magnets = this.magnets.filter(magnet => (magnet.life -= dt) > 0);
    if (this.water) {
      this.water.level += (this.water.target - this.water.level) * Math.min(1, dt * 3);
      for (const ripple of this.ripples) ripple.age += dt;
      this.ripples = this.ripples.filter(ripple => ripple.age < .8);
      for (const id of this.wet.keys()) {
        if (!this.world.bodies.some(body => body.id === id && !body.removed)) this.wet.delete(id);
      }
    }
    if (this.wind && (this.wind.left -= dt) <= 0) this.wind = null;
    if (this.zero && (this.zero.left -= dt) <= 0) this.zero = null;
    if (this.fireworks) {
      const fire = this.fireworks;
      fire.left -= dt;
      fire.next -= dt;
      if (fire.next <= 0 && fire.left > 0) {
        this.firework(fire.x + this.rng.range(-136, 136), fire.y + this.rng.range(-72, 39));
        fire.next = this.rng.range(.24, .54);
      }
      if (fire.left <= 0) this.fireworks = null;
    }
    for (const body of this.world.bodies) {
      if (body.fixed || body.removed) continue;
      if (this.water) this.applyWater(body, dt);
      for (const magnet of this.magnets) this.applyMagnet(body, magnet);
      if (this.zero && Math.hypot(this.zero.x - body.x, this.zero.y - body.y) < this.zero.radius) {
        body.force(Math.sin(this.world.time * 2 + body.y * .03) * 145 * body.mass, -this.world.gravity * 1.25 * body.mass);
      }
      if (this.wind) {
        const gust = (1 + Math.sin(this.world.time * 5 + this.wind.phase + body.y * .01)) * .5;
        body.force(this.wind.direction * body.mass * this.wind.strength * gust, 0);
      }
    }
  }
}

export function drawWater(ctx, fields, foreground) {
  const water = fields.water;
  if (!water) return;
  const { left, right, bottom } = water;
  const grad = ctx.createLinearGradient(0, water.level, 0, bottom);
  grad.addColorStop(0, foreground ? '#2fe4ef42' : '#217fac99');
  grad.addColorStop(1, foreground ? '#184bab7a' : '#182e8973');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(left, fields.surfaceAt(left));
  for (let x = left + 5; x < right; x += 5) ctx.lineTo(x, fields.surfaceAt(x));
  ctx.lineTo(right, fields.surfaceAt(right));
  ctx.lineTo(right, bottom);
  ctx.lineTo(left, bottom);
  ctx.fill();
  if (!foreground) return;
  ctx.save();
  ctx.strokeStyle = '#8ff5f1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = left; x <= right; x += 5) ctx.lineTo(x, fields.surfaceAt(x));
  ctx.lineTo(right, fields.surfaceAt(right));
  ctx.stroke();
  for (let band = 1; band < 7; band++) {
    ctx.strokeStyle = band % 2 ? '#46d4ff33' : '#a8f8fc30';
    ctx.lineWidth = band % 2 ? 2 : 1;
    for (let x = left + 13 + band * 7; x < right - 45; x += 51 + band * 11) {
      const y = water.level + band * 15 + Math.sin(x + fields.world.time * 3) * 4;
      if (y > bottom - 5) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(Math.min(right - 8, x + 20 + band * 2), y + 1);
      ctx.stroke();
    }
  }
  for (const ripple of fields.ripples) {
    ctx.globalAlpha = 1 - ripple.age / .8;
    ctx.strokeStyle = '#c5ffff';
    ctx.beginPath();
    ctx.ellipse(ripple.x, fields.surfaceAt(ripple.x), 4 + ripple.age * 90 * ripple.strength, 2 + ripple.age * 9, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawFieldLines(ctx, fields, time) {
  ctx.save();
  for (const m of fields.magnets) {
    const ink = m.repel ? '#ff7ac5' : '#6affeb';
    ctx.strokeStyle = ink;
    const rings = m.storm ? 4 : 3;
    for (let ring = 1; ring <= rings; ring++) {
      const rad = m.radius * ring / rings;
      ctx.lineWidth = ring === rings ? 1.2 : 1;
      ctx.globalAlpha = ring === rings ? .44 : .20;
      ctx.setLineDash(ring === rings ? [8, 7] : [2, 6]);
      ctx.lineDashOffset = time * (m.repel ? 19 : -19);
      ctx.beginPath();
      ctx.arc(m.x, m.y, rad, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.lineWidth = 3;
    ctx.strokeRect(m.x - 12, m.y - 12, 24, 24);
    ctx.beginPath();
    ctx.moveTo(m.x - 5, m.y);
    ctx.lineTo(m.x + 5, m.y);
    if (!m.repel) {
      ctx.moveTo(m.x, m.y - 5);
      ctx.lineTo(m.x, m.y + 5);
    }
    ctx.stroke();
  }
  if (fields.zero) {
    const { x, y, radius } = fields.zero;
    ctx.strokeStyle = '#d9b1ff';
    ctx.globalAlpha = .58;
    ctx.setLineDash([5, 9]);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();
  }
  if (fields.wind) {
    ctx.strokeStyle = '#cbffed';
    ctx.globalAlpha = .35;
    for (let i = 0; i < 12; i++) {
      const x = (90 + i * 143 + time * fields.wind.direction * 185) % 980;
      const y = 245 + i * 109 % 353;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + fields.wind.direction * (25 + i % 4 * 9), y);
      ctx.stroke();
    }
  }
  ctx.restore();
}
