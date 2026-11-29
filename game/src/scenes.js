import { FLOOR } from './config.js';

export const SCENES = [
  {
    name: 'Tower Yard', subtitle: 'Open fabrication',
    theme: 'lab', category: 'SANDBOX', mission: 'Build something worth breaking.',
    detail: 'Choose a stock material and place your first part.',
    tip: 'A triangle stiffens a frame. Try welding a diagonal across two uprights.',
    accent: '#76e9d5',
  },
  {
    name: 'Stress Test Tower', subtitle: 'Inspector Gravity’s test',
    theme: 'dusk', category: 'LOAD TEST', mission: 'Bring down the 24-part tower.',
    detail: 'Detonate the base and break at least six parts.',
    tip: 'Watch the lower braces. When they turn red, the floors above them are next.',
    accent: '#ffab79',
  },
  {
    name: 'Bridge Gap Challenge', subtitle: 'Inspector Gravity’s test',
    theme: 'day', category: 'SPAN TEST', mission: 'Get the buggy across the gap.',
    detail: 'Complete the deck, then send the Moon Buggy across.',
    tip: 'Weld steel planks between the pier caps. Align their top edges for a smoother drive.',
    accent: '#ffdb81',
  },
  {
    name: 'Rocket Ramp', subtitle: 'Inspector Gravity’s test',
    theme: 'day', category: 'FLIGHT TEST', mission: 'Clear the canyon at full thrust.',
    detail: 'Launch the Rocket Car and cross the landing stripe.',
    tip: 'Boost near the ramp. The wheels keep driving even after the rocket ignites.',
    accent: '#ffdb81',
  },
  {
    name: 'Demolition Alley', subtitle: 'Inspector Gravity’s test',
    theme: 'dusk', category: 'BLAST TEST', mission: 'Set off the whole demolition row.',
    detail: 'Use one bomb to start a reaction of at least five blasts.',
    tip: 'The shockwave lights nearby TNT. Space the crates close enough to pass the blast along.',
    accent: '#ffab79',
  },
  {
    name: 'Chaos Pool Party', subtitle: 'Inspector Gravity’s test',
    theme: 'night', category: 'FIELD TEST', mission: 'Float the ice. Lift the steel.',
    detail: 'Keep three floats above the bottom while steel reaches the magnet.',
    tip: 'Steel follows the magnet. Rubber and ice float as long as their path stays clear.',
    accent: '#aba1ff',
  },
];

export function block(world, x, y, w, h, material, more = {}) {
  return world.addBody({ x, y, w, h, material, ...more });
}

