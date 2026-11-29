import { clamp, rotate } from './config.js';

export const BLUEPRINTS = {
  rocket: {
    name: 'Rocket Car', w: 138, h: 39, wheel: 20,
    paint: '#ffc24f', outline: '#773630', motor: 24, torque: 41000, boost: 795,
    offsets: [-43, 46], suspension: 21, thrustAngle: -.145,
  },
  buggy: {
    name: 'Moon Buggy', w: 126, h: 36, wheel: 24,
    paint: '#bce7df', outline: '#274e65', motor: 17, torque: 48000, boost: 485,
    offsets: [-43, 42], suspension: 18, thrustAngle: -.10,
  },
};

export class VehicleWorkshop {
  constructor(world, effects, audio) {
    Object.assign(this, { world, effects, audio });
    this.vehicles = [];
    this.thrusters = [];
    this.selected = null;
  }

  build(kind, x, y, options = {}) {
    const bp = BLUEPRINTS[kind] ?? BLUEPRINTS.rocket;
    const angle = options.angle ?? 0;
    const vx = options.vx ?? 0;
    const vy = options.vy ?? 0;
    const chassis = this.world.addBody({
      x, y, angle, vx, vy, shape: 'polygon', w: bp.w, h: bp.h, label: bp.name,
      points: chassisOutline(bp.w, bp.h, kind), material: 'steel', massScale: .48,
      style: kind === 'buggy' ? 'buggy' : 'rocket', breakable: false,
    });
    const wheels = [];
    const axles = [];
    for (const offset of bp.offsets) {
      const anchor = chassis.worldPoint({ x: offset, y: bp.suspension });
      const wheel = this.world.addBody({
        ...anchor, shape: 'circle', radius: bp.wheel, angle, vx, vy,
        material: 'rubber', style: 'wheel', label: 'Drive wheel', breakable: false,
      });
      wheels.push(wheel);
      axles.push(this.world.addJoint('hinge', chassis, wheel, {
        fixed: anchor, collide: false, strength: 6,
      }));
    }
    const car = {
      bp, kind, chassis, wheels, axles, drive: 0, burn: 0,
      maxSpeed: 0, highest: y, airborne: 0, startX: x,
      thruster: this.mount(chassis, { x: -bp.w * .5 + 2, y: 4 }, bp.thrustAngle, bp.boost),
    };
    this.vehicles.push(car);
    this.selected = car;
    return car;
  }

  mount(body, local, angle = 0, acceleration = 570) {
    const thruster = { body, local, angle, acceleration, burn: 0, plume: 0, phase: 0, automatic: false };
    this.thrusters.push(thruster);
    return thruster;
  }

  toggleMounted(body, local, angle) {
    let mount = this.thrusters.find(thruster => thruster.body === body && thruster.automatic);
    if (mount) {
      mount.burn = mount.burn > 0 ? 0 : 4;
      return mount;
    }
    mount = this.mount(body, local, angle);
    mount.automatic = true;
    mount.burn = 4;
    return mount;
  }

  launch(car = this.selected, seconds = 2.3, motorOnly = false) {
    if (!car || car.chassis.removed) return false;
    car.drive = Math.max(seconds, car.drive);
    if (!motorOnly) {
      car.burn = Math.max(seconds, car.burn);
      car.thruster.burn = car.burn;
      this.audio?.play('launch', .6);
    }
    car.chassis.wake();
    return true;
  }

  driveInput(direction) {
    const car = this.selected;
    if (!car || car.chassis.removed) return;
    car.manual = direction;
  }

  tick(dt) {
    this.vehicles = this.vehicles.filter(car => !car.chassis.removed);
    this.thrusters = this.thrusters.filter(thruster => !thruster.body.removed);
    if (this.selected?.chassis.removed) this.selected = this.vehicles.at(-1) ?? null;
    for (const car of this.vehicles) {
      car.drive = Math.max(0, car.drive - dt);
      car.burn = Math.max(0, car.burn - dt);
      const direction = car.manual || (car.drive > 0 ? 1 : 0);
      car.axles = car.axles.filter(axle => this.world.joints.includes(axle));
      for (const axle of car.axles) {
        if (direction) axle.setMotor(car.bp.motor * direction, car.bp.torque);
        else axle.motor = null;
      }
      if (car.wheels.every(wheel => !wheel.touching)) car.airborne += dt;
      car.maxSpeed = Math.max(car.maxSpeed, this.speed(car));
      car.highest = Math.min(car.highest, car.chassis.y);
    }
    for (const thruster of this.thrusters) this.updateThruster(thruster, dt);
  }

