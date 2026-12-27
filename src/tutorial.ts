/**
 * Kid Tutorial — 60-second playable first delivery.
 *
 * Based on ChatGPT's UX spec + Grok's #1 priority fix.
 * Zero reading required. Icon-first, animation-first.
 *
 * Phases:
 * 0. MOVE (0-12s):   Glowing marker + golden footprints. "Walk here!"
 * 1. MEET (12-25s):  NPC waves, speech bubble pulses. "Say hi!"
 * 2. ACCEPT (25-38s): Big envelope, tap to take it. "Take the letter!"
 * 3. DELIVER (38-55s): Floating envelope marker + trail. "Bring it here!"
 * 4. CELEBRATE (55-60s): Stamp earned! "You did it!" → Explore / Next
 *
 * Rules:
 * - If stuck 4s: re-animate the relevant control
 * - After 8s idle: ghost-hand demo
 * - No failure states, no timers, no punishment
 * - Skip button always visible (top-right)
 * - Persists completion in localStorage
 */

import * as THREE from 'three';
import { toon, PAL, inkOutline } from './sketch';

export type TutorialPhase = 'move' | 'meet' | 'accept' | 'deliver' | 'celebrate' | 'done';

const TUTORIAL_KEY = 'india-messenger-tutorial-done';

export function isTutorialDone(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTutorialDone(): void {
  try {
    localStorage.setItem(TUTORIAL_KEY, '1');
  } catch {
    /* ignore */
  }
}

export interface TutorialCallbacks {
  /** Get player world position */
  getPlayerPos: () => THREE.Vector3;
  /** Get player yaw (for orienting markers in front of the player) */
  getPlayerYaw?: () => number;
  /** Move the tutorial target marker */
  onPhaseChange: (phase: TutorialPhase) => void;
  /** Called when tutorial completes */
  onComplete: () => void;
}

export class KidTutorial {
  private phase: TutorialPhase = 'move';
  private phaseTime = 0;
  private stuckTime = 0;
  private lastPlayerPos = new THREE.Vector3();
  private scene: THREE.Scene;
  private cb: TutorialCallbacks;
  private markers = new THREE.Group();
  private footprintTrail: THREE.Mesh[] = [];
  private envelopeMarker: THREE.Mesh | null = null;
  private envelopeBaseY: number | null = null;
  private skipBtn: HTMLButtonElement | null = null;
  private promptEl: HTMLDivElement | null = null;
  private ghostHand: THREE.Mesh | null = null;

  // Phase icons (emoji — universally understood, no reading needed)
  private static PHASE_ICON: Record<TutorialPhase, string> = {
    move: '👣',
    meet: '👋',
    accept: '✉️',
    deliver: '🎯',
    celebrate: '🎉',
    done: '',
  };

  private static PHASE_WORDS: Record<TutorialPhase, string> = {
    move: 'Walk here!',
    meet: 'Say hi!',
    accept: 'Take the letter!',
    deliver: 'Bring it there!',
    celebrate: 'You did it!',
    done: '',
  };

  constructor(scene: THREE.Scene, cb: TutorialCallbacks) {
    this.scene = scene;
    this.cb = cb;
    this.lastPlayerPos.copy(cb.getPlayerPos());
    scene.add(this.markers);
    this.buildUI();
    this.setPhase('move');
  }

  private buildUI(): void {
    // Big icon prompt (top-center, kid-readable)
    this.promptEl = document.createElement('div');
    this.promptEl.id = 'tutorial-prompt';
    this.promptEl.style.cssText = `
      position: fixed; top: 18px; left: 50%; transform: translateX(-50%);
      background: rgba(255,255,255,0.95); border: 4px solid #2b2620;
      border-radius: 24px; padding: 12px 28px; font-size: 28px;
      font-family: system-ui, sans-serif; z-index: 1000;
      display: flex; align-items: center; gap: 12px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.2);
      transition: transform 0.3s ease;
    `;
    document.body.appendChild(this.promptEl);

    // Skip button (top-right, always visible)
    this.skipBtn = document.createElement('button');
    this.skipBtn.id = 'tutorial-skip';
    this.skipBtn.textContent = 'Skip ⏭️';
    this.skipBtn.style.cssText = `
      position: fixed; top: 18px; right: 18px;
      background: rgba(255,255,255,0.9); border: 3px solid #2b2620;
      border-radius: 16px; padding: 10px 18px; font-size: 18px;
      font-family: system-ui, sans-serif; z-index: 1001; cursor: pointer;
    `;
    this.skipBtn.onclick = () => this.complete();
    document.body.appendChild(this.skipBtn);
  }

  private setPhase(p: TutorialPhase): void {
    this.phase = p;
    this.phaseTime = 0;
    this.stuckTime = 0;
    this.cb.onPhaseChange(p);

    // Update prompt
    if (this.promptEl) {
      if (p === 'done') {
        this.promptEl.style.display = 'none';
      } else {
        this.promptEl.style.display = 'flex';
        this.promptEl.innerHTML = `
          <span style="font-size: 36px;">${KidTutorial.PHASE_ICON[p]}</span>
          <span style="font-weight: bold; color: #2b2620;">${KidTutorial.PHASE_WORDS[p]}</span>
        `;
        // Pulse animation
        this.promptEl.style.transform = 'translateX(-50%) scale(1.1)';
        setTimeout(() => {
          if (this.promptEl) this.promptEl.style.transform = 'translateX(-50%) scale(1)';
        }, 300);
      }
    }

    // Clear old markers
    while (this.markers.children.length > 0) {
      const c = this.markers.children[0];
      this.markers.remove(c);
    }
    this.footprintTrail = [];
    this.envelopeMarker = null;
    this.envelopeBaseY = null;

    this.buildPhaseMarkers(p);
  }

  private buildPhaseMarkers(p: TutorialPhase): void {
    if (p === 'move') {
      // Golden footprints trail (5 footprints leading forward)
      const footGeo = new THREE.SphereGeometry(0.18, 8, 6);
      footGeo.scale(1, 0.3, 1.4);
      for (let i = 0; i < 5; i++) {
        const foot = new THREE.Mesh(footGeo, toon(0xd4a017));
        // Position in front of player (we'll update in tick)
        foot.position.set((i % 2 === 0 ? -0.25 : 0.25), 0.1, -1.5 - i * 0.8);
        this.markers.add(foot);
        this.footprintTrail.push(foot);
      }
      // Glowing destination ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.8, 0.12, 8, 24),
        toon(0xd4a017),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.15, -6);
      this.markers.add(ring);
      this.envelopeMarker = ring;
    } else if (p === 'meet' || p === 'accept') {
      // Big pulsing envelope above target
      const env = this.buildEnvelope(1.2);
      env.position.set(0, 2.5, 0);
      this.markers.add(env);
      this.envelopeMarker = env;
    } else if (p === 'deliver') {
      // Floating envelope + trail
      const env = this.buildEnvelope(1.5);
      env.position.set(0, 3, 0);
      this.markers.add(env);
      this.envelopeMarker = env;
    } else if (p === 'celebrate') {
      // Confetti burst (simple colored spheres)
      for (let i = 0; i < 12; i++) {
        const c = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 6, 5),
          toon([0xe63b1f, 0xd4a017, 0x3ec6d3, 0x7a8c3f][i % 4]),
        );
        const a = (i / 12) * Math.PI * 2;
        c.position.set(Math.cos(a) * 1.5, 1 + Math.random(), Math.sin(a) * 1.5);
        this.markers.add(c);
      }
    }
  }

  private buildEnvelope(s: number): THREE.Mesh {
    // Simple envelope: box + flap triangle
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.7, s * 0.1), toon(0xf5ead0));
    inkOutline(body, 0.04);
    group.add(body);
    const flap = new THREE.Mesh(new THREE.ConeGeometry(s * 0.5, s * 0.3, 4), toon(0xe8dcc0));
    flap.rotation.y = Math.PI / 4;
    flap.rotation.x = Math.PI;
    flap.position.y = s * 0.2;
    group.add(flap);
    // Return as single mesh (use group as marker)
    const wrapper = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
    wrapper.add(group);
    return wrapper;
  }

  /** Call when player reaches the move target */
  reachedMoveTarget(): void {
    if (this.phase === 'move') this.setPhase('meet');
  }

  /** Call when player talks to the tutorial NPC */
  metNPC(): void {
    if (this.phase === 'meet') this.setPhase('accept');
  }

  /** Call when player accepts the tutorial letter */
  acceptedLetter(): void {
    if (this.phase === 'accept') this.setPhase('deliver');
  }

  /** Call when player delivers the tutorial letter */
  deliveredLetter(): void {
    if (this.phase === 'deliver') this.setPhase('celebrate');
  }

  /** Call when celebrate animation done (or after 5s) */
  finishCelebration(): void {
    if (this.phase === 'celebrate') this.complete();
  }

  private complete(): void {
    this.setPhase('done');
    markTutorialDone();
    // Cleanup UI
    if (this.promptEl) this.promptEl.remove();
    if (this.skipBtn) this.skipBtn.remove();
    this.scene.remove(this.markers);
    this.cb.onComplete();
  }

  update(dt: number, t: number): void {
    if (this.phase === 'done') return;

    this.phaseTime += dt;

    // Check if player is stuck (not moving)
    const pos = this.cb.getPlayerPos();

    // Anchor markers to the player (flat world: group follows player pos + yaw)
    this.markers.position.set(pos.x, pos.y, pos.z);
    if (this.cb.getPlayerYaw) {
      this.markers.rotation.set(0, this.cb.getPlayerYaw(), 0);
    }

    if (pos.distanceTo(this.lastPlayerPos) < 0.05) {
      this.stuckTime += dt;
    } else {
      this.stuckTime = 0;
    }
    this.lastPlayerPos.copy(pos);

    // If stuck 4s: pulse the prompt
    if (this.stuckTime > 4 && this.promptEl) {
      this.promptEl.style.transform = 'translateX(-50%) scale(1.15)';
      setTimeout(() => {
        if (this.promptEl) this.promptEl.style.transform = 'translateX(-50%) scale(1)';
      }, 400);
      this.stuckTime = 0; // reset to avoid spam
    }

    // Animate markers
    if (this.envelopeMarker) {
      // Bob up and down (absolute, not accumulating)
      if (this.envelopeBaseY === null) this.envelopeBaseY = this.envelopeMarker.position.y;
      this.envelopeMarker.position.y = this.envelopeBaseY + Math.sin(t * 3) * 0.15;
      // Pulse scale
      const s = 1 + Math.sin(t * 4) * 0.08;
      this.envelopeMarker.scale.setScalar(s);
    }

    // Animate footprints (sparkle in sequence)
    this.footprintTrail.forEach((foot, i) => {
      const phase = (t * 2 + i * 0.5) % (this.footprintTrail.length * 0.5);
      const bright = phase < 0.5 ? 1.3 : 1.0;
      foot.scale.setScalar(bright);
    });

    // Auto-advance celebrate after 5 seconds
    if (this.phase === 'celebrate' && this.phaseTime > 5) {
      this.finishCelebration();
    }
  }

  getPhase(): TutorialPhase {
    return this.phase;
  }
}
