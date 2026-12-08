/**
 * Profile / Workspace Status Page
 * ================================
 * Displays genuine Firebase account controls (when configured) and real local
 * IndexedDB workspace statistics (never hardcoded mock numbers or alerts).
 */

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { User, Calendar, Save, X, Edit2, HardDrive } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { computeDashboardStats } from '../utils/storage';
import { formatFileSize } from '../utils/imageProcessing';

export default function Profile() {
  const { user, firebaseEnabled, updateUserProfile, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [stats, setStats] = useState({ totalImages: 0, totalOutputBytes: 0, avgTimeSec: 0 });
  const [formData, setFormData] = useState({
    displayName: user?.displayName || '',
    email: user?.email || '',
  });

  useEffect(() => {
    computeDashboardStats().then(setStats).catch(console.error);
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    const result = await updateUserProfile({ displayName: formData.displayName });
    if (result.success) {
      setMessage('Profile updated successfully.');
      setIsEditing(false);
    } else {
      setMessage(result.error || 'Failed to update profile');
    }
    setLoading(false);
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Delete your Firebase account permanently?')) return;
    setLoading(true);
    const result = await deleteAccount();
    if (result.success) {
      navigate('/login');
    } else {
      setMessage(result.error || 'Failed to delete account');
      setLoading(false);
    }
  };

  return (
    <div className="page-shell" style={{ maxWidth: '880px' }}>
      <motion.div className="model-header" initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
        {firebaseEnabled ? <User size={36} color="var(--color-primary)" /> : <HardDrive size={36} color="var(--color-primary)" />}
        <div>
          <h1 className="page-title">{firebaseEnabled ? 'Account Profile' : 'Local Workspace'}</h1>
          <p className="page-description">
            {firebaseEnabled
              ? 'Manage your Firebase account and view local processing statistics'
              : 'Running in 100% private client-side mode (all runs stored locally in IndexedDB)'}
          </p>
        </div>
      </motion.div>

      {firebaseEnabled && user && (
        <div className="section-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', marginBottom: '1.5rem' }}>
            <div className="user-avatar-circle" style={{ width: 64, height: 64, fontSize: '1.5rem' }}>
              {(formData.displayName || formData.email || 'U').charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 style={{ margin: 0 }}>{formData.displayName || 'User'}</h2>
              <p style={{ margin: 0, color: 'var(--color-text-secondary)' }}>{formData.email}</p>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--color-text-tertiary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Calendar size={14} />
                {user?.metadata?.creationTime || 'Active account'}
              </p>
            </div>
          </div>

          {message && (
            <div className={`alert ${message.includes('success') ? 'alert-success' : 'alert-error'}`} style={{ marginBottom: '1rem' }}>
              {message}
            </div>
          )}

          {!isEditing ? (
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => setIsEditing(true)}>
                <Edit2 size={16} />
                Edit Display Name
              </button>
              <button className="btn btn-secondary" onClick={handleDeleteAccount} disabled={loading}>
                Delete Account
              </button>
            </div>
          ) : (
            <form onSubmit={handleSave} style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
              <div className="setting-item" style={{ flex: 1 }}>
                <label>Display Name</label>
                <input
                  type="text"
                  value={formData.displayName}
                  onChange={(e) => setFormData((p) => ({ ...p, displayName: e.target.value }))}
                  disabled={loading}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                <Save size={16} /> Save
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setIsEditing(false)} disabled={loading}>
                <X size={16} /> Cancel
              </button>
            </form>
          )}
        </div>
      )}

      <div className="section-panel">
        <h2>Real Workspace Statistics</h2>
        <div className="dashboard-stats-grid" style={{ marginTop: '1rem', marginBottom: 0 }}>
          <div className="stat-card-panel">
            <div>
              <p className="stat-label">Images Processed</p>
              <p className="stat-value-sm">{stats.totalImages}</p>
            </div>
          </div>
          <div className="stat-card-panel">
            <div>
              <p className="stat-label">IndexedDB Output Storage</p>
              <p className="stat-value-sm">{formatFileSize(stats.totalOutputBytes)}</p>
            </div>
          </div>
          <div className="stat-card-panel">
            <div>
              <p className="stat-label">Average Processing Time</p>
              <p className="stat-value-sm">{stats.totalImages > 0 ? `${stats.avgTimeSec}s` : '—'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
