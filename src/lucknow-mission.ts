/**
 * Lucknow mission layer (27 Dec 2026 redesign):
 * delivery missions to real major places, minimap, distance + arrow,
 * coin/star rewards (saved), first-time tutorial, credits screen.
 * Original work. Music is an original synthesized loop (see
 * lucknow-living.ts) — soothing pattern only, no copied melody.
 */
import * as THREE from 'three';
import { LUCKNOW_LANDMARKS } from './biomes/lucknow';
import { planeFromSphere } from './biomes/geo';
import { caption } from './quality-plus';
import { announce } from './a11y';
import { setLucknowPlayerLocal } from './biomes/lucknow-living';

const KEY = 'lucknow-story-v2';
const OLD_KEY = 'lucknow-mission-v1';

/** Whole story sequence. Partners: add chapters here, keep ids stable. */
export interface StoryMission { place: string; item: string; from: string; to: string; intro: string; done: string; coins: number; route: string }
export interface StoryChapter { id: string; title: string; sub: string; missions: StoryMission[] }
export const STORY: StoryChapter[] = [
  { id:'ch1', title:'Chapter 1 · Pehli Subah', sub:'First morning in Lucknow', missions:[
    {place:'charbagh',item:'📜 Old station letter',from:'Station Master',to:'Charbagh Station',intro:'Aarav, new messenger. Your first letter waited 30 years at Charbagh. Take it home.',done:'The station bell rings. Lucknow remembers you now.',coins:50,route:'Real Lucknow: Charbagh → MG Road → Hazratganj ≈ 2.5 km'},
    {place:'hazratganj',item:'☕ Chai token',from:'Chai wala Raju',to:'Hazratganj',intro:'Raju says: Hazratganj wakes with chai. Deliver his token before the bazaar opens.',done:'Steam, neon, morning crowd. Hazratganj is awake.',coins:60,route:'Real Lucknow: Hazratganj, MG Road — Atal Chowk crossing'},
    {place:'aminabad',item:'🧵 Silk parcel',from:'Tailor Masterji',to:'Aminabad',intro:'A wedding kurta must reach Aminabad today. Handle it like a promise.',done:'Masterji smiles. Chapter 1 complete — you are Lucknow ka messenger.',coins:80,route:'Real Lucknow: Hazratganj → Aminabad ≈ 2 km via MG Road'},
  ]},
  { id:'ch2', title:'Chapter 2 · Gomti ki Hawa', sub:'Three pieces of one lost letter', missions:[
    {place:'gomti',item:'💌 Letter piece 1',from:'Boatman',to:'Gomti Riverfront',intro:'The river kept piece one of a lost love letter. Carry it gently.',done:'Gomti wind reads the first line for you.',coins:80,route:'Real Lucknow: Hazratganj → Gomti Riverfront ≈ 3 km'},
    {place:'clocktower',item:'💌 Letter piece 2',from:'Clock keeper',to:'Clock Tower',intro:'Piece two hid where time stops. Reach the Clock Tower.',done:'The clock ticks again. Two pieces together.',coins:90,route:'Real Lucknow: Clock Tower, Husainabad — by the Gomti'},
    {place:'imambara',item:'💌 Letter piece 3',from:'Old guide',to:'Bara Imambara',intro:'Last piece waits at Bara Imambara, where whispers travel far.',done:'Letter complete. It was never lost — it was waiting. Chapter 2 complete.',coins:120,route:'Real Lucknow: Clock Tower → Bara Imambara ≈ 0.5 km'},
  ]},
  { id:'ch3', title:'Chapter 3 · Raat ka Bazaar', sub:'Deliver before the last train', missions:[
    {place:'hazratganj',item:'🌙 Night invitation',from:'Bookseller',to:'Hazratganj',intro:'Night bazaar opens. One invitation must reach Hazratganj lights.',done:'Neon reflects on wet road. The bazaar sings.',coins:100,route:'Real Lucknow: Hazratganj, MG Road — Atal Chowk crossing'},
    {place:'aminabad',item:'🍬 Sweet box',from:'Sweet maker',to:'Aminabad',intro:'Aminabad sweets for a family reunion. Do not be late.',done:'First bite, first hug. You delivered happiness.',coins:110,route:'Real Lucknow: Hazratganj → Aminabad ≈ 2 km via MG Road'},
    {place:'charbagh',item:'🚂 The Last Letter',from:'Aarav (you)',to:'Charbagh Station',intro:'Final delivery: the complete letter, before the last train leaves Charbagh.',done:'Train leaves. Letter delivered. Lucknow story complete — free roam unlocked! 🎉',coins:200,route:'Real Lucknow: Charbagh → MG Road → Hazratganj ≈ 2.5 km'},
  ]},
];
export const STORY_TOTAL = STORY.reduce((n,c)=>n+c.missions.length,0);
const TUT_KEY = 'lucknow-tutorial-v1';

