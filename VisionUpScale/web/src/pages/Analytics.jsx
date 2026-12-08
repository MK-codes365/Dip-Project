/**
 * Analytics Page
 * ==============
 * Computes all charts and KPIs directly from genuine enhancement history
 * stored in IndexedDB. No hardcoded mock chart series.
 */

import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { TrendingUp, BarChart3, PieChart as PieChartIcon, Clock, Upload } from 'lucide-react';
import { getAllEnhancements } from '../utils/storage';
import { formatFileSize } from '../utils/imageProcessing';

const METHOD_COLORS = {
  esrgan: '#6366f1',
  bicubic: '#8b5cf6',
  bilinear: '#ec4899',
  nearest: '#f59e0b',
};

export default function Analytics() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAllEnhancements()
      .then(setItems)
      .finally(() => setLoading(false));
  }, []);

  const computed = useMemo(() => {
    if (items.length === 0) {
      return null;
    }

    const chronological = [...items].reverse();
    const trendData = chronological.map((item, idx) => ({
      run: `#${idx + 1}`,
      timeSec: Number(((item.processingTimeMs || 0) / 1000).toFixed(2)),
      name: item.filename,
    }));

    const methodCounts = {};
    const resBuckets = { '<1 MP': 0, '1–4 MP': 0, '4–8 MP': 0, '>8 MP': 0 };
    let totalTimeMs = 0;
    let totalBytes = 0;

    for (const item of items) {
      const k = item.methodKey || 'esrgan';
      methodCounts[k] = (methodCounts[k] || 0) + 1;
      totalTimeMs += item.processingTimeMs || 0;
      totalBytes += item.outputSizeBytes || 0;

      const mp = ((item.upscaledWidth || 0) * (item.upscaledHeight || 0)) / 1_000_000;
      if (mp < 1) resBuckets['<1 MP']++;
      else if (mp <= 4) resBuckets['1–4 MP']++;
      else if (mp <= 8) resBuckets['4–8 MP']++;
      else resBuckets['>8 MP']++;
    }

    const methodDistribution = Object.entries(methodCounts).map(([key, count]) => ({
      name: key.toUpperCase(),
      value: count,
      color: METHOD_COLORS[key] || '#3b82f6',
    }));

    const resolutionData = Object.entries(resBuckets).map(([range, count]) => ({
      range,
      count,
    }));

    const benchmarkRuns = chronological
      .filter((i) => i.metrics && typeof i.metrics.psnrY === 'number')
      .map((i, idx) => ({
        run: `#${idx + 1}`,
        psnrY: i.metrics.psnrY,
        ssimPct: Number((i.metrics.ssimY * 100).toFixed(2)),
      }));

    return {
      totalImages: items.length,
      esrganCount: methodCounts.esrgan || 0,
      avgTimeSec: (totalTimeMs / items.length / 1000).toFixed(2),
      totalStorage: formatFileSize(totalBytes),
      trendData,
      methodDistribution,
      resolutionData,
      benchmarkRuns,
    };
  }, [items]);

  return (
    <div className="page-shell">
      <motion.div
        className="analytics-header"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="page-description">Live statistics computed strictly from your recorded enhancement runs</p>
        </div>
      </motion.div>

      {loading ? (
        <div className="empty-panel"><p>Loading analytics...</p></div>
      ) : !computed ? (
        <div className="empty-panel">
          <h3>No recorded runs to analyze</h3>
          <p>Process at least one image in the Upscale Studio to generate live processing time, method, and resolution charts.</p>
          <Link to="/upload" className="btn btn-primary" style={{ marginTop: '1rem' }}>
            <Upload size={16} />
            Open Upscale Studio
          </Link>
        </div>
      ) : (
        <>
          <div className="dashboard-stats-grid">
            <div className="stat-card-panel">
              <BarChart3 size={24} color="var(--color-primary)" />
              <div>
                <p className="stat-label">Total Runs</p>
                <p className="stat-value-sm">{computed.totalImages}</p>
              </div>
            </div>

            <div className="stat-card-panel">
              <TrendingUp size={24} color="var(--color-success)" />
              <div>
                <p className="stat-label">ESRGAN ONNX Runs</p>
                <p className="stat-value-sm">{computed.esrganCount}</p>
              </div>
            </div>

            <div className="stat-card-panel">
              <Clock size={24} color="var(--color-secondary)" />
              <div>
                <p className="stat-label">Avg Processing Time</p>
                <p className="stat-value-sm">{computed.avgTimeSec}s</p>
              </div>
            </div>

            <div className="stat-card-panel">
              <PieChartIcon size={24} color="var(--color-accent)" />
              <div>
                <p className="stat-label">Stored Outputs</p>
                <p className="stat-value-sm">{computed.totalStorage}</p>
              </div>
            </div>
          </div>

          <div className="charts-grid">
            <div className="chart-container">
              <h3>Processing Duration per Run (s)</h3>
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={computed.trendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="run" stroke="var(--color-text-tertiary)" />
                  <YAxis stroke="var(--color-text-tertiary)" />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="timeSec" name="Duration (s)" stroke="var(--color-primary)" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="chart-container">
              <h3>Output Resolution Distribution</h3>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={computed.resolutionData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="range" stroke="var(--color-text-tertiary)" />
                  <YAxis allowDecimals={false} stroke="var(--color-text-tertiary)" />
                  <Tooltip />
                  <Bar dataKey="count" name="Images" fill="var(--color-secondary)" />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="chart-container">
              <h3>Method Breakdown</h3>
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={computed.methodDistribution}
                    cx="50%"
                    cy="50%"
                    label={({ name, value }) => `${name}: ${value}`}
                    outerRadius={85}
                    dataKey="value"
                  >
                    {computed.methodDistribution.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {computed.benchmarkRuns.length > 0 && (
              <div className="chart-container">
                <h3>Recorded Benchmark PSNR (dB)</h3>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={computed.benchmarkRuns}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="run" stroke="var(--color-text-tertiary)" />
                    <YAxis stroke="var(--color-text-tertiary)" />
                    <Tooltip />
                    <Bar dataKey="psnrY" name="PSNR Y (dB)" fill="var(--color-success)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
