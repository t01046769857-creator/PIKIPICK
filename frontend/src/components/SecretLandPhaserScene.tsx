import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import explorerIdle from '../assets/characters/piki/adventure/piki-explorer-idle-front.png';
import explorerWalkLeft01 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-01.png';
import explorerWalkLeft02 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-02.png';
import explorerWalkLeft03 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-03.png';
import explorerWalkLeft04 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-04.png';
import explorerWalkRight01 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-01.png';
import explorerWalkRight02 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-02.png';
import explorerWalkRight03 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-03.png';
import explorerWalkRight04 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-04.png';
import springArea from '../assets/secret-land/phaser-world-v1/continuity-v1/terrain-spring-edgeblend-v1.png';
import bridgeArea from '../assets/secret-land/phaser-world-v1/continuity-v2/bridge-walkable-candidate-v2.png';
import bridgeStream from '../assets/secret-land/phaser-world-v1/continuity-v2/bridge-stream-v2.png';
import approachPath from '../assets/secret-land/phaser-world-v1/continuity-v2/approach-path-v2.png';
import sproutLandmark from '../assets/secret-land/place-sprout-hill-v2.png';
import cloudArea from '../assets/secret-land/phaser-world-v1/continuity-v1/terrain-cloud-edgeblend-v1.png';
import starlightArea from '../assets/secret-land/phaser-world-v1/continuity-v1/terrain-starlight-edgeblend-v1.png';
import { learningRecordingService, type RewardSnapshot } from '../game/learning/learningApiRecorder';
import connectorSproutSpring from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-sprout-spring-edgeblend-v1.png';
import connectorSpringBridge from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-spring-bridge-edgeblend-v1.png';
import connectorBridgeCloud from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-bridge-cloud-edgeblend-v1.png';
import connectorCloudStarlight from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-cloud-starlight-edgeblend-v1.png';
import worldBackdrop01 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-01-runtime-v1.webp';
import worldBackdrop02 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-02-runtime-v1.webp';
import worldBackdrop03 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-03-runtime-v1.webp';
import worldBackdrop04 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-04-runtime-v1.webp';
import worldBackdrop05 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-05-runtime-v1.webp';
import worldBackdrop06 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-06-runtime-v1.webp';
import worldBackdrop07 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-07-runtime-v1.webp';
import worldBackdrop08 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-08-runtime-v1.webp';
import worldBackdrop09 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-09-runtime-v1.webp';
import './SecretLandPhaserScene.css';

const WORLD_WIDTH = 14554;
const WORLD_HEIGHT = 1200;
const WALK_SPEED = 100;
const PIKI_SCREEN_WIDTH = 116;
const WALK_FRAME_DISTANCE = 20;
const IDLE_FOOT_ANCHOR = { x: 668 / 1312, y: 1191 / 1199 };
const WALK_FOOT_ANCHOR = { x: 627 / 1254, y: 1198 / 1254 };

type WorldArt = { key: string; src: string; x: number; y: number; width: number; height: number; depth: number; fade?: { left?: number; right?: number; top?: number; bottom?: number } };
const WORLD_BACKDROPS: readonly WorldArt[] = [
  { key: 'backdrop-01', src: worldBackdrop01, x: 0, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-02', src: worldBackdrop02, x: 1579, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-03', src: worldBackdrop03, x: 3158, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-04', src: worldBackdrop04, x: 4738, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-05', src: worldBackdrop05, x: 6317, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-06', src: worldBackdrop06, x: 7896, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-07', src: worldBackdrop07, x: 9476, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-08', src: worldBackdrop08, x: 11055, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-09', src: worldBackdrop09, x: 12634, y: -40, width: 1920, height: 1280, depth: 0 },
];
const WORLD_ART: readonly WorldArt[] = [
  { key: 'sprout-landmark', src: sproutLandmark, x: 0, y: 260, width: 1100, height: 733, depth: 3, fade: { bottom: 90 } },
  { key: 'connector-sprout-spring', src: connectorSproutSpring, x: 1500, y: 300, width: 2172, height: 724, depth: 1 },
  { key: 'terrain-spring', src: springArea, x: 3550, y: 140, width: 1500, height: 768, depth: 3 },
  { key: 'connector-spring-bridge', src: connectorSpringBridge, x: 4870, y: 300, width: 2172, height: 724, depth: 1 },
  { key: 'bridge-stream', src: bridgeStream, x: 7490, y: 720, width: 1254, height: 1254, depth: 4, fade: { top: 120 } },
  { key: 'terrain-bridge', src: bridgeArea, x: 6790, y: 90, width: 2080, height: 1057, depth: 6, fade: { left: 145, right: 145, bottom: 130 } },
  { key: 'connector-bridge-cloud', src: connectorBridgeCloud, x: 8190, y: 230, width: 2172, height: 724, depth: 1 },
  { key: 'terrain-cloud', src: cloudArea, x: 10200, y: 20, width: 1250, height: 833, depth: 6 },
  { key: 'connector-cloud-starlight', src: connectorCloudStarlight, x: 11250, y: 190, width: 2172, height: 724, depth: 1 },
  { key: 'terrain-starlight', src: starlightArea, x: 13250, y: 70, width: 1304, height: 734, depth: 9 },
];

type Point = { x: number; y: number };
type RouteNode = Point & { width: number };
type RouteSample = Point & { distance: number; width: number; segmentIndex: number };

// Local, opaque tread repairs use the existing painted soil pixels, not a colored path stroke.
const PATH_REPAIRS = [
  { key: 'sprout-exit', fromX: 650, toX: 1880, width: 136, depth: 5 },
  { key: 'spring-entry', fromX: 3370, toX: 3970, width: 124, depth: 5 },
  { key: 'cloud-entry', fromX: 10020, toX: 11350, width: 132, depth: 7 },
  { key: 'gate-arrival', fromX: 13120, toX: 13950, width: 120, depth: 10 },
] as const;

