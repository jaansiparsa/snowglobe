// Two-pass frame:
//   1. interior pass: the solid scene in the water (layer INTERIOR_LAYER) into an
//      HDR colour target (alpha = coverage) plus a depth texture
//   2. snow pass: the flakes (layer SNOW_LAYER) into their own colour target,
//      depth-tested against the interior depth so flakes behind the scene are hidden
//   3. main pass: background, base and the glass dome, whose shader refracts
//      against the interior pass and composites the snow pass on top
import * as THREE from 'three';
import { INTERIOR_LAYER, SNOW_LAYER } from '../config.js';
import { updateGlass } from './glass.js';

export class RenderPipeline {
  constructor(renderer, scene, camera, glass) {
    Object.assign(this, { renderer, scene, camera, glass });
    this.interiorRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.interiorRT.depthTexture = new THREE.DepthTexture(1, 1);
    this.snowRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.snowRT.depthTexture = this.interiorRT.depthTexture;
  }

  resize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.interiorRT.setSize(size.x, size.y);
    this.snowRT.setSize(size.x, size.y);
    this.snowRT.depthTexture = this.interiorRT.depthTexture;
    return size;
  }

  renderInterior() {
    const { renderer, scene, camera } = this;
    camera.layers.set(INTERIOR_LAYER);
    renderer.setRenderTarget(this.interiorRT);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    camera.layers.set(0);
  }

  renderSnow() {
    const { renderer, scene, camera } = this;
    const prevAutoClear = renderer.autoClear;
    camera.layers.set(SNOW_LAYER);
    renderer.autoClear = false;
    renderer.setRenderTarget(this.snowRT);
    renderer.clearColor();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.autoClear = prevAutoClear;
    camera.layers.set(0);
  }

  renderMain() {
    updateGlass(this.glass, this.camera, this.interiorRT, this.snowRT);
    this.renderer.render(this.scene, this.camera);
  }

  render() {
    this.renderInterior();
    this.renderSnow();
    this.renderMain();
  }
}
