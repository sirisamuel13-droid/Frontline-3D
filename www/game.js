import * as THREE from 'three';

// FRONTLINE 3D — mobile-first FPS prototype. All scenery is generated locally.
const mount = document.querySelector('#game');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, .1, 220);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
mount.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdce9ee, 0x343b2d, 1.8));
const sun = new THREE.DirectionalLight(0xffe6bd, 2.25);
sun.position.set(-25, 38, 18); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -38; sun.shadow.camera.right = 38;
sun.shadow.camera.top = 38; sun.shadow.camera.bottom = -38; scene.add(sun);

const cameraRig = new THREE.Group(); camera.add(cameraRig); scene.add(camera);
const mat = (c, r = .9, metalness = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness });
const materials = {
  dirt: mat(0x756b50), sand: mat(0xb39a69), grass: mat(0x526448), concrete: mat(0x77796e),
  wall: mat(0x77786b), dark: mat(0x171d1c, .5, .45), metal: mat(0x343d3a, .42, .65),
  wood: mat(0x57452e), foliage: mat(0x344c35), foliage2: mat(0x536443), uniform: mat(0x4a5942),
  skin: mat(0x98745a), helmet: mat(0x303b2e), boot: mat(0x202521), red: mat(0x9a4935)
};
const enemies = [], worldObjects = [], raycaster = new THREE.Raycaster();
let health = 100, ammo = 30, reserve = 180, score = 0, wave = 1, active = false;
let reloading = false, lastShot = 0, yaw = 0, pitch = 0, drag = null, mapName = 'OUTPOST';
let joy = { x: 0, y: 0 }, audioCtx = null, lastHurt = 0;
const keys = {};
const ui = {
  health: document.querySelector('#health b'), ammo: document.querySelector('#ammo'), score: document.querySelector('#score'),
  wave: document.querySelector('#wave'), notice: document.querySelector('#notice'), mission: document.querySelector('#mission')
};

