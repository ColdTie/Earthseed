import * as THREE from 'three';
import { LOOK } from '../data/look';
import { NIGHT_LANTERN, NIGHT_MAGE, NIGHT_TRACK } from '../data/night';
import { PALETTE } from '../data/palette';
import { TUNING } from '../data/tuning';
import { WORDS } from '../data/words';
import { onTile } from '../engine/arena';
import { strengthShare } from '../engine/body';
import { dist } from '../engine/geometry';
import { nextLanternAt } from '../engine/night';
import { litOutline } from '../engine/sight';
import type { Actor, Arena, FightEvent, FightState, Intent, ShoveOutcome, Vec2 } from '../engine/types';
import { asleep, castPush, collapse, embrace, fallen, flinch, flung, held, idle, pickUp, rise, slump, strike, walk, type Stance } from './anim';
import { CameraRig } from './camera';
import { buildLights } from './lights';
import { buildAbel, setGemGlow, type AbelModel } from './models/abel';
import { buildBackdrop, type Backdrop } from './models/backdrop';
import { buildBranch, buildFamily, buildLantern, buildMage, buildShell, buildSoldier, LANTERN_DROP, SPEAR_LIE, SPEAR_MID, type SoldierStyle } from './models/people';
import { blendToward, setPose, type Pose, type Rig } from './models/rig';
import { buildScenery, groundHeight, toScene, type Scenery } from './models/scenery';
import { createRenderer, fitRenderer } from './renderer';

type Mode =
  | { kind: 'idle' }
  | { kind: 'walk'; run?: boolean }
  | { kind: 'clip'; pose: (u: number) => Pose; u: number }
  | { kind: 'fallen'; stir: boolean }
  | { kind: 'flung' }
  | { kind: 'collapse' }
  | { kind: 'embrace' }
  | { kind: 'asleep' }
  /** Locked in the gem's hold. */
  | { kind: 'held' };

interface ActorView {
  id: string;
  kind: Actor['kind'];
  rig: Rig;
  stance: Stance;
  mode: Mode;
  pos: THREE.Vector3;
  yaw: number;
  sink: number;
  proxy: THREE.Mesh;
}

/** Engine facing (radians in the ground plane) to a scene yaw for a figure that faces +z. */
const yawOf = (theta: number) => Math.atan2(Math.cos(theta), -Math.sin(theta));
const yawToward = (from: Vec2, to: Vec2) => yawOf(Math.atan2(to.y - from.y, to.x - from.x));

interface Tween {
  dur: number;
  t: number;
  update: (u: number) => void;
  done: () => void;
}

export interface PickHit {
  /** An actor id, 'branch', or 'ground'. */
  thing: string;
  ground: Vec2;
}

const OUTCOME_COLOR: Record<ShoveOutcome, string> = {
  river: '#6fc7e6',
  edge: '#e07b5a',
  tree: '#e0b24a',
  collide: '#e0b24a',
  knockedDown: '#f3e2a6',
  moved: '#f7f1e1',
};

