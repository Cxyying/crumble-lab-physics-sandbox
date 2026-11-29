import { FLOOR, HEIGHT, STEP, WIDTH, clamp } from './config.js';
import { WorkshopAudio } from './audio.js';
import { ChaosFields } from './chaos.js';
import { RigidCore } from './engine.js';
import { BlastDirector, CollapseLedger, ParticleField } from './explosions.js';
import { SurveyCamera, WorkbenchInput } from './input.js';
import { MATERIALS, MATERIAL_KEYS, describeMaterial } from './materials.js';
import { SeededRandom } from './random.js';
import { CanvasWorkshop } from './render.js';
import { SCENES, assembleScene, challengeProgress } from './scenes.js';
import { readShot, stageShot } from './shots.js';
import { StressVision } from './stress.js';
import { TOOL_RACK, WorkshopTools } from './tools.js';
import { VehicleWorkshop } from './vehicles.js';

export class LabSimulation {
  constructor(index, seed, audio = null) {
    this.index = index;
    this.audio = audio;
    this.rng = new SeededRandom(seed);
    this.world = new RigidCore();
    this.effects = new ParticleField(this.rng);
    this.stress = new StressVision(this.world, this.effects);
    this.ledger = new CollapseLedger(this.world);
    this.blasts = new BlastDirector(this.world, this.rng, this.effects, this.stress, this.ledger, audio);
    this.chaos = new ChaosFields(this.world, this.effects, this.rng, audio);
    this.vehicles = new VehicleWorkshop(this.world, this.effects, audio);
    this.scene = assembleScene(this, index);
    this.progress = challengeProgress(this, index);
  }

  step(dt, audible = true) {
    this.chaos.tick(dt);
    this.vehicles.tick(dt);
    this.blasts.tick(dt);
    this.world.step(dt);
    this.stress.tick(dt, audible ? this.audio : null, this.blasts);
    this.effects.tick(dt);
    this.ledger.tick(this.world.drainEvents());
    const next = challengeProgress(this, this.index);
    if (next.done && !this.progress.done && audible) this.audio?.play('success', .67);
    if (!this.progress.done) this.progress = next;
  }

  clear() {
    for (const body of this.world.bodies.slice()) {
      if (!body.fixed) this.world.removeBody(body, 'erased');
    }
    for (const joint of this.world.joints.slice()) this.world.removeJoint(joint);
    this.refs.car = null;
    this.refs.crane = null;
    this.effects.waves.length = 0;
    this.effects.particles.length = 0;
    this.blasts.queue.length = 0;
    this.blasts.shake = 0;
    this.ledger.baseline.clear();
    this.ledger.moved.clear();
    this.ledger.broken.clear();
    this.ledger.blasts = 0;
    this.ledger.lastGrade = null;
    this.stress.peak = 0;
    this.stress.current = 0;
    this.stress.brokenJoints = 0;
    this.progress = challengeProgress(this, this.index);
    this.vehicles.selected = null;
    this.vehicles.thrusters.length = 0;
    this.vehicles.vehicles.length = 0;
  }
}

const ICONS = {
  box: 'M4 7 12 3 20 7v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10',
  circle: 'M20 12a8 8 0 1 0-16 0 8 8 0 1 0 16 0 M12 9v6 M9 12h6',
  plank: 'M2 15 19 5l3 5L5 20z M6 16l3-2 M15 11l3-2',
  weld: 'M4 20l6-8 2 2-6 7z M13 8V4 M16 9l3-3 M17 13h4 M10 8 7 5',
  hinge: 'M2 16h5l4-5 M13 11l4-4h5 M15 11a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  rope: 'M3 6v1a9 9 0 0 0 18 0V6 M2 5h3 M19 5h3',
  spring: 'M2 12h3l2-6 3 12 3-12 3 12 2-6h4',
  thruster: 'M6 15 12 6l8-3-1 8-9 7z M7 18l-3 3 M5 14l-3 3 M13 17l-2 4 M14 10h2',
  bomb: 'M17 15a7 7 0 1 0-14 0 7 7 0 1 0 14 0 M13 9l3-4 3 1 M19 3l2-1 M21 8l2 1',
  erase: 'M4 13 13 4l8 8-8 8H9z M9 9l8 8 M13 20h8',
  hand: 'M7 18l-4-7 2-1 3 4V5a1 1 0 0 1 2 0v6-8a1 1 0 0 1 2 0v8-6a1 1 0 0 1 2 0v6-4a1 1 0 0 1 2 0v5l2-2 2 1-3 8-2 2h-5z',
  pause: 'M6 5h4v14H6z M14 5h4v14h-4z',
  slow: 'M20 13a8 8 0 1 0-16 0 8 8 0 1 0 16 0 M12 9v5l3 2 M10 2h4',
  magnet: 'M5 4h4v11a3 3 0 0 0 6 0V4h4v11a7 7 0 0 1-14 0z M5 9h4 M15 9h4',
};

