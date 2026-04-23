import { Button } from "@/components/ui/button";
import * as CANNON from "cannon-es";
import { ArrowLeft, ArrowRight, ArrowUp, Flag, Trophy } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";

// ── CONSTANTS ─────────────────────────────────────────────────────────────────
const RACE_DURATION = 90000; // 90 seconds for the longer track
const TRACK_LENGTH = 640; // Full course — start to finish
const SLOPE = 0; // flat track — forward movement via forces, not gravity slope
const MARBLE_RADIUS = 1.1;
const FORCE = 22;
const START_Z = 8;
const FINISH_Z = -(TRACK_LENGTH - 20); // -620
const BOT_COUNT = 7;

const MARBLE_COLORS: number[] = [
  0xff2244, // player: vivid red
  0x00ccff, // cyan
  0xffcc00, // gold
  0xaa00ff, // purple
  0xff6600, // orange
  0x00ff88, // lime
  0xff44bb, // pink
  0x3399ff, // blue
];

const COLOR_NAMES = [
  "You",
  "Cyan",
  "Gold",
  "Purple",
  "Orange",
  "Lime",
  "Pink",
  "Blue",
];

interface MarbleEntry {
  body: CANNON.Body;
  outerMesh: THREE.Mesh;
  innerMesh: THREE.Mesh;
  bikeMesh: THREE.Group;
  w1: THREE.Mesh;
  w2: THREE.Mesh;
  colorIndex: number;
  eliminated: boolean;
  finished: boolean;
  finishPosition: number;
}

interface SceneHandle {
  renderer: THREE.WebGLRenderer;
  marbles: MarbleEntry[];
  cancelLoop: () => void;
  onResize: () => void;
  setRaceActive: (v: boolean) => void;
}

// ── HELPER: addTree ───────────────────────────────────────────────────────────
function addTree(scene: THREE.Scene, x: number, z: number, scale = 1.0) {
  const trunkH = 2.2 * scale;
  const trunkR = 0.22 * scale;
  const foliageH = 4.5 * scale;
  const foliageR = 1.6 * scale;

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4a2c0a,
    roughness: 0.9,
  });
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(trunkR, trunkR * 1.3, trunkH, 8),
    trunkMat,
  );
  trunk.position.set(x, trunkH / 2, z);
  trunk.castShadow = true;
  scene.add(trunk);

  // Slight color variety for foliage
  const greenTones = [0x1a5c1a, 0x205c20, 0x164a16, 0x2e6b1a, 0x1a6b2e];
  const gColor =
    greenTones[Math.abs(Math.floor(x * 7 + z * 3)) % greenTones.length];
  const foliageMat = new THREE.MeshStandardMaterial({
    color: gColor,
    roughness: 0.85,
  });
  const foliage = new THREE.Mesh(
    new THREE.ConeGeometry(foliageR, foliageH, 8),
    foliageMat,
  );
  foliage.position.set(x, trunkH + foliageH / 2 - 0.3, z);
  foliage.castShadow = true;
  scene.add(foliage);

  // Second smaller cone on top for pine look
  const foliage2 = new THREE.Mesh(
    new THREE.ConeGeometry(foliageR * 0.6, foliageH * 0.7, 8),
    foliageMat,
  );
  foliage2.position.set(x, trunkH + foliageH - 0.2, z);
  scene.add(foliage2);
}

