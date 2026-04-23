/**
 * MarbleRaceGame — Downhill marble racing with Three.js.
 * Features:
 *  - Full-screen gradient start screen (JSX overlay)
 *  - Single deformed PlaneGeometry track with sin-wave hills
 *  - Raycaster-based surface adhesion for player + AI
 *  - 4 AI opponents, track-locked obstacles (spinners, bumpers, gates), 5 cyan boost pads
 *  - attachToTrack() snaps obstacles flush to the hilly terrain surface
 *  - Spinning pivot obstacles (bars), cylinder bumpers, gate pairs
 *  - Marble-marble collision knockback
 *  - Live rank HUD, finish line at -630
 *  - Touch/swipe mobile controls
 *  - Marble roll animation
 *  - 3-2-1-GO! countdown
 *  - Speedometer HUD (bottom-right)
 *  - Particle burst on boost pad hit
 *  - Checkered finish line mesh
 *  - Marble trail effect
 *  - [NEW] Player boost meter (SPACE/SHIFT), speed pickups, shield pickups,
 *    AI strategic boost, finish line slow-motion + camera zoom
 */
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// ── CONSTANTS ────────────────────────────────────────────────────────────────
const FINISH_Z = -630;
const AI_COUNT = 4;
const ACCELERATION = 0.05;
const FRICTION = 0.92;
const WALL_LIMIT = 9; // trackWidth/2 - 1 = 20/2 - 1
const MARBLE_RADIUS = 1;
const MAX_SPEED = 0.8; // ~30-sec race
const BOOST_MAX_SPEED = 1.0; // max speed while boosting

function getOrdinal(n: number): string {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}

interface MarbleState {
  mesh: THREE.Mesh;
  velocity: { x: number; z: number };
}

// Particle state for boost bursts
interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number; // 0-1, counts down to 0
  mat: THREE.MeshStandardMaterial;
}

// Trail sphere
interface TrailSphere {
  mesh: THREE.Mesh;
  life: number; // frames remaining
  mat: THREE.MeshStandardMaterial;
}