export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  private readonly scenery: Scenery;
  private readonly backdrop: Backdrop;
  private readonly actors = new Map<string, ActorView>();
  private readonly abel: AbelModel;
  private readonly branch: THREE.Group;
  private readonly shell: THREE.Mesh;
  private readonly branchProxy: THREE.Mesh;
  private readonly markers = new THREE.Group();
  private readonly ghost = new THREE.Group();
  private readonly hover = new THREE.Group();
  private readonly pulses = new THREE.Group();
  private readonly fx = new THREE.Group();
  /** Night: the ground the lantern lights, drawn from where the lantern is this frame. */
  private readonly pool = new THREE.Group();
  private poolFrom: Vec2 | null = null;
  private poolFlash = 0;
  private lantern: ReturnType<typeof buildLantern> | null = null;
  /** Night: the young soldier's spear, and where the lantern and the spear sit in his hands. */
  private spear: THREE.Group | null = null;
  private readonly grips = new Map<THREE.Object3D, { hand: THREE.Object3D; position: THREE.Vector3; rotation: THREE.Euler }>();
  /** Night: the gem's hold on the mage, drawn as threads; `level` eases toward `target`, `pulse` flashes when Abel lends it strength. */
  /** Night: the gem's hold on the mage, drawn as threads; `last` while it is on its last turn. */
  private readonly mind = { group: new THREE.Group(), lines: [] as THREE.Line[], level: 0, target: 0, pulse: 0, last: false };
  /** The ground point under the pointer, so a crown over it can fade. */
  private cursor: Vec2 | null = null;
  private readonly night: boolean;
  private readonly arena: Arena;
  private tweens: Tween[] = [];
  private time = 0;
  /** Real seconds, for the backdrop (not sped up by ?fast). */
  private bgTime = 0;
  /** Off until the shaders have compiled in the background, so the page shows at once. */
  private drawing = false;
  /** Frame errors already reported: a bad frame is logged once and never stops the game. */
  private readonly frameErrors = new Set<string>();
  private flare = 0;
  private share = 1;
  private shake = 0;
  speed = 1;
  /** Called for each line the story says; resolves when the player has read it. */
  onSay: (line: string) => Promise<void> = async () => {};
  onBeat: (beat: FightState['beat']) => void = () => {};
  /** Abel's turn begins partway through the events (the soldiers have moved). */
  onTurn: (turn: number, fight: boolean, hold?: number) => void = () => {};
  onDrain: (amount: number, reason: string) => void = () => {};

  constructor(private readonly container: HTMLElement, state: FightState) {
    this.renderer = createRenderer(container);
    const a = state.arena;
    this.arena = a;
    this.night = state.mission === 'night';
    const bounds = [a.minX, a.maxX].flatMap((x) => [a.minY, a.maxY].flatMap((y) => [-1.6, 2.4].map((h) => ({ x, y: h, z: -y }))));
    this.rig = new CameraRig(bounds);
    for (const l of buildLights(14, this.night)) this.scene.add(l);
    this.scenery = buildScenery(a);
    this.scene.add(this.scenery.group, this.pool, this.markers, this.ghost, this.hover, this.pulses, this.fx);
    this.backdrop = safeBackdrop(a, this.night);
    this.scene.add(this.backdrop.group);
    this.scene.fog = new THREE.Fog(this.night ? PALETTE.nightHaze : PALETTE.haze, LOOK.backdrop.fogNear, LOOK.backdrop.fogFar);
    if (this.night) {
      this.renderer.toneMappingExposure = LOOK.night.exposure;
      this.buildThreads();
    }

    this.abel = buildAbel();
    this.branch = buildBranch();
    this.shell = buildShell();
    this.shell.visible = false;
    this.branch.add(this.shell);
    this.branchProxy = proxyMesh(0.5, 0.4);
    this.branchProxy.userData.thing = 'branch';
    this.scene.add(this.branchProxy);

    for (const actor of state.actors) {
      let rig: Rig;
      let stance: Stance;
      if (actor.kind === 'abel') {
        rig = this.abel.rig;
        stance = 'abel';
      } else if (actor.kind === 'soldier') {
        const style = actor.id as SoldierStyle;
        const built = buildSoldier(style);
        rig = built.rig;
        stance = style === 'spearman' ? (this.night ? 'soldierLantern' : 'soldierSpear') : 'soldierSword';
        if (this.night && actor.id === NIGHT_LANTERN) {
          // The lantern hangs from his raised left hand, straight down; the spear stays in his right.
          this.lantern = buildLantern();
          this.lantern.group.position.set(0, -0.06, 0.02);
          this.lantern.group.rotation.x = 0.45;
          rig.joints.handL.add(this.lantern.group);
          this.spear = built.weapon;
          for (const g of [this.lantern.group, this.spear]) this.grips.set(g, { hand: g.parent!, position: g.position.clone(), rotation: g.rotation.clone() });
        }
      } else if (actor.kind === 'mage') {
        rig = buildMage();
        stance = 'mage';
      } else {
        rig = buildFamily(actor.id as 'father' | 'mother' | 'sister');
        stance = actor.id as Stance;
      }
      const proxy = proxyMesh(0.36, 1.75);
      proxy.userData.thing = actor.id;
      this.scene.add(rig.root, proxy);
      const v: ActorView = { id: actor.id, kind: actor.kind, rig, stance, mode: { kind: 'idle' }, pos: toScene(actor.pos.x, actor.pos.y), yaw: yawOf(actor.facing), sink: 0, proxy };
      this.actors.set(actor.id, v);
      setPose(rig, idle(stance, 0));
    }
    this.sync(state);
    this.resize();
    addEventListener('resize', () => this.resize());
    // An embedded page can change size without a window resize.
    if ('ResizeObserver' in window) new ResizeObserver(() => this.resize()).observe(container);
    let last = performance.now();
    const frame = (now: number) => {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      try {
        this.tick(dt);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!this.frameErrors.has(msg)) {
          this.frameErrors.add(msg);
          console.error(err);
        }
      }
    };
    requestAnimationFrame(frame);
    // Let the page paint first, then compile the shaders off the main thread where the browser can.
    requestAnimationFrame(() => setTimeout(() => this.compileThenDraw(), 0));
  }

  private compileThenDraw(): void {
    const draw = () => {
      this.drawing = true;
    };
    // Without parallel compiling, the shaders compile on the first draw either way; the page has painted by now.
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) return draw();
    setTimeout(draw, LOOK.render.compileWaitSeconds * 1000);
    try {
      this.rig.update(0, this.aspect() ?? 1);
      this.renderer.compileAsync(this.scene, this.rig.camera).then(draw, draw);
    } catch {
      draw();
    }
  }

  /** Width over height of the view, or null while it has no size (hidden, or not laid out yet). */
  private aspect(): number | null {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return w > 0 && h > 0 ? w / h : null;
  }

  private resize(): void {
    fitRenderer(this.renderer, this.container);
  }

  // ---------- frame ----------

  private tick(rawDt: number): void {
    const dt = rawDt * this.speed;
    this.time += dt;
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const u = Math.min(1, tw.t / tw.dur);
      tw.update(u);
      if (u >= 1) {
        this.tweens = this.tweens.filter((x) => x !== tw);
        tw.done();
      }
    }
    for (const v of this.actors.values()) {
      let pose: Pose;
      switch (v.mode.kind) {
        case 'idle':
          pose = idle(v.stance, this.time + v.id.length);
          break;
        case 'walk':
          pose = walk(v.stance, this.time * (v.mode.run ? LOOK.anim.runCycle : LOOK.anim.walkCycle));
          break;
        case 'clip':
          pose = v.mode.pose(v.mode.u);
          break;
        case 'fallen':
          pose = fallen(this.time, v.mode.stir);
          break;
        case 'flung':
          pose = flung();
          break;
        case 'collapse':
          pose = collapse();
          break;
        case 'embrace':
          pose = embrace(this.time);
          break;
        case 'asleep':
          pose = asleep(this.time + v.id.length);
          break;
        case 'held':
          pose = held(this.time + v.id.length);
          break;
      }
      blendToward(v.rig, pose, rawDt * this.speed, v.mode.kind === 'clip' ? 22 : 10);
      v.rig.root.position.set(v.pos.x, v.pos.y - v.sink, v.pos.z);
      v.rig.root.rotation.y = v.yaw;
      v.proxy.position.set(v.pos.x, v.pos.y + 0.9, v.pos.z);
    }
    setGemGlow(this.abel, this.share, this.time, this.flare);
    this.flare = Math.max(0, this.flare - rawDt * 1.2);
    (this.shell.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.7 + 0.35 * Math.sin(this.time * 6);
    this.scenery.animate(this.time);
    if (this.night) {
      this.updatePool(rawDt);
      this.updateThreads(rawDt);
    }
    this.bgTime += rawDt;
    this.backdrop.animate(this.bgTime);
    for (const p of this.pulses.children) {
      const s = 1 + 0.12 * Math.sin(this.time * 4);
      p.scale.set(s, s, s);
      ((p as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.25 * Math.sin(this.time * 4);
    }
    for (const m of this.markers.children) {
      if (m.userData.spin) m.rotation.y += rawDt * 1.5;
    }
    const aspect = this.aspect();
    if (aspect === null) return;
    this.rig.update(rawDt, aspect);
    this.fadeCanopies(rawDt);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - rawDt * 3);
      const s = this.shake * 0.08;
      this.rig.camera.position.x += (Math.random() - 0.5) * s;
      this.rig.camera.position.y += (Math.random() - 0.5) * s;
    }
    if (this.drawing) this.renderer.render(this.scene, this.rig.camera);
  }

  private tween(dur: number, update: (u: number) => void): Promise<void> {
    return new Promise((done) => this.tweens.push({ dur: Math.max(0.001, dur), t: 0, update, done }));
  }

  private view(id: string): ActorView {
    const v = this.actors.get(id);
    if (!v) throw new Error(`no view ${id}`);
    return v;
  }

  // ---------- state ----------

  /** Put every figure where the engine says, in the pose its state calls for. */
  sync(s: FightState): void {
    this.share = strengthShare(s);
    for (const a of s.actors) {
      const v = this.view(a.id);
      v.pos.copy(toScene(a.pos.x, a.pos.y, groundHeight(s.arena, a.pos.x, a.pos.y)));
      v.yaw = yawOf(a.facing);
      const lying = a.state === 'dazed' || a.state === 'out' || a.state === 'dead';
      const gone = a.state === 'swept' || a.state === 'fell' || a.state === 'fled';
      v.rig.root.visible = !gone;
      v.proxy.visible = !gone;
      // A man who faded out as he ran may be back after a restart.
      if (!gone) unfade(v.rig.root);
      this.scenery.fold(a.id, a.state === 'asleep' ? 0 : 1);
      if (a.state === 'asleep') v.mode = { kind: 'asleep' };
      else if (a.kind === 'abel') {
        v.stance = s.hasBranch ? 'abelArmed' : 'abel';
        if (s.beat === 'lost') v.mode = { kind: 'collapse' };
        else v.mode = { kind: 'idle' };
      } else if (lying) v.mode = { kind: 'fallen', stir: a.state === 'dazed' };
      else if (s.beat === 'won' && a.kind === 'family') v.mode = { kind: 'embrace' };
      else if (a.kind === 'mage' && s.hold > 0) v.mode = { kind: 'held' };
      else v.mode = { kind: 'idle' };
      v.sink = 0;
    }
    if (this.night) {
      this.placeGear(s);
      this.mind.target = threadLevel(s.hold);
      this.mind.last = s.hold === 1;
    }
    // The branch: on the ground, in Abel's hand, or not in this mission at all.
    const b = s.arena.branchPos;
    this.branch.visible = s.hasBranch || b !== null;
    this.branchProxy.visible = this.branch.visible;
    if (s.hasBranch) {
      if (this.branch.parent !== this.abel.grip) this.abel.grip.add(this.branch);
      this.branch.position.set(0, 0, 0);
      this.branch.rotation.set(0, 0, 0);
      this.branchProxy.position.copy(this.view('abel').pos).add(new THREE.Vector3(0, 0.9, 0));
    } else if (b) {
      if (this.branch.parent !== this.scene) this.scene.add(this.branch);
      this.branch.position.copy(toScene(b.x, b.y, 0.04));
      this.branch.rotation.set(0, 2.2, 0);
      this.branchProxy.position.copy(toScene(b.x, b.y, 0.2));
      // Point the ground branch along +z rotated, centred on its spot.
      this.branch.position.add(new THREE.Vector3(-Math.sin(2.2) * 0.4, 0, -Math.cos(2.2) * 0.4));
    }
    this.shell.visible = s.shellOn;
    this.showIntents(s);
  }

  // ---------- intents ----------

  private showIntents(s: FightState): void {
    clear(this.markers);
    if (s.beat === 'hiding') return this.showApproach(s);
    if (s.beat !== 'fight') return;
    for (const intent of s.intents) this.markers.add(this.intentMarker(s, intent));
  }

  /**
   * Night: where the men walk next, where the lantern's light will fall when they get there (a
   * dashed outline), and the rest of the way they will come, as the gem feels it (teal).
   */
  private showApproach(s: FightState): void {
    for (const intent of s.intents) this.markers.add(this.intentMarker(s, intent));
    const next = nextLanternAt(s);
    if (next) this.markers.add(outlineLoop(s.arena, litOutline(s.arena, next), PALETTE.advance, LOOK.night.nextOpacity, LOOK.night.nextDash));
    const ahead = NIGHT_TRACK.spearman.slice(s.stop + 1);
    const trail = new THREE.Group();
    for (let k = 1; k < ahead.length; k++) trail.add(groundLine(ahead[k - 1]!, ahead[k]!, PALETTE.ward, LOOK.night.trailOpacity));
    for (const p of ahead.slice(1)) {
      const ring = flatRing(0.12, 0.18, PALETTE.ward, LOOK.night.trailOpacity);
      ring.position.copy(toScene(p.x, p.y, 0.05));
      trail.add(ring);
    }
    trail.name = 'trail';
    this.markers.add(trail);
  }

  // ---------- night: the lantern's light ----------

  /** Redraw the lit ground whenever the lantern has moved, and let a flash die away. */
  private updatePool(dt: number): void {
    const v = this.actors.get(NIGHT_LANTERN);
    const set = this.lantern !== null && this.lantern.group.parent === this.scene;
    const carried = v && v.rig.root.visible && v.mode.kind !== 'fallen';
    if (!v || (!carried && !set)) {
      clear(this.pool);
      this.poolFrom = null;
      return;
    }
    // Carried, the light is reckoned from where he stands, as the rules reckon it; set down, from where it rests.
    const rest = set ? this.lantern!.group.getWorldPosition(new THREE.Vector3()) : null;
    const from = rest ? { x: rest.x, y: -rest.z } : { x: v.pos.x, y: -v.pos.z };
    const flashing = this.poolFlash > 0;
    if (!this.poolFrom || dist(from, this.poolFrom) > 0.01 || flashing) {
      this.poolFrom = from;
      this.drawPool(from, 1 + this.poolFlash);
    }
    if (this.lantern) {
      this.lantern.light.intensity = LOOK.night.lanternIntensity * (1 + this.poolFlash);
      this.lantern.panes.emissiveIntensity = LOOK.night.paneGlow * (1 + this.poolFlash);
    }
    this.poolFlash = Math.max(0, this.poolFlash - dt * LOOK.night.flashFade);
  }

  private drawPool(from: Vec2, gain: number): void {
    for (const c of this.pool.children) disposeDeep(c);
    clear(this.pool);
    const N = LOOK.night;
    const outline = litOutline(this.arena, from);
    const reach = TUNING.night.lanternReach;
    const rings = 4;
    const col = new THREE.Color(PALETTE.litPool);
    const pos: number[] = [];
    const rgba: number[] = [];
    const vert = (x: number, y: number) => {
      const t = Math.min(1, dist(from, { x, y }) / reach);
      const alpha = Math.min(1, (N.poolCentreOpacity + (N.poolEdgeOpacity - N.poolCentreOpacity) * t) * gain);
      pos.push(x, groundHeight(this.arena, x, y) + 0.035, -y);
      rgba.push(col.r, col.g, col.b, alpha);
    };
    const at = (p: Vec2, k: number) => ({ x: from.x + ((p.x - from.x) * k) / rings, y: from.y + ((p.y - from.y) * k) / rings });
    for (let i = 0; i < outline.length; i++) {
      const p = outline[i]!;
      const q = outline[(i + 1) % outline.length]!;
      for (let k = 0; k < rings; k++) {
        const a0 = at(p, k), a1 = at(p, k + 1), b0 = at(q, k), b1 = at(q, k + 1);
        // Wound to face up in scene space.
        if (k > 0) for (const c of [a0, b1, b0]) vert(c.x, c.y);
        for (const c of [a0, a1, b1]) vert(c.x, c.y);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
    const fan = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
    );
    fan.renderOrder = 1;
    fan.name = 'litPool';
    const rim = outlineLoop(this.arena, outline, PALETTE.litPool, Math.min(1, N.poolRimOpacity * gain));
    rim.name = 'litRim';
    this.pool.add(fan, rim);
  }

  /** The young soldier's lantern and spear: in his hands, or on the ground beside him once he sleeps. */
  private placeGear(s: FightState): void {
    const carrier = s.actors.find((a) => a.id === NIGHT_LANTERN);
    if (!carrier) return;
    if (carrier.state === 'asleep') return this.setGearDown(carrier.pos, carrier.facing);
    for (const [g, grip] of this.grips) {
      if (g.parent !== grip.hand) grip.hand.add(g);
      g.position.copy(grip.position);
      g.rotation.copy(grip.rotation);
    }
  }

  /** Asleep, he has set his lantern down on his left and laid his spear along his right. */
  private setGearDown(p: Vec2, facing: number): void {
    const beside = (side: number, along: number, lift: number): THREE.Vector3 => {
      const a = facing + side * (Math.PI / 2);
      const x = p.x + Math.cos(a) * LOOK.night.gearSide + Math.cos(facing) * along;
      const y = p.y + Math.sin(a) * LOOK.night.gearSide + Math.sin(facing) * along;
      return toScene(x, y, groundHeight(this.arena, x, y) + lift);
    };
    if (this.lantern) {
      this.scene.add(this.lantern.group);
      this.lantern.group.position.copy(beside(1, 0, LANTERN_DROP));
      this.lantern.group.rotation.set(0, 0, 0);
    }
    if (this.spear) {
      this.scene.add(this.spear);
      this.spear.position.copy(beside(-1, -SPEAR_MID, SPEAR_LIE));
      this.spear.rotation.set(0, yawOf(facing), 0);
    }
  }

  // ---------- night: the gem's hold ----------

  private buildThreads(): void {
    // Drawn over everything, trees included: the hold is mind to mind, not through the air.
    const mat = new THREE.LineBasicMaterial({ color: PALETTE.ward, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false });
    for (let k = 0; k < LOOK.night.threads; k++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(THREAD_POINTS * 3), 3));
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.renderOrder = 4;
      this.mind.lines.push(line);
      this.mind.group.add(line);
    }
    this.mind.group.visible = false;
    this.scene.add(this.mind.group);
  }

  /** Threads from Abel's gem to the mage's head, arcing and swaying, bright while the hold is strong. */
  private updateThreads(dt: number): void {
    const m = this.mind;
    m.level += (m.target - m.level) * (1 - Math.exp(-dt * 5));
    m.pulse = Math.max(0, m.pulse - dt * 1.5);
    const mage = this.actors.get(NIGHT_MAGE);
    m.group.visible = m.level > 0.01 && !!mage && mage.rig.root.visible;
    if (!m.group.visible || !mage) return;
    const from = this.abel.gem.getWorldPosition(new THREE.Vector3());
    const to = mage.rig.joints.head.getWorldPosition(new THREE.Vector3());
    const flicker = m.last ? 0.25 * Math.sin(this.time * 17) : 0;
    const mat = m.lines[0]!.material as THREE.LineBasicMaterial;
    mat.opacity = Math.min(1, LOOK.night.threadOpacity * m.level * (0.8 + 0.2 * Math.sin(this.time * 3) + flicker) + m.pulse);
    const side = new THREE.Vector3(to.z - from.z, 0, from.x - to.x).normalize();
    const p = new THREE.Vector3();
    m.lines.forEach((line, k) => {
      const pos = line.geometry.attributes.position as THREE.BufferAttribute;
      const phase = k * 1.7;
      const sway = (k - (m.lines.length - 1) / 2) * 0.22;
      for (let i = 0; i < THREAD_POINTS; i++) {
        const u = i / (THREAD_POINTS - 1);
        const bow = Math.sin(u * Math.PI);
        p.lerpVectors(from, to, u);
        p.y += bow * LOOK.night.threadArc * (0.7 + 0.3 * Math.sin(this.time * 1.3 + phase));
        p.addScaledVector(side, bow * (sway + 0.08 * Math.sin(this.time * 2.1 + phase + u * 6)));
        pos.setXYZ(i, p.x, p.y, p.z);
      }
      pos.needsUpdate = true;
    });
  }

  /** A spell's word, rising from Abel in teal as he says it. */
  private sayWord(word: string): void {
    const A = LOOK.anim;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.font = 'italic 600 72px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = PALETTE.gemDeep;
    g.shadowBlur = 18;
    g.fillStyle = PALETTE.ward;
    g.fillText(word, 256, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(A.wordWidth, A.wordWidth / 4, 1);
    sprite.renderOrder = 10;
    const start = this.view('abel').pos.clone().setY(this.view('abel').pos.y + A.wordHeight);
    sprite.position.copy(start);
    this.fx.add(sprite);
    void this.tween(A.wordSeconds, (u) => {
      sprite.position.copy(start).setY(start.y + u * A.wordRise);
      mat.opacity = u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85;
    }).then(() => {
      this.fx.remove(sprite);
      tex.dispose();
      mat.dispose();
    });
  }

  /** Teal motes drifting along an arc from `from` to `to`. */
  private drift(from: THREE.Vector3, to: THREE.Vector3, seconds: number): Promise<void> {
    const mat = new THREE.MeshBasicMaterial({ color: PALETTE.ward, transparent: true, depthWrite: false, toneMapped: false });
    const geo = new THREE.SphereGeometry(0.05, 6, 4);
    const mid = from.clone().lerp(to, 0.5);
    mid.y += LOOK.night.threadArc;
    const motes = Array.from({ length: 12 }, (_, k) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(from);
      this.fx.add(m);
      return { m, lag: (k / 12) * 0.4, side: (Math.random() - 0.5) * 0.5 };
    });
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    return this.tween(seconds, (u) => {
      for (const p of motes) {
        const k = Math.min(1, Math.max(0, (u - p.lag) / 0.6));
        a.lerpVectors(from, mid, k);
        b.lerpVectors(mid, to, k);
        p.m.position.lerpVectors(a, b, k);
        p.m.position.x += p.side * Math.sin(k * Math.PI);
      }
      mat.opacity = u < 0.85 ? 0.95 : 0.95 * (1 - (u - 0.85) / 0.15);
    }).then(() => {
      for (const p of motes) this.fx.remove(p.m);
      geo.dispose();
      mat.dispose();
    });
  }

  /** Fade any tree crown that hides someone, or the ground under the pointer, from the camera. */
  private fadeCanopies(dt: number): void {
    const canopies = this.scenery.canopies;
    if (canopies.length === 0) return;
    const inv = this.rig.camera.matrixWorldInverse;
    const points: THREE.Vector3[] = [];
    for (const v of this.actors.values()) if (v.rig.root.visible) points.push(v.pos.clone().setY(v.pos.y + 1).applyMatrix4(inv));
    if (this.cursor) points.push(toScene(this.cursor.x, this.cursor.y, 0.4).applyMatrix4(inv));
    const k = 1 - Math.exp(-LOOK.night.canopyFadeSpeed * dt);
    for (const c of canopies) {
      const cv = c.centre.clone().applyMatrix4(inv);
      // In view space the camera looks down −z: smaller z is farther away.
      const hides = points.some((p) => Math.hypot(p.x - cv.x, p.y - cv.y) < c.radius && p.z < cv.z + c.radius * 0.5);
      const mat = c.mesh.material as THREE.MeshStandardMaterial;
      mat.opacity += ((hides ? LOOK.night.canopyFade : 1) - mat.opacity) * k;
      mat.depthWrite = mat.opacity > 0.97;
    }
  }

  private intentMarker(s: FightState, intent: Intent): THREE.Object3D {
    const g = new THREE.Group();
    const who = s.actors.find((a) => a.id === intent.actor)!;
    // A charge draws its path as a solid line, so it reads apart from an ordinary step.
    if (intent.kind === 'swing') {
      // Where the blow will land: stand outside this ring.
      const disc = flatDisc(TUNING.soldier.swingZone, PALETTE.danger, 0.22);
      disc.position.copy(toScene(intent.at.x, intent.at.y, 0.04));
      const ring = flatRing(TUNING.soldier.swingZone - 0.06, TUNING.soldier.swingZone, PALETTE.danger, 0.85);
      ring.position.copy(disc.position).add(new THREE.Vector3(0, 0.005, 0));
      g.add(disc, ring, intent.rush ? chargeLine(who.pos, intent.at, PALETTE.danger, 0.9) : groundLine(who.pos, intent.at, PALETTE.danger, 0.7));
      const sword = swordIcon();
      sword.position.copy(toScene(intent.at.x, intent.at.y, 0.06));
      g.add(sword);
    } else if (intent.kind === 'advance') {
      g.add(intent.rush ? chargeLine(who.pos, intent.to, PALETTE.advance, 0.9) : groundLine(who.pos, intent.to, PALETTE.advance, 0.75));
      const end = flatRing(0.18, 0.26, PALETTE.advance, 0.8);
      end.position.copy(toScene(intent.to.x, intent.to.y, 0.05));
      g.add(end);
    } else if (intent.kind === 'dazed') {
      const stars = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), new THREE.MeshBasicMaterial({ color: '#ffe28a' }));
        st.position.set(Math.cos((k * Math.PI * 2) / 3) * 0.3, 0, Math.sin((k * Math.PI * 2) / 3) * 0.3);
        stars.add(st);
      }
      stars.position.copy(toScene(who.pos.x, who.pos.y, 0.55));
      stars.userData.spin = true;
      g.add(stars);
    }
    g.userData.intent = intent;
    return g;
  }

  // ---------- hover, pulses, ghosts ----------

  /** Soft pulsing rings under things that can be clicked right now. */
  setPulses(s: FightState, ids: string[]): void {
    clear(this.pulses);
    for (const id of ids) {
      const p = id === 'branch' ? (s.hasBranch ? null : s.arena.branchPos) : s.actors.find((a) => a.id === id)?.pos;
      if (!p) continue;
      const ring = flatRing(0.5, 0.58, PALETTE.ward, 0.5);
      ring.position.copy(toScene(p.x, p.y, 0.05));
      this.pulses.add(ring);
    }
  }

  setHover(s: FightState, thing: string | null): void {
    clear(this.hover);
    if (!thing || thing === 'ground') return;
    const p = thing === 'branch' ? (s.hasBranch ? s.actors.find((a) => a.kind === 'abel')!.pos : s.arena.branchPos) : s.actors.find((a) => a.id === thing)?.pos;
    if (!p) return;
    const ring = flatRing(0.48, 0.6, '#fff7e0', 0.95);
    ring.position.copy(toScene(p.x, p.y, 0.06));
    this.hover.add(ring);
  }

  /** Show how far Abel can still walk. */
  showWalkRange(center: Vec2 | null, radius: number): void {
    const old = this.hover.getObjectByName('walkRange');
    if (old) this.hover.remove(old);
    if (!center || radius < 0.05) return;
    const r = flatRing(radius - 0.03, radius, PALETTE.walk, 0.55);
    r.name = 'walkRange';
    r.position.copy(toScene(center.x, center.y, 0.03));
    this.hover.add(r);
  }

  clearGhost(): void {
    clear(this.ghost);
  }

  /** A walk path, a shove path, and where everyone ends up. `bad` marks a walk into danger, `warn` one the danger will reach. */
  showGhost(opts: { walkFrom?: Vec2; walkTo?: Vec2; shove?: { from: Vec2; to: Vec2; outcome: ShoveOutcome }; bad?: boolean; warn?: boolean }): void {
    clear(this.ghost);
    if (opts.walkFrom && opts.walkTo && dist(opts.walkFrom, opts.walkTo) > 0.05) {
      const c = opts.bad ? PALETTE.danger : opts.warn ? PALETTE.advance : PALETTE.walk;
      this.ghost.add(groundLine(opts.walkFrom, opts.walkTo, c, 0.9, true));
      const end = ghostFigure(c);
      end.position.copy(toScene(opts.walkTo.x, opts.walkTo.y, 0));
      this.ghost.add(end);
    }
    if (opts.shove) {
      const c = OUTCOME_COLOR[opts.shove.outcome];
      this.ghost.add(groundLine(opts.shove.from, opts.shove.to, c, 0.95, true));
      const end = ghostFigure(c);
      end.position.copy(toScene(opts.shove.to.x, opts.shove.to.y, opts.shove.outcome === 'river' ? -0.2 : 0));
      if (opts.shove.outcome !== 'moved') end.rotation.x = -1.2;
      this.ghost.add(end);
    }
  }

  // ---------- picking ----------

  private readonly ray = new THREE.Raycaster();

  pick(clientX: number, clientY: number): PickHit | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.rig.camera);
    const proxies = [...[...this.actors.values()].map((v) => v.proxy), this.branchProxy].filter((p) => p.visible);
    const hits = this.ray.intersectObjects(proxies, false);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const pt = new THREE.Vector3();
    const onGround = this.ray.ray.intersectPlane(plane, pt);
    const ground = onGround ? { x: pt.x, y: -pt.z } : { x: 0, y: 0 };
    this.cursor = onGround ? ground : null;
    if (hits.length) {
      // Overlapping figures: take the one whose body is nearest the cursor on screen.
      let best = hits[0]!.object;
      let bestD = Infinity;
      for (const h of hits) {
        const c = h.object.position.clone().project(this.rig.camera);
        const d = Math.hypot(c.x - ndc.x, (c.y - ndc.y) * 0.5);
        if (d < bestD) {
          bestD = d;
          best = h.object;
        }
      }
      return { thing: String(best.userData.thing), ground };
    }
    return onGround ? { thing: 'ground', ground } : null;
  }

  /** Screen position of a thing, for placing the action menu. */
  screenOf(s: FightState, thing: string): { x: number; y: number } {
    const onGround = thing === 'branch' && !s.hasBranch ? s.arena.branchPos : null;
    const p = onGround ?? s.actors.find((a) => a.id === (thing === 'branch' ? 'abel' : thing))!.pos;
    const v = toScene(p.x, p.y, onGround ? 0.15 : 1.1).project(this.rig.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  /** Screen position of a ground point. */
  screenOfGround(x: number, y: number): { x: number; y: number } {
    const v = toScene(x, y, 0).project(this.rig.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  // ---------- playback ----------

  /** Play the events of one action, then settle on the final state. */
  async play(events: FightEvent[], after: FightState): Promise<void> {
    clear(this.markers);
    this.clearGhost();
    clear(this.hover);
    clear(this.pulses);
    for (const e of events) await this.playOne(e, after);
    this.sync(after);
  }

  private async playOne(e: FightEvent, after: FightState): Promise<void> {
    const A = LOOK.anim;
    switch (e.type) {
      case 'walk': {
        const v = this.view(e.actor);
        const from = toScene(e.from.x, e.from.y, groundHeight(after.arena, e.from.x, e.from.y));
        const to = toScene(e.to.x, e.to.y, groundHeight(after.arena, e.to.x, e.to.y));
        v.yaw = yawToward(e.from, e.to);
        v.mode = { kind: 'walk', run: !!e.run };
        const speed = e.run ? A.runSpeed : v.kind === 'abel' ? A.walkSpeed : A.soldierWalkSpeed;
        await this.tween(dist(e.from, e.to) / speed, (u) => v.pos.lerpVectors(from, to, u));
        v.mode = { kind: 'idle' };
        return;
      }
      case 'flee': {
        // He runs for the edge and fades out over his last metres on the tile: gone, not fallen.
        const v = this.view(e.actor);
        const edge = tileExit(after.arena, e.from, e.to);
        const from = toScene(e.from.x, e.from.y, groundHeight(after.arena, e.from.x, e.from.y));
        const to = toScene(edge.x, edge.y, groundHeight(after.arena, edge.x, edge.y));
        const d = dist(e.from, edge);
        const fadeFrom = Math.max(0, 1 - A.fleeFadeMetres / Math.max(d, 1e-6));
        v.yaw = yawToward(e.from, edge);
        v.mode = { kind: 'walk', run: true };
        await this.tween(d / A.runSpeed, (u) => {
          v.pos.lerpVectors(from, to, u);
          if (u > fadeFrom) fadeTo(v.rig.root, 1 - (u - fadeFrom) / (1 - fadeFrom));
        });
        v.rig.root.visible = false;
        v.proxy.visible = false;
        v.mode = { kind: 'idle' };
        return;
      }
      case 'pickUp': {
        const v = this.view('abel');
        let grabbed = false;
        await this.tween(A.pickUpSeconds, (u) => {
          v.mode = { kind: 'clip', pose: pickUp, u };
          if (u > 0.5 && !grabbed) {
            grabbed = true;
            this.abel.grip.add(this.branch);
            this.branch.position.set(0, 0, 0);
            this.branch.rotation.set(0, 0, 0);
            v.stance = 'abelArmed';
          }
        });
        v.mode = { kind: 'idle' };
        return;
      }
      case 'shellForms': {
        this.shell.visible = true;
        this.flare = 1.5;
        this.shake = 1;
        await this.tween(0.25, (u) => this.shell.scale.set(0.11 * (0.3 + u), 0.11 * (0.3 + u), 0.42 * (0.3 + u)));
        return;
      }
      case 'shellReleased': {
        // A spell turned off, not a branch dropped: the gem flares and the ward breaks up into teal motes.
        this.flare = 0.8;
        this.burst(this.branch.getWorldPosition(new THREE.Vector3()), PALETTE.ward, 10);
        await this.tween(0.4, (u) => {
          const k = 1 - u;
          this.shell.scale.set(0.11 * (1 + u), 0.11 * (1 + u), 0.42 * (1 + u * 0.3));
          (this.shell.material as THREE.MeshStandardMaterial).opacity = 0.38 * k;
        });
        this.shell.visible = false;
        this.shell.scale.set(0.11, 0.11, 0.42);
        (this.shell.material as THREE.MeshStandardMaterial).opacity = 0.38;
        return;
      }
      case 'strike': {
        const v = this.view(e.actor);
        const t = this.view(e.target);
        const tAfter = after.actors.find((a) => a.id === e.target)!;
        v.yaw = Math.atan2(t.pos.x - v.pos.x, t.pos.z - v.pos.z);
        let hitDone = false;
        await this.tween(A.strikeSeconds, (u) => {
          v.mode = { kind: 'clip', pose: (x) => strike(x, 'branch'), u };
          if (u > 0.62 && !hitDone) {
            hitDone = true;
            this.shake = e.shelled ? 0.8 : 0.3;
            this.burst(t.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), e.shelled ? PALETTE.ward : '#fff3d6', e.shelled ? 14 : 6);
            t.yaw = Math.atan2(v.pos.x - t.pos.x, v.pos.z - t.pos.z);
            t.mode = e.result === 'up' ? { kind: 'clip', pose: flinch, u: 0 } : { kind: 'fallen', stir: false };
          }
          if (hitDone && t.mode.kind === 'clip') t.mode.u = Math.min(1, (u - 0.62) / 0.38);
        });
        v.mode = { kind: 'idle' };
        if (tAfter.state === 'up') t.mode = { kind: 'idle' };
        return;
      }
      case 'push': {
        const me = this.view('abel');
        const t = this.view(e.target);
        me.yaw = Math.atan2(t.pos.x - me.pos.x, t.pos.z - me.pos.z);
        await this.tween(A.castSeconds * 0.5, (u) => (me.mode = { kind: 'clip', pose: castPush, u: u * 0.4 }));
        this.wave(me.pos, t.pos);
        this.flare = 0.6;
        const from = toScene(e.from.x, e.from.y, 0);
        const to = toScene(e.to.x, e.to.y, 0);
        const d = dist(e.from, e.to);
        t.yaw = yawToward(e.to, e.from);
        t.mode = { kind: 'flung' };
        await this.tween(Math.max(0.25, d / A.shoveSpeed), (u) => {
          me.mode = { kind: 'clip', pose: castPush, u: 0.4 + u * 0.6 };
          t.pos.lerpVectors(from, to, u);
          t.pos.y = Math.sin(u * Math.PI) * Math.min(0.8, d * 0.12);
        });
        me.mode = { kind: 'idle' };
        if (e.outcome === 'river') {
          this.splash(t.pos);
          t.mode = { kind: 'fallen', stir: true };
          // Carried downstream and under.
          const start = t.pos.clone();
          await this.tween(1.4, (u) => {
            t.pos.set(start.x + u * 3.5, -0.25 - u * 0.2, start.z - u * 0.4);
            t.sink = u * 0.4;
          });
          t.rig.root.visible = false;
        } else if (e.outcome === 'edge') {
          const start = t.pos.clone();
          await this.tween(0.6, (u) => t.pos.set(start.x, -u * u * 4, start.z));
          t.rig.root.visible = false;
        } else if (e.outcome === 'moved' && !e.knockout) {
          t.mode = { kind: 'idle' };
        } else {
          // Knocked out cold he lies still; only knocked flat, he stirs.
          this.shake = e.knockout ? 0.8 : 0.5;
          if (e.outcome === 'tree' && e.other) this.shakeTree(e.other);
          this.burst(t.pos.clone().add(new THREE.Vector3(0, 0.6, 0)), '#ffe9b0', e.knockout ? 14 : 8);
          t.mode = { kind: 'fallen', stir: !e.knockout };
          if (e.outcome === 'collide' && e.other) {
            const o = this.actors.get(e.other);
            if (o && o.kind === 'soldier') o.mode = { kind: 'fallen', stir: true };
          }
        }
        await this.tween(0.25, () => {});
        return;
      }
      case 'swing': {
        const v = this.view(e.actor);
        const me = this.view('abel');
        const at = toScene(e.at.x, e.at.y, 0);
        v.yaw = Math.atan2(at.x - v.pos.x, at.z - v.pos.z);
        let landed = false;
        await this.tween(A.swingSeconds, (u) => {
          v.mode = { kind: 'clip', pose: (x) => strike(x, 'sword'), u };
          if (u > 0.62 && !landed) {
            landed = true;
            if (e.hit) {
              this.shake = 0.6;
              this.burst(me.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), PALETTE.danger, 8);
              me.mode = { kind: 'clip', pose: flinch, u: 0 };
            } else {
              this.burst(at.clone().add(new THREE.Vector3(0, 0.1, 0)), '#d8cbb0', 5);
            }
          }
          if (landed && e.hit && me.mode.kind === 'clip') me.mode.u = Math.min(1, (u - 0.62) / 0.38);
        });
        v.mode = { kind: 'idle' };
        if (e.hit) me.mode = { kind: 'idle' };
        return;
      }
      case 'drain': {
        this.share = Math.max(0, this.share - e.amount / after.actors.find((a) => a.kind === 'abel')!.maxStrength);
        this.onDrain(e.amount, e.reason);
        if (e.reason === 'shell') this.flare = 0.5;
        return;
      }
      case 'say':
        await this.onSay(e.line);
        return;
      case 'beat':
        if (e.beat === 'lost') this.view('abel').mode = { kind: 'collapse' };
        this.onBeat(e.beat);
        return;
      case 'turn':
        this.onTurn(e.turn, e.fight, e.hold);
        return;
      case 'wake': {
        // He sits up out of his blanket and gets to his feet; the gem glows.
        const v = this.view(e.actor);
        const stance = v.stance;
        this.flare = 1;
        await this.tween(LOOK.night.riseSeconds, (u) => {
          v.mode = { kind: 'clip', pose: (x) => rise(x, stance), u };
          this.scenery.fold(e.actor, Math.min(1, u * 1.6));
        });
        v.mode = { kind: 'idle' };
        return;
      }
      case 'word':
        this.sayWord(WORDS[e.word].word);
        return;
      case 'hold': {
        // The gem flares and seizes the mage: threads run from it to his head, and he goes rigid.
        const t = this.view(e.target);
        this.flare = 1.4;
        this.mind.target = 1;
        this.burst(t.rig.joints.head.getWorldPosition(new THREE.Vector3()), PALETTE.ward, 12);
        t.mode = { kind: 'held' };
        await this.tween(LOOK.night.holdSeconds, () => {});
        return;
      }
      case 'holdBroken': {
        // The threads snap and the mage shakes himself free.
        const t = this.view(e.target);
        this.mind.target = 0;
        this.mind.level = 0;
        this.burst(t.rig.joints.head.getWorldPosition(new THREE.Vector3()), PALETTE.pressure, 14);
        this.shake = 0.5;
        t.mode = { kind: 'idle' };
        await this.tween(LOOK.night.holdSeconds, () => {});
        return;
      }
      case 'lend': {
        // Abel's strength runs into the gem, and the threads blaze.
        this.flare = 1.2;
        this.mind.pulse = 1;
        this.burst(this.abel.gem.getWorldPosition(new THREE.Vector3()), PALETTE.ward, 8);
        await this.tween(LOOK.night.holdSeconds, () => {});
        return;
      }
      case 'sleep': {
        // Abel reaches out; a teal haze drifts to the young soldier, who sinks down asleep and sets his lantern down.
        const me = this.view('abel');
        const t = this.view(e.target);
        const tAfter = after.actors.find((a) => a.id === e.target)!;
        me.yaw = Math.atan2(t.pos.x - me.pos.x, t.pos.z - me.pos.z);
        await this.tween(A.castSeconds * 0.5, (u) => (me.mode = { kind: 'clip', pose: castPush, u: u * 0.4 }));
        this.flare = 0.8;
        await this.drift(this.abel.gem.getWorldPosition(new THREE.Vector3()), t.rig.joints.head.getWorldPosition(new THREE.Vector3()), LOOK.night.driftSeconds);
        me.mode = { kind: 'idle' };
        const stance = t.stance;
        let down = false;
        await this.tween(LOOK.night.slumpSeconds, (u) => {
          t.mode = { kind: 'clip', pose: (x) => slump(x, stance), u };
          if (u > 0.45 && !down) {
            down = true;
            this.setGearDown(tAfter.pos, tAfter.facing);
          }
        });
        t.mode = { kind: 'asleep' };
        return;
      }
      case 'caught': {
        // The lantern swings onto him and flares; both men turn on him.
        const at = toScene(e.at.x, e.at.y, groundHeight(after.arena, e.at.x, e.at.y));
        for (const v of this.actors.values()) {
          if (v.kind === 'soldier' || v.kind === 'mage') v.yaw = Math.atan2(at.x - v.pos.x, at.z - v.pos.z);
        }
        this.poolFlash = 1;
        this.shake = 0.5;
        const ring = flatRing(0.45, 0.6, PALETTE.danger, 0.95);
        ring.position.copy(at).setY(at.y + 0.06);
        this.fx.add(ring);
        this.burst(this.view(e.by).pos.clone().add(new THREE.Vector3(0, 1.9, 0)), PALETTE.danger, 8);
        await this.tween(LOOK.night.caughtSeconds, (u) => ring.scale.setScalar(1 + u * 0.6));
        this.fx.remove(ring);
        return;
      }
    }
  }

  // ---------- effects ----------

  private burst(at: THREE.Vector3, color: string, n: number): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    const bits: { m: THREE.Mesh; v: THREE.Vector3 }[] = [];
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.05, 0), mat);
      m.position.copy(at);
      this.fx.add(m);
      bits.push({ m, v: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).multiplyScalar(2.5) });
    }
    void this.tween(0.5, (u) => {
      for (const b of bits) {
        b.m.position.addScaledVector(b.v, 0.016);
        b.v.y -= 0.12;
        b.m.rotation.x += 0.2;
      }
      mat.opacity = 1 - u;
    }).then(() => bits.forEach((b) => this.fx.remove(b.m)));
  }

  private wave(from: THREE.Vector3, to: THREE.Vector3): void {
    const dir = to.clone().sub(from).setY(0);
    const len = dir.length();
    const ringMat = new THREE.MeshBasicMaterial({ color: PALETTE.pressure, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    for (let k = 0; k < 3; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 4, 18), ringMat);
      ring.lookAt(dir);
      this.fx.add(ring);
      void this.tween(0.35 + k * 0.08, (u) => {
        ring.position.copy(from).addScaledVector(dir.clone().normalize(), 0.4 + u * len).setY(1.1 - u * 0.2);
        const s = 1 + u * 1.6;
        ring.scale.set(s, s, s);
        ringMat.opacity = 0.8 * (1 - u);
      }).then(() => this.fx.remove(ring));
    }
  }

  private splash(at: THREE.Vector3): void {
    this.burst(at.clone().setY(-0.1), PALETTE.foam, 18);
    const ring = flatRing(0.2, 0.3, PALETTE.foam, 0.9);
    ring.position.copy(at).setY(-0.15);
    this.fx.add(ring);
    void this.tween(0.8, (u) => {
      ring.scale.setScalar(1 + u * 4);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - u);
    }).then(() => this.fx.remove(ring));
  }

  private shakeTree(id: string): void {
    const tree = this.scenery.trees.get(id);
    if (!tree) return;
    const base = tree.rotation.z;
    void this.tween(0.6, (u) => (tree.rotation.z = base + Math.sin(u * 20) * 0.04 * (1 - u)));
  }
}

