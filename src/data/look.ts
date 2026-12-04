/** Presentation numbers: camera, light and animation timing. Rules never read these. */
export const LOOK = {
  camera: {
    yawDeg: 45,
    pitchDeg: 35.264, // true isometric
    fitMargin: 1.04,
    zoomStart: 1.12,
    zoomMin: 0.8,
    zoomMax: 2.6,
    rotateEaseSeconds: 0.45,
    /** Shift the view down by this share of its height so the tile sits above the voice box. */
    viewLift: -0.04,
  },
  light: {
    hemiIntensity: 1.6,
    sunIntensity: 2.6,
    sunDirection: { x: -0.55, y: 1, z: 0.35 },
    shadowMapSize: 2048,
    exposure: 1.05,
  },
  anim: {
    walkSpeed: 2.4, // m/s
    soldierWalkSpeed: 2.2,
    strikeSeconds: 0.55,
    swingSeconds: 0.6,
    castSeconds: 0.5,
    shoveSpeed: 6, // m/s on screen
    fallSeconds: 0.5,
    pickUpSeconds: 0.6,
    lineBaseSeconds: 2.2,
    lineSecondsPerChar: 0.045,
  },
} as const;