function addMesh(geo, material, x, y, z, parent = scene, cast = true, receive = true) {
  const mesh = new THREE.Mesh(geo, material); mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = receive;
  parent.add(mesh); worldObjects.push(mesh); return mesh;
}
function box(x, y, z, sx, sy, sz, material) { return addMesh(new THREE.BoxGeometry(sx, sy, sz), material, x, y, z); }
function tree(x, z, pine = true) {
  addMesh(new THREE.CylinderGeometry(.13, .22, 2.2, 7), materials.wood, x, 1.1, z);
  if (pine) { const crown = addMesh(new THREE.ConeGeometry(1.25, 4, 7), materials.foliage, x, 3.5, z); crown.rotation.y = Math.random() * 2; }
  else { addMesh(new THREE.IcosahedronGeometry(1.45, 1), materials.foliage2, x, 3, z); }
}
function crate(x, z, size = 1.5) {
  box(x, size * .5, z, size, size, size, materials.wood);
  for (let i = -1; i <= 1; i++) box(x + i * size * .28, size * .5, z - size * .505, .08, size, .04, materials.dark);
}
function building(x, z, w, d, h, color = materials.concrete) {
  box(x, h / 2, z, w, h, d, color);
  box(x, h + .12, z, w + .45, .24, d + .45, materials.dark);
  // doorway and dark windows on the front face
  box(x, 1.05, z + d / 2 + .012, 1.15, 2.1, .035, materials.dark);
  for (const sx of [-1, 1]) box(x + sx * w * .28, h * .55, z + d / 2 + .02, .75, .55, .04, materials.dark);
}
function clearWorld() {
  for (const e of enemies) scene.remove(e.group);
  enemies.length = 0;
  for (const o of worldObjects) { if (o.parent) o.parent.remove(o); }
  worldObjects.length = 0;
}
function buildMap(name) {
  clearWorld(); mapName = name;
  const groundMat = name === 'DESERT' ? materials.sand : name === 'FOREST' ? materials.grass : materials.dirt;
  scene.background = new THREE.Color(name === 'DESERT' ? 0xc3b18a : name === 'FOREST' ? 0x8caa9b : 0x9ca99a);
  scene.fog = new THREE.Fog(scene.background, 35, 145);
  addMesh(new THREE.PlaneGeometry(190, 190), groundMat, 0, 0, 0).rotation.x = -Math.PI / 2;
  const grid = new THREE.GridHelper(180, 45, 0x89917b, 0x89917b); grid.position.y = .015; grid.material.transparent = true; grid.material.opacity = .10; scene.add(grid); worldObjects.push(grid);
  if (name === 'OUTPOST') {
    box(0, 1, -24, 50, 2, 1.1, materials.wall); box(-25, 1, 0, 1.1, 2, 48, materials.wall); box(25, 1, 0, 1.1, 2, 48, materials.wall);
    building(-10, -13, 8, 7, 5); building(11, -9, 7, 8, 4.2); crate(-3, 1, 2); crate(14, 8, 1.8);
    for (let i = 0; i < 18; i++) tree((i % 6) * 12 - 30, Math.floor(i / 6) * -13 - 27, true);
    for (let i = 0; i < 7; i++) crate(-18 + i * 5.8, 15 + (i % 2) * 2, 1.3);
  } else if (name === 'DESERT') {
    building(-13, -17, 10, 8, 4.5, materials.sand); building(14, -12, 8, 9, 5, materials.sand);
    for (let i = 0; i < 22; i++) { const x = (Math.random() - .5) * 66, z = (Math.random() - .5) * 66; if (Math.hypot(x, z - 8) > 10) crate(x, z, .9 + Math.random() * 1.3); }
    for (let i = 0; i < 13; i++) { const x = (Math.random() - .5) * 76, z = (Math.random() - .5) * 76; tree(x, z, false); }
  } else {
    building(-16, -18, 8, 8, 4); building(15, -20, 9, 7, 4.5);
    for (let i = 0; i < 34; i++) { const x = (Math.random() - .5) * 76, z = (Math.random() - .5) * 76; if (Math.hypot(x, z - 8) > 9) tree(x, z, i % 3 !== 0); }
    for (let i = 0; i < 10; i++) crate(-20 + i * 4.4, 13 + (i % 2) * 2, 1.1);
  }
  // Distant perimeter rocks and barriers provide silhouettes and cover.
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2, x = Math.cos(a) * 39, z = Math.sin(a) * 39;
    const rock = addMesh(new THREE.DodecahedronGeometry(1.4 + Math.random() * 1.5, 0), mat(name === 'DESERT' ? 0x897957 : 0x555d50), x, .8, z);
    rock.scale.y = .65;
  }
}

// First-person rifle: receiver, barrel, handguard, magazine, stock and iron sight.
const gun = new THREE.Group(); cameraRig.add(gun); gun.position.set(.34, -.31, -.62);
const gunMetal = mat(0x252d2b, .38, .72), gunBlack = mat(0x101514, .5, .3), gripMat = mat(0x514735);
function gunPart(geo, material, x, y, z, rz = 0) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.rotation.z = rz; gun.add(m); return m; }
gunPart(new THREE.BoxGeometry(.17, .18, .48), gunMetal, 0, 0, 0);
gunPart(new THREE.CylinderGeometry(.035, .035, .66, 10), gunBlack, 0, .015, -.48).rotation.x = Math.PI / 2;
gunPart(new THREE.BoxGeometry(.14, .12, .29), gripMat, 0, -.14, .2, -.15);
gunPart(new THREE.BoxGeometry(.13, .18, .17), gunBlack, 0, -.16, -.03);
gunPart(new THREE.BoxGeometry(.055, .055, .15), gunBlack, 0, .12, -.12);
gunPart(new THREE.BoxGeometry(.22, .1, .2), gunMetal, 0, -.02, -.35);

