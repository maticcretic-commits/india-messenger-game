import * as THREE from 'three';
import type { Player } from './player';

const _head = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _up = new THREE.Vector3();
const _newPos = new THREE.Vector3();
const _axis = new THREE.Vector3();

/**
 * Third-person follow camera for the TINY PLANET.
 *
 * 27 Dec 2026 fix: the camera used to sit behind the player's FACING, so
 * pushing the stick sideways turned the person and the camera chased her —
 * constant rotation, "everything is difficult" on phone. Now the camera
 * has its OWN heading (camFwd) that only changes when the player drags
 * the right side of the screen (applyDrag) or taps reset (resetBehind).
 * Walking never rotates the camera. Movement stays camera-relative.
 */
export class FollowCamera {
  private pitch = 0.18; // low calm horizon, Messenger-style // drag-adjustable, clamped below
  private readonly dist = 9.2;
  private readonly height = 1.7;
  private dolly = 1;
  private dollyTarget = 1;
  private readonly pos = new THREE.Vector3();
  private readonly smoothTarget = new THREE.Vector3();
  private readonly prevSmooth = new THREE.Vector3();
  /** Camera heading in world space (tangent to the planet). */
  private readonly camFwd = new THREE.Vector3(1, 0, 0);
  private camInit = false;
  private initialized = false;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** Ceremony/postcard framing: 1 = normal, <1 close-up, >1 pull-away. */
  setDolly(mult: number): void {
    this.dollyTarget = THREE.MathUtils.clamp(mult, 0.45, 2.2);
  }

  /** Player dragged the right side: yaw around local up, pitch up/down. */
  applyDrag(yaw: number, pitch: number): void {
    if (!this.camInit) return;
    if (yaw !== 0) {
      // rotate heading around the planet normal at the player
      _axis.copy(this.smoothTarget).normalize();
      if (_axis.lengthSq() < 1e-6) _axis.set(0, 1, 0);
      this.camFwd.applyAxisAngle(_axis, yaw);
    }
    if (pitch !== 0) {
      this.pitch = THREE.MathUtils.clamp(this.pitch + pitch, 0.1, 0.9);
    }
  }

  /** Reset button: put the camera back behind the player, once. */
  resetBehind(player: Player): void {
    player.facingDir(this.camFwd);
    player.up(_up);
    this.camFwd.addScaledVector(_up, -this.camFwd.dot(_up));
    if (this.camFwd.lengthSq() < 1e-6) this.camFwd.set(1, 0, 0);
    this.camFwd.normalize();
    this.pitch = 0.18;
    this.camInit = true;
  }

  update(dt: number, player: Player, _reducedMotion: boolean): void {
    player.headAnchor(_head);
    player.up(_up);

    if (!this.initialized) {
      this.pos.copy(_head);
      this.smoothTarget.copy(_head);
      this.prevSmooth.copy(_head);
      this.initialized = true;
    }
    if (!this.camInit) this.resetBehind(player);

    // Keep the heading tangent as the player walks over the planet curve.
    // This is parallel transport, NOT auto-rotate: heading relative to the
    // ground under the player stays exactly where the player left it.
    this.camFwd.addScaledVector(_up, -this.camFwd.dot(_up));
    if (this.camFwd.lengthSq() < 1e-6) {
      player.facingDir(this.camFwd);
      this.camFwd.addScaledVector(_up, -this.camFwd.dot(_up));
    }
    this.camFwd.normalize();

    // smooth the follow target, then carry the camera by its translation
    this.smoothTarget.lerp(_head, 1 - Math.exp(-6 * dt));
    _delta.copy(this.smoothTarget).sub(this.prevSmooth);
    this.prevSmooth.copy(this.smoothTarget);
    this.pos.add(_delta);

    // orbit offset: behind the CAMERA heading + above (normal)
    this.dolly += (this.dollyTarget - this.dolly) * (1 - Math.exp(-3 * dt));
    const dist = this.dist * this.dolly;
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    _desired
      .copy(this.smoothTarget)
      .addScaledVector(this.camFwd, -dist * cp)
      .addScaledVector(_up, this.height + dist * sp);
    // gentler than before (was 9): no snapping, no spin feeling
    _newPos.copy(this.pos).lerp(_desired, 1 - Math.exp(-5.5 * dt));

    const camR = _newPos.length();
    const minR = 40 + 0.6; // PLANET_RADIUS + margin
    if (camR < minR) _newPos.setLength(minR);
    this.pos.copy(_newPos);

    this.camera.position.copy(this.pos);
    this.camera.up.copy(_up); // planet normal exactly — lerping to world Y tilts horizon
    _desired.copy(this.smoothTarget).addScaledVector(this.camFwd,1.35).addScaledVector(_up,0.15); this.camera.lookAt(_desired);
  }
}
