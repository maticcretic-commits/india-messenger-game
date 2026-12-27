/**
 * Quality+ (27 Dec 2026 research pass): accessibility + performance fixes
 * similar cozy games ship and we were missing:
 * - Text size A-/A+ (HUD), high-contrast HUD, captions on/off — persisted.
 * - Auto quality: if FPS stays low, pixel ratio drops step by step so
 *   phone stays smooth instead of heating up. Never drops gameplay.
 * - Replay story / reset, how-to-play recap in one ⚙ panel (top-left).
 * Original work. No copied assets.
 */
import type * as THREE from 'three';
import { announce } from './a11y';

const KEY = 'pfb-quality-plus-v1';
interface QP { text: number; contrast: boolean; captions: boolean; smooth: boolean }
let qp: QP = { text: 1, contrast: false, captions: true, smooth: true };
try { const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (raw) qp = { ...qp, ...raw }; } catch { /* fresh */ }
function persist(): void { try { localStorage.setItem(KEY, JSON.stringify(qp)); } catch { /* ok */ } }

let captionEl: HTMLDivElement | null = null;
let captionTimer = 0;
/** Visual caption for important sounds/events (bell, delivery, honk). */
export function caption(text: string): void {
  if (!qp.captions) return;
  if (!captionEl) {
    captionEl = document.createElement('div');
    captionEl.id = 'caption-bar';
    captionEl.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:44;' +
      'background:rgba(0,0,0,0.82);color:#fff;border-radius:10px;padding:6px 14px;font-size:15px;' +
      'font-weight:600;pointer-events:none;display:none;text-align:center;max-width:88vw;';
    document.body.appendChild(captionEl);
  }
  captionEl.textContent = text;
  captionEl.style.display = 'block';
  window.clearTimeout(captionTimer);
  captionTimer = window.setTimeout(() => { if (captionEl) captionEl.style.display = 'none'; }, 3200);
}

function apply(): void {
  const ids = ['mission-card', 'story-box', 'tutorial-box', 'credits-box', 'caption-bar'];
  for (const id of ids) {
    const el = document.getElementById(id) as HTMLElement | null;
    if (el) {
      (el.style as CSSStyleDeclaration & { zoom?: string }).zoom = String(qp.text);
      if (qp.contrast && id === 'mission-card') {
        el.style.background = '#000'; el.style.color = '#ffe45e'; el.style.borderColor = '#ffe45e';
      } else if (id === 'mission-card') {
        el.style.background = 'rgba(255,253,246,0.94)'; el.style.color = '#2b2620'; el.style.borderColor = '#2b2620';
      }
    }
  }
}

let panel: HTMLDivElement | null = null;
function togglePanel(): void {
  if (panel) { panel.remove(); panel = null; return; }
  panel = document.createElement('div');
  panel.id = 'quality-panel';
  panel.style.cssText = 'position:fixed;left:10px;top:64px;z-index:48;width:min(280px,84vw);' +
    'background:rgba(255,253,246,0.98);border:3px solid #2b2620;border-radius:16px;padding:12px;' +
    'color:#2b2620;font-size:15px;box-shadow:0 8px 24px rgba(0,0,0,0.35);';
  const btn = (label: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.style.cssText = 'display:block;width:100%;margin:6px 0;padding:10px;border-radius:12px;' +
      'border:2px solid #2b2620;background:#ffd98a;font-size:15px;font-weight:700;touch-action:manipulation;';
    b.addEventListener('click', fn); return b;
  };
  const head = document.createElement('div');
  head.style.cssText = 'font-weight:900;font-size:16px';
  head.textContent = '⚙️ Easy play settings';
  panel.appendChild(head);
  const refresh = (): void => { const p = panel; panel = null; p?.remove(); togglePanel(); };
  panel.append(
    btn(`Text size: ${Math.round(qp.text * 100)}%  (tap = bigger)`, () => {
      qp.text = qp.text >= 1.4 ? 0.9 : Math.round((qp.text + 0.15) * 100) / 100;
      persist(); apply(); announce(`Text size ${Math.round(qp.text * 100)} percent`, true); refresh();
    }),
    btn(`High contrast: ${qp.contrast ? 'ON' : 'OFF'}`, () => { qp.contrast = !qp.contrast; persist(); apply(); refresh(); }),
    btn(`Captions: ${qp.captions ? 'ON' : 'OFF'}`, () => { qp.captions = !qp.captions; persist(); caption('[captions on]'); refresh(); }),
    btn(`Smooth mode (auto quality): ${qp.smooth ? 'ON' : 'OFF'}`, () => { qp.smooth = !qp.smooth; persist(); refresh(); }),
    btn('❓ How to play', () => {
      announce('Left stick move. Drag right side camera. Follow gold arrow to delivery place.', true);
      caption('Left stick = move · Drag right = camera · Gold arrow = go here');
    }),
    btn('🔄 Replay Lucknow story', () => {
      if (window.confirm('Replay story from Chapter 1? Coins stay, story restarts.')) {
        try {
          const raw = JSON.parse(localStorage.getItem('lucknow-story-v2') ?? 'null');
          if (raw) { raw.step = 0; localStorage.setItem('lucknow-story-v2', JSON.stringify(raw)); }
        } catch { /* ok */ }
        window.location.reload();
      }
    }),
    btn('Close', () => { panel?.remove(); panel = null; }),
  );
  document.body.appendChild(panel);
}

/** FPS watchdog: drop pixel ratio in steps if the phone struggles. */
export function initQualityPlus(renderer: THREE.WebGLRenderer): void {
  if (document.getElementById('quality-btn')) return;
  const b = document.createElement('button');
  b.id = 'quality-btn'; b.type = 'button'; b.textContent = '⚙️';
  b.setAttribute('aria-label', 'Easy play settings: text size, contrast, captions, smooth mode');
  b.title = 'Easy play settings';
  b.style.cssText = 'position:fixed;left:10px;top:10px;z-index:47;width:40px;height:40px;' +
    'border-radius:14px;border:2px solid rgba(43,38,32,0.75);background:rgba(255,253,246,0.88);' +
    'font-size:19px;touch-action:manipulation;box-shadow:0 3px 10px rgba(0,0,0,0.25);';
  b.addEventListener('click', (e) => { e.stopPropagation(); togglePanel(); });
  document.body.appendChild(b);
  apply();
  window.setInterval(apply, 2000); // HUD boxes are created later; keep settings applied

  let frames = 0; let last = performance.now() + 15000; let lowStreak = 0; let told = false; // grace: loading/login is not gameplay FPS
  const tick = (): void => {
    frames++;
    const now = performance.now();
    if (now - last >= 3000) {
      const fps = (frames * 1000) / (now - last);
      frames = 0; last = now;
      if (qp.smooth && fps < 24) {
        lowStreak++;
        if (lowStreak >= 2) {
          const cur = renderer.getPixelRatio();
          if (cur > 0.7) {
            renderer.setPixelRatio(Math.max(0.7, Math.round((cur - 0.15) * 100) / 100));
            if (!told) { told = true; caption('[smooth mode: quality lowered for speed]'); announce('Smooth mode lowered quality for speed.', true); }
          }
          lowStreak = 0;
        }
      } else lowStreak = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
