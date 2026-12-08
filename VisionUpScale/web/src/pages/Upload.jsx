/**
 * Upload & DIP Super-Resolution Studio
 * ====================================
 * 1) 4x Upscaling mode: runs genuine ESRGAN ONNX inference or explicit classical
 *    DIP interpolation baselines (Bicubic, Bilinear, Nearest-Neighbor) with zero
 *    silent fallbacks.
 * 2) Ground-Truth DIP Benchmark mode: downsamples an HR image by 4x, reconstructs
 *    with all 4 methods, and computes live MSE, PSNR (RGB & Y), SSIM, and error heatmaps.
 */

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Download,
  Trash2,
  Settings,
  Info,
  Sparkles,
  Image as ImageIcon,
  AlertTriangle,
  Activity,
  Sliders,
} from 'lucide-react';
import DropZone from '../components/DropZone';
import ComparisonSlider from '../components/ComparisonSlider';
import LoadingOverlay from '../components/LoadingOverlay';
import { useUpscaler } from '../hooks/useUpscaler';
import { imageDataToDataURL } from '../utils/imageProcessing';
import { loadAppSettings } from '../utils/storage';

const SAMPLE_IMAGES = [
  { label: 'Hero Sample', url: '/images/hero.png', filename: 'hero_sample.png' },
  { label: 'Landscape Sample', url: '/images/bg1.png', filename: 'bg1_sample.png' },
  { label: 'Detail Sample', url: '/images/bg2.png', filename: 'bg2_sample.png' },
];

const METHODS = [
  {
    key: 'esrgan',
    name: 'ESRGAN 4× (ONNX)',
    desc: '23-RRDB deep learning super-resolution running locally in WebAssembly.',
  },
  {
    key: 'bicubic',
    name: 'Bicubic Convolution',
    desc: 'Classical 4×4 Keys cubic kernel (a = -0.5).',
  },
  {
    key: 'bilinear',
    name: 'Bilinear Interpolation',
    desc: 'Classical 2×2 weighted linear spatial interpolation.',
  },
  {
    key: 'nearest',
    name: 'Nearest-Neighbor',
    desc: 'Zero-order hold pixel replication baseline.',
  },
];