export default function MarbleRaceGame() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [gameStarted, setGameStarted] = useState(false);
  const [playerRank, setPlayerRank] = useState(1);
  const [finished, setFinished] = useState(false);
  const [finalRank, setFinalRank] = useState(1);
  const [finalTime, setFinalTime] = useState(0);

  // Countdown state: null = not started, 3/2/1 = counting, 0 = "GO!", -1 = done
  const [countdown, setCountdown] = useState<number | null>(null);
  const [speedDisplay, setSpeedDisplay] = useState(0);

  // Refs so the game loop can read the latest values without re-mounting
  const gameStartedRef = useRef(false);
  const finishedRef = useRef(false);
  const playerRankRef = useRef(1);
  const raceStartTimeRef = useRef(0);

  // Particle + trail ref arrays (mutated inside game loop)
  const particlesRef = useRef<Particle[]>([]);
  const trailsRef = useRef<TrailSphere[]>([]);
  const frameCountRef = useRef(0);

  // Speed for HUD — write from loop, read as state via throttled setter
  const speedDisplayRef = useRef(0);

  // Callback refs for actions triggered from JSX
  const startGameFnRef = useRef<(() => void) | null>(null);
  // Scene ref so particles/trails can add to scene from helpers
  const sceneRef = useRef<THREE.Scene | null>(null);

  // Throttle speed state updates to every 6 frames
  const speedFrameRef = useRef(0);

  // --- NEW FEATURES ---
  // Player boost meter (0–100)
  const boostRef = useRef(100);
  const isBoostingRef = useRef(false);
  const [boostDisplay, setBoostDisplay] = useState(100);
  const boostFrameRef = useRef(0);

  // Shield state
  const shieldActiveRef = useRef(false);
  const [shieldActive, setShieldActive] = useState(false);

  // Finish line slow-motion
  const slowMotionRef = useRef(1.0);
  const finishFlashRef = useRef(false);
  const [showFinishFlash, setShowFinishFlash] = useState(false);
  const [finishFlashRank, setFinishFlashRank] = useState(1);
  // Track post-finish frames for 2-second slow-mo window (at ~60fps = 120 frames)
  const postFinishFramesRef = useRef(0);
  // Camera FOV lerp target
  const cameraFovRef = useRef(75);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // ── SCENE ──────────────────────────────────────────────────────────────────
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(0x87ceeb);

    // ── CAMERA ─────────────────────────────────────────────────────────────────
    const camera = new THREE.PerspectiveCamera(
      75,
      container.clientWidth / container.clientHeight,
      0.1,
      5000,
    );
    camera.position.set(0, 6, 10);

    // ── RENDERER ───────────────────────────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    // ── LIGHTING ───────────────────────────────────────────────────────────────
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.6));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);

    // ── TRACK — Parabolic bowl with sinusoidal hills ──────────────────────────
    const trackWidth = 20;
    const trackLength = 1200;
    const segmentsZ = 300;
    const segmentsX = 40;

    const geo = new THREE.PlaneGeometry(
      trackWidth,
      trackLength,
      segmentsX,
      segmentsZ,
    );

    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      // 🎢 HILLS
      const hill = Math.sin(z * 0.02) * 3 + Math.sin(z * 0.006) * 6;

      // 🛷 SIDE CURVE — parabola, higher at edges
      const curve = x * x * 0.08;

      pos.setY(i, hill + curve);
    }

    // Step A: mark position buffer dirty
    pos.needsUpdate = true;
    // Step B: recompute normals after vertex displacement
    geo.computeVertexNormals();
    // Step C: bounding box MUST be computed AFTER vertex displacement —
    //   the default box is the flat plane; without this Three.js frustum-culls
    //   the mesh as soon as the deformed vertices leave the original flat bounds.
    geo.computeBoundingBox();
    // Step D: bounding sphere MUST also be updated — Three.js frustum culling
    //   checks the sphere first; a stale flat-plane sphere causes the mesh to
    //   disappear at distance even with frustumCulled=false as a fallback.
    geo.computeBoundingSphere();

    // Step E: create mesh — DoubleSide so hills are lit from both faces
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0xffcc00,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    trackMat.needsUpdate = true;
    const track = new THREE.Mesh(geo, trackMat);

    // Step F: add to scene before updating world matrix
    scene.add(track);
    // Step G: disable frustum culling — belt-and-suspenders guarantee the mesh
    //   is never culled regardless of bounding volume accuracy.
    track.frustumCulled = false;
    // Step H: force world matrix update NOW so raycasting on the very first
    //   frame uses the correct transform, not a stale identity matrix.
    track.updateMatrixWorld(true);

    // trackMeshes holds the ONE track reference used by ALL raycasters.
    // It is declared here and NEVER mutated after this point — every
    // raycaster call (stickToTrack, attachToTrack) reads this same array.
    const trackMeshes: THREE.Mesh[] = [track];

    // ── FINISH LINE MESH — green box, snapped to track inside spawnObjects() ────
    const finishLineMesh = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.5, 2),
      new THREE.MeshStandardMaterial({ color: 0x00ff00 }),
    );
    finishLineMesh.position.set(0, 0, FINISH_Z);
    scene.add(finishLineMesh);

    // ── NFT TEXTURE LOADER ────────────────────────────────────────────────────
    // Strategy: create a fully-opaque inner PlaneGeometry child inside each
    // marble sphere and apply the NFT image to it via MeshBasicMaterial.
    // MeshBasicMaterial ignores lighting so the image is always visible even
    // through the semi-transparent glass shell.
    const NFT_CANISTER = "sigxo-jyaaa-aaaag-qcrqq-cai";

    // EXT standard tokenid encoding: CRC32(canisterPrincipalBytes + index) + canisterBytes + indexBytes
    // encoded as base32 with dashes every 5 chars.
    function encodeExtTokenId(canisterId: string, tokenIndex: number): string {
      // Decode the canister principal from its text form
      function decodePrincipal(text: string): Uint8Array {
        const stripped = text.replace(/-/g, "");
        // base32 decode (RFC 4648, lowercase)
        const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
        let bits = 0;
        let value = 0;
        let output = 0;
        const bytes: number[] = [];
        for (let i = 0; i < stripped.length; i++) {
          value = (value << 5) | ALPHABET.indexOf(stripped[i]);
          bits += 5;
          if (bits >= 8) {
            bytes[output++] = (value >>> (bits - 8)) & 255;
            bits -= 8;
          }
        }
        // last 4 bytes are CRC32, strip them
        return new Uint8Array(bytes.slice(4));
      }

      function crc32(bytes: Uint8Array): number {
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) {
          let b = bytes[i] ^ ((crc >>> 24) & 0xff);
          for (let j = 0; j < 8; j++) {
            b = b & 0x80 ? (b << 1) ^ 0x04c11db7 : b << 1;
          }
          crc = (b ^ (crc << 8)) >>> 0;
        }
        return crc >>> 0;
      }

      const principalBytes = decodePrincipal(canisterId);
      // Build the token key: "\x0Atid" + principalBytes + 4-byte big-endian tokenIndex
      const prefix = new TextEncoder().encode("\x0Atid");
      const indexBytes = new Uint8Array(4);
      new DataView(indexBytes.buffer).setUint32(0, tokenIndex, false);
      const combined = new Uint8Array(
        prefix.length + principalBytes.length + indexBytes.length,
      );
      combined.set(prefix, 0);
      combined.set(principalBytes, prefix.length);
      combined.set(indexBytes, prefix.length + principalBytes.length);

      const checksum = crc32(combined);
      const checksumBytes = new Uint8Array(4);
      new DataView(checksumBytes.buffer).setUint32(0, checksum, false);

      const full = new Uint8Array(checksumBytes.length + combined.length);
      full.set(checksumBytes, 0);
      full.set(combined, checksumBytes.length);

      // base32 encode (RFC 4648 lowercase)
      const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
      let result = "";
      let bits = 0;
      let value = 0;
      for (let i = 0; i < full.length; i++) {
        value = (value << 8) | full[i];
        bits += 8;
        while (bits >= 5) {
          result += ALPHABET[(value >>> (bits - 5)) & 31];
          bits -= 5;
        }
      }
      if (bits > 0) result += ALPHABET[(value << (5 - bits)) & 31];

      // Insert dashes every 5 characters
      return result.replace(/(.{5})(?!$)/g, "$1-");
    }

    // Fallback palette so each marble always shows a coloured disc if all URLs fail
    const FALLBACK_COLORS = [0xff4400, 0x00aaff, 0xffcc00, 0x00ff88, 0xcc00ff];

    function addNFTPlane(
      marbleMesh: THREE.Mesh,
      texture: THREE.Texture | null,
      fallbackColor: number,
    ) {
      // Inner plane — 1.8x1.8 so motorcycle art fills the marble visibly
      const planeGeo = new THREE.PlaneGeometry(1.8, 1.8);
      const planeMat = texture
        ? new THREE.MeshBasicMaterial({
            map: texture,
            side: THREE.DoubleSide,
            depthTest: false,
            transparent: false,
          })
        : new THREE.MeshBasicMaterial({
            color: fallbackColor,
            side: THREE.DoubleSide,
            depthTest: false,
          });

      const innerPlane = new THREE.Mesh(planeGeo, planeMat);
      // Centered at (0,0,0) in local space — anchored to the marble's centre.
      innerPlane.position.set(0, 0, 0);
      // renderOrder ensures it draws after the transparent sphere shell
      innerPlane.renderOrder = 1;
      marbleMesh.add(innerPlane);
    }

    function loadNFTTexture(tokenIndex: number, marbleMesh: THREE.Mesh) {
      const fallbackColor =
        FALLBACK_COLORS[tokenIndex % FALLBACK_COLORS.length];

      // Build tokenId using EXT encoding
      const tokenId = encodeExtTokenId(NFT_CANISTER, tokenIndex);
      // The NFT asset from this canister is an MP4 video — try the most likely URL first,
      // then fall back through alternates. Each attempt uses video-frame-to-canvas so
      // both image and video URLs are handled correctly.
      const urls = [
        `https://${NFT_CANISTER}.raw.icp0.io/?tokenid=${tokenId}`,
        `https://${NFT_CANISTER}.raw.icp0.io/?tokenid=${tokenId}&type=thumbnail`,
        `https://${NFT_CANISTER}.raw.icp0.io/?index=${tokenIndex}`,
        `https://${NFT_CANISTER}.raw.icp0.io/?index=${tokenIndex}&type=thumbnail`,
      ];

      function tryUrl(urlIndex: number) {
        if (urlIndex >= urls.length) {
          // All URLs failed — show a neutral dark fallback (no distracting red)
          addNFTPlane(marbleMesh, null, 0x222222);
          return;
        }

        const url = urls[urlIndex];

        // ── VIDEO-FRAME-TO-CANVAS approach ────────────────────────────────────
        // The NFT asset is an MP4 video. We create a hidden <video>, let it load,
        // seek to frame 0, then snapshot that frame onto a canvas to create a
        // THREE.CanvasTexture. This works for both video and image URLs.
        const video = document.createElement("video");
        video.crossOrigin = "anonymous";
        video.muted = true;
        video.playsInline = true;
        video.preload = "auto";
        video.src = url;
        video.style.display = "none";
        document.body.appendChild(video);

        let settled = false;

        // 8-second timeout per URL attempt
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          video.pause();
          video.src = "";
          try {
            document.body.removeChild(video);
          } catch (_) {
            /* already removed */
          }
          tryUrl(urlIndex + 1);
        }, 8000);

        // Step 1 — when enough data is available, seek to frame 0
        video.addEventListener(
          "loadeddata",
          () => {
            video.currentTime = 0;
          },
          { once: true },
        );

        // Step 2 — after seek completes, draw first frame onto canvas → texture
        video.addEventListener(
          "seeked",
          () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);

            const canvas = document.createElement("canvas");
            canvas.width = video.videoWidth || 512;
            canvas.height = video.videoHeight || 512;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            }

            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            addNFTPlane(marbleMesh, texture, fallbackColor);

            // Clean up
            video.pause();
            video.src = "";
            try {
              document.body.removeChild(video);
            } catch (_) {
              /* already removed */
            }
          },
          { once: true },
        );

        // If the video itself errors, move to next URL
        video.addEventListener(
          "error",
          () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            video.src = "";
            try {
              document.body.removeChild(video);
            } catch (_) {
              /* already removed */
            }
            tryUrl(urlIndex + 1);
          },
          { once: true },
        );

        video.load();
      }

      tryUrl(0);
    }

    // ── PLAYER MARBLE ─────────────────────────────────────────────────────────
    const playerMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6, // FIX 2: reduced from 0.72 → less internal artifact visibility
      metalness: 0.1,
      roughness: 0.05,
      envMapIntensity: 1.0,
      depthWrite: false, // FIX 3: transparent shell must not block depth buffer for inner model
    });

    const playerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(MARBLE_RADIUS, 32, 32),
      playerMaterial,
    );
    playerMesh.position.set(0, 5, 0);
    playerMesh.renderOrder = 1; // FIX 3: shell renders on top of inner model
    scene.add(playerMesh);

    // FIX 5: Point light attached to player marble so inner model is always lit
    const nftLight = new THREE.PointLight(0xffffff, 1.5, 5);
    nftLight.position.set(0, 2, 0);
    playerMesh.add(nftLight);

    // ── 3D NFT MODEL INSIDE PLAYER MARBLE ────────────────────────────────────
    // Ref to the inner model so we can counter-rotate it in the game loop.
    let playerNftModel: THREE.Object3D | null = null;

    function addFallbackModel() {
      const geo = new THREE.TorusKnotGeometry(0.35, 0.12, 64, 12);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xff8800,
        emissive: new THREE.Color(0xff4400),
        emissiveIntensity: 0.5,
        metalness: 0.3,
        roughness: 0.4,
        side: THREE.FrontSide, // FIX 4: front-face only on fallback
        depthWrite: true, // FIX 4: correct depth for fallback
      });
      const model = new THREE.Mesh(geo, mat);
      model.position.set(0, 0, 0);
      model.renderOrder = 0; // FIX 3: inner model renders before shell
      model.userData.isNftModel = true;
      playerMesh.add(model);
      playerNftModel = model;
    }

    function loadPlayerNFT3D() {
      const NFT_CANISTER_3D = "sigxo-jyaaa-aaaag-qcrqq-cai";

      // Attempt to fetch token metadata from the canister to find a 3D model URL.
      // The EXT standard sometimes exposes metadata at these endpoints.
      const candidateMetaUrls = [
        `https://${NFT_CANISTER_3D}.raw.icp0.io/?type=metadata&index=0`,
        `https://${NFT_CANISTER_3D}.raw.icp0.io/metadata/0`,
        `https://${NFT_CANISTER_3D}.raw.icp0.io/token/0/metadata`,
      ];

      let metaFetched = false;

      function tryFetchMeta(urlIdx: number) {
        if (urlIdx >= candidateMetaUrls.length) {
          // No 3D URL found from metadata — go straight to fallback
          addFallbackModel();
          return;
        }
        fetch(candidateMetaUrls[urlIdx], { signal: AbortSignal.timeout(5000) })
          .then((r) => r.json())
          .then((data: unknown) => {
            if (metaFetched) return;
            // Look for 3D model URL fields
            const obj = data as Record<string, unknown>;
            const modelUrl: string | undefined =
              (obj.animation_url as string) ||
              (obj.model as string) ||
              (obj.glb as string) ||
              (obj.gltf as string) ||
              (obj["3d"] as string) ||
              undefined;

            if (
              modelUrl &&
              (modelUrl.endsWith(".glb") ||
                modelUrl.endsWith(".gltf") ||
                modelUrl.includes("model"))
            ) {
              metaFetched = true;
              loadGLTFModel(modelUrl);
            } else {
              tryFetchMeta(urlIdx + 1);
            }
          })
          .catch(() => tryFetchMeta(urlIdx + 1));
      }

      function loadGLTFModel(url: string) {
        const loader = new GLTFLoader();
        loader.load(
          url,
          (gltf) => {
            const model = gltf.scene;

            // FIX 1: Set all meshes in the loaded model to front-face only,
            // with depthWrite enabled and no transparency — prevents internal
            // geometry showing through the transparent marble shell.
            model.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                const mesh = child as THREE.Mesh;
                if (Array.isArray(mesh.material)) {
                  for (const mat of mesh.material) {
                    mat.side = THREE.FrontSide;
                    mat.depthWrite = true;
                    mat.transparent = false;
                    mat.needsUpdate = true;
                  }
                } else if (mesh.material) {
                  (mesh.material as THREE.Material).side = THREE.FrontSide;
                  (mesh.material as THREE.Material).depthWrite = true;
                  (mesh.material as THREE.Material).transparent = false;
                  (mesh.material as THREE.Material).needsUpdate = true;
                }
              }
            });

            // Compute bounding box and center + scale to fit inside marble (radius 1)
            const box = new THREE.Box3().setFromObject(model);
            const size = new THREE.Vector3();
            box.getSize(size);
            const maxDim = Math.max(size.x, size.y, size.z);
            const targetSize = 1.6; // fits cleanly inside sphere of radius 1
            const scaleFactor = maxDim > 0 ? targetSize / maxDim : 1;
            model.scale.setScalar(scaleFactor);

            // Center the model at origin
            box.setFromObject(model);
            const center = new THREE.Vector3();
            box.getCenter(center);
            model.position.sub(center);

            // Lock rotation — static inside marble
            model.rotation.set(0, 0, 0);
            model.renderOrder = 0; // FIX 3: inner model renders before shell
            model.userData.isNftModel = true;

            playerMesh.add(model);
            playerNftModel = model;
          },
          undefined,
          () => {
            // GLTFLoader failed — use fallback
            addFallbackModel();
          },
        );
      }

      // Start by trying to get metadata for a real 3D URL.
      // If that fails, fallback model will be shown.
      tryFetchMeta(0);
    }

    loadPlayerNFT3D();

    const player: MarbleState = {
      mesh: playerMesh,
      velocity: { x: 0, z: 0 }, // z starts at 0, set to 0.3 on START
    };

    // ── DEFERRED OBJECTS (spawned on START) ───────────────────────────────────
    const opponents: MarbleState[] = [];
    // obstacles holds both Mesh objects (bumpers, gate posts) and Object3D pivots (spinners)
    const obstacles: THREE.Object3D[] = [];
    const boostPads: THREE.Mesh[] = [];

    // --- NEW FEATURES: AI boost meters ---
    const aiBoost: number[] = [100, 100, 100, 100];

    // --- NEW FEATURES: Pickup arrays ---
    const speedPickups: THREE.Mesh[] = [];
    const shieldPickups: THREE.Mesh[] = [];
    // Base Y positions for bobbing animation (set after attachToTrack)
    const pickupBaseY: Map<THREE.Mesh, number> = new Map();

    // --- NEW FEATURES: Shield ring mesh ---
    const shieldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.5, 0.15, 12, 32),
      new THREE.MeshStandardMaterial({
        color: 0x00ffff,
        emissive: new THREE.Color(0x00ffff),
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.7,
      }),
    );
    shieldRing.visible = false;
    scene.add(shieldRing);

    // ── ATTACH TO TRACK — one-time snap, aligns object to surface normal ───────
    // Raycasts from y=100 downward at the object's x,z, sets y and aligns quaternion.
    function attachToTrack(obj: THREE.Object3D) {
      raycaster.set(
        new THREE.Vector3(obj.position.x, 100, obj.position.z),
        downVec,
      );
      const hits = raycaster.intersectObjects(trackMeshes);
      if (hits.length > 0) {
        const h = hits[0];
        obj.position.y = h.point.y;
        // Align rotation to track surface normal
        const normal = h.face!.normal.clone();
        normal.transformDirection(track.matrixWorld);
        const up = new THREE.Vector3(0, 1, 0);
        const quat = new THREE.Quaternion().setFromUnitVectors(up, normal);
        obj.quaternion.copy(quat);
      }
    }

    // ── SIDE OBSTACLES — 8 small cylinders at track edges, alternating L/R ────
    // Center lane (x between -5 and +5) remains completely clear.
    function createSideObstacles() {
      // Alternating x positions: left (-8) and right (+8)
      const sidePositions = [
        { x: -8, z: -100 },
        { x: 8, z: -180 },
        { x: -8, z: -260 },
        { x: 8, z: -340 },
        { x: -8, z: -420 },
        { x: 8, z: -500 },
        { x: -8, z: -580 },
        { x: 8, z: -660 },
      ];

      for (const sp of sidePositions) {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(1.2, 1.2, 2, 12),
          new THREE.MeshStandardMaterial({ color: 0xdd4400 }),
        );
        cyl.position.set(sp.x, 0, sp.z);
        scene.add(cyl);
        attachToTrack(cyl);
        obstacles.push(cyl);
      }
    }

    // --- NEW FEATURES: Create pickups ---
    function createPickups() {
      // Speed pickups — yellow glowing spheres at center
      const speedZPositions = [-80, -240, -430];
      for (const z of speedZPositions) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.8, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0xffdd00,
            emissive: new THREE.Color(0xffaa00),
            emissiveIntensity: 1.2,
            transparent: true,
            opacity: 0.92,
          }),
        );
        mesh.position.set(0, 0, z);
        scene.add(mesh);
        attachToTrack(mesh);
        // Store the snapped Y as base for bobbing
        pickupBaseY.set(mesh, mesh.position.y + MARBLE_RADIUS + 0.5);
        speedPickups.push(mesh);
      }

      // Shield pickups — cyan glowing spheres at center
      const shieldZPositions = [-160, -320, -520];
      for (const z of shieldZPositions) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.8, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0x00eeff,
            emissive: new THREE.Color(0x00ccff),
            emissiveIntensity: 1.2,
            transparent: true,
            opacity: 0.92,
          }),
        );
        mesh.position.set(0, 0, z);
        scene.add(mesh);
        attachToTrack(mesh);
        pickupBaseY.set(mesh, mesh.position.y + MARBLE_RADIUS + 0.5);
        shieldPickups.push(mesh);
      }
    }

    function spawnObjects() {
      // 4 AI opponents
      for (let i = 0; i < AI_COUNT; i++) {
        const aiMaterial = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.72,
          metalness: 0.1,
          roughness: 0.05,
          envMapIntensity: 1.0,
        });
        const opp = new THREE.Mesh(
          new THREE.SphereGeometry(MARBLE_RADIUS, 32, 32),
          aiMaterial,
        );
        opp.position.set((Math.random() - 0.5) * 10, 5, i * 5);
        scene.add(opp);
        // Load NFT into inner plane child after mesh exists
        loadNFTTexture(i + 1, opp);
        opponents.push({
          mesh: opp,
          velocity: { x: 0, z: 0.55 + Math.random() * 0.1 }, // ~30-sec pace matching player
        });
      }

      // ── SPINNERS (i = 1..5) — rotating bar on a pivot, snapped to track ──────
      for (let i = 1; i <= 5; i++) {
        const pivot = new THREE.Object3D();
        pivot.position.set(0, 0, -i * 30);
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(12, 0.5, 1),
          new THREE.MeshStandardMaterial({ color: 0xff0000 }),
        );
        pivot.add(bar);
        scene.add(pivot);
        attachToTrack(pivot);
        pivot.userData.spin = 0.05;
        obstacles.push(pivot);
      }

      // ── BUMPERS (i = 1..9) — orange cylinders, snapped to track ─────────────
      for (let i = 1; i <= 9; i++) {
        const bump = new THREE.Mesh(
          new THREE.CylinderGeometry(1.5, 1.5, 1, 16),
          new THREE.MeshStandardMaterial({ color: 0xff8800 }),
        );
        bump.position.set((Math.random() - 0.5) * 10, 0, -i * 22);
        scene.add(bump);
        attachToTrack(bump);
        obstacles.push(bump);
      }

      // ── GATES (i = 1..5) — blue box pairs with a gap, snapped to track ───────
      for (let i = 1; i <= 5; i++) {
        const gateZ = -i * 35;
        const leftPost = new THREE.Mesh(
          new THREE.BoxGeometry(1, 4, 2),
          new THREE.MeshStandardMaterial({ color: 0x3333ff }),
        );
        const rightPost = leftPost.clone();
        leftPost.position.set(-4, 0, gateZ);
        rightPost.position.set(4, 0, gateZ);
        scene.add(leftPost);
        scene.add(rightPost);
        attachToTrack(leftPost);
        attachToTrack(rightPost);
        obstacles.push(leftPost, rightPost);
      }

      // ── BOOST PADS (i = 1..5) — cyan planes, snapped to track ───────────────
      for (let i = 1; i <= 5; i++) {
        const pad = new THREE.Mesh(
          new THREE.PlaneGeometry(10, 10),
          new THREE.MeshStandardMaterial({
            color: 0x00ffff,
            emissive: new THREE.Color(0x00ffff),
            emissiveIntensity: 0.8,
          }),
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(0, 0, -i * 45);
        scene.add(pad);
        attachToTrack(pad);
        boostPads.push(pad);
      }

      // ── SIDE OBSTACLES — sparse cylinders along track edges, center clear ───
      createSideObstacles();

      // ── FINISH LINE — snap to track surface now that attachToTrack is ready ──
      attachToTrack(finishLineMesh);

      // --- NEW FEATURES: Create pickups after track is ready ---
      createPickups();
    }

    // ── PARTICLES ─────────────────────────────────────────────────────────────
    function spawnBoostParticles(origin: THREE.Vector3) {
      const count = 8 + Math.floor(Math.random() * 5); // 8-12
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshStandardMaterial({
          color: Math.random() > 0.5 ? 0x00ffff : 0xffff00,
          emissive: new THREE.Color(Math.random() > 0.5 ? 0x00ffff : 0xffff00),
          emissiveIntensity: 1,
          transparent: true,
          opacity: 1,
        });
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 6), mat);
        mesh.position.copy(origin);
        scene.add(mesh);

        const angle = (i / count) * Math.PI * 2;
        const speed = 0.15 + Math.random() * 0.25;
        const velY = 0.1 + Math.random() * 0.15;
        particlesRef.current.push({
          mesh,
          velocity: new THREE.Vector3(
            Math.cos(angle) * speed,
            velY,
            Math.sin(angle) * speed,
          ),
          life: 1.0,
          mat,
        });
      }
    }

    // ── TRAIL ─────────────────────────────────────────────────────────────────
    const TRAIL_LIFE = 30;
    function spawnTrail(origin: THREE.Vector3) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 6), mat);
      mesh.position.copy(origin);
      scene.add(mesh);
      trailsRef.current.push({ mesh, life: TRAIL_LIFE, mat });
    }

    // ── UPDATE PARTICLES each frame ───────────────────────────────────────────
    function updateParticles() {
      const alive: Particle[] = [];
      for (const p of particlesRef.current) {
        p.life -= 0.04; // ~25 frames total (~0.4s at 60fps)
        if (p.life <= 0) {
          scene.remove(p.mesh);
          p.mesh.geometry.dispose();
          p.mat.dispose();
        } else {
          p.mesh.position.addScaledVector(p.velocity, 1);
          p.velocity.y -= 0.01; // gravity
          p.mat.opacity = p.life;
          alive.push(p);
        }
      }
      particlesRef.current = alive;
    }

    // ── UPDATE TRAIL each frame ────────────────────────────────────────────────
    function updateTrails() {
      const alive: TrailSphere[] = [];
      for (const t of trailsRef.current) {
        t.life -= 1;
        if (t.life <= 0) {
          scene.remove(t.mesh);
          t.mesh.geometry.dispose();
          t.mat.dispose();
        } else {
          const frac = t.life / TRAIL_LIFE;
          t.mat.opacity = frac * 0.55;
          const scale = 0.3 + frac * 0.7;
          t.mesh.scale.setScalar(scale);
          alive.push(t);
        }
      }
      trailsRef.current = alive;
    }

    // Expose start function to JSX handler
    startGameFnRef.current = () => {
      spawnObjects();
      player.velocity.z = 0.6; // fast start — ramps up to MAX_SPEED=0.8 over ~30s
      raceStartTimeRef.current = Date.now();
      gameStartedRef.current = true;
      cleanScene();
    };

    // ── INPUT ─────────────────────────────────────────────────────────────────
    let targetInput = 0;
    let inputX = 0;
    const keys: Record<string, boolean> = {};

    const onMouseMove = (e: MouseEvent) => {
      targetInput = (e.clientX / window.innerWidth - 0.5) * 2;
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) targetInput = (t.clientX / window.innerWidth - 0.5) * 2;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.key.toLowerCase()] = true;
      // --- NEW FEATURES: Boost activation ---
      if (
        e.code === "Space" ||
        e.code === "ShiftLeft" ||
        e.code === "ShiftRight"
      ) {
        isBoostingRef.current = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.key.toLowerCase()] = false;
      // --- NEW FEATURES: Boost deactivation ---
      if (
        e.code === "Space" ||
        e.code === "ShiftLeft" ||
        e.code === "ShiftRight"
      ) {
        isBoostingRef.current = false;
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // ── RAYCASTER ─────────────────────────────────────────────────────────────
    const raycaster = new THREE.Raycaster();
    const downVec = new THREE.Vector3(0, -1, 0);

    function stickToTrack(state: MarbleState) {
      // Fire from a guaranteed-high Y (100 units above the track's max possible
      // height) so the downward ray always starts above the mesh, even on the
      // tallest hills. Firing from mesh.position.y + 5 could place the origin
      // below a rising hill peak, causing the ray to miss and the marble to
      // either float or snap to a wrong face — the "split/duplicate track" symptom.
      raycaster.set(
        new THREE.Vector3(state.mesh.position.x, 100, state.mesh.position.z),
        downVec,
      );
      const hits = raycaster.intersectObjects(trackMeshes);
      if (hits.length > 0) {
        const targetY = hits[0].point.y + MARBLE_RADIUS;
        // Snap exactly to the surface — no interpolation so the marble never
        // hovers above the mesh surface between frames.
        state.mesh.position.y = targetY;
      }
    }

    // ── UPDATE: PLAYER ────────────────────────────────────────────────────────
    function updatePlayer() {
      if (keys.a) targetInput = Math.max(targetInput - 0.05, -1);
      if (keys.d) targetInput = Math.min(targetInput + 0.05, 1);

      inputX += (targetInput - inputX) * 0.1;
      player.velocity.x += inputX * ACCELERATION;
      player.velocity.x *= FRICTION;

      // Gradual forward acceleration: trickle up to MAX_SPEED over ~30 seconds.
      // Each frame adds a tiny amount; Math.min clamps the top end.
      player.velocity.z = Math.min(
        player.velocity.z + 0.0008, // +0.0008/frame → reaches 0.8 in ~250 frames (~4s)
        MAX_SPEED,
      );

      // --- NEW FEATURES: Player boost ---
      if (isBoostingRef.current && boostRef.current > 0) {
        // Apply boost — capped at BOOST_MAX_SPEED
        player.velocity.z = Math.min(
          player.velocity.z + 0.015,
          BOOST_MAX_SPEED,
        );
        // Drain boost meter
        boostRef.current = Math.max(boostRef.current - 2, 0);
      } else {
        // Recharge boost meter when not boosting
        boostRef.current = Math.min(boostRef.current + 0.5, 100);
      }

      // Throttle boost HUD update to every 3 frames
      boostFrameRef.current++;
      if (boostFrameRef.current % 3 === 0) {
        setBoostDisplay(Math.round(boostRef.current));
      }

      playerMesh.position.x += player.velocity.x;
      playerMesh.position.z -= player.velocity.z;

      if (playerMesh.position.x > WALL_LIMIT) {
        playerMesh.position.x = WALL_LIMIT;
        player.velocity.x *= -0.5;
      }
      if (playerMesh.position.x < -WALL_LIMIT) {
        playerMesh.position.x = -WALL_LIMIT;
        player.velocity.x *= -0.5;
      }

      // ── HALF-PIPE BANKING SPEED MECHANIC ──────────────────────────────────
      // When in the half-pipe zone (z between -195 and -165), being higher on
      // the curved wall (further from center X) adds speed — like a skatepark half-pipe.
      const halfpipeZ = -180;
      if (
        playerMesh.position.z > halfpipeZ - 15 &&
        playerMesh.position.z < halfpipeZ + 15 &&
        Math.abs(playerMesh.position.x) > 3
      ) {
        player.velocity.z = Math.min(
          player.velocity.z + Math.abs(playerMesh.position.x) * 0.002,
          MAX_SPEED,
        );
      }

      // ── MARBLE ROLL ANIMATION ──────────────────────────────────────────────
      playerMesh.rotation.x -= player.velocity.z * 0.3;
      playerMesh.rotation.z -= player.velocity.x * 0.3;

      // ── NFT MODEL COUNTER-ROTATION — keep model static in world space ──────
      // The playerMesh rotates for the rolling animation above. Since the NFT
      // model is a child of playerMesh, we counter-rotate it by the same amount
      // so it stays visually static (no spinning) inside the glass shell.
      if (playerNftModel) {
        playerNftModel.rotation.x += player.velocity.z * 0.3;
        playerNftModel.rotation.z += player.velocity.x * 0.3;
      }
    }

    // ── UPDATE: AI ────────────────────────────────────────────────────────────
    function updateOpponents() {
      for (let i = 0; i < opponents.length; i++) {
        const opp = opponents[i];

        // --- NEW FEATURES: AI boost logic (before steering) ---
        const behindPlayer = opp.mesh.position.z > playerMesh.position.z + 20;
        const nearFinish = opp.mesh.position.z < FINISH_Z + 80;
        const shouldBoost = (behindPlayer || nearFinish) && aiBoost[i] > 10;

        if (shouldBoost) {
          opp.velocity.z = Math.min(opp.velocity.z + 0.012, 0.85);
          aiBoost[i] = Math.max(aiBoost[i] - 1.5, 0);
        } else {
          aiBoost[i] = Math.min(aiBoost[i] + 0.4, 100);
        }
        // --- end AI boost ---

        opp.velocity.x += (Math.random() - 0.5) * 0.02;
        opp.velocity.x *= 0.95;
        opp.mesh.position.x += opp.velocity.x;
        opp.mesh.position.z -= opp.velocity.z;
        if (opp.mesh.position.x > WALL_LIMIT) opp.mesh.position.x = WALL_LIMIT;
        if (opp.mesh.position.x < -WALL_LIMIT)
          opp.mesh.position.x = -WALL_LIMIT;
        // AI roll animation
        opp.mesh.rotation.x -= opp.velocity.z * 0.3;
        opp.mesh.rotation.z -= opp.velocity.x * 0.3;
      }
    }

    // ── COLLISIONS ────────────────────────────────────────────────────────────
    function handleCollisions() {
      for (const opp of opponents) {
        const dx = opp.mesh.position.x - playerMesh.position.x;
        const dz = opp.mesh.position.z - playerMesh.position.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 2 && dist > 0.01) {
          // --- NEW FEATURES: Shield blocks one collision ---
          if (shieldActiveRef.current) {
            shieldActiveRef.current = false;
            setShieldActive(false);
            shieldRing.visible = false;
            continue; // skip knockback this once
          }
          player.velocity.x -= dx * 0.2;
          opp.velocity.x += dx * 0.2;
        }
      }
    }

    // ── OBSTACLE UPDATE — rotate spinner pivots each frame ────────────────────
    const _worldPos = new THREE.Vector3(); // reusable to avoid allocation per frame
    function updateObstacles() {
      for (const obs of obstacles) {
        if (obs.userData.spin) {
          obs.rotation.y += obs.userData.spin as number;
        }
      }
    }

    // ── OBSTACLE HIT — use getWorldPosition so spinner bar children are detected
    function checkObstacles() {
      for (const obs of obstacles) {
        // For Object3D pivots (spinners), test the bar child's world position.
        // For plain Mesh obstacles (bumpers, gate posts), test their own world pos.
        const checkTargets: THREE.Object3D[] =
          obs.children.length > 0 ? obs.children : [obs];

        for (const target of checkTargets) {
          target.getWorldPosition(_worldPos);
          const dist = playerMesh.position.distanceTo(_worldPos);
          if (dist < 2.5) {
            const dx = playerMesh.position.x - _worldPos.x;
            player.velocity.x += dx * 0.4;
            player.velocity.z *= 0.6;
            break; // one hit per obstacle per frame is enough
          }
        }
      }
    }

    // ── BOOST CHECK ─────────────────────────────────────────────────────────
    // Track which pads were already "on" last frame to detect first-entry
    const boostActive = new Set<number>();

    function checkBoost() {
      for (let idx = 0; idx < boostPads.length; idx++) {
        const pad = boostPads[idx];
        const dist = playerMesh.position.distanceTo(pad.position);
        if (dist < 5) {
          player.velocity.z += 0.05;
          if (!boostActive.has(idx)) {
            boostActive.add(idx);
            spawnBoostParticles(playerMesh.position.clone());
          }
        } else {
          boostActive.delete(idx);
        }
      }
    }

    // --- NEW FEATURES: Update pickups (bobbing + collection) ---
    function updatePickups() {
      const t = frameCountRef.current * 0.016; // approximate time in seconds

      for (const pickup of speedPickups) {
        if (!pickup.visible) continue;
        // Bobbing animation
        const baseY = pickupBaseY.get(pickup) ?? pickup.position.y;
        pickup.position.y = baseY + Math.sin(t * 2) * 0.3;
        // Spin
        pickup.rotation.y += 0.03;
        // Collection check
        if (playerMesh.position.distanceTo(pickup.position) < 2.5) {
          pickup.visible = false;
          player.velocity.z = Math.min(
            player.velocity.z + 0.08,
            BOOST_MAX_SPEED,
          );
          spawnBoostParticles(playerMesh.position.clone());
        }
      }

      for (const pickup of shieldPickups) {
        if (!pickup.visible) continue;
        // Bobbing animation
        const baseY = pickupBaseY.get(pickup) ?? pickup.position.y;
        pickup.position.y = baseY + Math.sin(t * 2 + Math.PI) * 0.3;
        // Spin
        pickup.rotation.y -= 0.03;
        // Collection check
        if (playerMesh.position.distanceTo(pickup.position) < 2.5) {
          pickup.visible = false;
          shieldActiveRef.current = true;
          setShieldActive(true);
          shieldRing.visible = true;
        }
      }

      // Keep shield ring following player
      if (shieldRing.visible) {
        shieldRing.position.copy(playerMesh.position);
        shieldRing.rotation.x += 0.05;
        shieldRing.rotation.z += 0.03;
      }
    }

    // ── RANK HUD ──────────────────────────────────────────────────────────────
    function updatePositionUI() {
      const allRacers = [playerMesh, ...opponents.map((o) => o.mesh)];
      allRacers.sort((a, b) => Math.abs(b.position.z) - Math.abs(a.position.z));
      const rank = allRacers.indexOf(playerMesh) + 1;
      if (rank !== playerRankRef.current) {
        playerRankRef.current = rank;
        setPlayerRank(rank);
      }
    }

    // ── SPEEDOMETER ───────────────────────────────────────────────────────────
    function updateSpeedHUD() {
      speedFrameRef.current++;
      if (speedFrameRef.current % 6 === 0) {
        const spd = Math.round((player.velocity.z / MAX_SPEED) * 100);
        const clamped = Math.max(0, Math.min(100, spd));
        if (clamped !== speedDisplayRef.current) {
          speedDisplayRef.current = clamped;
          setSpeedDisplay(clamped);
        }
      }
    }

    // ── CAMERA ────────────────────────────────────────────────────────────────
    function updateCamera() {
      camera.position.x = playerMesh.position.x;
      camera.position.z = playerMesh.position.z + 10;
      camera.position.y = playerMesh.position.y + 5;
      camera.lookAt(playerMesh.position);
    }

    // --- NEW FEATURES: Camera finish zoom ---
    function updateFinishCamera() {
      // Lerp FOV toward 55 for zoom effect
      cameraFovRef.current += (55 - cameraFovRef.current) * 0.02;
      camera.fov = cameraFovRef.current;
      camera.updateProjectionMatrix();

      // Tighter follow — lerp Y closer to marble
      camera.position.x = playerMesh.position.x;
      camera.position.z = playerMesh.position.z + 10;
      const targetY = playerMesh.position.y + 3;
      camera.position.y += (targetY - camera.position.y) * 0.05;
      camera.lookAt(playerMesh.position);
    }

    // ── CLEAN SCENE — remove unknown large geometry (called once at game start) ─
    function cleanScene() {
      scene.traverse((obj) => {
        // GUARD: never remove the main track under any circumstances
        if (obj === track) return;

        // GUARD: never remove the player marble
        if (obj === player.mesh) return;

        // GUARD: never remove AI opponents
        for (const opp of opponents) {
          if (obj === opp.mesh) return;
        }

        // GUARD: never remove tracked obstacles or boost pads
        for (const obs of obstacles) {
          if (obj === obs || obs.children.includes(obj as THREE.Object3D))
            return;
        }
        for (const pad of boostPads) {
          if (obj === pad) return;
        }

        // GUARD: never remove the finish line mesh
        if (obj === finishLineMesh) return;

        // GUARD: never remove pickups or shield ring
        for (const p of speedPickups) if (obj === p) return;
        for (const p of shieldPickups) if (obj === p) return;
        if (obj === shieldRing) return;

        // REMOVE ANY UNKNOWN LARGE GEOMETRY not in our tracked arrays
        if (
          obj instanceof THREE.Mesh &&
          obj.geometry &&
          (obj.geometry.type === "CylinderGeometry" ||
            obj.geometry.type === "SphereGeometry" ||
            obj.geometry.type === "BoxGeometry")
        ) {
          // keep only small objects (real ones)
          if (obj.scale.length() > 20 || obj.position.z < -500) {
            scene.remove(obj);
          }
        }
      });
    }

    // ── ANIMATION LOOP ────────────────────────────────────────────────────────
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      frameCountRef.current++;

      if (gameStartedRef.current && !finishedRef.current) {
        updatePlayer();
        updateOpponents();
        updateObstacles();
        handleCollisions();
        checkObstacles();
        checkBoost();

        // Sync track world matrix every frame before any raycasting so the
        // transform used by intersectObjects always matches the rendered mesh.
        track.updateMatrixWorld(true);

        stickToTrack(player);
        for (const opp of opponents) stickToTrack(opp);

        // ── TRAIL: spawn every 5 frames ──────────────────────────────────────
        if (frameCountRef.current % 5 === 0) {
          spawnTrail(playerMesh.position.clone());
        }

        updateParticles();
        updateTrails();

        // --- NEW FEATURES: Update pickups ---
        updatePickups();

        updatePositionUI();
        updateSpeedHUD();

        // --- NEW FEATURES: Finish line with slow-motion ---
        if (playerMesh.position.z < FINISH_Z) {
          finishedRef.current = true;
          const elapsed = Math.round(
            (Date.now() - raceStartTimeRef.current) / 1000,
          );
          setFinalTime(elapsed);
          const rank = playerRankRef.current;
          setFinalRank(rank);

          // Trigger immediate finish flash overlay
          if (!finishFlashRef.current) {
            finishFlashRef.current = true;
            setFinishFlashRank(rank);
            setShowFinishFlash(true);
          }

          // Begin slow motion
          slowMotionRef.current = 0.3;
          postFinishFramesRef.current = 0;
        }
      }

      // --- NEW FEATURES: Post-finish slow-motion window (2 seconds = ~120 frames) ---
      if (finishedRef.current && postFinishFramesRef.current < 120) {
        postFinishFramesRef.current++;

        // Lerp slow motion back toward 1.0
        slowMotionRef.current += (1.0 - slowMotionRef.current) * 0.02;

        // Continue running particles and trails during slow-mo
        updateParticles();
        updateTrails();

        // Camera zoom effect during finish
        updateFinishCamera();

        // After 2 seconds of slow-mo, show the full results overlay
        if (postFinishFramesRef.current >= 120) {
          setFinished(true);
          setShowFinishFlash(false);
        }
      } else if (finishedRef.current && postFinishFramesRef.current >= 120) {
        // Normal camera after results shown
        updateCamera();
      } else {
        updateCamera();
      }

      renderer.render(scene, camera);
    };
    animate();

    // ── RESIZE ────────────────────────────────────────────────────────────────
    const onResize = () => {
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    // ── CLEANUP ───────────────────────────────────────────────────────────────
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, []);

  // ── COUNTDOWN LOGIC (runs after handleStart) ────────────────────────────────
  const runCountdown = useCallback(() => {
    setCountdown(3);
    let tick = 3;
    const interval = setInterval(() => {
      tick--;
      if (tick > 0) {
        setCountdown(tick);
      } else if (tick === 0) {
        setCountdown(0); // "GO!"
      } else {
        clearInterval(interval);
        setCountdown(null);
        // Actually start the game after GO! shows for 1s
        if (startGameFnRef.current) {
          startGameFnRef.current();
        }
        gameStartedRef.current = true;
        setGameStarted(true);
      }
    }, 1000);
  }, []);

  function handleStart() {
    // Show countdown overlay (game does NOT start yet)
    runCountdown();
    // Show the 3D scene (hide start screen) but game loop stays paused
    setGameStarted(false); // keep start screen hidden via countdown state
  }

  function handleRestart() {
    window.location.reload();
  }

  // Countdown label
  const countdownLabel =
    countdown === null ? null : countdown === 0 ? "GO!" : String(countdown);

  // Whether we're in countdown phase (between button press and game start)
  const inCountdown = countdown !== null;

  // --- NEW FEATURES: Boost bar color ---
  const boostBarColor =
    boostDisplay <= 0 ? "#ff2222" : boostDisplay < 40 ? "#ffcc00" : "#4488ff";

  return (
    <div
      className="relative w-full h-full"
      style={{ minHeight: "100vh" }}
      data-ocid="marble-game.canvas_target"
    >
      {/* Three.js canvas mount */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        style={{ background: "#87ceeb" }}
      />

      {/* START SCREEN — shown until countdown begins */}
      {!gameStarted && !inCountdown && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center"
          style={{
            background: "linear-gradient(#4facfe, #00f2fe)",
            zIndex: 30,
          }}
          data-ocid="marble-game.start_screen"
        >
          <h1
            style={{
              fontSize: 48,
              fontWeight: 900,
              color: "white",
              fontFamily: "Arial, sans-serif",
              textShadow: "2px 2px 8px rgba(0,0,0,0.3)",
              marginBottom: 12,
              letterSpacing: 2,
            }}
          >
            Marble Race
          </h1>
          <p
            style={{
              color: "rgba(255,255,255,0.85)",
              fontFamily: "Arial, sans-serif",
              fontSize: 15,
              marginBottom: 32,
            }}
          >
            Mouse / swipe to steer · A/D keys · SPACE/SHIFT to boost
          </p>
          <button
            type="button"
            onClick={handleStart}
            style={{
              padding: "15px 42px",
              fontSize: 22,
              border: "none",
              borderRadius: 12,
              cursor: "pointer",
              background: "white",
              color: "#0088cc",
              fontWeight: 800,
              fontFamily: "Arial, sans-serif",
              boxShadow: "0 4px 24px rgba(0,0,0,0.22)",
              transition: "transform 0.1s, box-shadow 0.1s",
              letterSpacing: 1,
            }}
            onMouseOver={(e) => {
              (e.currentTarget as HTMLButtonElement).style.transform =
                "scale(1.06)";
            }}
            onFocus={(e) => {
              (e.currentTarget as HTMLButtonElement).style.transform =
                "scale(1.06)";
            }}
            onMouseOut={(e) => {
              (e.currentTarget as HTMLButtonElement).style.transform =
                "scale(1)";
            }}
            onBlur={(e) => {
              (e.currentTarget as HTMLButtonElement).style.transform =
                "scale(1)";
            }}
            data-ocid="marble-game.start_button"
          >
            START
          </button>
        </div>
      )}

      {/* COUNTDOWN OVERLAY — 3-2-1-GO! */}
      {inCountdown && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ zIndex: 40 }}
          data-ocid="marble-game.countdown_overlay"
        >
          <span
            key={countdownLabel}
            style={{
              fontSize: countdown === 0 ? 96 : 120,
              fontWeight: 900,
              fontFamily: "Arial, sans-serif",
              color: countdown === 0 ? "#00ff88" : "white",
              textShadow:
                countdown === 0
                  ? "0 0 40px rgba(0,255,136,0.9), 2px 2px 12px black"
                  : "2px 4px 12px black, 0 0 30px rgba(255,255,255,0.5)",
              animation: "countdownPop 0.25s ease-out",
              display: "inline-block",
            }}
          >
            {countdownLabel}
          </span>
        </div>
      )}

      {/* Position HUD — top-left */}
      {gameStarted && !finished && !showFinishFlash && (
        <div
          className="absolute top-5 left-5 select-none pointer-events-none"
          style={{
            fontSize: 30,
            fontWeight: 900,
            fontFamily: "Arial, sans-serif",
            color: "white",
            textShadow: "2px 2px 5px black",
            zIndex: 10,
          }}
          data-ocid="marble-game.position_hud"
        >
          {getOrdinal(playerRank)}
        </div>
      )}

      {/* Speedometer HUD — bottom-right */}
      {gameStarted && !finished && !showFinishFlash && (
        <div
          className="absolute select-none pointer-events-none"
          style={{
            bottom: 24,
            right: 24,
            zIndex: 10,
            textAlign: "center",
            fontFamily: "Arial, sans-serif",
          }}
          data-ocid="marble-game.speedometer_hud"
        >
          <div
            style={{
              background: "rgba(0,0,0,0.55)",
              borderRadius: 12,
              padding: "8px 16px 6px",
              border: "1px solid rgba(255,255,255,0.15)",
            }}
          >
            <div
              style={{
                fontSize: 28,
                fontWeight: 900,
                color:
                  speedDisplay > 80
                    ? "#ff4444"
                    : speedDisplay > 50
                      ? "#ffdd00"
                      : "white",
                textShadow: "1px 1px 4px black",
                lineHeight: 1,
              }}
            >
              {speedDisplay}
            </div>
            <div
              style={{
                fontSize: 10,
                color: "rgba(255,255,255,0.7)",
                letterSpacing: 1.5,
                marginTop: 2,
                textTransform: "uppercase",
              }}
            >
              km/h
            </div>
          </div>
        </div>
      )}

      {/* Controls hint */}
      {gameStarted && !finished && !showFinishFlash && (
        <div
          className="absolute select-none pointer-events-none px-3 py-2 rounded-lg text-white text-xs"
          style={{
            bottom: 24,
            left: 24,
            background: "rgba(0,0,0,0.5)",
            fontFamily: "Arial, sans-serif",
            zIndex: 10,
          }}
          data-ocid="marble-game.controls_hint"
        >
          Mouse / swipe or A/D to steer
        </div>
      )}

      {/* --- NEW FEATURES: Boost meter — bottom-center --- */}
      {gameStarted && !finished && !showFinishFlash && (
        <div
          className="absolute select-none pointer-events-none"
          style={{
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 10,
            textAlign: "center",
            fontFamily: "Arial, sans-serif",
            minWidth: 140,
          }}
          data-ocid="marble-game.boost_meter"
        >
          <div
            style={{
              background: "rgba(0,0,0,0.6)",
              borderRadius: 10,
              padding: "6px 12px 8px",
              border: "1px solid rgba(255,255,255,0.15)",
            }}
          >
            <div
              style={{
                fontSize: 10,
                color: "rgba(255,255,255,0.8)",
                letterSpacing: 2,
                textTransform: "uppercase",
                marginBottom: 5,
                fontWeight: 700,
              }}
            >
              BOOST {isBoostingRef.current && boostDisplay > 0 ? "▶" : ""}
            </div>
            {/* Bar track */}
            <div
              style={{
                background: "rgba(255,255,255,0.12)",
                borderRadius: 4,
                height: 8,
                width: 116,
                overflow: "hidden",
              }}
            >
              {/* Bar fill */}
              <div
                style={{
                  height: "100%",
                  width: `${boostDisplay}%`,
                  background: boostBarColor,
                  borderRadius: 4,
                  transition: "width 0.05s linear, background 0.2s ease",
                  boxShadow:
                    boostDisplay > 0 ? `0 0 6px ${boostBarColor}` : "none",
                }}
              />
            </div>
            <div
              style={{
                fontSize: 9,
                color: "rgba(255,255,255,0.5)",
                marginTop: 3,
                letterSpacing: 1,
              }}
            >
              SPACE / SHIFT
            </div>
          </div>
        </div>
      )}

      {/* --- NEW FEATURES: Shield indicator --- */}
      {gameStarted && shieldActive && !finished && (
        <div
          className="absolute select-none pointer-events-none"
          style={{
            top: 24,
            right: 24,
            zIndex: 10,
            fontFamily: "Arial, sans-serif",
          }}
          data-ocid="marble-game.shield_indicator"
        >
          <div
            style={{
              background: "rgba(0,200,255,0.2)",
              border: "1px solid rgba(0,220,255,0.7)",
              borderRadius: 8,
              padding: "5px 12px",
              fontSize: 13,
              fontWeight: 700,
              color: "#00eeff",
              textShadow: "0 0 8px rgba(0,220,255,0.9)",
              letterSpacing: 1,
            }}
          >
            🛡 SHIELD ACTIVE
          </div>
        </div>
      )}

      {/* --- NEW FEATURES: Finish flash overlay (immediate, before results) --- */}
      {showFinishFlash && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ zIndex: 25 }}
          data-ocid="marble-game.finish_flash"
        >
          <div
            style={{
              textAlign: "center",
              animation: "finishFlashIn 0.5s ease-out forwards",
            }}
          >
            <div
              style={{
                fontSize: 72,
                fontWeight: 900,
                fontFamily: "Arial, sans-serif",
                color: "white",
                textShadow:
                  "0 0 40px rgba(255,215,0,0.9), 2px 2px 8px black, 0 0 80px rgba(255,215,0,0.5)",
                lineHeight: 1.1,
              }}
            >
              {getOrdinal(finishFlashRank)} Place!
            </div>
            <div
              style={{
                fontSize: 22,
                color: "rgba(255,255,255,0.85)",
                fontFamily: "Arial, sans-serif",
                marginTop: 8,
                textShadow: "1px 1px 6px black",
                fontWeight: 600,
              }}
            >
              {finishFlashRank === 1 ? "🏆 Champion!" : "🏁 Race Complete!"}
            </div>
          </div>
        </div>
      )}

      {/* Results overlay */}
      {finished && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{
            background: "rgba(10,20,40,0.88)",
            backdropFilter: "blur(4px)",
            zIndex: 20,
          }}
          data-ocid="marble-game.results_overlay"
        >
          <div
            className="text-center rounded-2xl"
            style={{
              background: "rgba(15,30,55,0.97)",
              border: "1px solid rgba(255,215,0,0.4)",
              padding: "2.5rem 3rem",
              minWidth: 280,
            }}
          >
            <div style={{ fontSize: 52, marginBottom: 8 }}>
              {finalRank === 1 ? "🏆" : "🏁"}
            </div>
            <h2
              style={{
                fontSize: 26,
                fontWeight: 900,
                color: "#ffd700",
                margin: "0 0 8px",
                fontFamily: "Arial, sans-serif",
              }}
            >
              Race Complete!
            </h2>
            <p
              style={{
                fontSize: 52,
                fontWeight: 900,
                color: "white",
                margin: "0 0 4px",
                fontFamily: "Arial, sans-serif",
                lineHeight: 1.1,
              }}
            >
              {getOrdinal(finalRank)}
            </p>
            <p
              style={{
                color: "rgba(255,255,255,0.55)",
                fontSize: 14,
                marginBottom: 4,
                fontFamily: "Arial, sans-serif",
              }}
            >
              ⏱ {finalTime}s
            </p>
            <p
              style={{
                color: finalRank === 1 ? "#00ff88" : "rgba(255,255,255,0.65)",
                fontSize: 15,
                marginBottom: 28,
                fontFamily: "Arial, sans-serif",
              }}
            >
              {finalRank === 1
                ? "🎉 You Won!"
                : `You finished ${getOrdinal(finalRank)} out of ${AI_COUNT + 1}`}
            </p>
            <button
              type="button"
              onClick={handleRestart}
              style={{
                background: "linear-gradient(135deg, #4facfe, #00f2fe)",
                border: "none",
                color: "white",
                fontSize: 18,
                fontWeight: 700,
                padding: "14px 0",
                borderRadius: 12,
                cursor: "pointer",
                fontFamily: "Arial, sans-serif",
                width: "100%",
                boxShadow: "0 0 24px rgba(79,172,254,0.4)",
              }}
              data-ocid="marble-game.play_again_button"
            >
              Race Again
            </button>
          </div>
        </div>
      )}

      {/* Inline keyframe for countdown pop animation + finish flash */}
      <style>{`
        @keyframes countdownPop {
          0%   { transform: scale(0.4); opacity: 0; }
          60%  { transform: scale(1.15); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes finishFlashIn {
          0%   { transform: scale(0.6) translateY(20px); opacity: 0; }
          60%  { transform: scale(1.08) translateY(-4px); opacity: 1; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