// Route points follow the visible dirt path and bridge deck in the assembled world.
const secretLandRoute: readonly RouteNode[] = [
  { x: 550, y: 920, width: 180 }, { x: 1070, y: 865, width: 180 }, { x: 1590, y: 825, width: 190 },
  { x: 2110, y: 800, width: 200 }, { x: 2630, y: 850, width: 210 }, { x: 3150, y: 810, width: 220 },
  { x: 3670, y: 790, width: 220 }, { x: 4190, y: 780, width: 220 }, { x: 4710, y: 800, width: 220 },
  { x: 5230, y: 840, width: 220 }, { x: 5750, y: 840, width: 220 }, { x: 6270, y: 840, width: 220 },
  { x: 6790, y: 825, width: 210 }, { x: 7310, y: 700, width: 190 }, { x: 7830, y: 550, width: 180 },
  { x: 8350, y: 610, width: 190 }, { x: 8870, y: 770, width: 200 }, { x: 9390, y: 780, width: 210 },
  { x: 9910, y: 770, width: 210 }, { x: 10430, y: 760, width: 210 }, { x: 10950, y: 760, width: 210 },
  { x: 11470, y: 760, width: 210 }, { x: 11990, y: 770, width: 210 }, { x: 12510, y: 780, width: 210 },
  { x: 13030, y: 780, width: 210 }, { x: 13550, y: 700, width: 200 }, { x: 13950, y: 600, width: 150 },
];

const blockedZones = [
  { id: "spring-pool", label: "\uB9C8\uBC95 \uC0D8 \uBB3C", x: 4030, y: 390, width: 760, height: 300 },
  { id: "bridge-river", label: "\uB2E4\uB9AC \uC544\uB798 \uAC15\uBB3C", x: 7580, y: 700, width: 760, height: 480 },
] as const;

const themeZones = [
  { id: "sprout", label: "\uC0C8\uC2F9 \uC5B8\uB355", startX: 0, endX: 2600, anchorX: 1000, startNode: 0, endNode: 4 },
  { id: "spring", label: "\uB9C8\uBC95 \uC0D8", startX: 2600, endX: 5950, anchorX: 4300, startNode: 4, endNode: 10 },
  { id: "bridge", label: "\uBB34\uC9C0\uAC1C \uB2E4\uB9AC", startX: 5950, endX: 9250, anchorX: 7600, startNode: 10, endNode: 16 },
  { id: "castle", label: "\uAD6C\uB984 \uC815\uC6D0", startX: 9250, endX: 12350, anchorX: 10700, startNode: 16, endNode: 22 },
  { id: "gate", label: "\uBCC4\uBE5B \uAD81\uC804", startX: 12350, endX: WORLD_WIDTH, anchorX: 13800, startNode: 22, endNode: 26 },
];

function segmentLength(from: Point, to: Point) {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

function catmullRomPoint(p0: Point, p1: Point, p2: Point, p3: Point, ratio: number): Point {
  const ratio2 = ratio * ratio;
  const ratio3 = ratio2 * ratio;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * ratio + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * ratio2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * ratio3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * ratio + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * ratio2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * ratio3),
  };
}

function routeSamples(points: readonly RouteNode[], subdivisions = 16): RouteSample[] {
  if (points.length === 0) return [];
  const samples: RouteSample[] = [{ ...points[0], distance: 0, segmentIndex: 0 }];
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(points.length - 1, index + 2)];
    for (let step = 1; step <= subdivisions; step += 1) {
      const point = catmullRomPoint(p0, p1, p2, p3, step / subdivisions);
      const previous = samples[samples.length - 1];
      samples.push({
        ...point,
        distance: previous.distance + segmentLength(previous, point),
        width: p1.width + (p2.width - p1.width) * (step / subdivisions),
        segmentIndex: index,
      });
    }
  }
  samples[0].width = points[0].width;
  return samples;
}

function routeLength(points: readonly RouteNode[]) {
  const samples = routeSamples(points);
  return samples[samples.length - 1]?.distance ?? 0;
}

function routeDistanceAtX(points: readonly RouteNode[], worldX: number) {
  const samples = routeSamples(points);
  for (let index = 1; index < samples.length; index += 1) {
    const from = samples[index - 1];
    const to = samples[index];
    if (to.x >= worldX) {
      const span = to.x - from.x;
      const ratio = span === 0 ? 0 : (worldX - from.x) / span;
      return from.distance + (to.distance - from.distance) * ratio;
    }
  }
  return samples[samples.length - 1]?.distance ?? 0;
}

function sampleAtDistance(points: readonly RouteNode[], distance: number): RouteSample {
  const samples = routeSamples(points);
  if (samples.length === 0) return { x: 0, y: 0, distance: 0, width: 0, segmentIndex: 0 };
  const clamped = Math.max(0, Math.min(samples[samples.length - 1].distance, distance));
  for (let index = 1; index < samples.length; index += 1) {
    const from = samples[index - 1];
    const to = samples[index];
    if (clamped <= to.distance) {
      const span = to.distance - from.distance;
      const ratio = span === 0 ? 0 : (clamped - from.distance) / span;
      return {
        x: from.x + (to.x - from.x) * ratio,
        y: from.y + (to.y - from.y) * ratio,
        distance: clamped,
        width: from.width + (to.width - from.width) * ratio,
        segmentIndex: to.segmentIndex,
      };
    }
  }
  return samples[samples.length - 1];
}

function pointAtDistance(points: readonly RouteNode[], distance: number): Point {
  const sample = sampleAtDistance(points, distance);
  return { x: sample.x, y: sample.y };
}

