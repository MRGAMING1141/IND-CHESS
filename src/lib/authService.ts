import {
  deleteUser,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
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

export async function completeUserOnboarding(user: User, payload: OnboardingPayload): Promise<UserPublicProfile> {
  if (!payload.termsAccepted) {
    throw new Error('You must accept the terms to create an account.');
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

  // Check uniqueness first for friendly error message
  const avail = await isUsernameAvailable(payload.username, { allowOfficialHandle });
  if (!avail.available) {
    throw new Error(avail.error || 'Username already taken.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'usernames', check.normalized), {
    uid: user.uid,
    username: payload.username.trim(),
    createdAt: now,
  });

  const isOfficialVerified = Boolean(
    user.emailVerified && user.email?.trim().toLowerCase() === OFFICIAL_VERIFIED_EMAIL,
  );
  const startingElo = user.emailVerified ? getStartingEloForEmail(user.email) : DEFAULT_STARTING_ELO;

  const publicProfile = {
    uid: user.uid,
    username: payload.username.trim(),
    usernameLower: check.normalized,
    displayName,
    avatar,
    avatarModerationStatus:
      payload.avatarModerationStatus === 'pending' ? ('pending' as const) : ('approved' as const),
    country,
    bio,
    rating: startingElo,
    highestRating: startingElo,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    puzzleRating: startingElo,
    puzzleStreak: 0,
    puzzlesSolved: 0,
    dailyPuzzleStreak: 0,
    bestDailyPuzzleStreak: 0,
    lastDailyPuzzleDate: '',
    showFriendsPublicly: true,
    allowChallenges: true,
    status: 'active' as const,
    role: 'user' as const,
    coins: 250,
    gems: 35,
    isOnline: true,
    verified: isOfficialVerified,
    lastSeenAt: now,
    usernameChangedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  batch.set(doc(db, 'users', user.uid), publicProfile);

  batch.set(doc(db, 'userPrivate', user.uid), {
    uid: user.uid,
    email: (user.email || '').slice(0, 160),
    termsAccepted: true,
    theme: payload.theme,
    boardTheme: payload.boardTheme,
    soundEnabled: payload.soundEnabled,
    showCoordinates: payload.showCoordinates,
    showHintArrows: true,
    lastDailyClaimDate: '',
    walletCoins: 250,
    walletGems: 35,
    walletExp: 0,
    ownedShopItems: [...DEFAULT_OWNED_SHOP_ITEMS],
    blockedUids: [],
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  const fresh = await fetchUserProfile(user.uid);
  return fresh ?? (publicProfile as unknown as UserPublicProfile);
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
    ).slice(0, 60);
  }
  try {
    await updateDoc(doc(db, 'userPrivate', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccountAndData(user: User, usernameLower?: string): Promise<void> {
  try {
    if (usernameLower) {
      await deleteDoc(doc(db, 'usernames', usernameLower));
    }
    await deleteDoc(doc(db, 'userPrivate', user.uid));
    await deleteDoc(doc(db, 'users', user.uid));
    await deleteUser(user);
  } catch (error) {
    if (error instanceof Error && error.message.includes('requires-recent-login')) {
      throw new Error('For your security, please sign out and sign in with Google again before deleting your account.');
    }
    handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}`);
  }
}
