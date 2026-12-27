// Phase-1 playtest (scripted): no crossing of buildings in Lucknow.
// Run: npx tsc src/collision.ts --outDir /tmp/colltest --module nodenext --target es2022
//      node qa/collision-test.mjs
import { addOrientedBoxCollider, addCollider, resolveCollision, resolveSweep, isBlocked, boxColliderCount } from '/tmp/colltest/collision.js';
const LON = 80.91, LAT = 26.85;
// exact Jacobian x1.2 spread: dLon=.148x+.929z, dLat=-.828x+.130z (see lucknow.ts)
const box = (x, z, hx, hz) => addOrientedBoxCollider(LON + .148*x + .929*z, -LAT + .828*x - .130*z, .148, .828, .929, -.130, hx*.841, hz*.938);
const circ = (x, z, r) => addCollider(LON + .148*x + .929*z, -LAT + .828*x - .130*z, r*.888);
const plane = (x, z) => [LON + .148*x + .929*z, -LAT + .828*x - .130*z];
const toLocal = (px, pz) => { const dx=px-LON, dz=pz+LAT; return [0.164*dx+1.179*dz, 1.051*dx-0.188*dz]; };
// same registration as src/biomes/lucknow.ts
box(-15,-10,7.2,2.2); circ(-21,-10,1); circ(-9,-10,1);
box(-19.5,-3,0.85,0.85); box(-14.5,-3,0.85,0.85);
box(-7,-12,1.6,1.6); box(14,-11,7.7,2.2); circ(8.5,-11,1.1); circ(19.5,-11,1.1);
for (let i=0;i<6;i++) box(-17.5+i*7,12.5,3.35,2.15);
for (let i=0;i<8;i++) box(-19+i*5.4,1.8,1.75,0.95);
box(3,6,1.5,0.95); box(0,-17.6,23,2.9);
box(-23.1,0,0.6,17.5); box(23.1,0,0.6,17.5); box(0,16.9,23.5,0.6); box(0,-20.2,23.5,0.6);
let pass=0, fail=0;
const check=(name,cond)=>{ console.log((cond?'PASS':'FAIL')+' '+name); cond?pass++:fail++; };
// 1. walk into CHAI shop front (x=-10.5,z=12.5) from road: must stop outside
let [px,pz]=plane(-10.5,8.5);
for(let i=0;i<45;i++){ const [lx,lz]=toLocal(px,pz); const [tx,tz]=plane(lx,lz+0.05); const r=resolveCollision(tx,tz); px=r.x; pz=r.z; }
const localZ=toLocal(px,pz)[1];
check(`shop wall blocks (stopped z=${localZ.toFixed(2)} < 10.35)`, localZ<10.35 && localZ>9.4);
// 2. slide along shop wall: diagonal push keeps moving sideways
let [sx,sz]=plane(-12,9.4);
for(let i=0;i<50;i++){ const [lx,lz]=toLocal(sx,sz); const [tx,tz]=plane(lx+0.04,lz+0.05); const r=resolveCollision(tx,tz); sx=r.x; sz=r.z; }
check(`slides along wall (local x=${toLocal(sx,sz)[0].toFixed(2)} moved south)`, toLocal(sx,sz)[0]>-11.5);
// 3. Rumi gate opening (x=-17,z=-3) is walkable
check('Rumi gate opening free', !isBlocked(...plane(-17,-3)));
check('Rumi pillar solid', isBlocked(...plane(-19.5,-3)));
// 4. spawn, targets, NPC spots all reachable (not inside solids)
const spots={spawn:[-10,9.7],charbagh:[14,-7],hazratganj:[-10,8],aminabad:[17.5,8],gomti:[0,-14],
 clocktower:[-7,-9],imambara:[-15,-6],stationmaster:[10,-7.4],raju:[-10.5,9.7],masterji:[17.5,9.7],
 boatman:[-3,-13.6],clockkeeper:[-7,-9.5],guide:[-11.5,-6.2],sana:[3.5,9.7],imran:[-1.2,3.7],crossing:[-4,6]};
for(const [n,[x,z]] of Object.entries(spots)) check(`${n} spot free`, !isBlocked(...plane(x,z)));
// 5. boundary + river block
check('east boundary solid', isBlocked(...plane(23.1,6)));
check('Gomti water solid', isBlocked(...plane(0,-16.5)));
check('south boundary solid', isBlocked(...plane(0,16.9)));
// 6. centre-inside a building exits to shallowest side
const r=resolveCollision(...plane(-10.5,12.5));
check('inside shop pushed out', !isBlocked(r.x,r.z));
// 7. swept move: one huge lag-frame jump cannot tunnel through shop
const sw=resolveSweep(...plane(-10.5,8.5),...plane(-10.5,14));
check(`sweep no tunnel (stopped z=${toLocal(sw.x,sw.z)[1].toFixed(2)} < 10.35)`, toLocal(sw.x,sw.z)[1]<10.35);
console.log(`boxes=${boxColliderCount()} pass=${pass} fail=${fail}`);
process.exit(fail?1:0);