// ── SCENE BUILDER ─────────────────────────────────────────────────────────────
function buildScene(
  container: HTMLDivElement,
  keysRef: React.MutableRefObject<Record<string, boolean>>,
  onPositionUpdate: (pos: number, total: number) => void,
  onTimeUpdate: (t: number) => void,
  onRaceEnd: (order: number[]) => void,
): SceneHandle {
  const scene = new THREE.Scene();
  // Forest sky — deep blue-green dawn sky
  scene.background = new THREE.Color(0x4a7fa5);
  // Natural bluish fog — replaces dark purple
  scene.fog = new THREE.FogExp2(0x9bc4d8, 0.005);

  const camera = new THREE.PerspectiveCamera(
    72,
    container.clientWidth / container.clientHeight,
    0.1,
    1200,
  );
  camera.position.set(0, 6, 10);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);

  // ── PHYSICS ────────────────────────────────────────────────────────────────
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -14, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  (world.solver as CANNON.GSSolver).iterations = 12;

  const trackPhysMat = new CANNON.Material("track");
  const marblePhysMat = new CANNON.Material("marble");
  world.addContactMaterial(
    new CANNON.ContactMaterial(trackPhysMat, marblePhysMat, {
      friction: 0.4,
      restitution: 0.35,
    }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(marblePhysMat, marblePhysMat, {
      friction: 0.1,
      restitution: 0.7,
    }),
  );

  // ── LIGHTING — warm natural daylight ──────────────────────────────────────
  scene.add(new THREE.AmbientLight(0xffeedd, 0.9));

  const sun = new THREE.DirectionalLight(0xfffaee, 1.6);
  sun.position.set(40, 80, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.far = 900;
  sun.shadow.camera.left = -200;
  sun.shadow.camera.right = 200;
  sun.shadow.camera.top = 200;
  sun.shadow.camera.bottom = -200;
  scene.add(sun);

  // Fill light from opposite side — soft sky bounce
  const fillLight = new THREE.DirectionalLight(0xaad4ff, 0.4);
  fillLight.position.set(-30, 20, -50);
  scene.add(fillLight);

  const playerLight = new THREE.PointLight(0xff6644, 3.0, 25);
  scene.add(playerLight);

  const startLight = new THREE.PointLight(0x00ffcc, 2.5, 55);
  startLight.position.set(0, 8, START_Z);
  scene.add(startLight);

  // Track section lights spread across full length
  const trackLightPositions = [
    { x: -8, z: -100, color: 0xffaa44 },
    { x: 8, z: -200, color: 0x44ffaa },
    { x: 0, z: -300, color: 0xff44aa },
    { x: -10, z: -400, color: 0xaa44ff },
    { x: 10, z: -500, color: 0x44aaff },
    { x: 0, z: FINISH_Z + 30, color: 0xffd700 },
  ];
  for (const lp of trackLightPositions) {
    const tl = new THREE.PointLight(lp.color, 2.2, 80);
    tl.position.set(lp.x, 12, lp.z);
    scene.add(tl);
  }

  // ── ENVIRONMENT — WILDERNESS / FOREST ─────────────────────────────────────
  // Ground plane extending well beyond the track
  const groundGeo = new THREE.PlaneGeometry(300, TRACK_LENGTH + 100);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x3a6b1a,
    roughness: 0.92,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.set(0, -0.65, -(TRACK_LENGTH / 2 - 20));
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // Dirt path alongside track
  const pathGeo = new THREE.PlaneGeometry(22, TRACK_LENGTH + 20);
  const pathMat = new THREE.MeshStandardMaterial({
    color: 0x5a4a2a,
    roughness: 0.95,
  });
  const pathMesh = new THREE.Mesh(pathGeo, pathMat);
  pathMesh.rotation.x = -Math.PI / 2;
  pathMesh.position.set(0, -0.63, -(TRACK_LENGTH / 2 - 20));
  scene.add(pathMesh);

  // Distant mountains — simple cone geometry, grey-blue hue
  const mountainColors = [0x6b7fa0, 0x5a6e8f, 0x7a8faa, 0x4e6080];
  const mountainPositions = [
    { x: -120, z: -200 },
    { x: -80, z: -380 },
    { x: -150, z: -500 },
    { x: 130, z: -150 },
    { x: 100, z: -350 },
    { x: 140, z: -550 },
    { x: 0, z: -720 },
    { x: -60, z: -650 },
    { x: 60, z: -650 },
  ];
  for (let mi = 0; mi < mountainPositions.length; mi++) {
    const mp = mountainPositions[mi];
    const mH = 45 + ((mi * 7) % 35);
    const mR = 30 + ((mi * 11) % 25);
    const mColor = mountainColors[mi % mountainColors.length];
    const mMat = new THREE.MeshStandardMaterial({
      color: mColor,
      roughness: 0.95,
    });
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(mR, mH, 10), mMat);
    mountain.position.set(mp.x, mH / 2 - 1, mp.z);
    scene.add(mountain);
    // Snow cap
    const snow = new THREE.Mesh(
      new THREE.ConeGeometry(mR * 0.25, mH * 0.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xeef5ff, roughness: 0.7 }),
    );
    snow.position.set(mp.x, mH - 1, mp.z);
    scene.add(snow);
  }

  // Trees — planted every 18 units along both sides
  const treeSpacing = 18;
  const treeStartZ = START_Z + 5;
  const treeEndZ = FINISH_Z - 20;
  for (let tz = treeStartZ; tz > treeEndZ; tz -= treeSpacing) {
    const s = 0.85 + ((Math.abs(tz) * 37) % 60) / 100; // scale variety 0.85–1.45
    // Left side — varied X offsets
    const lx = -(14 + ((Math.abs(tz) * 13) % 12));
    addTree(scene, lx, tz, s);
    addTree(
      scene,
      lx - 8 - ((Math.abs(tz) * 7) % 6),
      tz + treeSpacing * 0.45,
      s * 0.9,
    );
    // Right side
    const rx = 14 + ((Math.abs(tz) * 17) % 12);
    addTree(scene, rx, tz, s * 1.05);
    addTree(
      scene,
      rx + 7 + ((Math.abs(tz) * 11) % 7),
      tz - treeSpacing * 0.35,
      s * 0.8,
    );
  }

  // ── TRACK ─────────────────────────────────────────────────────────────────
  const trackHalfW = 8.5;
  const trackHalfH = 0.55;
  const trackHalfL = TRACK_LENGTH / 2;
  const trackCenterZ = -(trackHalfL - 20); // center = midpoint of track range

  // Main track surface
  const trackGeo = new THREE.BoxGeometry(
    trackHalfW * 2,
    trackHalfH * 2,
    TRACK_LENGTH,
  );
  const trackMeshMat = new THREE.MeshStandardMaterial({
    color: 0x1a0a3a,
    emissive: 0x220066,
    emissiveIntensity: 0.25,
    roughness: 0.5,
    metalness: 0.5,
  });
  const trackMesh = new THREE.Mesh(trackGeo, trackMeshMat);
  trackMesh.rotation.x = SLOPE;
  trackMesh.position.set(0, 0, trackCenterZ);
  trackMesh.receiveShadow = true;
  scene.add(trackMesh);

  // Colored lane stripes
  const laneColors = [
    0xff2244, 0xffcc00, 0x00ccff, 0xaa00ff, 0xff6600, 0x00ff88, 0xff44bb,
    0x3399ff,
  ];
  const laneCount = 8;
  const laneWidth = (trackHalfW * 2) / laneCount;
  for (let i = 0; i < laneCount; i++) {
    const laneGeo = new THREE.BoxGeometry(laneWidth - 0.1, 0.04, TRACK_LENGTH);
    const laneMat = new THREE.MeshStandardMaterial({
      color: laneColors[i],
      emissive: laneColors[i],
      emissiveIntensity: 0.14,
    });
    const laneMesh = new THREE.Mesh(laneGeo, laneMat);
    const laneX = -trackHalfW + laneWidth * i + laneWidth / 2;
    laneMesh.rotation.x = SLOPE;
    laneMesh.position.set(laneX, trackHalfH * 0.51, trackCenterZ);
    scene.add(laneMesh);
  }

  // Glowing edge rails — extended for full track length
  const railGeo = new THREE.BoxGeometry(0.22, 0.32, TRACK_LENGTH);
  for (let side = 0; side < 2; side++) {
    const railColor = side === 0 ? 0x00ffcc : 0xff44bb;
    const railMat = new THREE.MeshStandardMaterial({
      color: railColor,
      emissive: railColor,
      emissiveIntensity: 1.6,
    });
    const rail = new THREE.Mesh(railGeo, railMat);
    const rx = side === 0 ? -trackHalfW + 0.1 : trackHalfW - 0.1;
    rail.rotation.x = SLOPE;
    rail.position.set(rx, trackHalfH + 0.16, trackCenterZ);
    scene.add(rail);
  }

  // Physics track body
  const trackPhysBody = new CANNON.Body({
    mass: 0,
    material: trackPhysMat,
    shape: new CANNON.Box(new CANNON.Vec3(trackHalfW, trackHalfH, trackHalfL)),
  });
  trackPhysBody.quaternion.setFromEuler(SLOPE, 0, 0);
  trackPhysBody.position.set(0, 0, trackCenterZ);
  world.addBody(trackPhysBody);

  // Side walls — physics + visual, full track length
  const wallH = 2.2;
  const wallShape = new CANNON.Box(new CANNON.Vec3(0.5, wallH / 2, trackHalfL));
  for (const wx of [-trackHalfW - 0.5, trackHalfW + 0.5]) {
    const wb = new CANNON.Body({
      mass: 0,
      material: trackPhysMat,
      shape: wallShape,
    });
    wb.quaternion.setFromEuler(SLOPE, 0, 0);
    wb.position.set(wx, wallH / 2, trackCenterZ);
    world.addBody(wb);

    const wm = new THREE.Mesh(
      new THREE.BoxGeometry(1, wallH, TRACK_LENGTH),
      new THREE.MeshStandardMaterial({
        color: 0xddeeff,
        roughness: 0.45,
        metalness: 0.1,
      }),
    );
    wm.rotation.x = SLOPE;
    wm.position.set(
      wx < 0 ? -(trackHalfW + 0.5) : trackHalfW + 0.5,
      wallH / 2,
      trackCenterZ,
    );
    scene.add(wm);
  }

  // Archway banners every 50 units across full track
  for (let bz = -30; bz > FINISH_Z + 15; bz -= 50) {
    const archColor = [
      0xff2244, 0xffcc00, 0x00ccff, 0xaa00ff, 0xff6600, 0x00ff88,
    ][Math.abs(Math.floor(bz / 50)) % 6];
    const archMat = new THREE.MeshStandardMaterial({
      color: archColor,
      emissive: archColor,
      emissiveIntensity: 0.85,
    });
    const leftPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 5.5, 0.3),
      archMat,
    );
    leftPost.position.set(-trackHalfW - 0.3, 2.75, bz);
    leftPost.rotation.set(SLOPE, 0, 0);
    scene.add(leftPost);
    const rightPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 5.5, 0.3),
      archMat,
    );
    rightPost.position.set(trackHalfW + 0.3, 2.75, bz);
    rightPost.rotation.set(SLOPE, 0, 0);
    scene.add(rightPost);
    const crossBar = new THREE.Mesh(
      new THREE.BoxGeometry(trackHalfW * 2 + 1.5, 0.3, 0.3),
      archMat,
    );
    crossBar.position.set(0, 5.8, bz);
    crossBar.rotation.set(SLOPE, 0, 0);
    scene.add(crossBar);
  }

  // Finish line gate
  const finishMat = new THREE.MeshStandardMaterial({
    color: 0xffd700,
    emissive: 0xffd700,
    emissiveIntensity: 1.2,
  });
  const finishLine = new THREE.Mesh(
    new THREE.BoxGeometry(trackHalfW * 2, 0.15, 2.8),
    finishMat,
  );
  finishLine.rotation.x = SLOPE;
  finishLine.position.set(0, trackHalfH + 0.08, FINISH_Z);
  scene.add(finishLine);

  for (const fx of [-trackHalfW - 0.5, trackHalfW + 0.5]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 9, 0.45),
      new THREE.MeshStandardMaterial({
        color: 0xffd700,
        emissive: 0xffd700,
        emissiveIntensity: 0.9,
      }),
    );
    post.position.set(fx, 4.5, FINISH_Z);
    post.rotation.x = SLOPE;
    scene.add(post);
  }
  const topBar = new THREE.Mesh(
    new THREE.BoxGeometry(trackHalfW * 2 + 2, 0.55, 0.55),
    new THREE.MeshStandardMaterial({
      color: 0xffd700,
      emissive: 0xffd700,
      emissiveIntensity: 1.2,
    }),
  );
  topBar.position.set(0, 9.2, FINISH_Z);
  topBar.rotation.x = SLOPE;
  scene.add(topBar);

  // ── RAMPS — 8 ramps spread evenly across the full 640-unit track ─────────
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0xff6600,
    emissive: 0xff6600,
    emissiveIntensity: 0.55,
    roughness: 0.32,
  });
  const rampSurfPhys = new CANNON.Material("ramp");
  world.addContactMaterial(
    new CANNON.ContactMaterial(rampSurfPhys, marblePhysMat, {
      friction: 0.22,
      restitution: 0.18,
    }),
  );

  // 8 ramps: Z = -60, -130, -200, -280, -360, -440, -520, -580
  const rampZPositions = [-60, -130, -200, -280, -360, -440, -520, -580];
  for (const rz of rampZPositions) {
    const rampAngle = -0.28;
    const rampHalfW = trackHalfW - 1;
    const rampHalfL = 2.6;

    const rampVisMesh = new THREE.Mesh(
      new THREE.BoxGeometry(rampHalfW * 2, 0.32, rampHalfL * 2),
      rampMat,
    );
    rampVisMesh.position.set(0, trackHalfH + 0.85, rz);
    rampVisMesh.rotation.x = rampAngle;
    scene.add(rampVisMesh);

    // Physics — ramp top surface
    const rTopBody = new CANNON.Body({
      mass: 0,
      material: rampSurfPhys,
      shape: new CANNON.Box(new CANNON.Vec3(rampHalfW, 0.16, rampHalfL)),
    });
    rTopBody.position.set(0, trackHalfH + 0.85, rz);
    rTopBody.quaternion.setFromEuler(rampAngle, 0, 0);
    world.addBody(rTopBody);

    // Under-floor collider — blocks marble from clipping under ramp
    const rFloorBody = new CANNON.Body({
      mass: 0,
      material: trackPhysMat,
      shape: new CANNON.Box(new CANNON.Vec3(rampHalfW, 0.16, rampHalfL + 1.6)),
    });
    rFloorBody.position.set(0, trackHalfH + 0.28, rz);
    rFloorBody.quaternion.setFromEuler(rampAngle, 0, 0);
    world.addBody(rFloorBody);

    // Approach guide wall — redirects marble onto ramp surface
    const rGuideBody = new CANNON.Body({
      mass: 0,
      material: trackPhysMat,
      shape: new CANNON.Box(new CANNON.Vec3(trackHalfW, 0.55, 0.08)),
    });
    rGuideBody.position.set(0, trackHalfH + 0.68, rz + rampHalfL + 0.55);
    world.addBody(rGuideBody);

    // Ceiling cap — prevents marble from flying too high
    const rCeilBody = new CANNON.Body({
      mass: 0,
      material: trackPhysMat,
      shape: new CANNON.Box(new CANNON.Vec3(trackHalfW, 0.22, rampHalfL + 2.2)),
    });
    rCeilBody.position.set(0, trackHalfH + 5.8, rz);
    world.addBody(rCeilBody);
  }

  // ── OBSTACLES — 24 deterministic alternating-side obstacles ──────────────
  // Each obstacle hugs ONE wall (left or right), leaving a clear ≥6-unit
  // corridor on the opposite side. Width capped at 5 units.
  // Pattern: LEFT, RIGHT, LEFT, RIGHT... alternating every obstacle
  const OBSTACLE_COUNT = 24;
  type ObstaclePair = { mesh: THREE.Mesh; body: CANNON.Body };
  const obstaclePairs: ObstaclePair[] = [];
  const obColors = [0xff6600, 0xaa00ff, 0x00ccff, 0xff2244, 0x00ff88];

  const OB_W = 5.0;
  const OB_HALF_W = OB_W / 2;
  const OB_CENTER_X = trackHalfW - OB_HALF_W; // 8.5 - 2.5 = 6.0

  for (let i = 0; i < OBSTACLE_COUNT; i++) {
    const frac = (i + 1) / (OBSTACLE_COUNT + 1);
    const obZ = -(frac * (TRACK_LENGTH - 60) + 30);
    const side = i % 2 === 0 ? -1 : 1;
    const obX = side * OB_CENTER_X;
    const slopeY = Math.sin(SLOPE) * Math.abs(obZ);
    const obY = trackHalfH + 0.6 + slopeY;
    const obH = 0.85;
    const obD = 1.9;
    const color = obColors[i % obColors.length];

    const oMesh = new THREE.Mesh(
      new THREE.BoxGeometry(OB_W, obH, obD),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        metalness: 0.5,
        roughness: 0.38,
      }),
    );
    oMesh.castShadow = true;
    scene.add(oMesh);

    const oBody = new CANNON.Body({
      mass: 0,
      material: trackPhysMat,
      shape: new CANNON.Box(new CANNON.Vec3(OB_HALF_W, obH / 2, obD / 2)),
    });
    oBody.quaternion.setFromEuler(SLOPE, 0, 0);
    oBody.position.set(obX, obY, obZ);
    world.addBody(oBody);
    obstaclePairs.push({ mesh: oMesh, body: oBody });
  }

  // ── MARBLES ───────────────────────────────────────────────────────────────
  const totalMarbles = 1 + BOT_COUNT;
  const marbles: MarbleEntry[] = [];

  for (let i = 0; i < totalMarbles; i++) {
    const xOffset = (i - (totalMarbles - 1) / 2) * 2.2;
    const zOffset = i * 0.3;

    const marbleBody = new CANNON.Body({
      mass: 1.8,
      material: marblePhysMat,
      shape: new CANNON.Sphere(MARBLE_RADIUS),
      linearDamping: 0.04,
      angularDamping: 0.08,
    });
    marbleBody.position.set(
      xOffset,
      trackHalfH + MARBLE_RADIUS + 0.6,
      START_Z + zOffset,
    );
    marbleBody.sleep();
    world.addBody(marbleBody);

    const baseColor = MARBLE_COLORS[i % MARBLE_COLORS.length];

    const outerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(MARBLE_RADIUS, 40, 40),
      new THREE.MeshPhysicalMaterial({
        color: baseColor,
        transmission: 0.88,
        thickness: 0.6,
        transparent: true,
        opacity: 0.25,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        roughness: 0.04,
        metalness: 0.1,
        ior: 1.5,
        envMapIntensity: 2.0,
      }),
    );
    outerMesh.castShadow = true;
    scene.add(outerMesh);

    const innerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(MARBLE_RADIUS * 0.6, 24, 24),
      new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.7,
        metalness: 0.5,
        roughness: 0.2,
      }),
    );
    outerMesh.add(innerMesh);

    // Motorcycle inside marble
    const bike = new THREE.Group();
    const bikeBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.25, 0.15),
      new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.8,
      }),
    );
    const wGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.07, 14);
    const wMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
    const w1 = new THREE.Mesh(wGeo, wMat);
    w1.rotation.z = Math.PI / 2;
    w1.position.set(0.25, -0.12, 0);
    const w2 = w1.clone() as THREE.Mesh;
    w2.position.set(-0.25, -0.12, 0);
    bike.add(bikeBody, w1, w2);
    bike.scale.setScalar(0.65);
    outerMesh.add(bike);

    marbles.push({
      body: marbleBody,
      outerMesh,
      innerMesh,
      bikeMesh: bike,
      w1,
      w2,
      colorIndex: i,
      eliminated: false,
      finished: false,
      finishPosition: 0,
    });
  }

  // ── RESIZE ────────────────────────────────────────────────────────────────
  const onResize = () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener("resize", onResize);

  // ── GAME STATE ────────────────────────────────────────────────────────────
  let raceActive = false;
  let raceStartTime = 0;
  let finishCounter = 0;
  const finishedOrder: number[] = [];

  const setRaceActive = (v: boolean) => {
    raceActive = v;
    if (v) {
      raceStartTime = Date.now();
      for (const m of marbles) {
        m.body.wakeUp();
      }
    }
  };

  const cameraOffset = new THREE.Vector3();
  let animFrameId = 0;

  // ── LOOP ──────────────────────────────────────────────────────────────────
  const loop = () => {
    animFrameId = requestAnimationFrame(loop);
    world.fixedStep(1 / 60);

    if (raceActive) {
      const elapsed = Date.now() - raceStartTime;
      const remaining = Math.max(0, 90 - Math.floor(elapsed / 1000));
      onTimeUpdate(remaining);

      // Player controls (marble index 0)
      const keys = keysRef.current;
      const pm = marbles[0];
      if (!pm.eliminated && !pm.finished) {
        if (keys.w || keys.arrowup)
          pm.body.applyForce(new CANNON.Vec3(0, 0, -FORCE), pm.body.position);
        if (keys.s || keys.arrowdown)
          pm.body.applyForce(
            new CANNON.Vec3(0, 0, FORCE * 0.35),
            pm.body.position,
          );
        if (keys.a || keys.arrowleft)
          pm.body.applyForce(new CANNON.Vec3(-FORCE, 0, 0), pm.body.position);
        if (keys.d || keys.arrowright)
          pm.body.applyForce(new CANNON.Vec3(FORCE, 0, 0), pm.body.position);
      }

      // Wall collision clamp for player — limit=9 = (track_width/2) - marble_radius
      const wallLimit = 9;
      if (pm.body.position.x > wallLimit) {
        pm.body.position.x = wallLimit;
        pm.body.velocity.x *= -0.5;
      }
      if (pm.body.position.x < -wallLimit) {
        pm.body.position.x = -wallLimit;
        pm.body.velocity.x *= -0.5;
      }
      pm.body.velocity.x *= 0.98;
      if (pm.body.velocity.z > 0) pm.body.velocity.z = 0;
      if (pm.body.velocity.z > -0.25) pm.body.velocity.z = -0.25;
      if (pm.body.position.z > START_Z + 0.05) {
        pm.body.position.z = START_Z;
        pm.body.velocity.z = -0.25;
      }

      // AI marbles (index 1+)
      for (let i = 1; i < marbles.length; i++) {
        const m = marbles[i];
        if (m.eliminated || m.finished) continue;
        // Slightly stronger AI force for longer track
        const speedVariance = 10 + (i % 3) * 1.8;
        const drift = (Math.random() - 0.5) * 3;
        m.body.applyForce(
          new CANNON.Vec3(drift, 0, -(speedVariance + Math.random() * 5)),
          m.body.position,
        );
        if (m.body.position.x > wallLimit) {
          m.body.position.x = wallLimit;
          m.body.velocity.x *= -0.5;
        }
        if (m.body.position.x < -wallLimit) {
          m.body.position.x = -wallLimit;
          m.body.velocity.x *= -0.5;
        }
        m.body.velocity.x *= 0.98;
        if (m.body.velocity.z > 0) m.body.velocity.z = 0;
        if (m.body.velocity.z > -0.25) m.body.velocity.z = -0.25;
        if (m.body.position.z > START_Z + 0.05) {
          m.body.position.z = START_Z;
          m.body.velocity.z = -0.25;
        }
      }

      // ── Continuous boundary enforcement (X clamp + Y floor) ──
      const floorY = 1.8;
      for (const m of marbles) {
        if (m.eliminated) continue;
        if (m.body.position.x > wallLimit) {
          m.body.position.x = wallLimit;
          if (m.body.velocity.x > 0) m.body.velocity.x *= -0.5;
        } else if (m.body.position.x < -wallLimit) {
          m.body.position.x = -wallLimit;
          if (m.body.velocity.x < 0) m.body.velocity.x *= -0.5;
        }
        if (m.body.position.y < floorY) {
          m.body.position.y = floorY;
          if (m.body.velocity.y < 0) m.body.velocity.y = 0;
        }
        if (m.body.position.y < -2) {
          m.body.position.y = 1.8;
          m.body.velocity.y = 0;
        }
      }

      // Check finish + elimination
      for (const m of marbles) {
        if (m.eliminated || m.finished) continue;
        if (m.body.position.z <= FINISH_Z) {
          m.finished = true;
          finishCounter++;
          m.finishPosition = finishCounter;
          finishedOrder.push(m.colorIndex);
        }
        if (m.body.position.y < -8) {
          m.eliminated = true;
          m.outerMesh.visible = false;
        }
      }

      // Race end when time up or all finished
      const allDone = marbles.every((m) => m.eliminated || m.finished);
      if (elapsed >= RACE_DURATION || allDone) {
        raceActive = false;
        const remaining2 = marbles
          .filter((m) => !m.eliminated && !m.finished)
          .sort((a, b) => a.body.position.z - b.body.position.z);
        for (const m of remaining2) finishedOrder.push(m.colorIndex);
        const eliminatedMarbles = marbles.filter((m) => m.eliminated);
        for (const m of eliminatedMarbles) finishedOrder.push(m.colorIndex);
        onRaceEnd([...finishedOrder]);
      }

      // Position counter for player
      const playerZ = marbles[0].body.position.z;
      const ahead = marbles.filter(
        (m) =>
          m.colorIndex !== 0 && !m.eliminated && m.body.position.z < playerZ,
      ).length;
      const active = marbles.filter((m) => !m.eliminated).length;
      onPositionUpdate(ahead + 1, active);
    }

    // Sync visuals
    for (const m of marbles) {
      if (m.eliminated) continue;
      const bp = m.body.position;
      const bq = m.body.quaternion;
      m.outerMesh.position.set(bp.x, bp.y, bp.z);
      m.outerMesh.quaternion.set(bq.x, bq.y, bq.z, bq.w);

      const vel = m.body.velocity;
      if (raceActive) {
        m.bikeMesh.rotation.y = Math.atan2(vel.x, vel.z);
        const speed = Math.sqrt(vel.x ** 2 + vel.y ** 2 + vel.z ** 2);
        m.w1.rotation.x += speed * 0.09;
        m.w2.rotation.x += speed * 0.09;
      }
      m.innerMesh.rotation.y += 0.015;
      m.innerMesh.rotation.x += 0.007;

      if (m.body.position.y < -6 && !m.eliminated) {
        m.body.position.set(m.body.position.x, 2, m.body.position.z);
        m.body.velocity.set(0, 0, 0);
      }
    }

    // Sync obstacles
    for (const { mesh, body } of obstaclePairs) {
      mesh.position.set(body.position.x, body.position.y, body.position.z);
      mesh.quaternion.set(
        body.quaternion.x,
        body.quaternion.y,
        body.quaternion.z,
        body.quaternion.w,
      );
    }

    // Camera follows player marble
    const pm = marbles[0];
    if (!pm.eliminated) {
      const bp = pm.body.position;
      cameraOffset.set(bp.x * 0.6, bp.y + 8, bp.z + 18);
      camera.position.lerp(cameraOffset, 0.07);
      camera.lookAt(pm.outerMesh.position);
      playerLight.position.set(bp.x, bp.y + 4, bp.z);
    }

    renderer.render(scene, camera);
  };
  loop();

  return {
    renderer,
    marbles,
    cancelLoop: () => cancelAnimationFrame(animFrameId),
    onResize,
    setRaceActive,
  };
}

