import { snapDir } from '../sim/directions';
import type { PlayerInput } from '../sim/world';
import { RotateRepeat } from './rotate-repeat';
import { applyDeadZone } from './stick';

const MOVE_DEAD_ZONE = 0.22;
const AIM_DEAD_ZONE = 0.4;
const TRIGGER_THRESHOLD = 0.3;
const MOUSE_AIM_KEY = 'hb.mouseAim';
const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight',
]);

/** Reads keyboard, mouse and the first gamepad into one PlayerInput per tick. */
export class PlayerInputSource {
  mouseAim = readFlag(MOUSE_AIM_KEY);
  gamepadName: string | null = null;

  private readonly down = new Set<string>();
  /** Presses since the last tick, so a tap between ticks still counts. */
  private readonly pressed = new Map<string, number>();
  private readonly rotate = new RotateRepeat();
  private mouse: { x: number; y: number } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly viewWidth: number,
    private readonly viewHeight: number,
  ) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseAll);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
  }

  /** Call exactly once per logic tick. Player position is in view pixels. */
  sample(playerX: number, playerY: number, currentAim: number): PlayerInput {
    const held = (code: string) => (this.down.has(code) ? 1 : 0);
    const active = (code: string) => this.down.has(code) || this.pressed.has(code);
    const taps = (code: string) => this.pressed.get(code) ?? 0;

    const input: PlayerInput = {
      moveX: held('KeyD') - held('KeyA'),
      moveY: held('KeyS') - held('KeyW'),
      rotate: this.rotate.tick(taps('KeyE') - taps('KeyQ'), held('KeyE') - held('KeyQ')),
      aim: null,
      fire: active('Space'),
      secondary: active('ShiftLeft') || active('ShiftRight'),
    };

    if (this.mouseAim) {
      input.rotate = 0;
      input.fire ||= active('Mouse0');
      input.secondary ||= active('Mouse2');
      if (this.mouse) {
        const dx = this.mouse.x - playerX;
        const dy = this.mouse.y - playerY;
        if (Math.hypot(dx, dy) > 6) input.aim = snapDir(dx, dy, currentAim);
      }
    }
    this.pressed.clear();
    this.mergeGamepad(input, currentAim);
    return input;
  }

  private mergeGamepad(input: PlayerInput, currentAim: number): void {
    const pad = navigator.getGamepads().find((p) => p?.connected && p.mapping === 'standard');
    this.gamepadName = pad?.id ?? null;
    if (!pad) return;
    const move = applyDeadZone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, MOVE_DEAD_ZONE);
    if (move.x !== 0 || move.y !== 0) {
      input.moveX = move.x;
      input.moveY = move.y;
    }
    const aimX = pad.axes[2] ?? 0;
    const aimY = pad.axes[3] ?? 0;
    if (Math.hypot(aimX, aimY) > AIM_DEAD_ZONE) {
      input.aim = snapDir(aimX, aimY, currentAim);
      input.rotate = 0;
    }
    input.fire ||= (pad.buttons[7]?.value ?? 0) > TRIGGER_THRESHOLD;
    input.secondary ||= (pad.buttons[6]?.value ?? 0) > TRIGGER_THRESHOLD;
  }

  private press(code: string): void {
    this.down.add(code);
    this.pressed.set(code, (this.pressed.get(code) ?? 0) + 1);
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    // Leave browser shortcuts such as Cmd+W and Ctrl+D alone.
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (GAME_KEYS.has(e.code)) {
      e.preventDefault();
      if (!e.repeat) this.press(e.code);
    } else if (e.code === 'KeyM' && !e.repeat) {
      this.mouseAim = !this.mouseAim;
      writeFlag(MOUSE_AIM_KEY, this.mouseAim);
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    // macOS sends no keyup for keys released while Cmd is held.
    if (e.key === 'Meta') this.releaseAll();
    else this.down.delete(e.code);
  };

  private readonly releaseAll = () => {
    this.down.clear();
    this.pressed.clear();
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    const r = this.canvas.getBoundingClientRect();
    this.mouse = {
      x: ((e.clientX - r.left) / r.width) * this.viewWidth,
      y: ((e.clientY - r.top) / r.height) * this.viewHeight,
    };
  };

  private readonly onMouseDown = (e: MouseEvent) => this.press(`Mouse${e.button}`);
  private readonly onMouseUp = (e: MouseEvent) => this.down.delete(`Mouse${e.button}`);
  private readonly onContextMenu = (e: MouseEvent) => {
    if (this.mouseAim) e.preventDefault();
  };
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Storage can be blocked; the setting just won't persist.
  }
}
