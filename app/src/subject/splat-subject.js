// A captured 3D object represented as Gaussian splats, dropped into the globe
// in place of the flat image card. The heavy library and the splat file are
// loaded on demand, so the normal app pays nothing for this path.
//
// Rendered into the interior pass (INTERIOR_LAYER) like the card, so the glass
// refracts it and Beer-Lambert tints it. Occlusion against the snow and the
// glass ray-march need an opaque depth, which the splat blend does not write;
// that is the next step, so for now the cloud is verifiable through the
// "Interior buffer" view (mode 2).
//
// Captured scenes arrive in an arbitrary frame and are not centred on the
// origin, so the cloud is first recentred (an inner offset), then the outer
// group rotates / scales / positions it to sit on the floor inside the globe.
import * as THREE from 'three';
import { floorY } from '../config.js';

export class SplatSubject {
  constructor() {
    this.group = new THREE.Group();     // outer: rotate / scale / place
    this.inner = new THREE.Group();     // inner: recentre the raw cloud
    this.group.add(this.inner);
    this.viewer = null;
    this.layer = 0;
    this.ready = false;
  }

  async load(url, transform = {}) {
    const GS = await import('@mkkellogg/gaussian-splats-3d');
    // CPU sort on a worker without shared memory: works under a plain static
    // server (no cross-origin-isolation headers required).
    this.viewer = new GS.DropInViewer({
      gpuAcceleratedSort: false,
      sharedMemoryForWorkers: false,
    });
    await this.viewer.addSplatScene(url, {
      splatAlphaRemovalThreshold: 5,
      showLoadingUI: false,
      progressiveLoad: false,
    });
    this.inner.add(this.viewer);
    // The splat blend must not be culled by the proxy depth below, and it
    // writes no useful depth of its own.
    this.viewer.traverse((o) => {
      if (o.material) { o.material.depthTest = false; o.material.depthWrite = false; }
    });
    this.buildProxy(transform);
    this.setTransform(transform);
    this.applyLayer();
    this.ready = true;
    return this;
  }

  // An invisible shape matching the cloud's bounds, written into the interior
  // depth buffer only. It gives the glass ray-march a surface to lock onto and
  // the snow something to be occluded by, since the splats themselves have no
  // opaque depth. A coarse box for now (over-occludes slightly); a true
  // alpha-threshold silhouette is the later refinement.
  buildProxy({ cx = 0.23, cy = 1.75, cz = 1.08, bx = 3.02, by = 1.6, bz = 1.11, showProxy = false } = {}) {
    const geo = new THREE.BoxGeometry(bx, by, bz);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x44ff88,
      colorWrite: showProxy,           // depth-only unless debugging
      transparent: showProxy,
      opacity: showProxy ? 0.25 : 1,
      depthWrite: true,
      depthTest: true,
    });
    this.proxy = new THREE.Mesh(geo, mat);
    this.proxy.position.set(cx, cy, cz);
    this.proxy.renderOrder = -1;        // write depth before the splat draws
    this.inner.add(this.proxy);
  }

  // Every renderable needs its own layer bit; setting it on the group alone
  // does not reach the splat mesh the library created.
  applyLayer() {
    this.group.traverse((o) => o.layers && o.layers.set(this.layer));
  }

  setLayer(layer) {
    this.layer = layer;
    this.applyLayer();
  }

  // Centre (cx,cy,cz = the cloud's native centre), then orient / scale / place.
  // Defaults are tuned for the nike.splat sample; all overridable from the URL.
  setTransform({
    scale = 0.45, rotX = Math.PI, rotY = 0, rotZ = 0,
    x = 0, y = null, z = 0,
    cx = 0.23, cy = 1.75, cz = 1.08,
  } = {}) {
    this.inner.position.set(-cx, -cy, -cz);
    this.group.scale.setScalar(scale);
    this.group.rotation.set(rotX, rotY, rotZ);
    this.group.position.set(x, y === null ? floorY(0, 0) + 0.12 : y, z);
    this.group.updateMatrixWorld(true);
  }
}
