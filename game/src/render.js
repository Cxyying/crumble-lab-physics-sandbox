import { FLOOR, HEIGHT, TAU, WIDTH, clamp } from './config.js';
import { SeededRandom } from './random.js';
import { drawFieldLines, drawWater } from './chaos.js';
import { drawJointGuide } from './constraints.js';
import { drawMaterialPattern } from './materials.js';
import { drawStressLegend, stressColor } from './stress.js';
import { drawCursorPreview } from './tools.js';
import { drawThruster, drawVehicleDetail } from './vehicles.js';

const THEMES = {
  lab: { top: '#203b47', middle: '#2b515c', bottom: '#466d75', floor: '#233847', lip: '#82b9b8', grid: '#a0f4e7' },
  dusk: { top: '#352d4d', middle: '#875369', bottom: '#e89b78', floor: '#302c41', lip: '#d39180', grid: '#ffd6ae' },
  day: { top: '#447993', middle: '#8bc0c6', bottom: '#e8d9af', floor: '#6e4c4a', lip: '#f5b878', grid: '#fff2c0' },
  night: { top: '#171837', middle: '#23294f', bottom: '#424576', floor: '#242548', lip: '#8f84dc', grid: '#b1c1fa' },
};

function polygon(ctx, points, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function ellipse(ctx, x, y, rx, ry, fill, angle = 0) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, TAU);
  ctx.fill();
}

function line(ctx, points, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const p of points.slice(1)) ctx.lineTo(...p);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function cachedSky(theme) {
  const layer = document.createElement('canvas');
  layer.width = WIDTH;
  layer.height = HEIGHT;
  const ctx = layer.getContext('2d');
  const palette = THEMES[theme];
  const vertical = ctx.createLinearGradient(0, 75, 0, 650);
  vertical.addColorStop(0, palette.top);
  vertical.addColorStop(.49, palette.middle);
  vertical.addColorStop(1, palette.bottom);
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const rng = new SeededRandom(4251);
  if (theme === 'lab') {
    labInterior(ctx);
  } else {
    skyDetails(ctx, theme, rng);
    ridge(ctx, rng, theme === 'day' ? '#769ea6' : theme === 'dusk' ? '#725570' : '#353662', 505, 58, 51);
    ridge(ctx, rng, theme === 'day' ? '#739097' : theme === 'dusk' ? '#67485e' : '#2b2f55', 554, 61, 36);
    if (theme === 'day') canyonBackdrop(ctx);
    else industrialHorizon(ctx, theme, rng);
  }
  const grain = new SeededRandom(5345);
  for (let i = 0; i < 4700; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,247,215,.062)' : 'rgba(8,14,27,.07)';
    ctx.fillRect(grain.int(0, WIDTH), grain.int(0, HEIGHT), grain.pick([1, 1, 2, 3]), 1);
  }
  const vignette = ctx.createRadialGradient(525, 397, 185, 560, 390, 755);
  vignette.addColorStop(0, '#0c152000');
  vignette.addColorStop(1, theme === 'day' ? '#3827435c' : '#0b14268b');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  return layer;
}

function labInterior(ctx) {
  for (let col = 0; col < 8; col++) {
    const x = col * 164 - 56;
    ctx.fillStyle = '#182e3b53';
    ctx.fillRect(x, 124, 12, 504);
    ctx.fillStyle = '#c7ece52a';
    ctx.fillRect(x + 12, 124, 2, 489);
    ctx.strokeStyle = '#b5ecdf22';
    ctx.strokeRect(x + 27, 160, 113, 132);
    ctx.strokeRect(x + 29, 442, 110, 127);
    if (col % 2 === 1) {
      polygon(ctx, [[x + 32, 162], [x + 89, 162], [x + 124, 291], [x + 69, 291]], '#83cbd019');
    }
  }
  for (const y of [104, 150, 302, 434, 583, 609]) {
    ctx.fillStyle = '#1b33474d';
    ctx.fillRect(0, y, WIDTH, 6);
    ctx.fillStyle = '#a5d4cb24';
    ctx.fillRect(0, y + 6, WIDTH, 1);
  }
  ctx.font = '800 55px monospace';
  ctx.fillStyle = '#b2ede018';
  ctx.fillText('FABRICATION', 491, 563);
  ctx.fillStyle = '#d7eabd23';
  for (const x of [174, 465, 754, 1044]) {
    ctx.fillRect(x, 126, 111, 3);
    const light = ctx.createLinearGradient(x, 126, x, 330);
    light.addColorStop(0, '#afe4dc1c');
    light.addColorStop(1, '#a7e4e000');
    polygon(ctx, [[x, 129], [x + 110, 129], [x + 167, 330], [x - 72, 330]], light);
  }
}