// ---------- small builders ----------

function clear(g: THREE.Group): void {
  for (const c of [...g.children]) g.remove(c);
}

/** The last point still on the tile along a straight run from `from` toward `to`. */
function tileExit(a: FightState['arena'], from: Vec2, to: Vec2): Vec2 {
  const steps = Math.max(1, Math.ceil(dist(from, to) / 0.05));
  let last = { ...from };
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const p = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    if (!onTile(a, p)) break;
    last = p;
  }
  return last;
}

/**
 * Fade a figure toward clear. Figures share their materials, so each mesh gets its own copy;
 * `unfade` puts the shared ones back.
 */
function fadeTo(root: THREE.Object3D, opacity: number): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (!o.userData.ownMaterial) {
      o.userData.ownMaterial = o.material;
      o.userData.ownShadow = o.castShadow;
      const m = (o.material as THREE.Material).clone();
      m.transparent = true;
      o.material = m;
      o.castShadow = false;
    }
    (o.material as THREE.Material).opacity = Math.max(0, Math.min(1, opacity));
  });
}

function unfade(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.userData.ownMaterial) return;
    (o.material as THREE.Material).dispose();
    o.material = o.userData.ownMaterial as THREE.Material;
    o.castShadow = o.userData.ownShadow as boolean;
    delete o.userData.ownMaterial;
    delete o.userData.ownShadow;
  });
}

