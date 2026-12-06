import {notifyAndroid} from '../../shared/androidAccount';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { clientAuth, emulatorDemoPin, signInWithEmailAndPassword, signOut } from '../firebaseClient';
import { AppUser, FirebaseStatusInfo } from '../types';

type OfficeLogin = { officeId: string; role: 'manager' | 'clerk' };

interface AuthContextType {
  postgresAuth: boolean;
  loginByOffice: (identity: OfficeLogin, password: string) => Promise<void>;
  user: AppUser | null;
  token: string | null;
  loading: boolean;
  statusInfo: FirebaseStatusInfo | null;
  demoMode: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TOKEN_KEY = 'abyan_gov_token';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [postgresAuth, setPostgresAuth] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const [loading, setLoading] = useState<boolean>(true);
  const [demoMode, setDemoMode] = useState(false);
  const [statusInfo, setStatusInfo] = useState<FirebaseStatusInfo | null>(null);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/healthz');
      if (res.ok) {
        const data = await res.json();
        setStatusInfo(data.firebase);
        setDemoMode(data.demoMode === true);
        setPostgresAuth(data.authentication === 'postgres');
      }
    } catch (e) {
      console.warn('Could not fetch server healthz status:', e);
    }
  };

  const fetchUserProfile = async (authToken: string): Promise<AppUser | null> => {
    try {
      const res = await fetch('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        return data.user as AppUser;
      }
      return null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      await fetchStatus();
      if (token) {
        const profile = await fetchUserProfile(token);
        if (profile && profile.isActive) {
          notifyAndroid({channel:'staff',session:token});
          setUser(profile);
        } else {
          sessionStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
        }
      }
      setLoading(false);
    };

    initAuth();
  }, [token]);

  async function postgresLogin(identity: { email: string } | OfficeLogin, password: string) {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...identity, password }),
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'تعذر تسجيل الدخول.');
    await finishSession(result.token);
  }

  const login = async (email: string, password: string) => {
    if (postgresAuth) return postgresLogin({ email }, password);
    // LoginPage owns submission state; keep it mounted so errors remain visible.
    let resolvedToken: string | null = null;
    const cleanEmail = email.trim().toLowerCase();

    try {
      if (demoMode) {
        if (!cleanEmail.endsWith('@abyan.example') || password.length < 6) {
          throw new Error('أدخل حساباً تجريبياً وكلمة مرور من ستة أحرف على الأقل.');
        }
        resolvedToken = `demo-token-${cleanEmail}`;
      } else {
        const authPassword = emulatorDemoPin && password === '12345' ? '12345-local' : password;
        const userCred = await signInWithEmailAndPassword(clientAuth, cleanEmail, authPassword);
        resolvedToken = await userCred.user.getIdToken();
      }
    } catch (authError: unknown) {
      setLoading(false);
      const err = authError as { code?: string; message?: string };
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        throw new Error('بيانات الدخول غير صحيحة. يرجى التحقق من البريد الإلكتروني وكلمة المرور.');
      }
      throw new Error(err.message || 'فشل تسجيل الدخول. يرجى التحقق من الاتصال وتهيئة الخدمة.');
    }

    await finishSession(resolvedToken);
  };

  async function finishSession(resolvedToken: string) {
    const profile = await fetchUserProfile(resolvedToken);
    if (!profile) {
      setLoading(false);
      throw new Error('الحساب غير متاح. تحقق من تفعيله.');
    }

    if (!profile.isActive) {
      setLoading(false);
      throw new Error('هذا الحساب معطّل من قبل إدارة المنظومة ولا يملك صلاحية الدخول');
    }

    sessionStorage.setItem(TOKEN_KEY, resolvedToken);
    notifyAndroid({channel:'staff',session:resolvedToken});
    setToken(resolvedToken);
    setUser(profile);
    setLoading(false);
  };

  const logout = async () => {
    notifyAndroid({channel:'staff',logout:true});
    try {
      if (postgresAuth && token) {
        await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
      } else if (!postgresAuth) {
        await signOut(clientAuth);
      }
    } catch {
      // Ignore
    }
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  };

  const refreshProfile = async () => {
    if (token) {
      const profile = await fetchUserProfile(token);
      if (profile) setUser(profile);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        statusInfo,
        postgresAuth,
        loginByOffice: postgresLogin,
        demoMode,
        login,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
