/**
 * Navbar Component
 * ================
 * Navigation bar with links, theme toggle, and real auth/workspace indicator.
 */

import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Home,
  Upload,
  BookOpen,
  Info,
  Sun,
  Moon,
  LogOut,
  User,
  BarChart3,
  Image as ImageIcon,
  History,
  Cpu,
  FileText,
  Settings,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, firebaseEnabled, user, logout } = useAuth();
  const [theme, setTheme] = useState('dark');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    setTheme(savedTheme);
    document.documentElement.setAttribute('data-theme', savedTheme);
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    localStorage.setItem('theme', newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
    setShowUserMenu(false);
  };

  const workspaceLinks = [
    { path: '/dashboard', label: 'Dashboard', icon: BarChart3 },
    { path: '/upload', label: 'Upscale', icon: Upload },
    { path: '/gallery', label: 'Gallery', icon: ImageIcon },
    { path: '/history', label: 'History', icon: History },
    { path: '/analytics', label: 'Analytics', icon: BarChart3 },
    { path: '/model-info', label: 'Model', icon: Cpu },
    { path: '/reports', label: 'Reports', icon: FileText },
  ];

  const publicLinks = [
    { path: '/', label: 'Home', icon: Home },
    { path: '/upload', label: 'Upscale', icon: Upload },
    { path: '/documentation', label: 'Docs', icon: BookOpen },
    { path: '/about', label: 'About', icon: Info },
  ];

  const navLinks = !firebaseEnabled || isAuthenticated ? workspaceLinks : publicLinks;

  return (
    <nav className="navbar">
      <div className="navbar-container">
        <Link to={!firebaseEnabled || isAuthenticated ? '/dashboard' : '/'} className="navbar-logo">
          <motion.div whileHover={{ rotate: 180, scale: 1.1 }} transition={{ duration: 0.3 }}>
            <Sparkles size={26} strokeWidth={2} />
          </motion.div>
          <span className="navbar-title">VisionUpscale</span>
        </Link>

        <div className="navbar-links desktop">
          {navLinks.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className={`navbar-link ${location.pathname === link.path ? 'active' : ''}`}
            >
              <link.icon size={17} />
              <span>{link.label}</span>
              {location.pathname === link.path && (
                <motion.div
                  className="navbar-link-indicator"
                  layoutId="navbar-indicator"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
            </Link>
          ))}
        </div>

        <div className="navbar-right">
          <motion.button
            className="theme-toggle"
            onClick={toggleTheme}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
          </motion.button>

          {firebaseEnabled ? (
            isAuthenticated ? (
              <div className="user-menu-container">
                <button
                  className="user-button"
                  onClick={() => setShowUserMenu(!showUserMenu)}
                >
                  <User size={18} />
                  <span>{user?.displayName || user?.email || 'Account'}</span>
                </button>
                {showUserMenu && (
                  <div className="user-dropdown">
                    <Link to="/profile" className="dropdown-item" onClick={() => setShowUserMenu(false)}>
                      <User size={16} />
                      Profile
                    </Link>
                    <Link to="/settings" className="dropdown-item" onClick={() => setShowUserMenu(false)}>
                      <Settings size={16} />
                      Settings
                    </Link>
                    <button className="dropdown-item logout" onClick={handleLogout}>
                      <LogOut size={16} />
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="auth-buttons">
                <Link to="/login" className="btn-nav btn-secondary">Login</Link>
                <Link to="/register" className="btn-nav btn-primary">Sign Up</Link>
              </div>
            )
          ) : (
            <div className="auth-buttons">
              <Link to="/documentation" className="btn-nav btn-secondary" title="Documentation">
                <BookOpen size={16} /> Docs
              </Link>
              <Link to="/settings" className="btn-nav btn-secondary" title="Settings">
                <Settings size={16} />
              </Link>
            </div>
          )}
        </div>

        <button
          className="mobile-menu-button"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label="Toggle menu"
        >
          <span />
          <span />
          <span />
        </button>
      </div>

      {isMobileMenuOpen && (
        <div className="navbar-mobile">
          {navLinks.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className={`navbar-mobile-link ${location.pathname === link.path ? 'active' : ''}`}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <link.icon size={18} />
              <span>{link.label}</span>
            </Link>
          ))}
          <Link to="/documentation" className="navbar-mobile-link" onClick={() => setIsMobileMenuOpen(false)}>
            <BookOpen size={18} />
            <span>Documentation</span>
          </Link>
          <Link to="/settings" className="navbar-mobile-link" onClick={() => setIsMobileMenuOpen(false)}>
            <Settings size={18} />
            <span>Settings</span>
          </Link>
          {firebaseEnabled && isAuthenticated && (
            <button className="navbar-mobile-link logout" onClick={handleLogout}>
              <LogOut size={18} />
              <span>Logout</span>
            </button>
          )}
        </div>
      )}
    </nav>
  );
}
