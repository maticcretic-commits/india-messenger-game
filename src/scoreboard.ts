import * as THREE from 'three';
import { LUCKNOW_LANDMARKS } from './biomes/lucknow';

/**
 * Separate Lucknow scoreboard (2026-12-27): major places visited.
 * Independent of letter progress. First city = Lucknow; expansion adds
 * one board per city, never merged.
 */
const KEY = 'lucknow-scoreboard-v1';
let visited = new Set<string>();
try { visited = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]); } catch { /* fresh */ }

function save(): void { try { localStorage.setItem(KEY, JSON.stringify([...visited])); } catch { /* ignore */ } }

export function buildScoreboard(): void {
  if (document.getElementById('lucknow-score')) return;
  const el = document.createElement('div');
  el.id = 'lucknow-score';
  el.style.cssText = 'position:fixed;top:268px;right:12px;z-index:5;background:rgba(20,18,40,0.88);' +
    'color:#ffe9a8;border:2px solid #e9c46a;border-radius:999px;padding:5px 12px;' +
    'font:600 13px system-ui;box-shadow:0 4px 14px rgba(0,0,0,0.35)';
  el.style.cursor = 'pointer';
  el.title = 'Tap to expand/collapse';
  el.addEventListener('click', () => {
    el.dataset.open = el.dataset.open === '1' ? '0' : '1';
    renderScoreboard();
  });
  el.dataset.open = '0'; // collapsed by default — tap to expand, no text wall
  document.body.appendChild(el);
  renderScoreboard();
}

export function renderScoreboard(): void {
  const el = document.getElementById('lucknow-score');
  if (!el || LUCKNOW_LANDMARKS.length === 0) return;
  const rows = LUCKNOW_LANDMARKS.map((l) =>
    `<div>${visited.has(l.id) ? '✅' : '⬜'} ${l.name}</div>`).join('');
  const open = el.dataset.open === '1';
  el.innerHTML = `<div style="font-size:15px">🌙 Lucknow ${visited.size}/${LUCKNOW_LANDMARKS.length} ${open ? '▾' : '▸'}</div>` +
    (open ? `<div style="margin-top:4px">${rows}</div>` : '');
}

/** Call periodically; returns newly visited landmark name or null. */
export function updateScoreboard(playerPos: THREE.Vector3): string | null {
  for (const l of LUCKNOW_LANDMARKS) {
    if (!visited.has(l.id) && playerPos.distanceTo(l.world) < 4.5) {
      visited.add(l.id); save(); renderScoreboard();
      return l.name;
    }
  }
  return null;
}
