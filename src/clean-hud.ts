/**
 * Clean HUD (28 Dec 2026, after Messenger/Abeto + Alto research):
 * world first, almost no HUD. Default screen = mission pill, joystick,
 * talk button, one menu button, tiny version stamp. Everything else
 * (minimap, scoreboard, music, day/night, story, credits, camera,
 * settings, pause, progress) lives behind the ☰ menu.
 */
export const GAME_VERSION = 'v4-clean · 28 Dec';

export function initCleanHud(): void {
  if (document.getElementById('hud-menu-btn')) return;
  const st = document.createElement('style');
  st.id = 'clean-hud-style';
  st.textContent = `
    body:not(.hud-open) #minimap,
    body:not(.hud-open) #daynight-btn,
    body:not(.hud-open) #story-btn,
    body:not(.hud-open) #credits-btn,
    body:not(.hud-open) #lucknow-score,
    body:not(.hud-open) #music-btn,
    body:not(.hud-open) #quality-btn,
    body:not(.hud-open) #pause-btn,
    body:not(.hud-open) #cam-buttons,
    body:not(.hud-open) #progress-hud,
    body:not(.hud-open) #hud,
    body:not(.hud-open) #controls-hint,
    body:not(.hud-open) #carried-letter { display: none !important; }
    #mission-card { top: 10px !important; font-size: 15px !important; }
    #version-stamp {
      position: fixed; left: 50%; bottom: 4px; transform: translateX(-50%);
      z-index: 24; font: 700 10px system-ui; color: rgba(255,246,223,0.85);
      background: rgba(20,16,10,0.45); padding: 2px 9px; border-radius: 999px;
      pointer-events: none; white-space: nowrap;
    }
    #hud-menu-btn {
      position: fixed; right: 12px; top: 10px; z-index: 48;
      width: 42px; height: 42px; border-radius: 14px;
      border: 2px solid rgba(43,38,32,0.75);
      background: rgba(255,253,246,0.9); font-size: 20px; font-weight: 800;
      color: #2b2620; box-shadow: 0 3px 10px rgba(0,0,0,0.25);
      touch-action: manipulation;
    }
    body.hud-open #hud-menu-btn { background: #ffd98a; }
    /* One card at a time: title owns first screen (Messenger Begin pattern) */
    body:has(#title-screen) #mission-card,
    body:has(#title-screen) #hud-menu-btn,
    body:has(#title-screen) #story-box,
    body:has(#title-screen) #tutorial-box,
    body:has(#title-screen) #tutorial-prompt,
    body:has(#title-screen) #joystick-base,
    body:has(#title-screen) #action-btn,
    body:has(#title-screen) #login-overlay,
    body:has(#title-screen) #tutorial-skip,
    body:has(#title-screen) #caption-bar { display: none !important; }
    body:has(#story-box) #tutorial-prompt { display: none !important; }
    body.hud-open #music-btn { top: 60px !important; }
    body.hud-open #minimap { top: 108px !important; }
    body.hud-open #daynight-btn { top: 180px !important; }
    body.hud-open #story-btn { top: 226px !important; }
    body.hud-open #credits-btn { top: 272px !important; }
    body.hud-open #lucknow-score { top: 320px !important; }
  `;
  document.head.appendChild(st);

  const stamp = document.createElement('div');
  stamp.id = 'version-stamp';
  stamp.textContent = GAME_VERSION;
  document.body.appendChild(stamp);

  const btn = document.createElement('button');
  btn.id = 'hud-menu-btn';
  btn.type = 'button';
  btn.textContent = '☰';
  btn.setAttribute('aria-label', 'Menu: map, music, day night, story, settings');
  btn.title = 'Menu';
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    document.body.classList.toggle('hud-open');
  });
  document.body.appendChild(btn);
  (window as unknown as { __gameVersion: string }).__gameVersion = GAME_VERSION;
}
