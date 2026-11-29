export const MATERIALS = Object.freeze({
  pine: Object.freeze({
    name: 'Pine Wood',
    density: .58,
    friction: .59,
    restitution: .14,
    breakStress: 65,
    color: '#e8a657',
    shade: '#925035',
    light: '#ffdc9c',
    pattern: 'grain',
    chip: 'Light structural stock',
  }),
  oak: Object.freeze({
    name: 'Oak Beam',
    density: .86,
    friction: .69,
    restitution: .10,
    breakStress: 108,
    color: '#a96344',
    shade: '#62352c',
    light: '#efb784',
    pattern: 'growth',
    chip: 'Tough timber for spans',
  }),
  stone: Object.freeze({
    name: 'Stone Block',
    density: 2.35,
    friction: .81,
    restitution: .10,
    breakStress: 119,
    color: '#a4a9ba',
    shade: '#555e76',
    light: '#e2e4e6',
    pattern: 'masonry',
    chip: 'Heavy, high-grip ballast',
  }),
  steel: Object.freeze({
    name: 'Steel Girder',
    density: 3.6,
    friction: .45,
    restitution: .20,
    breakStress: 235,
    color: '#5da6b0',
    shade: '#246378',
    light: '#b8ebec',
    pattern: 'rivets',
    magnetic: true,
    chip: 'Strong and magnetic',
  }),
  glass: Object.freeze({
    name: 'Glass Pane',
    density: 1.16,
    friction: .29,
    restitution: .24,
    breakStress: 25,
    color: '#7bd9d6',
    shade: '#2d7c87',
    light: '#e5ffed',
    pattern: 'glazing',
    chip: 'Brittle under impact',
  }),
  rubber: Object.freeze({
    name: 'Rubber Block',
    density: .74,
    friction: .96,
    restitution: .77,
    breakStress: 113,
    color: '#6c688e',
    shade: '#303049',
    light: '#b9b1d4',
    pattern: 'tread',
    chip: 'Bouncy, buoyant and grippy',
  }),
  ice: Object.freeze({
    name: 'Ice Block',
    density: .87,
    friction: .035,
    restitution: .10,
    breakStress: 43,
    color: '#87caff',
    shade: '#416db1',
    light: '#eff8ff',
    pattern: 'frost',
    chip: 'Slippery, brittle and buoyant',
  }),
  tnt: Object.freeze({
    name: 'TNT Crate',
    density: 1.04,
    friction: .60,
    restitution: .09,
    breakStress: 48,
    color: '#e95e51',
    shade: '#913839',
    light: '#ffc28c',
    pattern: 'hazard',
    explosive: true,
    chip: 'Fuses chain through nearby crates',
  }),
});

export const MATERIAL_KEYS = Object.keys(MATERIALS);

export function materialFor(id) {
  return MATERIALS[id] ?? MATERIALS.pine;
}

export function bodyMass(material, area, scale = 1) {
  return Math.max(.07, material.density * area * scale / 1050);
}

export function contactMaterial(a, b) {
  return {
    friction: Math.sqrt(a.friction * b.friction),
    restitution: Math.max(a.restitution, b.restitution),
  };
}

export function describeMaterial(id) {
  const material = materialFor(id);
  return `${material.chip} · density ${material.density.toFixed(2)} · break ${material.breakStress}`;
}

export function drawMaterialPattern(ctx, material, w, h, id, shape) {
  const left = -w / 2;
  const top = -h / 2;
  ctx.lineWidth = 1;
  ctx.strokeStyle = material.shade;
  ctx.fillStyle = material.shade;
  const phase = id % 7;
  switch (material.pattern) {
    case 'grain':
    case 'growth':
      for (let y = top + 4; y < h / 2; y += 5) {
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.bezierCurveTo(-w / 5, y + (phase - 3) * 2, w / 4, y - 6, w / 2, y + 2);
        ctx.stroke();
      }
      if (w > 32 && h > 13) {
        ctx.beginPath();
        ctx.ellipse(w / 6, 1, 5 + phase, 2.5, -.1, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case 'masonry':
      for (let y = top + 7; y < h / 2; y += 8) {
        for (let x = left + 8; x < w / 2; x += 13) {
          const offset = (x * y + id) % 5;
          ctx.fillRect(x + offset, y, 2, 2);
        }
      }
      break;
    case 'rivets':
      ctx.fillRect(left, top + 4, w, 2);
      ctx.fillRect(left, h / 2 - 5, w, 2);
      for (let x = left + 7; x < w / 2 - 3; x += 15) {
        ctx.fillRect(x, top + 7, 2.5, 2.5);
        ctx.fillRect(x, h / 2 - 9, 2.5, 2.5);
      }
      break;
    case 'frost':
    case 'glazing':
      ctx.strokeStyle = material.light;
      ctx.lineWidth = 2;
      for (let x = left - h; x < w / 2 + h; x += 19) {
        ctx.beginPath();
        ctx.moveTo(x, h / 2);
        ctx.lineTo(x + h, top);
        ctx.stroke();
      }
      break;
    case 'tread':
      if (shape === 'circle') {
        ctx.lineWidth = 3;
        for (let spoke = 0; spoke < 12; spoke++) {
          const angle = spoke * Math.PI / 6;
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * w * .40, Math.sin(angle) * w * .40);
          ctx.lineTo(Math.cos(angle + .12) * w * .52, Math.sin(angle + .12) * w * .52);
          ctx.stroke();
        }
      } else {
        for (let x = left + 4; x < w / 2; x += 9) ctx.fillRect(x, top + 4, 3, h - 8);
      }
      break;
    case 'hazard':
      ctx.fillRect(left, top + 3, w, 4);
      ctx.fillRect(left, h / 2 - 7, w, 4);
      if (w > 27 && h > 19) {
        ctx.fillStyle = '#fff0bf';
        ctx.font = '900 12px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('TNT', 0, 1);
      }
      break;
  }
}