function skyDetails(ctx, theme, rng) {
  if (theme === 'night') {
    for (let i = 0; i < 165; i++) {
      const x = rng.range(0, WIDTH);
      const y = rng.range(75, 485);
      const size = rng.range(.35, 1.65);
      ctx.globalAlpha = rng.range(.16, .8);
      ellipse(ctx, x, y, size, size, i % 4 ? '#dedbf4' : '#85e5f2');
    }
    ctx.globalAlpha = 1;
    ellipse(ctx, 431, 198, 43, 43, '#191c3a');
    ellipse(ctx, 420, 193, 25, 25, '#dcdfea');
    ellipse(ctx, 429, 187, 23, 23, '#222445');
    return;
  }
  const dusk = theme === 'dusk';
  const sx = dusk ? 826 : 833;
  const sy = dusk ? 347 : 195;
  const radius = dusk ? 88 : 58;
  const haze = ctx.createRadialGradient(sx, sy, 17, sx, sy, radius * 2.45);
  haze.addColorStop(0, dusk ? '#ffd09b83' : '#fff3c781');
  haze.addColorStop(1, '#ffefbe00');
  ellipse(ctx, sx, sy, radius * 2.45, radius * 2.45, haze);
  ellipse(ctx, sx, sy, radius, radius, dusk ? '#f7b488' : '#ffeab3');
  for (let i = 0; i < 32; i++) {
    const x = rng.range(-90, 1250);
    const y = rng.range(193, dusk ? 450 : 393);
    const w = rng.range(18, i < 12 ? 270 : 102);
    const h = rng.range(1, i < 12 ? 10 : 4);
    polygon(ctx, [[x, y], [x + w * .76, y - h], [x + w, y], [x + w * .67, y + h]],
      dusk ? '#ffc4a631' : '#e7f0d74c');
  }
  if (dusk) {
    for (let i = 0; i < 6; i++) line(ctx, [[760 - 12 * i, 354 + 8 * i], [898 + i * 8, 354 + 8 * i]], '#8b557053', 2);
  }
}

function ridge(ctx, rng, color, y, amplitude, pace) {
  const points = [[0, y + 150]];
  for (let x = 0; x < WIDTH + pace; x += pace) {
    const base = Math.sin(x / 162) * amplitude * .55;
    points.push([x, y - rng.range(0, amplitude) + base]);
  }
  points.push([WIDTH, HEIGHT]);
  polygon(ctx, points, color);
}

function industrialHorizon(ctx, theme, rng) {
  const dusk = theme === 'dusk';
  const ink = dusk ? '#4d3e56' : '#212744';
  const glow = dusk ? '#ffcc8e82' : '#c9a9ff92';
  for (let x = -18; x < WIDTH; x += 35) {
    const y = rng.int(424, 550);
    const top = y + (dusk ? 21 : 37);
    const w = rng.int(22, 58);
    ctx.fillStyle = ink;
    ctx.fillRect(x, top, w, 650 - top);
    if (rng.next() > .58) {
      ctx.fillRect(x + 5, top - 24, 5, 35);
      ctx.fillRect(x + 21, top - 10, 3, 16);
    }
    ctx.fillStyle = glow;
    for (let row = top + 12; row < 605; row += 14) {
      for (let col = x + 6; col < x + w - 4; col += 8) {
        if (rng.next() > .55) ctx.fillRect(col, row, 2, 2);
      }
    }
  }
  for (const x of [123, 903]) {
    line(ctx, [[x, 530], [x + 17, 427], [x + 28, 530]], ink, 4);
    line(ctx, [[x - 45, 444], [x + 74, 439], [x + 17, 427], [x - 45, 444]], ink, 3);
    line(ctx, [[x + 63, 441], [x + 63, 468]], ink, 2);
  }
}

