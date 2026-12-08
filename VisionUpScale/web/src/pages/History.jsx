/**
 * Processing History Page
 * =======================
 * Displays real enhancement runs recorded in IndexedDB with search, filter,
 * sorting, preview, download, and deletion. Zero mock records.
 */

import { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, Download, Trash2, Eye, Upload } from 'lucide-react';
import { Modal } from '../components/Modal';
import ComparisonSlider from '../components/ComparisonSlider';
import {
  getAllEnhancements,
  deleteEnhancementRecord,
  clearAllEnhancements,
} from '../utils/storage';

export default function History() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMethod, setFilterMethod] = useState('all');
  const [sortBy, setSortBy] = useState('date-desc');
  const [previewItem, setPreviewItem] = useState(null);

  useEffect(() => {
    getAllEnhancements()
      .then(setItems)
      .finally(() => setLoading(false));
  }, []);

  const filteredAndSorted = useMemo(() => {
    let list = [...items];

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      list = list.filter(
        (item) =>
          (item.filename || '').toLowerCase().includes(q) ||
          (item.method || '').toLowerCase().includes(q)
      );
    }

    if (filterMethod !== 'all') {
      list = list.filter((item) => item.methodKey === filterMethod);
    }

    const [field, order] = sortBy.split('-');
    list.sort((a, b) => {
      let av, bv;
      if (field === 'date') {
        av = new Date(a.createdAt).getTime();
        bv = new Date(b.createdAt).getTime();
      } else if (field === 'time') {
        av = a.processingTimeMs || 0;
        bv = b.processingTimeMs || 0;
      } else if (field === 'size') {
        av = (a.upscaledWidth || 0) * (a.upscaledHeight || 0);
        bv = (b.upscaledWidth || 0) * (b.upscaledHeight || 0);
      } else {
        av = (a.filename || '').toLowerCase();
        bv = (b.filename || '').toLowerCase();
      }
      if (av === bv) return 0;
      return order === 'asc' ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
    });

    return list;
  }, [items, searchTerm, filterMethod, sortBy]);

  const handleDelete = async (id) => {
    await deleteEnhancementRecord(id);
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearAll = async () => {
    if (!window.confirm('Clear all saved enhancement history from browser storage?')) return;
    await clearAllEnhancements();
    setItems([]);
  };

  const handleDownload = (item) => {
    if (!item?.upscaledDataUrl) return;
    const a = document.createElement('a');
    a.href = item.upscaledDataUrl;
    const base = (item.filename || 'image').replace(/\.[^.]+$/, '');
    a.download = `${base}_${item.methodKey || '4x'}.jpg`;
    a.click();
  };

  return (
    <div className="history-page">
      <motion.div
        className="history-header"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="header-title-section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 className="page-title">Processing History</h1>
            <p className="page-description">Real log of super-resolution and DIP benchmark runs</p>
          </div>
          {items.length > 0 && (
            <button className="btn btn-secondary" onClick={handleClearAll}>
              <Trash2 size={16} />
              Clear All
            </button>
          )}
        </div>
      </motion.div>

      <div className="history-controls">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search by filename or method..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="controls-group">
          <select
            value={filterMethod}
            onChange={(e) => setFilterMethod(e.target.value)}
            className="filter-select"
          >
            <option value="all">All Methods</option>
            <option value="esrgan">ESRGAN 4× (ONNX)</option>
            <option value="bicubic">Bicubic</option>
            <option value="bilinear">Bilinear</option>
            <option value="nearest">Nearest-Neighbor</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="filter-select"
          >
            <option value="date-desc">Newest First</option>
            <option value="date-asc">Oldest First</option>
            <option value="time-asc">Fastest First</option>
            <option value="time-desc">Slowest First</option>
            <option value="size-desc">Largest Output</option>
            <option value="name-asc">Name A–Z</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="empty-state"><p>Loading history...</p></div>
      ) : filteredAndSorted.length > 0 ? (
        <div className="history-table-wrapper">
          <table className="history-table">
            <thead>
              <tr>
                <th>Filename</th>
                <th>Timestamp</th>
                <th>Input</th>
                <th>Output (4×)</th>
                <th>Time</th>
                <th>Method</th>
                <th>PSNR / SSIM</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.map((item) => (
                <tr key={item.id} className="history-row">
                  <td className="filename-cell">{item.filename}</td>
                  <td>{new Date(item.createdAt).toLocaleString()}</td>
                  <td>{item.originalWidth}×{item.originalHeight}</td>
                  <td>{item.upscaledWidth}×{item.upscaledHeight}</td>
                  <td>{(item.processingTimeMs / 1000).toFixed(2)}s</td>
                  <td><span className="scale-badge">{item.method}</span></td>
                  <td>
                    {item.metrics
                      ? `${item.metrics.psnrY} dB / ${item.metrics.ssimY}`
                      : '—'}
                  </td>
                  <td>
                    <div className="action-buttons-group">
                      <button className="icon-button" onClick={() => setPreviewItem(item)} title="Preview">
                        <Eye size={17} />
                      </button>
                      <button className="icon-button" onClick={() => handleDownload(item)} title="Download">
                        <Download size={17} />
                      </button>
                      <button className="icon-button delete" onClick={() => handleDelete(item.id)} title="Delete">
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <h3>No recorded history yet</h3>
          <p>Run 4× upscaling or a DIP benchmark in the Studio to record real entries here.</p>
          <Link to="/upload" className="btn btn-primary" style={{ marginTop: '1rem' }}>
            <Upload size={16} />
            Open Upscale Studio
          </Link>
        </div>
      )}

      <Modal
        isOpen={!!previewItem}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.filename}
        size="lg"
        footer={
          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={() => setPreviewItem(null)}>Close</button>
            <button className="btn btn-primary" onClick={() => handleDownload(previewItem)}>
              <Download size={18} />
              Download
            </button>
          </div>
        }
      >
        {previewItem && (
          <ComparisonSlider
            beforeImage={previewItem.originalDataUrl}
            afterImage={previewItem.upscaledDataUrl}
            aspectRatio={previewItem.upscaledWidth / previewItem.upscaledHeight}
          />
        )}
      </Modal>
    </div>
  );
}
