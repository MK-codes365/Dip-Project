/**
 * Settings Page
 * =============
 * Real application preferences persisted in localStorage, local IndexedDB
 * cleanup controls, and Firebase password management when configured.
 */

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { SettingsIcon, Palette, Cpu, Trash2, Lock, Check, LogOut } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import {
  loadAppSettings,
  saveAppSettings,
  clearAllEnhancements,
  getAllEnhancements,
} from '../utils/storage';

export default function Settings() {
  const navigate = useNavigate();
  const { firebaseEnabled, isAuthenticated, logout, changePassword } = useAuth();

  const [settings, setSettings] = useState(loadAppSettings);
  const [saved, setSaved] = useState(false);
  const [recordCount, setRecordCount] = useState(0);
  const [storageClearedMsg, setStorageClearedMsg] = useState('');

  const [passwordData, setPasswordData] = useState({ newPass: '', confirm: '' });
  const [passwordMsg, setPasswordMsg] = useState({ text: '', type: '' });
  const [passwordLoading, setPasswordLoading] = useState(false);

  useEffect(() => {
    getAllEnhancements()
      .then((items) => setRecordCount(items.length))
      .catch(console.error);
  }, []);

  const handleChange = (key, value) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    setSaved(false);
  };

  const handleSave = () => {
    saveAppSettings(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleClearStorage = async () => {
    if (!window.confirm('Delete all locally stored upscaled images and history?')) return;
    await clearAllEnhancements();
    setRecordCount(0);
    setStorageClearedMsg('All local enhancement history cleared.');
    setTimeout(() => setStorageClearedMsg(''), 3000);
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordData.newPass !== passwordData.confirm) {
      setPasswordMsg({ text: 'Passwords do not match.', type: 'error' });
      return;
    }
    if (passwordData.newPass.length < 6) {
      setPasswordMsg({ text: 'Password must be at least 6 characters.', type: 'error' });
      return;
    }
    setPasswordLoading(true);
    const result = await changePassword(passwordData.newPass);
    if (result.success) {
      setPasswordMsg({ text: 'Password updated successfully.', type: 'success' });
      setPasswordData({ newPass: '', confirm: '' });
    } else {
      setPasswordMsg({ text: result.error || 'Failed to update password.', type: 'error' });
    }
    setPasswordLoading(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="page-shell" style={{ maxWidth: '880px' }}>
      <motion.div className="model-header" initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
        <SettingsIcon size={36} color="var(--color-primary)" />
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-description">Configure runtime behavior, defaults, and local IndexedDB storage</p>
        </div>
      </motion.div>

      <div className="section-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <Palette size={20} color="var(--color-primary)" />
          <h2 style={{ margin: 0 }}>Appearance &amp; Defaults</h2>
        </div>

        <div className="settings-form-grid">
          <div className="setting-item">
            <label>Theme</label>
            <select value={settings.theme} onChange={(e) => handleChange('theme', e.target.value)}>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="auto">Auto (System)</option>
            </select>
          </div>

          <div className="setting-item">
            <label>Default Super-Resolution Method</label>
            <select value={settings.defaultMethod} onChange={(e) => handleChange('defaultMethod', e.target.value)}>
              <option value="esrgan">ESRGAN 4× (ONNX)</option>
              <option value="bicubic">Bicubic Convolution</option>
              <option value="bilinear">Bilinear Interpolation</option>
              <option value="nearest">Nearest-Neighbor</option>
            </select>
          </div>

          <div className="setting-item">
            <label>Default Download Format</label>
            <select value={settings.defaultFormat} onChange={(e) => handleChange('defaultFormat', e.target.value)}>
              <option value="png">PNG (Lossless)</option>
              <option value="jpeg">JPEG</option>
              <option value="webp">WebP</option>
            </select>
          </div>
        </div>
      </div>

      <div className="section-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <Cpu size={20} color="var(--color-primary)" />
          <h2 style={{ margin: 0 }}>ONNX Inference &amp; Storage</h2>
        </div>

        <div className="settings-form-grid">
          <div className="setting-item">
            <label>ONNX Tile Size (LR pixels)</label>
            <select
              value={settings.tileSize}
              onChange={(e) => handleChange('tileSize', Number(e.target.value))}
            >
              <option value={64}>64 × 64 (Lowest memory)</option>
              <option value={96}>96 × 96 (Balanced default)</option>
              <option value={128}>128 × 128 (Fewer tiles)</option>
            </select>
          </div>

          <div className="setting-item checkbox" style={{ alignSelf: 'end', paddingBottom: '0.5rem' }}>
            <input
              type="checkbox"
              id="autoSaveHistory"
              checked={settings.autoSaveHistory}
              onChange={(e) => handleChange('autoSaveHistory', e.target.checked)}
            />
            <label htmlFor="autoSaveHistory">Save completed runs to browser IndexedDB</label>
          </div>
        </div>

        <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <p style={{ margin: 0, fontWeight: 600 }}>Local Enhancement Storage</p>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
              Currently storing {recordCount} saved record{recordCount === 1 ? '' : 's'} in IndexedDB.
            </p>
          </div>
          <button
            className="btn btn-secondary"
            onClick={handleClearStorage}
            disabled={recordCount === 0}
          >
            <Trash2 size={16} />
            Clear Local History
          </button>
        </div>

        {storageClearedMsg && (
          <div className="alert alert-success" style={{ marginTop: '1rem' }}>{storageClearedMsg}</div>
        )}
      </div>

      {firebaseEnabled && isAuthenticated && (
        <div className="section-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <Lock size={20} color="var(--color-primary)" />
            <h2 style={{ margin: 0 }}>Account Password</h2>
          </div>

          <form onSubmit={handleChangePassword} className="settings-form-grid">
            <div className="setting-item">
              <label>New Password</label>
              <input
                type="password"
                value={passwordData.newPass}
                onChange={(e) => setPasswordData((p) => ({ ...p, newPass: e.target.value }))}
                placeholder="Min 6 characters"
              />
            </div>
            <div className="setting-item">
              <label>Confirm Password</label>
              <input
                type="password"
                value={passwordData.confirm}
                onChange={(e) => setPasswordData((p) => ({ ...p, confirm: e.target.value }))}
                placeholder="Re-enter password"
              />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'end' }}>
              <button type="submit" className="btn btn-primary" disabled={passwordLoading}>
                {passwordLoading ? 'Updating...' : 'Update Password'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleLogout}>
                <LogOut size={16} />
                Logout
              </button>
            </div>
          </form>

          {passwordMsg.text && (
            <div className={`alert ${passwordMsg.type === 'success' ? 'alert-success' : 'alert-error'}`} style={{ marginTop: '1rem' }}>
              {passwordMsg.text}
            </div>
          )}
        </div>
      )}

      {saved && (
        <div className="alert alert-success" style={{ marginBottom: '1rem' }}>
          <Check size={16} />
          Settings saved to localStorage.
        </div>
      )}

      <div style={{ display: 'flex', gap: '1rem' }}>
        <button className="btn btn-primary" onClick={handleSave}>
          <Check size={16} />
          Save Preferences
        </button>
      </div>
    </div>
  );
}
