/** Presentation numbers: camera, light and animation timing. Rules never read these. */
export const LOOK = {
  camera: {
    yawDeg: 45,
    pitchDeg: 35.264, // true isometric
    fitMargin: 1.04,
    zoomStart: 1.12,
    zoomMin: 0.8,
    zoomMax: 2.6,
    /** Zoom factor per mouse-wheel notch. */
    zoomStep: 1.07,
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
    /** The sergeant's charge and the young soldier's flight. */
    runSpeed: 4.4, // m/s
    /** Leg-cycle speed of a walk and of a run (radians per second of the cycle). */
    walkCycle: 9,
    runCycle: 14,
    /** A man who runs away fades out over his last metres before the tile edge. */
    fleeFadeMetres: 1.4,
    strikeSeconds: 0.55,
    swingSeconds: 0.6,
    castSeconds: 0.5,
    shoveSpeed: 6, // m/s on screen
    fallSeconds: 0.5,
    pickUpSeconds: 0.6,
    lineBaseSeconds: 2.2,
    lineSecondsPerChar: 0.045,
    /** How long the cost of a drain stays beside the strength percentage. */
    drainShowSeconds: 1.8,
  },
  backdrop: {
    /** Aerial haze: anything farther from the camera than fogNear fades toward the haze colour by fogFar. The tile ends at about 70. */
    fogNear: 74,
    fogFar: 150,
    valleyY: -30,
    valleyRadius: 95,
    valleyCell: 3,
    valleyHills: 4,
    valleyHaze: 0.3,
    /** The valley river runs this way from under the falls (scene x, z). */
    riverDir: { x: -1, z: -1 },
    riverHalfWidth: 0.9,
    forestThreshold: -0.15,
    forestInner: 20,
    forestOuter: 80,
    trees: 9000,
    /** Tree radius range: far smaller than the tile's trees, so the forest reads as far below. */
    treeSize: [0.22, 0.42],
    treeHaze: 0.22,
    clouds: 80,
    /** Cloud cluster size range. */
    cloudSize: [1.0, 2.3],
    cloudRadius: 50,
    cloudHaze: 0.14,
    cloudDrift: 0.012, // rad/s
    fallTop: -0.18,
    fallBottom: -7.5,
    fallBulge: 0.9,
    fallSpeed: 0.9, // texture lengths per second
  },
  hud: {
    /** Gap under the force slider panel when it sits at the bottom (matches .cast in styles.css). */
    castBottom: 26, // px
  },
  render: {
    /** Sharpest pixel ratio drawn. */
    maxPixelRatio: 2,
    /** Most device pixels drawn per frame: large high-density screens draw a little softer instead of straining the GPU. */
    pixelBudget: 4_200_000,
    /** Longest wait for shaders to compile in the background before drawing anyway. */
    compileWaitSeconds: 4,
    /** How long a lost 3D view may take to come back before the page offers a reload. */
    lostGraceSeconds: 2.5,
  },
} as const;
