import { settings, saveSettings } from '../settings';
import { snapDir } from '../sim/directions';
import { IDLE_INPUT, type PlayerInput } from '../sim/types';
import { VIEW_H, VIEW_W } from '../sim/world';
import { RotateRepeat } from './rotate-repeat';
import { applyDeadZone } from './stick';

/** "keyboard" includes the mouse. */
export type Device = 'keyboard' | number;
export type MenuAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'start';
export interface MenuEvent {
  action: MenuAction;
  device: Device;
}

const MOVE_DEAD_ZONE = 0.22;
const AIM_DEAD_ZONE = 0.4;
const TRIGGER_THRESHOLD = 0.3;
const STICK_MENU = 0.6;
const REPEAT_FIRST_MS = 380;
const REPEAT_NEXT_MS = 130;

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight']);
const MENU_KEYS: Record<string, MenuAction> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'start', NumpadEnter: 'start', Space: 'confirm', Escape: 'back', KeyP: 'back',
};
/** Standard gamepad layout: A, B, Start and the d-pad. Not the triggers: they are held and tapped in play. */
const PAD_BUTTONS: [number, MenuAction][] = [
  [0, 'confirm'], [1, 'back'], [9, 'start'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'],
];

/** The single reader for keyboard, mouse and gamepads, for both play and menus. */
export class InputHub {
  private readonly down = new Set<string>();
  /** Presses since the last tick, so a tap between ticks still counts. */
  private readonly pressed = new Map<string, number>();
  private readonly rotate = new RotateRepeat();
  private readonly menu: MenuEvent[] = [];
  private readonly padHeld = new Map<string, number>();
  /** Letters typed on the title screen, or null elsewhere. */
  private typed: string | null = null;
  private mouse: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    window.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse = { x: ((e.clientX - r.left) / r.width) * VIEW_W, y: ((e.clientY - r.top) / r.height) * VIEW_H };
    });
    canvas.addEventListener('mousedown', (e) => this.press(`Mouse${e.button}`));
    window.addEventListener('mouseup', (e) => this.down.delete(`Mouse${e.button}`));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Menu presses since the last call. Only the scene in charge should call this. */
  takeMenu(): MenuEvent[] {
    this.pollPads();
    return this.menu.splice(0);
  }

  /** One press at a time, for menus where a press can replace the menu itself. */
  nextMenu(): MenuEvent | undefined {
    this.pollPads();
    return this.menu.shift();
  }

  /** The title screen listens for a typed word. While it does, M is only a letter. */
  listenForWords(on: boolean): void {
    this.typed = on ? '' : null;
  }

  /** True once, after the word was typed. */
  takeWord(word: string): boolean {
    if (!this.typed?.endsWith(word)) return false;
    this.typed = '';
    return true;
  }

  /** Throwing the horns: both triggers held. */
  horns(device: Device): boolean {
    const pad = device === 'keyboard' ? null : getPad(device);
    return Boolean(pad && [6, 7].every((b) => (pad.buttons[b]?.value ?? 0) > TRIGGER_THRESHOLD));
  }

  isConnected(device: Device): boolean {
    return device === 'keyboard' || Boolean(getPad(device));
  }

  /** Between menu and play: a press that closed a menu must not also fire, but held movement carries on. */
  settle(): void {
    for (const code of this.down) if (!MOVE_KEYS.has(code)) this.down.delete(code);
    this.pressed.clear();
    this.menu.length = 0;
  }

  /** Forget everything, for when the window loses the keyboard. */
  readonly releaseAll = (): void => {
    this.down.clear();
    this.pressed.clear();
    this.menu.length = 0;
  };

  /** Call exactly once per logic tick and device. The player position is in view pixels. */
  sample(device: Device, playerX: number, playerY: number, currentAim: number): PlayerInput {
    return device === 'keyboard' ? this.sampleKeyboard(playerX, playerY, currentAim) : samplePad(device, currentAim);
  }

  private sampleKeyboard(playerX: number, playerY: number, currentAim: number): PlayerInput {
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
    if (settings.mouseAim) {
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
    return input;
  }

  private pollPads(): void {
    const now = performance.now();
    for (const pad of navigator.getGamepads()) {
      if (!isUsable(pad)) continue;
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      const on = new Map<MenuAction, boolean>(PAD_BUTTONS.map(([b, action]) => [action, Boolean(pad.buttons[b]?.pressed)]));
      if (x < -STICK_MENU) on.set('left', true);
      if (x > STICK_MENU) on.set('right', true);
      if (y < -STICK_MENU) on.set('up', true);
      if (y > STICK_MENU) on.set('down', true);
      for (const [action, isDown] of on) {
        const key = `${pad.index}:${action}`;
        const next = this.padHeld.get(key);
        if (!isDown) this.padHeld.delete(key);
        else if (next === undefined || now >= next) {
          this.menu.push({ action, device: pad.index });
          // Only directions repeat while held.
          const repeats = action === 'up' || action === 'down' || action === 'left' || action === 'right';
          this.padHeld.set(key, repeats ? now + (next === undefined ? REPEAT_FIRST_MS : REPEAT_NEXT_MS) : Infinity);
        }
      }
    }
  }

  private press(code: string): void {
    this.down.add(code);
    this.pressed.set(code, (this.pressed.get(code) ?? 0) + 1);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    // Leave browser shortcuts such as Cmd+W and Ctrl+D alone.
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const action = MENU_KEYS[e.code];
    if (action || GAME_KEYS.has(e.code)) e.preventDefault();
    if (action && (!e.repeat || e.code.startsWith('Arrow'))) this.menu.push({ action, device: 'keyboard' });
    if (e.repeat) return;
    if (GAME_KEYS.has(e.code)) this.press(e.code);
    if (this.typed !== null) {
      if (/^[a-z]$/i.test(e.key)) this.typed = (this.typed + e.key.toUpperCase()).slice(-12);
    } else if (e.code === 'KeyM') {
      settings.mouseAim = !settings.mouseAim;
      saveSettings();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    // macOS sends no keyup for keys released while Cmd is held.
    if (e.key === 'Meta') this.releaseAll();
    else this.down.delete(e.code);
  };
}

function isUsable(pad: Gamepad | null | undefined): pad is Gamepad {
  return Boolean(pad?.connected && pad.axes.length >= 2 && pad.buttons.length >= 8);
}

function getPad(index: number): Gamepad | null {
  const pad = navigator.getGamepads()[index];
  return isUsable(pad) ? pad : null;
}

function samplePad(index: number, currentAim: number): PlayerInput {
  const input = { ...IDLE_INPUT };
  const pad = getPad(index);
  if (!pad) return input;
  const move = applyDeadZone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, MOVE_DEAD_ZONE);
  input.moveX = move.x;
  input.moveY = move.y;
  const aimX = pad.axes[2] ?? 0;
  const aimY = pad.axes[3] ?? 0;
  if (Math.hypot(aimX, aimY) > AIM_DEAD_ZONE) input.aim = snapDir(aimX, aimY, currentAim);
  input.fire = (pad.buttons[7]?.value ?? 0) > TRIGGER_THRESHOLD;
  input.secondary = (pad.buttons[6]?.value ?? 0) > TRIGGER_THRESHOLD;
  return input;
}
