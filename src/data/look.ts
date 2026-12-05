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
    /** A spell's word, said as it is cast, rises from Abel in teal and fades. */
    wordSeconds: 1.6,
    wordRise: 0.7, // m
    wordHeight: 2.3, // m above the ground
    wordWidth: 1.9, // m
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
  /** The night camp: moonlight, the banked fire, the lantern and what it lights. */
  night: {
    hemiIntensity: 1.0,
    moonIntensity: 1.1,
    /** The moon stands high in the north-east (scene x east, y up, z south). */
    moonDirection: { x: 0.5, y: 1, z: -0.55 },
    rimIntensity: 0.35,
    exposure: 1.2,
    /** The far world by moonlight: the valley dimmed to this, the cloud sea to this, and extra haze. */
    backdropGround: 0.16,
    backdropCloud: 0.13,
    backdropHaze: 0.2,
    /** The banked fire: a warm point light that flickers. */
    fireIntensity: 7,
    fireDistance: 7,
    fireHeight: 0.45,
    fireFlicker: 0.22,
    /** The lantern's own light on the men and the trees around it, and the glow of its panes. */
    lanternIntensity: 6,
    lanternDistance: 7,
    paneGlow: 2.4,
    /** When the lantern finds Abel it flares, then settles back at this rate per second. */
    flashFade: 1.5,
    /** The lit ground: brightest at the lantern, softer at the edge of its reach. */
    poolCentreOpacity: 0.34,
    poolEdgeOpacity: 0.1,
    poolRimOpacity: 0.7,
    /** Where the light will fall after the men walk: a dashed outline. */
    nextOpacity: 0.85,
    nextDash: 0.28,
    /** The gem's sense of the path ahead of the men. */
    trailOpacity: 0.6,
    /** A canopy over someone, seen from the camera, fades to this. */
    canopyFade: 0.3,
    canopyFadeSpeed: 6,
    /** Getting up from a bedroll. */
    riseSeconds: 1.1,
    /** The moment the lantern finds him. */
    caughtSeconds: 0.7,
    /** The gem's hold on the mage: teal threads from the gem to his head, brighter the longer it can last. */
    threads: 4,
    threadOpacity: 0.8,
    /** Brightness for the turns the hold has left: this floor plus this much a turn, at most 1. On its last turn the threads flicker. */
    threadFloor: 0.35,
    threadPerTurn: 0.22,
    /** How high the threads arc above the straight line between gem and head. */
    threadArc: 0.9, // m
    holdSeconds: 0.7,
    /** The sleep spell: a teal haze drifts to the young soldier, then he sinks down asleep. */
    driftSeconds: 0.8,
    slumpSeconds: 1.3,
    /** Asleep, he has set his lantern down this far to his left, and laid his spear as far to his right. */
    gearSide: 0.75, // m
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
