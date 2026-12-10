import { useEffect, useRef, useState } from "react";
import { Pause, Play, Sparkles } from "lucide-react";
import * as THREE from "three";
import type { Theme } from "../hooks/useTheme";

interface FloatingItem {
  mesh: THREE.Object3D;
  baseX: number;
  baseY: number;
  baseZ: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  floatSpeed: number;
  floatAmp: number;
  phase: number;
}

interface ScenePaletteRefs {
  ambientLight: THREE.AmbientLight;
  keyLight: THREE.DirectionalLight;
  warmRimLight: THREE.PointLight;
  goldLight: THREE.PointLight;
  paperMat: THREE.MeshStandardMaterial;
  goldAccentMat: THREE.MeshPhysicalMaterial;
  ribbonMat: THREE.MeshStandardMaterial;
  coverMaterials: THREE.MeshPhysicalMaterial[];
  dustMat: THREE.MeshBasicMaterial;
  renderFrame: () => void;
}

const LIGHT_COVER_COLORS = [0xea580c, 0xf59e0b, 0xfb923c, 0xd97706, 0xfdba74, 0xc2410c];
const DARK_COVER_COLORS = [0xea580c, 0xd97706, 0xf97316, 0xb45309, 0xfb923c, 0x9a3412];

function applySceneTheme(refs: ScenePaletteRefs, theme: Theme) {
  const isDark = theme === "dark";
  refs.ambientLight.color.setHex(isDark ? 0xffedd5 : 0xfff7ed);
  refs.ambientLight.intensity = isDark ? 0.72 : 1.45;

  refs.keyLight.color.setHex(isDark ? 0xfdba74 : 0xfffbeb);
  refs.keyLight.intensity = isDark ? 1.05 : 1.5;

  refs.warmRimLight.color.setHex(isDark ? 0xf97316 : 0xea580c);
  refs.warmRimLight.intensity = isDark ? 1.85 : 1.6;

  refs.goldLight.color.setHex(isDark ? 0xfbbf24 : 0xfacc15);
  refs.goldLight.intensity = isDark ? 1.4 : 1.3;

  refs.paperMat.color.setHex(isDark ? 0xe7ddd0 : 0xfffdf7);
  refs.paperMat.opacity = isDark ? 0.7 : 0.85;

  refs.goldAccentMat.color.setHex(isDark ? 0xfbbf24 : 0xfacc15);
  refs.goldAccentMat.opacity = isDark ? 0.84 : 0.82;

  refs.ribbonMat.color.setHex(isDark ? 0xef4444 : 0xb91c1c);

  const coverPalette = isDark ? DARK_COVER_COLORS : LIGHT_COVER_COLORS;
  refs.coverMaterials.forEach((mat, i) => {
    mat.color.setHex(coverPalette[i % coverPalette.length]);
    mat.opacity = isDark ? 0.56 : 0.68;
  });

  refs.dustMat.color.setHex(isDark ? 0xfbbf24 : 0xf59e0b);
  refs.dustMat.opacity = isDark ? 0.42 : 0.32;
}

