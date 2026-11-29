import { clamp, cross, dot, sq, unit } from './config.js';
import { contactMaterial } from './materials.js';

export class ContactManifold {
  constructor(a, b, normal, depth, points) {
    this.a = a;
    this.b = b;
    this.normal = normal;
    this.depth = depth;
    this.points = points;
    Object.assign(this, contactMaterial(a.material, b.material));
    this.impulse = 0;
    this.impactSpeed = 0;
  }
}

export function overlapAABB(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX &&
    a.minY <= b.maxY && a.maxY >= b.minY;
}

function projection(vertices, normal) {
  let min = Infinity;
  let max = -Infinity;
  for (const vertex of vertices) {
    const value = dot(vertex, normal);
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}

function edgeNormal(points, at) {
  const from = points[at];
  const to = points[(at + 1) % points.length];
  return unit(to.y - from.y, from.x - to.x);
}

function separatingAxis(reference, other) {
  let best = { depth: Infinity, edge: 0, normal: null };
  for (let edge = 0; edge < reference.length; edge++) {
    const normal = edgeNormal(reference, edge);
    const depth = dot(reference[edge], normal) - projection(other, normal).min;
    if (depth <= 0) return null;
    if (depth < best.depth) best = { depth, edge, normal };
  }
  return best;
}

function clipSegment(segment, normal, limit) {
  if (segment.length !== 2) return segment.filter(p => dot(p, normal) <= limit);
  const first = dot(segment[0], normal) - limit;
  const last = dot(segment[1], normal) - limit;
  const clipped = [];
  if (first <= 0) clipped.push(segment[0]);
  if (last <= 0) clipped.push(segment[1]);
  if (first * last < 0) {
    const t = first / (first - last);
    clipped.push({
      x: segment[0].x + (segment[1].x - segment[0].x) * t,
      y: segment[0].y + (segment[1].y - segment[0].y) * t,
    });
  }
  return clipped;
}

function faceContacts(reference, incident, face) {
  let incidentIndex = 0;
  let facing = Infinity;
  for (let edge = 0; edge < incident.length; edge++) {
    const alignment = dot(edgeNormal(incident, edge), face.normal);
    if (alignment < facing) {
      facing = alignment;
      incidentIndex = edge;
    }
  }
  const start = reference[face.edge];
  const end = reference[(face.edge + 1) % reference.length];
  const tangent = unit(end.x - start.x, end.y - start.y);
  const negative = { x: -tangent.x, y: -tangent.y };
  let segment = [incident[incidentIndex], incident[(incidentIndex + 1) % incident.length]];
  segment = clipSegment(segment, negative, dot(start, negative));
  segment = clipSegment(segment, tangent, dot(end, tangent));
  return segment.flatMap(point => {
    const depth = dot(start, face.normal) - dot(point, face.normal);
    return depth >= -.01 ? [{
      x: point.x + face.normal.x * depth * .5,
      y: point.y + face.normal.y * depth * .5,
    }] : [];
  });
}

function polygonPolygon(a, b) {
  const va = a.vertices;
  const vb = b.vertices;
  const sa = separatingAxis(va, vb);
  const sb = separatingAxis(vb, va);
  if (!sa || !sb) return null;
  const flip = sb.depth < sa.depth * .98;
  const face = flip ? sb : sa;
  const normal = flip ? { x: -face.normal.x, y: -face.normal.y } : face.normal;
  const points = flip ? faceContacts(vb, va, face) : faceContacts(va, vb, face);
  if (!points.length) {
    const aa = va.reduce((best, p) => dot(p, normal) > dot(best, normal) ? p : best);
    const bb = vb.reduce((best, p) => dot(p, normal) < dot(best, normal) ? p : best);
    points.push({ x: (aa.x + bb.x) / 2, y: (aa.y + bb.y) / 2 });
  }
  return new ContactManifold(a, b, normal, face.depth, points);
}

function circleCircle(a, b) {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const sum = a.radius + b.radius;
  const d2 = sq(x, y);
  if (d2 >= sum * sum) return null;
  const distance = Math.sqrt(d2);
  const normal = unit(x, y);
  const reach = a.radius - (sum - distance) / 2;
  return new ContactManifold(a, b, normal, sum - distance, [{
    x: a.x + normal.x * reach,
    y: a.y + normal.y * reach,
  }]);
}

function polygonCircle(polygon, circle, flipped) {
  const vertices = polygon.vertices;
  let closest = null;
  let nearest = Infinity;
  let edgeDistance = -Infinity;
  let surfaceNormal;
  for (let edge = 0; edge < vertices.length; edge++) {
    const p = vertices[edge];
    const q = vertices[(edge + 1) % vertices.length];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const normal = edgeNormal(vertices, edge);
    const from = { x: circle.x - p.x, y: circle.y - p.y };
    const distance = dot(from, normal);
    if (distance > circle.radius) return null;
    if (distance > edgeDistance) {
      edgeDistance = distance;
      surfaceNormal = normal;
    }
    const t = clamp((from.x * dx + from.y * dy) / sq(dx, dy), 0, 1);
    const foot = { x: p.x + dx * t, y: p.y + dy * t };
    const d2 = sq(circle.x - foot.x, circle.y - foot.y);
    if (d2 < nearest) {
      closest = foot;
      nearest = d2;
    }
  }
  const inside = edgeDistance <= 0;
  if (!inside && nearest >= circle.radius ** 2) return null;
  const distance = Math.sqrt(nearest);
  const normal = inside || distance < 1e-8
    ? surfaceNormal
    : unit(circle.x - closest.x, circle.y - closest.y);
  if (inside) {
    closest = {
      x: circle.x - normal.x * edgeDistance,
      y: circle.y - normal.y * edgeDistance,
    };
  }
  const depth = circle.radius - (inside ? edgeDistance : distance);
  return flipped
    ? new ContactManifold(circle, polygon, { x: -normal.x, y: -normal.y }, depth, [closest])
    : new ContactManifold(polygon, circle, normal, depth, [closest]);
}

export function detectContact(a, b) {
  if (!overlapAABB(a.bounds, b.bounds)) return null;
  if (a.shape === 'circle' && b.shape === 'circle') return circleCircle(a, b);
  if (a.shape === 'circle') return polygonCircle(b, a, true);
  if (b.shape === 'circle') return polygonCircle(a, b, false);
  return polygonPolygon(a, b);
}

function pointVelocity(body, arm) {
  return { x: body.vx - arm.y * body.spin, y: body.vy + arm.x * body.spin };
}

function relativeVelocity(a, b, first, second) {
  const va = pointVelocity(a, first);
  const vb = pointVelocity(b, second);
  return { x: vb.x - va.x, y: vb.y - va.y };
}

function effectiveMass(a, b, rA, rB, axis) {
  return a.activeMass + b.activeMass +
    cross(rA, axis) ** 2 * a.activeInertia + cross(rB, axis) ** 2 * b.activeInertia;
}

function pairImpulse(a, b, rA, rB, axis, delta) {
  a.applyImpulse(-axis.x * delta, -axis.y * delta, rA.x, rA.y, false);
  b.applyImpulse(axis.x * delta, axis.y * delta, rB.x, rB.y, false);
}

export function prepareContact(contact) {
  const { a, b, normal } = contact;
  contact.tangent = { x: -normal.y, y: normal.x };
  for (const p of contact.points) {
    p.rA = { x: p.x - a.x, y: p.y - a.y };
    p.rB = { x: p.x - b.x, y: p.y - b.y };
    p.normalMass = effectiveMass(a, b, p.rA, p.rB, normal);
    p.tangentMass = effectiveMass(a, b, p.rA, p.rB, contact.tangent);
    const speed = dot(relativeVelocity(a, b, p.rA, p.rB), normal);
    p.bounce = speed < -70 ? -contact.restitution * speed : 0;
    p.normalImpulse = 0;
    p.frictionImpulse = 0;
    contact.impactSpeed = Math.max(contact.impactSpeed, -speed);
  }
}

export function solveContact(contact) {
  const { a, b, normal, tangent, friction } = contact;
  for (const p of contact.points) {
    if (p.normalMass <= 0) continue;
    const velocity = relativeVelocity(a, b, p.rA, p.rB);
    const candidate = (p.bounce - dot(velocity, normal)) / p.normalMass;
    const oldNormal = p.normalImpulse;
    p.normalImpulse = Math.max(0, oldNormal + candidate);
    pairImpulse(a, b, p.rA, p.rB, normal, p.normalImpulse - oldNormal);
    const limit = p.normalImpulse * friction;
    const slip = dot(relativeVelocity(a, b, p.rA, p.rB), tangent);
    const oldFriction = p.frictionImpulse;
    p.frictionImpulse = clamp(oldFriction - slip / p.tangentMass, -limit, limit);
    pairImpulse(a, b, p.rA, p.rB, tangent, p.frictionImpulse - oldFriction);
  }
}

export function finishContact(contact) {
  const { a, b, normal, depth } = contact;
  const total = a.activeMass + b.activeMass;
  if (total > 0) {
    const correction = clamp((depth - .55) * .28, 0, 7) / total;
    a.x -= normal.x * correction * a.activeMass;
    a.y -= normal.y * correction * a.activeMass;
    b.x += normal.x * correction * b.activeMass;
    b.y += normal.y * correction * b.activeMass;
  }
  for (const p of contact.points) contact.impulse += p.normalImpulse + Math.abs(p.frictionImpulse) * .35;
}

export function containsBody(body, x, y, margin = 0) {
  if (body.shape === 'circle') return sq(x - body.x, y - body.y) <= (body.radius + margin) ** 2;
  for (let i = 0; i < body.vertices.length; i++) {
    const vertex = body.vertices[i];
    const normal = edgeNormal(body.vertices, i);
    if ((x - vertex.x) * normal.x + (y - vertex.y) * normal.y > margin) return false;
  }
  return true;
}
