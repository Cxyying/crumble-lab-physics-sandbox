import { CELL, GRAVITY, SOLVER_PASSES, clamp, cross, rotate, sq } from './config.js';
import { containsBody, detectContact, finishContact, prepareContact, solveContact } from './collisions.js';
import { ConstraintJoint } from './constraints.js';
import { bodyMass, materialFor } from './materials.js';

export class RigidBody {
  constructor(id, options) {
    this.id = id;
    this.shape = options.shape ?? 'box';
    this.x = options.x;
    this.y = options.y;
    this.angle = options.angle ?? 0;
    this.vx = options.vx ?? 0;
    this.vy = options.vy ?? 0;
    this.spin = options.spin ?? 0;
    this.radius = options.radius ?? 18;
    this.w = this.shape === 'circle' ? this.radius * 2 : options.w ?? 40;
    this.h = this.shape === 'circle' ? this.radius * 2 : options.h ?? 40;
    this.materialId = options.material ?? 'pine';
    this.material = materialFor(this.materialId);
    this.fixed = options.fixed ?? false;
    this.breakable = options.breakable ?? !this.fixed;
    this.counts = options.counts ?? !this.fixed;
    this.fragment = options.fragment ?? false;
    this.label = options.label ?? '';
    this.style = options.style ?? 'part';
    this.group = options.group ?? '';
    this.frame = options.frame ?? '';
    this.origin = { x: this.x, y: this.y };
    this.stress = 0;
    this.peak = 0;
    this.sleeping = false;
    this.quietTime = 0;
    this.removed = false;
    this.touching = false;
    this.supported = false;
    this.gravityScale = options.gravityScale ?? 1;
    this.fx = 0;
    this.fy = 0;
    this.torque = 0;
    this.fuse = null;
    this.localVertices = this.shape === 'polygon' ? options.points : this.defaultOutline();
    const properties = this.massProperties(options.massScale);
    this.area = properties.area;
    this.mass = properties.mass;
    this.invMass = this.fixed ? 0 : 1 / this.mass;
    this.invInertia = this.fixed ? 0 : 1 / properties.inertia;
    this.vertices = [];
    this.bounds = {};
    this.updateShape();
  }

  get activeMass() {
    return this.sleeping ? 0 : this.invMass;
  }

  get activeInertia() {
    return this.sleeping ? 0 : this.invInertia;
  }

  defaultOutline() {
    return [
      { x: -this.w / 2, y: -this.h / 2 },
      { x: this.w / 2, y: -this.h / 2 },
      { x: this.w / 2, y: this.h / 2 },
      { x: -this.w / 2, y: this.h / 2 },
    ];
  }

  massProperties(scale) {
    if (this.shape === 'circle') {
      const area = Math.PI * this.radius ** 2;
      const mass = bodyMass(this.material, area, scale);
      return { area, mass, inertia: mass * this.radius ** 2 / 2 };
    }
    let area = 0;
    let moment = 0;
    for (let i = 0; i < this.localVertices.length; i++) {
      const a = this.localVertices[i];
      const b = this.localVertices[(i + 1) % this.localVertices.length];
      const wedge = cross(a, b);
      area += wedge / 2;
      moment += wedge * (a.x ** 2 + a.y ** 2 + a.x * b.x + a.y * b.y + b.x ** 2 + b.y ** 2);
    }
    const mass = bodyMass(this.material, Math.abs(area), scale);
    const inertia = mass * Math.abs(moment / (12 * area));
    return { area: Math.abs(area), mass, inertia: Math.max(.1, inertia) };
  }

  worldPoint(local) {
    const p = rotate(local.x, local.y, this.angle);
    return { x: this.x + p.x, y: this.y + p.y };
  }

  localPoint(world) {
    return rotate(world.x - this.x, world.y - this.y, -this.angle);
  }

