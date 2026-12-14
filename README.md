# IND Chess

An online chess platform built with **React 19**, **TypeScript**, **Vite**, **Tailwind CSS v4**, **chess.js**, and **Firebase (Authentication + Cloud Firestore)**.

## Features

- **Six Chess Modes**:
  - **Play vs Computer**: Off-thread Web Worker engine with 6 difficulty levels (`Beginner` to `Max`), live evaluation bar, hints, takebacks, and configurable thinking budget.
  - **Play Online**: Real-time Firestore matchmaking, synchronized clocks, draw offers, resignation, timeout claims, in-game chat with rate/spam sanitization, and player reporting.
  - **Play a Friend**: 6-character room codes, shareable `?join=CODE` deep links, private/public visibility, and rematch creation.
  - **Custom Game**: Custom minutes/increment, side selection, rated/casual toggle, and room visibility.
  - **Two Players Local**: Pass-and-play on a single device with dual clocks, undo, and optional auto-flip.
  - **AI vs AI Arena**: Pit two engine levels against each other with pause/resume controls.
- **Interactive Chessboard**: Custom Staunton SVG pieces, drag-and-drop and click-to-move, legal move indicators, last-move and check highlights, pawn promotion dialog, 4 board themes, coordinates toggle, and Web Audio sound effects.
- **Training & Analysis**:
  - **Verified Puzzles**: Deterministic daily puzzle, 12 verified tactical puzzles across 8 categories, streak tracking, hints, and cloud progress sync.
  - **Interactive Lessons**: 9 guided lessons with validated board exercises.
  - **Game Analysis**: Full PGN import/export validation, move-by-move navigation, evaluation bar, and move classification (`best`, `good`, `inaccuracy`, `mistake`, `blunder`).
- **Accounts, Social & Admin**:
  - **Firebase Google Sign-In** with first-time onboarding (case-insensitive unique username reservation, anti-impersonation checks, display name, country, avatar, bio, and terms).
  - **Profile & Settings**: 14-day username change cooldown, privacy toggles, Light/Dark themes, and confirmed account deletion.
  - **Leaderboards & Friends**: Global/Weekly/Monthly/Country ELO rankings, username search, friend requests, direct match challenges, and real-time notifications.
  - **Protected Admin Dashboard**: User moderation (`active` / `suspended` / `banned`), abuse reports triage, platform announcements, and immutable audit logs.

## Architecture & Migration from Supabase

- The previous unused Supabase stub (`src/lib/supabase.ts` and `@supabase/supabase-js`) was removed so Firebase Authentication and Cloud Firestore act as the single source of truth.
- Firebase client configuration is loaded from `firebase-applet-config.json` (and initializes the named Firestore database ID cleanly).
- Hardened Firestore Security Rules live in `firestore.rules` (validated with `@firebase/eslint-plugin-security-rules`) and composite indexes are defined in `firestore.indexes.json`.

## Scripts

```bash
npm run dev     # Start local Vite dev server (port 3000)
npm run build   # Type-check and build production bundle
npm run lint    # TypeScript check + ESLint validation on firestore.rules
npm run test    # Run unit tests for chess engine, ELO, puzzles, and validation
```

## Production Setup (Firebase Console & Vercel)

1. **Authorized Domains (Firebase Console → Authentication → Settings)**:
   Add `indchess.vercel.app` (and any custom preview domains) to Firebase Authorized Domains so Google Sign-In works in production.
2. **Profile Photo Safety Moderation on Vercel**:
   Add `GEMINI_API_KEY` in Vercel Project Settings → Environment Variables so `/api/moderate-avatar` can screen uploaded profile photos.
3. **Vercel Deployment**:
   `vercel.json` routes `/api/*` to Vercel serverless functions and serves the React SPA for all other routes.