/**
 * Lucknow biome — first real city (2026-12-27), then expansion to other cities.
 * Original stylized interpretations, real major places:
 * 1 Bara Imambara + Rumi Darwaza   2 Husainabad Clock Tower
 * 3 Charbagh railway station       4 Hazratganj night bazaar
 * 5 Aminabad market stalls         6 Gomti river + bridge + boats
 * Night-bazaar detail: neon sign boards, string bulbs, auto-rickshaw,
 * chai/kebab stalls, crates, awnings. Emissive = bloom-ready (fx.ts).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, biomeMaterial, surfacePos, surfaceQuat } from './geo';
import { addNameSign } from './sign';
import type { BiomeModule, BiomeCtx, BiomeNPCDef } from './types';
import { buildLucknowLiving } from './lucknow-living';
import { addOrientedBoxCollider, addCollider } from '../collision';

const ZONE_LAT = 26.85; // Lucknow, real coordinates
const ZONE_LON = 80.91;
const ZONE_RAD = 0.55;

export interface Landmark { id: string; name: string; world: THREE.Vector3 }
export const LUCKNOW_LANDMARKS: Landmark[] = [];

const C = {
  imambara: 0xe8d9b0, imambaraDark: 0xc9a86a, dome: 0xf2e6c8,
  station: 0xd98a5a, stationDark: 0xa85f38, cream: 0xf5ead0,
  clock: 0xe0b070, road: 0x3a3f4a, pavement: 0x8a8378,
  gomti: 0x1a6a8a, bridge: 0xb09a72, shop: 0xe8c39e, shop2: 0xd9a0a0,
  awningA: 0xe63b1f, awningB: 0x2a9d8f, awningC: 0xe9c46a,
  wood: 0x8a6238, autoBody: 0x2a9d5c, autoTop: 0xf4c542, tyre: 0x222222,
  dark: 0x2e2a26, green: 0x5b7f4a,
};

function localM(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

function signBoard(text: string, bg: string, fg: string, w = 4.4): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(8, 8, 496, 112);
  g.fillStyle = fg; g.font = `bold ${text.length > 10 ? 52 : 68}px system-ui`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = fg; g.shadowBlur = 18;
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, w / 4, 0.18),
    new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85, roughness: 0.5 }),
  );
  return m;
}

export const lucknowBiome: BiomeModule = {
  id: 'lucknow',
  name: 'Lucknow',
  nameHi: 'लखनऊ',
  zone: { latDeg: ZONE_LAT, lonDeg: ZONE_LON, radiusRad: ZONE_RAD },
  signatureDetails: [
    'Bara Imambara arched facade + dome + minarets, Rumi Darwaza gate',
    'Husainabad Clock Tower with lit clock face',
    'Charbagh station domes and chhatris, neon sign',
    'Hazratganj + Aminabad night bazaar: stalls, awnings, neon, auto-rickshaw',
    'Gomti river strip, arched bridge, boats',
  ],
  build(scene: THREE.Object3D, ctx: BiomeCtx) {
    const bucket: THREE.BufferGeometry[] = [];
    const add = (geo: THREE.BufferGeometry, color: number, m: THREE.Matrix4) => {
      paint(geo, color); bucket.push(geo.applyMatrix4(m));
    };
    const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, ry = 0) =>
      add(new THREE.BoxGeometry(w, h, d), color, localM(x, y, z, ry).premultiply(base));
    const cyl = (rt: number, rb: number, h: number, color: number, x: number, y: number, z: number, seg = 10) =>
      add(new THREE.CylinderGeometry(rt, rb, h, seg), color, localM(x, y, z).premultiply(base));
    const sph = (r: number, color: number, x: number, y: number, z: number, sy = 1) =>
      add(new THREE.SphereGeometry(r, 12, 8), color, localM(x, y, z, 0, 1, sy, 1).premultiply(base));
    const cone = (r: number, h: number, color: number, x: number, y: number, z: number) =>
      add(new THREE.ConeGeometry(r, h, 10), color, localM(x, y, z).premultiply(base));

    const center = ctx.latLonToDir(ZONE_LAT, ZONE_LON);
    const base = new THREE.Matrix4().compose(
      new THREE.Vector3(), surfaceQuat(center, 0), new THREE.Vector3(0.5, 0.5, 0.5));
    base.setPosition(surfacePos(center, ctx.groundH(center) + 0.02)); // feet-level streets
    const group = new THREE.Group(); scene.add(group);
    const place = (obj: THREE.Object3D, x: number, y: number, z: number, ry = 0) => {
      obj.applyMatrix4(localM(x, y, z, ry).premultiply(base)); group.add(obj); return obj;
    };
    const mark = (id: string, name: string, x: number, y: number, z: number) => {
      const w = new THREE.Vector3(x, y, z).applyMatrix4(base);
      LUCKNOW_LANDMARKS.push({ id, name, world: w });
    };

    // ---- collision: local -> gameplay plane ----
    // Local +x = south, +z = east (surfaceQuat); 1 local unit = 0.5 world
    // units = 0.716 plane degrees on the R=40 planet. Every solid below
    // is registered so the player can never cross a building.
    // Exact local->plane Jacobian (derived numerically from base matrix):
    // dLon = 0.123x + 0.774z ; dLat = -0.690x + 0.108z. Oriented boxes so
    // collision walls match the visual walls (no offset, no crossing).
    const collideLocal = (x: number, z: number, hx: number, hz: number) =>
      addOrientedBoxCollider(
        ZONE_LON + 0.123 * x + 0.774 * z, -ZONE_LAT + 0.690 * x - 0.108 * z,
        0.123, 0.690, 0.774, -0.108, hx * 0.701, hz * 0.782);
    const circleLocal = (x: number, z: number, r: number) =>
      addCollider(ZONE_LON + 0.123 * x + 0.774 * z, -ZONE_LAT + 0.690 * x - 0.108 * z, r * 0.74);
    const latLonLocal = (x: number, z: number): [number, number] =>
      [ZONE_LAT - 0.690 * x + 0.108 * z, ZONE_LON + 0.123 * x + 0.774 * z];

    // ---- ground: bazaar street + pavements ----
    box(46, 0.25, 34, C.pavement, 0, 0.05, 0);
    box(46, 0.3, 7, C.road, 0, 0.1, 6);            // Hazratganj road
    box(7, 0.3, 34, C.road, -4, 0.1, 0);           // cross road
    for (let i = -5; i <= 5; i++) box(1.6, 0.34, 0.35, 0xffffff, i * 4, 0.12, 6); // lane dashes

    // ---- 1. Bara Imambara (west) + Rumi Darwaza ----
    box(14, 5, 4, C.imambara, -15, 2.5, -10);
    for (let i = -3; i <= 3; i++) box(1.2, 3.2, 0.4, C.dark, -15 + i * 1.9, 1.8, -7.9); // arches
    sph(2.6, C.dome, -15, 5.4, -10, 0.85);
    cyl(0.12, 0.12, 1.6, C.imambaraDark, -15, 8.2, -10);
    for (const dx of [-21, -9]) { cyl(0.7, 0.9, 8, C.imambara, dx, 4, -10); sph(0.95, C.dome, dx, 8.3, -10, 0.8); }
    // Rumi Darwaza gate
    box(1.4, 6, 1.4, C.imambaraDark, -19.5, 3, -3); box(1.4, 6, 1.4, C.imambaraDark, -14.5, 3, -3);
    box(6.6, 1.6, 1.6, C.imambara, -17, 6.4, -3); sph(1.1, C.dome, -17, 7.5, -3, 0.7);
    mark('imambara', 'Bara Imambara', -15, 2, -6);

    // ---- 2. Clock Tower (north-west) ----
    box(2.4, 11, 2.4, C.clock, -7, 5.5, -12);
    box(3, 1, 3, C.imambaraDark, -7, 11.4, -12);
    cone(1.9, 2.2, C.stationDark, -7, 13, -12);
    const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.15, 20),
      new THREE.MeshStandardMaterial({ color: 0xfff8e0, emissive: 0xffedb5, emissiveIntensity: 1.2 }));
    clockFace.rotation.x = Math.PI / 2; place(clockFace, -7, 9.6, -10.75);
    mark('clocktower', 'Clock Tower', -7, 2, -9);

    // ---- 3. Charbagh station (east) ----
    box(15, 4.6, 4, C.station, 14, 2.3, -11);
    for (let i = -3; i <= 3; i++) box(1.3, 2.8, 0.4, C.dark, 14 + i * 2, 1.6, -8.9);
    sph(2.2, C.cream, 14, 5.2, -11, 0.9);
    for (const dx of [8.5, 19.5]) { cyl(0.8, 1, 6.4, C.station, dx, 3.2, -11); sph(1.15, C.cream, dx, 6.8, -11, 0.85); }
    for (const dx of [11, 17]) { cyl(0.55, 0.7, 5.2, C.stationDark, dx, 2.6, -11); cone(0.9, 1.2, C.cream, dx, 5.8, -11); }
    place(signBoard('CHARBAGH', '#7a1f1f', '#ffd98a', 6), 14, 4.1, -8.85);
    mark('charbagh', 'Charbagh Station', 14, 2, -7);

    // ---- 4. Hazratganj night bazaar (shop row, south of road) ----
    const shopCols = [0xf3e3c2, 0xeec9c0, 0xf3e3c2, 0xeec9c0, 0xf3e3c2, 0xeec9c0]; // uniform cream+pink
    // Uniform size/colour signage (2010 Hazratganj makeover pattern).
    // Generic trade names only — no real brand boards copied.
    const signs: Array<[string, string, string]> = [
      ['HAZRATGANJ', '#f7ecd2', '#5a2a1a'], ['CHAI', '#f7ecd2', '#5a2a1a'],
      ['JANPATH CHIKAN', '#f7ecd2', '#5a2a1a'], ['BOOKS', '#f7ecd2', '#5a2a1a'],
      ['BASKET CHAAT', '#f7ecd2', '#5a2a1a'], ['COFFEE HOUSE', '#f7ecd2', '#5a2a1a'],
    ];
    for (let i = 0; i < 6; i++) {
      const x = -17.5 + i * 7;
      box(6.4, 5.2, 4, shopCols[i], x, 2.6, 12.5);
      box(6.8, 0.5, 4.4, C.wood, x, 5.4, 12.5);
      for (let wnd = -1; wnd <= 1; wnd++) box(1.1, 1.6, 0.25, 0xffe9a8, x + wnd * 1.9, 3.6, 10.45);
      box(2.2, 2.6, 0.3, C.dark, x, 1.3, 10.45);
      place(signBoard(signs[i][0], signs[i][1], signs[i][2], 4.6), x, 6.1, 10.6);
      // awning
      const awn = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 2.2),
        new THREE.MeshStandardMaterial({ color: [C.awningA, C.awningB, C.awningC][i % 3], roughness: 0.9 }));
      awn.rotation.x = 0.42; place(awn, x, 3.05, 9.6);
    }
    mark('hazratganj', 'Hazratganj', -10, 2, 8);
    mark('aminabad', 'Aminabad', 17.5, 2, 8);

    // ---- 5. Aminabad stalls + crates (street edge) ----
    for (let i = 0; i < 8; i++) {
      const x = -19 + i * 5.4; const z = 1.8;
      box(3.2, 1.1, 1.6, C.wood, x, 0.65, z);
      for (const px of [-1.4, 1.4]) cyl(0.07, 0.07, 2.6, C.wood, x + px, 1.3, z - 0.7, 6);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 2.4),
        new THREE.MeshStandardMaterial({ color: [C.awningB, C.awningA, C.awningC][i % 3], roughness: 0.95, side: THREE.DoubleSide }));
      canopy.rotation.x = 0.3; place(canopy, x, 2.75, z);
      for (let cr = 0; cr < 3; cr++) box(0.7, 0.55, 0.7, [0xe63b1f, 0xe9c46a, 0x2a9d8f][cr], x - 1 + cr, 1.45, z);
    }

    // ---- auto-rickshaw (procedural, headlight on) ----
    const auto = new THREE.Group();
    const aBody = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 2.6),
      new THREE.MeshStandardMaterial({ color: C.autoBody, roughness: 0.35, metalness: 0.25 }));
    aBody.position.y = 0.75; auto.add(aBody);
    const aTop = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: C.autoTop, roughness: 0.6, side: THREE.DoubleSide }));
    aTop.scale.set(0.78, 0.85, 1.25); aTop.position.set(0, 1.15, -0.25); auto.add(aTop);
    const wheelG = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12);
    const wheelM = new THREE.MeshStandardMaterial({ color: C.tyre, roughness: 0.95 });
    for (const [wx, wz] of [[0, 1.25], [-0.72, -0.95], [0.72, -0.95]] as const) {
      const w = new THREE.Mesh(wheelG, wheelM); w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.34, wz); auto.add(w);
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshStandardMaterial({ emissive: 0xffe9a8, emissiveIntensity: 3, color: 0xffffff }));
    lamp.position.set(0, 0.85, 1.38); auto.add(lamp);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.85, 4.2, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.rotation.x = -Math.PI / 2 - 0.12; beam.position.set(0, 0.8, 3.4); auto.add(beam);
    place(auto, 3, 0.25, 6, Math.PI / 2);

    // ---- 6. Gomti river + bridge + boats (north edge) ----
    box(46, 0.35, 5, C.gomti, 0, 0.12, -16.5);
    for (let i = -2; i <= 2; i++) box(1, 2.2, 5.4, C.bridge, i * 7, 1.1, -16.5);
    box(40, 0.5, 3.2, C.bridge, 0, 2.45, -16.5);
    for (const bx of [-12, 6, 16]) {
      box(3.2, 0.5, 1.1, C.wood, bx, 0.5, -16.5);
      cyl(0.06, 0.06, 1.8, C.wood, bx, 1.4, -16.5, 6);
      cone(0.7, 1.1, C.awningC, bx, 2.2, -16.5);
    }
    mark('gomti', 'Gomti Riverfront', 0, 2, -14);

    // ---- string bulbs over bazaar (instanced, emissive) ----
    const N = 180;
    const bulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.1, 6, 5),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc978, emissiveIntensity: 2.6 }),
      N);
    const dummy = new THREE.Object3D(); const col = new THREE.Color();
    const palette = [0xffc978, 0xff6b9d, 0x4dd0e1, 0xffd54f];
    for (let i = 0; i < N; i++) {
      const row = i % 3;
      const x = -21 + (i / N) * 42;
      const z = [3.2, 6, 8.8][row];
      const sag = Math.sin((x + 21) * 0.9) * 0.35;
      dummy.position.set(x, 4.4 - Math.abs(sag), z);
      dummy.quaternion.identity(); dummy.scale.setScalar(1); dummy.updateMatrix();
      dummy.applyMatrix4(base);
      bulbs.setMatrixAt(i, dummy.matrix);
      col.setHex(palette[i % 4]); bulbs.setColorAt(i, col);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    group.add(bulbs);



    // ---- HAZRATGANJ realistic frame (reference: real street, no copied
    // photos/brands): cream-pink arcaded colonnade, Queen-Street symmetry,
    // Victorian lamps/balustrade, stone pavement, GPO Gothic clock tower,
    // Atal Chowk crossing, fountain, Love Lane + Janpath + Metro signs.
    // Arcade: pillars + arch lintel along the whole shop front (z=10.15)
    for (let x = -20.6; x <= 20.7; x += 1.72) {
      cyl(0.17, 0.2, 3.1, 0xf7ecd2, x, 1.55, 10.15, 10);            // column
      box(0.52, 0.32, 0.52, 0xe8d9b0, x, 3.22, 10.15);              // capital
      box(0.5, 0.3, 0.5, 0xd9c9a0, x, 0.32, 10.15);                  // plinth
    }
    box(42.5, 0.55, 0.6, 0xf7ecd2, 0, 3.62, 10.15);                  // architrave beam
    box(42.5, 0.3, 0.75, 0xe0b8a8, 0, 4.02, 10.15);                  // pink band
    // upper floor: arched windows + balcony balustrade per shop
    for (let i = 0; i < 6; i++) {
      const x = -17.5 + i * 7;
      for (let wnd = -1; wnd <= 1; wnd++) {
        box(0.95, 1.5, 0.22, 0xffe9a8, x + wnd * 1.9, 4.55, 10.42);  // lit arched window
        sph(0.48, 0xffe9a8, x + wnd * 1.9, 5.3, 10.42, 0.75);        // arch top
        box(1.15, 0.18, 0.3, 0xf7ecd2, x + wnd * 1.9, 3.72, 10.42);  // sill
      }
      for (let b = 0; b < 9; b++) cyl(0.045, 0.045, 0.55, 0xf7ecd2, x - 2.6 + b * 0.65, 3.35, 9.85, 5); // balusters
      box(5.6, 0.12, 0.16, 0xf7ecd2, x, 3.66, 9.85);                 // balcony rail
    }
    // chikan kurtas hanging in Janpath shopfront (white embroidery look)
    for (let i = 0; i < 4; i++) {
      const x = -5.2 + i * 1.15;
      box(0.72, 1.25, 0.1, 0xffffff, x, 1.85, 10.32);
      box(0.72, 0.22, 0.12, 0xe8d9f0, x, 1.32, 10.32);
      sph(0.16, 0xd9c9a0, x, 2.62, 10.32, 1);
    }
    // GPO Gothic clock tower behind west end (Ring Theatre pattern)
    box(4.6, 7.5, 3.6, 0xb56a4a, -20.3, 3.75, 14.6);
    box(2.0, 11.5, 2.0, 0xa85f38, -20.3, 5.75, 14.6);
    cone(1.55, 2.6, 0x5a3a2e, -20.3, 12.8, 14.6);
    for (const dx of [-22.1, -18.5]) { cyl(0.42, 0.5, 8.6, 0xb56a4a, dx, 4.3, 14.6, 8); cone(0.62, 1.5, 0x5a3a2e, dx, 9.3, 14.6); }
    const gpoClock = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.14, 20),
      new THREE.MeshStandardMaterial({ color: 0xfff8e0, emissive: 0xffedb5, emissiveIntensity: 1.3 }));
    gpoClock.rotation.x = Math.PI / 2; place(gpoClock, -20.3, 9.7, 13.55);
    place(signBoard('GPO', '#f7ecd2', '#5a2a1a', 2.4), -20.3, 6.4, 12.72);
    collideLocal(-20.3, 14.6, 2.5, 2.0);
    // Atal Chowk (Hazratganj crossing) + Love Lane + Metro signs
    place(signBoard('ATAL CHOWK', '#1a4a2a', '#ffffff', 4.2), -0.6, 4.35, 3.5);
    place(signBoard('LOVE LANE →', '#f7ecd2', '#a03a5a', 3.4), 7.2, 3.1, 9.9);
    cyl(0.09, 0.11, 3.6, 0x2a6ad9, 12.5, 1.8, 9.9, 8);
    place(signBoard('METRO', '#2a6ad9', '#ffffff', 2.6), 12.5, 3.85, 9.9);
    circleLocal(12.5, 9.9, 0.35);
    // fountain at the crossing corner (2010 makeover fountains)
    cyl(1.55, 1.7, 0.55, 0xd9c9a0, 1.8, 0.45, 3.1, 18);
    cyl(1.35, 1.35, 0.18, 0x3a9ad9, 1.8, 0.72, 3.1, 18);
    cyl(0.22, 0.3, 1.5, 0xd9c9a0, 1.8, 1.2, 3.1, 10);
    sph(0.42, 0xbfe3ff, 1.8, 2.15, 3.1, 0.85);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      sph(0.13, 0xbfe3ff, 1.8 + Math.cos(a) * 0.85, 1.55, 3.1 + Math.sin(a) * 0.85, 1.3);
    }
    circleLocal(1.8, 3.1, 1.85);
    // Victorian double-globe lamps along the arcade footpath
    for (let x = -19; x <= 19; x += 6.3) {
      if (Math.abs(x + 4) < 2.5) continue;
      cyl(0.07, 0.1, 3.9, 0x2e4a3a, x, 1.95, 9.55, 8);
      sph(0.21, 0xffe9a8, x - 0.42, 4.05, 9.55, 1.1);
      sph(0.21, 0xffe9a8, x + 0.42, 4.05, 9.55, 1.1);
      box(1.05, 0.09, 0.09, 0x2e4a3a, x, 3.92, 9.55);
      circleLocal(x, 9.55, 0.3);
    }
    // stone pavement slabs on arcade footpath
    for (let x = -21; x <= 21; x += 2.1) box(1.95, 0.34, 1.5, (Math.round(x * 10) % 2 === 0) ? 0xcabfa8 : 0xbfb096, x, 0.16, 9.55);

    // ---- district polish: footpaths, crossing, planters, benches ----
    for (let i = 0; i < 12; i++) box(3.4, 0.36, 0.18, 0xd8cfb8, -20 + i * 3.7, 0.14, 9.95); // footpath edge S
    for (let i = 0; i < 12; i++) box(3.4, 0.36, 0.18, 0xd8cfb8, -20 + i * 3.7, 0.14, 2.95);  // footpath edge N
    for (let i = 0; i < 6; i++) box(2.8, 0.37, 0.75, 0xffffff, -4, 0.15, 3.4 + i * 1.05);   // zebra crossing
    const flowerCols = [0xe63b6f, 0xf4c542, 0xff7a45, 0xb565d8];
    for (let i = 0; i < 9; i++) {
      const x = -19 + i * 4.7;
      if (Math.abs(x + 4) < 3) continue; // keep crossing clear
      box(1.7, 0.55, 0.7, 0x9a5a3a, x, 0.45, 10.05);                    // planter
      sph(0.42, 0x3f7a3a, x - 0.45, 0.95, 10.05, 0.8);
      sph(0.42, 0x4d8a44, x + 0.45, 0.95, 10.05, 0.8);
      sph(0.16, flowerCols[i % 4], x, 1.18, 10.05, 0.8);               // flowers
      box(1.9, 0.14, 0.55, C.wood, x + 2.1, 0.62, 9.9);                 // bench seat
      box(1.9, 0.5, 0.12, C.wood, x + 2.1, 0.95, 10.18);               // bench back
      cyl(0.26, 0.22, 0.7, 0x2a7a5a, x - 1.7, 0.5, 9.9, 8);            // dustbin
    }
    // signpost at the crossing — where to go, in the world itself
    cyl(0.09, 0.11, 3.4, C.dark, -0.6, 1.7, 3.5, 8);
    place(signBoard('CHARBAGH →', '#2b2620', '#ffd98a', 3.2), -0.6, 3.15, 3.5);
    place(signBoard('← IMAMBARA', '#2b2620', '#9fd8ff', 3.2), -0.6, 2.45, 3.5);
    place(signBoard('GOMTI ↑', '#2b2620', '#7cfc9a', 2.6), -0.6, 1.8, 3.5);
    // shop facade detail: cornice, pilasters, AC units, lanterns
    for (let i = 0; i < 6; i++) {
      const x = -17.5 + i * 7;
      box(6.9, 0.4, 0.45, C.cream, x, 5.05, 10.42);
      box(0.38, 5.2, 0.35, C.cream, x - 3.05, 2.6, 10.42);
      box(0.38, 5.2, 0.35, C.cream, x + 3.05, 2.6, 10.42);
      box(0.9, 0.65, 0.5, 0xb8bcc2, x + 2.2, 4.35, 10.35);              // AC unit
      sph(0.21, 0xffc978, x - 1.9, 3.35, 9.85, 1.15);                   // lantern
      sph(0.21, 0xff9de2, x + 1.9, 3.35, 9.85, 1.15);
    }
    // monument steps + parapets (fronts read as real places)
    for (let i = 0; i < 3; i++) {
      box(10 - i * 1.6, 0.32, 0.9, C.imambaraDark, -15, 0.32 + i * 0.3, -7.5 + i * 0.55);
      box(11 - i * 1.6, 0.32, 0.9, C.stationDark, 14, 0.32 + i * 0.3, -8.4 + i * 0.55);
    }
    box(14.4, 0.45, 4.4, C.imambaraDark, -15, 5.15, -10);
    box(15.4, 0.45, 4.4, C.stationDark, 14, 4.75, -11);
    // Gomti ghat steps down to the water + lamp posts
    for (let i = 0; i < 3; i++) box(34, 0.3, 0.85, 0xc9b48a, 0, 0.42 - i * 0.16, -14.35 - i * 0.7);
    for (let i = -3; i <= 3; i++) {
      cyl(0.07, 0.09, 3.1, C.dark, i * 6, 1.55, -13.9, 6);
      sph(0.2, 0xffd98a, i * 6, 3.25, -13.9, 1);
    }
    // ---- district boundary: hedge + railing + gates (visible edge) ----
    const hedge = (x: number, z: number, w: number, d: number) => {
      box(w, 0.85, d, 0x2f5a34, x, 0.62, z);
      box(w === 0.7 ? 0.95 : w, 0.35, d === 0.7 ? 0.95 : d, 0x3f7a44, x, 1.15, z);
    };
    hedge(-22.7, -5.5, 0.7, 17); hedge(-22.7, 12.5, 0.7, 8);   // west (gate gap z 3..8.5)
    hedge(22.7, -5.5, 0.7, 17); hedge(22.7, 12.5, 0.7, 8);     // east (gate gap)
    hedge(0, 16.4, 46, 0.7);                                    // south behind shops
    for (const gx of [-22.7, 22.7]) {                           // gates over the road
      box(0.8, 4.6, 0.8, C.imambaraDark, gx, 2.3, 3.2);
      box(0.8, 4.6, 0.8, C.imambaraDark, gx, 2.3, 8.8);
      box(0.9, 0.8, 6.6, C.imambara, gx, 4.9, 6);
      sph(0.55, C.dome, gx, 5.6, 6, 0.8);
      for (let i = 0; i < 7; i++) cyl(0.05, 0.05, 1.5, C.dark, gx, 0.95, 3.8 + i * 0.75, 5); // closed railing
    }
    place(signBoard('LUCKNOW', '#7a1f1f', '#ffd98a', 4.6), -22.7, 4.05, 6, Math.PI / 2);

    // ---- Phase 2 bigger picture: skyline layers + facade detail ----
    // Distant Lucknow skyline behind shops (south) and across Gomti (north):
    // taller blocks, lit windows, water tanks, minaret/dome silhouettes.
    // Backdrop scale makes the district feel inside a real big city.
    const skyCols=[0xd9c9b8,0xc9b8a8,0xe8d9c8,0xb8a898,0xd9b8a8];
    for(let i=0;i<14;i++){const x=-24+i*3.7;const h=7+((i*37)%9);
      box(3.2,h,3,skyCols[i%5],x,h/2,20.5);
      for(let wy=1.6;wy<h-0.8;wy+=1.7)for(let wx=-1;wx<=1;wx++)box(0.5,0.7,0.18,(i+Math.round(wy))%3?0xffe9a8:0x8ab8d9,x+wx*0.95,wy,18.95);
      cyl(0.55,0.55,0.9,0x2e2a26,x+0.8,h+0.45,20.5,8);} // roof water tank
    for(let i=0;i<12;i++){const x=-23+i*4.2;const h=6+((i*53)%8);
      box(3.6,h,3,skyCols[(i+2)%5],x,h/2,-24);
      for(let wy=1.6;wy<h-0.8;wy+=1.7)box(0.55,0.7,0.18,0xffe9a8,x-0.8,wy,-22.45),box(0.55,0.7,0.18,0xffd98a,x+0.8,wy,-22.45);}
    // facade posters / Hindi boards (canvas signs, generic, no brands)
    place(signBoard('चाय 10₹','#fff3d6','#7a1f1f',2.2),-13.2,2.1,10.38);
    place(signBoard('किताबें','#e8f0ff','#1a3a6a',2.2),3.5,2.1,10.38);
    place(signBoard('चिकन कुर्ती','#fff0f6','#a03a5a',2.6),-3.5,2.1,10.38);
    place(signBoard('कबाब','#fff3d6','#7a3a1a',2.2),10.5,2.1,10.38);
    // Gomti evening diyas along ghat steps (aarti-style lamps)
    for(let i=0;i<26;i++){const x=-19+i*1.55;
      cyl(0.16,0.11,0.14,0x8a4a2a,x,0.62,-14.15,8);
      sph(0.09,0xffc978,x,0.78,-14.15,1.5);}
    // riverfront promenade railing posts (bank edge readable, water solid)
    for(let x=-20;x<=20;x+=2.5)cyl(0.05,0.05,0.85,0x2e4a3a,x,0.85,-13.55,5);
    box(41,0.09,0.09,0x2e4a3a,0,1.28,-13.55);

    // ---- COLLISION registration (no crossing of buildings) ----
    collideLocal(-15, -10, 7.2, 2.2);                 // Bara Imambara
    circleLocal(-21, -10, 1.0); circleLocal(-9, -10, 1.0); // minarets
    collideLocal(-19.5, -3, 0.85, 0.85);              // Rumi Darwaza pillars
    collideLocal(-14.5, -3, 0.85, 0.85);              // (gate opening stays open)
    collideLocal(-7, -12, 1.6, 1.6);                  // Clock Tower
    collideLocal(14, -11, 7.7, 2.2);                  // Charbagh station
    circleLocal(8.5, -11, 1.1); circleLocal(19.5, -11, 1.1);
    for (let i = 0; i < 6; i++) collideLocal(-17.5 + i * 7, 12.5, 3.35, 2.15); // shops
    for (let i = 0; i < 8; i++) collideLocal(-19 + i * 5.4, 1.8, 1.75, 0.95);  // stalls
    collideLocal(3, 6, 1.5, 0.95);                    // parked auto-rickshaw
    collideLocal(0, -17.6, 23, 2.9);                  // Gomti water (bank open)
    collideLocal(-23.1, 0, 0.6, 17.5);                // boundary walls
    collideLocal(23.1, 0, 0.6, 17.5);
    collideLocal(0, 16.9, 23.5, 0.6);
    collideLocal(0, -20.2, 23.5, 0.6);

    // merged city geometry (consistent attrs: indexed + uv + color)
    const merged = mergeGeometries(bucket, false);
    if (!merged) throw new Error('lucknow: geometry merge failed');
    const mesh = new THREE.Mesh(merged, biomeMaterial());
    mesh.frustumCulled = false;
    group.add(mesh);
    addNameSign(group, new THREE.Vector3(-4, 0.3, 6).applyMatrix4(base), 'Lucknow');

    const npcAt = (id: string, name: string, nameHi: string, role: string,
      x: number, z: number, skin: number, tunic: number,
      accessory: BiomeNPCDef['accessory'], accessoryColor: number,
      line: string, lineHi: string): BiomeNPCDef => {
      const [latDeg, lonDeg] = latLonLocal(x, z);
      return { id, name, nameHi, role, latDeg, lonDeg, skin, tunic, accessory, accessoryColor, line, lineHi };
    };
    const npcs: BiomeNPCDef[] = [
      npcAt('lucknow-stationmaster', 'Station Master', 'स्टेशन मास्टर', 'Charbagh station master',
        10, -7.4, 0x8a5a3a, 0x3a4a6a, 'cap', 0x2b2620,
        'Beta, this letter waited 30 years. Charbagh trusts you now.', 'बेटा, यह चिट्ठी 30 साल से इंतज़ार कर रही थी।'),
      npcAt('lucknow-raju', 'Raju', 'राजू', 'Hazratganj chai wala',
        -10.5, 9.7, 0xa06a45, 0xe63b1f, 'none', 0xf4c542,
        'Hazratganj wakes with chai. Pehle aap, messenger sahab!', 'हज़रतगंज चाय से जागता है। पहले आप!'),
      npcAt('lucknow-masterji', 'Masterji', 'मास्टरजी', 'Aminabad tailor',
        17.5, 9.7, 0x9a6a48, 0xf5ead0, 'topi', 0xffffff,
        'Chikan kurta, stitched with patience. Handle it like a promise.', 'चिकन कुर्ता, सब्र से सिला है।'),
      npcAt('lucknow-boatman', 'Boatman', 'नाविक', 'Gomti boatman',
        -3, -13.6, 0x7a4a2e, 0x2a9d8f, 'turban', 0xe9c46a,
        'Gomti kept this letter piece safe. The river remembers.', 'गोमती ने यह टुकड़ा संभाल कर रखा।'),
      npcAt('lucknow-clockkeeper', 'Clock keeper', 'घड़ी वाला', 'Husainabad clock keeper',
        -7, -9.5, 0xa06a45, 0x5a3a6a, 'beard', 0x8a8a8a,
        'Time stops for no one — except this letter.', 'वक़्त किसी के लिए नहीं रुकता — सिवाय इस चिट्ठी के।'),
      npcAt('lucknow-guide', 'Old guide', 'पुराने गाइड', 'Bara Imambara guide',
        -11.5, -6.2, 0x8a5a3a, 0xc9a86a, 'topi', 0xe8d9b0,
        'Whispers travel far in Bhool Bhulaiya. Listen…', 'भूल भुलैया में फुसफुसाहट दूर तक जाती है।'),
      npcAt('lucknow-sana', 'Sana', 'सना', 'Hazratganj bookseller',
        3.5, 9.7, 0xb07a52, 0x7a3a6a, 'hijab', 0xe9c46a,
        'Hazratganj at night, kebab then books. That is Lucknow!', 'हज़रतगंज की रात, कबाब फिर किताब!'),
      npcAt('lucknow-imran', 'Imran', 'इमरान', 'Auto driver',
        -1.2, 3.7, 0x8a5a3a, 0x2a6a4a, 'cap', 0xf4c542,
        'Charbagh to Aminabad, Gomti side. Sit, I will drop you!', 'चारबाग से अमीनाबाद, गोमती किनारे!'),
    ];
    const update = buildLucknowLiving(group, base, ctx.rand);
    return { npcs, update };
  },
};
