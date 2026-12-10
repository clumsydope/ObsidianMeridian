import * as THREE from 'three';
import {
  isSevenBallFaceDown,
  isSevenBallPatternAligned,
  mapCameraRelativeDirection,
} from './level-one-engine';

describe('isSevenBallFaceDown', () => {
  it('only accepts a die orientation with the initial top face pointing down', () => {
    const upright = new THREE.Quaternion();
    const upsideDown = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      Math.PI,
    );
    const onItsSide = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      Math.PI / 2,
    );

    expect(isSevenBallFaceDown(upright)).toBe(false);
    expect(isSevenBallFaceDown(upsideDown)).toBe(true);
    expect(isSevenBallFaceDown(onItsSide)).toBe(false);
  });
});

describe('mapCameraRelativeDirection', () => {
  it('keeps the original WASD compass mapping at the default camera angle', () => {
    expect(mapCameraRelativeDirection('north', 0)).toBe('north');
    expect(mapCameraRelativeDirection('east', 0)).toBe('east');
    expect(mapCameraRelativeDirection('south', 0)).toBe('south');
    expect(mapCameraRelativeDirection('west', 0)).toBe('west');
  });

  it('rotates WASD movement with the camera', () => {
    expect(mapCameraRelativeDirection('north', Math.PI / 2)).toBe('west');
    expect(mapCameraRelativeDirection('east', Math.PI / 2)).toBe('north');
    expect(mapCameraRelativeDirection('south', Math.PI / 2)).toBe('east');
    expect(mapCameraRelativeDirection('west', Math.PI / 2)).toBe('south');
  });
});

describe('isSevenBallPatternAligned', () => {
  it('matches the die pattern to each goal tile direction', () => {
    const northAndDown = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      Math.PI,
    );
    const eastAndDown = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2)
      .multiply(northAndDown);
    const rotatedAndDown = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      Math.PI,
    );

    expect(isSevenBallFaceDown(northAndDown)).toBe(true);
    expect(isSevenBallPatternAligned(northAndDown)).toBe(true);
    expect(isSevenBallPatternAligned(northAndDown, 'east')).toBe(false);
    expect(isSevenBallFaceDown(eastAndDown)).toBe(true);
    expect(isSevenBallPatternAligned(eastAndDown, 'east')).toBe(true);
    expect(isSevenBallFaceDown(rotatedAndDown)).toBe(true);
    expect(isSevenBallPatternAligned(rotatedAndDown)).toBe(false);
  });
});
