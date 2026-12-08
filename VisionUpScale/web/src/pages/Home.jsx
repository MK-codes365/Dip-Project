/**
 * Home Page
 * =========
 * Landing page introducing VisionUpscale's real ESRGAN ONNX + DIP benchmark stack.
 */

import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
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
} from 'lucide-react';
import FeatureCard from '../components/FeatureCard';

export default function Home() {
  const features = [
    {
      icon: Brain,
      title: '4× ESRGAN Super-Resolution',
      description: '23-RRDB generator (16.7M parameters) exported to ONNX opset 17 with zero silent fallbacks.',
    },
    {
      icon: Shield,
      title: '100% Client-Side Privacy',
      description: 'Images never leave your device. Self-hosted WebAssembly binaries run locally in your browser.',
    },
    {
      icon: Zap,
      title: 'Classical DIP Baselines',
      description: 'Compare Nearest-Neighbor, Bilinear, and 4×4 Keys Bicubic convolution side-by-side.',
    },
    {
      icon: Cpu,
      title: 'Live PSNR / SSIM Benchmark',
      description: '4× downsample any image, reconstruct with all 4 methods, and measure MSE, PSNR, and SSIM.',
    },
    {
      icon: Eye,
      title: 'Error Heatmap & Slider',
      description: 'Inspect fine texture differences using the interactive slider and 5× pixel error heatmaps.',
    },
    {
      icon: Download,
      title: 'Real IndexedDB History',
      description: 'Every run is stored locally so Dashboard, Gallery, History, and Analytics reflect real measurements.',
    },
  ];

  const stats = [
    { value: '4×', label: 'Spatial Upscaling' },
    { value: '23', label: 'RRDB Residual Blocks' },
    { value: '16.7M', label: 'Generator Parameters' },
    { value: '0', label: 'Server Uploads' },
  ];

  return (
    <div className="home-page">
      <section className="hero">
        <div className="hero-container">
          <motion.div
            className="hero-content"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <div className="hero-badge">
              <Sparkles size={16} />
              <span>ESRGAN + Digital Image Processing Studio</span>
            </div>

            <h1 className="hero-title">
              Enhance Your Images
              <br />
              <span className="gradient-text">4× with AI</span>
            </h1>

            <p className="hero-description">
              Browser-based 4× image super-resolution powered by ESRGAN and ONNX Runtime Web,
              paired with classical spatial interpolation baselines and live PSNR / SSIM evaluation.
            </p>

            <div className="hero-buttons">
              <Link to="/upload" className="btn btn-primary btn-large">
                <Upload size={20} />
                <span>Open Upscale Studio</span>
                <ArrowRight size={18} />
              </Link>

              <Link to="/documentation" className="btn btn-secondary btn-large">
                <Code size={20} />
                <span>View Documentation</span>
              </Link>
            </div>

            <div className="hero-features">
              <div className="hero-feature">
                <CheckCircle size={18} />
                <span>Real ONNX inference</span>
              </div>
              <div className="hero-feature">
                <CheckCircle size={18} />
                <span>Offline WASM runtime</span>
              </div>
              <div className="hero-feature">
                <CheckCircle size={18} />
                <span>Live PSNR &amp; SSIM</span>
              </div>
            </div>
          </motion.div>

          <motion.div
            className="hero-visual"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.2 }}
          >
            <div className="hero-visual-card">
              <div className="hero-visual-header">
                <div className="visual-dots">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="visual-title">VisionUpscale — ONNX Runtime Web</span>
              </div>

              <div className="hero-visual-content" style={{ padding: 0, overflow: 'hidden' }}>
                <img
                  src="/images/hero.png"
                  alt="AI Enhancement"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="stats-section">
        <div className="stats-container">
          {stats.map((stat, index) => (
            <div key={index} className="stat-card">
              <h3 className="stat-value">{stat.value}</h3>
              <p className="stat-label">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="features-section">
        <div className="features-container">
          <div className="features-header">
            <h2 className="section-title">Real Features, Zero Placeholders</h2>
            <p className="section-description">
              Built for reproducible Digital Image Processing comparison and private on-device super-resolution
            </p>
          </div>

          <div className="features-grid">
            {features.map((feature, index) => (
              <FeatureCard
                key={index}
                icon={feature.icon}
                title={feature.title}
                description={feature.description}
                delay={index * 0.08}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="cta-section">
        <div className="cta-container">
          <div className="cta-content">
            <h2 className="cta-title">Ready to upscale and benchmark?</h2>
            <p className="cta-description">
              Compare ESRGAN 4× against Nearest-Neighbor, Bilinear, and Bicubic interpolation with real PSNR &amp; SSIM metrics.
            </p>

            <Link to="/upload" className="btn btn-primary btn-large">
              <Sparkles size={20} />
              <span>Launch Studio</span>
              <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