export function beam(world, x1, y1, x2, y2, thickness, material, more = {}) {
  return block(world, (x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(x2 - x1, y2 - y1), thickness,
    material, { angle: Math.atan2(y2 - y1, x2 - x1), ...more });
}

export function pin(world, a, b, x, y, strength = 1) {
  return world.addJoint('weld', a, b, { fixed: { x, y }, collide: false, strength });
}

function cliff(world, x, y, w, h, side) {
  return block(world, x, y, w, h, 'stone', {
    fixed: true, style: 'cliff', group: side, label: 'Canyon ledge',
  });
}

function flatFloor(world, style = 'floor') {
  return block(world, 640, FLOOR + 39, 1670, 78, 'stone', { fixed: true, style });
}

export function buildTestTower(lab, x = 555, floor = FLOOR, levels = 4) {
  const { world } = lab;
  const frame = 'tower-' + x;
  let previous = null;
  const tiers = [];
  for (let row = 0; row < levels; row++) {
    const y = floor - row * 91;
    const center = x + row * 8;
    const half = 117 - row * 11;
    const deck = block(world, center, y - 83, half * 2 + 31, 16,
      row === 0 ? 'steel' : 'oak', { label: 'Deck ' + (row + 1), group: 'test-tower', frame });
    const uprights = [-1, 0, 1].map((direction, i) => block(world, center + direction * half, y - 36, 21, 72,
      i === 1 && row < 2 ? 'stone' : row % 2 ? 'pine' : 'oak',
      { group: 'test-tower', frame, label: 'Column ' + (row + 1) + String.fromCharCode(65 + i) }));
    const glass = block(world, center + half * .46, y - 58, half * .61, 34, 'glass',
      { group: 'test-tower', frame, label: 'Glazing ' + (row + 1) });
    const diagonal = beam(world, center - half + 9, y - 11, center - 13, y - 74, 12,
      row % 2 ? 'oak' : 'steel', { group: 'test-tower', frame, label: 'Brace ' + (row + 1) });
    for (const bar of uprights) {
      pin(world, bar, deck, bar.x, y - 75, 2.7);
      if (previous) pin(world, bar, previous.deck, bar.x, y, 2.0);
    }
    pin(world, glass, deck, glass.x, y - 73, 1.6);
    pin(world, diagonal, deck, center - 12, y - 74, 2.1);
    pin(world, diagonal, uprights[0], center - half + 8, y - 15, 1.6);
    tiers.push({ deck, uprights, glass, diagonal });
    previous = { deck };
  }
  return tiers;
}

export function buildCrane(lab, x = 339, y = FLOOR) {
  const { world } = lab;
  const frame = 'crane-' + x;
  const pad = block(world, x, y - 10, 154, 19, 'steel', { label: 'Ballast' });
  const masts = [-1, 1].map(side => block(world, x + side * 38, y - 211, 15, 386, 'steel',
    { label: 'Crane mast', frame }));
  for (const mast of masts) pin(world, mast, pad, mast.x, y - 19, 4.5);
  for (let bay = 0; bay < 4; bay++) {
    const top = y - 390 + 92 * bay;
    const left = x - 31;
    const right = x + 31;
    for (const side of [-1, 1]) {
      const from = side === -1 ? left : right;
      const to = side === -1 ? right : left;
      const brace = beam(world, from, top, to, top + 82, 9, bay % 2 ? 'oak' : 'steel', { frame });
      pin(world, brace, masts[side < 0 ? 0 : 1], from, top, 3);
      pin(world, brace, masts[side < 0 ? 1 : 0], to, top + 82, 3);
    }
  }
  const jib = block(world, x + 116, y - 404, 431, 18, 'steel', { label: 'Travel rail', frame });
  pin(world, jib, masts[0], x - 38, y - 399, 5);
  pin(world, jib, masts[1], x + 38, y - 399, 5);
  const crown = block(world, x, y - 442, 17, 64, 'oak', { label: 'Tie-back mast', frame });
  pin(world, crown, jib, x, y - 408, 4);
  for (const tip of [x - 86, x + 318]) {
    world.addJoint('rope', crown, jib, {
      atA: { x, y: y - 469 }, atB: { x: tip, y: y - 410 }, strength: 3.5,
    });
  }
  const counter = block(world, x - 74, y - 376, 53, 39, 'stone', { label: 'Counterweight' });
  pin(world, counter, jib, counter.x, y - 399, 3);
  const cart = block(world, x + 243, y - 391, 34, 24, 'oak', { label: 'Slider carriage', frame });
  world.addJoint('slider', jib, cart, {
    atA: { x: cart.x, y: cart.y }, atB: { x: cart.x, y: cart.y }, travel: [-65, 64],
    collide: false, strength: 3,
  });
  const cargo = block(world, cart.x, y - 225, 77, 45, 'oak', { label: 'Hanging test load' });
  world.addJoint('rope', cart, cargo, {
    atA: { x: cart.x, y: cart.y + 10 }, atB: { x: cargo.x, y: cargo.y - 20 },
    rest: 136, strength: 3.5,
  });
  return { jib, cargo, masts };
}

function yard(lab) {
  flatFloor(lab.world);
  block(lab.world, 842, 609, 110, 16, 'steel', { fixed: true, style: 'ledge' });
}

function stressTower(lab) {
  flatFloor(lab.world);
  lab.refs.tower = buildTestTower(lab);
  lab.refs.tnt = [397, 514, 589, 641, 704].map((x, i) =>
    block(lab.world, x, FLOOR - 18, 31, 36, 'tnt', { label: 'Base fuse ' + (i + 1) }));
  for (const x of [169, 205, 885, 923]) {
    block(lab.world, x, FLOOR - 13, 32, 26, 'stone', { counts: false });
  }
}

function canyon(lab, rocket) {
  const { world } = lab;
  cliff(world, 97, 653, 524, 108, 'west');
  cliff(world, 918, 647, 441, 128, 'east');
  cliff(world, 544, 766, 560, 58, 'bottom');
  if (rocket) {
    const ramp = world.addBody({
      x: 260, y: 545, w: 226, h: 123, shape: 'polygon', material: 'steel', style: 'ramp', fixed: true,
      points: [{ x: -113, y: 54 }, { x: 113, y: -62 }, { x: 113, y: 60 }, { x: -113, y: 60 }],
    });
    lab.refs.ramp = ramp;
    for (let i = 0; i < 6; i++) {
      const deck = block(world, 397 + i * 55, 627 - Math.sin((i + .5) / 6 * Math.PI) * 11, 54, 11,
        'oak', { fixed: true, style: 'catwalk' });
      if (i === 0 || i === 5) block(world, deck.x, 651, 8, 57, 'steel', { fixed: true, style: 'catwalk' });
    }
    lab.refs.goal = 811;
    lab.refs.car = lab.vehicles.build('rocket', 128, 556);
  } else {
    const low = block(world, 346, 606, 65, 16, 'steel', { fixed: true, style: 'ledge' });
    const high = block(world, 711, 591, 65, 16, 'steel', { fixed: true, style: 'ledge' });
    const trestles = [[474, 601], [586, 595]].map(([x, top]) => {
      const foot = 737;
      block(world, x, (foot + top) / 2, 14, foot - top, 'steel', { fixed: true, style: 'catwalk' });
      return block(world, x, top + 5, 28, 10, 'steel', { fixed: true, style: 'ledge' });
    });
    lab.refs.ledges = [low, ...trestles, high];
    lab.refs.goal = 824;
    lab.refs.car = lab.vehicles.build('buggy', 188, 549);
  }
}

function house(lab, x, y, width, height) {
  const { world } = lab;
  const frame = 'house-' + x;
  const left = block(world, x - width / 2, y - height / 2, 16, height, 'oak', { frame });
  const right = block(world, x + width / 2, y - height / 2, 16, height, 'oak', { frame });
  const ceiling = block(world, x, y - height, width + 32, 15, 'pine', { frame });
  const ridge = y - height - 54;
  const roofA = beam(world, x - width / 2 - 18, y - height - 4, x, ridge, 16, 'oak', { frame });
  const roofB = beam(world, x, ridge, x + width / 2 + 18, y - height - 4, 16, 'oak', { frame });
  pin(world, left, ceiling, left.x, ceiling.y, 2.1);
  pin(world, right, ceiling, right.x, ceiling.y, 2.1);
  pin(world, roofA, ceiling, left.x, ceiling.y, 2.1);
  pin(world, roofB, ceiling, right.x, ceiling.y, 2.1);
  pin(world, roofA, roofB, x, ridge, 2.1);
  const pane = block(world, x, y - height * .73, 45, 50, 'glass', { frame });
  pin(world, ceiling, pane, x, y - height + 4);
}

function demolition(lab) {
  flatFloor(lab.world);
  house(lab, 349, FLOOR, 147, 148);
  house(lab, 590, FLOOR, 191, 210);
  house(lab, 823, FLOOR, 130, 126);
  lab.refs.tnt = [];
  const positions = [233, 326, 384, 459, 545, 613, 715, 809, 929];
  for (let i = 0; i < positions.length; i++) {
    lab.refs.tnt.push(block(lab.world, positions[i], FLOOR - 18, 34, 34, 'tnt'));
  }
}

function poolParty(lab) {
  const { world, chaos } = lab;
  flatFloor(world, 'pool');
  block(world, 158, 557, 28, 143, 'steel', { fixed: true, style: 'poolWall' });
  block(world, 936, 553, 25, 148, 'steel', { fixed: true, style: 'poolWall' });
  chaos.flood({ left: 172, right: 923, surface: 500, bottom: FLOOR });
  chaos.addMagnet(771, 363, { radius: 223, strength: 550 });
  chaos.setZero(916, 269, 63);
  lab.refs.floats = [];
  for (let i = 0; i < 6; i++) {
    lab.refs.floats.push(block(world, 235 + i * 87, 479 - (i % 3) * 17, 58 - i * 2, 38,
      i % 2 ? 'rubber' : 'ice', { angle: (i - 2) * .06, label: i % 2 ? 'Rubber float' : 'Ice raft' }));
  }
  lab.refs.steel = [];
  for (let i = 0; i < 9; i++) {
    const x = 575 + (i % 4) * 73;
    const y = 425 - Math.floor(i / 4) * 82;
    lab.refs.steel.push(block(world, x, y, 66, 14, 'steel', {
      angle: (i - 3) * .31, label: 'Magnetic stock',
      vx: (i % 3 - 1) * 37, vy: -37,
    }));
  }
  for (const x of [320, 383, 446, 509]) {
    block(world, x, 457, 49, 10, 'steel', { fixed: true, style: 'catwalk' });
  }
  lab.refs.tnt = [320, 383, 446, 509].map(x => block(world, x, 434, 33, 36, 'tnt'));
}

const BUILDERS = [yard, stressTower, lab => canyon(lab, false), lab => canyon(lab, true), demolition, poolParty];

export function assembleScene(lab, index) {
  lab.refs = {};
  BUILDERS[index](lab);
  lab.ledger.register();
  return SCENES[index];
}

export function challengeProgress(lab, index) {
  const { ledger, refs, chaos } = lab;
  const car = refs.car?.chassis;
  switch (index) {
    case 1:
      return { done: ledger.broken.size >= 6, display: `${Math.min(ledger.broken.size, 6)} / 6 PARTS` };
    case 2:
    case 3: {
      const inBounds = car && !car.removed && car.y < 694;
      const done = inBounds && car.x >= refs.goal && (index === 2 || refs.car.airborne > .32);
      return { done, display: done ? 'CAR ACROSS' : `${Math.max(0, Math.min(99, Math.floor(((car?.x ?? 140) - 150) / (refs.goal - 150) * 100)))}% TO FLAG` };
    }
    case 4:
      return { done: ledger.blasts >= 5, display: `${Math.min(ledger.blasts, 5)} / 5 BLASTS` };
    case 5: {
      const floats = (refs.floats ?? []).filter(b => !b.removed && Math.abs(b.y - chaos.water.level) < 42).length;
      const lifted = (refs.steel ?? []).filter(b => !b.removed && Math.hypot(b.x - 771, b.y - 363) < 112).length;
      return { done: chaos.magnets.some(m => m.storm) && floats >= 3 && lifted >= 3, display: `${floats} AFLOAT · ${lifted} LIFTED` };
    }
    default:
      return { done: false, display: 'OPEN WORKBENCH' };
  }
}
