/**
 * Progress Loop — Grok #5 fix.
 *
 * Kids need to SEE their achievements:
 * - Letter counter (visible in HUD)
 * - Postcard album (viewable collection)
 * - Stickers (earned per delivery, displayed in album)
 *
 * Persists in localStorage.
 */

import { isDelivered } from './delivery';
import { postcardCount } from './postcard';

const PROGRESS_KEY = 'india-messenger-progress';

interface Progress {
  lettersDelivered: number;
  stickers: string[]; // sticker IDs earned
  lastPlayed: string;
}

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) return JSON.parse(raw) as Progress;
  } catch {
    /* ignore */
  }
  return { lettersDelivered: 0, stickers: [], lastPlayed: new Date().toISOString() };
}

function saveProgress(p: Progress): void {
  try {
    p.lastPlayed = new Date().toISOString();
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

// Sticker designs (emoji-based, kid-friendly)
const STICKERS = [
  { id: 'first-letter', icon: '📮', name: 'First Delivery!' },
  { id: 'three-letters', icon: '✉️✉️✉️', name: 'Triple Post!' },
  { id: 'five-letters', icon: '🌟', name: 'Star Postwoman!' },
  { id: 'ten-letters', icon: '👑', name: 'Mail Queen!' },
  { id: 'explorer', icon: '🗺️', name: 'Explorer!' },
] as const;

export function getProgress(): Progress {
  return loadProgress();
}

/** Call after each successful delivery. Returns newly earned stickers. */
export function recordDelivery(): string[] {
  const p = loadProgress();
  p.lettersDelivered++;
  const newStickers: string[] = [];

  // Award stickers at milestones
  const milestones: Array<[number, string]> = [
    [1, 'first-letter'],
    [3, 'three-letters'],
    [5, 'five-letters'],
    [10, 'ten-letters'],
  ];
  for (const [count, id] of milestones) {
    if (p.lettersDelivered >= count && !p.stickers.includes(id)) {
      p.stickers.push(id);
      newStickers.push(id);
    }
  }

  saveProgress(p);
  updateProgressHUD();
  return newStickers;
}

/** Update the HUD letter counter. */
export function updateProgressHUD(): void {
  const p = loadProgress();
  const el = document.getElementById('progress-hud');
  if (el) {
    el.innerHTML = `
      <span style="font-size: 20px;">📮</span>
      <span>${p.lettersDelivered}</span>
      <span style="margin-left: 12px; font-size: 20px;">🖼️</span>
      <span>${postcardCount()}</span>
    `;
  }
}

/** Build the progress HUD element. Call once during init. */
export function buildProgressHUD(): void {
  if (document.getElementById('progress-hud')) return;
  const el = document.createElement('div');
  el.id = 'progress-hud';
  el.style.cssText = `
    position: fixed; top: 58px; left: 10px; z-index: 5;
    background: rgba(255,253,246,0.88); border: 2px solid rgba(43,38,32,0.75);
    border-radius: 999px; padding: 4px 12px;
    font-family: "Segoe Print", "Bradley Hand", cursive, sans-serif;
    font-size: 15px; font-weight: bold; color: #2b2620;
    display: flex; align-items: center; gap: 6px;
    box-shadow: 3px 3px 0 rgba(43,38,32,0.2);
    cursor: pointer;
  `;
  el.title = 'Tap to see your album!';
  el.onclick = () => showAlbum();
  document.body.appendChild(el);
  updateProgressHUD();
}

/** Show the postcard + sticker album overlay. */
export function showAlbum(): void {
  // Remove existing
  const old = document.getElementById('album-overlay');
  if (old) old.remove();

  const p = loadProgress();
  const overlay = document.createElement('div');
  overlay.id = 'album-overlay';
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 50;
    background: rgba(43,38,32,0.6);
    display: flex; align-items: center; justify-content: center;
    padding: 20px;
  `;

  const panel = document.createElement('div');
  panel.style.cssText = `
    background: #fffdf6; border: 4px solid #2b2620; border-radius: 20px;
    padding: 24px; max-width: 480px; width: 100%; max-height: 80vh;
    overflow-y: auto; box-shadow: 5px 5px 0 rgba(0,0,0,0.3);
    font-family: "Segoe Print", "Bradley Hand", cursive, sans-serif;
    transform: rotate(-0.5deg);
  `;

  const stickerHtml = STICKERS.map((s) => {
    const earned = p.stickers.includes(s.id);
    return `
      <div style="
        display: inline-block; margin: 8px; padding: 12px; text-align: center;
        background: ${earned ? '#fff8e1' : '#f0f0f0'};
        border: 3px solid ${earned ? '#d4a017' : '#ccc'};
        border-radius: 16px; opacity: ${earned ? '1' : '0.4'};
        min-width: 100px;
      ">
        <div style="font-size: 32px;">${earned ? s.icon : '🔒'}</div>
        <div style="font-size: 12px; margin-top: 4px;">${s.name}</div>
      </div>
    `;
  }).join('');

  panel.innerHTML = `
    <h2 style="margin: 0 0 8px; color: #2b2620; text-align: center;">🌟 My Album 🌟</h2>
    <p style="text-align: center; color: #6b5f4c; margin: 0 0 16px;">
      ${p.lettersDelivered} letters delivered!
    </p>
    <h3 style="color: #2b2620; margin: 16px 0 8px;">Stickers</h3>
    <div style="text-align: center;">${stickerHtml}</div>
    <div style="text-align: center; margin-top: 20px;">
      <button onclick="document.getElementById('album-overlay').remove()"
        style="font-size: 18px; padding: 10px 28px;">Close</button>
    </div>
  `;

  overlay.appendChild(panel);
  overlay.onclick = (e) => {
    if (e.target === overlay) overlay.remove();
  };
  document.body.appendChild(overlay);
}

/** Show a sticker earned celebration. */
export function showStickerEarned(stickerId: string): void {
  const s = STICKERS.find((x) => x.id === stickerId);
  if (!s) return;

  const el = document.createElement('div');
  el.style.cssText = `
    position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) scale(0);
    z-index: 60; background: #fffdf6; border: 4px solid #d4a017;
    border-radius: 24px; padding: 28px 40px; text-align: center;
    font-family: "Segoe Print", "Bradley Hand", cursive, sans-serif;
    box-shadow: 0 8px 32px rgba(0,0,0,0.3);
    transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  `;
  el.innerHTML = `
    <div style="font-size: 56px;">${s.icon}</div>
    <div style="font-size: 22px; font-weight: bold; color: #2b2620; margin-top: 8px;">
      New Sticker!
    </div>
    <div style="font-size: 16px; color: #6b5f4c;">${s.name}</div>
  `;
  document.body.appendChild(el);

  // Pop-in animation
  requestAnimationFrame(() => {
    el.style.transform = 'translate(-50%, -50%) scale(1)';
  });

  // Auto-dismiss after 2.5s
  setTimeout(() => {
    el.style.transform = 'translate(-50%, -50%) scale(0)';
    setTimeout(() => el.remove(), 400);
  }, 2500);
}