interface Save { coins: number; stars: number; done: number; step: number }
let save: Save = { coins: 0, stars: 0, done: 0, step: 0 };
try {
  const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  if (raw && typeof raw.coins === 'number') save = raw;
  else { const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null');
    if (old && typeof old.coins === 'number') { save.coins = old.coins; save.stars = old.stars ?? 0; } }
} catch { /* fresh save */ }
function missionAt(step: number): { ch: StoryChapter; m: StoryMission; idx: number } | null {
  let n = step;
  for (const ch of STORY) { if (n < ch.missions.length) return { ch, m: ch.missions[n], idx: n }; n -= ch.missions.length; }
  return null;
}

let card: HTMLDivElement | null = null;
let minimap: HTMLCanvasElement | null = null;
let toast: HTMLDivElement | null = null;
let lastDist = Infinity;
let bestDist = Infinity; let bestAt = 0; let hintStep = -1;
let toastUntil = 0;
let cardOpen = false; let lastDistShown = Infinity; let lastArrowDeg = 0;

function persist(): void {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ok */ }
}

function target() {
  if (LUCKNOW_LANDMARKS.length === 0) return null;
  const cur = missionAt(save.step);
  if (!cur) return LUCKNOW_LANDMARKS[save.done % LUCKNOW_LANDMARKS.length]; // free roam
  return LUCKNOW_LANDMARKS.find((l) => l.id === cur.m.place) ?? LUCKNOW_LANDMARKS[0];
}
let storyShownFor = -1;
function showStory(title: string, body: string, btn = 'Samajh gaya ▶', onClose?: () => void): void {
  document.getElementById('story-box')?.remove();
  const box = document.createElement('div'); box.id = 'story-box';
  box.style.cssText = 'position:fixed;left:50%;bottom:158px;animation:storyIn .45s cubic-bezier(.2,1.4,.4,1);transform:translateX(-50%);z-index:46;width:min(300px,84vw);background:rgba(255,253,246,0.96);border:2px solid rgba(43,38,32,0.8);border-radius:18px;padding:12px 14px;text-align:center;color:#2b2620;box-shadow:0 8px 24px rgba(0,0,0,0.35);';
  const h = document.createElement('div'); h.style.cssText='font-weight:800;font-size:16px'; h.textContent = title;
  const t = document.createElement('div'); t.style.cssText='margin:8px 0;font-size:15px'; t.textContent = body;
  const b = document.createElement('button'); b.type='button'; b.textContent = btn;
  b.style.cssText='padding:10px 24px;border-radius:999px;border:3px solid #2b2620;background:#ffd98a;font-size:15px;font-weight:700;touch-action:manipulation;';
  b.addEventListener('click', () => { box.remove(); onClose?.(); });
  box.append(h, t, b); document.body.appendChild(box);
}
function showJournal(): void {
  const lines = STORY.map((ch, ci) => {
    const start = STORY.slice(0, ci).reduce((n,c)=>n+c.missions.length,0);
    const doneIn = Math.max(0, Math.min(ch.missions.length, save.step - start));
    const lock = save.step < start ? '🔒' : doneIn >= ch.missions.length ? '✅' : '▶️';
    return `${lock} ${ch.title} — ${ch.sub} (${doneIn}/${ch.missions.length})`;
  }).join('\n');
  showStory('📖 The Last Letter of Lucknow', lines + (save.step >= STORY_TOTAL ? '\n🎉 Story complete · Free roam' : ''), 'Close');
}

