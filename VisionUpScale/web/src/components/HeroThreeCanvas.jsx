import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const PARTICLE_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uPointer;
  attribute float aScale;
  attribute float aPhase;
  varying float vAlpha;
  varying float vMix;

  void main() {
    vec3 pos = position;

    // Gentle 3D neural wave propagation across the lattice
    float waveX = sin(pos.x * 0.55 + uTime * 0.85 + aPhase) * 0.32;
    float waveY = cos(pos.z * 0.65 + uTime * 0.72 + aPhase) * 0.28;
    pos.y += waveX + waveY;

    // Subtle pointer attraction/ripple in clip space
    float distToPointer = distance(pos.xz * 0.14, uPointer);
    float ripple = exp(-distToPointer * 1.45) * 0.65;
    pos.y += ripple;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float depthScale = clamp(18.0 / max(-mvPosition.z, 1.0), 0.6, 3.2);
    gl_PointSize = aScale * uPixelRatio * depthScale * (1.0 + ripple * 0.8);

    vAlpha = clamp(0.28 + ripple * 0.55 + (pos.y + 1.2) * 0.18, 0.15, 0.95);
    vMix = clamp((pos.x + 8.0) / 16.0 + ripple * 0.35, 0.0, 1.0);
  }
`;

const PARTICLE_FRAGMENT_SHADER = `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  varying float vAlpha;
  varying float vMix;

  void main() {
    vec2 center = gl_PointCoord - vec2(0.5);
    float dist = length(center);
    if (dist > 0.5) discard;

    float glow = pow(1.0 - dist * 2.0, 2.2);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.0, 0.65, vMix));
    col = mix(col, uColorC, smoothstep(0.6, 1.0, vMix));

    gl_FragColor = vec4(col, glow * vAlpha);
  }
`;

/**
 * HeroThreeCanvas
 * ===============
 * High-performance 60fps Three.js neural lattice & orbital tensor rings
 * rendered on a single WebGL canvas behind the landing hero.
 */
export default function HeroThreeCanvas() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return undefined;
    }

    const getPixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(getPixelRatio());
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      50,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      60
    );
    camera.position.set(0, 1.6, 10.5);

    // 1. GPU-driven Particle Wave Field (single draw call)
    const cols = 42;
    const rows = 28;
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    let ptr = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = (c / (cols - 1) - 0.5) * 18;
        const v = (r / (rows - 1) - 0.5) * 12;
        const idx3 = ptr * 3;
        positions[idx3] = u;
        positions[idx3 + 1] = -1.6;
        positions[idx3 + 2] = v - 2.0;

        scales[ptr] = 2.6 + ((c + r) % 4) * 0.55;
        phases[ptr] = (c * 0.27 + r * 0.41) % (Math.PI * 2);
        ptr++;
      }
    }

    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    particleGeometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const particleMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: getPixelRatio() },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uColorA: { value: new THREE.Color('#6366f1') },
        uColorB: { value: new THREE.Color('#38bdf8') },
        uColorC: { value: new THREE.Color('#ec4899') },
      },
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
    });

    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // 2. Floating Wireframe Neural Tensor Core (right-biased behind hero card)
    const coreGroup = new THREE.Group();
    coreGroup.position.set(3.2, 0.35, -1.6);
    scene.add(coreGroup);

    const icosaGeo = new THREE.IcosahedronGeometry(1.85, 1);
    const icosaWire = new THREE.WireframeGeometry(icosaGeo);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.24,
    });
    const coreWireframe = new THREE.LineSegments(icosaWire, wireMat);
    coreGroup.add(coreWireframe);

    const ringGeoA = new THREE.TorusGeometry(2.55, 0.018, 12, 96);
    const ringMatA = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
    });
    const ringA = new THREE.Mesh(ringGeoA, ringMatA);
    ringA.rotation.x = Math.PI * 0.38;
    coreGroup.add(ringA);

    const ringGeoB = new THREE.TorusGeometry(3.15, 0.014, 12, 96);
    const ringMatB = new THREE.MeshBasicMaterial({
      color: 0xec4899,
      transparent: true,
      opacity: 0.18,
    });
    const ringB = new THREE.Mesh(ringGeoB, ringMatB);
    ringB.rotation.y = Math.PI * 0.32;
    ringB.rotation.x = -Math.PI * 0.22;
    coreGroup.add(ringB);

    // Pointer parallax state (damped lerp in animation loop)
    const pointerTarget = { x: 0, y: 0 };
    const pointerCurrent = { x: 0, y: 0 };

    const handlePointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      pointerTarget.x = Math.max(-1, Math.min(1, nx));
      pointerTarget.y = Math.max(-1, Math.min(1, ny));
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      const pr = getPixelRatio();
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      particleMaterial.uniforms.uPixelRatio.value = pr;
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let isVisible = true;
    let isTabActive = !document.hidden;
    let rafId = null;
    let elapsed = 0;
    let lastTime = performance.now();

    const renderFrame = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.06;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.06;

      particleMaterial.uniforms.uTime.value = elapsed;
      particleMaterial.uniforms.uPointer.value.set(pointerCurrent.x, pointerCurrent.y);

      coreGroup.rotation.y = elapsed * 0.16 + pointerCurrent.x * 0.28;
      coreGroup.rotation.x = Math.sin(elapsed * 0.25) * 0.12 + pointerCurrent.y * 0.18;
      ringA.rotation.z = elapsed * 0.22;
      ringB.rotation.z = -elapsed * 0.14;

      camera.position.x = pointerCurrent.x * 0.45;
      camera.position.y = 1.6 + pointerCurrent.y * 0.25;
      camera.lookAt(0, -0.2, -1.5);

      renderer.render(scene, camera);
    };

    const tick = (now) => {
      if (!isVisible || !isTabActive) {
        rafId = null;
        return;
      }
      renderFrame(now);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (prefersReducedMotion) {
        renderFrame(performance.now());
        return;
      }
      if (rafId === null && isVisible && isTabActive) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = Boolean(entries[0]?.isIntersecting);
        if (isVisible) startLoop();
        else stopLoop();
      },
      { threshold: 0.02 }
    );
    intersectionObserver.observe(container);

    const handleVisibilityChange = () => {
      isTabActive = !document.hidden;
      if (isTabActive) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    startLoop();

    return () => {
      stopLoop();
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();

      particleGeometry.dispose();
      particleMaterial.dispose();
      icosaGeo.dispose();
      icosaWire.dispose();
      wireMat.dispose();
      ringGeoA.dispose();
      ringMatA.dispose();
      ringGeoB.dispose();
      ringMatB.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className="hero-three-canvas" aria-hidden="true" />;
}
