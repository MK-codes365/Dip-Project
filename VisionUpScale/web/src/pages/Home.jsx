/**
 * Home Page
 * =========
 * Modern 60fps landing page powered by Three.js WebGL neural lattice,
 * GSAP + ScrollTrigger choreography, and an interactive 4x laser scan showcase.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Sparkles,
  Shield,
  Zap,
  Brain,
  Download,
  Eye,
  Code,
  Cpu,
  ArrowRight,
  CheckCircle,
  Upload,
  SlidersHorizontal,
} from 'lucide-react';
import HeroThreeCanvas from '../components/HeroThreeCanvas';
import './Home.css';

gsap.registerPlugin(ScrollTrigger);

const SHOWCASE_SAMPLES = [
  { id: 'hero', label: 'Cyber Portrait', src: '/images/hero.png', lr: '256×256', hr: '1024×1024' },
  { id: 'bg1', label: 'Scenic Detail', src: '/images/bg1.png', lr: '256×256', hr: '1024×1024' },
  { id: 'bg2', label: 'Fine Texture', src: '/images/bg2.png', lr: '256×256', hr: '1024×1024' },
];

const STATS = [
  { target: 4, suffix: '×', decimals: 0, label: 'Spatial Upscaling' },
  { target: 23, suffix: '', decimals: 0, label: 'RRDB Residual Blocks' },
  { target: 16.7, suffix: 'M', decimals: 1, label: 'Generator Parameters' },
  { target: 0, suffix: '', decimals: 0, label: 'Server Uploads' },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Load Any Image Locally',
    description:
      'Drop PNG, JPEG, or WebP files straight into the studio. Images stay strictly inside browser memory—never uploaded.',
  },
  {
    step: '02',
    title: '96×96 Tiled ONNX WASM',
    description:
      'ONNX Runtime Web executes the 23-RRDB ESRGAN graph across padded tiles using multi-threaded WebAssembly SIMD.',
  },
  {
    step: '03',
    title: '4× Output & Live Benchmark',
    description:
      'Inspect crisp textures with the comparison slider, 5× error heatmap, and real PSNR / SSIM metrics vs. Bicubic.',
  },
];

const FEATURES = [
  {
    icon: Brain,
    title: '4× ESRGAN Super-Resolution',
    description:
      '23-RRDB generator (16.7M parameters) exported to ONNX opset 17 with zero silent fallbacks.',
  },
  {
    icon: Shield,
    title: '100% Client-Side Privacy',
    description:
      'Images never leave your device. Self-hosted WebAssembly binaries run locally in your browser.',
  },
  {
    icon: Zap,
    title: 'Classical DIP Baselines',
    description:
      'Compare Nearest-Neighbor, Bilinear, and 4×4 Keys Bicubic convolution side-by-side.',
  },
  {
    icon: Cpu,
    title: 'Live PSNR / SSIM Benchmark',
    description:
      '4× downsample any image, reconstruct with all 4 methods, and measure MSE, PSNR, and SSIM.',
  },
  {
    icon: Eye,
    title: 'Error Heatmap & Slider',
    description:
      'Inspect fine texture differences using the interactive slider and 5× pixel error heatmaps.',
  },
  {
    icon: Download,
    title: 'Real IndexedDB History',
    description:
      'Every run is stored locally so Dashboard, Gallery, History, and Analytics reflect real measurements.',
  },
];

export default function Home() {
  const pageRef = useRef(null);
  const showcaseCardRef = useRef(null);
  const scanViewportRef = useRef(null);
  const hdLayerRef = useRef(null);
  const beamRef = useRef(null);
  const scanTweenRef = useRef(null);
  const scanStateRef = useRef({ pct: 52 });
  const quickTiltRef = useRef({ rx: null, ry: null });
  const [activeSampleIdx, setActiveSampleIdx] = useState(0);

  const activeSample = SHOWCASE_SAMPLES[activeSampleIdx];

  const applyScanPosition = useCallback((pct) => {
    const clamped = Math.max(4, Math.min(96, pct));
    scanStateRef.current.pct = clamped;

    if (hdLayerRef.current) {
      hdLayerRef.current.style.clipPath = `inset(0 0 0 ${clamped}%)`;
    }
    if (beamRef.current && scanViewportRef.current) {
      const width = scanViewportRef.current.clientWidth || 1;
      const px = (clamped / 100) * width;
      beamRef.current.style.transform = `translate3d(${px}px, 0, 0)`;
    }
  }, []);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    applyScanPosition(52);

    const ctx = gsap.context(() => {
      if (!prefersReducedMotion) {
        // 1. Staggered 60fps hero entrance timeline
        const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } });
        heroTl
          .from('.hero-badge-modern', {
            y: 18,
            opacity: 0,
            duration: 0.55,
            clearProps: 'transform,opacity',
          })
          .from(
            '.hero-title-line',
            {
              y: 34,
              opacity: 0,
              duration: 0.65,
              stagger: 0.1,
              clearProps: 'transform,opacity',
            },
            '-=0.32'
          )
          .from(
            '.hero-description-modern',
            {
              y: 22,
              opacity: 0,
              duration: 0.55,
              clearProps: 'transform,opacity',
            },
            '-=0.35'
          )
          .from(
            '.hero-buttons-modern',
            {
              y: 18,
              opacity: 0,
              duration: 0.5,
              clearProps: 'transform,opacity',
            },
            '-=0.32'
          )
          .from(
            '.hero-trust-pill',
            {
              y: 12,
              opacity: 0,
              duration: 0.4,
              stagger: 0.08,
              clearProps: 'transform,opacity',
            },
            '-=0.28'
          )
          .from(
            '.hero-showcase-card',
            {
              y: 32,
              scale: 0.96,
              opacity: 0,
              duration: 0.75,
              clearProps: 'transform,opacity',
            },
            '-=0.65'
          );

        // 2. Smooth 3D card tilt setters (GPU transform only)
        if (showcaseCardRef.current) {
          quickTiltRef.current.rx = gsap.quickTo(showcaseCardRef.current, 'rotateX', {
            duration: 0.35,
            ease: 'power3.out',
          });
          quickTiltRef.current.ry = gsap.quickTo(showcaseCardRef.current, 'rotateY', {
            duration: 0.35,
            ease: 'power3.out',
          });
        }

        // 3. Auto laser-scan sweep inside the showcase preview
        scanStateRef.current.pct = 20;
        scanTweenRef.current = gsap.to(scanStateRef.current, {
          pct: 80,
          duration: 2.8,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
          onUpdate: () => applyScanPosition(scanStateRef.current.pct),
        });

        // 4. Stat counters on scroll
        gsap.utils.toArray('.stat-value-modern').forEach((el) => {
          const target = Number(el.dataset.target || 0);
          const decimals = Number(el.dataset.decimals || 0);
          const suffix = el.dataset.suffix || '';
          const counter = { val: 0 };

          gsap.from(el.closest('.stat-card-modern'), {
            y: 24,
            opacity: 0,
            duration: 0.55,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: '.stats-section-modern',
              start: 'top 85%',
              once: true,
            },
          });

          gsap.to(counter, {
            val: target,
            duration: 1.25,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: '.stats-section-modern',
              start: 'top 85%',
              once: true,
            },
            onUpdate: () => {
              const formatted =
                decimals > 0 ? counter.val.toFixed(decimals) : Math.round(counter.val);
              el.textContent = `${formatted}${suffix}`;
            },
          });
        });

        // 5. Pipeline steps stagger
        gsap.from('.pipeline-step-card', {
          y: 30,
          opacity: 0,
          duration: 0.6,
          stagger: 0.12,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.pipeline-grid',
            start: 'top 84%',
            once: true,
          },
        });

        // 6. Features spotlight grid stagger
        gsap.from('.spotlight-card', {
          y: 30,
          opacity: 0,
          duration: 0.55,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.features-grid-modern',
            start: 'top 84%',
            once: true,
          },
        });

        // 7. Final CTA card reveal
        gsap.from('.cta-card-modern', {
          y: 32,
          scale: 0.98,
          opacity: 0,
          duration: 0.65,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.cta-section-modern',
            start: 'top 88%',
            once: true,
          },
        });
      }
    }, pageRef);

    const handleResize = () => applyScanPosition(scanStateRef.current.pct);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      scanTweenRef.current?.kill();
      ctx.revert();
    };
  }, [applyScanPosition]);

  const handleCardPointerMove = (e) => {
    const card = showcaseCardRef.current;
    if (!card || !quickTiltRef.current.rx || !quickTiltRef.current.ry) return;
    const rect = card.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    quickTiltRef.current.rx(-ny * 7);
    quickTiltRef.current.ry(nx * 9);
  };

  const handleCardPointerLeave = () => {
    quickTiltRef.current.rx?.(0);
    quickTiltRef.current.ry?.(0);
  };

  const handleScanPointerMove = (e) => {
    const vp = scanViewportRef.current;
    if (!vp) return;
    scanTweenRef.current?.pause();
    const rect = vp.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    gsap.to(scanStateRef.current, {
      pct: Math.max(4, Math.min(96, pct)),
      duration: 0.14,
      ease: 'power2.out',
      overwrite: 'auto',
      onUpdate: () => applyScanPosition(scanStateRef.current.pct),
    });
  };

  const handleScanPointerLeave = () => {
    scanTweenRef.current?.resume();
  };

  const handleSpotlightMove = (e) => {
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    card.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  return (
    <div ref={pageRef} className="home-page home-page--modern">
      {/* Hero Section with 60fps Three.js Neural Backdrop */}
      <section className="hero-modern">
        <HeroThreeCanvas />
        <div className="hero-aurora" aria-hidden="true" />
        <div className="hero-grid-overlay" aria-hidden="true" />

        <div className="hero-container">
          <div className="hero-content">
            <div className="hero-badge-modern">
              <span className="badge-pulse-dot" aria-hidden="true" />
              <Sparkles size={15} />
              <span>ESRGAN 23-RRDB • ONNX Runtime Web • 100% Client-Side</span>
            </div>

            <h1 className="hero-title-modern">
              <span className="hero-title-line">Enhance Your Images</span>
              <span className="hero-title-line hero-gradient-shimmer">4× with Edge AI</span>
            </h1>

            <p className="hero-description-modern">
              Browser-native 4× image super-resolution powered by a 16.7M-parameter ESRGAN neural
              network and WebAssembly SIMD—paired with classical DIP baselines and live PSNR / SSIM
              benchmarking.
            </p>

            <div className="hero-buttons-modern">
              <Link to="/upload" className="btn-hero-primary">
                <Upload size={19} />
                <span>Open Upscale Studio</span>
                <ArrowRight size={18} />
              </Link>

              <Link to="/documentation" className="btn-hero-secondary">
                <Code size={19} />
                <span>View Documentation</span>
              </Link>
            </div>

            <div className="hero-trust-row">
              <div className="hero-trust-pill">
                <CheckCircle size={17} />
                <span>Real ONNX inference</span>
              </div>
              <div className="hero-trust-pill">
                <CheckCircle size={17} />
                <span>Multi-threaded WASM SIMD</span>
              </div>
              <div className="hero-trust-pill">
                <CheckCircle size={17} />
                <span>Zero server uploads</span>
              </div>
            </div>
          </div>

          {/* Interactive 3D Tilt + Live 4x Laser Scan Showcase */}
          <div className="hero-showcase-perspective">
            <div
              ref={showcaseCardRef}
              className="hero-showcase-card"
              onPointerMove={handleCardPointerMove}
              onPointerLeave={handleCardPointerLeave}
            >
              <div className="hero-showcase-header">
                <div className="showcase-header-left">
                  <div className="visual-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                  <span className="visual-title">VisionUpscale — ONNX Runtime Web</span>
                </div>
                <span className="showcase-status-chip">
                  <Cpu size={12} />
                  <span>4× WASM Live</span>
                </span>
              </div>

              <div
                ref={scanViewportRef}
                className="hero-scan-viewport"
                onPointerMove={handleScanPointerMove}
                onPointerLeave={handleScanPointerLeave}
              >
                <img
                  src={activeSample.src}
                  alt={`${activeSample.label} low resolution preview`}
                  className="hero-scan-img hero-scan-img--lr"
                />
                <div className="hero-scan-pixelgrid" aria-hidden="true" />

                <div ref={hdLayerRef} className="hero-scan-hd-layer">
                  <img
                    src={activeSample.src}
                    alt={`${activeSample.label} 4x ESRGAN output preview`}
                    className="hero-scan-img"
                  />
                </div>

                <div ref={beamRef} className="hero-scan-beam" aria-hidden="true">
                  <div className="hero-scan-handle">
                    <SlidersHorizontal size={14} />
                  </div>
                </div>

                <span className="scan-tag scan-tag--lr">LR Input • {activeSample.lr}</span>
                <span className="scan-tag scan-tag--hr">4× ESRGAN • {activeSample.hr}</span>
              </div>

              <div className="hero-showcase-footer">
                <div className="showcase-samples">
                  {SHOWCASE_SAMPLES.map((sample, idx) => (
                    <button
                      key={sample.id}
                      type="button"
                      className={`showcase-sample-btn ${idx === activeSampleIdx ? 'active' : ''}`}
                      onClick={() => setActiveSampleIdx(idx)}
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
                <span className="showcase-hint">Hover to scrub 4× comparison</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Animated Stats Strip */}
      <section className="stats-section-modern">
        <div className="stats-grid-modern">
          {STATS.map((stat) => (
            <div key={stat.label} className="stat-card-modern">
              <div
                className="stat-value-modern"
                data-target={stat.target}
                data-decimals={stat.decimals}
                data-suffix={stat.suffix}
              >
                {`${stat.target}${stat.suffix}`}
              </div>
              <p className="stat-label-modern">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3-Step Client-Side Pipeline */}
      <section className="pipeline-section">
        <div className="pipeline-container">
          <div className="section-header-modern">
            <span className="section-eyebrow">
              <Zap size={13} />
              <span>Zero-Upload Architecture</span>
            </span>
            <h2 className="section-title-modern">From Low-Res Pixels to 4× Clarity</h2>
            <p className="section-subtitle-modern">
              Every neural pass runs locally inside your browser tab via ONNX Runtime Web and
              WebAssembly.
            </p>
          </div>

          <div className="pipeline-grid">
            {PIPELINE_STEPS.map((item) => (
              <div key={item.step} className="pipeline-step-card">
                <div className="pipeline-step-num">{item.step}</div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities Grid with Mouse-Tracked Spotlight */}
      <section className="features-section-modern">
        <div className="features-container-modern">
          <div className="section-header-modern">
            <span className="section-eyebrow">
              <Brain size={13} />
              <span>Engineering &amp; DIP Suite</span>
            </span>
            <h2 className="section-title-modern">Real Features, Zero Placeholders</h2>
            <p className="section-subtitle-modern">
              Built for reproducible Digital Image Processing comparison and private on-device
              super-resolution.
            </p>
          </div>

          <div className="features-grid-modern">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="spotlight-card"
                  onPointerMove={handleSpotlightMove}
                >
                  <div className="spotlight-icon">
                    <Icon size={26} strokeWidth={2} />
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA Section */}
      <section className="cta-section-modern">
        <div className="cta-card-modern">
          <div className="cta-inner-modern">
            <h2>Ready to upscale and benchmark?</h2>
            <p>
              Compare ESRGAN 4× against Nearest-Neighbor, Bilinear, and Bicubic interpolation with
              real PSNR &amp; SSIM metrics—100% in your browser.
            </p>
            <Link to="/upload" className="btn-hero-primary">
              <Sparkles size={19} />
              <span>Launch Studio</span>
              <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
