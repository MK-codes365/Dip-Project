/**
 * Gallery Page
 * ============
 * Displays, previews, downloads, and deletes actual enhanced images persisted
 * in IndexedDB. No hardcoded/mock items.
 */

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Search, Trash2, Download, ChevronRight, Grid, List, Upload } from 'lucide-react';
import { Modal } from '../components/Modal';
import ComparisonSlider from '../components/ComparisonSlider';
import { getAllEnhancements, deleteEnhancementRecord } from '../utils/storage';
import { formatFileSize } from '../utils/imageProcessing';

export default function Gallery() {
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const loadGallery = async () => {
    try {
      const items = await getAllEnhancements();
      setImages(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGallery();
  }, []);

  const filteredImages = images.filter((img) =>
    (img.filename || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (img.method || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handlePreview = (image) => {
    setSelectedImage(image);
    setIsPreviewOpen(true);
  };

  const handleDelete = async (id) => {
    await deleteEnhancementRecord(id);
    setImages((prev) => prev.filter((item) => item.id !== id));
    if (selectedImage?.id === id) {
      setIsPreviewOpen(false);
      setSelectedImage(null);
    }
  };

  const handleDownload = (image) => {
    if (!image?.upscaledDataUrl) return;
    const a = document.createElement('a');
    a.href = image.upscaledDataUrl;
    const base = (image.filename || 'image').replace(/\.[^.]+$/, '');
    a.download = `${base}_${image.methodKey || '4x'}.jpg`;
    a.click();
  };

  return (
    <div className="gallery-page">
      <motion.div
        className="gallery-header"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="gallery-title-section">
          <h1 className="page-title">Gallery</h1>
          <p className="page-description">Real enhanced images stored in your browser</p>
        </div>

        <div className="gallery-controls">
          <div className="search-box">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search filename or method..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="view-mode-toggle">
            <button
              className={`view-button ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
            >
              <Grid size={18} />
            </button>
            <button
              className={`view-button ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              aria-label="List view"
            >
              <List size={18} />
            </button>
          </div>
        </div>
      </motion.div>

      {loading ? (
        <div className="gallery-empty"><p>Loading gallery...</p></div>
      ) : filteredImages.length > 0 ? (
        viewMode === 'grid' ? (
          <div className="gallery-grid">
            {filteredImages.map((image) => (
              <div key={image.id} className="gallery-card">
                <div className="gallery-card-image" onClick={() => handlePreview(image)}>
                  <img
                    src={image.upscaledDataUrl}
                    alt={image.filename}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div className="gallery-overlay">
                    <ChevronRight size={32} />
                  </div>
                </div>
                <div className="gallery-card-info">
                  <p className="gallery-card-name">{image.filename}</p>
                  <p className="gallery-card-meta">
                    {image.originalWidth}×{image.originalHeight} → {image.upscaledWidth}×{image.upscaledHeight} • {image.method}
                  </p>
                  <p className="gallery-card-meta">
                    {formatFileSize(image.outputSizeBytes || 0)} • {(image.processingTimeMs / 1000).toFixed(2)}s
                  </p>
                  <div className="gallery-card-actions">
                    <button
                      className="action-button"
                      onClick={() => handleDownload(image)}
                      title="Download"
                    >
                      <Download size={18} />
                    </button>
                    <button
                      className="action-button delete"
                      onClick={() => handleDelete(image.id)}
                      title="Delete"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="gallery-list">
            {filteredImages.map((image) => (
              <div key={image.id} className="gallery-list-item">
                <div className="list-item-content" onClick={() => handlePreview(image)}>
                  <div className="list-item-info">
                    <p className="list-item-name">{image.filename}</p>
                    <p className="list-item-meta">
                      {image.method} • {image.originalWidth}×{image.originalHeight} → {image.upscaledWidth}×{image.upscaledHeight} • {(image.processingTimeMs / 1000).toFixed(2)}s • {new Date(image.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="list-item-actions">
                  <button className="action-button" onClick={() => handleDownload(image)} title="Download">
                    <Download size={18} />
                  </button>
                  <button className="action-button delete" onClick={() => handleDelete(image.id)} title="Delete">
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="gallery-empty">
          <h3>No enhanced images yet</h3>
          <p>Upscale an image in the Studio to compare and save results here.</p>
          <Link to="/upload" className="btn btn-primary" style={{ marginTop: '1rem' }}>
            <Upload size={16} />
            Open Upscale Studio
          </Link>
        </div>
      )}

      <Modal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        title={selectedImage?.filename}
        size="lg"
        footer={
          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={() => setIsPreviewOpen(false)}>
              Close
            </button>
            <button className="btn btn-primary" onClick={() => handleDownload(selectedImage)}>
              <Download size={18} />
              Download
            </button>
          </div>
        }
      >
        {selectedImage && (
          <div className="preview-content">
            <ComparisonSlider
              beforeImage={selectedImage.originalDataUrl}
              afterImage={selectedImage.upscaledDataUrl}
              aspectRatio={selectedImage.upscaledWidth / selectedImage.upscaledHeight}
            />
            <div className="preview-info" style={{ marginTop: '1rem' }}>
              <p><strong>Method:</strong> {selectedImage.method}</p>
              <p>
                <strong>Resolution:</strong> {selectedImage.originalWidth}×{selectedImage.originalHeight} →{' '}
                {selectedImage.upscaledWidth}×{selectedImage.upscaledHeight}
              </p>
              <p><strong>Processing Time:</strong> {(selectedImage.processingTimeMs / 1000).toFixed(2)}s</p>
              {selectedImage.metrics && (
                <p>
                  <strong>Measured Metrics:</strong> PSNR (Y) {selectedImage.metrics.psnrY} dB • SSIM (Y) {selectedImage.metrics.ssimY} • MSE {selectedImage.metrics.mse}
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
