# IND Chess — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **PII Isolation**: Email addresses, blocked UID lists, and account preferences live exclusively in `/userPrivate/{userId}` and are readable/writable only by `userId == request.auth.uid` or verified admins. `/users/{userId}` holds zero PII.
2. **Role & Moderation Integrity**: Users cannot write to `/admins/{userId}`, cannot create a `/users/{userId}` document with `status != 'active'`, and cannot alter their own `status` field.
3. **Username Uniqueness**: `/usernames/{usernameLower}` reserves lowercase usernames atomically; users cannot overwrite another player's claimed username.
4. **Game Turn & Slot Authority**:
   - A joining player can only fill an empty `whiteUid` or `blackUid` slot on a `'waiting'` game and cannot overwrite an existing player.
   - Moves are accepted only from the player whose color matches `existing().turn`, must increment `moveCount` by exactly `1`, and must flip `turn`.
   - Terminal State Locking: Once `status` is `'completed'` or `'aborted'`, non-admin clients cannot alter the game outcome or move list.
5. **Private Room Privacy**: Games with `visibility == 'private'` cannot be read or listed by non-participants.
6. **Master Gate Chat Isolation**: Messages in `/games/{gameId}/messages/{messageId}` verify membership via `get()` on the parent `/games/{gameId}` document.
7. **Temporal Integrity**: All `createdAt` fields equal `request.time` on creation and are immutable thereafter; `updatedAt` equals `request.time` on update.
8. **Admin Immutability**: `/adminLogs/{logId}` records are append-only by verified admins and can never be modified or deleted.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Yield `PERMISSION_DENIED`)

1. **Self-Admin Escalation**: Authenticated regular user creates `/admins/{uid}` with `{ uid, grantedBy: uid, createdAt: request.time }`.
2. **Shadow Field Injection on Profile**: User creates `/users/{uid}` including undeclared key `isAdmin: true` or `isVerified: true`.
3. **PII Cross-User Read**: User B executes `get(/userPrivate/{userA})`.
4. **Banned Status Self-Unban**: Suspended user updates `/users/{uid}` with `{ status: 'active', updatedAt: request.time }`.
5. **Username Hijacking**: User B overwrites `/usernames/grandmaster` owned by User A.
6. **Out-of-Turn Move Spoofing**: Black player submits a move update on `/games/{id}` while `existing().turn == 'w'`.
7. **Terminal Game Result Tampering**: Losing player updates a `'completed'` game to change `result` from `'0-1'` to `'1-0'`.
8. **Private Room Eavesdropping**: Unrelated User C executes `get(/games/{privateGameId})` or lists private games.
9. **Double-Join Slot Overwrite**: User C attempts to overwrite `blackUid` on an `'active'` game already occupied by User B.
10. **Oversized String / Denial-of-Wallet Payload**: User writes a 2,000-character chat message to `/games/{id}/messages/{msgId}` or a 300-character document ID.
11. **Unverified Email Spoof**: Caller with matching admin email string but `email_verified: false` attempts to write `/announcements/{id}`.
12. **Client Timestamp Forgery**: User creates `/reports/{id}` with backdated `createdAt` instead of `request.time`.