function proxyMesh(r: number, h: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), new THREE.MeshBasicMaterial({ visible: false }));
  return m;
}

function flatRing(inner: number, outer: number, color: string, opacity: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 2;
  return m;
}

function flatDisc(r: number, color: string, opacity: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

/** A line of dashes along the ground. */
function groundLine(a: Vec2, b: Vec2, color: string, opacity: number, solid = false): THREE.Object3D {
  const g = new THREE.Group();
  const d = dist(a, b);
  if (d < 0.05) return g;
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const step = solid ? 0.2 : 0.3;
  const n = Math.floor(d / step);
  // Laid flat, a plane's own x axis points along ground (cos, sin): toScene flips y into -z.
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(step * 0.6, 0.07), mat);
    dash.rotation.x = -Math.PI / 2;
    dash.rotation.z = ang;
    dash.position.copy(toScene(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 0.05));
    dash.renderOrder = 3;
    g.add(dash);
  }
  return g;
}

/** One unbroken stripe along the ground: a charge, unlike the dashes of an ordinary step. */
function chargeLine(a: Vec2, b: Vec2, color: string, opacity: number): THREE.Object3D {
  const g = new THREE.Group();
  const d = dist(a, b);
  if (d < 0.05) return g;
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(d, 0.09), mat);
  strip.rotation.x = -Math.PI / 2;
  strip.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
  strip.position.copy(toScene((a.x + b.x) / 2, (a.y + b.y) / 2, 0.05));
  strip.renderOrder = 3;
  g.add(strip);
  return g;
}

