import { FLOOR, STEP } from './config.js';
import { block, buildCrane, buildTestTower } from './scenes.js';

export const SHOT_CARDS = {
  collapse: { scene: 1, stepCount: 52, tool: 'bomb', view: { x: 0, y: 0, zoom: 1 } },
  vehicle: { scene: 3, stepCount: 151, tool: 'thruster', view: { x: 0, y: 0, zoom: 1 } },
  build: { scene: 0, stepCount: 41, tool: 'plank', view: { x: 0, y: -20, zoom: .99 } },
  chaos: { scene: 5, stepCount: 104, tool: 'magnet', view: { x: 0, y: 0, zoom: 1 } },
};

export function readShot(search) {
  const params = new URLSearchParams(search);
  const name = params.get('shot');
  const numeric = Number(params.get('seed') ?? 7);
  const seed = Number.isSafeInteger(numeric) ? numeric >>> 0 : 7;
  return Object.hasOwn(SHOT_CARDS, name) ? { name, seed, ...SHOT_CARDS[name] } : null;
}

class ShotTimeline {
  constructor(lab) {
    this.lab = lab;
    this.frame = 0;
    this.cues = new Map();
  }

  at(frame, fire) {
    const row = this.cues.get(frame) ?? [];
    row.push(fire);
    this.cues.set(frame, row);
  }

  through(frame) {
    for (; this.frame < frame; this.frame++) {
      for (const cue of this.cues.get(this.frame) ?? []) cue(this.lab);
      this.lab.step(STEP, false);
    }
  }
}

function collapse(timeline) {
  timeline.at(17, lab => {
    const [outside, first] = lab.refs.tnt;
    lab.blasts.ignite(first, .04);
    lab.blasts.ignite(outside, .22);
  });
  timeline.at(29, lab => {
    const base = lab.refs.tower[0];
    lab.blasts.charge(base.deck.x + 72, FLOOR - 23, 108, 455, .1);
  });
}

function vehicle(timeline) {
  timeline.at(2, lab => lab.vehicles.launch(lab.refs.car, 2));
}

function build(timeline) {
  timeline.at(0, lab => {
    lab.refs.crane = buildCrane(lab, 332);
    block(lab.world, 807, FLOOR - 13, 284, 26, 'stone', { fixed: true, style: 'ledge' });
    lab.refs.tower = buildTestTower(lab, 807, FLOOR - 26, 2);
    lab.refs.car = lab.vehicles.build('buggy', 530, FLOOR - 54);
    for (const [i, name] of ['pine', 'oak', 'stone', 'steel', 'glass', 'rubber', 'ice', 'tnt'].entries()) {
      block(lab.world, 104 + (i % 4) * 39, FLOOR - 17 - Math.floor(i / 4) * 33, 33, 33, name, {
        label: 'Stock sample', breakable: false,
      });
    }
    const rack = block(lab.world, 173, FLOOR - 76, 166, 12, 'steel', {
      style: 'ledge', label: 'Stock rack', fixed: true,
    });
    for (const x of [81, 240]) {
      block(lab.world, x, FLOOR - 39, 7, 71, rack.materialId, { fixed: true, style: 'ledge' });
    }
    lab.ledger.register();
  });
}

function chaos(timeline) {
  timeline.at(1, lab => {
    lab.chaos.storm(739, 366);
    lab.chaos.setWind(1);
    lab.chaos.setFireworks(4, 695, 263);
    lab.chaos.firework(475, 286);
  });
  timeline.at(33, lab => lab.chaos.firework(600, 211));
  timeline.at(41, lab => {
    const [first] = lab.refs.tnt;
    lab.blasts.ignite(first, .07);
  });
  timeline.at(66, lab => lab.chaos.firework(874, 229));
}

const CHOREOGRAPHY = { collapse, vehicle, build, chaos };

export function stageShot(lab, preset) {
  const timeline = new ShotTimeline(lab);
  CHOREOGRAPHY[preset.name](timeline);
  timeline.through(preset.stepCount);
  const grade = preset.name === 'collapse' ? lab.ledger.grade() : null;
  return {
    grade,
    grid: preset.name === 'build',
    palette: preset.name === 'build',
    tool: preset.tool,
    view: preset.view,
    progress: shotDiagnostics(lab, preset.name),
  };
}

function shotDiagnostics(lab, name) {
  switch (name) {
    case 'collapse':
      return {
        peak: Math.round(lab.stress.peak * 100),
        broken: lab.ledger.broken.size,
        flashes: lab.effects.particles.filter(p => p.kind === 'fire').length,
        glowing: lab.world.bodies.filter(b => !b.removed && lab.stress.bodyRatio(b) >= .70).length,
      };
    case 'vehicle': {
      const car = lab.refs.car;
      return {
        x: Math.round(car.chassis.x), y: Math.round(car.chassis.y),
        speed: lab.vehicles.speed(), onGround: car.wheels.some(wheel => wheel.touching),
        burn: car.thruster.burn > 0,
      };
    }
    case 'build':
      return { joints: lab.world.joints.length, liveParts: lab.world.liveBodies };
    case 'chaos':
      return {
        blasts: lab.ledger.blasts, wet: lab.chaos.wet.size, magnets: lab.chaos.magnets.length,
        fireworks: lab.effects.particles.filter(p => p.kind === 'firework').length,
      };
  }
}