function routeWidthAtDistance(points: readonly RouteNode[], distance: number) {
  return sampleAtDistance(points, distance).width;
}

function nearestRouteDistance(points: readonly RouteNode[], target: Point) {
  const samples = routeSamples(points);
  let best: { distance: number; along: number; point: Point; segmentIndex: number } = { distance: Number.POSITIVE_INFINITY, along: 0, point: samples[0] ?? points[0], segmentIndex: 0 };
  for (let index = 1; index < samples.length; index += 1) {
    const from = samples[index - 1];
    const to = samples[index];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    const ratio = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((target.x - from.x) * dx + (target.y - from.y) * dy) / lengthSquared));
    const point = { x: from.x + dx * ratio, y: from.y + dy * ratio };
    const distance = Math.hypot(target.x - point.x, target.y - point.y);
    if (distance < best.distance) best = { distance, along: from.distance + segmentLength(from, point), point, segmentIndex: to.segmentIndex };
  }
  return best;
}

class SproutHillScene extends Phaser.Scene {
  private backdropLayers: Array<{ art: WorldArt; image: Phaser.GameObjects.Image }> = [];
  private worldLayers: Array<{ art: WorldArt; image: Phaser.GameObjects.Image }> = [];
  private traveler?: Phaser.GameObjects.Sprite;
  private debugLayer?: Phaser.GameObjects.Graphics;
  private debugText?: Phaser.GameObjects.Text;
  private themeDebugLabels: Phaser.GameObjects.Text[] = [];
  private themeClouds = new Map<string, Phaser.GameObjects.Graphics>();
  private revealingThemes = new Set<string>();
  private unlockedThemes = new Set<string>(['sprout']);
  private leftKey?: Phaser.Input.Keyboard.Key;
  private rightKey?: Phaser.Input.Keyboard.Key;
  private distance = 0;
  private targetDistance: number | null = null;
  private facing: 'left' | 'right' = 'right';
  private walkedDistance = 0;
  private initialPositioned = false;
  private viewportScale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private cameraX = 0;
  private cameraY = 0;
  private debugEnabled = false;
  private debugCleanView = false;
  private editableRoute: RouteNode[] = secretLandRoute.map(point => ({ ...point }));
  private draggedRouteIndex: number | null = null;
  private selectedRouteIndex: number | null = null;
  private lastDebugTap?: { time: number; x: number; y: number };
  private lastThemeId?: string;
  private copyRouteListener?: () => void;
  private adjustWidthListener?: (event: Event) => void;
  private rewardsListener?: (event: Event) => void;

  constructor() {
    super('sprout-hill');
  }

  preload() {
    this.load.image('repair-soil-source', approachPath);
    WORLD_BACKDROPS.forEach(art => this.load.image(art.key, art.src));
    WORLD_ART.forEach(art => this.load.image(art.key, art.src));
    this.load.image('piki-idle-front', explorerIdle);
    this.load.image('piki-walk-left-01', explorerWalkLeft01);
    this.load.image('piki-walk-left-02', explorerWalkLeft02);
    this.load.image('piki-walk-left-03', explorerWalkLeft03);
    this.load.image('piki-walk-left-04', explorerWalkLeft04);
    this.load.image('piki-walk-right-01', explorerWalkRight01);
    this.load.image('piki-walk-right-02', explorerWalkRight02);
    this.load.image('piki-walk-right-03', explorerWalkRight03);
    this.load.image('piki-walk-right-04', explorerWalkRight04);
  }

  create() {
    const query = new URLSearchParams(window.location.search);
    this.debugEnabled = query.has('debug');
    this.debugCleanView = query.has('debugClean');
    this.backdropLayers = WORLD_BACKDROPS.map(art => ({
      art,
      image: this.add.image(art.x, art.y, art.key).setOrigin(0, 0).setDisplaySize(art.width, art.height).setDepth(art.depth),
    }));
    this.worldLayers = WORLD_ART.map(art => ({
      art,
      image: this.add.image(art.x, art.y, this.terrainTextureKey(art)).setOrigin(0, 0).setDisplaySize(art.width, art.height).setDepth(art.depth),
    }));
    this.createThemeClouds();
    this.refreshPathRepairs();
    this.traveler = this.add.sprite(0, 0, 'piki-idle-front').setDepth(35);
    this.debugLayer = this.add.graphics().setDepth(50);
    if (this.debugEnabled) {
      this.debugText = this.add.text(16, 104, '', { color: '#fff', backgroundColor: '#49372fcc', padding: { x: 8, y: 6 }, fontSize: '13px' }).setScrollFactor(0).setDepth(60);
      this.themeDebugLabels = themeZones.map(zone => this.add.text(0, 0, zone.label, {
        color: '#49372f',
        backgroundColor: '#fffaf0dd',
        padding: { x: 8, y: 4 },
        fontSize: '14px',
        fontStyle: 'bold',
      }).setOrigin(0.5, 0).setDepth(60));
    }

    this.leftKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
    this.rightKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
    this.input.on('pointerdown', this.handlePointer, this);
    if (this.debugEnabled) {
      this.input.on('pointermove', this.handleDebugPointerMove, this);
      this.input.on('pointerup', this.endDebugDrag, this);
      this.copyRouteListener = () => void this.copyRouteCoordinates();
      window.addEventListener('pikipick:copy-phaser-route', this.copyRouteListener);
      this.adjustWidthListener = (event: Event) => {
        const delta = (event as CustomEvent<{ delta?: number }>).detail?.delta ?? 0;
        this.adjustSelectedNodeWidth(delta);
      };
      window.addEventListener('pikipick:adjust-phaser-route-width', this.adjustWidthListener);
      this.publishRouteCoordinates();
    }
    this.rewardsListener = (event: Event) => this.applyRewardSnapshot((event as CustomEvent<RewardSnapshot>).detail);
    window.addEventListener('pikipick:rewards-updated', this.rewardsListener);
    this.events.once('shutdown', this.cleanupDebugTools, this);
    this.scale.on('resize', this.layout, this);
    this.layout();
  }