const readNumber = value => String(Math.max(0, Math.round(value)));

class WorkshopInterface {
  constructor() {
    this.bench = document.querySelector('#bench');
    this.canvas = document.querySelector('#world');
    this.dialog = document.querySelector('#help');
    this.find = id => document.getElementById(id);
    this.sceneSelect = this.find('scene-select');
    this.camera = new SurveyCamera();
    this.audio = new WorkshopAudio();
    this.renderer = new CanvasWorkshop(this.canvas, this.camera);
    this.paused = false;
    this.slow = false;
    this.frozenShot = false;
    this.paletteOpen = false;
    this.resetSeed = 7;
    this.timeDebt = 0;
    this.lastFrame = performance.now();
    this.hudAt = 0;
    this.toolButtons = new Map();
    this.materialButtons = new Map();
    this.actions = this.createActions();
    this.createControls();
    this.renderer.legend(this.find('legend'));
    this.tools = new WorkshopTools(null, this.actions);
    this.input = new WorkbenchInput(this.canvas, this.camera, this.tools, this.actions);
    this.bindControls();
    this.resize();
    this.preset = readShot(location.search);
    this.load(this.preset?.scene ?? 1, this.preset?.seed ?? this.resetSeed);
    if (this.preset) this.takePreset(this.preset);
    this.render();
    if (this.preset) window.__shotReady = true;
    requestAnimationFrame(now => this.frame(now));
  }

  createActions() {
    return {
      pause: () => {
        this.paused = this.frozenShot ? false : !this.paused;
        this.frozenShot = false;
        this.updateHUD();
      },
      slow: () => {
        this.slow = !this.slow;
        this.updateHUD();
      },
      build: () => this.enterBuild(),
      detonate: () => this.detonate(),
      vision: () => {
        this.lab.stress.visible = !this.lab.stress.visible;
        this.updateHUD();
      },
      launch: () => this.launch(),
      flood: () => this.flood(),
      storm: () => {
        this.lab.chaos.storm();
        this.actions.run();
        this.setHint('Magnet storm active for 13 seconds. Steel follows the field.');
      },
      grid: () => {
        this.tools.grid = !this.tools.grid;
        this.updateHUD();
      },
      clear: () => {
        this.tools.cancel();
        this.lab.clear();
        this.setHint('Workbench cleared. The fixed terrain is ready for new parts.');
      },
      grade: () => this.grade(),
      reset: () => this.load(this.lab.index, this.resetSeed),
      palette: () => {
        this.paletteOpen = !this.paletteOpen;
        this.updateHUD();
      },
      help: () => this.openHelp(),
      closeHelp: () => {
        if (this.dialog.open) this.dialog.close();
      },
      helpOpen: () => this.dialog.open,
      mute: () => {
        this.audio.setMuted(!this.audio.muted);
        this.updateHUD();
      },
      home: () => this.camera.home(),
      run: () => {
        this.paused = false;
        this.frozenShot = false;
        this.updateHUD();
      },
      unlock: () => this.audio.unlock(),
      changed: message => this.setHint(message),
      wind: () => this.useField(() => this.lab.chaos.setWind(1), 'Crosswind active. Watch tall structures lean.'),
      zero: () => this.useField(() => this.lab.chaos.setZero(516, 390), 'Anti-gravity field placed at center.'),
      fireworks: () => this.useField(() => this.lab.chaos.setFireworks(), 'Fireworks queued above the workbench.'),
      snap: () => {
        this.tools.snap = !this.tools.snap;
        this.tools.grid = this.tools.grid || this.tools.snap;
        this.updateHUD();
      },
      buggy: () => {
        const spawn = this.freeVehicleSpace(480);
        this.lab.vehicles.build('buggy', spawn.x, spawn.y);
        this.lab.ledger.register();
        this.dialog.close();
        this.setHint('Moon Buggy placed. Use Left and Right to drive.');
      },
    };
  }

