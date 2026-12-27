/**
 * Phone-first controls (27 Dec 2026 fix — user: "no control on phone,
 * person is rotating, everything is difficult"):
 * - LEFT thumb: FIXED, always-visible joystick (bottom-left). It never
 *   jumps to where the finger lands, so the thumb always knows where it is.
 * - RIGHT thumb: drag anywhere on the right side to turn the camera.
 *   A short clean tap still interacts with the world.
 * - Camera NEVER auto-rotates. It only moves when the player drags
 *   (or taps the reset button). Movement is camera-relative.
 * - Sensitivity is adjustable (buttons in main.ts) and remembered.
 * Keyboard (WASD/arrows + Space/E) and mouse-drag stay as desktop fallback.
 */

export function isTouchControls(): boolean {
  if (typeof window === 'undefined') return false;
  const forced = new URLSearchParams(window.location.search).get('touch');
  if (forced === '1') return true;
  if (forced === '0') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return coarse || window.innerWidth < 820 || 'ontouchstart' in window;
}

const SENS_KEY = 'lucknow-cam-sensitivity';
const JOY_RADIUS = 46; // px of knob travel

export class Input {
  private keys = new Set<string>();
  private jumpQueued = false;
  private spaceHeld = false;

  // joystick state (unit circle, y UP-positive)
  private joyX = 0;
  private joyY = 0;
  private joyPointerId: number | null = null;
  private knob: HTMLDivElement | null = null;

  // camera drag accumulation (radians), consumed each frame by main.ts
  private camYaw = 0;
  private camPitch = 0;
  /** 0.4 (slow) .. 2.0 (fast); 1 = default. Persisted. */
  sensitivity = 1;

  /** Fired on a clean tap (short, no drag) on the world. */
  onTapWorld: ((clientX: number, clientY: number) => void) | null = null;

  // right-side drag / tap tracking
  private dragId: number | null = null;
  private dragLastX = 0;
  private dragLastY = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragT0 = 0;
  private dragMoved = 0;