let beacon: THREE.Group|null=null; let pathDots: THREE.Mesh[]=[]; let marker: THREE.Sprite|null=null;
export function initMissionBeacon(scene: THREE.Scene): void {
  if(beacon) return; beacon=new THREE.Group();
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(0.55,0.9,18,20,1,true),new THREE.MeshBasicMaterial({color:0xffc93c,transparent:true,opacity:0.34,side:THREE.DoubleSide,depthWrite:false}));
  beam.position.y=9; beacon.add(beam);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(1.5,0.12,8,36),new THREE.MeshBasicMaterial({color:0xffc93c}));
  ring.rotation.x=Math.PI/2; ring.position.y=0.25; beacon.add(ring);
  const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d')!;
  g.fillStyle='#ffc93c'; g.beginPath(); g.arc(64,64,54,0,7); g.fill(); g.lineWidth=8; g.strokeStyle='#2b2620'; g.stroke();
  g.fillStyle='#2b2620'; g.font='900 76px system-ui'; g.textAlign='center'; g.fillText('!',64,92);
  marker=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false,transparent:true}));
  marker.scale.set(2.2,2.2,1); marker.position.y=4.2; beacon.add(marker);
  scene.add(beacon);
  const dotGeo=new THREE.SphereGeometry(0.22,10,8); const dotMat=new THREE.MeshBasicMaterial({color:0xffd95e});
  for(let i=0;i<22;i++){const d=new THREE.Mesh(dotGeo,dotMat); scene.add(d); pathDots.push(d);}
}
export function buildMissionUI(onDayNight: () => string): void {
  if (card) return;
  if (!document.getElementById('mission-anim')) {
    const st = document.createElement('style'); st.id = 'mission-anim';
    st.textContent = '@keyframes storyIn{from{opacity:0;transform:translate(-50%,26px) scale(.96)}to{opacity:1;transform:translate(-50%,0) scale(1)}}' +
      '@keyframes toastIn{from{opacity:0;transform:translate(-50%,-14px)}to{opacity:1;transform:translate(-50%,0)}}';
    document.head.appendChild(st);
  }
  card = document.createElement('div');
  card.id = 'mission-card';
  card.style.cssText =
    'position:fixed;left:50%;transform:translateX(-50%);top:10px;z-index:26;max-width:min(340px,86vw);text-align:center;' +
    'background:rgba(255,253,246,0.88);border:2px solid rgba(43,38,32,0.75);border-radius:999px;' +
    'padding:6px 16px;font-size:14px;color:#2b2620;box-shadow:0 3px 10px rgba(0,0,0,0.25);cursor:pointer;touch-action:manipulation;white-space:nowrap;';
  card.title = 'Tap for route details';
  card.addEventListener('click', () => { cardOpen = !cardOpen; renderCard(lastDistShown, lastArrowDeg); });
  document.body.appendChild(card);

  minimap = document.createElement('canvas');
  minimap.id = 'minimap';
  minimap.width = minimap.height = 132;
  minimap.style.cssText =
    'position:fixed;right:10px;top:58px;z-index:26;width:64px;height:64px;' +
    'border-radius:50%;border:3px solid rgba(255,255,255,0.9);' +
    'box-shadow:0 4px 14px rgba(0,0,0,0.4);background:#20303c;';
  document.body.appendChild(minimap);

  toast = document.createElement('div');
  toast.id = 'mission-toast';
  toast.style.cssText =
    'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:40;' +
    'background:rgba(30,26,20,0.92);color:#ffd98a;border:2px solid #e8a33d;' +
    'border-radius:16px;padding:12px 20px;font-size:17px;font-weight:700;' +
    'display:none;text-align:center;pointer-events:none;animation:toastIn .4s ease-out;';
  document.body.appendChild(toast);

  // day-night + credits buttons (below minimap)
  const mkBtn = (id: string, label: string, top: number, fn: () => void) => {
    const b = document.createElement('button');
    b.id = id; b.type = 'button'; b.textContent = label;
    b.style.cssText =
      `position:fixed;right:12px;top:${top}px;z-index:26;width:40px;height:40px;` +
      'border-radius:14px;border:2px solid rgba(43,38,32,0.75);background:rgba(255,253,246,0.88);' +
      'font-size:19px;box-shadow:0 3px 10px rgba(0,0,0,0.25);touch-action:manipulation;';
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    document.body.appendChild(b);
    return b;
  };
  const dn = mkBtn('daynight-btn', '🌙', 130, () => { dn.textContent = onDayNight(); });
  const cb = mkBtn('credits-btn', 'ℹ️', 222, showCredits); cb.setAttribute('aria-label','Credits and music'); cb.title='Credits';
  const sb = mkBtn('story-btn', '📖', 176, showJournal); sb.setAttribute('aria-label','Story journal'); sb.title='Story'; dn.setAttribute('aria-label','Day evening night'); dn.title='Day / Evening / Night'; minimap.setAttribute('role','img'); minimap.setAttribute('aria-label','Lucknow minimap: pink parcel is your delivery place');
  const cur0 = missionAt(save.step);
  // Story first, tutorial after — never two boxes fighting on first screen.
  if (cur0) setTimeout(() => { storyShownFor = save.step; showStory(`${cur0.ch.title}`, `${cur0.m.item} · ${cur0.m.from} → ${cur0.m.to}\n${cur0.m.intro}`, 'Samajh gaya ▶', () => { if (!localStorage.getItem(TUT_KEY)) showTutorial(); }); }, 600);
  else if (!localStorage.getItem(TUT_KEY)) showTutorial();
  renderCard(Infinity, 0);
}

