import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import backdrop from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-01-runtime-v1.webp';
import sprout from '../assets/secret-land/phaser-world-v1/sprout-integrated-user-v1.png';
import spring from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/spring-integrated-v1.png';
import bridge from '../assets/secret-land/world-terrain-compact-rainbow-bridge-v3-2400x800.png';
import garden from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/garden-integrated-v1.png';
import palace from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/palace-integrated-v1.png';
import portalForeground from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/portal-foreground-refined-v1.png';
import idle from '../assets/characters/piki/adventure/piki-explorer-idle-front.png';
import left1 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-01.png';
import left2 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-02.png';
import left3 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-03.png';
import left4 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-04.png';
import right1 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-01.png';
import right2 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-02.png';
import right3 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-03.png';
import right4 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-04.png';
import { learningRecordingService } from '../game/learning/learningApiRecorder';
import { SPROUT_IMAGE_HEIGHT, SPROUT_IMAGE_WIDTH, SPROUT_SCENE_PATH, sproutViewportSize } from './secretLandSproutScene';
import { BRIDGE_IMAGE_HEIGHT, BRIDGE_IMAGE_WIDTH, CLOUD_GARDEN_PATH, INTEGRATED_THEME_HEIGHT, INTEGRATED_THEME_WIDTH, MAGIC_SPRING_PATH, RAINBOW_BRIDGE_PATH, STARLIGHT_PALACE_PATH, bridgeViewportSize, integratedThemeViewportSize } from './secretLandIntegratedThemes';
import { LONG_WALK_EXTENDED_ART, LONG_WALK_EXTENDED_HEIGHT, LONG_WALK_EXTENDED_ROUTE, LONG_WALK_EXTENDED_WIDTH } from './secretLandLongWalkExtendedPrototype';
import { themePassageTransitionConfig } from './secretLandSceneSequence';

// The shared FEATURE-095 route already ends at the painted spring approach.
// Do not append a synthetic point across the image edge: that extension ran
// through the pool/vegetation after the dirt trail had ended.
const longWalkPreviewRoute = [...LONG_WALK_EXTENDED_ROUTE] as const;
// The source paths already end on the painted deck/soil. Do not append an
// image-edge point: that creates an invisible walk over grass and makes the
// scene change feel like a hard canvas boundary.
const bridgePreviewPath = [[120, 500] as const, ...RAINBOW_BRIDGE_PATH.slice(1)] as const;
const gardenPreviewPath = [[120, 830] as const, ...CLOUD_GARDEN_PATH.slice(3)] as const;
const palacePreviewPath = [[120, 947] as const, ...STARLIGHT_PALACE_PATH.slice(1)] as const;

const PREVIEW_PIKI_BASE_WIDTH = 116;

const ZONE_SLUGS = {
  sprout: 'sprout-hill',
  bridge: 'rainbow-bridge',
  garden: 'cloud-garden',
  palace: 'starlight-palace',
} as const;

const zoneTextureKey = (slug: string) => `zone-${slug}`;

// Paths use the pixel coordinates of the background belonging to each scene.
const legacySceneZones = [
  { slug: 'sprout-hill', title: '새싹 언덕', image: sprout, x: 0, y: 0, w: SPROUT_IMAGE_WIDTH, h: SPROUT_IMAGE_HEIGHT, points: SPROUT_SCENE_PATH },
  { slug: 'magic-spring', title: '마법 샘', image: spring, x: 0, y: 0, w: INTEGRATED_THEME_WIDTH, h: INTEGRATED_THEME_HEIGHT, points: MAGIC_SPRING_PATH },
  { slug: 'rainbow-bridge', title: '무지개 다리', image: bridge, x: 0, y: 0, w: BRIDGE_IMAGE_WIDTH, h: BRIDGE_IMAGE_HEIGHT, points: RAINBOW_BRIDGE_PATH },
  { slug: 'cloud-garden', title: '구름 정원', image: garden, x: 0, y: 0, w: INTEGRATED_THEME_WIDTH, h: INTEGRATED_THEME_HEIGHT, points: CLOUD_GARDEN_PATH },
  { slug: 'starlight-palace', title: '별빛 궁전', image: palace, x: 0, y: 0, w: INTEGRATED_THEME_WIDTH, h: INTEGRATED_THEME_HEIGHT, points: STARLIGHT_PALACE_PATH },
] as const;

