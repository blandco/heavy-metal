import modules from '../data/modules.json';
import type { SimEvent } from '../sim/types';
import { VIEW_W, type World } from '../sim/world';
import type { AudioEngine } from './engine';
import type { SongName } from './music';

const SLAMS = ['slam1', 'slam2', 'slam3', 'slam4'] as const;
const WARN_SECONDS = 5;
/** One pitch per floor plate, so the pattern can be learned by ear. */
const PLATE_RATES = [1, 1.26, 1.5, 2];

/** Turns game events into sound. */
export class GameAudio {
  private lastSecond = -1;

  constructor(private readonly audio: AudioEngine) {}

  music(world: World): void {
    // The boss's death plays out without music.
    if (world.boss?.beaten) return;
    if (world.metal) this.audio.playMusic('metal');
    else if (world.superWeapon) this.audio.playMusic('superWeapon');
    else {
      const { level, boss } = world.level.data.music ?? { level: 'level', boss: 'boss' };
      this.audio.playMusic((world.boss ? boss : level) as SongName);
    }
  }

  /** Countdown beeps, once per second. */
  update(world: World): void {
    const ticks = world.status === 'continue' ? world.continueTicksLeft : world.superWeapon && !world.sequence ? world.superWeapon.ticksLeft : 0;
    const second = Math.ceil(ticks / 60);
    if (second === this.lastSecond) return;
    this.lastSecond = second;
    if (world.status === 'continue') this.audio.play('tick');
    else if (second > 0 && second <= WARN_SECONDS && ticks < modules.superWeaponTicks) this.audio.play('warn', { volume: 0.7 });
  }

