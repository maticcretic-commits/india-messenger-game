/**
 * Lucknow living-city layer (27 Dec 2026).
 *
 * Patterns learned from JakSim (alexandephilia/JakSim, MIT licence):
 * real-city layout first, procedural buildings, traffic agents on lanes,
 * people who react to rain, weather + sound as one living system.
 * NO JakSim code/assets and NO OpenStreetMap data are copied here —
 * every mesh/sound below is original procedural work for Lucknow, so
 * OSM's ODbL attribution duty is not triggered. If real OSM footprints
 * are ever imported, add "© OpenStreetMap contributors" credit then.
 * Neon-Zenith rain-market look: neon signs, wet-road light streaks,
 * puddle splashes, chai steam, umbrellas, headlight beams.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, biomeMaterial } from './geo';
import { settings } from '../settings';
import type { Rand } from './types';
import { addOrientedBoxCollider, addCollider } from '../collision';

// Player position in Lucknow local coords, fed by lucknow-mission each
// frame so traffic can brake instead of driving through the player.
let playerLocal: { x: number; z: number } | null = null;
export function setLucknowPlayerLocal(x: number, z: number): void {
  playerLocal = { x, z };
}
// Exact local->plane Jacobian (see lucknow.ts): oriented boxes.
const collideLocal = (x: number, z: number, hx: number, hz: number) =>
  addOrientedBoxCollider(80.91 + 0.148 * x + 0.929 * z, -26.85 + 0.828 * x - 0.130 * z,
    0.148, 0.828, 0.929, -0.130, hx * 0.841, hz * 0.938);
const circleLocal = (x: number, z: number, r: number) =>
  addCollider(80.91 + 0.148 * x + 0.929 * z, -26.85 + 0.828 * x - 0.130 * z, r * 0.888);

function part(
  geo: THREE.BufferGeometry, color: number,
  x: number, y: number, z: number, ry = 0, rx = 0, rz = 0,
  sx = 1, sy = 1, sz = 1,
): THREE.BufferGeometry {
  paint(geo, color);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  return geo.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)));
}

function mergedMesh(parts: THREE.BufferGeometry[]): THREE.Mesh {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('lucknow-living: merge failed');
  const m = new THREE.Mesh(g, biomeMaterial());
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

interface Agent {
  obj: THREE.Group; lane: number; speed: number; curSpeed: number; dir: 1 | -1;
  phase: number; kind: 'vehicle' | 'person';
}

export function buildLucknowLiving(
  group: THREE.Group, base: THREE.Matrix4, rand: Rand,
): (dt: number, t: number) => void {
  const city = new THREE.Group();
  city.applyMatrix4(base);
  city.matrixAutoUpdate = false;
  group.add(city);
  const agents: Agent[] = [];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // ---------- OSM-pattern procedural city blocks (instanced) ----------
  // Street-graph idea: blocks fill the ring around the bazaar core,
  // taller near the main road, deterministic seed. 1 draw call.
  const spots: Array<{ x: number; z: number; w: number; d: number; h: number }> = [];
  for (let gx = -46; gx <= 46; gx += 5.8) {
    for (let gz = -38; gz <= 36; gz += 5.8) {
      const x = gx + (rand() - 0.5) * 1.6;
      const z = gz + (rand() - 0.5) * 1.6;
      if (Math.abs(x) < 32 && Math.abs(z) < 26) continue; // bazaar core + breathing room
      if (z > -20 && z < -13.5 && Math.abs(x) < 25) continue; // Gomti
      if (rand() < 0.34) continue; // gaps = lanes/parks/sky
      const nearRoad = Math.max(0, 1 - Math.abs(z - 6) / 30);
      spots.push({
        x, z, w: 2.6 + rand() * 1.8, d: 2.6 + rand() * 1.8,
        h: 3 + rand() * 4 + nearRoad * 2.5,
      });
    }
  }
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.03 }),
    spots.length);
  const roofs = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.55, 8), // water tanks
    new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.9 }),
    spots.length);
  const palette = [0xe8d9b0, 0xd9a0a0, 0xc9d4c5, 0xe8c39e, 0xb8c4d9, 0xf5ead0, 0xd98a5a];
  spots.forEach((s, i) => {
    dummy.position.set(s.x, s.h / 2, s.z);
    dummy.rotation.set(0, Math.floor(rand() * 4) * (Math.PI / 2), 0);
    dummy.scale.set(s.w, s.h, s.d); dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
    buildings.setColorAt(i, col.setHex(palette[i % palette.length]));
    dummy.position.set(s.x + s.w * 0.22, s.h + 0.28, s.z - s.d * 0.2);
    dummy.scale.setScalar(1); dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
  });
  buildings.castShadow = buildings.receiveShadow = true;
  city.add(buildings, roofs);
  // No crossing of buildings — skyline blocks are solid too.
  for (const s of spots) collideLocal(s.x, s.z, s.w / 2, s.d / 2);

  // lit windows facing the bazaar (instanced emissive, 1 draw call)
  const WIN = 420;
  const windows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.42, 0.58),
    new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xffd98a, emissiveIntensity: 1.6,
      side: THREE.DoubleSide,
    }), WIN);
  for (let i = 0; i < WIN; i++) {
    const s = spots[Math.floor(rand() * spots.length)];
    const faceCore = Math.atan2(-s.x, -s.z);
    const off = (rand() - 0.5) * s.w * 0.7;
    dummy.position.set(
      s.x + Math.sin(faceCore) * (s.d / 2 + 0.03) + Math.cos(faceCore) * off,
      0.9 + rand() * Math.max(0.5, s.h - 1.4),
      s.z + Math.cos(faceCore) * (s.d / 2 + 0.03) - Math.sin(faceCore) * off);
    dummy.rotation.set(0, faceCore, 0);
    dummy.scale.setScalar(0.8 + rand() * 0.7); dummy.updateMatrix();
    windows.setMatrixAt(i, dummy.matrix);
    windows.setColorAt(i, col.setHex(rand() < 0.75 ? 0xffd98a : 0x9fd8ff));
  }
  city.add(windows);

  // ---------- streetlights + trees (instanced) ----------
  const lampGeo = mergeGeometries([
    part(new THREE.CylinderGeometry(0.07, 0.09, 4.4, 6), 0x3a3f4a, 0, 2.2, 0),
    part(new THREE.BoxGeometry(0.1, 0.1, 1.1), 0x3a3f4a, 0, 4.4, 0.5),
  ], false)!;
  const lampX: number[] = [];
  for (let x = -21; x <= 21; x += 6) lampX.push(x);
  const poles = new THREE.InstancedMesh(lampGeo, biomeMaterial(), lampX.length * 2);
  const heads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.17, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc978, emissiveIntensity: 3 }),
    lampX.length * 2);
  lampX.forEach((x, i) => {
    [[x, 2.7, 0], [x + 3, 9.3, Math.PI]].forEach(([lx, lz, ry], j) => {
      const idx = i * 2 + j;
      dummy.position.set(lx, 0, lz); dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(1); dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(lx, 4.35, lz + (j === 0 ? 1 : -1)); dummy.updateMatrix();
      heads.setMatrixAt(idx, dummy.matrix);
    });
  });
  city.add(poles, heads);
  lampX.forEach((x) => { circleLocal(x, 2.7, 0.32); circleLocal(x + 3, 9.3, 0.32); });

  const treeGeo = mergeGeometries([
    part(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 6), 0x6a4a2e, 0, 0.8, 0),
    part(new THREE.SphereGeometry(1.05, 8, 6), 0x3f6a3a, 0, 2.3, 0),
    part(new THREE.SphereGeometry(0.75, 8, 6), 0x4d7a44, 0.55, 1.85, 0.3),
  ], false)!;
  const trees = new THREE.InstancedMesh(treeGeo, biomeMaterial(), 18);
  for (let i = 0; i < 18; i++) {
    const side = i % 2 === 0;
    dummy.position.set(-23 + rand() * 46, 0, side ? -0.8 : 11.4);
    if (Math.abs(dummy.position.x + 4) < 4) dummy.position.x += 8; // keep crossing clear
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.55 + rand() * 0.4); dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
    circleLocal(dummy.position.x, dummy.position.z, 0.42);
  }
  trees.castShadow = true;
  city.add(trees);

  // ---------- wet road: puddles + neon reflection streaks ----------
  const puddles = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 18),
    new THREE.MeshStandardMaterial({
      color: 0x1c2733, roughness: 0.05, metalness: 0.35,
      transparent: true, opacity: 0.82,
    }), 46);
  for (let i = 0; i < 46; i++) {
    dummy.position.set(-22 + rand() * 44, 0.29, 3 + rand() * 6.2);
    dummy.rotation.set(-Math.PI / 2, 0, rand() * Math.PI);
    dummy.scale.set(0.7 + rand() * 1.7, 0.45 + rand() * 0.8, 1);
    dummy.updateMatrix(); puddles.setMatrixAt(i, dummy.matrix);
  }
  city.add(puddles);

  const streakCols = [0xffc978, 0x4dd0e1, 0xff6b9d, 0x7cfc9a, 0xffd54f];
  const streaks = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.55, 3.4),
    new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    }), 64);
  for (let i = 0; i < 64; i++) {
    const underSign = i < 30;
    dummy.position.set(
      underSign ? -19 + (i % 15) * 2.7 : -21 + rand() * 42,
      0.31, underSign ? 8.4 : 3.4 + rand() * 5.4);
    dummy.rotation.set(-Math.PI / 2, 0, (rand() - 0.5) * 0.25);
    dummy.scale.set(0.7 + rand(), 0.7 + rand() * 1.1, 1);
    dummy.updateMatrix(); streaks.setMatrixAt(i, dummy.matrix);
    streaks.setColorAt(i, col.setHex(streakCols[i % streakCols.length]));
  }
  streaks.renderOrder = 2;
  city.add(streaks);

  // rain splash rings in puddles
  const SPLASH = 36;
  const splashes = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.8, 1, 14),
    new THREE.MeshBasicMaterial({
      color: 0xbfe3ff, transparent: true, opacity: 0.4,
      depthWrite: false, side: THREE.DoubleSide,
    }), SPLASH);
  splashes.renderOrder = 3;
  const splashSeed = Array.from({ length: SPLASH }, () => ({
    x: -22 + rand() * 44, z: 3.2 + rand() * 5.8, p: rand(),
  }));
  city.add(splashes);

  // ---------- traffic agents on lanes ----------
  const vehicle = (kind: number, color: number): THREE.Group => {
    const g = new THREE.Group();
    const parts: THREE.BufferGeometry[] = [];
    if (kind === 0) { // auto-rickshaw
      parts.push(part(new THREE.BoxGeometry(1.4, 0.85, 2.5), color, 0, 0.75, 0));
      parts.push(part(new THREE.SphereGeometry(1.02, 10, 7), 0xf4c542, 0, 1.18, -0.25, 0, 0, 0, 0.75, 0.82, 1.22));
    } else if (kind === 1) { // car
      parts.push(part(new THREE.BoxGeometry(1.7, 0.62, 3.6), color, 0, 0.62, 0));
      parts.push(part(new THREE.BoxGeometry(1.5, 0.58, 1.9), 0x222a33, 0, 1.18, -0.15));
    } else if (kind === 2) { // bus
      parts.push(part(new THREE.BoxGeometry(2.1, 1.9, 6.4), color, 0, 1.35, 0));
      parts.push(part(new THREE.BoxGeometry(2.14, 0.7, 6.0), 0x222a33, 0, 1.75, 0));
      parts.push(part(new THREE.BoxGeometry(2.14, 0.34, 6.44), 0xf4c542, 0, 0.72, 0));
    } else if (kind === 4) { // tractor + trolley
      parts.push(part(new THREE.BoxGeometry(1.25, 0.75, 2.1), color, 0, 0.95, 0.35));
      parts.push(part(new THREE.BoxGeometry(1.1, 0.95, 1.0), 0x222a33, 0, 1.75, -0.35));
      parts.push(part(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), 0x2b2620, 0.42, 1.85, 0.95));
      parts.push(part(new THREE.BoxGeometry(1.5, 0.7, 2.2), 0x8a6238, 0, 0.85, -2.45)); // trolley
      parts.push(part(new THREE.SphereGeometry(0.42, 8, 6), 0xe9c46a, -0.35, 1.35, -2.6)); // hay
      parts.push(part(new THREE.SphereGeometry(0.42, 8, 6), 0xd9a441, 0.35, 1.35, -2.3));
    } else if (kind === 5) { // ambulance
      parts.push(part(new THREE.BoxGeometry(1.85, 1.75, 4.4), 0xf7f7f7, 0, 1.25, -0.3));
      parts.push(part(new THREE.BoxGeometry(1.7, 0.95, 1.2), 0xf7f7f7, 0, 0.85, 2.35));
      parts.push(part(new THREE.BoxGeometry(1.55, 0.62, 0.9), 0x222a33, 0, 1.28, 2.4));
      parts.push(part(new THREE.BoxGeometry(1.9, 0.34, 4.45), 0xe63b1f, 0, 0.78, -0.3)); // red stripe
      parts.push(part(new THREE.BoxGeometry(0.18, 0.72, 0.06), 0xe63b1f, 0.95, 1.55, -0.3)); // cross
      parts.push(part(new THREE.BoxGeometry(0.06, 0.18, 0.72), 0xe63b1f, 0.95, 1.55, -0.3));
    } else { // bike + rider
      parts.push(part(new THREE.BoxGeometry(0.34, 0.5, 1.7), color, 0, 0.62, 0));
      parts.push(part(new THREE.CylinderGeometry(0.24, 0.32, 0.85, 8), 0x3a4a6a, 0, 1.25, -0.15));
      parts.push(part(new THREE.SphereGeometry(0.27, 8, 7), 0xe63b1f, 0, 1.92, -0.12));
    }
    const wheel = (x: number, z: number, r = 0.34) =>
      parts.push(part(new THREE.CylinderGeometry(r, r, 0.22, 10), 0x1c1c1c, x, r, z, 0, 0, Math.PI / 2));
    if (kind === 4) { wheel(-0.68, -0.55, 0.62); wheel(0.68, -0.55, 0.62); wheel(-0.5, 1.15, 0.36); wheel(0.5, 1.15, 0.36); wheel(-0.62, -3.1, 0.4); wheel(0.62, -3.1, 0.4); }
    else if (kind === 0) { wheel(0, 1.2); wheel(-0.7, -0.9); wheel(0.7, -0.9); }
    else if (kind === 3) { wheel(0, 0.78, 0.32); wheel(0, -0.78, 0.32); }
    else {
      const wz = kind === 2 ? 2.2 : 1.25; const wx = kind === 2 ? 0.95 : 0.78;
      wheel(-wx, wz, kind === 2 ? 0.48 : 0.36); wheel(wx, wz, kind === 2 ? 0.48 : 0.36);
      wheel(-wx, -wz, kind === 2 ? 0.48 : 0.36); wheel(wx, -wz, kind === 2 ? 0.48 : 0.36);
    }
    g.add(mergedMesh(parts));
    // headlight + beam + tail light
    const front = kind === 2 ? 3.25 : kind === 5 ? 3.0 : kind === 1 ? 1.85 : kind === 4 ? 1.5 : 1.35;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe9a8, emissiveIntensity: 3.2 }));
    lamp.position.set(0, 0.78, front); g.add(lamp);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.8, 3.8, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd98a, transparent: true, opacity: 0.11,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
    beam.rotation.x = -Math.PI / 2 - 0.1; beam.position.set(0, 0.72, front + 1.9);
    g.add(beam);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2222, emissiveIntensity: 2 }));
    tail.position.set(0, 0.8, -front); g.add(tail);
    if (kind === 5) {
      for (const [sx, c, nm] of [[-0.45, 0xff2222, 'sirenR'], [0.45, 0x2266ff, 'sirenB']] as const) {
        const siren = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: c, emissiveIntensity: 2.5 }));
        siren.position.set(sx, 2.28, 0.6); siren.name = nm; g.add(siren);
      }
    }
    return g;
  };
  const vCols = [0x2a9d5c, 0xe8e8e8, 0x2a6ad9, 0xe63b1f, 0xf4c542, 0x8a8f98];
  const fleet = [0, 1, 3, 2, 4, 5, 1]; // calm traffic: auto car bike bus tractor ambulance car
  for (let i = 0; i < fleet.length; i++) {
    const dir = (i % 2 === 0 ? 1 : -1) as 1 | -1;
    const kind = fleet[i];
    const obj = vehicle(kind, vCols[i % vCols.length]);
    obj.position.set(-24 + i * 4.9 + rand() * 1.6, 0.28, dir > 0 ? 4.3 : 7.7);
    obj.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    obj.scale.set(0.833, 1, 0.833); // counter district spread: vehicles keep true shape
    city.add(obj);
    agents.push({
      obj, lane: obj.position.z, dir, kind: 'vehicle', phase: rand() * 9, curSpeed: 0,
      speed: kind === 2 ? 3.0 : kind === 4 ? 2.4 : kind === 5 ? 5.2 : 4.2 + rand() * 2.2,
    });
  }

  // ---------- people with umbrellas (rain market) ----------
  const person = (tunic: number, umbrella: number, skin: number, hair: number): THREE.Group => {
    const g = new THREE.Group();
    const body = mergedMesh([
      part(new THREE.CapsuleGeometry(0.24, 0.62, 5, 10), tunic, 0, 0.92, 0),       // kurta torso
      part(new THREE.CylinderGeometry(0.25, 0.33, 0.42, 10), tunic, 0, 0.52, 0),    // kurta skirt
      part(new THREE.SphereGeometry(0.215, 12, 10), skin, 0, 1.58, 0),              // head
      part(new THREE.SphereGeometry(0.225, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 1.63, 0.015), // hair cap
      part(new THREE.SphereGeometry(0.03, 6, 5), 0x1a1a1a, -0.075, 1.6, 0.195),     // eyes
      part(new THREE.SphereGeometry(0.03, 6, 5), 0x1a1a1a, 0.075, 1.6, 0.195),
      part(new THREE.SphereGeometry(0.045, 6, 5), 0xe89a7a, -0.13, 1.5, 0.17),      // cheeks
      part(new THREE.SphereGeometry(0.045, 6, 5), 0xe89a7a, 0.13, 1.5, 0.17),
      part(new THREE.CapsuleGeometry(0.09, 0.34, 4, 8), 0x2e2a4a, -0.13, 0.3, 0.05), // legs
      part(new THREE.CapsuleGeometry(0.09, 0.34, 4, 8), 0x2e2a4a, 0.13, 0.3, -0.05),
      part(new THREE.SphereGeometry(0.1, 8, 6), 0x1a1a1a, -0.13, 0.07, 0.1),        // shoes
      part(new THREE.SphereGeometry(0.1, 8, 6), 0x1a1a1a, 0.13, 0.07, 0.0),
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 5), 0x333333, 0.24, 1.78, 0, 0, 0, 0.16), // umbrella stick
      part(new THREE.ConeGeometry(0.98, 0.4, 12), umbrella, 0.12, 2.24, 0),         // umbrella
      part(new THREE.SphereGeometry(0.07, 6, 5), umbrella, 0.12, 2.48, 0),           // umbrella tip
    ]);
    g.add(body);
    // arms as separate pivots so they swing while walking
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(0.27 * side, 1.28, 0);
      arm.add(mergedMesh([
        part(new THREE.CapsuleGeometry(0.075, 0.36, 4, 8), tunic, 0, -0.24, 0),
        part(new THREE.SphereGeometry(0.07, 8, 6), skin, 0, -0.52, 0),
      ]));
      arm.name = side < 0 ? 'armL' : 'armR';
      g.add(arm);
    }
    return g;
  };
  const pCols = [0xe63b1f, 0x2a9d8f, 0xe9c46a, 0x7a3a6a, 0x2a6ad9, 0xf4f4f4];
  for (let i = 0; i < 12; i++) { // calm crowd
    const dir = (i % 2 === 0 ? 1 : -1) as 1 | -1;
    const skins = [0xa06a45, 0x8a5a3a, 0xb07a52, 0x7a4a2e];
    const obj = person(pCols[i % pCols.length], pCols[(i + 2) % pCols.length], skins[i % skins.length], i % 5 === 4 ? 0x5a4632 : 0x1a1a1a);
    const lane = i % 3 === 0 ? 9.7 : 2.3;
    obj.position.set(-22 + rand() * 44, 0.28, lane + (rand() - 0.5) * 0.5);
    obj.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    const ps = 0.92 + rand() * 0.16; obj.scale.set(ps * 0.833, ps, ps * 0.833); // true body shape
    city.add(obj);
    agents.push({
      obj, lane: obj.position.z, dir, kind: 'person', phase: rand() * 9, curSpeed: 0,
      speed: 0.85 + rand() * 0.65,
    });
  }

  // ---------- traffic light at the crossing ----------
  const tl = new THREE.Group();
  tl.add(mergedMesh([
    part(new THREE.CylinderGeometry(0.08, 0.1, 3.6, 6), 0x2e2a26, 0, 1.8, 0),
    part(new THREE.BoxGeometry(0.42, 1.15, 0.42), 0x1c1c1c, 0, 3.9, 0),
  ]));
  const tlLamps = [0xff3333, 0xffc933, 0x33dd66].map((c, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x222222, emissive: c, emissiveIntensity: 0.15 }));
    m.position.set(0, 4.28 - i * 0.38, 0.24); tl.add(m); return m;
  });
  tl.position.set(-0.2, 0.28, 2.6);
  city.add(tl);

  // ---------- chai steam sprites ----------
  const steamTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const steams: THREE.Sprite[] = [];
  for (let i = 0; i < 12; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: steamTex, transparent: true, opacity: 0.3, depthWrite: false,
    }));
    sp.position.set(-14 + (i % 4) * 7.5, 1.8, 2.2);
    sp.scale.setScalar(0.9);
    city.add(sp); steams.push(sp);
  }

  // (credit lives in the in-game credits screen — no text on the play screen)

  const stopAudio = startCityAudio();

  return (dt: number, t: number) => {
    for (const a of agents) {
      // Traffic brakes for the player instead of driving through them.
      let speed = a.speed;
      if (a.kind === 'vehicle' && playerLocal) {
        const ahead = (playerLocal.x - a.obj.position.x) * a.dir;
        const laneGap = Math.abs(playerLocal.z - a.lane);
        if (laneGap < 1.6 && ahead > 0 && ahead < 5.5) {
          speed = a.speed * Math.max(0, (ahead - 2.2) / 3.3);
        }
      }
      if (a.kind === 'vehicle') {
        // stop at red light before the zebra crossing (x=-4)
        const cycNow = t % 9;
        const toCross = (-4 - a.obj.position.x) * a.dir;
        if (cycNow >= 6 && toCross > 1.2 && toCross < 6) {
          speed = Math.min(speed, a.speed * Math.max(0, (toCross - 1.6) / 4.4));
        }
        // smooth transitions: gentle accel, firmer brake — never jerky
        const rate = speed > a.curSpeed ? 1.6 : 5.5;
        a.curSpeed += (speed - a.curSpeed) * (1 - Math.exp(-rate * dt));
        const sirenR = a.obj.getObjectByName('sirenR');
        const sirenB = a.obj.getObjectByName('sirenB');
        if (sirenR && sirenB) {
          const flash = Math.sin(t * 9) > 0;
          (sirenR as THREE.Mesh).visible = flash;
          (sirenB as THREE.Mesh).visible = !flash;
        }
        a.obj.position.x += a.dir * a.curSpeed * dt;
      } else {
        a.obj.position.x += a.dir * speed * dt;
      }
      if (a.obj.position.x > 25) a.obj.position.x = -25;
      if (a.obj.position.x < -25) a.obj.position.x = 25;
      if (a.kind === 'person') {
        a.obj.position.y = 0.28 + Math.abs(Math.sin(t * 5.2 + a.phase)) * 0.07;
        a.obj.rotation.z = Math.sin(t * 5.2 + a.phase) * 0.045;
        const swing = Math.sin(t * 5.2 + a.phase) * 0.5;
        const armL = a.obj.getObjectByName('armL');
        const armR = a.obj.getObjectByName('armR');
        if (armL) armL.rotation.x = swing;
        if (armR) armR.rotation.x = -swing * 0.55; // umbrella hand steadier
      } else {
        a.obj.position.y = 0.28 + Math.sin(t * 9 + a.phase) * 0.012; // engine/idle shake
      }
    }
    // traffic light cycle 9s: green 5, amber 1, red 3
    const cyc = t % 9;
    const on = cyc < 5 ? 2 : cyc < 6 ? 1 : 0;
    tlLamps.forEach((m, i) => {
      (m.material as THREE.MeshStandardMaterial).emissiveIntensity = i === on ? 2.6 : 0.15;
    });
    // splashes expand + fade by scaling (opacity shared, kept subtle)
    splashSeed.forEach((s, i) => {
      const p = (t * 0.9 + s.p) % 1;
      dummy.position.set(s.x, 0.32, s.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.setScalar(0.08 + p * 0.34);
      dummy.updateMatrix(); splashes.setMatrixAt(i, dummy.matrix);
    });
    splashes.instanceMatrix.needsUpdate = true;
    steams.forEach((sp, i) => {
      const p = (t * 0.22 + i / steams.length) % 1;
      sp.position.y = 1.8 + p * 2.1;
      sp.position.x += Math.sin(t + i) * 0.0015;
      sp.scale.setScalar(0.45 + p * 0.8);
      (sp.material as THREE.SpriteMaterial).opacity = 0.16 * (1 - p);
    });
    stopAudio(); // keeps mute state in sync each frame (cheap check inside)
  };
}

/**
 * Original synthesized city sound — no audio files, no copied assets.
 * Rain noise + bazaar murmur + traffic hum + occasional two-tone honk.
 * Starts on first tap (browser autoplay rule), respects music mute.
 */
