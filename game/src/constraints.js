import { angleDelta, clamp, cross, dot, rotate, unit } from './config.js';

export const JOINT_TYPES = {
  weld: { color: '#ffcf72', label: 'Weld', capacity: 114 },
  hinge: { color: '#f8a06b', label: 'Hinge', capacity: 147 },
  rope: { color: '#e9be89', label: 'Rope', capacity: 107 },
  spring: { color: '#9be7bf', label: 'Spring', capacity: 128 },
  slider: { color: '#a3dcff', label: 'Slider', capacity: 146 },
};

const AXIS_X = { x: 1, y: 0 };
const AXIS_Y = { x: 0, y: 1 };

export class ConstraintJoint {
  constructor(id, type, a, b, options = {}) {
    this.id = id;
    this.type = type;
    this.a = a;
    this.b = b;
    this.fixed = options.fixed ?? { x: b?.x ?? a.x, y: b?.y ?? a.y };
    this.localA = options.localA ?? a.localPoint(options.atA ?? this.fixed);
    this.localB = b ? options.localB ?? b.localPoint(options.atB ?? this.fixed) : null;
    const points = this.anchors();
    this.rest = options.rest ?? Math.hypot(points.b.x - points.a.x, points.b.y - points.a.y);
    this.angle = (b?.angle ?? 0) - a.angle;
    const axis = options.axis ?? AXIS_X;
    this.axis = rotate(axis.x, axis.y, -a.angle);
    this.travel = options.travel ?? [-65, 65];
    this.stiffness = options.stiffness ?? 18;
    this.damping = options.damping ?? 2.8;
    this.capacity = options.capacity ?? JOINT_TYPES[type].capacity;
    this.strength = options.strength ?? 1;
    this.collide = options.collide ?? true;
    this.motor = options.motor ?? null;
    this.stress = 0;
    this.load = 0;
    this.rows = [];
  }

  anchors() {
    return {
      a: this.a.worldPoint(this.localA),
      b: this.b ? this.b.worldPoint(this.localB) : this.fixed,
    };
  }

  setMotor(speed, torque) {
    if (this.type !== 'hinge') return;
    if ((this.motor?.speed ?? 0) !== speed) {
      this.a.wake();
      this.b?.wake();
    }
    this.motor = { speed, torque };
  }

  linear(axis, error, dt, min = -Infinity, max = Infinity, compliance = 0, speed = 0) {
    const angularA = cross(this.armA, axis);
    const angularB = cross(this.armB, axis);
    const a = this.a;
    const b = this.b;
    const inverse = a.activeMass + (b?.activeMass ?? 0) +
      angularA ** 2 * a.activeInertia + angularB ** 2 * (b?.activeInertia ?? 0);
    if (inverse <= 0) return;
    this.rows.push({
      axis, angularA, angularB, min, max, compliance,
      effective: 1 / (inverse + compliance),
      bias: clamp(error * .18 / dt, -260, 260) - speed,
      impulse: 0,
    });
  }

  angular(error, dt, min = -Infinity, max = Infinity, speed = 0) {
    const inverse = this.a.activeInertia + (this.b?.activeInertia ?? 0);
    if (inverse <= 0) return;
    this.rows.push({
      axis: null, angularA: 1, angularB: 1, min, max,
      compliance: 0,
      effective: 1 / inverse,
      bias: clamp(error * .18 / dt, -10, 10) - speed,
      impulse: 0,
    });
  }

  prepare(dt) {
    this.rows.length = 0;
    this.load = 0;
    const a = this.a;
    const b = this.b;
    if (!a.activeMass && !a.activeInertia && !b?.activeMass && !b?.activeInertia) return;
    const anchors = this.anchors();
    this.armA = { x: anchors.a.x - a.x, y: anchors.a.y - a.y };
    this.armB = b ? { x: anchors.b.x - b.x, y: anchors.b.y - b.y } : { x: 0, y: 0 };
    const delta = { x: anchors.b.x - anchors.a.x, y: anchors.b.y - anchors.a.y };
    const angle = angleDelta((b?.angle ?? 0) - a.angle - this.angle);
    const distance = Math.hypot(delta.x, delta.y);

    switch (this.type) {
      case 'rope': {
        const direction = unit(delta.x, delta.y);
        const error = distance - this.rest;
        const speed = dot({ x: (b?.vx ?? 0) - a.vx, y: (b?.vy ?? 0) - a.vy }, direction);
        if (error >= -.2 || error + speed * dt > 0) this.linear(direction, error, dt, -Infinity, 0);
        break;
      }
      case 'spring': {
        const direction = unit(delta.x, delta.y);
        const mass = 1 / Math.max(.02, a.invMass + (b?.invMass ?? 0));
        const stiffness = mass * this.stiffness ** 2;
        const damping = mass * this.damping * this.stiffness;
        const softness = 1 / (dt * (damping + dt * stiffness));
        const bias = (distance - this.rest) * dt * stiffness * softness;
        this.linear(direction, 0, dt, -Infinity, Infinity, softness, -bias);
        break;
      }
      case 'slider': {
        const axis = rotate(this.axis.x, this.axis.y, a.angle);
        const across = { x: -axis.y, y: axis.x };
        this.linear(across, dot(delta, across), dt);
        const along = dot(delta, axis);
        if (along < this.travel[0]) this.linear(axis, along - this.travel[0], dt, 0);
        if (along > this.travel[1]) this.linear(axis, along - this.travel[1], dt, -Infinity, 0);
        this.angular(angle, dt);
        break;
      }
      case 'hinge':
      case 'weld':
        this.linear(AXIS_X, delta.x, dt);
        this.linear(AXIS_Y, delta.y, dt);
        if (this.type === 'weld') this.angular(angle, dt);
        if (this.motor) {
          const limit = this.motor.torque * dt;
          this.angular(0, dt, -limit, limit, this.motor.speed);
        }
        break;
    }
  }

