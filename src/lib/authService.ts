import {
  deleteUser,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import type {
  AvatarModerationStatus,
  BoardThemeId,
  ThemeMode,
  UserPrivateSettings,
  UserPublicProfile,
} from '../chess/types';
import { DEFAULT_OWNED_SHOP_ITEMS } from '../chess/shop';
import {
  buildOnboardingCorePublicProfile,
  buildOnboardingPrivateSettings,
} from '../chess/hardening';
import {
  canChangeUsername,
  canClaimOfficialHandle,
  DEFAULT_STARTING_ELO,
  getStartingEloForEmail,
  isBootstrappedAdminEmail,
  OFFICIAL_VERIFIED_EMAIL,
  sanitizeAvatarUrl,
  validateUsername,
} from '../chess/validation';

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function logoutUser(uid?: string): Promise<void> {
  if (uid) {
    try {
      await updateDoc(doc(db, 'users', uid), {
        isOnline: false,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Best-effort offline presence update
    }
  }
  await signOut(auth);
}

export async function fetchUserProfile(uid: string): Promise<UserPublicProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserPublicProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchUserPrivateSettings(uid: string): Promise<UserPrivateSettings | null> {
  const path = `userPrivate/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'userPrivate', uid));
    return snap.exists() ? (snap.data() as UserPrivateSettings) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isBootstrappedAdminEmail(user.email)) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureOfficialVerifiedBadge(
  user: User,
  profile: UserPublicProfile,
): Promise<UserPublicProfile> {
  if (
    user.emailVerified &&
    user.email?.trim().toLowerCase() === OFFICIAL_VERIFIED_EMAIL &&
    !profile.verified
  ) {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        verified: true,
        updatedAt: serverTimestamp(),
      });
      return { ...profile, verified: true };
    } catch {
      return profile;
    }
  }
  return profile;
}

export async function isUsernameAvailable(
  rawUsername: string,
  options?: { allowOfficialHandle?: boolean },
): Promise<{ available: boolean; error?: string }> {
  const validation = validateUsername(rawUsername, options);
  if (!validation.valid) {
    return { available: false, error: validation.error };
  }
  const path = `usernames/${validation.normalized}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', validation.normalized));
    return {
      available: !snap.exists(),
      error: snap.exists() ? 'That username is already taken.' : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface OnboardingPayload {
  username: string;
  displayName: string;
  avatar: string;
  avatarModerationStatus?: AvatarModerationStatus;
  country: string;
  bio: string;
  termsAccepted: boolean;
  theme: ThemeMode;
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
  showCoordinates: boolean;
}

function isPermissionDenied(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('Missing or insufficient permissions')
  );
}

function getErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && code ? code : 'unknown';
}

export async function ensureUserPrivateSettings(
  user: User,
  prefs: Pick<OnboardingPayload, 'theme' | 'boardTheme' | 'soundEnabled' | 'showCoordinates'>,
): Promise<UserPrivateSettings | null> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return null;
  const ref = doc(db, 'userPrivate', user.uid);
  const now = serverTimestamp();

  const fullPayload = buildOnboardingPrivateSettings(
    {
      uid: user.uid,
      email: user.email || '',
      theme: prefs.theme,
      boardTheme: prefs.boardTheme,
      soundEnabled: prefs.soundEnabled,
      showCoordinates: prefs.showCoordinates,
      ownedShopItems: [...DEFAULT_OWNED_SHOP_ITEMS],
      now,
    },
    'full',
  );

  try {
    await setDoc(ref, fullPayload);
    return fullPayload as unknown as UserPrivateSettings;
  } catch (err) {
    if (!isPermissionDenied(err)) {
      console.warn('[Onboarding] Could not initialize userPrivate settings:', getErrorCode(err));
      return null;
    }
    const corePayload = buildOnboardingPrivateSettings(
      {
        uid: user.uid,
        email: user.email || '',
        theme: prefs.theme,
        boardTheme: prefs.boardTheme,
        soundEnabled: prefs.soundEnabled,
        showCoordinates: prefs.showCoordinates,
        now,
      },
      'core',
    );
    try {
      await setDoc(ref, corePayload);
      return corePayload as unknown as UserPrivateSettings;
    } catch (fallbackErr) {
      console.warn(
        '[Onboarding] Core userPrivate fallback also denied:',
        getErrorCode(fallbackErr),
      );
      return null;
    }
  }
}

export async function completeUserOnboarding(user: User, payload: OnboardingPayload): Promise<UserPublicProfile> {
  if (!payload.termsAccepted) {
    throw new Error('You must accept the terms to create an account.');
  }
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
    throw new Error('Could not finish setup: your Google sign-in session expired. Please sign in again.');
  }
  const allowOfficialHandle = Boolean(user.emailVerified && canClaimOfficialHandle(user.email));
  const check = validateUsername(payload.username, { allowOfficialHandle });
  if (!check.valid) {
    throw new Error(check.error || 'Invalid username.');
  }
  const displayName = payload.displayName.trim().slice(0, 40) || check.normalized;
  const country = /^[A-Z]{2,3}$/.test(payload.country) ? payload.country : 'IN';
  const bio = payload.bio.trim().slice(0, 200);
  const avatar = sanitizeAvatarUrl(payload.avatar);

  // Check if profile was already created on a previous attempt/device
  const existingProfile = await fetchUserProfile(user.uid).catch(() => null);
  if (existingProfile) {
    await ensureUserPrivateSettings(user, payload).catch(() => null);
    return existingProfile;
  }

  // Check uniqueness first for friendly error message
  const avail = await isUsernameAvailable(payload.username, { allowOfficialHandle });
  if (!avail.available) {
    throw new Error(avail.error || 'Username already taken.');
  }

  const startingElo = user.emailVerified ? getStartingEloForEmail(user.email) : DEFAULT_STARTING_ELO;

  const commitCoreProfile = async () => {
    const now = serverTimestamp();
    const publicProfile = buildOnboardingCorePublicProfile({
      uid: user.uid,
      username: payload.username.trim(),
      usernameLower: check.normalized,
      displayName,
      avatar,
      avatarModerationStatus: payload.avatarModerationStatus,
      country,
      bio,
      startingElo,
      now,
    });
    const batch = writeBatch(db);
    batch.set(doc(db, 'usernames', check.normalized), {
      uid: user.uid,
      username: payload.username.trim(),
      createdAt: now,
    });
    batch.set(doc(db, 'users', user.uid), publicProfile);
    await batch.commit();
    return publicProfile;
  };

  let createdProfile: Record<string, unknown>;
  try {
    createdProfile = await commitCoreProfile();
  } catch (firstErr) {
    if (!isPermissionDenied(firstErr)) {
      const code = getErrorCode(firstErr);
      throw new Error(
        `Could not finish setup (${code}). Please check your connection and try again.`,
      );
    }

    // Refresh Firebase ID token once and inspect whether a concurrent write succeeded
    try {
      await user.getIdToken(true);
    } catch {
      // Ignore refresh failure and surface accurate diagnostic below
    }

    const afterErrProfile = await fetchUserProfile(user.uid).catch(() => null);
    if (afterErrProfile) {
      await ensureUserPrivateSettings(user, payload).catch(() => null);
      return afterErrProfile;
    }

    const takenSnap = await getDoc(doc(db, 'usernames', check.normalized)).catch(() => null);
    if (takenSnap?.exists() && takenSnap.data()?.uid !== user.uid) {
      throw new Error('That username was just claimed by another player. Please choose a different username.');
    }

    try {
      createdProfile = await commitCoreProfile();
    } catch (retryErr) {
      const code = getErrorCode(retryErr);
      const authOk = auth.currentUser?.uid === user.uid;
      const emailVer = user.emailVerified ? 'yes' : 'no';
      console.error('[Onboarding] Core profile batch failed:', {
        code,
        uid: user.uid,
        usernameLower: check.normalized,
        startingElo,
        emailVerified: user.emailVerified,
        avatarKind: avatar.startsWith('data:') ? 'data_url' : avatar.startsWith('http') ? 'url' : 'preset',
      });
      throw new Error(
        `Account setup blocked by Firestore (${code} · step=profile · auth=${authOk ? 'ok' : 'mismatch'} · emailVerified=${emailVer}). Please sign out, sign in again, or ask the owner to check deployed Firestore rules.`,
      );
    }
  }

  // Write userPrivate separately so optional wallet/shop settings can never break signup
  await ensureUserPrivateSettings(user, payload).catch(() => null);

  const fresh = await fetchUserProfile(user.uid).catch(() => null);
  return fresh ?? (createdProfile as unknown as UserPublicProfile);
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName?: string;
    avatar?: string;
    avatarModerationStatus?: AvatarModerationStatus;
    country?: string;
    bio?: string;
    showFriendsPublicly?: boolean;
    allowChallenges?: boolean;
    isOnline?: boolean;
    coins?: number;
    gems?: number;
  },
): Promise<void> {
  const path = `users/${uid}`;
  const clean: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  };
  if (typeof updates.displayName === 'string') clean.displayName = updates.displayName.trim().slice(0, 40) || 'Player';
  if (typeof updates.avatar === 'string') clean.avatar = sanitizeAvatarUrl(updates.avatar);
  if (updates.avatarModerationStatus === 'approved' || updates.avatarModerationStatus === 'pending') {
    clean.avatarModerationStatus = updates.avatarModerationStatus;
  }
  if (typeof updates.country === 'string' && /^[A-Z]{2,3}$/.test(updates.country)) clean.country = updates.country;
  if (typeof updates.bio === 'string') clean.bio = updates.bio.trim().slice(0, 200);
  if (typeof updates.showFriendsPublicly === 'boolean') clean.showFriendsPublicly = updates.showFriendsPublicly;
  if (typeof updates.allowChallenges === 'boolean') clean.allowChallenges = updates.allowChallenges;
  if (typeof updates.isOnline === 'boolean') clean.isOnline = updates.isOnline;
  if (typeof updates.coins === 'number' && Number.isFinite(updates.coins)) {
    clean.coins = Math.max(0, Math.floor(updates.coins));
  }
  if (typeof updates.gems === 'number' && Number.isFinite(updates.gems)) {
    clean.gems = Math.max(0, Math.floor(updates.gems));
  }

  try {
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function changeUserUsername(
  profile: UserPublicProfile,
  rawNewUsername: string,
  userEmail?: string | null,
  emailVerified?: boolean,
): Promise<string> {
  const allowOfficialHandle = Boolean(emailVerified && canClaimOfficialHandle(userEmail));
  const check = validateUsername(rawNewUsername, { allowOfficialHandle });
  if (!check.valid) {
    throw new Error(check.error || 'Invalid username.');
  }
  if (check.normalized === profile.usernameLower) {
    throw new Error('New username must be different from your current username.');
  }

  if (!allowOfficialHandle) {
    const ts = profile.usernameChangedAt as Timestamp | undefined;
    const lastMs = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
    const cooldown = canChangeUsername(lastMs);
    if (!cooldown.allowed) {
      throw new Error(`You can change your username again in ${cooldown.daysRemaining} day(s).`);
    }
  }

  const avail = await isUsernameAvailable(rawNewUsername, { allowOfficialHandle });
  if (!avail.available) {
    throw new Error(avail.error || 'Username already taken.');
  }

  const trimmed = rawNewUsername.trim();
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'usernames', check.normalized), {
    uid: profile.uid,
    username: trimmed,
    createdAt: now,
  });
  batch.delete(doc(db, 'usernames', profile.usernameLower));
  batch.update(doc(db, 'users', profile.uid), {
    username: trimmed,
    usernameLower: check.normalized,
    usernameChangedAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
    return trimmed;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function updateUserPrivateSettings(
  uid: string,
  updates: Partial<
    Pick<
      UserPrivateSettings,
      | 'theme'
      | 'boardTheme'
      | 'pieceStyle'
      | 'soundPack'
      | 'animationPack'
      | 'reelMode'
      | 'reelSpeed'
      | 'soundEnabled'
      | 'soundVolume'
      | 'pieceAnimation'
      | 'showCoordinates'
      | 'showHintArrows'
      | 'shortcutsEnabled'
      | 'shortcuts'
      | 'lastDailyClaimDate'
      | 'walletCoins'
      | 'walletGems'
      | 'walletExp'
      | 'ownedShopItems'
      | 'blockedUids'
    >
  >,
): Promise<void> {
  const path = `userPrivate/${uid}`;
  const clean: Record<string, unknown> = {
    ...updates,
    updatedAt: serverTimestamp(),
  };
  if (Array.isArray(updates.ownedShopItems)) {
    clean.ownedShopItems = Array.from(
      new Set([...DEFAULT_OWNED_SHOP_ITEMS, ...updates.ownedShopItems.filter((x) => typeof x === 'string')]),
    ).slice(0, 120);
  }
  try {
    await updateDoc(doc(db, 'userPrivate', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccountAndData(user: User, usernameLower?: string): Promise<void> {
  try {
    // Require a recent sign-in BEFORE deleting any Firestore documents so a
    // failed requires-recent-login check can never permanently wipe user data.
    const lastSignInMs = user.metadata.lastSignInTime
      ? Date.parse(user.metadata.lastSignInTime)
      : 0;
    const isStaleSession = !Number.isFinite(lastSignInMs) || Date.now() - lastSignInMs > 4 * 60 * 1000;
    if (isStaleSession) {
      try {
        await reauthenticateWithPopup(user, googleProvider);
      } catch (reauthErr) {
        const msg = reauthErr instanceof Error ? reauthErr.message : '';
        if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
          throw new Error('Account deletion cancelled. No data was removed.');
        }
        throw new Error(
          'For your security, please sign out and sign in with Google again before deleting your account.',
        );
      }
    }

    const batch = writeBatch(db);
    if (usernameLower) {
      batch.delete(doc(db, 'usernames', usernameLower));
    }
    batch.delete(doc(db, 'userPrivate', user.uid));
    batch.delete(doc(db, 'users', user.uid));
    await batch.commit();
    await deleteUser(user);
  } catch (error) {
    if (error instanceof Error && error.message.includes('requires-recent-login')) {
      throw new Error('For your security, please sign out and sign in with Google again before deleting your account.');
    }
    if (error instanceof Error && error.message.startsWith('Account deletion cancelled.')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}`);
  }
}