function startCityAudio(): () => void {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let nextHonk = 6;
  let nextNote = 0; let nextChord = 0; let chordIdx = 0; let noteIdx = 4;
  // Original soothing loop: D-major pentatonic plucks over soft pads.
  // Pattern only (gentle arpeggio, like cozy messenger games) — melody,
  // chords and timbre are original, synthesized live, no audio files.
  const SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25];
  const CHORDS = [[146.83, 220.0, 293.66], [123.47, 185.0, 246.94],
    [98.0, 196.0, 293.66], [110.0, 220.0, 329.63]]; // D - Bm - G - A pads
  const begin = () => {
    if (ctx) { void ctx.resume(); return; }
    try {
      ctx = new AudioContext();
    } catch { return; }
    master = ctx.createGain();
    master.gain.value = settings.musicMuted ? 0 : 1;
    master.connect(ctx.destination);
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, freq: number, gain: number) => {
      const src = ctx!.createBufferSource();
      src.buffer = noiseBuf; src.loop = true;
      const f = ctx!.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = ctx!.createGain(); g.gain.value = gain;
      src.connect(f).connect(g).connect(master!);
      src.start();
      return g;
    };
    loop('lowpass', 750, 0.016);          // rain wash
    const murmur = loop('bandpass', 520, 0.007); // bazaar voices blur
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.003;
    lfo.connect(lfoGain).connect(murmur.gain); lfo.start();
    const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 52;
    const humGain = ctx.createGain(); humGain.gain.value = 0.004;
    const humFilter = ctx.createBiquadFilter(); humFilter.type = 'lowpass'; humFilter.frequency.value = 160;
    hum.connect(humFilter).connect(humGain).connect(master); hum.start();
    // gentle echo for the music plucks
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.34;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    delay.connect(fb).connect(delay); delay.connect(wet).connect(master);
    (ctx as unknown as Record<string, unknown>).__musicDelay = delay;
  };
  window.addEventListener('pointerdown', begin, { passive: true });
  return () => {
    if (!ctx || !master) return;
    master.gain.value = settings.musicMuted ? 0 : 1;
    if (settings.musicMuted) return;
    // --- original soothing music scheduler ---
    const now = ctx.currentTime;
    if (nextChord <= now) {
      nextChord = now + 4.2;
      const chord = CHORDS[chordIdx % CHORDS.length]; chordIdx++;
      chord.forEach((freq) => {
        const o = ctx!.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
        const g = ctx!.createGain();
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(0.011, now + 1.2);
        g.gain.linearRampToValueAtTime(0, now + 4.4);
        o.connect(g).connect(master!); o.start(now); o.stop(now + 4.5);
      });
    }
    if (nextNote <= now) {
      nextNote = now + 0.52 + Math.random() * 0.28;
      noteIdx = Math.max(0, Math.min(SCALE.length - 1,
        noteIdx + [0, 1, -1, 2, -2][Math.floor(Math.random() * 5)]));
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.value = SCALE[noteIdx];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.028, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0004, now + 1.5);
      o.connect(g).connect(master);
      const delay = (ctx as unknown as Record<string, unknown>).__musicDelay as AudioNode | undefined;
      if (delay) g.connect(delay);
      o.start(now); o.stop(now + 1.6);
    }
    nextHonk -= 1 / 60;
    if (nextHonk <= 0) {
      nextHonk = 7 + Math.random() * 9;
      const t0 = ctx.currentTime;
      [370, 466].forEach((freq) => {
        const o = ctx!.createOscillator(); o.type = 'square'; o.frequency.value = freq;
        const g = ctx!.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.012, t0 + 0.03);
        g.gain.setValueAtTime(0.012, t0 + 0.16);
        g.gain.linearRampToValueAtTime(0, t0 + 0.24);
        o.connect(g).connect(master!); o.start(t0); o.stop(t0 + 0.3);
      });
    }
  };
}
