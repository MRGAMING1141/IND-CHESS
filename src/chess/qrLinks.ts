export type QrDeepLink =
  | { kind: 'join_room'; roomCode: string }
  | { kind: 'add_friend'; username: string }
  | { kind: 'none' };

const ROOM_CODE_REGEX = /^[A-Z0-9]{4,10}$/;
const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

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
  const basePath = pathname && pathname !== '/' ? pathname.replace(/\/+$/, '') : '';
  if (!clean) return `${origin}${basePath}`;
  return `${origin}${basePath}/?addFriend=${encodeURIComponent(clean)}`.replace(/\/\/\?/, '/?');
}

export function buildChallengeQrUrl(origin: string, pathname: string, roomCode: string): string {
  const clean = sanitizeRoomCode(roomCode);
  const basePath = pathname && pathname !== '/' ? pathname.replace(/\/+$/, '') : '';
  if (!clean) return `${origin}${basePath}`;
  return `${origin}${basePath}/?join=${encodeURIComponent(clean)}`.replace(/\/\/\?/, '/?');
}

export function parseQrDeepLink(search: string): QrDeepLink {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);

  const joinRaw = params.get('join') ?? params.get('room');
  const roomCode = sanitizeRoomCode(joinRaw);
  if (roomCode) {
    return { kind: 'join_room', roomCode };
  }

  const friendRaw = params.get('addFriend') ?? params.get('player') ?? params.get('friend');
  const username = sanitizeUsernameHandle(friendRaw);
  if (username) {
    return { kind: 'add_friend', username };
  }

  return { kind: 'none' };
}