/** A translucent stand-in body showing where someone ends up. */
function ghostFigure(color: string): THREE.Object3D {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.0, 3, 8), mat);
  body.position.y = 0.7;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), mat);
  head.position.y = 1.45;
  g.add(body, head, flatRing(0.3, 0.42, color, 0.8));
  return g;
}

function swordIcon(): THREE.Object3D {
  const mat = new THREE.MeshBasicMaterial({ color: PALETTE.danger, transparent: true, opacity: 0.9, depthWrite: false });
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.5), mat);
  const guard = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.06), mat);
  guard.position.y = -0.18;
  g.add(blade, guard);
  g.rotation.x = -Math.PI / 2;
  g.rotation.z = Math.PI / 4;
  g.renderOrder = 4;
  return g;
}

/** Points along each thread of the gem's hold. */
const THREAD_POINTS = 24;

/** How bright the threads burn for the turns the hold has left: none, faint and flickering, then strong. */
const threadLevel = (hold: number): number => (hold <= 0 ? 0 : Math.min(1, LOOK.night.threadFloor + LOOK.night.threadPerTurn * hold));

/** A closed line along the ground through `points`: solid, or dashed when `dash` (metres) is given. */
function outlineLoop(a: Arena, points: Vec2[], color: string, opacity: number, dash?: number): THREE.Object3D {
  const pos: number[] = [];
  for (const p of [...points, points[0]!]) pos.push(p.x, groundHeight(a, p.x, p.y) + 0.045, -p.y);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mat = dash
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: dash, gapSize: dash * 0.7, depthWrite: false })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const line = new THREE.Line(geo, mat);
  if (dash) line.computeLineDistances();
  line.renderOrder = 3;
  return line;
}

function disposeDeep(o: THREE.Object3D): void {
  o.traverse((x) => {
    if (x instanceof THREE.Mesh || x instanceof THREE.Line) {
      x.geometry.dispose();
      (x.material as THREE.Material).dispose();
    }
  });
}

/** The world around the tile is scenery: if it cannot be built, the game goes on without it. */
function safeBackdrop(a: FightState['arena'], night: boolean): Backdrop {
  try {
    return buildBackdrop(a, night);
  } catch (err) {
    console.warn('Backdrop skipped:', err);
    return { group: new THREE.Group(), animate: () => {} };
  }
}