  update(_time: number, delta: number) {
    const elapsed = Math.min(40, delta) / 1000;
    const left = Boolean(this.leftKey?.isDown);
    const right = Boolean(this.rightKey?.isDown);
    const direction = left === right ? 0 : left ? -1 : 1;
    const previousDistance = this.distance;
    if (direction !== 0) {
      this.targetDistance = null;
      this.facing = direction < 0 ? 'left' : 'right';
      const nextDistance = Math.max(0, Math.min(routeLength(this.editableRoute), this.distance + direction * WALK_SPEED * elapsed));
      if (this.isWalkableAtDistance(nextDistance)) this.distance = nextDistance;
    } else if (this.targetDistance !== null) {
      const difference = this.targetDistance - this.distance;
      const step = WALK_SPEED * elapsed;
      if (Math.abs(difference) <= step) {
        if (this.isWalkableAtDistance(this.targetDistance)) this.distance = this.targetDistance;
        this.targetDistance = null;
      } else {
        this.facing = difference < 0 ? 'left' : 'right';
        const nextDistance = this.distance + Math.sign(difference) * step;
        if (this.isWalkableAtDistance(nextDistance)) this.distance = nextDistance;
        else this.targetDistance = null;
      }
    }
    if (this.distance !== previousDistance) this.walkedDistance += Math.abs(this.distance - previousDistance);
    this.updateCamera();
    this.renderWorldLayers();
    this.renderThemeClouds();
    this.renderTraveler();
    const currentPoint = pointAtDistance(this.editableRoute, this.distance);
    const theme = themeZones.find(zone => currentPoint.x >= zone.startX && currentPoint.x <= zone.endX);
    if (theme && theme.id !== this.lastThemeId) {
      this.lastThemeId = theme.id;
      window.dispatchEvent(new CustomEvent('pikipick:phaser-theme-changed', { detail: { id: theme.id, label: theme.label } }));
    }
    if (this.debugEnabled) this.renderDebug();
  }

  // Only derived runtime textures receive fades; source files and the walking surface stay intact.
  private refreshPathRepairs() {
    this.worldLayers = this.worldLayers.filter(layer => {
      if (!layer.art.key.startsWith('path-repair-')) return true;
      layer.image.destroy();
      this.textures.remove(layer.art.key);
      return false;
    });
    const source = this.textures.get('repair-soil-source').getSourceImage() as HTMLImageElement;
    const samples = routeSamples(this.editableRoute);
    for (const repair of PATH_REPAIRS) {
      const route = samples.filter(point => point.x >= repair.fromX - 40 && point.x <= repair.toX + 40);
      if (!route.length) continue;
      const top = Math.floor(Math.min(...route.map(point => point.y)) - repair.width);
      const height = Math.ceil(Math.max(...route.map(point => point.y)) - top + repair.width);
      const width = repair.toX - repair.fromX;
      const key = `path-repair-${repair.key}`;
      const texture = this.textures.createCanvas(key, width, height);
      if (!texture) continue;
      const context = texture.getContext();
      let index = 1;
      for (let x = 0; x < width; x += 2) {
        const worldX = repair.fromX + x;
        while (index < samples.length - 1 && samples[index].x < worldX) index += 1;
        const before = samples[index - 1];
        const after = samples[index];
        const ratio = Math.max(0, Math.min(1, (worldX - before.x) / (after.x - before.x || 1)));
        const centerY = before.y + (after.y - before.y) * ratio - top;
        // The source PNG's clear soil occupies y≈300–400; include its irregular grassy verges.
        const sourceX = (worldX * 1.5) % (source.width - 4);
        context.filter = repair.key === 'gate-arrival' ? 'brightness(.78) saturate(.65)' : 'none';
        context.drawImage(source, sourceX, 236, 4, 232, x, centerY - repair.width / 2, 2, repair.width);
        context.filter = 'none';
        context.save();
        context.beginPath(); context.rect(x, 0, 2, height); context.clip();
        context.globalCompositeOperation = 'destination-in';
        const edge = context.createLinearGradient(0, centerY - repair.width / 2, 0, centerY + repair.width / 2);
        edge.addColorStop(0, '#0000'); edge.addColorStop(.12, '#000');
        edge.addColorStop(.88, '#000'); edge.addColorStop(1, '#0000');
        context.fillStyle = edge;
        context.fillRect(x, 0, 2, height);
        context.restore();
      }
      context.globalCompositeOperation = 'destination-in';
      const ends = context.createLinearGradient(0, 0, width, 0);
      ends.addColorStop(0, '#0000'); ends.addColorStop(Math.min(.2, 85 / width), '#000');
      ends.addColorStop(1 - Math.min(.2, 85 / width), '#000'); ends.addColorStop(1, '#0000');
      context.fillStyle = ends; context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = 'source-over'; texture.refresh();
      const art: WorldArt = { key, src: approachPath, x: repair.fromX, y: top, width, height, depth: repair.depth };
      this.worldLayers.push({ art, image: this.add.image(art.x, art.y, key).setOrigin(0, 0).setDepth(art.depth) });
    }
  }