  createControls() {
    paintBrand(this.find('brandmark'));
    SCENES.forEach((scene, i) => {
      const option = document.createElement('option');
      option.value = i;
      option.textContent = scene.name;
      this.sceneSelect.append(option);
    });
    for (const [i, tool] of TOOL_RACK.entries()) {
      const button = document.createElement('button');
      const icon = document.createElement('canvas');
      icon.width = 24;
      icon.height = 24;
      icon.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = tool.label;
      const badge = document.createElement('kbd');
      badge.textContent = tool.key;
      button.title = tool.title + ' (' + tool.key + ') · ' + tool.tip;
      button.setAttribute('aria-label', tool.title);
      button.dataset.tool = tool.id;
      button.dataset.family = i < 3 ? 'stock' : i < 7 ? 'joint' : [7, 8, 13].includes(i) ? 'effect' : 'control';
      button.append(icon, label, badge);
      this.toolButtons.set(tool.id, button);
      this.find('tools').append(button);
    }
    for (const id of MATERIAL_KEYS) {
      const material = MATERIALS[id];
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = `linear-gradient(155deg,${material.light},${material.color} 48%,${material.shade})`;
      const button = document.createElement('button');
      button.className = 'stock';
      button.dataset.material = id;
      button.title = describeMaterial(id);
      button.append(swatch, material.name);
      this.materialButtons.set(id, button);
      this.find('materials').append(button);
    }
  }