export function ThreeFloatingBackground({ theme = "light" }: { theme?: Theme }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneThemeRef = useRef<ScenePaletteRefs | null>(null);
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );
  const [userPaused, setUserPaused] = useState(false);

  const isPaused = prefersReducedMotion || userPaused;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    camera.position.set(0, 0, 18);

    // Warm studio lighting matching Cam - Vàng - Trắng theme
    const ambientLight = new THREE.AmbientLight(0xfff7ed, 1.45);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.5);
    keyLight.position.set(8, 12, 14);
    scene.add(keyLight);

    const warmRimLight = new THREE.PointLight(0xea580c, 1.6, 45);
    warmRimLight.position.set(-10, -6, 8);
    scene.add(warmRimLight);

    const goldLight = new THREE.PointLight(0xfacc15, 1.3, 45);
    goldLight.position.set(10, 6, 6);
    scene.add(goldLight);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const disposableGeometries: THREE.BufferGeometry[] = [];
    const disposableMaterials: THREE.Material[] = [];

    // Shared geometries for closed books
    const closedCoverGeo = new THREE.BoxGeometry(1.06, 1.42, 0.06);
    const closedSpineGeo = new THREE.BoxGeometry(0.1, 1.42, 0.3);
    const closedPagesGeo = new THREE.BoxGeometry(0.98, 1.32, 0.2);
    const labelBandGeo = new THREE.BoxGeometry(0.62, 0.22, 0.02);
    const bookmarkGeo = new THREE.BoxGeometry(0.11, 0.36, 0.02);

    // Shared geometries for open books
    const openWingCoverGeo = new THREE.BoxGeometry(0.95, 1.35, 0.05);
    const openWingPagesGeo = new THREE.BoxGeometry(0.88, 1.26, 0.12);
    const openSpineGeo = new THREE.BoxGeometry(0.14, 1.35, 0.08);

    disposableGeometries.push(
      closedCoverGeo,
      closedSpineGeo,
      closedPagesGeo,
      labelBandGeo,
      bookmarkGeo,
      openWingCoverGeo,
      openWingPagesGeo,
      openSpineGeo
    );

    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xfffdf7,
      roughness: 0.75,
      metalness: 0.0,
      transparent: true,
      opacity: 0.85,
    });
    const goldAccentMat = new THREE.MeshPhysicalMaterial({
      color: 0xfacc15,
      roughness: 0.25,
      metalness: 0.15,
      clearcoat: 0.7,
      transparent: true,
      opacity: 0.82,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.5,
      transparent: true,
      opacity: 0.78,
    });
    disposableMaterials.push(paperMat, goldAccentMat, ribbonMat);

    const coverMaterials = LIGHT_COVER_COLORS.map((color) => {
      const mat = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.32,
        metalness: 0.05,
        clearcoat: 0.65,
        clearcoatRoughness: 0.25,
        transparent: true,
        opacity: 0.68,
      });
      disposableMaterials.push(mat);
      return mat;
    });

    const createClosedBook = (coverMat: THREE.Material) => {
      const book = new THREE.Group();

      const frontCover = new THREE.Mesh(closedCoverGeo, coverMat);
      frontCover.position.set(0.03, 0, 0.12);
      book.add(frontCover);

      const backCover = new THREE.Mesh(closedCoverGeo, coverMat);
      backCover.position.set(0.03, 0, -0.12);
      book.add(backCover);

      const spine = new THREE.Mesh(closedSpineGeo, coverMat);
      spine.position.set(-0.48, 0, 0);
      book.add(spine);

      const pages = new THREE.Mesh(closedPagesGeo, paperMat);
      pages.position.set(0.04, 0, 0);
      book.add(pages);

      // Gold title badge on cover
      const badge = new THREE.Mesh(labelBandGeo, goldAccentMat);
      badge.position.set(0.04, 0.24, 0.16);
      book.add(badge);

      // Ribbon bookmark peeking out the bottom
      const ribbon = new THREE.Mesh(bookmarkGeo, ribbonMat);
      ribbon.position.set(0.22, -0.78, 0.02);
      ribbon.rotation.z = 0.08;
      book.add(ribbon);

      return book;
    };

    const createOpenBook = (coverMat: THREE.Material) => {
      const book = new THREE.Group();

      const spine = new THREE.Mesh(openSpineGeo, coverMat);
      spine.position.set(0, 0, -0.05);
      book.add(spine);

      const leftWing = new THREE.Group();
      leftWing.position.set(-0.04, 0, 0);
      leftWing.rotation.y = 0.38;
      const leftCover = new THREE.Mesh(openWingCoverGeo, coverMat);
      leftCover.position.set(-0.47, 0, -0.02);
      const leftPages = new THREE.Mesh(openWingPagesGeo, paperMat);
      leftPages.position.set(-0.45, 0, 0.06);
      leftWing.add(leftCover, leftPages);
      book.add(leftWing);

      const rightWing = new THREE.Group();
      rightWing.position.set(0.04, 0, 0);
      rightWing.rotation.y = -0.38;
      const rightCover = new THREE.Mesh(openWingCoverGeo, coverMat);
      rightCover.position.set(0.47, 0, -0.02);
      const rightPages = new THREE.Mesh(openWingPagesGeo, paperMat);
      rightPages.position.set(0.45, 0, 0.06);
      rightWing.add(rightCover, rightPages);
      book.add(rightWing);

      return book;
    };

    const items: FloatingItem[] = [];

    // 16 floating 3D books (mix of closed & open) around viewport depth
    const bookCount = 16;
    for (let i = 0; i < bookCount; i++) {
      const coverMat = coverMaterials[i % coverMaterials.length];
      const book = i % 3 === 0 ? createOpenBook(coverMat) : createClosedBook(coverMat);

      const angle = (i / bookCount) * Math.PI * 2;
      const radiusX = 5.6 + (i % 4) * 2.5;
      const radiusY = 3.1 + ((i + 1) % 3) * 2.0;
      const baseX = Math.cos(angle) * radiusX + (Math.random() - 0.5) * 2.0;
      const baseY = Math.sin(angle) * radiusY + (Math.random() - 0.5) * 1.6;
      const baseZ = -2.2 - (i % 5) * 2.0;

      const scale = 0.52 + (i % 4) * 0.14;
      book.scale.setScalar(scale);
      book.position.set(baseX, baseY, baseZ);
      book.rotation.set(
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.9,
        (Math.random() - 0.5) * 0.45
      );

      worldGroup.add(book);
      items.push({
        mesh: book,
        baseX,
        baseY,
        baseZ,
        rotSpeedX: (Math.random() - 0.5) * 0.22,
        rotSpeedY: (Math.random() - 0.5) * 0.34,
        rotSpeedZ: (Math.random() - 0.5) * 0.16,
        floatSpeed: 0.42 + Math.random() * 0.48,
        floatAmp: 0.3 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Subtle warm golden dust motes
    const dustGeo = new THREE.SphereGeometry(0.08, 10, 10);
    disposableGeometries.push(dustGeo);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.32,
    });
    disposableMaterials.push(dustMat);

    for (let i = 0; i < 28; i++) {
      const dot = new THREE.Mesh(dustGeo, dustMat);
      const baseX = (Math.random() - 0.5) * 26;
      const baseY = (Math.random() - 0.5) * 15;
      const baseZ = -1 - Math.random() * 10;
      dot.position.set(baseX, baseY, baseZ);
      dot.scale.setScalar(0.6 + Math.random() * 1.0);
      worldGroup.add(dot);
      items.push({
        mesh: dot,
        baseX,
        baseY,
        baseZ,
        rotSpeedX: 0,
        rotSpeedY: 0,
        rotSpeedZ: 0,
        floatSpeed: 0.35 + Math.random() * 0.6,
        floatAmp: 0.25 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
      });
    }

    let targetMouseX = 0;
    let targetMouseY = 0;
    const onPointerMove = (e: PointerEvent) => {
      targetMouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetMouseY = -(e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const paletteRefs: ScenePaletteRefs = {
      ambientLight,
      keyLight,
      warmRimLight,
      goldLight,
      paperMat,
      goldAccentMat,
      ribbonMat,
      coverMaterials,
      dustMat,
      renderFrame: () => renderer.render(scene, camera),
    };
    applySceneTheme(paletteRefs, themeRef.current);
    sceneThemeRef.current = paletteRefs;

    renderer.render(scene, camera);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden || isPaused) {
        lastTime = now;
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      elapsed += dt;

      camera.position.x += (targetMouseX * 1.15 - camera.position.x) * 0.04;
      camera.position.y += (targetMouseY * 0.75 - camera.position.y) * 0.04;
      camera.lookAt(0, 0, -3);

      for (const item of items) {
        item.mesh.position.y =
          item.baseY + Math.sin(elapsed * item.floatSpeed + item.phase) * item.floatAmp;
        item.mesh.position.x =
          item.baseX + Math.cos(elapsed * item.floatSpeed * 0.7 + item.phase) * (item.floatAmp * 0.45);
        item.mesh.rotation.x += item.rotSpeedX * dt;
        item.mesh.rotation.y += item.rotSpeedY * dt;
        item.mesh.rotation.z += item.rotSpeedZ * dt;
      }

      renderer.render(scene, camera);
    };

    if (!isPaused) {
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      sceneThemeRef.current = null;
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      for (const geo of disposableGeometries) geo.dispose();
      for (const mat of disposableMaterials) mat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isPaused]);

  useEffect(() => {
    const refs = sceneThemeRef.current;
    if (!refs) return;
    applySceneTheme(refs, theme);
    refs.renderFrame();
  }, [theme]);

  return (
    <>
      <div className="three-bg-layer" aria-hidden="true">
        <div className="three-bg-aurora" />
        <div ref={containerRef} className="three-bg-canvas" />
      </div>

      <button
        type="button"
        className="three-bg-toggle"
        onClick={() => setUserPaused((p) => !p)}
        aria-label={isPaused ? "Bật chuyển động nền 3D" : "Tạm dừng chuyển động nền 3D"}
        title={isPaused ? "Bật nền 3D" : "Tạm dừng nền 3D"}
      >
        <Sparkles size={14} aria-hidden="true" />
        <span>{isPaused ? "Bật 3D" : "Dừng 3D"}</span>
        {isPaused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
      </button>
    </>
  );
}
