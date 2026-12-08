/**
 * Documentation Page
 * ==================
 * Technical documentation accurately describing the real VisionUpscale model,
 * ONNX Runtime Web setup, DIP baselines, and Python scripts.
 */

import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { BookOpen, Code, Terminal, HelpCircle, CheckCircle, AlertCircle } from 'lucide-react';

export default function Documentation() {
  const faqs = [
    {
      question: 'How does VisionUpscale work?',
      answer:
        'VisionUpscale runs a 23-RRDB ESRGAN 4× generator exported to ONNX (opset 17) directly inside your browser using ONNX Runtime Web and self-hosted WebAssembly binaries.',
    },
    {
      question: 'Does it silently fall back to bicubic if the ONNX model fails?',
      answer:
        'No. Neural inference (ESRGAN 4×) and classical DIP baselines (Bicubic, Bilinear, Nearest-Neighbor) are strictly separate choices. If the ONNX model cannot execute, an explicit error is displayed.',
    },
    {
      question: 'How are large images handled without running out of memory?',
      answer:
        'Images larger than the configured tile size (96×96 LR by default) are split into padded tiles with an 8px overlap margin and cropped back cleanly at 4× output coordinates to prevent boundary seams.',
    },
    {
      question: 'How does Ground-Truth DIP Benchmark mode work?',
      answer:
        'It takes an HR image, applies 4× bicubic downsampling to create an LR pair, reconstructs the LR image with Nearest-Neighbor, Bilinear, Bicubic, and ESRGAN ONNX, and computes live MSE, RGB PSNR, Y-channel PSNR, and windowed Y-channel SSIM.',
    },
    {
      question: 'Are my images uploaded to a server?',
      answer:
        'No. All inference, metrics computation, and history persistence (via IndexedDB) stay 100% inside your browser.',
    },
  ];

  return (
    <div className="documentation-page">
      <div className="docs-container">
        <motion.div className="docs-header" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div className="docs-header-icon">
            <BookOpen size={44} />
          </div>
          <h1 className="page-title">Documentation</h1>
          <p className="page-subtitle">Architecture, ONNX inference pipeline, and classical DIP baselines</p>
        </motion.div>

        <section className="docs-section">
          <h2 className="docs-section-title">
            <Terminal size={24} />
            Quick Start
          </h2>
          <div className="docs-steps">
            <div className="docs-step">
              <div className="step-badge">1</div>
              <div className="step-content">
                <h3>Load an Image</h3>
                <p>Drop a PNG, JPEG, WebP, or BMP file into the Upscale Studio, or pick one of the built-in sample images.</p>
              </div>
            </div>
            <div className="docs-step">
              <div className="step-badge">2</div>
              <div className="step-content">
                <h3>Select Method or Run DIP Benchmark</h3>
                <p>Run 4× ESRGAN (ONNX), Bicubic, Bilinear, or Nearest-Neighbor — or switch to Ground-Truth Benchmark to compare PSNR/SSIM.</p>
              </div>
            </div>
            <div className="docs-step">
              <div className="step-badge">3</div>
              <div className="step-content">
                <h3>Inspect &amp; Export</h3>
                <p>Use the before/after comparison slider and 5× error heatmap, then download lossless PNG or review saved runs in Gallery &amp; Analytics.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="docs-section">
          <h2 className="docs-section-title">
            <Code size={24} />
            Verified Technical Specifications
          </h2>
          <div className="tech-details">
            <div className="tech-detail-card">
              <h3>Model Architecture</h3>
              <ul>
                <li>ESRGAN RRDBNet generator (16,697,987 parameters)</li>
                <li>23 Residual-in-Residual Dense Blocks (RRDB)</li>
                <li>64 base channels, 32 growth channels, β = 0.2</li>
                <li>Nearest-neighbor 2× upsampling + 3×3 Conv2d (×2 = 4×)</li>
              </ul>
            </div>

            <div className="tech-detail-card">
              <h3>Browser Runtime</h3>
              <ul>
                <li>ONNX Runtime Web (WebAssembly SIMD backend)</li>
                <li>Bundled ONNX Runtime WebAssembly binary (works offline)</li>
                <li>Single-file ONNX artifact (~64 MB) at <code>/model/visionupscale_4x.onnx</code></li>
                <li>Padded 96×96 LR tile inference (8px overlap crop)</li>
              </ul>
            </div>

            <div className="tech-detail-card">
              <h3>Classical DIP Baselines &amp; Metrics</h3>
              <ul>
                <li>Nearest-Neighbor (zero-order hold)</li>
                <li>Bilinear (2×2 linear interpolation)</li>
                <li>Bicubic (4×4 Keys cubic kernel, a = -0.5)</li>
                <li>MSE, PSNR (RGB &amp; Y), 11×11 Gaussian SSIM (Y)</li>
              </ul>
            </div>

            <div className="tech-detail-card">
              <h3>Python ML Pipeline</h3>
              <ul>
                <li><code>model/train.py</code> &amp; <code>model/train_advanced.py</code></li>
                <li><code>model/datasets/div2k_dataset.py</code></li>
                <li><code>model/evaluate.py</code> (PSNR/SSIM vs Bicubic)</li>
                <li><code>model/export_onnx.py</code> (PyTorch → ONNX)</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="docs-section" id="api">
          <h2 className="docs-section-title">
            <Code size={24} />
            Browser Inference API
          </h2>
          <div className="code-block">
            <div className="code-header">
              <span>JavaScript</span>
            </div>
            <pre><code>{`import { loadModel, upscaleImage } from './utils/onnxInference';
import { imageToImageData, loadImageFromFile } from './utils/imageProcessing';

await loadModel((progress) => console.log(progress));
const img = await loadImageFromFile(file);
const imageData = imageToImageData(img, 1024);

const upscaled = await upscaleImage(imageData, (info) => {
  console.log(\`\${info.progress}% - \${info.message}\`);
});`}</code></pre>
          </div>
        </section>

        <section className="docs-section">
          <h2 className="docs-section-title">
            <CheckCircle size={24} />
            Practical Guidelines
          </h2>
          <div className="tips-grid">
            <div className="tip-card success">
              <CheckCircle size={22} />
              <h3>Recommended</h3>
              <ul>
                <li>Use 128–320 px inputs for quick interactive CPU WASM demos</li>
                <li>Use Ground-Truth Benchmark mode to demonstrate PSNR/SSIM differences</li>
                <li>Export PNG for lossless inspection of fine textures</li>
              </ul>
            </div>
            <div className="tip-card warning">
              <AlertCircle size={22} />
              <h3>Notes</h3>
              <ul>
                <li>Large inputs (&gt;512 px) run across multiple tiles and take proportionally longer on CPU WASM</li>
                <li>GAN-trained SR models optimize perceptual sharpness; PSNR can be slightly lower than L1/Bicubic on smooth edges</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="docs-section" id="faq">
          <h2 className="docs-section-title">
            <HelpCircle size={24} />
            FAQ
          </h2>
          <div className="faq-list">
            {faqs.map((faq, index) => (
              <details key={index} className="faq-item">
                <summary className="faq-question">
                  <HelpCircle size={18} />
                  <span>{faq.question}</span>
                </summary>
                <div className="faq-answer">
                  <p>{faq.answer}</p>
                </div>
              </details>
            ))}
          </div>
        </section>

        <div style={{ textAlign: 'center', marginTop: '2rem' }}>
          <Link to="/upload" className="btn btn-primary btn-large">
            Open Upscale Studio
          </Link>
        </div>
      </div>
    </div>
  );
}