function soldier(x, z, type = 'rifle') {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const uniform = type === 'heavy' ? mat(0x343c35) : type === 'scout' ? mat(0x59644a) : materials.uniform;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(type === 'heavy' ? .78 : .62, .85, .36), uniform); torso.position.y = 1.15; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.22, 12, 10), materials.skin); head.position.y = 1.75; g.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(.25, 12, 8), materials.helmet); helmet.scale.y = .48; helmet.position.y = 1.91; g.add(helmet);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(.2, .65, .23), uniform); leg.position.set(s * .17, .42, 0); g.add(leg);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(.18, .65, .2), uniform); arm.position.set(s * .39, 1.22, -.02); arm.rotation.z = s * .15; g.add(arm);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(.22, .15, .34), materials.boot); boot.position.set(s * .17, .08, -.05); g.add(boot);
  }
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(.09, .09, .72), gunBlack); rifle.position.set(.35, 1.18, -.35); g.add(rifle);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.enemyGroup = g; } }); scene.add(g);
  enemies.push({ group: g, hp: type === 'heavy' ? 5 : type === 'scout' ? 1 : 2, speed: type === 'scout' ? 1.05 : type === 'heavy' ? .48 : .68, fireAt: performance.now() + 1300 + Math.random() * 1800, type });
}
function spawnWave() {
  const count = Math.min(3 + wave * 2, 14);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = 17 + Math.random() * 12;
    const type = wave > 2 && i % 5 === 0 ? 'heavy' : wave > 1 && i % 3 === 0 ? 'scout' : 'rifle';
    soldier(Math.cos(a) * r, Math.sin(a) * r - 2, type);
  }
  ui.wave.textContent = wave;
}
function showMessage(t) { ui.notice.textContent = t; clearTimeout(showMessage.timer); showMessage.timer = setTimeout(() => { ui.notice.textContent = ''; }, 1700); }
function sound(kind) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    if (kind === 'shot') { osc.type = 'sawtooth'; osc.frequency.setValueAtTime(115, now); osc.frequency.exponentialRampToValueAtTime(42, now + .11); gain.gain.setValueAtTime(.12, now); gain.gain.exponentialRampToValueAtTime(.001, now + .13); osc.start(); osc.stop(now + .14); }
    else if (kind === 'hit') { osc.type = 'triangle'; osc.frequency.setValueAtTime(520, now); osc.frequency.exponentialRampToValueAtTime(180, now + .12); gain.gain.setValueAtTime(.07, now); gain.gain.exponentialRampToValueAtTime(.001, now + .13); osc.start(); osc.stop(now + .14); }
    else { osc.type = 'sine'; osc.frequency.setValueAtTime(260, now); gain.gain.setValueAtTime(.05, now); gain.gain.exponentialRampToValueAtTime(.001, now + .2); osc.start(); osc.stop(now + .21); }
  } catch (_) { /* Audio is optional on devices that block it. */ }
}
function shoot() {
  if (!active || reloading) return;
  const now = performance.now(); if (now - lastShot < 165) return; lastShot = now;
  if (ammo <= 0) { showMessage('MAGAZINE EMPTY — RELOAD'); return; }
  ammo--; ui.ammo.textContent = ammo; sound('shot');
  gun.position.z = -.53; gun.rotation.x = -.035; setTimeout(() => { gun.position.z = -.62; gun.rotation.x = 0; }, 75);
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const targets = []; enemies.forEach(e => e.group.traverse(o => { if (o.isMesh) targets.push(o); }));
  const hit = raycaster.intersectObjects(targets, false)[0];
  if (hit) {
    const enemy = enemies.find(e => e.group === hit.object.userData.enemyGroup);
    if (enemy) {
      enemy.hp--; sound('hit');
      if (enemy.hp <= 0) {
        scene.remove(enemy.group); enemies.splice(enemies.indexOf(enemy), 1); score++; ui.score.textContent = score;
        if (enemies.length === 0) { wave++; showMessage('AREA SECURED — NEXT WAVE'); setTimeout(() => { if (active) spawnWave(); }, 1400); }
      }
    }
  }
}
function reload() {
  if (!active || reloading || ammo === 30 || reserve <= 0) return;
  reloading = true; showMessage('RELOADING'); sound('reload');
  setTimeout(() => { const n = Math.min(30 - ammo, reserve); ammo += n; reserve -= n; ui.ammo.textContent = ammo; document.querySelector('.ammo small').textContent = '/ ' + reserve; reloading = false; }, 1350);
}
function hurt() {
  const now = performance.now(); if (now - lastHurt < 700) return; lastHurt = now;
  health = Math.max(0, health - 8); ui.health.textContent = health;
  if (health === 0) { active = false; document.querySelector('#finalScore').textContent = 'Eliminations: ' + score + ' · Wave: ' + wave; document.querySelector('#gameover').classList.remove('hidden'); }
}
function start() {
  health = 100; ammo = 30; reserve = 180; score = 0; wave = 1; reloading = false;
  ui.health.textContent = '100'; ui.ammo.textContent = '30'; ui.score.textContent = '0'; document.querySelector('.ammo small').textContent = '/ 180';
  buildMap(document.querySelector('#mapChoice')?.value || 'OUTPOST');
  camera.position.set(0, 1.7, 9); yaw = 0; pitch = 0; active = true;
  ui.mission.textContent = 'MISSION 0' + (mapName === 'OUTPOST' ? '1' : mapName === 'DESERT' ? '2' : '3') + ' · ' + mapName;
  document.querySelector('#menu').classList.add('hidden'); document.querySelector('#gameover').classList.add('hidden');
  spawnWave(); showMessage('OBJECTIVE: ELIMINATE HOSTILE FORCES');
}
document.querySelector('#start').addEventListener('click', start);
document.querySelector('#restart').addEventListener('click', start);
document.querySelector('#fire').addEventListener('pointerdown', e => { e.preventDefault(); shoot(); });
document.querySelector('#reload').addEventListener('pointerdown', e => { e.preventDefault(); reload(); });
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyR') reload(); });
addEventListener('keyup', e => { keys[e.code] = false; });
renderer.domElement.addEventListener('click', () => { if (active && matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock?.(); });
addEventListener('mousemove', e => { if (document.pointerLockElement === renderer.domElement) { yaw -= e.movementX * .002; pitch = THREE.MathUtils.clamp(pitch - e.movementY * .002, -1.2, 1.2); } });
renderer.domElement.addEventListener('pointerdown', e => { if (matchMedia('(pointer:coarse)').matches && active && e.clientX > innerWidth * .32) drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
renderer.domElement.addEventListener('pointermove', e => { if (drag && e.pointerId === drag.id) { yaw -= (e.clientX - drag.x) * .006; pitch = THREE.MathUtils.clamp(pitch - (e.clientY - drag.y) * .006, -1.2, 1.2); drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; } });
renderer.domElement.addEventListener('pointerup', () => drag = null);
const area = document.querySelector('#stickArea'), stick = document.querySelector('#stick'); let stickId = null;
area.addEventListener('pointerdown', e => { stickId = e.pointerId; area.setPointerCapture(stickId); moveStick(e); });
area.addEventListener('pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
function moveStick(e) { const r = area.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), len = Math.min(38, Math.hypot(dx, dy)), a = Math.atan2(dy, dx); joy.x = Math.cos(a) * len / 38; joy.y = Math.sin(a) * len / 38; stick.style.transform = `translate(${joy.x * 38}px,${joy.y * 38}px)`; }
function resetStick() { stickId = null; joy = { x: 0, y: 0 }; stick.style.transform = ''; }
area.addEventListener('pointerup', resetStick); area.addEventListener('pointercancel', resetStick);

const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop); const dt = Math.min(clock.getDelta(), .04);
  if (active) {
    camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, yaw, 0);
    const forward = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
    const side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    const speed = 5.2 * dt;
    camera.position.x += (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * speed;
    camera.position.z += (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * speed;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -43, 43); camera.position.z = THREE.MathUtils.clamp(camera.position.z, -43, 43);
    const now = performance.now();
    for (const e of enemies) {
      const p = e.group.position, dx = camera.position.x - p.x, dz = camera.position.z - p.z, d = Math.hypot(dx, dz);
      if (d > 4.2) { p.x += dx / d * dt * e.speed; p.z += dz / d * dt * e.speed; e.group.rotation.y = Math.atan2(dx, dz); }
      else if (now > e.fireAt) { hurt(); e.fireAt = now + 1550 + Math.random() * 1100; }
    }
    if (keys.Space) shoot();
  }
  renderer.render(scene, camera);
}
loop();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); });