  solve() {
    const a = this.a;
    const b = this.b;
    for (const row of this.rows) {
      let speed = (b?.spin ?? 0) * row.angularB - a.spin * row.angularA;
      if (row.axis) {
        speed += ((b?.vx ?? 0) - a.vx) * row.axis.x;
        speed += ((b?.vy ?? 0) - a.vy) * row.axis.y;
      }
      const previous = row.impulse;
      const lambda = -(speed + row.bias + previous * row.compliance) * row.effective;
      row.impulse = clamp(previous + lambda, row.min, row.max);
      const applied = row.impulse - previous;
      if (row.axis) {
        a.vx -= row.axis.x * applied * a.activeMass;
        a.vy -= row.axis.y * applied * a.activeMass;
        if (b) {
          b.vx += row.axis.x * applied * b.activeMass;
          b.vy += row.axis.y * applied * b.activeMass;
        }
      }
      a.spin -= row.angularA * applied * a.activeInertia;
      if (b) b.spin += row.angularB * applied * b.activeInertia;
    }
  }

  finish() {
    this.load = this.rows.reduce((sum, row) => sum + Math.abs(row.impulse) * (row.axis ? 1 : .045), 0);
  }

  stretch() {
    const { a, b } = this.anchors();
    return Math.hypot(b.x - a.x, b.y - a.y) - this.rest;
  }
}

export class HandSpring {
  constructor(body, target) {
    this.body = body;
    this.start = body.localPoint(target);
    this.target = { ...target };
    body.wake();
  }

  move(x, y) {
    this.target.x = x;
    this.target.y = y;
    this.body.wake();
  }

  apply(dt) {
    if (this.body.removed) return;
    const { body, target } = this;
    const anchor = body.worldPoint(this.start);
    const rx = anchor.x - body.x;
    const ry = anchor.y - body.y;
    const vx = body.vx - body.spin * ry;
    const vy = body.vy + body.spin * rx;
    const driveX = clamp((target.x - anchor.x) * 54 - vx * 10, -4300, 4300);
    const driveY = clamp((target.y - anchor.y) * 54 - vy * 10, -4300, 4300);
    body.applyImpulse(driveX * dt * body.mass, driveY * dt * body.mass, rx, ry);
  }
}

export function drawJointGuide(ctx, joint, ratio, time) {
  const { a, b } = joint.anchors();
  const style = JOINT_TYPES[joint.type];
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  ctx.save();
  ctx.strokeStyle = ratio > .9 ? '#ff7350' : ratio > .55 ? '#ffd277' : style.color;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = ratio > .7 ? 2.7 : 1.6;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  if (joint.type === 'spring' && span > 5) {
    const axis = unit(b.x - a.x, b.y - a.y);
    for (let i = 1; i < 16; i++) {
      const t = i / 16;
      const bend = i % 2 ? -5 : 5;
      ctx.lineTo(a.x + (b.x - a.x) * t - axis.y * bend, a.y + (b.y - a.y) * t + axis.x * bend);
    }
  } else if (joint.type === 'rope') {
    const slack = clamp(-joint.stretch() * .8, 0, 44);
    ctx.quadraticCurveTo((a.x + b.x) * .5, (a.y + b.y) * .5 + slack, b.x, b.y);
  } else if (joint.type === 'slider') {
    const direction = rotate(joint.axis.x, joint.axis.y, joint.a.angle);
    ctx.moveTo(a.x + direction.x * joint.travel[0], a.y + direction.y * joint.travel[0]);
    ctx.lineTo(a.x + direction.x * joint.travel[1], a.y + direction.y * joint.travel[1]);
    ctx.moveTo(a.x, a.y);
  }
  if (joint.type !== 'rope') ctx.lineTo(b.x, b.y);
  if (joint.type === 'rope' && span > joint.rest * .98) {
    ctx.setLineDash([4, 2]);
    ctx.lineDashOffset = -time * 11;
  }
  ctx.stroke();
  ctx.setLineDash([]);
  for (const anchor of span < 5 ? [a] : [a, b]) {
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, joint.type === 'weld' ? 2.3 : 3.8, 0, Math.PI * 2);
    ctx.fill();
    if (joint.type === 'hinge' || joint.type === 'slider') {
      ctx.fillStyle = '#28323b';
      ctx.fillRect(anchor.x - 1, anchor.y - 1, 2, 2);
      ctx.fillStyle = ctx.strokeStyle;
    }
  }
  ctx.restore();
}
