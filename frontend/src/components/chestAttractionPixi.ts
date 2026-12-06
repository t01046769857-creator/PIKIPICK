import { gsap } from 'gsap';
import { AdvancedBloomFilter } from 'pixi-filters/advanced-bloom';
import { Application, Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js';
import bodyUrl from '../assets/treasure/chest-attraction-v1/chest-body.png';
import interiorUrl from '../assets/treasure/chest-attraction-v1/chest-interior.png';
import lidClosedUrl from '../assets/treasure/chest-attraction-v1/chest-lid-closed.png';
import lidOpenUrl from '../assets/treasure/chest-attraction-v1/chest-lid-open.png';
import masterClosedUrl from '../assets/treasure/chest-attraction-v1/chest-master-closed.png';
import openingVfxUrl from '../assets/treasure/chest-attraction-v1/chest-opening-vfx.png';
import shadowUrl from '../assets/treasure/chest-attraction-v1/chest-shadow.png';
import { CHEST_ARTBOARD, CHEST_LAYOUT, getChestClosedAlphaTransform, getChestContainTransform, getChestDrawOrder, type ChestDrawLayer, type ChestRenderState } from './chestAttractionGeometry';

export type ChestPose = 'closed' | 'open' | 'master';

export interface ChestLayerOptions {
  interior: boolean;
  light: boolean;
  shadow: boolean;
  bloom: boolean;
  particles: boolean;
  debug: boolean;
}

export interface ChestAttractionRenderOptions {
  fitMode?: 'contain' | 'closed-alpha';
  closedAlphaWidth?: number;
  closedAlphaBottomInset?: number;
}

const DEFAULT_LAYERS: ChestLayerOptions = {
  interior: true,
  light: true,
  shadow: true,
  bloom: true,
  particles: true,
  debug: false,
};

export class ChestAttractionPixi {
  private readonly app: Application;
  private readonly host: HTMLElement;
  private readonly renderOptions: ChestAttractionRenderOptions;
  private readonly root = new Container();
  private readonly world = new Container();
  private readonly shadow: Sprite;
  private readonly interior: Sprite;
  private readonly closedLid: Sprite;
  private readonly openLid: Sprite;
  private readonly body: Sprite;
  private readonly master: Sprite;
  private readonly vfx: Sprite;
  private readonly particles = new Container();
  private readonly magic = new Container();
  private readonly rays = new Graphics();
  private readonly trail = new Graphics();
  private readonly magicParticles: Graphics[] = [];
  private readonly magicBloom = new AdvancedBloomFilter({ threshold: 0.75, bloomScale: 0.2, brightness: 1, blur: 2, quality: 2 });
  private readonly debug = new Graphics();
  private readonly interiorClip = new Graphics();
  private readonly closedPivot = new Container();
  private readonly openPivot = new Container();
  private readonly bloom = new AdvancedBloomFilter({ threshold: 0.62, bloomScale: 0.26, brightness: 1, blur: 2, quality: 2 });
  private readonly particleShapes: Graphics[] = [];
  private readonly resizeObserver: ResizeObserver;
  private animation?: gsap.core.Timeline;
  private rewardIdle?: gsap.core.Timeline;
  private layerOptions = { ...DEFAULT_LAYERS };
  private renderPose: ChestRenderState = 'closed';
  private destroyed = false;

  private constructor(host: HTMLElement, app: Application, sprites: Record<string, Sprite>, renderOptions: ChestAttractionRenderOptions) {
    this.host = host;
    this.app = app;
    this.renderOptions = renderOptions;
    this.shadow = sprites.shadow;
    this.interior = sprites.interior;
    this.closedLid = sprites.closedLid;
    this.openLid = sprites.openLid;
    this.body = sprites.body;
    this.master = sprites.master;
    this.vfx = sprites.vfx;

    this.app.stage.addChild(this.root);
    this.root.addChild(this.world);
    this.world.addChild(this.shadow);
    this.interiorClip
      .rect(CHEST_LAYOUT.interiorClip.x, CHEST_LAYOUT.interiorClip.y, CHEST_LAYOUT.interiorClip.width, CHEST_LAYOUT.interiorClip.height)
      .fill({ color: 0xffffff });
    this.interior.mask = this.interiorClip;
    this.world.addChild(this.interior, this.interiorClip);
    this.world.addChild(this.openPivot, this.closedPivot, this.body, this.master, this.vfx, this.particles, this.debug);
    this.world.addChild(this.magic);
    this.magic.zIndex = 75;
    this.magic.addChild(this.rays, this.trail);
    this.magic.blendMode = 'add';
    this.closedPivot.addChild(this.closedLid);
    this.openPivot.addChild(this.openLid);
    this.configureCoordinates();
    this.createParticles();
    this.setPose('closed');
    this.applyLayerOptions(this.layerOptions);
    this.resizeObserver = new ResizeObserver(() => this.resizeScene());
    this.resizeObserver.observe(host);
    this.resizeScene();
  }

  static async create(host: HTMLElement, renderOptions: ChestAttractionRenderOptions = {}): Promise<ChestAttractionPixi> {
    const app = new Application();
    await app.init({
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      resizeTo: host,
      preference: 'webgl',
      powerPreference: 'high-performance',
    });

    try {
      const [shadowTexture, interiorTexture, closedTexture, openTexture, bodyTexture, masterTexture, vfxTexture] = await Promise.all([
        Assets.load<Texture>(shadowUrl),
        Assets.load<Texture>(interiorUrl),
        Assets.load<Texture>(lidClosedUrl),
        Assets.load<Texture>(lidOpenUrl),
        Assets.load<Texture>(bodyUrl),
        Assets.load<Texture>(masterClosedUrl),
        Assets.load<Texture>(openingVfxUrl),
      ]);
      const sprites = {
        shadow: new Sprite(shadowTexture),
        interior: new Sprite(interiorTexture),
        closedLid: new Sprite(closedTexture),
        openLid: new Sprite(openTexture),
        body: new Sprite(bodyTexture),
        master: new Sprite(masterTexture),
        vfx: new Sprite(vfxTexture),
      };
      const scene = new ChestAttractionPixi(host, app, sprites, renderOptions);
      host.appendChild(app.canvas);
      return scene;
    } catch (error) {
      app.destroy({ removeView: true }, { children: true, texture: false, textureSource: false });
      throw error;
    }
  }

  private configureCoordinates(): void {
    this.shadow.position.set(CHEST_LAYOUT.shadowOffset.x, CHEST_LAYOUT.shadowOffset.y);
    this.interior.position.set(CHEST_LAYOUT.interiorOffset.x, CHEST_LAYOUT.interiorOffset.y);
    this.body.position.set(CHEST_LAYOUT.bodyOffset.x, CHEST_LAYOUT.bodyOffset.y);
    this.master.position.set(CHEST_LAYOUT.bodyOffset.x, CHEST_LAYOUT.bodyOffset.y);
    this.vfx.position.set(CHEST_LAYOUT.bodyOffset.x, CHEST_LAYOUT.bodyOffset.y);

    // Rotate the closed lid around the rear seam. The supplied open pose has
    // separate hinge barrels at source y=900; both poses meet at world y=704.
    this.closedPivot.pivot.set(CHEST_LAYOUT.closedLidPivot.x, CHEST_LAYOUT.closedLidPivot.y);
    this.closedPivot.position.set(CHEST_LAYOUT.hingeWorld.x, CHEST_LAYOUT.hingeWorld.y);
    this.openPivot.pivot.set(CHEST_LAYOUT.openLidSourceHinge.x, CHEST_LAYOUT.openLidSourceHinge.y);
    this.openPivot.position.set(CHEST_LAYOUT.openLidPosition.x, CHEST_LAYOUT.openLidPosition.y);
    this.world.sortableChildren = true;
    this.applyPoseDrawOrder('closed');
  }

  private createParticles(): void {
    const colors = [0xffd56c, 0xfff3b0, 0xf89e65, 0xffffff, 0xf2bcff];
    for (let index = 0; index < 30; index += 1) {
      const star = new Graphics()
        .star(0, 0, index % 3 === 0 ? 4 : 5, 4 + (index % 5) * 1.3, 1.8 + (index % 3) * 0.4)
        .fill({ color: colors[index % colors.length] });
      star.alpha = 0;
      star.visible = false;
      this.particleShapes.push(star);
      this.particles.addChild(star);
      const mote = new Graphics();
      const color = colors[index % colors.length];
      mote.circle(0, 0, 12,).fill({ color, alpha: 0.12 });
      if (index % 3 === 0) mote.star(0, 0, 4, 8, 1.4).fill({ color, alpha: 0.9 });
      else if (index % 3 === 1) mote.star(0, 0, 5, 6, 2.7).fill({ color, alpha: 0.9 });
      else mote.circle(0, 0, 3).fill({ color, alpha: 0.9 });
      mote.alpha = 0;
      this.magicParticles.push(mote);
      this.magic.addChild(mote);
    }
    for (let i = 0; i < 7; i += 1) {
      const x = 330 + i * 100;
      this.rays.moveTo(627, 700).lineTo(x, 140 + Math.abs(i - 3) * 70).lineTo(x + 48, 165 + Math.abs(i - 3) * 70).closePath().fill({ color: i % 2 ? 0xffdb8b : 0xffedbd, alpha: 0.1 });
    }
    this.rays.alpha = 0;
  }

  private resizeScene(): void {
    if (this.destroyed) return;
    const rect = this.host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.app.renderer.resize(rect.width, rect.height, this.app.renderer.resolution);
    const fit = this.renderOptions.fitMode === 'closed-alpha'
      ? getChestClosedAlphaTransform(rect.width, rect.height, this.renderOptions.closedAlphaWidth, this.renderOptions.closedAlphaBottomInset)
      : getChestContainTransform(rect.width, rect.height);
    this.root.scale.set(fit.scale);
    this.root.position.set(fit.x, fit.y);
  }

  setPose(pose: ChestPose, preserveReward = false): void {
    this.animation?.kill();
    this.animation = undefined;
    if (!preserveReward) {
      this.rewardIdle?.kill();
      this.rewardIdle = undefined;
      this.body.tint = 0xffffff;
      this.openLid.tint = 0xffffff;
      this.interior.tint = 0xffffff;
    }
    this.closedPivot.rotation = 0;
    this.closedPivot.scale.set(1, 1);
    this.closedPivot.alpha = 1;
    this.openPivot.rotation = 0;
    this.openPivot.scale.set(1, 1);
    this.openPivot.alpha = 1;
    this.body.position.set(CHEST_LAYOUT.bodyOffset.x, CHEST_LAYOUT.bodyOffset.y);
    this.vfx.alpha = 0;
    this.rays.alpha = 0;
    this.trail.clear();
    this.magicParticles.forEach((particle) => { particle.alpha = 0; });
    this.particleShapes.forEach((particle) => {
      particle.alpha = 0;
      particle.visible = false;
    });
    this.master.visible = pose === 'master';
    this.body.visible = pose !== 'master';
    this.closedPivot.visible = pose === 'closed';
    this.openPivot.visible = pose === 'open';
    this.renderPose = pose;
    this.applyPoseDrawOrder(pose);
    this.syncInteriorVisibility();
  }

  private applyPoseDrawOrder(state: ChestRenderState): void {
    const layerToObject = (layer: ChestDrawLayer) => {
      switch (layer) {
        case 'shadow': return this.shadow;
        case 'interior': return this.interior;
        case 'closed-lid': return this.closedPivot;
        case 'open-lid': return this.openPivot;
        case 'body': return this.body;
        case 'master': return this.master;
        case 'vfx': return this.vfx;
        case 'particles': return this.particles;
        case 'debug': return this.debug;
      }
    };
    getChestDrawOrder(state).forEach((layer, index) => {
      layerToObject(layer).zIndex = index * 10;
    });
    this.world.sortChildren();
  }

  private syncInteriorVisibility(): void {
    const canShowInterior = this.layerOptions.interior && (this.renderPose === 'opening' || this.renderPose === 'open');
    this.interior.visible = canShowInterior;
    if (!canShowInterior) this.interior.alpha = 0;
    else if (this.renderPose === 'open') this.interior.alpha = 1;
  }

  setLayerOptions(options: ChestLayerOptions): void {
    this.layerOptions = { ...options };
    this.applyLayerOptions(this.layerOptions);
  }

  private applyLayerOptions(options: ChestLayerOptions): void {
    this.shadow.visible = options.shadow;
    this.syncInteriorVisibility();
    this.vfx.visible = options.light;
    this.particles.visible = options.particles;
    this.magic.visible = options.light || options.particles;
    this.rays.visible = options.light;
    this.trail.visible = options.particles;
    this.magicParticles.forEach((particle) => { particle.visible = options.particles; });
    this.debug.clear();
    if (options.debug) {
      const hinge = CHEST_LAYOUT.hingeWorld;
      this.debug.moveTo(hinge.x - 34, hinge.y).lineTo(hinge.x + 34, hinge.y).stroke({ color: 0x21b8ad, width: 3 });
      this.debug.moveTo(hinge.x, hinge.y - 34).lineTo(hinge.x, hinge.y + 34).stroke({ color: 0xff5360, width: 3 });
      this.debug.circle(hinge.x, hinge.y, 11).stroke({ color: 0xffffff, width: 3 });
      this.debug.rect(0, 0, CHEST_ARTBOARD.width, CHEST_LAYOUT.frame.height).stroke({ color: 0x3786ff, alpha: 0.45, width: 2 });
    }
    this.vfx.filters = options.bloom ? [this.bloom] : [];
    this.magic.filters = options.bloom ? [this.magicBloom] : [];
  }

  playOpening(badge: HTMLElement, onComplete: () => void, enhanced = false): void {
    this.setPose('closed');
    this.master.visible = false;
    this.vfx.alpha = 0;
    badge.style.visibility = 'visible';
    const halo = badge.querySelector<HTMLElement>('.chest-attraction-lab__badge-halo');
    const orbits = badge.querySelectorAll<HTMLElement>('.chest-attraction-lab__badge-orbit');
    gsap.set(badge, { autoAlpha: 0, yPercent: 105, scale: 0.48, rotation: 0, clipPath: 'inset(0 0 62% 0)', transformOrigin: '50% 50%' });
    if (halo) gsap.set(halo, { opacity: 0, scale: 0.6 });
    gsap.set(orbits, { opacity: 0, rotation: 0, scaleX: 1, scaleY: 0.8 });

    const timeline = gsap.timeline({ onComplete: () => {
      if (enhanced) this.startRewardIdle(badge, halo, orbits);
      onComplete();
    } });
    this.animation = timeline;
    timeline
      .to(this.body.position, { x: 2, duration: 0.07, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0)
      .to(this.closedPivot, { rotation: -0.012, duration: 0.07, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0)
      .to(this.vfx, { alpha: 0.68, duration: 0.38, ease: 'sine.out' }, 0.28)
      .call(() => {
        this.renderPose = 'opening';
        this.applyPoseDrawOrder('opening');
        this.syncInteriorVisibility();
      }, [], 0.67)
      .set(this.openPivot, { visible: true, alpha: 0 }, 0.67)
      .set(this.openPivot.scale, { y: 0.96 }, 0.67)
      .to(this.closedPivot.scale, { y: 0.055, duration: 0.26, ease: 'power2.in' }, 0.67)
      .to(this.closedPivot, { alpha: 0, duration: 0.08, ease: 'none' }, 0.84)
      .to(this.openPivot, { alpha: 1, duration: 0.23, ease: 'power2.out' }, 0.84)
      .to(this.openPivot.scale, { y: 1, duration: 0.23, ease: 'power2.out' }, 0.84)
      .to(this.interior, { alpha: 0.92, duration: 0.25, ease: 'sine.out' }, 0.92)
      .to(this.vfx, { alpha: 0.88, duration: 0.18, ease: 'sine.out' }, 1.08)
      .call(() => {
        if (enhanced) {
          this.body.tint = 0xe6e3e9;
          this.openLid.tint = 0xe6e3e9;
          this.interior.tint = 0xe6e3e9;
        }
      }, [], 1.12)
      .to(badge, { autoAlpha: 1, clipPath: 'inset(0 0 0% 0)', duration: 0.27, ease: 'sine.out' }, 0.99)
      .to(badge, { yPercent: -3, scale: 1.04, duration: 0.57, ease: 'back.out(1.5)' }, 1.08)
      .to(badge, { yPercent: 0, scale: 1, duration: 0.48, ease: 'bounce.out' }, 1.65)
      .to(this.vfx, { alpha: 0.12, duration: 0.55, ease: 'sine.inOut' }, 1.72);

    if (halo) timeline.to(halo, { opacity: 0.85, scale: 1.15, duration: 0.55, ease: 'sine.out' }, 1.12)
      .to(halo, { opacity: 0.28, scale: 1, duration: 1.1, ease: 'sine.inOut' }, 1.75);
    timeline.to(orbits, { opacity: 0.75, duration: 0.4, ease: 'sine.out' }, 1.3);

    if (enhanced) this.addMagicEffects(timeline);
    else if (this.layerOptions.particles) this.addParticleBursts(timeline);
    if (this.layerOptions.light) this.vfx.visible = true;
  }

  private startRewardIdle(badge: HTMLElement, halo: HTMLElement | null, orbits: NodeListOf<HTMLElement>): void {
    this.rewardIdle?.kill();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const idle = gsap.timeline();
    this.rewardIdle = idle;
    idle.to(badge, { yPercent: -2.5, duration: 1.5, repeat: -1, yoyo: true, ease: 'sine.inOut' }, 0);
    if (halo) idle.to(halo, { opacity: 0.55, scale: 1.08, duration: 1, repeat: -1, yoyo: true, ease: 'sine.inOut' }, 0);
    idle.to(orbits, { rotation: 360, duration: 3.6, repeat: -1, ease: 'none' }, 0);
    badge.querySelectorAll<HTMLElement>('.chest-attraction-lab__badge-orbit i').forEach((sparkle, index) => {
      idle.to(sparkle, { opacity: 0.55, scale: 0.85, duration: 1.3 + (index % 3) * 0.25, repeat: -1, yoyo: true, ease: 'sine.inOut' }, 0);
    });
  }

  private addMagicEffects(timeline: gsap.core.Timeline): void {
    timeline.to(this.rays, { alpha: 0.8, duration: 0.55, ease: 'sine.out' }, 0.7)
      .to(this.rays, { alpha: 0, duration: 1.05, ease: 'sine.inOut' }, 1.5);
    this.magicParticles.forEach((particle, index) => {
      const group = index < 12 ? 0 : index < 24 ? 1 : 2;
      const n = group === 0 ? index : group === 1 ? index - 12 : index - 24;
      const start = group === 0 ? 0.78 : group === 1 ? 1.1 : 2.0 + n * 0.12;
      const originY = group === 0 ? 700 : group === 1 ? 350 : 480;
      const angle = Math.PI * (1.08 + (n / (group === 2 ? 6 : 12)) * 0.84);
      const distance = group === 2 ? 45 + n * 9 : 130 + (n % 4) * 37;
      timeline.set(particle, { x: 627 + (group === 2 ? (n - 3) * 45 : 0), y: originY, alpha: 0, rotation: 0 }, start);
      timeline.set(particle.scale, { x: 0.3, y: 0.3 }, start);
      timeline.to(particle, { alpha: group === 2 ? 0.5 : 0.8, duration: 0.2, ease: 'sine.out' }, start)
        .to(particle, { x: `+=${Math.cos(angle) * distance}`, y: `+=${Math.sin(angle) * distance}`, rotation: (n % 2 ? 1 : -1) * 1.2, duration: group === 2 ? 1.5 : 1.1 + (n % 4) * 0.12, ease: 'power2.out' }, start)
        .to(particle.scale, { x: 0.7 + (n % 4) * 0.15, y: 0.7 + (n % 4) * 0.15, duration: 0.5, ease: 'sine.out' }, start)
        .to(particle, { alpha: 0, duration: 0.55, ease: 'sine.inOut' }, start + (group === 2 ? 0.9 : 0.65) + (n % 3) * 0.08);
    });
    const motion = { progress: 0 };
    timeline.to(motion, { progress: 1, duration: 1.35, ease: 'sine.inOut', onUpdate: () => {
      this.trail.clear();
      const end = motion.progress * Math.PI * 1.7;
      const first = Math.max(0, end - 1.6);
      for (let a = first; a <= end; a += 0.08) {
        const fade = (a - first) / 1.6;
        this.trail.circle(627 + Math.cos(a + Math.PI) * 210, 285 + Math.sin(a + Math.PI) * 115 + (1 - motion.progress) * 120, 3 + fade * 5)
          .fill({ color: 0xffe6a4, alpha: fade * 0.3 });
      }
    } }, 1.06).call(() => this.trail.clear(), [], 2.42);
  }

  private addParticleBursts(timeline: gsap.core.Timeline): void {
    const originX = 627;
    const originY = CHEST_LAYOUT.hingeWorld.y + 40;
    this.particleShapes.forEach((particle, index) => {
      const angle = (Math.PI * 2 * index) / this.particleShapes.length - Math.PI / 2;
      const distance = 92 + (index % 6) * 17;
      particle.visible = true;
      gsap.set(particle, { x: originX, y: originY, alpha: 0, scale: 0.2, rotation: 0 });
      timeline.to(particle, {
        x: originX + Math.cos(angle) * distance,
        y: originY + Math.sin(angle) * distance - (index % 4) * 10,
        alpha: 0.9,
        scale: 0.7 + (index % 5) * 0.12,
        rotation: (index % 2 ? 1 : -1) * Math.PI,
        duration: 0.82 + (index % 4) * 0.09,
        ease: 'power2.out',
      }, 1.08 + (index % 5) * 0.035);
      timeline.to(particle, { alpha: 0, duration: 0.45, ease: 'sine.in' }, 1.62 + (index % 5) * 0.035);
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.animation?.kill();
    this.animation = undefined;
    this.rewardIdle?.kill();
    this.rewardIdle = undefined;
    this.resizeObserver.disconnect();
    this.bloom.destroy();
    this.magicBloom.destroy();
    this.app.destroy({ removeView: true }, { children: true, texture: false, textureSource: false });
  }
}
