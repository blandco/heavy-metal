import Phaser from 'phaser';
import type { Level } from '../sim/level';
import { VIEW_H, VIEW_W } from '../sim/world';
import { DEPTH } from './depth';
import type { LightRig } from './lights';

const LIGHTS = 8;
const RIPPLES = 14;
const RIPPLE_SECONDS = 1.3;

const FRAGMENT = `
precision highp float;
uniform float uTime;
uniform float uScroll;
uniform float uRows;
uniform float uFlood;
uniform float uDetail;
uniform float uMolten;
uniform vec3 uIsland;
uniform vec3 uAmbient;
uniform vec4 uLights[${LIGHTS}];
uniform vec3 uColors[${LIGHTS}];
uniform vec4 uRipples[${RIPPLES}];
uniform sampler2D iChannel0;
varying vec2 fragCoord;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 screen = vec2(floor(fragCoord.x), floor(${VIEW_H}.0 - fragCoord.y));
  vec2 world = vec2(screen.x, screen.y + uScroll);
  vec2 cell = world / 32.0;
  float mask = texture2D(iChannel0, vec2(cell.x / 20.0, cell.y / uRows)).r;
  float wobble = noise(world * 0.09 + uTime * 0.35) - 0.5;
  float film = uFlood * 1.25 - noise(world * 0.035) * 0.75;
  // Slag closes in around an island instead of rising everywhere at once.
  float shore = length(world - uIsland.xy) - uIsland.z;
  if (uIsland.z > 0.0) film = uFlood * 1.1 * smoothstep(-6.0, 10.0, shore);
  float level = max(mask, film) + wobble * 0.22;
  if (level < 0.5) discard;

  vec2 flow = vec2(uTime * 6.0, uTime * 3.5);
  float n1 = noise((world + flow) * 0.075);
  float n2 = noise((world * vec2(1.0, 1.6) - flow.yx) * 0.11 + 7.0);
  float caustic = 1.0 - abs(n1 + n2 - 1.0) * 2.4;
  float depth = smoothstep(0.5, 1.0, level);
  float ripple = 0.0;
  for (int i = 0; i < ${RIPPLES}; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    float d = length((world - r.xy) * vec2(1.0, 1.5));
    float front = r.z * r.w;
    ripple += (1.0 - r.z) * smoothstep(3.0, 0.0, abs(d - front));
    ripple += (1.0 - r.z) * 0.5 * smoothstep(2.0, 0.0, abs(d - front * 0.55));
  }

  if (uMolten > 0.5) {
    // Bright veins between plates of dark crust, lit from within.
    vec2 drift = world + vec2(uTime * 2.4, uTime * 4.2);
    float plates = noise(drift * 0.055) * 0.65 + noise(drift * 0.14 + 3.0) * 0.35;
    float vein = 1.0 - smoothstep(0.0, 0.11, abs(plates - 0.5));
    float heat = clamp(0.2 + vein * 0.52 + (n2 - 0.5) * 0.35 + ripple * 0.4 + 0.06 * sin(uTime * 1.3 + world.y * 0.02), 0.0, 1.0);
    heat = floor(heat * 6.0 + 0.5) / 6.0;
    vec3 molten = mix(vec3(0.17, 0.05, 0.04), vec3(0.62, 0.18, 0.03), smoothstep(0.0, 0.45, heat));
    molten = mix(molten, vec3(0.88, 0.42, 0.06), smoothstep(0.45, 0.8, heat));
    molten = mix(molten, vec3(1.0, 0.72, 0.26), smoothstep(0.8, 1.0, heat));
    float rim = step(level, 0.57 + wobble * 0.08);
    molten = mix(molten, vec3(1.0, 0.8, 0.36), rim * 0.8);
    gl_FragColor = vec4(molten, 1.0);
    return;
  }

  // Posterized like the sprites, so water sits in the same palette.
  float tone = clamp(0.62 - depth * 0.42 + caustic * 0.28 + ripple * 0.5, 0.0, 1.0);
  tone = floor(tone * 5.0 + 0.5) / 5.0;
  vec3 color = mix(vec3(0.03, 0.17, 0.21), vec3(0.11, 0.42, 0.47), smoothstep(0.0, 0.6, tone));
  color = mix(color, vec3(0.42, 0.78, 0.77), smoothstep(0.6, 1.0, tone));

  vec3 light = uAmbient;
  vec3 glint = vec3(0.0);
  float slope = n1 - n2;
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec4 l = uLights[i];
    if (l.w <= 0.0) continue;
    vec2 d = world - l.xy;
    float falloff = clamp(1.0 - dot(d, d) / (l.z * l.z), 0.0, 1.0);
    light += uColors[i] * l.w * falloff * 0.8;
    // Broken vertical streaks under each light, like lamps on dark water.
    vec2 m = vec2(d.x + slope * 26.0, max(0.0, d.y - 6.0) * 0.42);
    float streak = clamp(1.0 - length(m) / (l.z * 0.32), 0.0, 1.0);
    glint += uColors[i] * l.w * step(0.52, caustic * 0.55 + streak * 0.6) * streak * step(0.0, d.y);
  }
  color = color * min(light, vec3(1.7)) + floor(glint * 4.0) / 4.0 * 0.55 * uDetail;
  color += ripple * 0.16 * light;

  float foam = step(level, 0.56 + wobble * 0.08);
  color = mix(color, vec3(0.86, 0.94, 0.92) * min(light + 0.1, vec3(1.2)), foam * 0.75);
  float alpha = mix(0.6, 0.84, depth) + foam * 0.1;
  gl_FragColor = vec4(color * alpha, alpha);
}`;