  updateThruster(thruster, dt) {
    const { body, local } = thruster;
    thruster.burn = Math.max(0, thruster.burn - dt);
    const running = thruster.burn > 0;
    thruster.plume += ((running ? 1 : 0) - thruster.plume) * Math.min(1, dt * 19);
    if (!running) return;
    const direction = rotate(1, 0, body.angle + thruster.angle);
    const mount = body.worldPoint(local);
    const thrust = body.mass * thruster.acceleration;
    body.force(direction.x * thrust, direction.y * thrust, mount.x - body.x, mount.y - body.y);
    thruster.phase += dt;
    if (thruster.phase >= 1 / 48) {
      thruster.phase %= 1 / 48;
      this.effects.flame(mount.x, mount.y, body.angle + thruster.angle + Math.PI, 1, body.vx, body.vy);
    }
  }

  speed(car = this.selected) {
    return car ? Math.round(Math.hypot(car.chassis.vx, car.chassis.vy) * .133) : 0;
  }
}

function chassisOutline(w, h, kind) {
  return [
    { x: -w / 2, y: -h * .23 },
    { x: -w * .28, y: -h * .35 },
    { x: -w * .13, y: -h / 2 },
    { x: w * .19, y: -h / 2 },
    { x: w * .28, y: -h * .22 },
    { x: w / 2, y: kind === 'buggy' ? -h * .14 : h * .15 },
    { x: w * .44, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ];
}

export function drawVehicleDetail(ctx, body) {
  if (body.style === 'wheel') {
    ctx.fillStyle = '#242035';
    ctx.beginPath();
    ctx.arc(0, 0, body.radius * .60, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d9a764';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.rotate(.1);
    for (let i = 0; i < 5; i++) {
      ctx.rotate(Math.PI * .4);
      ctx.fillStyle = '#dfa85f';
      ctx.fillRect(-1.5, 3, 3, body.radius * .34);
    }
    ctx.fillStyle = '#ffebba';
    ctx.fillRect(-2, -2, 4, 4);
    return;
  }
  const bp = BLUEPRINTS[body.style];
  const w = body.w;
  ctx.fillStyle = bp.paint;
  ctx.fillRect(-w * .49, 0, w * .89, body.h * .45);
  ctx.fillStyle = '#fff1b3';
  ctx.fillRect(-w * .43, 2, w * .79, 3);
  ctx.fillStyle = bp.outline;
  ctx.fillRect(-w * .47, body.h * .32, w * .91, 3);
  ctx.fillStyle = '#20364e';
  ctx.beginPath();
  ctx.moveTo(-w * .19, -2);
  ctx.lineTo(-w * .11, -body.h * .39);
  ctx.lineTo(w * .15, -body.h * .39);
  ctx.lineTo(w * .24, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d3fcf3';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#362632';
  ctx.textAlign = 'center';
  ctx.font = '900 10px monospace';
  ctx.fillText(body.style === 'rocket' ? 'PIP 07' : 'LUNA 02', -w * .04, body.h * .30);
}

export function drawThruster(ctx, thruster, time) {
  const point = thruster.body.worldPoint(thruster.local);
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(thruster.body.angle + thruster.angle);
  const p = thruster.plume;
  if (p > .04) {
    const reach = (92 + Math.sin(time * 102 + thruster.body.id) * 15) * p;
    const gradient = ctx.createLinearGradient(-reach, 0, 3, 0);
    gradient.addColorStop(0, '#ff674600');
    gradient.addColorStop(.44, '#ff7952');
    gradient.addColorStop(.76, '#ffbf4d');
    gradient.addColorStop(1, '#fffad2');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(3, -7);
    ctx.quadraticCurveTo(-reach * .48, -14 * p, -reach, 2);
    ctx.quadraticCurveTo(-reach * .26, 17 * p, 3, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#425673';
  ctx.strokeStyle = '#f6bf69';
  ctx.lineWidth = 2;
  ctx.fillRect(-8, -7, 13, 14);
  ctx.strokeRect(-8, -7, 13, 14);
  ctx.restore();
}
