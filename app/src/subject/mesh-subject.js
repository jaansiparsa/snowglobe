// A textured 3D model (glTF/.glb) dropped into the globe in place of the flat
// card. Unlike the splat path this is ordinary geometry: it writes real depth,
// so the glass ray-march hits it, the snow occludes it with a true silhouette,
// and no proxy or depth hacks are needed. The library and the model load on
// demand, so the normal app pays nothing.
import * as THREE from 'three';
import { floorY } from '../config.js';

export class MeshSubject {
  constructor() {
    this.group = new THREE.Group();     // outer: scale / orient / place
    this.inner = new THREE.Group();     // inner: recentre the raw model
    this.group.add(this.inner);
    this.root = null;
    this.layer = 0;
    this.ready = false;
  }

  async load(url, transform = {}) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(url);
    this.root = gltf.scene;
    this.inner.add(this.root);
    this.fit(transform);
    this.applyLayer();
    this.ready = true;
    return this;
  }

  applyLayer() {
    this.group.traverse((o) => o.layers && o.layers.set(this.layer));
  }

  setLayer(layer) {
    this.layer = layer;
    this.applyLayer();
  }

  // Auto-fit: measure the model's bounds, recentre it, scale its largest
  // dimension to `size` world units, then rest it on the floor. Orientation and
  // fine placement are tunable (captured/authored models vary).
  fit({ size = 0.85, rotX = 0, rotY = 0, rotZ = 0, x = 0, y = null, z = 0, sink = 0.14 } = {}) {
    const box = new THREE.Box3().setFromObject(this.root);
    const dim = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const s = size / Math.max(dim.x, dim.y, dim.z);

    this.inner.position.copy(center).multiplyScalar(-1);
    this.group.scale.setScalar(s);
    this.group.rotation.set(rotX, rotY, rotZ);
    // Rest on the floor, then dip the base into the snow bed by `sink` of its
    // height so it reads as nestled rather than sitting on a disc.
    const h = dim.y * s;
    const rest = floorY(0, 0) + h / 2 - sink * h;
    this.group.position.set(x, y === null ? rest : y, z);
    this.group.updateMatrixWorld(true);
  }
}