  handle(e: SimEvent, world: World): void {
    const a = this.audio;
    const pan = 'x' in e ? ((e.x / VIEW_W) * 2 - 1) * 0.6 : 0;
    const vary = 0.94 + Math.random() * 0.12;
    switch (e.type) {
      case 'shot':
        if (e.kind === 'rivetGun') a.play('rivet', { pan, volume: 0.5, rate: vary });
        else if (e.kind === 'brineCutter') a.play('cutter', { pan, volume: 0.5, rate: vary });
        else a.play('superWeaponShot', { pan, volume: world.metal ? 0.45 : 0.8, rate: vary });
        break;
      case 'enemyHit': case 'tileHit': a.play('hit', { pan, volume: 0.35, rate: vary }); break;
      case 'shotBlocked': a.play('clank', { pan, volume: 0.4, rate: vary }); break;
      case 'fuseLit': a.play('fuse', { pan, volume: 0.6 }); break;
      case 'enemyKilled': if (e.kind !== 'powder') a.play(e.kind === 'target' ? 'shatter' : 'explosion', { pan, volume: 0.75, rate: vary }); break;
      case 'explosion': a.play(e.radius > 80 ? 'bigExplosion' : 'explosion', { pan, rate: e.radius > 80 ? 1.25 : 0.85, volume: 0.9 }); break;
      case 'tileBroken': a.play(e.tile === 'c' ? 'shatter' : 'crumble', { pan, volume: 0.7, rate: vary }); break;
      case 'enemyShot': a.play('enemyShot', { pan, volume: 0.45, rate: vary }); break;
      case 'enemyCharge': a.play('charge', { pan, volume: 0.25 }); break;
      case 'drillWarn': a.play('rumble', { pan, volume: 0.8 }); break;
      case 'drillErupt': case 'geyser': a.play('erupt', { pan, volume: 0.7, rate: vary }); break;
      case 'chargeThrown': a.play('throwCharge', { pan, volume: 0.6 }); break;
      case 'playerHurt': a.play('hurt', { pan }); break;
      case 'playerDied': a.play('death', { pan }); break;
      case 'splash': a.play('splash', { pan, volume: e.big ? 0.6 : 0.25, rate: vary }); break;
      case 'pickup': a.play('pickup', { volume: 0.7 }); break;
      case 'moduleCollected': a.play('module'); break;
      case 'moduleDropped': case 'moduleExpired': a.play('moduleLost'); break;
      case 'challengeStarted': a.play('challengeStart'); break;
      case 'challengeWon': a.play('challengeWin'); break;
      case 'challengeFailed': a.play('challengeFail'); break;
      case 'sequenceMusicCut': a.cutToSilence(); break;
      case 'sequenceSlam':
        if (e.index === 0) a.endSilence();
        a.play(SLAMS[e.index]!);
        break;
      case 'sequenceName':
        a.play('nameHit');
        if (e.word === 0) a.playAnnouncer();
        break;
      case 'superWeaponBlast': a.play('bigExplosion', { volume: 0.9 }); this.music(world); break;
      case 'superWeaponEnded': case 'continued': this.music(world); break;
      case 'bossArrived': a.play('bossRoar'); this.music(world); break;
      case 'bossCharge': a.play('bossRoar', { volume: 0.8, rate: 1.2 }); break;
      case 'bossDroppedModule': a.play('slam2', { pan }); break;
      case 'lobLaunched': a.play('lob', { pan, volume: 0.6, rate: vary }); break;
      case 'lobLanded': a.play('erupt', { pan, volume: 0.7, rate: vary * 0.85 }); break;
      case 'miteLit': a.play('skitter', { pan, volume: 0.5, rate: vary }); break;
      case 'beamOn': a.play('beam', { pan, volume: 0.35, rate: vary }); break;
      case 'beaconTurned': a.play('turned', { pan, volume: 0.9 }); break;
      case 'shotReflected': a.play('ping', { pan, volume: 0.5, rate: vary }); break;
      case 'prismTurned': a.play('ping', { pan, volume: 0.6, rate: 0.7 }); break;
      case 'rockFell': a.play('crumble', { pan, volume: 0.55, rate: vary * 0.8 }); break;
      case 'gasVent': a.play('hiss', { pan, volume: 0.3, rate: 0.7 }); break;
      case 'gasHiss': a.play('hiss', { pan, volume: 0.6 }); break;
      case 'gasBurn': a.play('gasBurn', { pan, volume: 0.9, rate: vary }); break;
      case 'lurkerStir': a.play('skitter', { pan, volume: 0.7, rate: 0.55 }); break;
      case 'flitterDive': a.play('dive', { pan, volume: 0.45, rate: vary }); break;
      case 'lampLit': a.play('lampOn', { pan, rate: 1 + (3 - e.left) * 0.12 }); break;
      case 'lampOut': a.play('lampOut', { pan }); break;
      case 'plateShown': case 'plateHit': a.play('plate', { pan, rate: PLATE_RATES[e.note]! }); break;
      case 'plateWrong': a.play('plateWrong', { pan }); break;
      case 'bossSplit': a.play('bigExplosion'); a.play('bossRoar', { rate: 1.3 }); break;
      case 'switchHit': a.play('switchOn', { pan, rate: 1 + (3 - e.left) * 0.12 }); break;
      case 'liftHit': a.play('clank', { pan, volume: 0.8, rate: 0.6 }); break;
      case 'bossCracked': a.play('slam3', { pan }); a.play('crumble', { pan }); break;
      case 'bossPour': a.play('erupt', { rate: 0.6 }); a.play('rumble'); break;
      case 'bossStage': a.stopMusic(0.4); a.play('bigExplosion'); break;
      case 'bossReady': a.play('bossRoar', { rate: 1.35 }); this.music(world); break;
      case 'bossSlam': a.play('bigExplosion', { pan, volume: 0.8 }); break;
      case 'bossDefeated': a.stopMusic(0.5); a.play('bigExplosion'); break;
      case 'levelCleared': a.play('challengeWin'); a.playMusic(world.metal ? 'metal' : 'title'); break;
      case 'continueStarted': case 'gameOver': a.stopMusic(0.8); break;
      default: break;
    }
  }
}