function showTutorial(): void {
  const steps = [
    '👋 Welcome to Lucknow!\nLeft stick = move.',
    '👉 Drag right side = turn camera.\nCamera never spins by itself.',
    '📦 Follow the gold arrow + minimap.\nDeliver the parcel to the place.',
    '🪙 Earn coins + stars.\nBig round button = talk / hop.',
  ];
  let i = 0;
  const box = document.createElement('div');
  box.id = 'tutorial-box';
  box.style.cssText =
    'position:fixed;left:50%;top:308px;transform:translateX(-50%);z-index:45;' +
    'width:min(320px,86vw);background:rgba(255,253,246,0.97);border:3px solid #2b2620;' +
    'border-radius:18px;padding:14px 16px;text-align:center;color:#2b2620;' +
    'font-size:16px;font-weight:600;white-space:pre-line;box-shadow:0 8px 24px rgba(0,0,0,0.35);';
  const text = document.createElement('div');
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;justify-content:center;margin-top:12px;';
  const mk = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.style.cssText =
      'padding:10px 22px;border-radius:999px;border:3px solid #2b2620;' +
      'background:#ffd98a;font-size:15px;font-weight:700;touch-action:manipulation;';
    b.addEventListener('click', fn); row.appendChild(b); return b;
  };
  const finish = () => {
    try { localStorage.setItem(TUT_KEY, '1'); } catch { /* ok */ }
    box.remove();
  };
  const next = mk('Next ➜', () => {
    i++;
    if (i >= steps.length) finish();
    else { text.textContent = steps[i]; if (i === steps.length - 1) next.textContent = 'Play ▶'; }
  });
  mk('Skip', finish);
  text.textContent = steps[0];
  box.append(text, row);
  document.body.appendChild(box);
}