function canyonBackdrop(ctx) {
  for (const [dx, dy, color] of [[0, 0, '#879597'], [110, 39, '#92918b'], [-92, 82, '#917f77']]) {
    polygon(ctx, [[72 + dx, 589 + dy], [171 + dx, 478 + dy], [202 + dx, 459 + dy],
      [296 + dx, 459 + dy], [323 + dx, 485 + dy], [348 + dx, 487 + dy], [417 + dx, 589 + dy]], color);
    line(ctx, [[163 + dx, 490 + dy], [314 + dx, 490 + dy], [377 + dx, 538 + dy]], '#e1b57755', 2);
  }
  polygon(ctx, [[662, 605], [750, 462], [774, 422], [822, 421], [869, 466], [953, 467],
    [976, 502], [1085, 501], [1183, 651]], '#9b8b82');
  polygon(ctx, [[650, 627], [762, 546], [813, 547], [850, 514], [902, 517], [921, 552],
    [1016, 555], [1042, 583], [1210, 681]], '#a48a75');
  line(ctx, [[736, 482], [852, 490], [913, 510], [977, 510]], '#ebbd853c', 4);
}

export class CanvasWorkshop {
  constructor(canvas, camera) {
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.camera = camera;
    this.skies = new Map();
    this.portraitTime = null;
  }

  draw(lab, scene, tools, frozen) {
    const ctx = this.ctx;
    const time = lab.world.time;
    const palette = THEMES[scene.theme];
    if (!this.skies.has(scene.theme)) this.skies.set(scene.theme, cachedSky(scene.theme));
    ctx.drawImage(this.skies.get(scene.theme), 0, 0);
    const shake = Math.min(7, lab.blasts.shake * 5);
    ctx.save();
    ctx.translate(Math.sin(time * 137) * shake, Math.cos(time * 119) * shake * .56);
    this.camera.apply(ctx);
    if (tools.grid || scene.theme === 'lab') drawGrid(ctx, this.camera, palette, tools.grid);
    this.drawLand(lab, scene, palette);
    drawWater(ctx, lab.chaos, false);
    drawFieldLines(ctx, lab.chaos, time);
    for (const body of lab.world.bodies) {
      if (body.removed || ['floor', 'cliff', 'pool', 'poolWall', 'ramp'].includes(body.style)) continue;
      drawPart(ctx, body, lab.stress.visible ? lab.stress.bodyRatio(body) : 0, time);
    }
    for (const joint of lab.world.joints) {
      const show = lab.stress.visible || tools.grid || !['hinge', 'weld'].includes(joint.type);
      if (show) drawJointGuide(ctx, joint, lab.stress.visible ? lab.stress.jointRatio(joint) : 0, time);
    }
    for (const thruster of lab.vehicles.thrusters) drawThruster(ctx, thruster, time);
    drawWater(ctx, lab.chaos, true);
    drawParticles(ctx, lab.effects);
    this.drawReadouts(lab, scene, tools, frozen);
    drawCursorPreview(ctx, tools);
    ctx.restore();
    drawEdgeTicks(ctx, palette);
  }

  drawLand(lab, scene, palette) {
    const ctx = this.ctx;
    for (const body of lab.world.bodies) {
      if (body.style === 'floor' || body.style === 'pool') drawPlatform(ctx, body, palette, scene.theme);
      if (body.style === 'poolWall') drawPart(ctx, body, 0, 0);
      if (body.style === 'cliff') drawCliff(ctx, body);
      if (body.style === 'ramp') drawRamp(ctx, body);
    }
    if (lab.refs.goal) {
      const x = lab.refs.goal;
      line(ctx, [[x, 584], [x, 520]], '#f7d79a', 2);
      polygon(ctx, [[x, 521], [x + 40, 525], [x + 31, 534], [x, 534]], '#f2ca7b');
      ctx.fillStyle = '#694e55';
      for (let i = 0; i < 4; i++) ctx.fillRect(x + 4 + i * 6, 523 + (i % 2) * 5, 6, 5);
    }
  }