  updateShape() {
    if (this.shape === 'circle') {
      const r = this.radius;
      Object.assign(this.bounds, { minX: this.x - r, maxX: this.x + r, minY: this.y - r, maxY: this.y + r });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    for (let i = 0; i < this.localVertices.length; i++) {
      const p = this.localVertices[i];
      const target = this.vertices[i] ?? (this.vertices[i] = {});
      target.x = this.x + c * p.x - s * p.y;
      target.y = this.y + s * p.x + c * p.y;
      minX = Math.min(minX, target.x);
      minY = Math.min(minY, target.y);
      maxX = Math.max(maxX, target.x);
      maxY = Math.max(maxY, target.y);
    }
    Object.assign(this.bounds, { minX, minY, maxX, maxY });
  }

  wake() {
    this.sleeping = false;
    this.quietTime = 0;
  }

  force(fx, fy, rx = 0, ry = 0) {
    if (this.fixed) return;
    if (this.sleeping && sq(fx, fy) > 90 ** 2 * this.mass ** 2) this.wake();
    this.fx += fx;
    this.fy += fy;
    this.torque += rx * fy - ry * fx;
  }

  applyImpulse(ix, iy, rx = 0, ry = 0, wake = true) {
    if (this.fixed) return;
    if (wake) this.wake();
    this.vx += ix * this.activeMass;
    this.vy += iy * this.activeMass;
    this.spin += (rx * iy - ry * ix) * this.activeInertia;
  }

  updateVelocity(dt, gravity) {
    if (!this.fixed && !this.sleeping) {
      const damping = 1 / (1 + dt * .084);
      this.vx = clamp((this.vx + this.fx * this.invMass * dt) * damping, -1800, 1800);
      this.vy = clamp((this.vy + (gravity * this.gravityScale + this.fy * this.invMass) * dt) * damping, -1800, 1800);
      this.spin = clamp((this.spin + this.torque * this.invInertia * dt) / (1 + dt * .25), -24, 24);
    }
    this.fx = 0;
    this.fy = 0;
    this.torque = 0;
  }

  advance(dt) {
    if (this.fixed || this.sleeping) return;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.spin * dt;
    this.updateShape();
  }

  updateSleep(dt, held) {
    if (this.fixed) return;
    if (this.sleeping) {
      if (!this.supported || held) this.wake();
      return;
    }
    const still = sq(this.vx, this.vy) < 70 && Math.abs(this.spin) < .14;
    if (still && this.supported && !held && this.fuse === null) this.quietTime += dt;
    else this.quietTime = 0;
    if (this.quietTime > 1.05) {
      this.sleeping = true;
      this.vx = 0;
      this.vy = 0;
      this.spin = 0;
    }
  }
}

export class BroadphaseGrid {
  constructor(cellSize = CELL) {
    this.size = cellSize;
    this.cells = new Map();
  }

  populate(bodies) {
    this.cells.clear();
    for (const body of bodies) {
      const { minX, minY, maxX, maxY } = body.bounds;
      for (let cy = Math.floor(minY / this.size); cy <= Math.floor(maxY / this.size); cy++) {
        for (let cx = Math.floor(minX / this.size); cx <= Math.floor(maxX / this.size); cx++) {
          const key = (cy + 2048) * 8192 + cx;
          let cell = this.cells.get(key);
          if (!cell) {
            cell = [];
            this.cells.set(key, cell);
          }
          cell.push(body);
        }
      }
    }
  }

  *pairs(blocked) {
    const visited = new Set();
    for (const cell of this.cells.values()) {
      for (let i = 0; i < cell.length; i++) {
        const a = cell[i];
        for (let j = i + 1; j < cell.length; j++) {
          const b = cell[j];
          if (a.fixed && b.fixed) continue;
          if (a.frame && a.frame === b.frame) continue;
          const key = pairKey(a, b);
          if (visited.has(key) || blocked.has(key)) continue;
          visited.add(key);
          yield [a, b];
        }
      }
    }
  }
}

function pairKey(a, b) {
  return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
}

export class RigidCore {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.contacts = [];
    this.nextBody = 1;
    this.nextJoint = 1;
    this.time = 0;
    this.gravity = GRAVITY;
    this.grid = new BroadphaseGrid();
    this.disabledPairs = new Map();
    this.hand = null;
    this.events = [];
    this.liveBodies = 0;
    this.bounds = { minX: -650, maxX: 1900, minY: -1200, maxY: 1420 };
  }

  addBody(options) {
    const body = new RigidBody(this.nextBody++, options);
    this.bodies.push(body);
    if (!body.fixed) this.liveBodies++;
    return body;
  }

