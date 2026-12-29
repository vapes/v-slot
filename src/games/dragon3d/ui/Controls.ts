import { Group } from 'three';
import {
  formatMoney, goToLobby, soundSettings, t, type BetControlsState, type GameActions, type Hud, type LoopViewPort, type SpinControl,
} from '@/engine/headless';
import { config, scene3d, uiAnchor, type UiAnchorName } from '../config';
import { Label, Plate, type LabelStyle } from '../gl/Label';
import type { Taps } from '../gl/Taps';
import { view } from '../gl/view';
import { Button3D, type ButtonKind, type IconName } from './Button3D';

const CAPTION: LabelStyle = { size: 13, fill: ['#FFE9A6', '#F2B84B'], shadow: 1.5 };
const VALUE: LabelStyle = { size: 17, fill: '#FFFFFF', shadow: 2, maxWidth: 145 };
const ORDER = 40;
/** Buttons above this line belong to the upper corners. */
const TOP_ROW = 100;

/** SPIN / STOP: presses are routed by the engine GameInput through hitTest. */
class SpinButton extends Button3D implements SpinControl {
  isStopMode = false;
  setStopMode(stop: boolean): void {
    this.isStopMode = stop;
    this.show(stop ? 'stop' : 'spin');
    this.active = stop;
  }
  hitTest(x: number, y: number): boolean { return this.hit(x, y - view.top); } // the engine counts from the top of the canvas
}

/** Everything around the reels: painted buttons (icons only, no captions), balance / bet plates. */
export class Controls implements LoopViewPort {
  readonly group = new Group();
  readonly spinButton: SpinButton;
  readonly hud: Hud;
  private buttons: Button3D[] = [];
  private minus: Button3D;
  private plus: Button3D;
  private auto: Button3D;
  private turbo: Button3D;
  private buy: Button3D;

  constructor(actions: GameActions, taps: Taps) {
    const button = (name: UiAnchorName, icons: IconName[], onTap: () => void, kind?: ButtonKind): Button3D => {
      const a = uiAnchor(name);
      const b = new Button3D(a.x, a.y, a.r, icons, kind);
      return this.wire(b, taps, onTap);
    };
    const s = uiAnchor('spin');
    this.spinButton = new SpinButton(s.x, s.y, s.r, ['spin', 'stop'], 'hero');
    this.buttons.push(this.spinButton);
    window.addEventListener('pointerup', () => { this.spinButton.pressed = false; });
    taps.onAnyPress.push((x, y) => { if (this.spinButton.hit(x, y)) this.spinButton.pressed = true; });

    this.minus = button('minus', ['minus'], () => actions.changeBet(-1), 'step');
    this.plus = button('plus', ['plus'], () => actions.changeBet(1), 'step');
    button('info', ['info'], actions.openPaytable);
    this.auto = button('auto', ['auto'], actions.toggleAutoplay);
    this.turbo = button('turbo', ['turbo'], actions.toggleQuickSpin);
    this.buy = button('buy', ['cart'], actions.buyFeature);
    this.buildCorner(taps);

    this.hud = this.buildHud();
    this.group.add(...this.buttons.map(b => b.group));
    // tall screens: the corner buttons go up to the edge, the big ones down towards the thumb
    const low = (['info', 'auto', 'turbo', 'buy', 'spin'] as const).map(n => uiAnchor(n).y);
    const from = Math.min(...low) - 1, places = this.buttons.map(b => b.y);
    view.onChange(() => this.buttons.forEach((b, i) => {
      b.moveTo(places[i] + (places[i] < TOP_ROW ? -view.top : places[i] > from ? view.bottom * scene3d.view.buttons : 0));
    }));
  }

  private wire(b: Button3D, taps: Taps, onTap: () => void): Button3D {
    this.buttons.push(b);
    taps.add({
      layer: 0, hit: (x, y) => b.hit(x, y),
      onTap: () => { if (b.enabled) onTap(); },
      onPress: (down) => { b.pressed = down && b.enabled; },
    });
    return b;
  }

  /** Home (left), sound and fullscreen (right). */
  private buildCorner(taps: Taps): void {
    const { homeButton: h, soundButton: s } = config;
    this.wire(new Button3D(h.x, h.y, h.r ?? 22, ['home']), taps, goToLobby);
    const sound = this.wire(new Button3D(s!.x, s!.y, s!.r ?? 22, ['sound', 'muted']), taps, () => { soundSettings.toggle(); });
    const draw = () => sound.show(soundSettings.muted ? 'muted' : 'sound');
    soundSettings.onChange(draw);
    draw();
    const f = uiAnchor('fullscreen');
    const full = this.wire(new Button3D(f.x, f.y, f.r, ['fullscreen', 'windowed']), taps, toggleFullscreen);
    document.addEventListener('fullscreenchange', () => full.show(document.fullscreenElement ? 'windowed' : 'fullscreen'));
  }

  private buildHud(): Hud {
    const plate = (name: UiAnchorName) => {
      const a = uiAnchor(name);
      const p = new Plate(10).size(a.w, a.h).at(a.x, a.y, -6);
            this.group.add(p);
    };
    plate('balanceBox');
    plate('betBox');
    for (const [name, key] of [['balanceLabel', 'label.balance'], ['betLabel', 'label.bet']] as const) {
      const a = uiAnchor(name);
      this.group.add(new Label({ ...CAPTION, maxWidth: a.w }, ORDER, t(key)).at(a.x, a.y));
    }
    const value = (name: UiAnchorName, maxWidth: number) => {
      const a = uiAnchor(name);
      const l = new Label({ ...VALUE, maxWidth }, ORDER).at(a.x, a.y);
      this.group.add(l);
      return l;
    };
    const balance = value('balanceValue', 140), bet = value('betValue', 88);
    return {
      updateBalanceDisplay(b, total) {
        balance.set(formatMoney(config, b));
        bet.set(formatMoney(config, total));
      },
    };
  }

  setBetControls({ enabled, canDecrease, canIncrease, canBuy }: BetControlsState): void {
    this.minus.enabled = enabled && canDecrease;
    this.plus.enabled = enabled && canIncrease;
    this.buy.enabled = canBuy;
  }

  setAutoplay(on: boolean): void {
    this.auto.active = on;
    this.auto.spin = on ? 0.35 : 0;
  }

  setQuickSpin(on: boolean): void { this.turbo.active = on; }

  update(dt: number): void {
    for (const b of this.buttons) b.update(dt);
  }
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  else document.documentElement.requestFullscreen?.().catch(() => undefined);
}