  drawReadouts(lab, scene, tools, frozen) {
    const ctx = this.ctx;
    if (scene.theme === 'day' && lab.vehicles.selected && lab.vehicles.speed() >= 34) {
      const { chassis } = lab.vehicles.selected;
      worldTag(ctx, chassis.x + 24, chassis.y - 35, chassis.x + 59, chassis.y - 88,
        `${lab.vehicles.speed()} KM/H`, '#ffe495');
    }
    if (scene.theme === 'night') {
      for (const magnet of lab.chaos.magnets) {
        if (magnet.storm) worldTag(ctx, magnet.x, magnet.y - 17, magnet.x + 47, magnet.y - 48, 'MAGNETIC FLUX', '#8ffff0');
      }
      if (lab.chaos.water && this.camera.zoom <= 1.15) {
        worldTag(ctx, 211, lab.chaos.water.level + 1, 186, lab.chaos.water.level - 43, 'WATERLINE', '#8feafa');
      }
    }
    if (tools.grid && lab.refs.crane) {
      const { jib, cargo } = lab.refs.crane;
      worldTag(ctx, jib.x + 142, jib.y - 4, jib.x + 191, jib.y - 40, 'SLIDER RAIL', '#b1f9ef');
      worldTag(ctx, cargo.x + 29, cargo.y - 4, cargo.x + 69, cargo.y - 36, 'SUSPENDED LOAD', '#fff0ad');
    }
    if (frozen && tools.pointer && tools.grid) {
      const q = tools.point(tools.pointer);
      worldTag(ctx, q.x + 4, q.y + 6, q.x + 27, q.y + 35, `${Math.round(q.x)} : ${Math.round(q.y)}`, '#dbfdef');
    }
  }

  portrait(canvas, mood) {
    if (this.portraitTime === mood) return;
    this.portraitTime = mood;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(canvas.width / 116, canvas.height / 108);
    drawProfessorPip(ctx, mood);
    ctx.restore();
  }

  legend(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStressLegend(ctx, 1, 1, canvas.width - 2);
  }
}

function drawGrid(ctx, camera, palette, full) {
  const a = camera.unproject(0, 70);
  const b = camera.unproject(WIDTH, 700);
  const step = full ? 20 : 40;
  ctx.save();
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1 / camera.zoom;
  for (const direction of ['x', 'y']) {
    const lateral = direction === 'x';
    for (let p = Math.floor(a[direction] / step) * step; p <= b[direction]; p += step) {
      ctx.globalAlpha = p % 100 === 0 ? (full ? .22 : .1) : (full ? .094 : .045);
      ctx.beginPath();
      ctx.moveTo(lateral ? p : a.x, lateral ? a.y : p);
      ctx.lineTo(lateral ? p : b.x, lateral ? b.y : p);
      ctx.stroke();
    }
  }
  if (full) {
    ctx.fillStyle = palette.grid;
    ctx.globalAlpha = .37;
    for (let x = Math.round(a.x / 100) * 100; x < b.x; x += 100) {
      for (let y = Math.max(100, Math.round(a.y / 100) * 100); y < Math.min(635, b.y); y += 100) {
        ctx.fillRect(x - 2, y, 5, 1);
        ctx.fillRect(x, y - 2, 1, 5);
      }
    }
  }
  ctx.restore();
}

function drawPlatform(ctx, body, palette, theme) {
  const { minX: left, maxX: right, minY: top } = body.bounds;
  ctx.fillStyle = palette.floor;
  ctx.fillRect(left, top, right - left, 270);
  ctx.fillStyle = palette.lip;
  ctx.fillRect(left, top, right - left, 3);
  ctx.fillStyle = '#0c142a45';
  ctx.fillRect(left, top + 19, right - left, 22);
  ctx.fillStyle = theme === 'night' ? '#aaa6fd' : '#f2be78';
  for (let x = left; x < right; x += 39) {
    polygon(ctx, [[x, top + 8], [x + 14, top + 8], [x + 21, top + 15], [x + 7, top + 15]], ctx.fillStyle);
  }
  for (let x = left + 2; x < right; x += 107) {
    line(ctx, [[x, top + 20], [x - 15, top + 79]], '#0d17264a', 2);
    ellipse(ctx, x + 4, top + 27, 2, 2, palette.lip);
  }
}

