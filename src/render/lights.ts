import type Phaser from 'phaser';
import { MAX_LIGHTS, QUALITY, settings } from '../settings';

interface LightRequest {
  x: number;
  y: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
  priority: number;
}

const MAX_REQUESTS = 128;

/**
 * Collects every light wanted this frame and hands the most important ones to
 * Phaser's normal-map lighting. Nothing is allocated while playing.
 */
export class LightRig {
  readonly ambient = { r: 0.5, g: 0.5, b: 0.5 };
  readonly requests: LightRequest[] = Array.from({ length: MAX_REQUESTS }, () => ({
    x: 0, y: 0, radius: 0, r: 1, g: 1, b: 1, intensity: 0, priority: 0,
  }));
  count = 0;
  /** How many requests were given a real light. */
  used = 0;
  private readonly lights: Phaser.GameObjects.Light[];

  constructor(private readonly scene: Phaser.Scene) {
    scene.lights.enable();
    this.lights = Array.from({ length: MAX_LIGHTS }, () => scene.lights.addLight(0, 0, 1, 0xffffff, 0).setVisible(false));
  }

  begin(): void {
    this.count = 0;
  }

  /** @param priority higher survives when there are more requests than lights */
  add(x: number, y: number, radius: number, color: number, intensity: number, priority = 1): void {
    if (this.count >= MAX_REQUESTS || intensity <= 0) return;
    const q = this.requests[this.count++]!;
    q.x = x;
    q.y = y;
    q.radius = radius;
    q.r = ((color >> 16) & 255) / 255;
    q.g = ((color >> 8) & 255) / 255;
    q.b = (color & 255) / 255;
    q.intensity = intensity;
    q.priority = priority;
  }

  commit(camY: number, viewHeight: number): void {
    for (let i = this.count - 1; i >= 0; i--) {
      const q = this.requests[i]!;
      if (q.y + q.radius >= camY && q.y - q.radius <= camY + viewHeight) continue;
      // Swap off-screen requests out of the live range.
      this.count--;
      this.requests[i] = this.requests[this.count]!;
      this.requests[this.count] = q;
    }
    const wanted = Math.min(this.count, QUALITY[settings.quality].lights);
    // Partial selection sort: cheap for a handful of lights.
    for (let i = 0; i < wanted; i++) {
      let best = i;
      for (let j = i + 1; j < this.count; j++) if (this.requests[j]!.priority > this.requests[best]!.priority) best = j;
      const q = this.requests[best]!;
      this.requests[best] = this.requests[i]!;
      this.requests[i] = q;
      const light = this.lights[i]!;
      light.setVisible(true).setPosition(q.x, q.y).setRadius(q.radius).setIntensity(q.intensity);
      light.color.set(q.r, q.g, q.b);
    }
    for (let i = wanted; i < this.lights.length; i++) this.lights[i]!.setVisible(false);
    this.used = wanted;
    this.scene.lights.ambientColor.set(this.ambient.r, this.ambient.g, this.ambient.b);
  }
}
