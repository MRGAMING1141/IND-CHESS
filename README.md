# IND Chess

A free, responsive chess platform built with React, TypeScript, Vite, chess.js and Supabase.

## Implemented in phase 1
- Responsive IND Chess interface
- Legal local chess board using chess.js
- Move history, undo, reset and board flip
- Supabase browser client using public environment variables
- Free platform; no subscriptions or payment processing

## Development
Requires Node.js 20.19+ or 22.12+.
```bash
npm install
cp .env.example .env
npm run dev
```
Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`. Never expose a Supabase service-role key in frontend variables.

## Production
```bash
npm run build
npm run preview
```
Deploy on Vercel with the Vite preset. Configure both `VITE_SUPABASE_*` variables before deploying.

## Roadmap
1. Foundation and local board
2. Username registration/login and profiles
3. Server-validated online games and matchmaking
4. Ratings, friends, chat, private rooms and spectators
5. Puzzles, Stockfish analysis, replay and moderation

Online game state, clocks, ratings and permissions must be validated server-side. Enable Row Level Security for every exposed Supabase table.