/**
 * Authentication Context
 * ======================
 * Manages Firebase Authentication when Firebase environment variables are
 * configured. When Firebase is not configured, exposes local workspace mode
 * without any fake/mock user objects.
 */

import { createContext, useState, useEffect, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  onAuthStateChanged,
  updateProfile,
  updateEmail,
  updatePassword,
} from 'firebase/auth';
import { getFirebaseAuth, isFirebaseConfigured } from '../utils/firebase';

export const AuthContext = createContext();

function formatAuthError(code) {
  const errorMap = {
    'auth/invalid-email': 'Invalid email address',
    'auth/user-disabled': 'User account has been disabled',
    'auth/user-not-found': 'User not found',
    'auth/wrong-password': 'Incorrect password',
    'auth/email-already-in-use': 'Email already in use',
    'auth/weak-password': 'Password should be at least 6 characters',
    'auth/operation-not-allowed': 'Operation not allowed',
    'auth/too-many-requests': 'Too many login attempts. Please try again later.',
  };
  return errorMap[code] || 'Authentication error. Please try again.';
}

export function AuthProvider({ children }) {
  const firebaseEnabled = isFirebaseConfigured();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(firebaseEnabled);
  const [error, setError] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    if (!firebaseEnabled) {
      setLoading(false);
      return;
    }

    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setIsAuthenticated(Boolean(currentUser));
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [firebaseEnabled]);

  const requireFirebase = () => {
    if (!firebaseEnabled) {
      const msg = 'Firebase is not configured. Add VITE_FIREBASE_* keys in web/.env.local to use cloud authentication.';
      setError(msg);
      return { ok: false, error: msg };
    }
    return { ok: true };
  };

  const register = useCallback(async (email, password, displayName) => {
    const check = requireFirebase();
    if (!check.ok) return { success: false, error: check.error };

    try {
      setError(null);
      const auth = getFirebaseAuth();
      const { user: newUser } = await createUserWithEmailAndPassword(auth, email, password);
      if (displayName) {
        await updateProfile(newUser, { displayName });
      }
      await sendEmailVerification(newUser);
      setUser(newUser);
      setIsAuthenticated(true);
      return { success: true, user: newUser };
    } catch (err) {
      const errorMessage = formatAuthError(err.code);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  }, [firebaseEnabled]);

  const login = useCallback(async (email, password) => {
    const check = requireFirebase();
    if (!check.ok) return { success: false, error: check.error };

    try {
      setError(null);
      const auth = getFirebaseAuth();
      const { user: signedInUser } = await signInWithEmailAndPassword(auth, email, password);
      setUser(signedInUser);
      setIsAuthenticated(true);
      return { success: true, user: signedInUser };
    } catch (err) {
      const errorMessage = formatAuthError(err.code);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  }, [firebaseEnabled]);

  const logout = useCallback(async () => {
    if (!firebaseEnabled) {
      setUser(null);
      setIsAuthenticated(false);
      return { success: true };
    }
    try {
      setError(null);
      const auth = getFirebaseAuth();
      await firebaseSignOut(auth);
      setUser(null);
      setIsAuthenticated(false);
      return { success: true };
    } catch (err) {
      const errorMessage = formatAuthError(err.code);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  }, [firebaseEnabled]);

  const resetPassword = useCallback(async (email) => {
    const check = requireFirebase();
    if (!check.ok) return { success: false, error: check.error };

    try {
      setError(null);
      const auth = getFirebaseAuth();
      await sendPasswordResetEmail(auth, email);
      return { success: true };
    } catch (err) {
      const errorMessage = formatAuthError(err.code);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  }, [firebaseEnabled]);

  const updateUserProfile = useCallback(async (updates) => {
    const check = requireFirebase();
    if (!check.ok) return { success: false, error: check.error };
    if (!user) return { success: false, error: 'User not authenticated' };

    try {
      setError(null);
      const auth = getFirebaseAuth();
      const currentUser = auth.currentUser;
      if (updates.displayName) {
        await updateProfile(currentUser, { displayName: updates.displayName });
      }
      if (updates.photoURL) {
        await updateProfile(currentUser, { photoURL: updates.photoURL });
      }
      if (updates.email && updates.email !== user.email) {
        await updateEmail(currentUser, updates.email);
      }
      setUser(currentUser);
      return { success: true };
    } catch (err) {
      const errorMessage = formatAuthError(err.code);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  }, [firebaseEnabled, user]);

  const changePassword = useCallback(async (newPassword) => {
    const check = requireFirebase();
    if (!check.ok) return { success: false, error: check.error };
    if (!user) return { success: false, error: 'User not authenticated' };

    try {
      setError(null);
      const auth = getFirebaseAuth();
      await updatePassword(auth.currentUser, newPassword);
      return { success: true };
    } catch (err) {
      const errorMessage = formatAuthError(err.code);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  }, [firebaseEnabled, user]);

  const deleteAccount = useCallback(async () => {
    const check = requireFirebase();
    if (!check.ok) return { success: false, error: check.error };
    if (!user) return { success: false, error: 'User not authenticated' };

    try {
      setError(null);
      const auth = getFirebaseAuth();
      await auth.currentUser.delete();
      setUser(null);
      setIsAuthenticated(false);
      return { success: true };
    } catch (err) {
      const errorMessage = formatAuthError(err.code);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  }, [firebaseEnabled, user]);

  const value = {
    user,
    loading,
    error,
    isAuthenticated,
    firebaseEnabled,
    register,
    login,
    logout,
    resetPassword,
    updateUserProfile,
    changePassword,
    deleteAccount,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthContext;
