import { clamp, mix } from './config.js';

const BANDS = [
  { at: 0, color: [98, 235, 152] },
  { at: .5, color: [255, 218, 111] },
  { at: .79, color: [255, 143, 69] },
  { at: .9, color: [255, 85, 60] },
  { at: 1, color: [255, 55, 49] },
];

export function stressColor(ratio, alpha = 1) {
  const value = clamp(ratio, 0, 1);
  let upper = 1;
  while (BANDS[upper].at < value) upper++;
  const low = BANDS[upper - 1];
  const high = BANDS[upper];
  const t = (value - low.at) / (high.at - low.at);
  const [r, g, b] = low.color.map((channel, i) => Math.round(mix(channel, high.color[i], t)));
  return `rgba(${r},${g},${b},${alpha})`;
}

export class StressVision {
  constructor(world, effects) {
    this.world = world;
    this.effects = effects;
    this.visible = true;
    this.peak = 0;
    this.peakPart = '';
    this.current = 0;
    this.brokenJoints = 0;
    this.armed = true;
    this.loads = new Map();
    this.hitAudioAt = 0;
  }

  bodyRatio(body) {
    return body.stress / body.material.breakStress;
  }

  jointRatio(joint) {
    return joint.stress / (joint.capacity * joint.strength);
  }

  nudge(body, value) {
    if (body.fixed || !body.breakable || body.removed) return;
    this.loads.set(body, (this.loads.get(body) ?? 0) + value);
  }

  scanContacts(audio, dt) {
    let hardest;
    for (const contact of this.world.contacts) {
      const { a, b, impulse, impactSpeed } = contact;
      if (impulse < .12) continue;
      const impact = impactSpeed > 42;
      for (const body of [a, b]) {
        const load = impulse / Math.max(.7, Math.sqrt(body.mass));
        this.nudge(body, impact ? load * .27 : load * dt * 1.7);
      }
      if (impact && (!hardest || impulse > hardest.impulse)) hardest = contact;
    }
    if (hardest && this.world.time > this.hitAudioAt) {
      this.hitAudioAt = this.world.time + .09;
      audio?.play('thud', clamp(hardest.impulse / 180, .2, .85));
      const point = hardest.points[0];
      if (hardest.impactSpeed > 120) this.effects.dust(point.x, point.y, 5);
    }
  }

  scanJoints(dt, audio) {
    for (const joint of this.world.joints.slice()) {
      const stress = joint.load / Math.sqrt(Math.max(1, joint.a.mass + (joint.b?.mass ?? 0)));
      joint.stress = joint.stress * Math.exp(-dt * 3.1) + stress * .076;
      const ratio = this.jointRatio(joint);
      this.observe(ratio, joint.type.toUpperCase() + ' JOINT');
      const share = Math.min(stress * .0043, 8);
      this.nudge(joint.a, share);
      if (joint.b) this.nudge(joint.b, share);
      if (this.armed && ratio >= 1) {
        const point = joint.anchors().a;
        this.world.removeJoint(joint, 'fracture');
        this.effects.sparks(point.x, point.y, 8, '#ffe0a4');
        audio?.play('snap', .37);
        this.brokenJoints++;
      }
    }
  }

  observe(ratio, label) {
    this.current = Math.max(ratio, this.current);
    if (ratio <= this.peak) return;
    this.peak = ratio;
    this.peakPart = label;
  }

  tick(dt, audio, blasts) {
    this.current = 0;
    this.scanContacts(audio, dt);
    this.scanJoints(dt, audio);
    for (const body of this.world.bodies.slice()) {
      if (body.fixed || body.removed || !body.breakable) continue;
      const decay = Math.exp(-dt * (body.materialId === 'rubber' ? 4.6 : 2.1));
      body.stress = body.stress * decay + (this.loads.get(body) ?? 0);
      const ratio = this.bodyRatio(body);
      body.peak = Math.max(body.peak, ratio);
      this.observe(ratio, body.label || body.material.name);
      if (!this.armed || ratio <= 1) continue;
      if (body.material.explosive) {
        blasts.ignite(body, .08);
        body.stress = body.material.breakStress * .98;
      } else {
        this.fracture(body, audio);
      }
    }
    this.loads.clear();
    audio?.creak(this.current, this.world.time);
  }

  fracture(body, audio) {
    if (!this.world.removeBody(body, 'fracture')) return;
    this.effects.fragments(body);
    this.effects.dust(body.x, body.y, 5);
    audio?.play(body.material.pattern === 'glazing' ? 'glass' : 'snap', .54);
    if (body.fragment || this.world.liveBodies > 175 || body.w * body.h < 570) return;
    const horizontal = body.w >= body.h;
    const w = horizontal ? body.w * .43 : body.w * .72;
    const h = horizontal ? body.h * .72 : body.h * .43;
    for (const side of [-1, 1]) {
      const offset = body.worldPoint({
        x: horizontal ? side * body.w * .26 : 0,
        y: horizontal ? 0 : side * body.h * .26,
      });
      const fragment = this.world.addBody({
        x: offset.x, y: offset.y, w, h,
        material: body.materialId,
        angle: body.angle, vx: body.vx + side * 27, vy: body.vy - 22,
        spin: body.spin + side * 1.8,
        fragment: true, breakable: false, counts: false,
      });
      fragment.stress = body.material.breakStress * .83;
    }
  }
}

export function drawStressLegend(ctx, x, y, w) {
  const gradient = ctx.createLinearGradient(x, y, x + w, y);
  for (const band of BANDS) gradient.addColorStop(band.at, stressColor(band.at));
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, 5);
  ctx.font = '700 9px monospace';
  ctx.fillStyle = '#aab4b9';
  ctx.textAlign = 'left';
  ctx.fillText('LOW', x, y + 17);
  ctx.textAlign = 'right';
  ctx.fillText('FRACTURE', x + w, y + 17);
  ctx.textAlign = 'left';
}