function showCredits(): void {
  document.getElementById('credits-box')?.remove();
  const box = document.createElement('div');
  box.id = 'credits-box';
  box.style.cssText =
    'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;' +
    'width:min(360px,90vw);max-height:82vh;overflow:auto;background:rgba(255,253,246,0.98);' +
    'border:3px solid #2b2620;border-radius:18px;padding:18px;color:#2b2620;font-size:14px;' +
    'box-shadow:0 10px 30px rgba(0,0,0,0.4);';
  box.innerHTML =
    '<h2 style="margin:0 0 8px">Credits</h2>' +
    '<p><b>Lucknow Messenger</b> — original game, original procedural city, ' +
    'people, traffic and shops made in code.</p>' +
    '<p>🎵 <b>Music:</b> original soothing loop synthesized live in your ' +
    'browser (soft piano-style arpeggio + pad). No copied song, no audio files. ' +
    'Mute with the 🎵 button.</p>' +
    '<p>🪔 <b>Varanasi Ganga Aarti:</b> original synthesized conch swell, temple bells, ' +
    'manjira and soft drum; seven priests, tiered lamps in unison — public aarti ' +
    'reference only, no video or recording copied. Best at Evening 🌇.</p>' +
    '<p>🗺️ <b>Real routes:</b> mission card shows real Lucknow road + km ' +
    '(Charbagh→Hazratganj MG Road ≈2.5 km). District is compact/stylized.</p>' +
    '<p>🌧️ <b>City sound:</b> original synthesized rain, bazaar murmur, ' +
    'traffic hum and honks.</p>' +
    '<p>🏙️ <b>Living-city patterns</b> inspired by JakSim ' +
    '(alexandephilia/JakSim, MIT licence). No JakSim code or assets copied. ' +
    'No OpenStreetMap data used; if added later, © OpenStreetMap contributors (ODbL).</p>' +
    '<p>📚 <b>Research:</b> GitHub/Hugging Face game patterns (kinematic collision, lane traffic, CC0 asset manifests) — mechanics only, no code/photos/music copied. Personal-use reference, genuine sources credited.</p>' +
    '<p>🛠️ Built with Three.js (MIT). Places: Bara Imambara, Rumi Darwaza, ' +
    'Clock Tower, Charbagh, Hazratganj, Aminabad, Gomti — stylized, not replicas.</p>';
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = 'Close';
  close.style.cssText =
    'display:block;margin:12px auto 0;padding:10px 28px;border-radius:999px;' +
    'border:3px solid #2b2620;background:#ffd98a;font-size:15px;font-weight:700;touch-action:manipulation;';
  close.addEventListener('click', () => box.remove());
  box.appendChild(close);
  document.body.appendChild(box);
}