  bindControls() {
    this.bench.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      this.audio.unlock();
      const { action, tool, material } = button.dataset;
      if (action) this.actions[action]?.();
      if (tool) this.tools.select(tool);
      if (material) this.tools.chooseMaterial(material);
      if (!this.dialog.open) this.canvas.focus({ preventScroll: true });
    });
    this.sceneSelect.addEventListener('change', () => {
      this.audio.unlock();
      this.load(Number(this.sceneSelect.value), this.resetSeed);
      this.canvas.focus({ preventScroll: true });
    });
    this.dialog.addEventListener('close', () => {
      this.paused = this.helpPaused;
      this.updateHUD();
    });
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.bench.style.transform = `scale(${Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT)})`;
  }

  load(index, seed) {
    const vision = this.lab?.stress.visible ?? true;
    this.input.reset();
    this.audio.nextCreak = 0;
    this.lab = new LabSimulation(index, seed, this.audio);
    this.lab.stress.visible = vision;
    this.tools.bind(this.lab);
    this.tools.selected = index === 2 || index === 0 ? 'plank' : index === 1 || index === 4 ? 'bomb' : index === 3 ? 'hand' : 'magnet';
    this.paletteOpen = index === 0 || index === 2;
    this.tools.grid = index === 0 || index === 2;
    this.paused = index === 0 || index === 2;
    this.frozenShot = false;
    this.timeDebt = 0;
    this.camera.home();
    const scene = this.lab.scene;
    this.sceneSelect.value = index;
    this.bench.style.setProperty('--accent', scene.accent);
    this.bench.dataset.theme = scene.theme;
    this.find('site-code').textContent = scene.subtitle.toUpperCase() + ' / ' + scene.category;
    this.find('scene-name').textContent = scene.name;
    this.find('objective').textContent = scene.mission;
    this.setHint(scene.detail);
  }

  takePreset(preset) {
    const staged = stageShot(this.lab, preset);
    this.tools.grid = staged.grid;
    this.tools.selected = staged.tool;
    this.paletteOpen = staged.palette;
    Object.assign(this.camera, staged.view);
    this.frozenShot = true;
    this.setHint(this.lab.scene.detail);
  }

  enterBuild() {
    this.paused = true;
    this.frozenShot = false;
    this.paletteOpen = true;
    this.tools.grid = true;
    if (!['plank', 'circle', 'box', 'weld', 'hinge', 'rope', 'spring'].includes(this.tools.selected)) {
      this.tools.select('plank');
    }
    this.setHint('Build paused. Place stock or connect parts, then press Space to test.');
  }

  detonate() {
    const count = this.lab.blasts.igniteAll();
    if (!count) {
      const p = this.tools.pointer ?? this.camera.unproject(478, 598);
      this.lab.blasts.charge(p.x, p.y);
    }
    this.actions.run();
    this.setHint(count ? `${count} fuse${count === 1 ? '' : 's'} lit. Stand back!` : 'Charge released.');
  }

  freeVehicleSpace(fallback) {
    if (!this.tools.pointer) return { x: fallback, y: FLOOR - 63 };
    const { x, y } = this.tools.pointer;
    return { x: clamp(x, 50, 960), y: clamp(y, 195, FLOOR - 54) };
  }

  launch() {
    let car = this.lab.vehicles.selected;
    if (!car || car.chassis.removed) {
      const spawn = this.freeVehicleSpace(this.lab.index === 3 ? 128 : 252);
      car = this.lab.vehicles.build('rocket', spawn.x, spawn.y);
      if (this.lab.index === 2 || this.lab.index === 3) this.lab.refs.car = car;
      this.lab.ledger.register();
    }
    this.lab.vehicles.launch(car, this.lab.index === 2 ? 4 : 2.3, this.lab.index === 2);
    this.actions.run();
    this.setHint(this.lab.index === 2 ? car.bp.name + ' driving across the span.' : car.bp.name + ' on full thrust.');
  }

  flood() {
    const water = this.lab.chaos.water;
    if (water) {
      water.target = Math.max(389, water.target - 53);
      this.setHint('Water rising. Try floating rubber or ice.');
    } else {
      this.lab.chaos.flood({ surface: 474, level: 627 });
      this.setHint('Pool flooded. Rubber and ice float, stone and steel sink.');
    }
    this.actions.run();
  }

  grade() {
    const grade = this.lab.ledger.grade();
    if (grade.letter === 'S' || grade.letter === 'A') this.audio.play('success', .55);
    this.setHint('Pip counted ' + grade.broken + ' broken and ' + grade.displaced + ' displaced parts.');
  }

  openHelp() {
    if (this.dialog.open) return;
    this.helpPaused = this.paused;
    this.paused = true;
    this.tools.cancel();
    this.dialog.showModal();
    this.updateHUD();
  }

  useField(apply, hint) {
    apply();
    this.dialog.close();
    this.helpPaused = false;
    this.actions.run();
    this.setHint(hint);
  }

  setHint(message) {
    this.find('tool-hint').textContent = message;
    this.updateHUD();
  }

  updateHUD() {
    const lab = this.lab;
    const grade = lab.ledger.lastGrade;
    const mode = this.frozenShot ? 'captured' : this.paused ? 'paused' : this.slow ? 'slow' : 'live';
    const speed = lab.vehicles.speed();
    const flight = lab.index === 2 || lab.index === 3;
    const field = lab.index === 5;
    this.bench.dataset.mode = mode;
    this.canvas.dataset.tool = this.tools.selected;
    this.find('clock').textContent = lab.world.time.toFixed(2) + ' s';
    this.find('hero-label').textContent = flight ? (lab.vehicles.selected?.wheels.some(wheel => wheel.touching) ? 'GROUND SPEED' : 'SPEED') : field ? 'FIELD NETWORK' : 'PEAK STRESS';
    const hero = this.find('hero-reading');
    hero.firstChild.textContent = readNumber(flight ? speed : field ? lab.chaos.magnets.length : lab.stress.peak * 100).padStart(flight || field ? 2 : 3, '0');
    hero.lastChild.textContent = flight ? 'KM/H' : field ? 'MAGNETS' : '%';
    this.find('second-label').textContent = flight ? 'PEAK STRESS' : field ? 'AFLOAT / WET' : 'PARTS BROKEN';
    this.find('third-label').textContent = flight ? 'BOOST' : field ? 'BLASTS' : 'COLLAPSE SCORE';
    this.find('second-reading').textContent = flight ? readNumber(lab.stress.peak * 100) + '%' :
      readNumber(field ? lab.chaos.wet.size : lab.ledger.broken.size).padStart(2, '0');
    this.find('third-reading').textContent = flight ? (lab.vehicles.selected?.thruster.burn > 0 ? 'ON' : 'OFF') :
      readNumber(field ? lab.ledger.blasts : lab.ledger.score).padStart(field ? 2 : 4, '0');
    const progress = this.find('progress');
    progress.textContent = lab.progress.done ? 'TEST CLEARED · ' + lab.progress.display : lab.progress.display;
    progress.classList.toggle('done', lab.progress.done);
    this.find('grade-panel').hidden = !grade;
    this.find('grade-letter').textContent = grade?.letter ?? '';
    this.find('grade-title').textContent = grade ? readNumber(grade.score) + ' POINTS' : '';
    this.find('pip-line').textContent = grade?.note ?? lab.scene.tip;
    this.renderer.portrait(this.find('pip'), grade?.letter ?? 'tip');
    this.find('palette-body').hidden = !this.paletteOpen;
    this.find('palette-toggle').textContent = this.paletteOpen ? '−' : '+';
    this.find('palette-toggle').setAttribute('aria-expanded', String(this.paletteOpen));
    this.find('material-info').textContent = describeMaterial(this.tools.material);
    this.find('mode').textContent = ({ captured: this.preset?.name === 'build' ? 'BUILD MODE · PAUSED' : 'TIME HELD · SPACE TO RESUME',
      paused: 'BUILD MODE · PAUSED', slow: 'SLOW-MO · ¼×', live: 'SIMULATION LIVE' })[mode];
    const zoom = Math.round(this.camera.zoom * 100);
    this.find('coordinates').textContent = `${this.tools.grid ? 'GRID ON · ' : ''}${zoom}% ZOOM`;
    this.find('sound').textContent = this.audio.muted ? 'Muted' : 'Sound';
    this.find('sound-icon').textContent = this.audio.muted ? '◖×' : '◖))';
    const states = { grid: this.tools.grid, vision: lab.stress.visible, mute: this.audio.muted, snap: this.tools.snap };
    for (const [action, state] of Object.entries(states)) {
      this.bench.querySelector(`[data-action="${action}"]`).setAttribute('aria-pressed', String(state));
    }
    for (const [id, button] of this.toolButtons) {
      const pressed = id === 'pause' ? this.paused || this.frozenShot : id === 'slow' ? this.slow : id === this.tools.selected;
      if (button.getAttribute('aria-pressed') !== String(pressed)) {
        button.setAttribute('aria-pressed', String(pressed));
        paintIcon(button.firstChild, ICONS[id], getComputedStyle(button).color);
      }
    }
    for (const [id, button] of this.materialButtons) button.setAttribute('aria-pressed', String(id === this.tools.material));
  }

  render() {
    this.renderer.draw(this.lab, this.lab.scene, this.tools, this.paused || this.frozenShot);
  }

  frame(now) {
    const elapsed = clamp((now - this.lastFrame) / 1000, 0, .06);
    this.lastFrame = now;
    if (!this.dialog.open) this.input.tick(elapsed);
    if (!this.paused && !this.frozenShot) {
      this.timeDebt += elapsed * (this.slow ? .25 : 1);
      while (this.timeDebt >= STEP) {
        this.lab.step(STEP);
        this.timeDebt -= STEP;
      }
    }
    if (now >= this.hudAt) {
      this.updateHUD();
      this.hudAt = now + 100;
    }
    this.render();
    requestAnimationFrame(next => this.frame(next));
  }
}

function paintIcon(canvas, path, color) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 1.55;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.stroke(new Path2D(path));
}

function paintBrand(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffcf70';
  ctx.fill(new Path2D('M2 21 21 2l19 19-19 19Z'));
  ctx.fillStyle = '#272532';
  ctx.fill(new Path2D('m10 23 7-8 5 1 3-4 7 8-5 6-6-3-4 7z'));
  ctx.fillStyle = '#b16d49';
  ctx.fill(new Path2D('m25 24 5 3-5 5-5-3z'));
}

if (typeof document !== 'undefined') new WorkshopInterface();