const legacyPreviewZones = [
  { slug: 'sprout-hill', title: '새싹 언덕 → 마법 샘', image: LONG_WALK_EXTENDED_ART.src, x: 0, y: 0, w: LONG_WALK_EXTENDED_WIDTH, h: 1200, points: LONG_WALK_EXTENDED_ROUTE.map(({ x, y }) => [x, y] as const) },
  { slug: 'rainbow-bridge', title: '무지개 다리', image: bridge, x: 0, y: 0, w: BRIDGE_IMAGE_WIDTH, h: BRIDGE_IMAGE_HEIGHT, points: RAINBOW_BRIDGE_PATH },
  { slug: 'cloud-garden', title: '구름 정원', image: garden, x: 0, y: 0, w: INTEGRATED_THEME_WIDTH, h: INTEGRATED_THEME_HEIGHT, points: CLOUD_GARDEN_PATH },
  { slug: 'starlight-palace', title: '별빛 궁전 → 최종 포털', image: palace, x: 0, y: 0, w: INTEGRATED_THEME_WIDTH, h: INTEGRATED_THEME_HEIGHT, points: palacePreviewPath },
] as const;

const zones = [
  {
    slug: 'sprout-hill',
    title: '\uC0C8\uC2F9 \uC5B8\uB355 \u2192 \uB9C8\uBC95 \uC0D8',
    image: LONG_WALK_EXTENDED_ART.src,
    x: 0, y: 0, w: LONG_WALK_EXTENDED_WIDTH, h: LONG_WALK_EXTENDED_HEIGHT,
    points: longWalkPreviewRoute.map(({ x, y }) => [x, y] as const),
  },
  { slug: 'rainbow-bridge', title: '\uBB34\uC9C0\uAC1C \uB2E4\uB9AC', image: bridge, x: 0, y: 0, w: BRIDGE_IMAGE_WIDTH, h: BRIDGE_IMAGE_HEIGHT, points: bridgePreviewPath },
  { slug: 'cloud-garden', title: '\uAD6C\uB984 \uC815\uC6D0', image: garden, x: 0, y: 0, w: INTEGRATED_THEME_WIDTH, h: INTEGRATED_THEME_HEIGHT, points: gardenPreviewPath },
  { slug: 'starlight-palace', title: '\uBCC4\uBE5B \uAD81\uC804 \u2192 \uCD5C\uC885 \uD3EC\uD138', image: palace, x: 0, y: 0, w: INTEGRATED_THEME_WIDTH, h: INTEGRATED_THEME_HEIGHT, points: STARLIGHT_PALACE_PATH },
] as const;