  private terrainTextureKey(art: WorldArt) {
    if (!art.fade) return art.key;
    const source = this.textures.get(art.key).getSourceImage() as HTMLImageElement;
    const key = `${art.key}-edgefade`;
    const texture = this.textures.createCanvas(key, source.width, source.height);
    if (!texture) return art.key;
    const context = texture.getContext();
    context.drawImage(source, 0, 0);
    context.globalCompositeOperation = 'destination-in';
    for (const [side, worldSize] of Object.entries(art.fade)) {
      const horizontal = side === 'left' || side === 'right';
      const extent = horizontal ? source.width : source.height;
      const size = worldSize * extent / (horizontal ? art.width : art.height);
      const start = side === 'left' || side === 'top';
      const gradient = horizontal
        ? context.createLinearGradient(start ? 0 : extent - size, 0, start ? size : extent, 0)
        : context.createLinearGradient(0, start ? 0 : extent - size, 0, start ? size : extent);
      gradient.addColorStop(0, start ? '#0000' : '#000');
      gradient.addColorStop(1, start ? '#000' : '#0000');
      context.fillStyle = gradient;
      context.fillRect(0, 0, source.width, source.height);
    }
    context.globalCompositeOperation = 'source-over';
    texture.refresh();
    return key;
  }

  private handlePointer(pointer: Phaser.Input.Pointer) {
    const target = this.screenToWorld(pointer.x, pointer.y);
    if (this.debugEnabled) {
      const nativeEvent = pointer.event as MouseEvent;
      if (nativeEvent.altKey && this.deleteRouteNode(pointer)) return;
      const now = performance.now();
      const lastTap = this.lastDebugTap;
      const isDoubleTap = Boolean(lastTap && now - lastTap.time < 360 && Math.hypot(pointer.x - lastTap.x, pointer.y - lastTap.y) < 24);
      this.lastDebugTap = { time: now, x: pointer.x, y: pointer.y };
      if (isDoubleTap && this.addRouteNode(pointer)) return;
      if (this.startDebugDrag(pointer)) return;
    }
    if (this.isBlockedPoint(target)) return;
    const nearest = nearestRouteDistance(this.editableRoute, target);
    if (nearest.distance > routeWidthAtDistance(this.editableRoute, nearest.along) / 2) return;
    this.targetDistance = nearest.along;
    this.facing = nearest.along < this.distance ? 'left' : 'right';
  }

  private startDebugDrag(pointer: Phaser.Input.Pointer) {
    let closestIndex: number | null = null;
    let closestScreenDistance = Number.POSITIVE_INFINITY;
    this.editableRoute.forEach((routePoint, index) => {
      const screenPoint = this.worldToScreen(routePoint);
      const screenDistance = Math.hypot(pointer.x - screenPoint.x, pointer.y - screenPoint.y);
      if (screenDistance < closestScreenDistance) {
        closestScreenDistance = screenDistance;
        closestIndex = index;
      }
    });
    if (closestIndex === null || closestScreenDistance > 28) return false;
    this.draggedRouteIndex = closestIndex;
    this.selectedRouteIndex = closestIndex;
    this.targetDistance = null;
    this.updateDraggedRoutePoint(this.screenToWorld(pointer.x, pointer.y));
    return true;
  }

  private handleDebugPointerMove(pointer: Phaser.Input.Pointer) {
    if (!this.debugEnabled || this.draggedRouteIndex === null || !pointer.isDown) return;
    this.updateDraggedRoutePoint(this.screenToWorld(pointer.x, pointer.y));
  }

  private updateDraggedRoutePoint(target: Point) {
    if (this.draggedRouteIndex === null) return;
    const currentPoint = pointAtDistance(this.editableRoute, this.distance);
    this.editableRoute[this.draggedRouteIndex] = {
      x: Math.max(0, Math.min(WORLD_WIDTH, target.x)),
      y: Math.max(0, Math.min(WORLD_HEIGHT, target.y)),
      width: this.editableRoute[this.draggedRouteIndex].width,
    };
    this.distance = nearestRouteDistance(this.editableRoute, currentPoint).along;
    this.publishRouteCoordinates();
    this.renderTraveler();
    this.renderDebug();
  }

  private endDebugDrag() {
    this.draggedRouteIndex = null;
  }

  private adjustSelectedNodeWidth(delta: number) {
    if (this.selectedRouteIndex === null || !delta) return;
    const node = this.editableRoute[this.selectedRouteIndex];
    if (!node) return;
    node.width = Math.max(36, Math.min(180, node.width + delta));
    this.publishRouteCoordinates();
    this.renderDebug();
  }

  private isWalkableAtDistance(distance: number) {
    return this.isWalkablePoint(pointAtDistance(this.editableRoute, distance));
  }

  private isWalkablePoint(point: Point) {
    return !this.isBlockedPoint(point) && this.isThemeUnlocked(point.x);
  }

  private isThemeUnlocked(worldX: number) {
    const theme = themeZones.find(zone => worldX >= zone.startX && worldX <= zone.endX);
    return !theme || this.unlockedThemes.has(theme.id);
  }

  private createThemeClouds() {
    themeZones.filter(zone => zone.id !== 'sprout').forEach(zone => {
      const cloud = this.add.graphics().setDepth(30);
      const width = zone.endX - zone.startX;
      cloud.fillStyle(0xfafcff, 0.86);
      cloud.fillRect(0, 0, width, 720);
      cloud.fillStyle(0xffffff, 0.76);
      for (let x = 80; x < width; x += 220) {
        cloud.fillCircle(x, 90, 92);
        cloud.fillCircle(x + 92, 125, 120);
        cloud.fillCircle(x + 205, 98, 86);
      }
      this.themeClouds.set(zone.id, cloud);
    });
  }

