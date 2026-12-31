import Phaser from 'phaser';

const FRAGMENT = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform vec2 uTexel;
uniform float uStrength;
varying vec2 outTexCoord;
vec3 bright(vec2 offset) {
  vec3 c = texture2D(uMainSampler, outTexCoord + offset * uTexel).rgb;
  // Only strong, saturated or near-white light blooms, so pale salt stays crisp.
  float peak = max(c.r, max(c.g, c.b));
  return c * smoothstep(0.86, 1.0, peak);
}
void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);
  vec3 glow = vec3(0.0);
  if (uStrength > 0.0) {
    glow += (bright(vec2(2.0, 0.0)) + bright(vec2(-2.0, 0.0)) + bright(vec2(0.0, 2.0)) + bright(vec2(0.0, -2.0))) * 0.13;
    glow += (bright(vec2(3.5, 3.5)) + bright(vec2(-3.5, 3.5)) + bright(vec2(3.5, -3.5)) + bright(vec2(-3.5, -3.5))) * 0.08;
    glow += (bright(vec2(8.0, 0.0)) + bright(vec2(-8.0, 0.0)) + bright(vec2(0.0, 8.0)) + bright(vec2(0.0, -8.0))) * 0.05;
  }
  gl_FragColor = vec4(base.rgb + glow * uStrength, base.a);
}`;

/** Camera effect for the world only; the HUD and enemy bullets draw above it, untouched. */
export class BloomPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  strength = 0.55;

  constructor(game: Phaser.Game) {
    super({ game, name: 'bloom', fragShader: FRAGMENT });
  }

  override onPreRender(): void {
    this.set1f('uStrength', this.strength);
    this.set2f('uTexel', 1 / this.renderer.width, 1 / this.renderer.height);
  }
}