export function SecretLandScenePreview() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const hostElement = host.current;
    let active = true;
    const test = import.meta.env.DEV && new URLSearchParams(location.search).get('testUnlock') === 'walk';
    const passageTransition = themePassageTransitionConfig(test);
    // A direct starting scene is available only alongside the isolated dev test mode.
    const requestedTestScene = test ? new URLSearchParams(location.search).get('testScene') : null;
    const testSceneIndex = requestedTestScene ? zones.findIndex(zone => zone.slug === requestedTestScene) : -1;
    const unlocked = new Set<string>(['sprout-hill']);
    const applyRewardSnapshot = (snapshot: { schema_ready?: boolean; themes?: readonly { unlocked?: boolean; theme_slug?: string }[] } | null | undefined) => {
      if (!active || !snapshot?.schema_ready) return;
      snapshot.themes?.forEach(theme => {
        if (theme.unlocked && theme.theme_slug) unlocked.add(theme.theme_slug);
      });
    };
    const rewardsListener = (event: Event) => {
      applyRewardSnapshot((event as CustomEvent<{ schema_ready?: boolean; themes?: readonly { unlocked?: boolean; theme_slug?: string }[] }>).detail);
    };
    if (!test) {
      window.addEventListener('pikipick:rewards-updated', rewardsListener);
      void learningRecordingService.readRewards().then(applyRewardSnapshot).catch(() => {
        // A failed read keeps non-sprout scenes locked; it must not unlock locally.
      });
    }
    class Preview extends Phaser.Scene {
      private zone = testSceneIndex >= 0 ? testSceneIndex : 0;
      private distance = 0;
      private target: number | null = null;
      private walked = 0;
      private facing: 'left' | 'right' = 'right';
      private player!: Phaser.GameObjects.Image;
      private art!: Phaser.GameObjects.Image;
      private scenery!: Phaser.GameObjects.Image;
      private bridgeForeground!: Phaser.GameObjects.Image;
      private portalForeground!: Phaser.GameObjects.Image;
      private label!: Phaser.GameObjects.Text;
      private keys!: Phaser.Types.Input.Keyboard.CursorKeys;
      private busy = false;
      private finalPortalReached = false;
      private passageEntered = false;
      private passageFadeStarted = false;
      private passageFadeStartedAt = 0;
      private passageFadeDuration = 0;
      private entryWalkRemaining = 0;
      private portalEntering = false;
      private portalEntryProgress = 0;
      private transitionOverlay!: Phaser.GameObjects.Rectangle;
      private resizeObserver?: ResizeObserver;
      private currentZone() { return zones[this.zone]; }
      private isZone(slug: string) { return this.currentZone().slug === slug; }
      preload() {
        this.load.image('backdrop0', backdrop);
        zones.forEach(z => this.load.image(zoneTextureKey(z.slug), z.image));
        this.load.image('portal-foreground', portalForeground);
        this.load.image('idle', idle);
        [left1,left2,left3,left4].forEach((src,i) => this.load.image(`left${i}`,src));
        [right1,right2,right3,right4].forEach((src,i) => this.load.image(`right${i}`,src));
      }
      create() {
        this.scenery = this.add.image(800,450,'backdrop0').setDisplaySize(1600,1067);
        this.art = this.add.image(800,450,zoneTextureKey(ZONE_SLUGS.sprout));
        this.player = this.add.image(0,0,'idle').setDepth(5);
        this.transitionOverlay = this.add.rectangle(0,0,1600,900,0xffefd2,0)
          .setOrigin(0,0)
          .setScrollFactor(0)
          .setDepth(9)
          .setVisible(false);
        this.createBridgeForeground();
        this.createPortalForeground();
        this.label = this.add.text(24,22,'', {fontSize:'24px',color:'#513a2c',backgroundColor:'#fff8e9',padding:{x:12,y:8}}).setScrollFactor(0).setDepth(10);
        this.keys = this.input.keyboard!.createCursorKeys();
        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
          const points = this.points(); let best = 0; let error = Infinity; let at = 0;
          for (let i=1;i<points.length;i++) { const a=points[i-1], b=points[i], dx=b.x-a.x,dy=b.y-a.y, len=Math.hypot(dx,dy); const t=Phaser.Math.Clamp(((p.worldX-a.x)*dx+(p.worldY-a.y)*dy)/(len*len),0,1); const e=Math.hypot(p.worldX-a.x-dx*t,p.worldY-a.y-dy*t); const candidate=at+len*t; if(e<error-0.5 || (Math.abs(e-error)<=0.5 && Math.abs(candidate-this.distance)<Math.abs(best-this.distance))){error=e;best=candidate;} at+=len; }
          if(error<160) this.target=best;
        });
        this.showZone();
        this.resizeObserver = new ResizeObserver(() => {
          if (this.isZone(ZONE_SLUGS.sprout)) this.resizeSproutViewport();
          else this.resizeThemeViewport();
        });
        this.resizeObserver.observe(hostElement);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.resizeObserver?.disconnect());
      }
      points() { return this.currentZone().points.map(([x,y]) => ({x,y})); }
      length() { const p=this.points(); return p.slice(1).reduce((n,b,i)=>n+Phaser.Math.Distance.Between(p[i].x,p[i].y,b.x,b.y),0); }
      // The final part of each painted route is a real passage, not an
      // invisible scene boundary.  A transition is armed only after Piki
      // has physically crossed into that painted exit segment.
      passageStart() { return Math.max(0, this.length() - 220); }
      passageFadeDistance() {
        const speed = test ? 2000 : 200;
        return Math.min(220, speed * passageTransition.fadeDurationMs / 1000);
      }
      passageFadeStart() { return Math.max(0, this.length() - this.passageFadeDistance()); }
      private nextZoneIsUnlocked() {
        const next = zones[this.zone + 1];
        return Boolean(next && (test || unlocked.has(next.slug)));
      }
      private startPassageFade() {
        if (this.passageFadeStarted || this.zone >= zones.length - 1 || !this.nextZoneIsUnlocked()) return;
        this.passageFadeStarted = true;
        this.passageFadeDuration = passageTransition.fadeDurationMs;
        this.passageFadeStartedAt = this.time.now;
        // Do not cover the whole camera with the old opaque brown fade. It
        // hid the next scene while its camera and texture were being swapped.
        this.playPassageTransitionCue();
      }
      private transitionToNextZone() {
        if (this.busy || !this.nextZoneIsUnlocked()) return;
        this.busy = true;
        this.target = null;
        if (!this.passageFadeStarted) {
          this.passageFadeStarted = true;
          this.passageFadeDuration = passageTransition.fadeDurationMs;
          this.passageFadeStartedAt = this.time.now;
          this.playPassageTransitionCue();
        }
        // Install the next background and camera immediately after the
        // painted exit is crossed. The short entry walk below then carries
        // Piki into the next scene instead of leaving a blank transition.
        this.zone++;
        this.distance = 0;
        this.finalPortalReached = false;
        this.entryWalkRemaining = passageTransition.entryWalkDistance;
        this.showZone();
        this.busy = false;
      }
      private playPassageTransitionCue() {
        this.tweens.killTweensOf(this.transitionOverlay);
        this.transitionOverlay.setVisible(true).setAlpha(0);
        this.tweens.add({
          targets: this.transitionOverlay,
          alpha: passageTransition.cueAlpha,
          duration: passageTransition.cueDurationMs,
          ease: 'Sine.inOut',
          yoyo: true,
          onComplete: () => this.transitionOverlay.setVisible(false).setAlpha(0),
        });
      }
      private resizeSproutViewport() {
        if (!this.isZone(ZONE_SLUGS.sprout) || !hostElement.clientWidth || !hostElement.clientHeight) return;
        const aspect = Math.max(1, hostElement.clientWidth) / Math.max(1, hostElement.clientHeight);
        const size = aspect >= LONG_WALK_EXTENDED_WIDTH / LONG_WALK_EXTENDED_HEIGHT
          ? { width: LONG_WALK_EXTENDED_WIDTH, height: Math.max(1, Math.round(LONG_WALK_EXTENDED_WIDTH / aspect)) }
          : { width: Math.max(1, Math.round(LONG_WALK_EXTENDED_HEIGHT * aspect)), height: LONG_WALK_EXTENDED_HEIGHT };
        if (this.scale.gameSize.width !== size.width || this.scale.gameSize.height !== size.height) {
          this.scale.setGameSize(size.width, size.height);
        }
        this.cameras.main.setViewport(0, 0, size.width, size.height);
        this.cameras.main.setBounds(0, 0, LONG_WALK_EXTENDED_WIDTH, 1200);
        this.transitionOverlay.setSize(size.width, size.height);
      }
      private resizeThemeViewport() {
        const zone = this.currentZone();
        if (zone.slug === ZONE_SLUGS.sprout || !hostElement.clientWidth || !hostElement.clientHeight) return;
        const isBridge = zone.slug === ZONE_SLUGS.bridge;
        const size = isBridge
          ? bridgeViewportSize(hostElement.clientWidth, hostElement.clientHeight)
          : integratedThemeViewportSize(hostElement.clientWidth, hostElement.clientHeight);
        if (this.scale.gameSize.width !== size.width || this.scale.gameSize.height !== size.height) {
          this.scale.setGameSize(size.width, size.height);
        }
        this.cameras.main.setViewport(0, 0, size.width, size.height);
        this.cameras.main.setBounds(0, 0, zone.w, zone.h);
        this.transitionOverlay.setSize(size.width, size.height);
      }
      private attachCameraToPlayer() {
        const camera = this.cameras.main;
        camera.stopFollow();
        const lookAhead = this.facing === 'right' ? 90 : -90;
        const followLerp = test ? 1 : 0.82;
        camera.setDeadzone(0, 0).setFollowOffset(lookAhead, 0);
        camera.startFollow(this.player, false, followLerp, followLerp);
        // The scene swap resets the camera scroll. Re-center after the new
        // image bounds are installed so the first rendered frame already
        // contains Piki and the entry path.
        camera.centerOn(this.player.x + lookAhead, this.player.y);
      }
      private createBridgeForeground() {
        // Copy only the existing front parapet and gold finials into a transparent
        // canvas. The painting itself is unchanged; this restores foreground depth.
        const texture = this.textures.createCanvas('bridge-foreground', BRIDGE_IMAGE_WIDTH, BRIDGE_IMAGE_HEIGHT);
        if (!texture) return;
        const ctx = texture.getContext();
        ctx.beginPath();
        ctx.moveTo(960,472);
        [[980,467],[1000,455],[1030,446],[1100,410],[1200,383],[1300,379],
          [1400,390],[1500,416],[1550,438],[1585,448],[1610,448],[1610,800],[960,800]]
          .forEach(([x,y]) => ctx.lineTo(x,y));
        ctx.closePath();
        ctx.moveTo(1029,443); ctx.ellipse(1009,443,20,20,0,0,Math.PI*2);
        ctx.moveTo(1605,416); ctx.ellipse(1584,416,21,21,0,0,Math.PI*2);
        ctx.save();
        ctx.clip();
        ctx.drawImage(this.textures.get(zoneTextureKey(ZONE_SLUGS.bridge)).getSourceImage() as CanvasImageSource,0,0);
        ctx.restore();
        texture.refresh();
        this.bridgeForeground=this.add.image(0,0,'bridge-foreground').setOrigin(0,0).setDepth(6).setVisible(false);
      }
      private createPortalForeground() {
        // The extracted pixels come from the palace source at identical world
        // coordinates. Keeping this above Piki restores arch/pillar occlusion
        // without changing the approved background.
        this.portalForeground = this.add.image(0, 0, 'portal-foreground')
          .setOrigin(0, 0)
          .setDepth(6)
          .setVisible(false);
      }
      showZone() {
        const z=this.currentZone();
        this.bridgeForeground?.setVisible(z.slug === ZONE_SLUGS.bridge);
        this.portalForeground?.setVisible(z.slug === ZONE_SLUGS.palace);
        this.passageFadeStarted = false;
        this.passageFadeStartedAt = 0;
        this.passageFadeDuration = 0;
        this.portalEntering = false;
        this.portalEntryProgress = 0;
        this.label.setVisible(true);
        if (z.slug === ZONE_SLUGS.sprout) {
          // The supplied image contains sky, hill and meadow together.
          this.scenery.setTexture(zoneTextureKey(ZONE_SLUGS.sprout)).setOrigin(0,0).setPosition(0,0).setDisplaySize(LONG_WALK_EXTENDED_WIDTH,1200);
          this.art.setVisible(false);
          const start=this.points()[0];
          this.player.setPosition(start.x,start.y);
          this.passageEntered=false;
          this.resizeSproutViewport();
          this.attachCameraToPlayer();
        } else {
          // Each independent scene provides one complete, undistorted background.
          this.cameras.main.stopFollow().removeBounds().setScroll(0,0);
          this.scenery.setTexture(zoneTextureKey(z.slug)).setOrigin(0,0).setPosition(0,0).setDisplaySize(z.w,z.h);
          this.art.setVisible(false);
          const start=this.points()[0];
          this.player.setPosition(start.x,start.y);
          this.passageEntered=false;
          this.resizeThemeViewport();
          this.attachCameraToPlayer();
        }
        this.label.setText(`${z.title} · 비교용`);
      }
      update(_time:number, delta:number) {
        if(this.busy) return;
        if (this.finalPortalReached) return;
        const inputDirection = this.keys.left.isDown ? -1 : this.keys.right.isDown ? 1 : 0;
        const direction = this.portalEntering ? 0 : inputDirection || (this.target === null
          ? (this.entryWalkRemaining > 0 ? 1 : 0)
          : Math.sign(this.target - this.distance));
        const old=this.distance, length=this.length();
        const oldPortalEntryProgress = this.portalEntryProgress;
        if(direction) { this.facing=direction<0?'left':'right'; const step=(test?2000:200)*Math.min(delta,40)/1000; const next=this.distance+direction*step; this.distance=Phaser.Math.Clamp(this.target===null?next:direction>0?Math.min(next,this.target):Math.max(next,this.target),0,length); if(this.target!==null && this.distance===this.target) this.target=null; }
        if (this.portalEntering) {
          // The painted route finishes on the top stair. Continue a brief,
          // speed-independent walk inside the existing portal opening.
          this.portalEntryProgress = Math.min(1, this.portalEntryProgress + delta / (test ? 180 : 480));
        }
        const movedDistance = Math.abs(this.distance - old);
        if (this.entryWalkRemaining > 0 && movedDistance > 0) this.entryWalkRemaining = Math.max(0, this.entryWalkRemaining - movedDistance);
        if(direction>0 && this.distance>=this.passageStart()) this.passageEntered=true;
        if(direction>0 && this.passageEntered && this.distance>=this.passageFadeStart()) this.startPassageFade();
        this.walked+=Math.abs(this.distance-old) + (this.portalEntering ? (this.portalEntryProgress - oldPortalEntryProgress) * 80 : 0);
        const previousX=this.player.x;
        const points=this.points(); let remaining=this.distance, point=points[0];
        for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],len=Phaser.Math.Distance.Between(a.x,a.y,b.x,b.y); if(remaining<=len){point={x:Phaser.Math.Linear(a.x,b.x,remaining/len),y:Phaser.Math.Linear(a.y,b.y,remaining/len)};break;} remaining-=len;point=b;}
        if (this.portalEntering) {
          const portalThreshold = points[points.length - 1];
          point = {
            x: Phaser.Math.Linear(portalThreshold.x, 830, this.portalEntryProgress),
            y: Phaser.Math.Linear(portalThreshold.y, 585, this.portalEntryProgress),
          };
          // The existing approved sprites have horizontal walk poses only.
          // Keep that approved pose while the route's final diagonal advances
          // into the portal; unapproved four-way sprites are not loaded here.
          this.facing = 'left';
        }
        const moving=this.portalEntering || this.distance!==old;
        if (moving && Math.abs(point.x-previousX)>0.1) this.facing=point.x<previousX?'left':'right';
        this.cameras.main.setFollowOffset(this.facing === 'right' ? 90 : -90, 0);
          // Keep Piki readable at the scene-preview scale while preserving the
          // original sprite aspect ratio and foot anchor.
          const playerWidth=Phaser.Math.Clamp(PREVIEW_PIKI_BASE_WIDTH*this.scale.gameSize.width/Math.max(1,hostElement.clientWidth),104,170);
        const portalScale = this.portalEntering ? Phaser.Math.Linear(1, 0.72, this.portalEntryProgress) : 1;
        const exitOcclusionProgress = this.passageEntered && !this.portalEntering
          ? Phaser.Math.Clamp((this.distance - Math.max(0, length - 96)) / 96, 0, 1)
          : 0;
        // The long-walk painting has no separate spring-exit foreground layer.
        // Use a short path-aligned dissolve only in that existing flower/rock
        // occlusion zone; it never covers the whole camera or invents terrain.
        const exitOcclusionAlpha = 1 - exitOcclusionProgress * 0.72;
        const portalAlpha = this.portalEntering ? Phaser.Math.Linear(1, 0.35, this.portalEntryProgress) : 1;
        const renderedWidth = playerWidth * portalScale;
        this.player.setTexture(moving?`${this.facing}${Math.floor(this.walked/20)%4}`:'idle').setOrigin(moving?627/1254:668/1312,moving?1198/1254:1191/1199).setDisplaySize(renderedWidth,moving?renderedWidth:renderedWidth*1199/1312).setAlpha(portalAlpha * exitOcclusionAlpha).setPosition(point.x,point.y);
        if (this.portalEntering && this.portalEntryProgress >= 1) {
          this.finalPortalReached=true;
          this.target=null;
          this.label.setVisible(true).setText('\uCD5C\uC885 \uD3EC\uD138\uC5D0 \uB3C4\uCC29\uD588\uC5B4\uC694!');
          return;
        }
        if(direction>0 && this.distance>=length && this.passageEntered){
          if(this.currentZone().slug===ZONE_SLUGS.palace){
            this.portalEntering=true;
            this.portalEntryProgress=0;
            this.target=null;
            this.label.setVisible(false);
            this.label.setText('최종 포털에 도착했어요!');
            return;
          }
          const next=zones[this.zone+1];
          if(!test&&!unlocked.has(next.slug)){this.label.setText(`${next.title} · 아직 잠겨 있어요`);this.target=null;return;}
          this.transitionToNextZone();
        }
      }
    }
    const game = new Phaser.Game({type:Phaser.AUTO,parent:host.current,backgroundColor:'#bde8ef',scene:Preview,scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH,width:1600,height:900}});
    return () => {
      active=false;
      if (!test) window.removeEventListener('pikipick:rewards-updated', rewardsListener);
      game.destroy(true);
    };
  }, []);
  return <main style={{height:'100dvh',background:'#1e2829',overflow:'hidden',position:'relative'}}><div ref={host} style={{width:'100%',height:'100%'}}/><a href="/play/world-phaser" style={{position:'absolute',right:16,top:16,background:'white',padding:12,borderRadius:20}}>연속 월드로 돌아가기</a></main>;
}