export default function Upload() {
  const {
    state,
    loadImage,
    loadSampleImage,
    upscale,
    runDipBenchmark,
    download,
    reset,
    getStats,
    hasOriginalImage,
    hasUpscaledImage,
    canUpscale,
    canDownload,
  } = useUpscaler();

  const [mode, setMode] = useState('upscale'); // 'upscale' | 'benchmark'
  const [selectedMethod, setSelectedMethod] = useState(() => loadAppSettings().defaultMethod || 'esrgan');
  const [downloadFormat, setDownloadFormat] = useState(() => loadAppSettings().defaultFormat || 'png');
  const [beforeImageUrl, setBeforeImageUrl] = useState(null);
  const [afterImageUrl, setAfterImageUrl] = useState(null);
  const [stats, setStats] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [activeBenchmarkKey, setActiveBenchmarkKey] = useState('esrgan');
  const [showHeatmap, setShowHeatmap] = useState(false);

  useEffect(() => {
    if (state.originalImageData) {
      setBeforeImageUrl(imageDataToDataURL(state.originalImageData));
    } else {
      setBeforeImageUrl(null);
    }
  }, [state.originalImageData]);

  useEffect(() => {
    if (state.upscaledImageData) {
      setAfterImageUrl(imageDataToDataURL(state.upscaledImageData));
    } else {
      setAfterImageUrl(null);
    }
  }, [state.upscaledImageData]);

  useEffect(() => {
    if (hasUpscaledImage) {
      getStats().then(setStats);
    } else {
      setStats(null);
    }
  }, [hasUpscaledImage, getStats]);

  const handleImageSelect = async (file) => {
    try {
      await loadImage(file);
    } catch (error) {
      console.error('Failed to load image:', error);
    }
  };

  const handleSampleClick = async (sample) => {
    try {
      await loadSampleImage(sample.url, sample.filename);
    } catch (error) {
      console.error('Failed to load sample:', error);
    }
  };

  const handleUpscale = async () => {
    try {
      await upscale(selectedMethod);
    } catch (error) {
      console.error('Upscaling failed:', error);
    }
  };

  const handleBenchmark = async () => {
    try {
      await runDipBenchmark(256);
      setActiveBenchmarkKey('esrgan');
      setShowHeatmap(false);
    } catch (error) {
      console.error('Benchmark failed:', error);
    }
  };

  const handleDownload = async () => {
    try {
      await download(downloadFormat, 0.95);
    } catch (error) {
      console.error('Download failed:', error);
    }
  };

  const handleReset = () => {
    setBeforeImageUrl(null);
    setAfterImageUrl(null);
    setStats(null);
    reset();
  };

  const activeBenchmarkEntry = state.benchmarkResults?.entries?.find(
    (e) => e.key === activeBenchmarkKey
  );

  return (
    <div className="upload-page">
      <div className="upload-container">
        <motion.div
          className="upload-header"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h1 className="page-title">DIP Super-Resolution Studio</h1>
          <p className="page-description">
            Run 4× ESRGAN ONNX neural upscaling or benchmark against classical DIP interpolation with live PSNR &amp; SSIM
          </p>
        </motion.div>

        {/* Mode Switcher */}
        <div className="studio-tabs">
          <button
            className={`studio-tab ${mode === 'upscale' ? 'active' : ''}`}
            onClick={() => setMode('upscale')}
          >
            <Sparkles size={16} />
            4× Super-Resolution
          </button>
          <button
            className={`studio-tab ${mode === 'benchmark' ? 'active' : ''}`}
            onClick={() => setMode('benchmark')}
          >
            <Activity size={16} />
            Ground-Truth DIP Benchmark (PSNR / SSIM)
          </button>
        </div>

        {/* Explicit Error Banner (Never Silently Falls Back) */}
        {state.error && (
          <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>
            <AlertTriangle size={18} />
            <span>{state.error}</span>
          </div>
        )}

        {!hasOriginalImage ? (
          <div>
            <DropZone onImageSelect={handleImageSelect} disabled={state.isProcessing} />

            <div className="sample-picker">
              <span className="sample-label">Or load a sample test image:</span>
              <div className="sample-buttons">
                {SAMPLE_IMAGES.map((sample) => (
                  <button
                    key={sample.url}
                    className="btn btn-secondary"
                    onClick={() => handleSampleClick(sample)}
                    disabled={state.isProcessing}
                  >
                    <ImageIcon size={16} />
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <motion.div className="upload-content" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {/* UPSCALE MODE VIEW */}
            {mode === 'upscale' && (
              <>
                {hasUpscaledImage && beforeImageUrl && afterImageUrl ? (
                  <div className="comparison-container">
                    <ComparisonSlider
                      beforeImage={beforeImageUrl}
                      afterImage={afterImageUrl}
                      aspectRatio={state.upscaledImageData.width / state.upscaledImageData.height}
                    />

                    {stats && (
                      <div className="stats-display">
                        <div className="stats-grid">
                          <div className="stat-item">
                            <span className="stat-label">Original</span>
                            <span className="stat-value">
                              {stats.original?.width} × {stats.original?.height} ({stats.original?.size})
                            </span>
                          </div>
                          <div className="stat-item">
                            <span className="stat-label">Enhanced (4×)</span>
                            <span className="stat-value">
                              {stats.upscaled?.width} × {stats.upscaled?.height} ({stats.upscaled?.size})
                            </span>
                          </div>
                          <div className="stat-item">
                            <span className="stat-label">Method</span>
                            <span className="stat-value">{stats.improvement?.method}</span>
                          </div>
                          <div className="stat-item">
                            <span className="stat-label">Time</span>
                            <span className="stat-value">
                              {(stats.improvement?.processingTime / 1000).toFixed(2)}s
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="image-preview">
                    <img src={beforeImageUrl} alt="Original input" />
                    <div className="image-info">
                      <ImageIcon size={18} />
                      <span>
                        {state.fileName} • {state.originalImageData?.width} × {state.originalImageData?.height}
                      </span>
                    </div>
                  </div>
                )}

                {/* Method Selection */}
                <div className="method-selector-grid">
                  {METHODS.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      className={`method-option-card ${selectedMethod === m.key ? 'active' : ''}`}
                      onClick={() => setSelectedMethod(m.key)}
                      disabled={state.isProcessing}
                    >
                      <div className="method-option-title">{m.name}</div>
                      <div className="method-option-desc">{m.desc}</div>
                    </button>
                  ))}
                </div>

                <div className="action-buttons">
                  <button
                    className="btn btn-primary btn-large"
                    onClick={handleUpscale}
                    disabled={!canUpscale}
                  >
                    <Sparkles size={20} />
                    <span>Run {METHODS.find((m) => m.key === selectedMethod)?.name}</span>
                  </button>

                  {hasUpscaledImage && (
                    <>
                      <button
                        className="btn btn-secondary"
                        onClick={handleDownload}
                        disabled={!canDownload}
                      >
                        <Download size={18} />
                        <span>Download ({downloadFormat.toUpperCase()})</span>
                      </button>

                      <button
                        className="btn btn-secondary"
                        onClick={() => setShowSettings(!showSettings)}
                      >
                        <Settings size={18} />
                        <span>Format</span>
                      </button>
                    </>
                  )}

                  <button className="btn btn-ghost" onClick={handleReset} disabled={state.isProcessing}>
                    <Trash2 size={18} />
                    <span>Reset</span>
                  </button>
                </div>

                <AnimatePresence>
                  {showSettings && hasUpscaledImage && (
                    <motion.div
                      className="settings-panel"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                    >
                      <h3>Download Format</h3>
                      <div className="setting-item">
                        <label>Format</label>
                        <select
                          value={downloadFormat}
                          onChange={(e) => setDownloadFormat(e.target.value)}
                        >
                          <option value="png">PNG (Lossless)</option>
                          <option value="jpeg">JPEG (Compact)</option>
                          <option value="webp">WebP (Modern)</option>
                        </select>
                      </div>
                      <div className="info-box">
                        <Info size={16} />
                        <span>PNG preserves exact pixel values without lossy compression artifacts.</span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}

            {/* BENCHMARK MODE VIEW */}
            {mode === 'benchmark' && (
              <div className="benchmark-section">
                <div className="info-box" style={{ marginBottom: '1.25rem' }}>
                  <Sliders size={18} />
                  <span>
                    Degrades the loaded image by 4× bicubic downsampling (I_HR → I_LR), reconstructs I_LR
                    with Nearest, Bilinear, Bicubic, and ESRGAN ONNX, and computes live MSE, PSNR, and SSIM against I_HR.
                  </span>
                </div>

                {!state.benchmarkResults ? (
                  <div className="image-preview">
                    <img src={beforeImageUrl} alt="Ground truth reference" />
                    <div className="image-info">
                      <ImageIcon size={18} />
                      <span>
                        Reference input: {state.originalImageData?.width} × {state.originalImageData?.height} (aligned to max 320px HR for benchmark)
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="benchmark-results">
                    <div className="benchmark-meta">
                      <span>
                        Degradation Pipeline: HR ({state.benchmarkResults.hrWidth}×{state.benchmarkResults.hrHeight}) →
                        LR ({state.benchmarkResults.lrWidth}×{state.benchmarkResults.lrHeight}) → 4× Reconstructed
                      </span>
                    </div>

                    {activeBenchmarkEntry && (
                      <div className="comparison-container">
                        <div className="benchmark-method-pills">
                          {state.benchmarkResults.entries.map((entry) => (
                            <button
                              key={entry.key}
                              className={`studio-tab ${activeBenchmarkKey === entry.key ? 'active' : ''}`}
                              onClick={() => setActiveBenchmarkKey(entry.key)}
                            >
                              {entry.label} ({entry.metrics.psnrY} dB)
                            </button>
                          ))}
                          <button
                            className={`studio-tab ${showHeatmap ? 'active' : ''}`}
                            onClick={() => setShowHeatmap(!showHeatmap)}
                          >
                            {showHeatmap ? 'Showing 5× Error Heatmap' : 'Show 5× Error Heatmap'}
                          </button>
                        </div>

                        <ComparisonSlider
                          beforeImage={state.benchmarkResults.hrUrl}
                          afterImage={showHeatmap ? activeBenchmarkEntry.heatmapUrl : activeBenchmarkEntry.imageUrl}
                          aspectRatio={state.benchmarkResults.hrWidth / state.benchmarkResults.hrHeight}
                        />
                        <p className="benchmark-slider-caption">
                          Left (clipped): {showHeatmap ? `${activeBenchmarkEntry.label} |Error|×5 Heatmap` : activeBenchmarkEntry.label} • Right: Original Ground Truth (HR)
                        </p>
                      </div>
                    )}

                    <div className="history-table-wrapper" style={{ marginTop: '1.5rem' }}>
                      <table className="history-table">
                        <thead>
                          <tr>
                            <th>Method</th>
                            <th>MSE ↓</th>
                            <th>PSNR RGB (dB) ↑</th>
                            <th>PSNR Y-Channel (dB) ↑</th>
                            <th>SSIM (Y) ↑</th>
                            <th>Time (ms)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.benchmarkResults.entries.map((entry) => (
                            <tr
                              key={entry.key}
                              className="history-row"
                              onClick={() => setActiveBenchmarkKey(entry.key)}
                              style={{ cursor: 'pointer' }}
                            >
                              <td><strong>{entry.label}</strong></td>
                              <td>{entry.metrics.mse}</td>
                              <td>{entry.metrics.psnrRgb}</td>
                              <td>{entry.metrics.psnrY}</td>
                              <td>{entry.metrics.ssimY}</td>
                              <td>{entry.timeMs} ms</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="info-box" style={{ marginTop: '1rem' }}>
                      <Info size={18} />
                      <span>
                        <strong>Perception–Distortion Note:</strong> GAN-based ESRGAN synthesizes crisp high-frequency textures
                        rather than pixel-averaged smoothness, so its pixel-wise PSNR can be slightly lower than Bicubic while
                        visual sharpness and texture realism improve (Blau &amp; Michaeli / Wang et al., ESRGAN).
                      </span>
                    </div>
                  </div>
                )}

                <div className="action-buttons" style={{ marginTop: '1.5rem' }}>
                  <button
                    className="btn btn-primary btn-large"
                    onClick={handleBenchmark}
                    disabled={!canUpscale}
                  >
                    <Activity size={20} />
                    <span>{state.benchmarkResults ? 'Re-run 4× Benchmark' : 'Run 4× DIP Benchmark'}</span>
                  </button>
                  <button className="btn btn-ghost" onClick={handleReset} disabled={state.isProcessing}>
                    <Trash2 size={18} />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </div>

      <LoadingOverlay
        isVisible={state.isProcessing}
        progress={state.progress}
        status={state.statusMessage || 'Processing...'}
        useAI={state.method === 'esrgan' || mode === 'benchmark'}
      />
    </div>
  );
}
