/**
 * Footer Component
 * ================
 * Site footer with real application routes.
 */

import { Link } from 'react-router-dom';
import { Heart, Cpu } from 'lucide-react';

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="footer-container">
        <div className="footer-content">
          <div className="footer-section">
            <h3 className="footer-title">VisionUpscale</h3>
            <p className="footer-text">
              Edge-based 4× image super-resolution powered by ESRGAN and ONNX Runtime Web.
              All processing runs locally inside your browser.
            </p>
          </div>

          <div className="footer-section">
            <h4 className="footer-subtitle">Workspace</h4>
            <ul className="footer-links">
              <li><Link to="/">Home</Link></li>
              <li><Link to="/upload">Upscale Studio</Link></li>
              <li><Link to="/dashboard">Dashboard</Link></li>
              <li><Link to="/gallery">Gallery</Link></li>
            </ul>
          </div>

          <div className="footer-section">
            <h4 className="footer-subtitle">Architecture & Metrics</h4>
            <ul className="footer-links">
              <li><Link to="/model-info">Model Info</Link></li>
              <li><Link to="/reports">Evaluation Reports</Link></li>
              <li><Link to="/documentation">Documentation</Link></li>
              <li><Link to="/about">About</Link></li>
            </ul>
          </div>

          <div className="footer-section">
            <h4 className="footer-subtitle">Runtime</h4>
            <p className="footer-text" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Cpu size={16} />
              ONNX Runtime Web (WASM)
            </p>
          </div>
        </div>

        <div className="footer-bottom">
          <p className="footer-copyright">
            © {currentYear} VisionUpscale • Built with <Heart size={14} className="heart" /> • MIT License
          </p>
          <div className="footer-bottom-links">
            <Link to="/documentation">Documentation</Link>
            <span>•</span>
            <Link to="/model-info">Model Specs</Link>
            <span>•</span>
            <Link to="/about">About</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