export const LIQUIDS = { water: '~', slag: 's' } as const;
export type Liquid = keyof typeof LIQUIDS;

/** One full-view shader that draws all of one liquid, using a mask made from the level tiles. */
export class LiquidView {
  private readonly shader: Phaser.GameObjects.Shader;
  private readonly ripples = Array.from({ length: RIPPLES }, () => ({ x: 0, y: 0, age: 1, size: 0 }));
  private readonly lightData = new Array<number>(LIGHTS * 4).fill(0);
  private readonly colorData = new Array<number>(LIGHTS * 3).fill(0);
  private readonly rippleData = new Array<number>(RIPPLES * 4).fill(0);
  private next = 0;
  private time = 0;

  private readonly tile: string;

  constructor(scene: Phaser.Scene, private readonly level: Level, liquid: Liquid) {
    this.tile = LIQUIDS[liquid];
    const key = `${liquid}-mask`;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const canvas = scene.textures.createCanvas(key, level.cols, level.rows)!;
    const g = canvas.getContext();
    g.fillStyle = '#000';
    g.fillRect(0, 0, level.cols, level.rows);
    g.fillStyle = '#fff';
    for (let r = 0; r < level.rows; r++) {
      for (let c = 0; c < level.cols; c++) if (isWet(level, c, r, this.tile)) g.fillRect(c, r, 1, 1);
    }
    canvas.refresh();
    canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);

    const base = new Phaser.Display.BaseShader(liquid, FRAGMENT, undefined, {
      uTime: { type: '1f', value: 0 }, uScroll: { type: '1f', value: 0 }, uRows: { type: '1f', value: level.rows },
      uFlood: { type: '1f', value: 0 }, uDetail: { type: '1f', value: 1 },
      uMolten: { type: '1f', value: liquid === 'slag' ? 1 : 0 }, uIsland: { type: '3f', value: { x: 0, y: 0, z: 0 } }, uAmbient: { type: '3f', value: { x: 1, y: 1, z: 1 } },
      uLights: { type: '4fv', value: this.lightData }, uColors: { type: '3fv', value: this.colorData },
      uRipples: { type: '4fv', value: this.rippleData },
    });
    this.shader = scene.add.shader(base, 0, 0, VIEW_W, VIEW_H, [key])
      .setOrigin(0).setScrollFactor(0).setDepth(DEPTH.water);
    // This mask is not a power-of-two size, and WebGL reads those as black unless clamped.
    this.shader.setChannel0(key, { wrapS: 'clamp_to_edge', wrapT: 'clamp_to_edge' });
    // Phaser copied the arrays above; point it back at the ones update() fills.
    this.shader.setUniform('uLights.value', this.lightData);
    this.shader.setUniform('uColors.value', this.colorData);
    this.shader.setUniform('uRipples.value', this.rippleData);
  }

  ripple(x: number, y: number, size: number): void {
    Object.assign(this.ripples[this.next]!, { x, y, age: 0, size });
    this.next = (this.next + 1) % RIPPLES;
  }

  /** @param flood how far it has risen, 0..1 @param island a circle that stays dry */
  update(dt: number, scroll: number, flood: number, rig: LightRig, detail: boolean, island?: { x: number; y: number; radius: number } | null): void {
    // Wrapped so shader precision holds up in long sessions.
    this.time = (this.time + dt) % 900;
    const wet = flood > 0.01 || this.anyInView(scroll);
    this.shader.setVisible(wet);
    if (!wet) return;
    for (let i = 0; i < LIGHTS; i++) {
      const q = i < rig.used ? rig.requests[i] : undefined;
      this.lightData[i * 4] = q?.x ?? 0;
      this.lightData[i * 4 + 1] = q?.y ?? 0;
      this.lightData[i * 4 + 2] = q?.radius ?? 1;
      this.lightData[i * 4 + 3] = q?.intensity ?? 0;
      this.colorData[i * 3] = q?.r ?? 0;
      this.colorData[i * 3 + 1] = q?.g ?? 0;
      this.colorData[i * 3 + 2] = q?.b ?? 0;
    }
    this.ripples.forEach((r, i) => {
      r.age = Math.min(1, r.age + dt / RIPPLE_SECONDS);
      this.rippleData[i * 4] = r.x;
      this.rippleData[i * 4 + 1] = r.y;
      this.rippleData[i * 4 + 2] = r.age;
      this.rippleData[i * 4 + 3] = r.age < 1 ? r.size : 0;
    });
    this.shader.setUniform('uTime.value', this.time);
    this.shader.setUniform('uScroll.value', scroll);
    this.shader.setUniform('uFlood.value', flood);
    if (island) this.shader.setUniform('uIsland.value', { x: island.x, y: island.y, z: island.radius });
    this.shader.setUniform('uDetail.value', detail ? 1 : 0);
    this.shader.setUniform('uAmbient.value', { x: rig.ambient.r, y: rig.ambient.g, z: rig.ambient.b });
  }

  private anyInView(scroll: number): boolean {
    const first = Math.floor(scroll / 32);
    for (let r = first; r <= first + 12; r++) {
      for (let c = 0; c < this.level.cols; c++) if (this.level.tileAt(c, r) === this.tile) return true;
    }
    return false;
  }
}

/** Walls beside a liquid count as wet, so it reaches right up to them. */
function isWet(level: Level, c: number, r: number, tile: string): boolean {
  if (level.tileAt(c, r) === tile) return true;
  if (level.tileAt(c, r) !== '#') return false;
  return level.tileAt(c + 1, r) === tile || level.tileAt(c - 1, r) === tile || level.tileAt(c, r + 1) === tile || level.tileAt(c, r - 1) === tile;
}