  private applyRewardSnapshot(snapshot: RewardSnapshot | null | undefined) {
    if (!snapshot?.schema_ready || !snapshot.themes) return;
    const phaserIds: Record<string, string> = {
      'sprout-hill': 'sprout',
      'magic-spring': 'spring',
      'rainbow-bridge': 'bridge',
      'cloud-garden': 'castle',
      'starlight-palace': 'gate',
    };
    snapshot.themes.forEach(theme => {
      if (theme.unlocked && phaserIds[theme.theme_slug]) this.unlockedThemes.add(phaserIds[theme.theme_slug]);
    });
    this.renderThemeClouds();
  }

  private renderThemeClouds() {
    this.themeClouds.forEach((cloud, id) => {
      const zone = themeZones.find(item => item.id === id);
      if (!zone) return;
      cloud.setPosition(this.offsetX + (zone.startX - this.cameraX) * this.viewportScale,
        this.offsetY + (180 - this.cameraY) * this.viewportScale);
      cloud.setScale(this.viewportScale);
      if (this.unlockedThemes.has(id) && cloud.visible && !this.revealingThemes.has(id)) {
        this.revealingThemes.add(id);
        this.tweens.add({ targets: cloud, alpha: 0, duration: 900, ease: 'Sine.easeOut', onComplete: () => cloud.setVisible(false) });
      } else if (!this.unlockedThemes.has(id)) {
        this.revealingThemes.delete(id);
        cloud.setVisible(true).setAlpha(1);
      }
    });
  }

  private isBlockedPoint(point: Point) {
    return blockedZones.some(zone => point.x >= zone.x && point.x <= zone.x + zone.width && point.y >= zone.y && point.y <= zone.y + zone.height);
  }

  private addRouteNode(pointer: Phaser.Input.Pointer) {
    const target = this.screenToWorld(pointer.x, pointer.y);
    const nearest = nearestRouteDistance(this.editableRoute, target);
    const segmentWidth = routeWidthAtDistance(this.editableRoute, nearest.along);
    if (nearest.distance > segmentWidth / 2 + 36) return false;
    this.editableRoute.splice(nearest.segmentIndex + 1, 0, { ...nearest.point, width: segmentWidth });
    this.selectedRouteIndex = nearest.segmentIndex + 1;
    this.publishRouteCoordinates();
    this.renderDebug();
    return true;
  }

  private deleteRouteNode(pointer: Phaser.Input.Pointer) {
    if (this.editableRoute.length <= 2) return false;
    let closestIndex: number | null = null;
    let closestScreenDistance = Number.POSITIVE_INFINITY;
    this.editableRoute.forEach((routePoint, index) => {
      const screenPoint = this.worldToScreen(routePoint);
      const screenDistance = Math.hypot(pointer.x - screenPoint.x, pointer.y - screenPoint.y);
      if (screenDistance < closestScreenDistance) {
        closestScreenDistance = screenDistance;
        closestIndex = index;
      }
    });
    if (closestIndex === null || closestScreenDistance > 28) return false;
    this.editableRoute.splice(closestIndex, 1);
    this.selectedRouteIndex = null;
    this.distance = Math.min(this.distance, routeLength(this.editableRoute));
    this.publishRouteCoordinates();
    this.renderTraveler();
    this.renderDebug();
    return true;
  }

  private routeText() {
    return JSON.stringify(this.editableRoute.map(point => ({ x: Math.round(point.x), y: Math.round(point.y), width: Math.round(point.width) })), null, 2);
  }

  private publishRouteCoordinates() {
    if (this.worldLayers.length) this.refreshPathRepairs();
    window.dispatchEvent(new CustomEvent('pikipick:phaser-route-updated', { detail: { text: this.routeText() } }));
  }

  private async copyRouteCoordinates() {
    if (!this.debugEnabled) return;
    try {
      await navigator.clipboard.writeText(this.routeText());
      window.dispatchEvent(new CustomEvent('pikipick:phaser-route-copied', { detail: { success: true } }));
    } catch {
      window.dispatchEvent(new CustomEvent('pikipick:phaser-route-copied', { detail: { success: false } }));
    }
  }

  private cleanupDebugTools() {
    if (this.copyRouteListener) window.removeEventListener('pikipick:copy-phaser-route', this.copyRouteListener);
    if (this.adjustWidthListener) window.removeEventListener('pikipick:adjust-phaser-route-width', this.adjustWidthListener);
    if (this.rewardsListener) window.removeEventListener('pikipick:rewards-updated', this.rewardsListener);
    this.copyRouteListener = undefined;
    this.adjustWidthListener = undefined;
    this.rewardsListener = undefined;
    this.input.off('pointermove', this.handleDebugPointerMove, this);
    this.input.off('pointerup', this.endDebugDrag, this);
  }

  private screenToWorld(x: number, y: number): Point {
    return { x: (x - this.offsetX) / this.viewportScale + this.cameraX, y: (y - this.offsetY) / this.viewportScale + this.cameraY };
  }

  private worldToScreen(point: Point): Point {
    return { x: this.offsetX + (point.x - this.cameraX) * this.viewportScale, y: this.offsetY + (point.y - this.cameraY) * this.viewportScale };
  }

  private updateCamera() {
    const visibleWidth = this.scale.width / this.viewportScale;
    const visibleHeight = this.scale.height / this.viewportScale;
    const maxCameraX = Math.max(0, WORLD_WIDTH - visibleWidth);
    const maxCameraY = Math.max(0, WORLD_HEIGHT - visibleHeight);
    const travelerPoint = pointAtDistance(this.editableRoute, this.distance);
    this.cameraX = Math.max(0, Math.min(maxCameraX, travelerPoint.x - visibleWidth / 2));
    this.cameraY = Math.max(0, Math.min(maxCameraY, travelerPoint.y - visibleHeight / 2));
  }

