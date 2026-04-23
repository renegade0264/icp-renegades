import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";

// --- Procedural basketball texture ---
function createBasketballTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Base orange gradient
  const baseGrad = ctx.createRadialGradient(
    size * 0.38,
    size * 0.35,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.62,
  );
  baseGrad.addColorStop(0, "#f07030");
  baseGrad.addColorStop(0.3, "#e05c18");
  baseGrad.addColorStop(0.7, "#c94e10");
  baseGrad.addColorStop(1, "#a83d08");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Pebble texture: subtle random noise dots
  ctx.globalAlpha = 0.07;
  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 2.5 + 0.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = Math.random() > 0.5 ? "#000" : "#fff";
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Black seam lines — standard basketball pattern
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 14;
  ctx.lineCap = "round";

  // Horizontal center seam
  ctx.beginPath();
  ctx.moveTo(0, size / 2);
  ctx.bezierCurveTo(
    size * 0.25,
    size * 0.42,
    size * 0.75,
    size * 0.58,
    size,
    size / 2,
  );
  ctx.stroke();

  // Second horizontal seam (slightly below)
  ctx.beginPath();
  ctx.moveTo(0, size / 2 + 14);
  ctx.bezierCurveTo(
    size * 0.25,
    size * 0.435,
    size * 0.75,
    size * 0.595,
    size,
    size / 2 + 14,
  );
  ctx.stroke();

  // Vertical center seam
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.bezierCurveTo(
    size * 0.42,
    size * 0.25,
    size * 0.58,
    size * 0.75,
    size / 2,
    size,
  );
  ctx.stroke();

  // Second vertical seam
  ctx.beginPath();
  ctx.moveTo(size / 2 + 14, 0);
  ctx.bezierCurveTo(
    size * 0.435,
    size * 0.25,
    size * 0.595,
    size * 0.75,
    size / 2 + 14,
    size,
  );
  ctx.stroke();

  // Curved seam — upper left arc
  ctx.beginPath();
  ctx.moveTo(size * 0.15, 0);
  ctx.bezierCurveTo(
    size * 0.35,
    size * 0.25,
    size * 0.65,
    size * 0.75,
    size * 0.85,
    size,
  );
  ctx.stroke();

  // Curved seam — upper right arc
  ctx.beginPath();
  ctx.moveTo(size * 0.85, 0);
  ctx.bezierCurveTo(
    size * 0.65,
    size * 0.25,
    size * 0.35,
    size * 0.75,
    size * 0.15,
    size,
  );
  ctx.stroke();

  // Subtle specular highlight
  const specGrad = ctx.createRadialGradient(
    size * 0.35,
    size * 0.28,
    0,
    size * 0.42,
    size * 0.38,
    size * 0.28,
  );
  specGrad.addColorStop(0, "rgba(255,220,180,0.22)");
  specGrad.addColorStop(1, "rgba(255,180,100,0)");
  ctx.fillStyle = specGrad;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