// ── REACT COMPONENT ────────────────────────────────────────────────────────────
export interface OpenMBUMarbleRaceGameProps {
  wagerAmount?: number;
  onRaceComplete?: (winnerColorIndex: number) => void;
  /** When true: no wager display, "Quick Race" branding, onBackToLobby shown in results */
  isQuickRace?: boolean;
  onBackToLobby?: () => void;
}

export default function OpenMBUMarbleRaceGame({
  wagerAmount = 100,
  onRaceComplete,
  isQuickRace = false,
  onBackToLobby,
}: OpenMBUMarbleRaceGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const sceneRef = useRef<SceneHandle | null>(null);
  const [gameState, setGameState] = useState<"lobby" | "racing" | "finished">(
    "lobby",
  );
  const [timeRemaining, setTimeRemaining] = useState(90);
  const [position, setPosition] = useState(1);
  const [totalActive, setTotalActive] = useState(1 + BOT_COUNT);
  const [finishOrder, setFinishOrder] = useState<number[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Keyboard input
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
      keysRef.current[e.code.toLowerCase()] = true;
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
      keysRef.current[e.code.toLowerCase()] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const handlePositionUpdate = useCallback((pos: number, total: number) => {
    setPosition(pos);
    setTotalActive(total);
  }, []);

  const handleTimeUpdate = useCallback((t: number) => {
    setTimeRemaining(t);
  }, []);

  const handleRaceEnd = useCallback(
    (order: number[]) => {
      setFinishOrder(order);
      setGameState("finished");
      onRaceComplete?.(order[0] ?? 0);
    },
    [onRaceComplete],
  );

  // Mount scene
  useEffect(() => {
    if (!mountRef.current) return;
    const handle = buildScene(
      mountRef.current,
      keysRef,
      handlePositionUpdate,
      handleTimeUpdate,
      handleRaceEnd,
    );
    sceneRef.current = handle;

    return () => {
      handle.cancelLoop();
      window.removeEventListener("resize", handle.onResize);
      handle.renderer.dispose();
      if (mountRef.current?.contains(handle.renderer.domElement)) {
        mountRef.current.removeChild(handle.renderer.domElement);
      }
    };
  }, [handlePositionUpdate, handleTimeUpdate, handleRaceEnd]);

  // Countdown then start
  const startRace = useCallback(() => {
    setCountdown(3);
    let c = 3;
    const iv = setInterval(() => {
      c--;
      if (c > 0) {
        setCountdown(c);
      } else {
        clearInterval(iv);
        setCountdown(null);
        setGameState("racing");
        sceneRef.current?.setRaceActive(true);
      }
    }, 1000);
  }, []);

  const resetRace = useCallback(() => {
    window.location.reload();
  }, []);

  const posOrdinal = (n: number) =>
    n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      style={
        isQuickRace
          ? { height: "100%", minHeight: "100vh" }
          : { height: "78vh", minHeight: 480 }
      }
    >
      {/* THREE.js canvas mount */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full rounded-xl overflow-hidden"
        data-ocid="game-canvas"
        style={{ background: "#4a7fa5" }}
      />

      {/* HUD: top-left — timer */}
      {gameState === "racing" && (
        <div className="absolute top-4 left-4 z-20 select-none pointer-events-none">
          <div
            className="px-4 py-3 rounded-xl text-white backdrop-blur-sm"
            style={{
              background: "rgba(0,0,0,0.65)",
              border: "1px solid rgba(255,255,255,0.15)",
            }}
          >
            <div className="text-2xl font-black font-mono leading-none">
              {timeRemaining}s
            </div>
            <div className="text-xs opacity-70 mt-1">TIME LEFT</div>
          </div>
        </div>
      )}

      {/* HUD: top-center — position */}
      {gameState === "racing" && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 select-none pointer-events-none">
          <div
            className="px-5 py-3 rounded-xl text-white backdrop-blur-sm text-center"
            style={{
              background: "rgba(0,0,0,0.65)",
              border: "1px solid rgba(255,200,0,0.4)",
            }}
          >
            <div className="text-2xl font-black" style={{ color: "#ffd700" }}>
              {posOrdinal(position)}
            </div>
            <div className="text-xs opacity-70">of {totalActive}</div>
          </div>
        </div>
      )}

      {/* HUD: top-right — wager */}
      {!isQuickRace && (
        <div className="absolute top-4 right-4 z-20 select-none pointer-events-none">
          <div
            className="px-4 py-2 rounded-xl text-white backdrop-blur-sm"
            style={{
              background: "rgba(0,0,0,0.65)",
              border: "1px solid rgba(0,255,136,0.3)",
            }}
          >
            <div className="text-sm font-bold" style={{ color: "#00ff88" }}>
              {wagerAmount} RGD
            </div>
            <div className="text-xs opacity-60">WAGER</div>
          </div>
        </div>
      )}

      {/* HUD: right mini-leaderboard */}
      {gameState === "racing" && (
        <div className="absolute right-4 top-20 z-20 select-none pointer-events-none space-y-1">
          {Array.from({ length: 1 + BOT_COUNT }, (_, i) => (
            <div
              key={`marble-hud-${COLOR_NAMES[i]}`}
              className="flex items-center gap-2 px-2 py-1 rounded-lg text-xs text-white"
              style={{
                background:
                  i === 0 ? "rgba(255,34,68,0.5)" : "rgba(0,0,0,0.55)",
                border:
                  i === 0
                    ? "1px solid rgba(255,34,68,0.6)"
                    : "1px solid rgba(255,255,255,0.1)",
                minWidth: 90,
              }}
            >
              <span
                className="w-3 h-3 rounded-full inline-block flex-shrink-0"
                style={{
                  background: `#${MARBLE_COLORS[i % MARBLE_COLORS.length].toString(16).padStart(6, "0")}`,
                }}
              />
              <span className="truncate">{COLOR_NAMES[i]}</span>
            </div>
          ))}
        </div>
      )}

      {/* CONTROLS hint bottom-left */}
      {gameState === "racing" && (
        <div
          className="absolute bottom-4 left-4 z-20 select-none pointer-events-none px-3 py-2 rounded-lg text-white text-xs"
          style={{ background: "rgba(0,0,0,0.6)" }}
        >
          <p>W / ↑ &nbsp;Forward</p>
          <p>A / ← &nbsp;Left</p>
          <p>D / → &nbsp;Right</p>
          <p>S / ↓ &nbsp;Brake</p>
        </div>
      )}

      {/* Mobile touch controls */}
      {gameState === "racing" && (
        <div className="absolute bottom-4 right-4 z-20 flex flex-col items-center gap-1 md:hidden">
          <Button
            className="w-12 h-12 rounded-full text-white font-bold"
            style={{ background: "rgba(0,255,136,0.7)" }}
            onPointerDown={() => {
              keysRef.current.w = true;
            }}
            onPointerUp={() => {
              keysRef.current.w = false;
            }}
          >
            <ArrowUp className="w-5 h-5" />
          </Button>
          <div className="flex gap-2">
            <Button
              className="w-12 h-12 rounded-full text-white font-bold"
              style={{ background: "rgba(51,153,255,0.7)" }}
              onPointerDown={() => {
                keysRef.current.a = true;
              }}
              onPointerUp={() => {
                keysRef.current.a = false;
              }}
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <Button
              className="w-12 h-12 rounded-full text-white font-bold"
              style={{ background: "rgba(51,153,255,0.7)" }}
              onPointerDown={() => {
                keysRef.current.d = true;
              }}
              onPointerUp={() => {
                keysRef.current.d = false;
              }}
            >
              <ArrowRight className="w-5 h-5" />
            </Button>
          </div>
        </div>
      )}

      {/* LOBBY OVERLAY */}
      {gameState === "lobby" && countdown === null && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-start sm:justify-center overflow-y-auto py-8"
          style={{
            background: "rgba(10,20,40,0.88)",
            backdropFilter: "blur(2px)",
          }}
          data-ocid="game-lobby-overlay"
        >
          <div className="text-center px-6 max-w-md w-full my-auto">
            <div className="text-6xl mb-4">{isQuickRace ? "⚡" : "🏁"}</div>
            <h1
              className="text-4xl md:text-5xl font-black mb-3 leading-tight"
              style={{
                background:
                  "linear-gradient(135deg, #ff2244, #ffcc00, #00ccff, #aa00ff)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
              }}
            >
              {isQuickRace ? "Quick Race" : "Marble Racing"}
            </h1>
            <p className="text-white/70 text-lg mb-2">
              Race {BOT_COUNT} AI marbles through the forest
            </p>
            <p className="text-white/50 text-sm mb-6">
              {isQuickRace
                ? "No bets, no waiting — just race! Knock opponents out of the way."
                : "Knock opponents out of the way — first to finish wins!"}
            </p>

            {!isQuickRace && (
              <div className="flex items-center justify-center gap-3 mb-8">
                <div
                  className="px-4 py-2 rounded-xl text-sm font-bold"
                  style={{
                    background: "rgba(0,255,136,0.15)",
                    border: "1px solid rgba(0,255,136,0.4)",
                    color: "#00ff88",
                  }}
                >
                  Wager: {wagerAmount} RGD
                </div>
                <div
                  className="px-4 py-2 rounded-xl text-sm font-bold"
                  style={{
                    background: "rgba(255,215,0,0.15)",
                    border: "1px solid rgba(255,215,0,0.4)",
                    color: "#ffd700",
                  }}
                >
                  Prize: {Math.floor(wagerAmount * 1.5 * 0.6)} RGD
                </div>
              </div>
            )}

            {isQuickRace && (
              <div className="flex items-center justify-center gap-3 mb-8">
                <div
                  className="px-4 py-2 rounded-xl text-sm font-bold"
                  style={{
                    background: "rgba(0,255,200,0.12)",
                    border: "1px solid rgba(0,255,200,0.4)",
                    color: "#00ffcc",
                  }}
                >
                  ⚡ Free to Play
                </div>
                <div
                  className="px-4 py-2 rounded-xl text-sm font-bold"
                  style={{
                    background: "rgba(170,0,255,0.12)",
                    border: "1px solid rgba(170,0,255,0.4)",
                    color: "#cc66ff",
                  }}
                >
                  🤖 {BOT_COUNT} AI Opponents
                </div>
              </div>
            )}

            <Button
              onClick={startRace}
              className="w-full max-w-xs h-16 text-xl font-black rounded-2xl shadow-2xl transition-transform hover:scale-105 active:scale-95"
              style={{
                background: "linear-gradient(135deg, #ff2244, #ff6600)",
                border: "none",
                color: "white",
                boxShadow: "0 0 40px rgba(255,34,68,0.6)",
              }}
              data-ocid="btn-start-race"
            >
              <Flag className="w-6 h-6 mr-3" />
              START RACE
            </Button>

            <p className="text-white/30 text-xs mt-4">
              WASD or Arrow keys to steer
            </p>
          </div>
        </div>
      )}

      {/* COUNTDOWN overlay */}
      {countdown !== null && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center"
          style={{ background: "rgba(10,20,40,0.6)" }}
        >
          <div
            className="text-9xl font-black"
            style={{
              color:
                countdown === 1
                  ? "#00ff88"
                  : countdown === 2
                    ? "#ffcc00"
                    : "#ff2244",
              textShadow: `0 0 60px ${countdown === 1 ? "#00ff88" : countdown === 2 ? "#ffcc00" : "#ff2244"}`,
            }}
          >
            {countdown}
          </div>
        </div>
      )}

      {/* RESULTS OVERLAY */}
      {gameState === "finished" && (
        <div
          className="absolute inset-0 z-30 flex items-start sm:items-center justify-center p-4 overflow-y-auto"
          style={{
            background: "rgba(10,20,40,0.88)",
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-6 text-white"
            style={{
              background: "rgba(15,30,55,0.97)",
              border: "1px solid rgba(255,215,0,0.4)",
            }}
          >
            <div className="text-center mb-5">
              <Trophy
                className="w-12 h-12 mx-auto mb-2"
                style={{ color: "#ffd700" }}
              />
              <h2 className="text-2xl font-black" style={{ color: "#ffd700" }}>
                Race Complete!
              </h2>
              {finishOrder[0] === 0 ? (
                <p className="text-green-400 font-bold mt-1">🎉 You Won!</p>
              ) : (
                <p className="text-white/70 mt-1">
                  You finished {posOrdinal(finishOrder.indexOf(0) + 1)}
                </p>
              )}
            </div>

            <div className="space-y-2 mb-5">
              {finishOrder.slice(0, 5).map((colorIdx, rank) => (
                <div
                  key={`finish-${colorIdx}`}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg"
                  style={{
                    background:
                      rank === 0
                        ? "rgba(255,215,0,0.15)"
                        : "rgba(255,255,255,0.05)",
                    border:
                      rank === 0 ? "1px solid rgba(255,215,0,0.4)" : "none",
                  }}
                >
                  <span
                    className="text-lg font-black w-6 text-center"
                    style={{
                      color:
                        rank === 0
                          ? "#ffd700"
                          : rank === 1
                            ? "#c0c0c0"
                            : rank === 2
                              ? "#cd7f32"
                              : "#ffffff88",
                    }}
                  >
                    {rank + 1}
                  </span>
                  <span
                    className="w-4 h-4 rounded-full flex-shrink-0"
                    style={{
                      background: `#${MARBLE_COLORS[colorIdx % MARBLE_COLORS.length].toString(16).padStart(6, "0")}`,
                    }}
                  />
                  <span className="font-semibold text-sm">
                    {COLOR_NAMES[colorIdx]}
                  </span>
                  {rank === 0 && !isQuickRace && (
                    <span className="ml-auto text-yellow-400 text-xs font-bold">
                      +{Math.floor(wagerAmount * 1.5 * 0.6)} RGD
                    </span>
                  )}
                  {rank === 0 && isQuickRace && (
                    <span className="ml-auto text-green-400 text-xs font-bold">
                      🏆 Winner!
                    </span>
                  )}
                </div>
              ))}
            </div>

            <Button
              onClick={resetRace}
              className="w-full h-12 font-bold rounded-xl"
              style={{
                background: "linear-gradient(135deg, #7700ff, #ff2244)",
                border: "none",
                color: "white",
              }}
              data-ocid="btn-race-again"
            >
              Race Again
            </Button>

            {isQuickRace && onBackToLobby && (
              <Button
                onClick={onBackToLobby}
                variant="ghost"
                className="w-full h-10 font-bold rounded-xl mt-2 text-white/70 hover:text-white"
                style={{ border: "1px solid rgba(255,255,255,0.15)" }}
                data-ocid="btn-back-to-lobby-results"
              >
                ← Back to Lobby
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
