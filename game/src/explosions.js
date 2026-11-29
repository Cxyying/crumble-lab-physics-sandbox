import { clamp, TAU, unit } from './config.js';

export class ParticleField {
  constructor(rng) {
    this.rng = rng;
    this.particles = [];
    this.waves = [];
  }

  emit(x, y, options) {
    if (this.particles.length > 950) this.particles.shift();
    this.particles.push({ x, y, age: 0, vx: 0, vy: 0, spin: 0, angle: 0, gravity: 0, drag: 0, ...options });
  }

  fan(x, y, count, recipe) {
    for (let i = 0; i < count; i++) {
      const angle = this.rng.range(recipe.start ?? 0, recipe.end ?? TAU);
      const speed = this.rng.range(...recipe.speed);
      this.emit(x, y, {
        kind: recipe.kind,
        vx: Math.cos(angle) * speed + (recipe.vx ?? 0),
        vy: Math.sin(angle) * speed + (recipe.vy ?? 0),
        life: this.rng.range(...recipe.life),
        size: this.rng.range(...recipe.size),
        color: this.rng.pick(recipe.colors),
        gravity: recipe.gravity ?? 0,
        drag: recipe.drag ?? 0,
        spin: this.rng.range(-9, 9),
        angle,
      });
    }
  }

  sparks(x, y, count = 14, color = '#ffd375') {
    this.fan(x, y, count, {
      kind: 'spark', speed: [80, 520], life: [.28, .87], size: [1.6, 3.7],
      colors: [color, '#fff5cb', '#ff8c52'], gravity: 265, drag: .65,
    });
  }

  dust(x, y, count = 12) {
    this.fan(x, y, count, {
      kind: 'smoke', speed: [22, 100], life: [.3, .8], size: [5, 17],
      colors: ['#8c7375', '#b09186', '#cead94'], gravity: -58, drag: 2,
    });
  }

  fragments(body) {
    this.fan(body.x, body.y, 11, {
      kind: 'shard', speed: [60, 280], life: [.43, 1.3], size: [3, 12],
      colors: [body.material.color, body.material.light, '#ff8b60'],
      vx: body.vx * .55, vy: body.vy * .55, gravity: 440, drag: .19,
    });
  }

  flame(x, y, angle, intensity, vx = 0, vy = 0) {
    this.fan(x, y, 3, {
      kind: 'flame', speed: [105 * intensity, 295 * intensity],
      start: angle - .22, end: angle + .22, vx: vx * .25, vy: vy * .25,
      life: [.13, .36], size: [5, 16],
      colors: ['#fff6bd', '#ffc450', '#ff7146', '#ff9350'], drag: 1.1,
    });
  }

  splash(x, y, strength) {
    this.fan(x, y, Math.ceil(5 + strength * 9), {
      kind: 'drop', speed: [45, 190 + strength * 100], life: [.24, .65], size: [2, 5],
      colors: ['#82fbf5', '#39d2f2', '#c2f7f4'], start: -2.9, end: -.23,
      gravity: 590, drag: .35,
    });
  }

  burst(x, y, radius) {
    this.waves.push({ x, y, radius, age: 0, life: .69, color: '#ffd18a' });
    this.fan(x, y, 34, {
      kind: 'fire', speed: [32, 252], life: [.28, .65], size: [11, 31],
      colors: ['#ff663d', '#ff9c46', '#ffc456', '#ffe8a2'], gravity: -120, drag: 2.2,
    });
    this.fan(x, y, 29, {
      kind: 'smoke', speed: [42, 206], life: [.6, 1.33], size: [9, 28],
      colors: ['#4b374d', '#72505b', '#8a5a62', '#2c2a40'], gravity: -130, drag: 1.7,
    });
    this.sparks(x, y, 45);
  }

  tick(dt) {
    for (const p of this.particles) {
      p.age += dt;
      p.vx /= 1 + p.drag * dt;
      p.vy = (p.vy + p.gravity * dt) / (1 + p.drag * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }
    this.particles = this.particles.filter(p => p.age < p.life);
    for (const wave of this.waves) wave.age += dt;
    this.waves = this.waves.filter(wave => wave.age < wave.life);
  }
}

export class CollapseLedger {
  constructor(world) {
    this.world = world;
    this.baseline = new Map();
    this.broken = new Set();
    this.moved = new Set();
    this.blasts = 0;
    this.lastGrade = null;
  }