  addJoint(type, a, b, options = {}) {
    const joint = new ConstraintJoint(this.nextJoint++, type, a, b, options);
    this.joints.push(joint);
    if (!joint.collide && b) {
      const key = pairKey(a, b);
      this.disabledPairs.set(key, (this.disabledPairs.get(key) ?? 0) + 1);
    }
    a.wake();
    b?.wake();
    return joint;
  }

  removeJoint(joint, reason = 'removed') {
    const at = this.joints.indexOf(joint);
    if (at < 0) return false;
    this.joints.splice(at, 1);
    if (!joint.collide && joint.b) {
      const key = pairKey(joint.a, joint.b);
      const count = this.disabledPairs.get(key) ?? 0;
      if (count <= 1) this.disabledPairs.delete(key);
      else this.disabledPairs.set(key, count - 1);
    }
    joint.a.wake();
    joint.b?.wake();
    if (reason === 'fracture') this.events.push({ type: 'joint', joint, ...joint.anchors().a });
    return true;
  }

  removeBody(body, reason = 'removed') {
    if (body.removed) return false;
    body.removed = true;
    if (!body.fixed) this.liveBodies--;
    for (const joint of this.joints.slice()) {
      if (joint.a === body || joint.b === body) this.removeJoint(joint);
    }
    if (this.hand?.body === body) this.hand = null;
    this.events.push({ type: 'body', body, reason, x: body.x, y: body.y });
    return true;
  }

  pick(x, y, options = {}) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const body = this.bodies[i];
      if (body.removed || (body.fixed && !options.fixed) || (body.fragment && !options.fragments)) continue;
      if (containsBody(body, x, y, options.margin ?? 0)) return body;
    }
    return null;
  }

  nearby(x, y, radius) {
    return this.bodies.filter(body => {
      if (body.fixed || body.removed) return false;
      const box = body.bounds;
      const nx = clamp(x, box.minX, box.maxX);
      const ny = clamp(y, box.minY, box.maxY);
      return sq(x - nx, y - ny) <= radius * radius;
    });
  }

  collectContacts() {
    this.contacts.length = 0;
    this.grid.populate(this.bodies);
    for (const [a, b] of this.grid.pairs(this.disabledPairs)) {
      const contact = detectContact(a, b);
      if (!contact) continue;
      a.touching = true;
      b.touching = true;
      if (contact.normal.y > .36) a.supported = true;
      if (contact.normal.y < -.36) b.supported = true;
      const approach = (a.vx - b.vx) * contact.normal.x + (a.vy - b.vy) * contact.normal.y;
      if (approach > 23 || contact.depth > 3) {
        if (a.sleeping) a.wake();
        if (b.sleeping) b.wake();
      }
      if (a.activeMass || b.activeMass) this.contacts.push(contact);
    }
  }

  prepareJoints(dt) {
    for (const joint of this.joints) {
      const { a, b } = joint;
      if (b && Math.hypot(a.vx - b.vx, a.vy - b.vy) > 20) {
        if (a.sleeping) a.wake();
        if (b.sleeping) b.wake();
      }
      joint.prepare(dt);
    }
  }

  step(dt) {
    this.time += dt;
    this.bodies = this.bodies.filter(body => !body.removed);
    this.hand?.apply(dt);
    for (const body of this.bodies) {
      body.touching = false;
      body.supported = false;
      body.updateVelocity(dt, this.gravity);
      body.advance(dt);
      if (body.fixed) continue;
      const { x, y } = body;
      const { minX, maxX, minY, maxY } = this.bounds;
      if (x < minX || x > maxX || y < minY || y > maxY) this.removeBody(body, 'lost');
    }
    this.bodies = this.bodies.filter(body => !body.removed);
    this.collectContacts();
    this.prepareJoints(dt);
    for (const contact of this.contacts) prepareContact(contact);
    for (let pass = 0; pass < SOLVER_PASSES; pass++) {
      for (const joint of this.joints) joint.solve();
      for (const contact of this.contacts) solveContact(contact);
    }
    const linked = new Set();
    for (const joint of this.joints) {
      joint.finish();
      linked.add(joint.a);
      if (joint.b) linked.add(joint.b);
    }
    for (const contact of this.contacts) finishContact(contact);
    for (const body of this.bodies) {
      if (!body.fixed && !body.sleeping) body.updateShape();
      body.updateSleep(dt, linked.has(body) || this.hand?.body === body);
    }
  }

  drainEvents() {
    return this.events.splice(0);
  }
}
