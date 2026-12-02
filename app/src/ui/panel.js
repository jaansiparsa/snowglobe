// Wires the side panel, keyboard and drag-and-drop to the app.
import { motionSupported, enableDeviceMotion } from '../input/device-motion.js';
import { runBenchmark } from '../perf/benchmark.js';
import { renderBenchTable } from './bench-table.js';
import { getKey, setKey, imageToGlb } from '../subject/image-to-3d.js';

const $ = (id) => document.getElementById(id);

// A small curated gallery. The helmet is bundled; the rest stream from the
// Khronos sample-asset repo (CORS-enabled), so the repo stays lean.
const GLTF = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models';
const MODELS = [
  { name: 'Helmet', url: 'assets/samples/DamagedHelmet.glb' },
  { name: 'Duck', url: `${GLTF}/Duck/glTF-Binary/Duck.glb` },
  { name: 'Avocado', url: `${GLTF}/Avocado/glTF-Binary/Avocado.glb` },
  { name: 'Bottle', url: `${GLTF}/WaterBottle/glTF-Binary/WaterBottle.glb` },
  { name: 'Lantern', url: `${GLTF}/Lantern/glTF-Binary/Lantern.glb` },
];

const isModel = (f) => /\.(glb|gltf)$/i.test(f.name);

function bindSubject(app) {
  // Image card presets return to the flat-card subject.
  document.querySelectorAll('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => { app.showSubjectCard(); app.subject.setPreset(b.dataset.preset); }));
  $('file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) { app.showSubjectCard(); app.subject.setFile(f); }
  });

  // 3D model gallery + bring-your-own .glb.
  const host = $('models');
  MODELS.forEach((m) => {
    const b = document.createElement('button');
    b.textContent = m.name;
    b.addEventListener('click', () => app.setSubjectMesh(m.url));
    host.appendChild(b);
  });
  $('glb').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) app.setSubjectMesh(URL.createObjectURL(f));
  });

  bindImageTo3D(app);

  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    const model = files.find(isModel);
    if (model) { app.setSubjectMesh(URL.createObjectURL(model)); return; }
    const img = files.find((f) => f.type.startsWith('image/'));
    if (img) { app.showSubjectCard(); app.subject.setFile(img); }
  });
}

// Photo -> TRELLIS -> .glb -> mesh subject. Shows a key field only when no key
// is remembered, and offers the result as a download so good ones can be
// saved into the gallery.
function bindImageTo3D(app) {
  const keyRow = $('img3dKeyRow'), keyIn = $('img3dKey');
  const status = $('img3dStatus'), save = $('img3dSave'), input = $('img3d');
  keyRow.hidden = !!getKey();
  keyIn.addEventListener('change', () => { setKey(keyIn.value); keyRow.hidden = !!getKey(); });

  let busy = false;
  input.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    input.value = '';
    if (!f || busy) return;
    const key = getKey();
    if (!key) { keyRow.hidden = false; status.textContent = 'Enter the API key first.'; return; }
    busy = true;
    save.hidden = true;
    const t0 = performance.now();
    const tick = setInterval(() => {
      status.textContent = `Building 3D model… ${Math.round((performance.now() - t0) / 1000)}s`;
    }, 1000);
    try {
      const blob = await imageToGlb(f, key);
      const url = URL.createObjectURL(blob);
      await app.setSubjectMesh(url);
      save.href = url;
      save.hidden = false;
      status.textContent = `Done in ${Math.round((performance.now() - t0) / 1000)}s.`;
    } catch (err) {
      status.textContent = `3D generation failed (${err.message}). Showing the photo instead.`;
      app.showSubjectCard();
      app.subject.setFile(f);
    } finally {
      clearInterval(tick);
      busy = false;
    }
  });
}

function bindSnow(app) {
  $('count').value = String(app.sim.size);
  $('count').addEventListener('change', (e) => app.setParticleSize(+e.target.value));
  $('turb').addEventListener('input', (e) => { app.params.turbulence = +e.target.value; });
  $('shake').addEventListener('click', () => app.shake.shake());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); app.shake.shake(); }
  });
}

function bindSpin(app) {
  const btn = $('spin');
  const sync = () => { btn.textContent = app.controls.autoRotate ? 'Spinning' : 'Spin'; };
  btn.addEventListener('click', () => {
    app.controls.autoRotate = !app.controls.autoRotate;
    app.controls.autoRotateSpeed = 1.5;
    sync();
  });
  sync();
}

function bindGlass(app) {
  const u = app.glass.material.uniforms;
  $('iorG').addEventListener('input', (e) => { u.uIorGlass.value = +e.target.value; $('iorGv').textContent = (+e.target.value).toFixed(2); });
  $('iorW').addEventListener('input', (e) => { u.uIorWater.value = +e.target.value; $('iorWv').textContent = (+e.target.value).toFixed(2); });
  $('mode').addEventListener('change', (e) => { u.uMode.value = +e.target.value; });
}

function bindMotion(app) {
  if (!motionSupported()) return;
  const btn = $('motion');
  btn.hidden = false;
  btn.addEventListener('click', async () => {
    const ok = await enableDeviceMotion(app.shake);
    btn.textContent = ok ? 'Phone shake on' : 'Motion blocked';
    btn.disabled = ok;
  });
}

function bindBenchmark(app) {
  $('bench').addEventListener('click', async () => {
    const btn = $('bench');
    btn.disabled = true;
    const results = await runBenchmark(app, undefined, (msg) => { btn.textContent = msg; });
    window.__bench = results;
    renderBenchTable($('benchOut'), results);
    btn.textContent = 'Run benchmark';
    btn.disabled = false;
    $('count').value = String(app.sim.size);
  });
}

function bindPanelToggle() {
  if (matchMedia('(max-width: 600px)').matches) document.body.classList.add('panel-closed');
  $('panelToggle').addEventListener('click', () => document.body.classList.toggle('panel-closed'));
}

// URL hooks used to make the figures in the milestone report.
function applyUrlParams(app) {
  const q = new URLSearchParams(location.search);
  if (q.has('mode')) { app.glass.material.uniforms.uMode.value = +q.get('mode'); $('mode').value = q.get('mode'); }
  if (q.has('n')) { app.setParticleSize(+q.get('n')); $('count').value = q.get('n'); }
  if (q.has('preset')) app.subject.setPreset(q.get('preset'));
  if (q.has('clean')) document.body.classList.add('clean');
}

export function bindPanel(app) {
  bindSubject(app);
  bindSnow(app);
  bindSpin(app);
  bindGlass(app);
  bindMotion(app);
  bindBenchmark(app);
  bindPanelToggle();
  applyUrlParams(app);
}