  register() {
    for (const body of this.world.bodies) {
      if (body.counts && !body.removed && !this.baseline.has(body.id)) {
        this.baseline.set(body.id, { x: body.x, y: body.y, angle: body.angle });
      }
    }
  }

  tick(events) {
    for (const body of this.world.bodies) {
      const start = this.baseline.get(body.id);
      if (!start || body.removed) continue;
      if (Math.hypot(body.x - start.x, body.y - start.y) >= 47 || Math.abs(body.angle - start.angle) > .7) {
        this.moved.add(body.id);
      }
    }
    for (const event of events) {
      if (event.type !== 'body' || !this.baseline.has(event.body.id)) continue;
      if (event.reason === 'erased') {
        this.baseline.delete(event.body.id);
        this.moved.delete(event.body.id);
      } else {
        this.broken.add(event.body.id);
      }
    }
  }

  get score() {
    const survivors = [...this.moved].filter(id => !this.broken.has(id)).length;
    return this.broken.size * 130 + survivors * 45 + this.blasts * 60;
  }

  grade() {
    const broken = this.broken.size;
    const displaced = new Set([...this.moved, ...this.broken]).size;
    const footprint = displaced / Math.max(1, this.baseline.size);
    const letter = broken >= 15 && footprint >= .73 ? 'S'
      : broken >= 4 && footprint >= .2 ? 'A'
      : broken >= 2 || displaced >= 4 ? 'B' : 'C';
    const notes = {
      S: 'Perfectly engineered chaos!',
      A: 'That is one tidy chain reaction.',
      B: 'Good start. Hit the load-bearing parts.',
      C: 'Give it a little more gravity.',
    };
    this.lastGrade = { letter, note: notes[letter], score: this.score, broken, displaced };
    return this.lastGrade;
  }
}

export class BlastDirector {
  constructor(world, rng, effects, stress, ledger, audio) {
    Object.assign(this, { world, rng, effects, stress, ledger, audio });
    this.shake = 0;
    this.queue = [];
  }

  ignite(body, seconds) {
    if (!body.material.explosive || body.removed) return false;
    const delay = clamp(seconds, .025, 3);
    body.fuse = Math.min(body.fuse ?? Infinity, delay);
    body.wake();
    return true;
  }

  igniteAll() {
    let count = 0;
    for (const body of this.world.bodies) {
      if (this.ignite(body, .16 + count * .17)) count++;
    }
    return count;
  }

  charge(x, y, radius = 167, power = 700, delay = 0) {
    this.queue.push({ x, y, radius, power, delay });
  }

  detonate(x, y, radius, power, source = null) {
    this.ledger.blasts++;
    this.effects.burst(x, y, radius);
    this.audio?.play('explosion', radius / 185);
    this.shake = Math.min(1.35, this.shake + radius / 180);
    if (source) this.world.removeBody(source, 'exploded');
    for (const body of this.world.nearby(x, y, radius)) {
      const dx = body.x - x;
      const dy = body.y - y;
      const distance = Math.hypot(dx, dy);
      const offset = this.rng.range(-.18, .18);
      const direction = unit(dx + offset * 38, dy - 17);
      const powerAt = Math.max(0, 1 - distance / (radius + Math.min(50, body.w / 2))) ** 1.6;
      if (powerAt <= 0) continue;
      const iron = Math.sqrt(Math.max(1, body.mass));
      const kick = power * powerAt * body.mass / Math.sqrt(iron);
      body.applyImpulse(direction.x * kick, (direction.y - .15) * kick, body.w * offset, -body.h * offset);
      if (body.material.explosive) this.ignite(body, .09 + distance / 660 + this.rng.range(.02, .14));
      else this.stress.nudge(body, power * powerAt * .21 / Math.sqrt(iron));
    }
  }

  tick(dt) {
    this.shake *= Math.exp(-dt * 4.8);
    const waiting = [];
    for (const charge of this.queue) {
      charge.delay -= dt;
      if (charge.delay <= 0) this.detonate(charge.x, charge.y, charge.radius, charge.power);
      else waiting.push(charge);
    }
    this.queue = waiting;
    for (const body of this.world.bodies) {
      if (body.fuse === null || body.removed) continue;
      body.fuse -= dt;
      if (body.fuse <= 0) {
        this.detonate(body.x, body.y, 153, 620, body);
      } else if (this.rng.next() < .22) {
        this.effects.sparks(body.x, body.y - body.h / 2, 2, '#ffd877');
      }
    }
  }
}