  private layout() {
    const width = Math.max(1, this.scale.width);
    const height = Math.max(1, this.scale.height);
    const fitScale = Math.max(width / WORLD_WIDTH, height / WORLD_HEIGHT);
    this.viewportScale = fitScale;
    // Keep world origin at the top-left. Oversized viewports are handled by
    // cameraX/cameraY so the start landmark is not cropped by a centered offset.
    this.offsetX = 0;
    this.offsetY = 0;

    if (!this.initialPositioned) {
      // The Phaser test route intentionally starts at Sprout Hill. The camera
      // then follows Piki instead of placing the first test frame in the
      // middle of the panorama.
      const debugQuery = this.debugEnabled ? new URLSearchParams(window.location.search) : null;
      const requestedDebugX = Number(debugQuery?.get('debugX'));
      const requestedDebugStart = debugQuery?.get('debugStart') ?? null;
      const startZone = themeZones.find(zone => zone.id === requestedDebugStart);
      this.distance = Number.isFinite(requestedDebugX) && debugQuery?.has('debugX')
        ? routeDistanceAtX(this.editableRoute, Math.max(0, Math.min(WORLD_WIDTH, requestedDebugX)))
        : startZone ? routeDistanceAtX(this.editableRoute, startZone.anchorX) : 0;
      this.initialPositioned = true;
    }

    this.updateCamera();
    this.renderWorldLayers();
    this.renderThemeClouds();
    this.renderTraveler();
    if (this.debugEnabled) this.renderDebug();
  }

  private renderWorldLayers() {
    this.backdropLayers.forEach(({ art, image }) => {
      image
        .setPosition(this.offsetX + (art.x - this.cameraX) * this.viewportScale, this.offsetY + (art.y - this.cameraY) * this.viewportScale)
        .setDisplaySize(art.width * this.viewportScale, art.height * this.viewportScale);
    });
    this.worldLayers.forEach(({ art, image }) => {
      image
        .setPosition(this.offsetX + (art.x - this.cameraX) * this.viewportScale, this.offsetY + (art.y - this.cameraY) * this.viewportScale)
        .setDisplaySize(art.width * this.viewportScale, art.height * this.viewportScale);
    });
  }

  private renderTraveler() {
    if (!this.traveler) return;
    const moving = this.targetDistance !== null || Boolean(this.leftKey?.isDown) || Boolean(this.rightKey?.isDown);
    const frameIndex = Math.floor(this.walkedDistance / WALK_FRAME_DISTANCE) % 4 + 1;
    const texture = moving ? `piki-walk-${this.facing}-${String(frameIndex).padStart(2, '0')}` : 'piki-idle-front';
    const footAnchor = moving ? WALK_FOOT_ANCHOR : IDLE_FOOT_ANCHOR;
    this.traveler.setTexture(texture).setOrigin(footAnchor.x, footAnchor.y);
    const point = this.worldToScreen(pointAtDistance(this.editableRoute, this.distance));
    if (import.meta.env.DEV) {
      const worldFoot = pointAtDistance(this.editableRoute, this.distance);
      this.game.canvas.dataset.walkState = JSON.stringify({ ...worldFoot, distance: this.distance, moving, facing: this.facing, frameIndex, cameraX: this.cameraX, scale: this.viewportScale, screenX: point.x, screenY: point.y });
    }
    // The traveler sprite is positioned in screen coordinates after worldToScreen.
    // Keep its intended UI pixel size independent of the panorama/camera zoom.
    const displayWidth = PIKI_SCREEN_WIDTH;
    const displayHeight = displayWidth * (moving ? 1 : 1199 / 1312);
    this.traveler.setPosition(point.x, point.y).setDisplaySize(displayWidth, displayHeight);
    this.traveler.setFlipX(false);
  }

  private renderDebug() {
    if (!this.debugLayer) return;
    this.debugLayer.clear();
    this.debugLayer.setVisible(!this.debugCleanView);
    this.themeDebugLabels.forEach(label => label.setVisible(!this.debugCleanView));
    if (this.debugText) this.debugText.setVisible(!this.debugCleanView);
    if (!this.debugCleanView) {
    this.debugLayer.lineStyle(1, 0x65c878, 0.28);
    for (let distance = 0; distance <= routeLength(this.editableRoute); distance += 35) {
      const point = this.worldToScreen(pointAtDistance(this.editableRoute, distance));
      this.debugLayer.fillStyle(0x65c878, 0.18);
      this.debugLayer.fillCircle(point.x, point.y, routeWidthAtDistance(this.editableRoute, distance) * this.viewportScale / 2);
    }
    this.debugLayer.lineStyle(3, 0x43a85d, 0.95);
    this.debugLayer.beginPath();
    this.editableRoute.forEach((routePoint, index) => {
      const point = this.worldToScreen(routePoint);
      if (index === 0) this.debugLayer?.moveTo(point.x, point.y); else this.debugLayer?.lineTo(point.x, point.y);
    });
    this.debugLayer.strokePath();
    this.editableRoute.forEach(routePoint => {
      const point = this.worldToScreen(routePoint);
      const blocked = !this.isWalkablePoint(routePoint);
      this.debugLayer?.fillStyle(blocked ? 0xff5964 : 0xffd35a, 1);
      this.debugLayer?.fillCircle(point.x, point.y, this.selectedRouteIndex !== null && this.editableRoute[this.selectedRouteIndex] === routePoint ? 9 : 6);
    });
    blockedZones.forEach(zone => {
      const topLeft = this.worldToScreen({ x: zone.x, y: zone.y });
      this.debugLayer?.fillStyle(0x39a9d6, 0.24);
      this.debugLayer?.fillRect(topLeft.x, topLeft.y, zone.width * this.viewportScale, zone.height * this.viewportScale);
    });
    themeZones.forEach(zone => {
      const top = this.worldToScreen({ x: zone.startX, y: 84 });
      this.debugLayer?.lineStyle(2, 0xffa34d, 0.8);
      this.debugLayer?.lineBetween(top.x, top.y, top.x, this.scale.height - 20);
    });
    themeZones.forEach((zone, index) => {
      const label = this.themeDebugLabels[index];
      const screenPoint = this.worldToScreen({ x: (zone.startX + zone.endX) / 2, y: this.cameraY + 150 / this.viewportScale });
      label?.setPosition(screenPoint.x, screenPoint.y);
      label?.setVisible(screenPoint.x >= -80 && screenPoint.x <= this.scale.width + 80);
    });
    const foot = this.worldToScreen(pointAtDistance(this.editableRoute, this.distance));
    this.debugLayer.lineStyle(3, 0xff4f6d, 1);
    this.debugLayer.strokeCircle(foot.x, foot.y, 9);
    }
    const theme = themeZones.find(zone => {
      const point = pointAtDistance(this.editableRoute, this.distance);
      return point.x >= zone.startX && point.x <= zone.endX;
    });
    if (theme && theme.id !== this.lastThemeId) {
      this.lastThemeId = theme.id;
      window.dispatchEvent(new CustomEvent('pikipick:phaser-theme-changed', { detail: { id: theme.id, label: theme.label } }));
    }
    if (this.debugText) this.debugText.setText(`DEBUG  path points: ${this.editableRoute.length}  |  world: ${WORLD_WIDTH} x ${WORLD_HEIGHT}\nzone: ${theme?.label ?? '연결 구간'}  |  cameraX: ${Math.round(this.cameraX)}\nwalk width: ${Math.round(routeWidthAtDistance(this.editableRoute, this.distance))}px  |  blue = blocked\nfoot contact: (${Math.round(pointAtDistance(this.editableRoute, this.distance).x)}, ${Math.round(pointAtDistance(this.editableRoute, this.distance).y)})\nYellow: drag  |  Double-click: add  |  Alt-click: delete\nRed ring: foot contact`);
  }
}

