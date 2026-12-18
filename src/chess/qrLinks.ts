export type QrDeepLink =
  | { kind: 'join_room'; roomCode: string }
  | { kind: 'add_friend'; username: string }
  | { kind: 'none' };

export const VERIFIED_PUBLIC_ORIGIN = 'https://indchess.vercel.app';

const ROOM_CODE_REGEX = /^[A-Z0-9]{4,10}$/;
const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export function getVerifiedAppOrigin(currentOrigin?: string): string {
  const origin = (currentOrigin || '').trim().replace(/\/+$/, '');
  if (!origin) return VERIFIED_PUBLIC_ORIGIN;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return parsed.origin;
    }
    if (host === 'indchess.vercel.app') {
      return VERIFIED_PUBLIC_ORIGIN;
    }
  } catch {
    return VERIFIED_PUBLIC_ORIGIN;
  }
  return VERIFIED_PUBLIC_ORIGIN;
}

export function sanitizeRoomCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return ROOM_CODE_REGEX.test(cleaned) ? cleaned : null;
}

export function sanitizeUsernameHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  return USERNAME_REGEX.test(cleaned) ? cleaned : null;
}

export function buildFriendQrUrl(origin: string, pathname: string, username: string): string {
  const clean = sanitizeUsernameHandle(username);
  const safeOrigin = getVerifiedAppOrigin(origin);
  const basePath = pathname && pathname !== '/' ? pathname.replace(/\/+$/, '') : '';
  if (!clean) return `${safeOrigin}${basePath}`;
  return `${safeOrigin}${basePath}/?addFriend=${encodeURIComponent(clean)}`.replace(/\/\/\?/, '/?');
}

export function buildChallengeQrUrl(origin: string, pathname: string, roomCode: string): string {
  const clean = sanitizeRoomCode(roomCode);
  const safeOrigin = getVerifiedAppOrigin(origin);
  const basePath = pathname && pathname !== '/' ? pathname.replace(/\/+$/, '') : '';
  if (!clean) return `${safeOrigin}${basePath}`;
  return `${safeOrigin}${basePath}/?join=${encodeURIComponent(clean)}`.replace(/\/\/\?/, '/?');
}

export function parseQrDeepLink(search: string, pathname = '', hash = ''): QrDeepLink {
  const searchParams = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const hashClean = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashParams = new URLSearchParams(
    hashClean.includes('=') ? hashClean.replace(/^[/?]+/, '') : '',
  );

  // Support clean path links like /join/MRA6ZU or /room/MRA6ZU
  const pathMatchJoin = pathname.match(/^\/(?:join|room)\/([A-Za-z0-9_-]{4,12})\/?$/i);
  const joinFromPath = pathMatchJoin ? sanitizeRoomCode(pathMatchJoin[1]) : null;
  if (joinFromPath) {
    return { kind: 'join_room', roomCode: joinFromPath };
  }

  const joinRaw =
    searchParams.get('join') ??
    searchParams.get('room') ??
    hashParams.get('join') ??
    hashParams.get('room');
  const roomCode = sanitizeRoomCode(joinRaw);
  if (roomCode) {
    return { kind: 'join_room', roomCode };
  }

  const pathMatchFriend = pathname.match(/^\/addFriend\/(@?[A-Za-z0-9_]{3,24})\/?$/i);
  const friendFromPath = pathMatchFriend ? sanitizeUsernameHandle(pathMatchFriend[1]) : null;
  if (friendFromPath) {
    return { kind: 'add_friend', username: friendFromPath };
  }

  const friendRaw =
    searchParams.get('addFriend') ??
    searchParams.get('player') ??
    searchParams.get('friend') ??
    hashParams.get('addFriend') ??
    hashParams.get('player');
  const username = sanitizeUsernameHandle(friendRaw);
  if (username) {
    return { kind: 'add_friend', username };
  }

  return { kind: 'none' };
}
