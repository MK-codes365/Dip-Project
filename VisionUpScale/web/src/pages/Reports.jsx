/**
 * Evaluation Reports Page
 * =======================
 * Displays real per-image evaluation metrics produced by model/evaluate.py and
 * stored in /model/model_manifest.json, plus real downloadable JSON reports of
 * both model evaluation and local IndexedDB runs.
 */

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Download, FileText, AlertTriangle } from 'lucide-react';
import { getAllEnhancements } from '../utils/storage';

export default function Reports() {
  const [manifest, setManifest] = useState(null);
  const [error, setError] = useState(null);
  const [localRuns, setLocalRuns] = useState([]);

  useEffect(() => {
    fetch('/model/model_manifest.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading model_manifest.json`);
        return res.json();
      })
      .then(setManifest)
      .catch((err) => setError(err.message));

    getAllEnhancements().then(setLocalRuns).catch(console.error);
  }, []);

  const downloadJson = (data, filename) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 100);
  };

  const handleDownloadLocalRuns = () => {
    const cleanRuns = localRuns.map(({ originalDataUrl: _o, upscaledDataUrl: _u, ...rest }) => rest);
    downloadJson(cleanRuns, 'visionupscale_local_history_report.json');
  };

  const summary = manifest?.evaluation?.summary;
  const images = manifest?.evaluation?.images || [];

  return (
    <div className="page-shell">
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} style={{ marginBottom: '2rem' }}>
        <h1 className="page-title">Evaluation Reports</h1>
        <p className="page-description">
          Verified quantitative results from Python model evaluation and browser session logs
        </p>
      </motion.div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>
          <AlertTriangle size={18} />
          <span>Unable to load evaluation manifest: {error}</span>
        </div>
      )}

      {manifest && (
        <div className="section-panel">
          <div className="section-panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <FileText size={22} color="var(--color-primary)" />
              <div>
                <h2 style={{ margin: 0 }}>ONNX Model &amp; Benchmark Summary</h2>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
                  Generated {new Date(manifest.generated_at).toLocaleString()} • Checkpoint: {manifest.weights_source}
                </p>
              </div>
            </div>
            <button
              className="btn btn-primary"
              onClick={() => downloadJson(manifest, 'visionupscale_evaluation_report.json')}
            >
              <Download size={16} />
              Download Report JSON
            </button>
          </div>

          {summary && (
            <div className="dashboard-stats-grid" style={{ marginTop: '1.25rem' }}>
              <div className="stat-card-panel">
                <div>
                  <p className="stat-label">Images Evaluated</p>
                  <p className="stat-value-sm">{summary.num_images}</p>
                </div>
              </div>
              <div className="stat-card-panel">
                <div>
                  <p className="stat-label">ESRGAN Avg PSNR (Y)</p>
                  <p className="stat-value-sm">{summary.psnr} dB</p>
                </div>
              </div>
              <div className="stat-card-panel">
                <div>
                  <p className="stat-label">ESRGAN Avg SSIM (Y)</p>
                  <p className="stat-value-sm">{summary.ssim}</p>
                </div>
              </div>
              <div className="stat-card-panel">
                <div>
                  <p className="stat-label">Bicubic Avg PSNR / SSIM</p>
                  <p className="stat-value-sm">{summary.bicubic_psnr} dB / {summary.bicubic_ssim}</p>
                </div>
              </div>
            </div>
          )}

          {images.length > 0 && (
            <div className="history-table-wrapper" style={{ marginTop: '1.25rem' }}>
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Image</th>
                    <th>LR Size</th>
                    <th>HR Size</th>
                    <th>ESRGAN PSNR (dB)</th>
                    <th>ESRGAN SSIM</th>
                    <th>Bicubic PSNR (dB)</th>
                    <th>Bicubic SSIM</th>
                    <th>CPU Eval Time</th>
                  </tr>
                </thead>
                <tbody>
                  {images.map((row) => (
                    <tr key={row.image} className="history-row">
                      <td><strong>{row.image}</strong></td>
                      <td>{row.lr_size}</td>
                      <td>{row.hr_size}</td>
                      <td>{row.esrgan_psnr}</td>
                      <td>{row.esrgan_ssim}</td>
                      <td>{row.bicubic_psnr}</td>
                      <td>{row.bicubic_ssim}</td>
                      <td>{row.time_sec}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="section-panel">
        <div className="section-panel-header">
          <div>
            <h2 style={{ margin: 0 }}>Browser Session Export</h2>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
              {localRuns.length} real enhancement record{localRuns.length === 1 ? '' : 's'} currently stored in IndexedDB
            </p>
          </div>
          <button
            className="btn btn-secondary"
            disabled={localRuns.length === 0}
            onClick={handleDownloadLocalRuns}
          >
            <Download size={16} />
            Export Browser Runs JSON
          </button>
        </div>
      </div>
    </div>
  );
}