const NEARBY: Record<string,string> = {
  charbagh:'Nearby: Hazratganj ≈2.5 km · Aminabad ≈2 km · Gomti ≈4 km',
  hazratganj:'Nearby: Aminabad ≈2 km · Charbagh ≈2.5 km · Gomti Riverfront ≈3 km',
  aminabad:'Nearby: Hazratganj ≈2 km · Charbagh ≈2 km · Chowk ≈2.5 km',
  gomti:'Nearby: Clock Tower ≈1.5 km · Bara Imambara ≈2 km · Hazratganj ≈3 km',
  clocktower:'Nearby: Bara Imambara ≈0.5 km · Rumi Darwaza ≈0.3 km · Gomti ≈1.5 km',
  imambara:'Nearby: Rumi Darwaza ≈0.2 km · Clock Tower ≈0.5 km · Chowk ≈1 km',
};
function renderCard(dist: number, arrowDeg: number): void {
  if (!card) return;
  lastDistShown = dist; lastArrowDeg = arrowDeg;
  const t = target();
  const cur = missionAt(save.step);
  const near = Number.isFinite(dist) && dist < 12;
  card.style.borderColor = near ? '#1a9e4b' : 'rgba(43,38,32,0.75)';
  card.style.borderRadius = cardOpen ? '18px' : '999px';
  const distTxt = Number.isFinite(dist) ? Math.max(0, Math.round(dist)) + ' m' : '';
  if (!cardOpen) {
    // Phase 3 declutter: ONE quiet pill — arrow, place, distance. Nothing else.
    const itemIcon = cur ? cur.m.item.split(' ')[0] : '📦';
    card.innerHTML =
      `<span style="display:inline-block;transform:rotate(${arrowDeg}deg);font-size:17px">⬆️</span> ` +
      `<b style="font-size:16px">${t ? t.name : '…'}</b> <span style="font-weight:800">${distTxt}</span> ${itemIcon}` +
      (near ? ' <b style="color:#1a9e4b">✅</b>' : '');
    return;
  }
  const head = cur ? `${cur.ch.title} · ${cur.idx + 1}/${cur.ch.missions.length}` : '🎉 Story complete · Free roam';
  const what = cur ? `${cur.m.item} → ${t ? t.name : '…'}` : `📦 Deliver to ${t ? t.name : '…'}`;
  const bar = '▓'.repeat(Math.min(STORY_TOTAL, save.step)) + '░'.repeat(Math.max(0, STORY_TOTAL - save.step));
  const stuck = Number.isFinite(dist) && dist > 15 && performance.now() - bestAt > 45000 && bestAt > 0;
  card.innerHTML =
    `<div style="font-size:11px;font-weight:800;letter-spacing:.08em">${head}</div>` +
    `<div style="font-weight:900;font-size:19px;line-height:1.15">${t ? t.name : '…'} · ${distTxt}</div>` +
    `<div style="font-size:13px">${what}</div>` +
    `<div style="font-size:11px;letter-spacing:1px">${bar} ${Math.min(save.step, STORY_TOTAL)}/${STORY_TOTAL} &nbsp; 🪙 ${save.coins} ⭐ ${save.stars}</div>` +
    (cur ? `<div style="font-size:12px;font-weight:800">🤲 ${cur.m.item} <span style="color:#7a6a4a">(${cur.m.from} → ${cur.m.to})</span></div>` : '') +
    (cur ? `<div style="font-size:11px;color:#7a6a4a;font-weight:700">🗺️ ${cur.m.route}</div>` : '') +
    (t && NEARBY[t.id] ? `<div style="font-size:11px;color:#5a6a7a">📍 ${NEARBY[t.id]}</div>` : '') +
    (near ? '<div style="font-weight:900;color:#1a9e4b">✅ Almost there — walk to the gold ring!</div>' : '') +
    (stuck ? '<div style="font-weight:800">💡 Hint: follow the gold dots on the ground.</div>' : '') +
    '<div style="font-size:10px;color:#9a8a6a">tap to hide</div>';
}

const _pp = new THREE.Vector3();
const _tp = new THREE.Vector3();

