/**
 * ProtectedRoute Component
 * ========================
 * Enforces authentication only when Firebase Auth is configured.
 * When running in local browser workspace mode (no Firebase env keys),
 * routes remain directly accessible without mock login walls.
 */

import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import LoadingSpinner from './LoadingSpinner';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, loading, firebaseEnabled } = useAuth();

  if (loading) {
    return (
      <div className="loading-page">
        <LoadingSpinner />
      </div>
    );
  }

  if (firebaseEnabled && !isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