export function SecretLandPhaserScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const debugEnabled = new URLSearchParams(window.location.search).has('debug');
  const [debugRouteText, setDebugRouteText] = useState('경로점을 드래그하면 좌표가 여기에 표시됩니다.');
  const [copyStatus, setCopyStatus] = useState('');
  const [currentTheme, setCurrentTheme] = useState('새싹 언덕');

  useEffect(() => {
    if (!debugEnabled) return undefined;
    const handleRouteUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string }>).detail;
      if (detail?.text) setDebugRouteText(detail.text);
    };
    const handleRouteCopied = (event: Event) => {
      const success = (event as CustomEvent<{ success?: boolean }>).detail?.success;
      setCopyStatus(success ? '복사됨' : '브라우저 클립보드 권한을 확인하세요.');
    };
    const handleThemeChanged = (event: Event) => {
      const label = (event as CustomEvent<{ label?: string }>).detail?.label;
      if (label) setCurrentTheme(label);
    };
    window.addEventListener('pikipick:phaser-route-updated', handleRouteUpdate);
    window.addEventListener('pikipick:phaser-route-copied', handleRouteCopied);
    window.addEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    return () => {
      window.removeEventListener('pikipick:phaser-route-updated', handleRouteUpdate);
      window.removeEventListener('pikipick:phaser-route-copied', handleRouteCopied);
      window.removeEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    };
  }, [debugEnabled]);

  useEffect(() => {
    let active = true;
    const syncRewards = async () => {
      const snapshot = await learningRecordingService.readRewards();
      if (active && snapshot) window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
    };
    void syncRewards();
    const timer = window.setInterval(() => void syncRewards(), 5000);
    const handleThemeChanged = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      const slugs: Record<string, string> = { sprout: 'sprout-hill', spring: 'magic-spring', bridge: 'rainbow-bridge', castle: 'cloud-garden', gate: 'starlight-palace' };
      if (id && slugs[id]) void learningRecordingService.markThemeDiscovered(slugs[id]);
    };
    window.addEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || gameRef.current) return undefined;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host,
      transparent: false,
      backgroundColor: '#8fd0eb',
      scene: [SproutHillScene],
      scale: { mode: Phaser.Scale.RESIZE, width: 1280, height: 720 },
      render: { antialias: true, roundPixels: true },
    });
    gameRef.current = game;
    return () => {
      game.destroy(true);
      gameRef.current = null;
    };
  }, []);

  return <main className="secret-land-phaser" aria-label="피키픽 비밀나라 새싹 언덕과 마법 샘 Phaser 화면">
    <div ref={hostRef} className="secret-land-phaser__canvas" />
    <div className="secret-land-phaser__hud">
      <div>
        <span>피키픽 비밀나라</span>
        <h1>새싹 언덕 → 마법 샘 → 무지개 다리 → 구름 정원 → 별빛 궁전</h1>
        <p>방향키 또는 보행 가능한 길을 눌러 이동해요</p>
      </div>
      <a href="/play/world">기존 비밀나라로 돌아가기</a>
    </div>
    {debugEnabled && <aside className="secret-land-phaser__debug-controls" aria-label="Phaser 경로 디버그 편집기">
      <div className="secret-land-phaser__debug-actions">
        <button type="button" onClick={() => window.dispatchEvent(new Event('pikipick:copy-phaser-route'))}>경로 좌표 복사</button>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:adjust-phaser-route-width', { detail: { delta: -8 } }))}>폭 −</button>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:adjust-phaser-route-width', { detail: { delta: 8 } }))}>폭 +</button>
      </div>
      <span>현재 탐험지: {currentTheme}</span>
      {copyStatus && <span>{copyStatus}</span>}
      <pre>{debugRouteText}</pre>
    </aside>}
  </main>;
}