/** Call every frame with player world position + camera heading yaw. */
export function updateMission(playerPos: THREE.Vector3, camYaw: number, t: number): void {
  const tgt = target();
  if (!tgt || !card) return;
  const dist = playerPos.distanceTo(tgt.world);
  if (hintStep !== save.step) { hintStep = save.step; bestDist = dist; bestAt = performance.now(); }
  if (dist < bestDist - 1) { bestDist = dist; bestAt = performance.now(); }
  // arrow relative to camera: plane-space bearing minus camera yaw
  planeFromSphere(playerPos, _pp);
  planeFromSphere(tgt.world, _tp);
  // Feed traffic braking (local x = south, z = east; see lucknow.ts).
  const _dxp = _pp.x - 80.91; const _dzp = _pp.z + 26.85;
  setLucknowPlayerLocal(0.164 * _dxp + 1.179 * _dzp, 1.051 * _dxp - 0.188 * _dzp);
  const bearing = Math.atan2(_tp.x - _pp.x, -(_tp.z - _pp.z));
  renderCard(dist, ((bearing - camYaw) * 180) / Math.PI);

  if (dist < 3.2 && lastDist >= 3.2) {
    const cur = missionAt(save.step);
    const reward = cur ? cur.m.coins : 50 + (save.done % 5) * 10;
    save.coins += reward; save.stars += 1; save.done += 1;
    if (cur) save.step += 1;
    persist();
    if (toast) {
      toast.textContent = `🎉 Delivered to ${tgt.name}! +${reward} 🪙 +1 ⭐`;
      toast.style.display = 'block';
      toastUntil = t + 3.2;
      caption('[station bell] Delivered!'); announce(`Delivered to ${tgt.name}. Plus ${reward} coins.`, true);
    }
    if (cur) {
      const next = missionAt(save.step);
      const chapterDone = !next || next.ch.id !== cur.ch.id;
      const dialogue = `💬 ${cur.m.from}: "Pehle aap, messenger."\n🤲 You hand over: ${cur.m.item}\n💬 ${cur.m.to}: "Shukriya, Aarav!"\n${cur.m.done}`;
      showStory(cur.m.item + ' ✅', dialogue + (next ? `\nNext: ${next.m.item} → ${next.m.to}` : ''),
        chapterDone && next ? 'Chapter postcard 📮' : next ? 'Next mission ▶' : 'Free roam 🎉',
        chapterDone ? () => showStory(`📮 Postcard — ${cur.ch.title}`,
          `${cur.ch.sub}\n✉️ Letter pieces: ${Math.min(3, Math.max(0, save.step - 3))}/3 · 🪙 ${save.coins} · ⭐ ${save.stars}\nLucknow, with love. — Aarav`, 'Continue ▶') : undefined);
      storyShownFor = save.step;
    }
  }
  lastDist = dist;
  if (toast && t > toastUntil) toast.style.display = 'none';
  if(beacon){ const up=tgt.world.clone().normalize(); beacon.position.copy(tgt.world); beacon.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),up); beacon.scale.setScalar(1+Math.sin(t*3)*0.06); if(marker) marker.position.y=4.2+Math.sin(t*2.4)*0.35;
    pathDots.forEach((d,i)=>{const f=(i+1)/(pathDots.length+1); d.position.lerpVectors(playerPos,tgt.world,f); d.position.setLength(Math.max(playerPos.length(),tgt.world.length())+0.45+Math.sin(t*4-i)*0.08); d.scale.setScalar(0.75+0.45*Math.sin(t*4-i*0.7));}); }
  drawMinimap(_pp, _tp);
}

function drawMinimap(player: THREE.Vector3, tgt: THREE.Vector3): void {
  if (!minimap) return;
  const g = minimap.getContext('2d');
  if (!g) return;
  const S = minimap.width;
  g.clearRect(0, 0, S, S);
  g.fillStyle = '#20303c'; g.fillRect(0, 0, S, S);
  // bounds from landmarks + player
  const pts = LUCKNOW_LANDMARKS.map((l) => planeFromSphere(l.world, new THREE.Vector3()));
  pts.push(player.clone());
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const pad = 0.4;
  const sx = (x: number) => pad * 10 + ((x - minX) / Math.max(0.001, maxX - minX)) * (S - pad * 20);
  const sz = (z: number) => pad * 10 + ((z - minZ) / Math.max(0.001, maxZ - minZ)) * (S - pad * 20);
  // roads (cross through centre)
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(0, sz(player.z)); g.lineTo(S, sz(player.z)); g.stroke();
  // landmarks
  for (const p of pts.slice(0, -1)) {
    g.fillStyle = '#ffd98a';
    g.beginPath(); g.arc(sx(p.x), sz(p.z), 4, 0, Math.PI * 2); g.fill();
  }
  // target pulsing ring
  g.strokeStyle = '#ff6b9d'; g.lineWidth = 3;
  g.beginPath(); g.arc(sx(tgt.x), sz(tgt.z), 9, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#ff6b9d'; g.font = 'bold 13px system-ui'; g.textAlign = 'center';
  g.fillText('📦', sx(tgt.x), sz(tgt.z) - 12);
  // player
  g.fillStyle = '#4dd0e1'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.arc(sx(player.x), sz(player.z), 6, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = 'bold 10px system-ui';
  g.fillText('LUCKNOW', S / 2, 13);
}
