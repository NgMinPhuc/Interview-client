import { useEffect, useRef } from 'react';
import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  QuadraticBezierCurve3,
  Scene,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';

export type PipelineStage = 'cv' | 'interview' | 'rag';

interface Hero3DCanvasProps {
  theme: 'light' | 'dark';
  activeStage: PipelineStage;
  onFallback?: () => void;
}

const STAGE_X: Record<PipelineStage, number> = {
  cv: -2.0,
  interview: 0,
  rag: 2.0,
};

export default function Hero3DCanvas({ theme, activeStage, onFallback }: Hero3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<PipelineStage>(activeStage);
  const themeRef = useRef<'light' | 'dark'>(theme);
  const onFallbackRef = useRef(onFallback);

  useEffect(() => {
    stageRef.current = activeStage;
  }, [activeStage]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    onFallbackRef.current = onFallback;
  }, [onFallback]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onFallbackRef.current?.();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(container.clientWidth || 480, container.clientHeight || 240);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      onFallbackRef.current?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    const scene = new Scene();
    const width = container.clientWidth || 480;
    const height = container.clientHeight || 240;
    const camera = new PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 6.4);

    // Lighting
    const ambient = new AmbientLight(0xffffff, 0.75);
    scene.add(ambient);

    const keyLight = new DirectionalLight(0x93c5fd, 1.6);
    keyLight.position.set(4, 5, 6);
    scene.add(keyLight);

    const rimLight = new PointLight(0x34d399, 2.2, 16);
    rimLight.position.set(3.2, -1.2, 3.2);
    scene.add(rimLight);

    const fillLight = new PointLight(0x6366f1, 1.8, 16);
    fillLight.position.set(-3.5, 1.5, 2.8);
    scene.add(fillLight);

    const root = new Group();
    scene.add(root);

    // Track disposable resources
    const geometries: BufferGeometry[] = [];
    const materials: Array<{ dispose: () => void }> = [];
    const trackGeo = <T extends BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends { dispose: () => void }>(m: T): T => {
      materials.push(m);
      return m;
    };

    // --- Node 1: CV & JD Layered Cards (left) ---
    const cvGroup = new Group();
    cvGroup.position.set(-2.0, 0, 0);
    root.add(cvGroup);

    const cardGeo = trackGeo(new BoxGeometry(0.92, 1.18, 0.06));
    const cardMatBack = trackMat(
      new MeshPhysicalMaterial({
        color: 0x3b82f6,
        metalness: 0.15,
        roughness: 0.25,
        transparent: true,
        opacity: 0.45,
      }),
    );
    const cardMatFront = trackMat(
      new MeshPhysicalMaterial({
        color: 0x60a5fa,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.35,
        metalness: 0.2,
        roughness: 0.2,
        transparent: true,
        opacity: 0.88,
      }),
    );
    const cardBack = new Mesh(cardGeo, cardMatBack);
    cardBack.position.set(-0.12, -0.08, -0.14);
    cardBack.rotation.z = 0.08;
    const cardFront = new Mesh(cardGeo, cardMatFront);
    cardFront.rotation.y = 0.22;
    cvGroup.add(cardBack, cardFront);

    const cvRingGeo = trackGeo(new TorusGeometry(0.84, 0.018, 12, 48));
    const cvRingMat = trackMat(
      new MeshStandardMaterial({
        color: 0x93c5fd,
        emissive: 0x3b82f6,
        emissiveIntensity: 0.6,
        roughness: 0.3,
      }),
    );
    const cvRing = new Mesh(cvRingGeo, cvRingMat);
    cvRing.rotation.x = Math.PI / 2.6;
    cvGroup.add(cvRing);

    // --- Node 2: Adaptive Interview Core (center) ---
    const coreGroup = new Group();
    coreGroup.position.set(0, 0.08, 0.15);
    root.add(coreGroup);

    const coreGeo = trackGeo(new IcosahedronGeometry(0.66, 0));
    const coreMat = trackMat(
      new MeshPhysicalMaterial({
        color: 0x818cf8,
        emissive: 0x3730a3,
        emissiveIntensity: 0.45,
        metalness: 0.35,
        roughness: 0.18,
        flatShading: true,
      }),
    );
    const coreMesh = new Mesh(coreGeo, coreMat);
    coreGroup.add(coreMesh);

    const wireGeo = trackGeo(new IcosahedronGeometry(0.76, 0));
    const wireMat = trackMat(
      new MeshStandardMaterial({
        color: 0xc7d2fe,
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      }),
    );
    const wireMesh = new Mesh(wireGeo, wireMat);
    coreGroup.add(wireMesh);

    const orbit1Geo = trackGeo(new TorusGeometry(1.02, 0.02, 12, 64));
    const orbit1Mat = trackMat(
      new MeshStandardMaterial({
        color: 0x60a5fa,
        emissive: 0x2563eb,
        emissiveIntensity: 0.55,
      }),
    );
    const orbit1 = new Mesh(orbit1Geo, orbit1Mat);
    orbit1.rotation.set(Math.PI / 3, 0.25, 0);
    coreGroup.add(orbit1);

    const orbit2Geo = trackGeo(new TorusGeometry(1.16, 0.015, 12, 64));
    const orbit2Mat = trackMat(
      new MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x059669,
        emissiveIntensity: 0.55,
      }),
    );
    const orbit2 = new Mesh(orbit2Geo, orbit2Mat);
    orbit2.rotation.set(-Math.PI / 3.2, -0.4, 0.3);
    coreGroup.add(orbit2);

    // --- Node 3: Grounded RAG Citations (right) ---
    const ragGroup = new Group();
    ragGroup.position.set(2.0, 0, 0);
    root.add(ragGroup);

    const crystalGeo = trackGeo(new OctahedronGeometry(0.58, 0));
    const crystalMat = trackMat(
      new MeshPhysicalMaterial({
        color: 0x34d399,
        emissive: 0x047857,
        emissiveIntensity: 0.45,
        metalness: 0.25,
        roughness: 0.16,
        flatShading: true,
      }),
    );
    const crystalMesh = new Mesh(crystalGeo, crystalMat);
    ragGroup.add(crystalMesh);

    const waferGeo = trackGeo(new BoxGeometry(0.86, 0.08, 0.62));
    const waferMat = trackMat(
      new MeshStandardMaterial({
        color: 0x6ee7b7,
        emissive: 0x059669,
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.72,
      }),
    );
    const wafer1 = new Mesh(waferGeo, waferMat);
    wafer1.position.set(0, -0.68, 0);
    const wafer2 = new Mesh(waferGeo, waferMat);
    wafer2.position.set(0, -0.84, 0);
    wafer2.scale.set(0.82, 1, 0.82);
    ragGroup.add(wafer1, wafer2);

    // --- Connecting Pipeline Curves & Flowing Data Particles ---
    const curveLeft = new QuadraticBezierCurve3(
      new Vector3(-1.45, 0.05, 0),
      new Vector3(-0.95, 0.48, 0.25),
      new Vector3(-0.55, 0.12, 0.12),
    );
    const curveRight = new QuadraticBezierCurve3(
      new Vector3(0.55, 0.12, 0.12),
      new Vector3(1.0, -0.36, 0.25),
      new Vector3(1.48, 0.02, 0),
    );

    const lineMatLeft = trackMat(
      new LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.45 }),
    );
    const lineMatRight = trackMat(
      new LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.45 }),
    );
    const lineGeoLeft = trackGeo(new BufferGeometry().setFromPoints(curveLeft.getPoints(28)));
    const lineGeoRight = trackGeo(new BufferGeometry().setFromPoints(curveRight.getPoints(28)));
    root.add(new Line(lineGeoLeft, lineMatLeft), new Line(lineGeoRight, lineMatRight));

    const PARTICLE_COUNT = 24;
    const particlePositions = new Float32Array(PARTICLE_COUNT * 3);
    const particleGeo = trackGeo(new BufferGeometry());
    particleGeo.setAttribute('position', new BufferAttribute(particlePositions, 3));
    const particleMat = trackMat(
      new PointsMaterial({
        color: 0x93c5fd,
        size: 0.085,
        transparent: true,
        opacity: 0.9,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    const particles = new Points(particleGeo, particleMat);
    root.add(particles);

    // Interaction state
    const pointer = { x: 0, y: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    };
    const handlePointerLeave = () => {
      pointer.x = 0;
      pointer.y = 0;
    };
    container.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    let scrollProgress = 0;
    const handleScroll = () => {
      scrollProgress = Math.min(window.scrollY / 600, 1);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    // ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(entry.contentRect.width, 1);
      const h = Math.max(entry.contentRect.height, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // IntersectionObserver to pause rendering when off-screen
    let isVisible = true;
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    intersectionObserver.observe(container);

    const tempVec = new Vector3();
    const darkAccent = new Color(0x60a5fa);
    const lightAccent = new Color(0x93c5fd);

    let rafId = 0;
    const startTime = performance.now();

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      if (!isVisible) return;

      const t = (now - startTime) * 0.001;
      const active = stageRef.current;

      // Theme lighting tweak
      const isDark = themeRef.current === 'dark';
      ambient.intensity = isDark ? 0.65 : 0.85;
      particleMat.color.copy(isDark ? darkAccent : lightAccent);

      // Smooth pointer parallax + scroll-linked rotation
      const targetRotY = pointer.x * 0.22 + scrollProgress * 0.45;
      const targetRotX = pointer.y * 0.14 - scrollProgress * 0.18;
      root.rotation.y += (targetRotY - root.rotation.y) * 0.06;
      root.rotation.x += (targetRotX - root.rotation.x) * 0.06;

      // Subtle camera focus toward active stage
      const targetCamX = STAGE_X[active] * 0.18;
      camera.position.x += (targetCamX - camera.position.x) * 0.05;
      camera.lookAt(0, 0, 0);

      // Node autonomous motion & active highlight scaling
      const cvTargetScale = active === 'cv' ? 1.14 : 0.96;
      const coreTargetScale = active === 'interview' ? 1.14 : 0.96;
      const ragTargetScale = active === 'rag' ? 1.14 : 0.96;

      cvGroup.scale.lerp(tempVec.set(cvTargetScale, cvTargetScale, cvTargetScale), 0.08);
      coreGroup.scale.lerp(tempVec.set(coreTargetScale, coreTargetScale, coreTargetScale), 0.08);
      ragGroup.scale.lerp(tempVec.set(ragTargetScale, ragTargetScale, ragTargetScale), 0.08);

      cvGroup.position.y = Math.sin(t * 1.4) * 0.1;
      cardFront.rotation.y = 0.22 + Math.sin(t * 0.9) * 0.12;
      cvRing.rotation.z = t * 0.55;

      coreGroup.position.y = 0.08 + Math.sin(t * 1.2 + 1.1) * 0.1;
      coreMesh.rotation.y = t * 0.45;
      coreMesh.rotation.x = t * 0.22;
      wireMesh.rotation.y = -t * 0.3;
      orbit1.rotation.z = t * 0.65;
      orbit2.rotation.z = -t * 0.5;

      ragGroup.position.y = Math.sin(t * 1.5 + 2.2) * 0.1;
      crystalMesh.rotation.y = -t * 0.55;
      wafer1.rotation.y = t * 0.25;
      wafer2.rotation.y = -t * 0.25;

      // Update flowing data particles along both curves
      const posAttr = particleGeo.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const half = PARTICLE_COUNT / 2;
        const isFirst = i < half;
        const idx = isFirst ? i : i - half;
        const u = ((t * 0.35 + idx / half) % 1 + 1) % 1;
        const pt = (isFirst ? curveLeft : curveRight).getPoint(u, tempVec);
        posAttr.setXYZ(i, pt.x, pt.y, pt.z);
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('scroll', handleScroll);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className="h-full w-full" aria-hidden="true" />;
}