function drawCliff(ctx, body) {
  const { minX: left, maxX: right, minY: top } = body.bounds;
  const under = body.group === 'bottom';
  const west = body.group === 'west';
  const edge = west ? right : left;
  const width = right - left;
  const grad = ctx.createLinearGradient(0, top, 0, top + 168);
  grad.addColorStop(0, under ? '#926866' : '#b57d63');
  grad.addColorStop(.4, '#764e51');
  grad.addColorStop(1, '#473c51');
  const points = [[left, top], [right, top], [right - 18, top + 92], [right - 11, top + 230],
    [left + 17, top + 230], [left + 8, top + 104]];
  polygon(ctx, points, grad);
  ctx.save();
  ctx.clip();
  for (let band = 1; band < 10; band++) {
    const y = top + band * 13;
    const vertices = [];
    for (let i = 0; i <= 12; i++) vertices.push([left + width * i / 12, y + Math.sin(i * .95 + band * .4) * 5]);
    line(ctx, vertices, band % 2 ? '#e1a1745b' : '#4a384c73', band % 3 === 0 ? 6 : 2);
  }
  for (let i = 0; i < 16; i++) {
    const x = left + i * 43;
    line(ctx, [[x, top + 4], [x + 12, top + 19], [x + 6, top + 31]], '#744d4c9c', 2);
  }
  ctx.restore();
  line(ctx, [[left, top], [right, top]], '#f5bf83', 4);
  if (!under) {
    line(ctx, [[edge, top - 24], [edge, top]], '#e9c279', 3);
    ctx.fillStyle = '#eed190';
    ctx.fillRect(edge - 7, top - 25, 14, 5);
  }
}

function drawRamp(ctx, body) {
  const points = body.vertices.map(v => [v.x, v.y]);
  polygon(ctx, points, '#365568', '#9cdbce', 2);
  const [a, b] = points;
  line(ctx, [a, b], '#ffe29d', 4);
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    line(ctx, [[x, y + 4], [x + 9, y + 17], [x, y + 22]], '#ddaf77', 2);
  }
}