  constructor(private readonly el: HTMLElement) {
    const saved = Number(localStorage.getItem(SENS_KEY));
    if (saved >= 0.4 && saved <= 2) this.sensitivity = saved;

    window.addEventListener('keydown', (e) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)
      ) {
        e.preventDefault();
      }
      if (e.key === ' ') {
        if (!e.repeat) {
          this.jumpQueued = true;
          this.spaceHeld = true;
        }
        return;
      }
      this.keys.add(e.key.toLowerCase());
      this.keys.add(e.code.toLowerCase());
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
      this.keys.delete(e.code.toLowerCase());
      if (e.key === ' ') this.spaceHeld = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.resetJoystick();
    });

    if (isTouchControls()) this.buildJoystick();

    // Unified pointer handling on the canvas: drag = camera, tap = interact.
    // The joystick and buttons are DOM above the canvas, so their touches
    // never reach here — left thumb and right thumb stay independent.
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    el.addEventListener('pointermove', (e) => this.onPointerMove(e));
    el.addEventListener('pointerup', (e) => this.onPointerUp(e));
    el.addEventListener('pointercancel', (e) => this.onPointerUp(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setSensitivity(v: number): void {
    this.sensitivity = Math.min(2, Math.max(0.4, Math.round(v * 10) / 10));
    try {
      localStorage.setItem(SENS_KEY, String(this.sensitivity));
    } catch {
      /* private mode — sensitivity just won't persist */
    }
  }

  /** Camera drag since last frame, in radians. Zero when not dragging. */
  consumeCameraDrag(): { yaw: number; pitch: number } {
    const d = { yaw: this.camYaw, pitch: this.camPitch };
    this.camYaw = 0;
    this.camPitch = 0;
    return d;
  }

  /** Camera-space move vector: x = strafe right, y = forward. */
  moveVec(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    const k = this.keys;
    if (k.has('w') || k.has('arrowup') || k.has('keyw')) y += 1;
    if (k.has('s') || k.has('arrowdown') || k.has('keys')) y -= 1;
    if (k.has('d') || k.has('arrowright') || k.has('keyd')) x += 1;
    if (k.has('a') || k.has('arrowleft') || k.has('keya')) x -= 1;
    // Joystick with a small deadzone so a resting thumb doesn't drift.
    const jx = this.joyX;
    const jy = this.joyY;
    const jlen = Math.hypot(jx, jy);
    if (jlen > 0.12) {
      const scale = Math.min(1, (jlen - 0.12) / 0.88);
      x += (jx / jlen) * scale;
      y += (jy / jlen) * scale;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  consumeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  queueJump(): void {
    this.jumpQueued = true;
  }

  isSpaceHeld(): boolean {
    return this.spaceHeld;
  }

  // ---------- fixed visible joystick ----------
  private buildJoystick(): void {
    const hud = document.getElementById('hud');
    if (hud) hud.style.display = 'none'; // keyboard hint is noise on phone
    const base = document.createElement('div');
    base.id = 'joystick-base';
    base.setAttribute('aria-label', 'Move joystick');
    base.style.cssText =
      'position:fixed;left:22px;bottom:26px;width:132px;height:132px;' +
      'border-radius:50%;z-index:30;touch-action:none;' +
      'background:radial-gradient(circle,rgba(255,253,246,0.28),rgba(255,253,246,0.12));' +
      'border:3px solid rgba(255,255,255,0.75);' +
      'box-shadow:0 4px 16px rgba(0,0,0,0.35);';
    // direction ticks so it reads as a stick, not a button
    base.innerHTML = ''; // no text on the stick — knob reads by itself
    const knob = document.createElement('div');
    knob.id = 'joystick-knob';
    knob.style.cssText =
      'position:absolute;left:50%;top:50%;width:58px;height:58px;' +
      'margin:-29px 0 0 -29px;border-radius:50%;pointer-events:none;' +
      'background:radial-gradient(circle at 35% 30%,#fff6df,#e8a33d);' +
      'border:3px solid rgba(255,255,255,0.9);' +
      'box-shadow:0 3px 10px rgba(0,0,0,0.4);';
    base.appendChild(knob);
    document.body.appendChild(base);
    this.knob = knob;

    const hint = document.createElement('div');
    hint.id = 'controls-hint';
    hint.textContent = 'Left stick: move  •  Right drag: camera';
    hint.style.cssText =
      'position:fixed;left:50%;bottom:8px;transform:translateX(-50%);' +
      'z-index:29;pointer-events:none;white-space:nowrap;' +
      'background:rgba(20,16,10,0.55);color:#fff6df;border-radius:999px;' +
      'padding:4px 12px;font-size:12px;font-weight:600;';
    document.body.appendChild(hint);
    window.setTimeout(() => {
      hint.style.transition = 'opacity 1.2s';
      hint.style.opacity = '0';
      window.setTimeout(() => hint.remove(), 1400);
    }, 7000);

    const setFromEvent = (e: PointerEvent) => {
      const r = base.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > JOY_RADIUS) {
        dx = (dx / len) * JOY_RADIUS;
        dy = (dy / len) * JOY_RADIUS;
      }
      this.joyX = dx / JOY_RADIUS;
      this.joyY = -dy / JOY_RADIUS;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.joyPointerId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      setFromEvent(e);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      setFromEvent(e);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.resetJoystick();
    };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
  }

  private resetJoystick(): void {
    this.joyPointerId = null;
    this.joyX = 0;
    this.joyY = 0;
    if (this.knob) this.knob.style.transform = 'translate(0px,0px)';
  }

  // ---------- right-side camera drag / tap ----------
  private onPointerDown(e: PointerEvent): void {
    if (this.dragId !== null) return; // one camera finger at a time
    this.dragId = e.pointerId;
    this.dragLastX = this.dragStartX = e.clientX;
    this.dragLastY = this.dragStartY = e.clientY;
    this.dragT0 = performance.now();
    this.dragMoved = 0;
  }

  private onPointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.dragId) return;
    const dx = e.clientX - this.dragLastX;
    const dy = e.clientY - this.dragLastY;
    this.dragLastX = e.clientX;
    this.dragLastY = e.clientY;
    this.dragMoved += Math.abs(dx) + Math.abs(dy);
    if (this.dragMoved < 6) return; // still could be a tap
    // ~0.005 rad/px at sensitivity 1: a half-screen swipe ≈ 100°.
    const k = 0.005 * this.sensitivity;
    this.camYaw -= dx * k; // drag right -> look right
    this.camPitch += dy * k * 0.7; // drag down -> camera rises
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerId !== this.dragId) return;
    const dt = performance.now() - this.dragT0;
    const moved = Math.hypot(
      e.clientX - this.dragStartX,
      e.clientY - this.dragStartY,
    );
    if (dt < 280 && moved < 12 && this.onTapWorld) {
      this.onTapWorld(e.clientX, e.clientY);
    }
    this.dragId = null;
  }
}
