import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  checkIsAdmin,
  ensureOfficialVerifiedBadge,
  fetchUserPrivateSettings,
  fetchUserProfile,
  logoutUser,
  signInWithGoogle,
  updateUserPrivateSettings,
  updateUserProfile,
} from '../lib/authService';
import {
  appendLocalGame,
  loadCompletedLessons,
  loadLocalGames,
  loadLocalPrefs,
  loadLocalPuzzleProgress,
  markLessonCompleted,
  saveLocalPrefs,
  saveLocalPuzzleProgress,
  type LocalPreferences,
  type LocalPuzzleProgress,
} from '../lib/localStore';
import { subscribeToNotifications } from '../lib/socialService';
import { chessSound } from '../chess/sound';
import type {
  BoardThemeId,
  LocalGameRecord,
  NotificationDoc,
  PageId,
  ThemeMode,
  UserPrivateSettings,
  UserPublicProfile,
} from '../chess/types';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  page: PageId;
  setPage: (p: PageId) => void;
  activeOnlineGameId: string | null;
  setActiveOnlineGameId: (id: string | null) => void;
  analysisPgn: string;
  setAnalysisPgn: (pgn: string) => void;
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserPublicProfile | null;
  privateSettings: UserPrivateSettings | null;
  needsOnboarding: boolean;
  isAdmin: boolean;
  notifications: NotificationDoc[];
  unreadCount: number;
  prefs: LocalPreferences;
  localGames: LocalGameRecord[];
  puzzleProgress: LocalPuzzleProgress;
  completedLessons: string[];
  toast: ToastMessage | null;
  notify: (text: string, tone?: 'info' | 'success' | 'error') => void;
  handleGoogleLogin: () => Promise<void>;
  handleLogout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfileDirect: (p: UserPublicProfile) => void;
  updatePreferences: (patch: Partial<LocalPreferences>) => void;
  saveLocalGame: (rec: LocalGameRecord) => void;
  updateLocalPuzzles: (next: LocalPuzzleProgress) => void;
  completeLesson: (lessonId: string) => void;
  openGameInAnalysis: (pgn: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [page, setPage] = useState<PageId>('Home');
  const [activeOnlineGameId, setActiveOnlineGameId] = useState<string | null>(null);
  const [analysisPgn, setAnalysisPgn] = useState(
    '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O',
  );

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [privateSettings, setPrivateSettings] = useState<UserPrivateSettings | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);

  const [prefs, setPrefs] = useState<LocalPreferences>(() => loadLocalPrefs());
  const [localGames, setLocalGames] = useState<LocalGameRecord[]>(() => loadLocalGames());
  const [puzzleProgress, setPuzzleProgress] = useState<LocalPuzzleProgress>(() => loadLocalPuzzleProgress());
  const [completedLessons, setCompletedLessons] = useState<string[]>(() => loadCompletedLessons());
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 4200);
  }, []);

  // Apply dark/light theme class to <html> and sound setting
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    chessSound.enabled = prefs.soundEnabled;
    saveLocalPrefs(prefs);
  }, [prefs]);

  // Support deep link ?join=ROOMCODE or ?autostart=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setPage('Play');
    }
  }, []);

  const loadUserRecords = useCallback(async (user: User) => {
    const [pub, priv, adminFlag] = await Promise.all([
      fetchUserProfile(user.uid),
      fetchUserPrivateSettings(user.uid),
      checkIsAdmin(user),
    ]);
    setIsAdmin(adminFlag);
    if (pub) {
      const verifiedProfile = await ensureOfficialVerifiedBadge(user, pub);
      setProfile(verifiedProfile);
      setNeedsOnboarding(false);
      void updateUserProfile(user.uid, { isOnline: true }).catch(() => {});
    } else {
      setProfile(null);
      setNeedsOnboarding(true);
    }
    if (priv) {
      setPrivateSettings(priv);
      setPrefs({
        theme: priv.theme,
        boardTheme: priv.boardTheme,
        soundEnabled: priv.soundEnabled,
        showCoordinates: priv.showCoordinates,
      });
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await loadUserRecords(user);
        } catch (err) {
          console.error('Failed loading user profile:', err);
        }
      } else {
        setProfile(null);
        setPrivateSettings(null);
        setNeedsOnboarding(false);
        setIsAdmin(false);
        setNotifications([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadUserRecords]);

  // Subscribe to real-time notifications when signed in
  const uid = profile?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = subscribeToNotifications(uid, setNotifications);
    return unsub;
  }, [authReady, uid]);

  const handleGoogleLogin = useCallback(async () => {
    try {
      await signInWithGoogle();
      notify('Signed in with Google.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        notify(msg, 'error');
      }
    }
  }, [notify]);

  const handleLogout = useCallback(async () => {
    await logoutUser(profile?.uid);
    setPage('Home');
    notify('Signed out.', 'info');
  }, [profile?.uid, notify]);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadUserRecords(firebaseUser);
    }
  }, [firebaseUser, loadUserRecords]);

  const setProfileDirect = useCallback((p: UserPublicProfile) => {
    setProfile(p);
    setNeedsOnboarding(false);
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<LocalPreferences>) => {
      setPrefs((prev) => {
        const next: LocalPreferences = {
          theme: (patch.theme ?? prev.theme) as ThemeMode,
          boardTheme: (patch.boardTheme ?? prev.boardTheme) as BoardThemeId,
          soundEnabled: patch.soundEnabled ?? prev.soundEnabled,
          showCoordinates: patch.showCoordinates ?? prev.showCoordinates,
        };
        if (firebaseUser && profile) {
          void updateUserPrivateSettings(firebaseUser.uid, next).catch(() => {});
        }
        return next;
      });
    },
    [firebaseUser, profile],
  );

  const saveLocalGame = useCallback((rec: LocalGameRecord) => {
    setLocalGames(appendLocalGame(rec));
  }, []);

  const updateLocalPuzzles = useCallback((next: LocalPuzzleProgress) => {
    setPuzzleProgress(next);
    saveLocalPuzzleProgress(next);
  }, []);

  const completeLesson = useCallback((lessonId: string) => {
    setCompletedLessons(markLessonCompleted(lessonId));
  }, []);

  const openGameInAnalysis = useCallback((pgn: string) => {
    setAnalysisPgn(pgn);
    setPage('Analysis');
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        page,
        setPage,
        activeOnlineGameId,
        setActiveOnlineGameId,
        analysisPgn,
        setAnalysisPgn,
        authReady,
        firebaseUser,
        profile,
        privateSettings,
        needsOnboarding,
        isAdmin,
        notifications,
        unreadCount,
        prefs,
        localGames,
        puzzleProgress,
        completedLessons,
        toast,
        notify,
        handleGoogleLogin,
        handleLogout,
        refreshProfile,
        setProfileDirect,
        updatePreferences,
        saveLocalGame,
        updateLocalPuzzles,
        completeLesson,
        openGameInAnalysis,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
