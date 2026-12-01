// SnowcaseApp: owns the scene and runs one frame = shake -> snow sim -> render.
import * as THREE from 'three';
import { createRenderer } from './render/renderer.js';
import { RenderPipeline } from './render/pipeline.js';
import { createCamera, fitCamera } from './scene/camera.js';
import { createEnvironment } from './scene/environment.js';
import { createGlobe } from './scene/globe.js';
import { SnowSim } from './sim/snow-sim.js';
import { ShakeController } from './input/shake-controller.js';
import { bindPointerDrag } from './input/pointer-drag.js';
import { INTERIOR_LAYER } from './config.js';
import { MeshSubject } from './subject/mesh-subject.js';

const BASE_STIR = 0.03;   // the water is never perfectly still

// Surface a subject-loading error on the page (module loads are fire-and-forget).
function banner(msg) {
  console.error(msg);
  let el = document.getElementById('subjErr');
  if (!el) {
    el = document.createElement('div');
    el.id = 'subjErr';
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;max-width:90vw;'
      + 'background:#a30;color:#fff;font:12px/1.4 monospace;padding:8px 10px;border-radius:6px;white-space:pre-wrap';
    document.body.appendChild(el);
  }
  el.textContent = msg;
}

// Free the GPU resources of a swapped-out 3D subject.
function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const m = o.material;
    if (m) (Array.isArray(m) ? m : [m]).forEach((mat) => {
      for (const k in mat) { const v = mat[k]; if (v && v.isTexture) v.dispose(); }
      mat.dispose();
    });
  });
}

export class SnowcaseApp {
  constructor(canvas, { flakes = 128, preset = 'pine' } = {}) {
    this.canvas = canvas;
    this.renderer = createRenderer(canvas);
    this.scene = new THREE.Scene();
    ({ camera: this.camera, controls: this.controls } = createCamera(canvas));
    createEnvironment(this.renderer, this.scene);

    const globe = createGlobe();
    this.globe = globe.group;
    this.subject = globe.subject;
    this.snow = globe.snow;
    this.glass = globe.glass;
    this.scene.add(this.globe);
    this.subject.setPreset(preset);

    this.sim = new SnowSim(this.renderer, flakes);
    this.snow.setCount(flakes);
    this.pipeline = new RenderPipeline(this.renderer, this.scene, this.camera, this.glass);

    this.shake = new ShakeController();
    bindPointerDrag(canvas, this.camera, this.shake);

    this.params = { turbulence: 1.0 };
    this.paused = false;
    this.splat = null;
    this.mesh = null;
    if (new URLSearchParams(location.search).has('spin')) {
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 1.5;
    }
    this.maybeLoadSplat();
    this.maybeLoadMesh();
    this._invQ = new THREE.Quaternion();
    this._forcing = {
      gravityDir: new THREE.Vector3(), frameAccel: new THREE.Vector3(), bulk: new THREE.Vector3(), stir: 0,
    };
  }

  // Opt-in Gaussian-splat subject: ?splat=1 (sample) or ?splat=<url>.
  // Transform knobs for quick visual tuning: ?splatScale=&splatY=&splatRotX=...
  async maybeLoadSplat() {
    const q = new URLSearchParams(location.search);
    if (!q.has('splat')) return;
    const arg = q.get('splat');
    const url = arg && arg !== '1' ? arg : 'assets/samples/nike.splat';
    const num = (k, d) => (q.has(k) ? +q.get(k) : d);
    const { SplatSubject } = await import('./subject/splat-subject.js');
    const splat = new SplatSubject();
    splat.setLayer(INTERIOR_LAYER);
    await splat.load(url, {
      scale: num('splatScale', 0.45),
      y: q.has('splatY') ? +q.get('splatY') : null,
      x: num('splatX', 0),
      z: num('splatZ', 0),
      rotX: num('splatRotX', Math.PI),
      rotY: num('splatRotY', 0),
      rotZ: num('splatRotZ', 0),
      showProxy: q.has('splatProxy'),
    });
    this.subject.group.visible = false;   // hide the flat card
    this.globe.add(splat.group);
    this.splat = splat;
  }

  // Opt-in textured-mesh subject: ?mesh=1 (sample) or ?mesh=<url.glb>.
  // Transform knobs: ?meshSize=&meshY=&meshRotX=...
  maybeLoadMesh() {
    const q = new URLSearchParams(location.search);
    if (!q.has('mesh')) return;
    const arg = q.get('mesh');
    const url = arg && arg !== '1' ? arg : 'assets/samples/DamagedHelmet.glb';
    const num = (k, d) => (q.has(k) ? +q.get(k) : d);
    this.setSubjectMesh(url, {
      size: num('meshSize', 0.85),
      y: q.has('meshY') ? +q.get('meshY') : null,
      x: num('meshX', 0),
      z: num('meshZ', 0),
      rotX: num('meshRotX', 0),
      rotY: num('meshRotY', 0),
      rotZ: num('meshRotZ', 0),
      sink: num('meshSink', 0.14),
    });
  }

  // Swap in a textured .glb/.gltf as the subject, replacing any current 3D
  // subject and hiding the flat image card.
  async setSubjectMesh(url, transform = {}) {
    try {
      this.clearSubject3D();
      const mesh = new MeshSubject();
      mesh.setLayer(INTERIOR_LAYER);
      await mesh.load(url, transform);
      this.subject.group.visible = false;
      this.globe.add(mesh.group);
      this.mesh = mesh;
    } catch (e) { banner('mesh load failed: ' + (e && e.message || e)); }
  }

  // Remove any loaded 3D subject (mesh or splat) and free its resources.
  clearSubject3D() {
    for (const key of ['mesh', 'splat']) {
      const s = this[key];
      if (s) { this.globe.remove(s.group); disposeObject(s.group); this[key] = null; }
    }
  }

  // Back to the flat image card.
  showSubjectCard() {
    this.clearSubject3D();
    this.subject.group.visible = true;
  }

  setParticleSize(size) {
    this.sim.setSize(size);
    this.snow.setCount(size);
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    fitCamera(this.camera, w / h);
    const size = this.pipeline.resize();
    this.snow.setViewport(size.y, this.camera);
  }

  // Shake state is in world space; the sim runs in the (possibly tilted) globe frame.
  stepSim(dt) {
    const f = this._forcing;
    this._invQ.copy(this.globe.quaternion).invert();
    f.gravityDir.set(0, -1, 0).applyQuaternion(this._invQ);
    f.frameAccel.copy(this.shake.containerAccel).negate().applyQuaternion(this._invQ);
    f.bulk.copy(this.shake.bulk).applyQuaternion(this._invQ);
    f.stir = BASE_STIR + this.shake.stir * this.params.turbulence;
    this.sim.setForcing(f);
    this.sim.step(dt);
    this.snow.setPositions(this.sim.positionTexture);
  }

  frame(dt) {
    this.shake.update(dt);
    this.globe.position.copy(this.shake.offset);
    this.globe.rotation.z = this.shake.tilt;
    this.globe.updateMatrixWorld(true);
    this.stepSim(dt);
    this.pipeline.render();
  }
}