// --- Roughness map ---
function createRoughnessTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#888888";
  ctx.fillRect(0, 0, size, size);

  // Pebble bumps = slightly lower roughness (shinier bumps)
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 3 + 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(180,180,180,${Math.random() * 0.4 + 0.1})`;
    ctx.fill();
  }

  return new THREE.CanvasTexture(canvas);
}

// --- Scene setup ---
function buildScene(canvas: HTMLCanvasElement): {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ball: THREE.Mesh;
  ambientOrange: THREE.PointLight;
  dispose: () => void;
} {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111111);

  // Subtle fog for depth
  scene.fog = new THREE.Fog(0x111111, 15, 40);

  const camera = new THREE.PerspectiveCamera(
    42,
    window.innerWidth / window.innerHeight,
    0.1,
    100,
  );
  camera.position.set(0, 0, 7);

  // --- Lights ---
  // Key light from upper-right (warm)
  const keyLight = new THREE.DirectionalLight(0xffd090, 2.8);
  keyLight.position.set(4, 6, 5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 30;
  scene.add(keyLight);

  // Fill light from left (cool-neutral)
  const fillLight = new THREE.DirectionalLight(0xc0d4ff, 0.6);
  fillLight.position.set(-5, 2, 3);
  scene.add(fillLight);

  // Ambient
  const ambientLight = new THREE.AmbientLight(0x221810, 1.2);
  scene.add(ambientLight);

  // Orange glow point light (intensity driven by spin speed)
  const ambientOrange = new THREE.PointLight(0xff6010, 0.3, 18);
  ambientOrange.position.set(0, 0, 4);
  scene.add(ambientOrange);

  // Rim back light (cool rim)
  const rimLight = new THREE.DirectionalLight(0x2050ff, 0.35);
  rimLight.position.set(-2, -3, -5);
  scene.add(rimLight);

  // --- Floor ---
  const floorGeo = new THREE.PlaneGeometry(30, 30);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x1a1008,
    roughness: 0.92,
    metalness: 0.0,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.8;
  floor.receiveShadow = true;
  scene.add(floor);

  // Court line markings on floor
  const lineCanvas = document.createElement("canvas");
  lineCanvas.width = 512;
  lineCanvas.height = 512;
  const lc = lineCanvas.getContext("2d")!;
  lc.fillStyle = "#1a1008";
  lc.fillRect(0, 0, 512, 512);
  lc.strokeStyle = "#2a1c0a";
  lc.lineWidth = 3;
  // Center circle
  lc.beginPath();
  lc.arc(256, 256, 120, 0, Math.PI * 2);
  lc.stroke();
  // Outer ring
  lc.beginPath();
  lc.arc(256, 256, 180, 0, Math.PI * 2);
  lc.stroke();
  // Center line
  lc.beginPath();
  lc.moveTo(0, 256);
  lc.lineTo(512, 256);
  lc.stroke();
  const courtTex = new THREE.CanvasTexture(lineCanvas);
  courtTex.repeat.set(1, 1);
  const floorOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshStandardMaterial({
      map: courtTex,
      transparent: true,
      opacity: 0.7,
      roughness: 0.95,
    }),
  );
  floorOverlay.rotation.x = -Math.PI / 2;
  floorOverlay.position.y = -2.79;
  floorOverlay.receiveShadow = true;
  scene.add(floorOverlay);

  // --- Basketball shadow blob ---
  const shadowGeo = new THREE.CircleGeometry(1.05, 32);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.45,
  });
  const shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.set(0, -2.77, 0);
  scene.add(shadowBlob);

  // --- Basketball ---
  const ballGeo = new THREE.SphereGeometry(1.5, 64, 64);
  const ballTex = createBasketballTexture();
  const roughTex = createRoughnessTexture();
  const ballMat = new THREE.MeshStandardMaterial({
    map: ballTex,
    roughnessMap: roughTex,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.6,
  });
  const ball = new THREE.Mesh(ballGeo, ballMat);
  ball.castShadow = true;
  ball.position.set(0, 0, 0);
  scene.add(ball);

  // Background vignette — dark gradient plane behind ball
  const bgGeo = new THREE.PlaneGeometry(30, 20);
  const bgCanvas = document.createElement("canvas");
  bgCanvas.width = 512;
  bgCanvas.height = 512;
  const bgCtx = bgCanvas.getContext("2d")!;
  const bgGrad = bgCtx.createRadialGradient(256, 256, 60, 256, 256, 300);
  bgGrad.addColorStop(0, "#1e1208");
  bgGrad.addColorStop(0.5, "#141010");
  bgGrad.addColorStop(1, "#0a0a0a");
  bgCtx.fillStyle = bgGrad;
  bgCtx.fillRect(0, 0, 512, 512);
  const bgTex = new THREE.CanvasTexture(bgCanvas);
  const bgMesh = new THREE.Mesh(
    bgGeo,
    new THREE.MeshBasicMaterial({ map: bgTex }),
  );
  bgMesh.position.z = -8;
  scene.add(bgMesh);

  const dispose = () => {
    ballTex.dispose();
    roughTex.dispose();
    courtTex.dispose();
    bgTex.dispose();
    ballGeo.dispose();
    ballMat.dispose();
    floorGeo.dispose();
    floorMat.dispose();
    renderer.dispose();
  };

  return { renderer, scene, camera, ball, ambientOrange, dispose };
}

// --- RPM calculation ---
function calcRPM(angularVelocity: { x: number; y: number }): number {
  const radPerSec = Math.sqrt(angularVelocity.x ** 2 + angularVelocity.y ** 2);
  return Math.round((radPerSec / (Math.PI * 2)) * 60);
}

// --- Main Component ---
export default function BasketballScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ReturnType<typeof buildScene> | null>(null);
  const animFrameRef = useRef<number>(0);
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const velocityRef = useRef({ x: 0.004, y: 0.007 }); // gentle auto-spin on load
  const [rpm, setRpm] = useState(0);
  const [hintVisible, setHintVisible] = useState(true);
  const [hasInteracted, setHasInteracted] = useState(false);
  const rpmUpdateRef = useRef<number>(0);

  // Build scene once
  useEffect(() => {
    if (!canvasRef.current) return;
    const s = buildScene(canvasRef.current);
    sceneRef.current = s;

    const onResize = () => {
      s.camera.aspect = window.innerWidth / window.innerHeight;
      s.camera.updateProjectionMatrix();
      s.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", onResize);

    // Animation loop
    const loop = () => {
      animFrameRef.current = requestAnimationFrame(loop);
      const vel = velocityRef.current;

      // Apply deceleration
      const friction = dragRef.current.active ? 1.0 : 0.972;
      vel.x *= friction;
      vel.y *= friction;

      // Clamp minimum to prevent jitter near zero
      if (Math.abs(vel.x) < 0.0001) vel.x = 0;
      if (Math.abs(vel.y) < 0.0001) vel.y = 0;

      // Rotate ball
      s.ball.rotation.y += vel.y;
      s.ball.rotation.x += vel.x;

      // Drive glow intensity from speed
      const speed = Math.sqrt(vel.x ** 2 + vel.y ** 2);
      s.ambientOrange.intensity = Math.min(speed * 60, 3.5);
      s.ambientOrange.distance = 10 + speed * 80;

      // Throttle RPM update to every ~10 frames
      rpmUpdateRef.current++;
      if (rpmUpdateRef.current % 10 === 0) {
        setRpm(calcRPM(vel));
      }

      s.renderer.render(s.scene, s.camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      window.removeEventListener("resize", onResize);
      s.dispose();
    };
  }, []);

  // --- Pointer/touch handlers ---
  const onPointerDown = useCallback(
    (clientX: number, clientY: number) => {
      dragRef.current.active = true;
      dragRef.current.lastX = clientX;
      dragRef.current.lastY = clientY;
      if (!hasInteracted) {
        setHasInteracted(true);
        setHintVisible(false);
      }
    },
    [hasInteracted],
  );

  const onPointerMove = useCallback((clientX: number, clientY: number) => {
    if (!dragRef.current.active) return;
    const dx = clientX - dragRef.current.lastX;
    const dy = clientY - dragRef.current.lastY;
    dragRef.current.lastX = clientX;
    dragRef.current.lastY = clientY;
    velocityRef.current.y = dx * 0.012;
    velocityRef.current.x = dy * 0.012;
  }, []);

  const onPointerUp = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  // Mouse events
  const handleMouseDown = (e: React.MouseEvent) =>
    onPointerDown(e.clientX, e.clientY);
  const handleMouseMove = (e: React.MouseEvent) =>
    onPointerMove(e.clientX, e.clientY);
  const handleMouseUp = () => onPointerUp();
  const handleMouseLeave = () => onPointerUp();

  // Touch events
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    onPointerDown(t.clientX, t.clientY);
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    const t = e.touches[0];
    onPointerMove(t.clientX, t.clientY);
  };
  const handleTouchEnd = () => onPointerUp();

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        position: "relative",
        overflow: "hidden",
        background: "#111111",
        cursor: dragRef.current.active ? "grabbing" : "grab",
      }}
      data-ocid="basketball.canvas_target"
    >
      <canvas
        ref={canvasRef}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          touchAction: "none",
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      />

      {/* Hint overlay */}
      {hintVisible && (
        <div
          className="hint-fade"
          style={{
            position: "absolute",
            top: "2rem",
            left: "2rem",
            color: "rgba(200,170,130,0.55)",
            fontFamily: "var(--font-display, SpaceGrotesk, sans-serif)",
            fontSize: "0.95rem",
            letterSpacing: "0.06em",
            fontWeight: 400,
            pointerEvents: "none",
            userSelect: "none",
          }}
          data-ocid="basketball.hint_label"
        >
          Drag to spin
        </div>
      )}

      {/* RPM display */}
      {rpm > 0 && (
        <div
          className="rpm-appear"
          style={{
            position: "absolute",
            bottom: "2.5rem",
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "0.35rem",
            pointerEvents: "none",
            userSelect: "none",
          }}
          data-ocid="basketball.rpm_display"
        >
          {/* Arc decoration */}
          <svg
            width="100"
            height="18"
            viewBox="0 0 100 18"
            fill="none"
            aria-hidden="true"
            role="presentation"
          >
            <path
              d="M10 14 Q50 2 90 14"
              stroke="rgba(220,140,60,0.35)"
              strokeWidth="1.5"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
          <span
            style={{
              color: "rgba(240,180,100,0.80)",
              fontFamily: "var(--font-display, SpaceGrotesk, sans-serif)",
              fontSize: "1.1rem",
              fontWeight: 500,
              letterSpacing: "0.12em",
            }}
          >
            {rpm} RPM
          </span>
        </div>
      )}
    </div>
  );
}
