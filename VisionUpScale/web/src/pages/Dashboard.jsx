/**
 * Dashboard Page
 * ==============
 * Displays real statistics and recent enhancements stored in IndexedDB.
 */

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ImageIcon,
  Zap,
  RotateCw,
  Database,
  Activity,
  TrendingUp,
  Cpu,
  FileText,
  Settings,
  HelpCircle,
} from 'lucide-react';
import { computeDashboardStats } from '../utils/storage';
import { formatFileSize } from '../utils/imageProcessing';

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalImages: 0,
    esrganCount: 0,
    classicalCount: 0,
    avgTimeSec: 0,
    totalOutputBytes: 0,
    avgPsnrY: null,
    avgSsimY: null,
    recent: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    computeDashboardStats()
      .then(setStats)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const quickNav = [
    { icon: ImageIcon, label: 'Upscale Studio', path: '/upload', desc: '4× ESRGAN & DIP Benchmark' },
    { icon: RotateCw, label: 'Gallery', path: '/gallery', desc: 'Saved before/after images' },
    { icon: Activity, label: 'History', path: '/history', desc: 'Full processing log' },
    { icon: TrendingUp, label: 'Analytics', path: '/analytics', desc: 'Charts from recorded runs' },
    { icon: Cpu, label: 'Model Info', path: '/model-info', desc: 'ESRGAN ONNX specs' },
    { icon: FileText, label: 'Reports', path: '/reports', desc: 'Measured benchmark report' },
    { icon: Settings, label: 'Settings', path: '/settings', desc: 'Preferences & storage' },
    { icon: HelpCircle, label: 'Documentation', path: '/documentation', desc: 'Architecture & guide' },
  ];

  return (
    <div className="page-shell">
      <div className="welcome-card">
        <div className="welcome-text">
          <h1>VisionUpscale Workspace</h1>
          <p>
            {loading
              ? 'Loading local workspace metrics...'
              : stats.totalImages === 0
                ? 'No images processed yet. Start a 4× ESRGAN enhancement or DIP benchmark.'
                : `${stats.totalImages} recorded enhancement${stats.totalImages === 1 ? '' : 's'} (${stats.esrganCount} ESRGAN ONNX, ${stats.classicalCount} Classical DIP).`}
          </p>
        </div>
        <motion.button
          className="btn btn-primary btn-large"
          whileHover={{ scale: 1.03 }}
          onClick={() => navigate('/upload')}
        >
          <ImageIcon size={18} />
          Start New Enhancement
        </motion.button>
      </div>

      <div className="dashboard-stats-grid">
        <div className="stat-card-panel">
          <ImageIcon size={28} color="var(--color-primary)" />
          <div>
            <p className="stat-label">Images Processed</p>
            <p className="stat-value-sm">{stats.totalImages}</p>
          </div>
        </div>

        <div className="stat-card-panel">
          <Cpu size={28} color="var(--color-success)" />
          <div>
            <p className="stat-label">ESRGAN ONNX Runs</p>
            <p className="stat-value-sm">{stats.esrganCount}</p>
          </div>
        </div>

        <div className="stat-card-panel">
          <Zap size={28} color="var(--color-secondary)" />
          <div>
            <p className="stat-label">Avg Processing Time</p>
            <p className="stat-value-sm">{stats.totalImages > 0 ? `${stats.avgTimeSec}s` : '—'}</p>
          </div>
        </div>

        <div className="stat-card-panel">
          <Database size={28} color="var(--color-warning)" />
          <div>
            <p className="stat-label">Stored Output Size</p>
            <p className="stat-value-sm">{formatFileSize(stats.totalOutputBytes)}</p>
          </div>
        </div>
      </div>

      {stats.avgPsnrY !== null && (
        <div className="info-box" style={{ marginBottom: '2rem' }}>
          <BarChart3 size={18} />
          <span>
            Average Recorded Ground-Truth Benchmark — PSNR (Y): <strong>{stats.avgPsnrY} dB</strong> • SSIM (Y): <strong>{stats.avgSsimY}</strong>
          </span>
        </div>
      )}

      <div className="section-panel">
        <div className="section-panel-header">
          <h2>Recent Enhancements</h2>
          {stats.recent.length > 0 && (
            <Link to="/history" className="btn btn-secondary">View All</Link>
          )}
        </div>

        {stats.recent.length === 0 ? (
          <div className="empty-panel">
            <p>No enhancement records stored yet. Run your first 4× upscale to populate Dashboard, Gallery, History, and Analytics.</p>
            <button className="btn btn-primary" onClick={() => navigate('/upload')}>
              Go to Upscale Studio
            </button>
          </div>
        ) : (
          <div className="recent-list">
            {stats.recent.map((item) => (
              <div key={item.id} className="recent-item">
                <div>
                  <p className="recent-name">{item.filename}</p>
                  <p className="recent-meta">
                    {new Date(item.createdAt).toLocaleString()} • {item.originalWidth}×{item.originalHeight} → {item.upscaledWidth}×{item.upscaledHeight} • {(item.processingTimeMs / 1000).toFixed(2)}s
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <span className="scale-badge">{item.method}</span>
                  {item.metrics && (
                    <span className="scale-badge" style={{ background: 'var(--color-success)' }}>
                      {item.metrics.psnrY} dB
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="quick-nav-grid">
        {quickNav.map((item) => (
          <Link key={item.path} to={item.path} className="quick-nav-card">
            <item.icon size={22} color="var(--color-primary-light)" />
            <div>
              <h3>{item.label}</h3>
              <p>{item.desc}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