function drawPart(ctx, body, amount, time) {
  const { w, h, material, shape } = body;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(0, 0, body.radius, 0, TAU);
  } else {
    const first = body.localVertices[0];
    ctx.moveTo(first.x, first.y);
    for (const vertex of body.localVertices.slice(1)) ctx.lineTo(vertex.x, vertex.y);
  }
  ctx.closePath();
  if (amount > .57) {
    ctx.shadowColor = stressColor(amount);
    ctx.shadowBlur = 7 + amount * 16;
  }
  const grad = ctx.createLinearGradient(0, -h * .5, 0, h * .5);
  grad.addColorStop(0, material.light);
  grad.addColorStop(.16, material.color);
  grad.addColorStop(.73, material.color);
  grad.addColorStop(1, material.shade);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = amount > .10 ? stressColor(amount) : material.shade;
  ctx.lineWidth = amount > .59 ? 2.3 : 1.5;
  ctx.stroke();
  ctx.clip();
  ctx.globalAlpha = .58;
  drawMaterialPattern(ctx, material, w, h, body.id, shape);
  ctx.globalAlpha = 1;
  if (['rocket', 'buggy', 'wheel'].includes(body.style)) drawVehicleDetail(ctx, body);
  if (amount > .12) {
    ctx.fillStyle = stressColor(amount, clamp(amount * .45, .06, .44));
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
  if (body.fuse !== null) {
    const pulse = .52 + Math.sin(time * 53 + body.id) * .29;
    ctx.fillStyle = `rgba(255,234,112,${pulse})`;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

function drawParticles(ctx, field) {
  for (const wave of field.waves) {
    const age = wave.age / wave.life;
    const r = wave.radius * (.12 + age * .86);
    ctx.globalAlpha = (1 - age) ** 2 * .8;
    ctx.strokeStyle = wave.color;
    ctx.lineWidth = 3 - age * 2;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, r, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha *= .36;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, r * 1.1, 0, TAU);
    ctx.stroke();
  }
  for (const p of field.particles) {
    const life = p.age / p.life;
    ctx.globalAlpha = 1 - life;
    if (p.kind === 'smoke') {
      const size = p.size * (.6 + life * 1.52);
      ctx.globalAlpha *= .53;
      ellipse(ctx, p.x, p.y, size, size * .85, p.color, p.angle);
    } else if (p.kind === 'fire' || p.kind === 'flame') {
      const size = p.size * (.95 - life * .65);
      ellipse(ctx, p.x, p.y, size, size * .78, p.color, p.angle);
      ctx.globalAlpha *= .65;
      ellipse(ctx, p.x - 1, p.y + 1, size * .56, size * .49, '#fff0bd', p.angle);
    } else if (p.kind === 'shard') {
      const s = p.size;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      polygon(ctx, [[-s, 0], [s * .6, -s * .4], [s * .25, s * .46]], p.color);
      ctx.restore();
    } else {
      const trail = p.kind === 'firework' ? .073 : .034;
      line(ctx, [[p.x - p.vx * trail, p.y - p.vy * trail], [p.x, p.y]], p.color, p.size);
      if (p.kind === 'firework') ellipse(ctx, p.x, p.y, p.size * .63, p.size * .63, '#fff5e2');
    }
  }
  ctx.globalAlpha = 1;
}

function worldTag(ctx, x, y, tx, ty, text, ink) {
  ctx.save();
  ctx.font = '700 11px monospace';
  const w = ctx.measureText(text).width + 17;
  line(ctx, [[x, y], [tx, ty], [tx + w, ty]], ink, 1);
  ellipse(ctx, x, y, 2, 2, ink);
  ctx.fillStyle = '#172736e8';
  ctx.fillRect(tx, ty - 18, w, 17);
  ctx.fillStyle = ink;
  ctx.fillText(text, tx + 8, ty - 5);
  ctx.restore();
}

function drawEdgeTicks(ctx, palette) {
  ctx.save();
  ctx.globalAlpha = .45;
  ctx.font = '9px monospace';
  ctx.fillStyle = palette.grid;
  for (let y = 239; y < 618; y += 26) {
    ctx.fillRect(0, y, y % 4 ? 8 : 14, 1);
  }
  for (let x = 28; x < 970; x += 36) {
    ctx.fillRect(x, 649, 1, x % 5 === 0 ? 8 : 4);
  }
  ctx.restore();
}

function drawProfessorPip(ctx, mood) {
  const dark = '#302139';
  ellipse(ctx, 57, 85, 53, 18, '#583e3a');
  ctx.save();
  ctx.translate(14, 65);
  ctx.rotate(-.51);
  ellipse(ctx, 0, 0, 11, 25, dark);
  ellipse(ctx, 0, 1, 8, 19, '#9b5d55');
  line(ctx, [[-5, -8], [5, -2], [-5, 5], [4, 11]], '#5f424a', 2);
  ctx.restore();
  polygon(ctx, [[30, 103], [31, 76], [44, 63], [74, 65], [94, 77], [99, 103]], '#538696', dark, 3);
  polygon(ctx, [[38, 76], [48, 75], [49, 103], [40, 103]], '#ffc96c');
  polygon(ctx, [[76, 76], [85, 74], [89, 102], [80, 102]], '#ffc96c');
  ellipse(ctx, 35, 43, 12, 12, dark);
  ellipse(ctx, 85, 45, 13, 12, dark);
  ellipse(ctx, 35, 43, 8, 8, '#c68166');
  ellipse(ctx, 85, 45, 8, 8, '#c68166');
  ellipse(ctx, 60, 53, 31, 29, dark);
  ellipse(ctx, 60, 53, 28, 26, '#b87453');
  ellipse(ctx, 60, 64, 24, 13, '#e7ae79');
  for (const x of [43, 75]) {
    ellipse(ctx, x, 56, 5, 6, '#fbdbab');
    ellipse(ctx, x + 1.5, 55, 2.2, mood === 'S' ? 1.3 : 3.8, dark);
    ellipse(ctx, x - 4, 63, 2, 1.5, '#945075');
  }
  ellipse(ctx, 59, 61, 7, 5, dark);
  ctx.fillStyle = '#fff0c6';
  ctx.fillRect(54, 68, 6, 10);
  ctx.fillRect(61, 68, 6, 10);
  line(ctx, [[49, 68], [54, 70], [59, 67], [66, 70], [71, 68]], dark, 1.4);
  ctx.beginPath();
  ctx.moveTo(30, 42);
  ctx.bezierCurveTo(31, 8, 79, 3, 89, 39);
  ctx.lineTo(93, 44);
  ctx.lineTo(29, 48);
  ctx.closePath();
  ctx.fillStyle = '#f3b753';
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  polygon(ctx, [[48, 37], [51, 17], [62, 15], [67, 37]], '#ffe58b', '#c98147', 1);
  polygon(ctx, [[26, 41], [93, 38], [98, 43], [28, 49]], '#ffca61', dark, 2);
  ctx.fillStyle = '#f9d97b';
  ctx.fillRect(54, 90, 14, 8);
  ctx.fillStyle = '#6f4643';
  ctx.font = '900 6px monospace';
  ctx.fillText('PIP', 56, 96);
}
