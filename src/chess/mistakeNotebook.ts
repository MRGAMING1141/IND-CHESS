import type { AnalyzedMove } from './types';

export const MISTAKE_NOTEBOOK_KEY = 'indchess_mistake_notebook_v1';
const MAX_NOTEBOOK_ENTRIES = 120;

export interface NotebookEntry {
  id: string;
  fenBefore: string;
  playedSan: string;
  playedUci: string;
  bestMoveSan: string;
  bestMoveUci: string;
  color: 'w' | 'b';
  moveNumber: number;
  classification: 'inaccuracy' | 'mistake' | 'blunder';
  cpLoss: number;
  sourceLabel: string;
  createdAtMs: number;
  attempts: number;
  mastered: boolean;
}

export function makeNotebookEntryId(fenBefore: string, playedUci: string): string {
  const shortFen = fenBefore.split(' ').slice(0, 4).join(' ');
  return `${shortFen}::${playedUci.toLowerCase()}`;
}

export function loadMistakeNotebook(): NotebookEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(MISTAKE_NOTEBOOK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is NotebookEntry =>
        item &&
        typeof item.id === 'string' &&
        typeof item.fenBefore === 'string' &&
        typeof item.bestMoveUci === 'string' &&
        item.bestMoveUci.length >= 4,
    );
  } catch {
    return [];
  }
}

export function saveMistakeNotebook(entries: NotebookEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MISTAKE_NOTEBOOK_KEY, JSON.stringify(entries.slice(0, MAX_NOTEBOOK_ENTRIES)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Adds qualifying mistakes/blunders from an analyzed game into the notebook,
 * deduplicating by position + played move and keeping newest entries first.
 */
export function addAnalyzedMistakesToNotebook(
  existing: NotebookEntry[],
  moves: AnalyzedMove[],
  sourceLabel = 'Game Review',
  nowMs = Date.now(),
): { next: NotebookEntry[]; addedCount: number } {
  const byId = new Map<string, NotebookEntry>();
  for (const e of existing) {
    byId.set(e.id, e);
  }

  let addedCount = 0;
  for (const mv of moves) {
    if (mv.classification !== 'blunder' && mv.classification !== 'mistake') continue;
    if (!mv.bestMoveUci || mv.bestMoveUci === mv.uci) continue;
    const id = makeNotebookEntryId(mv.fenBefore, mv.uci);
    if (byId.has(id)) continue;

    byId.set(id, {
      id,
      fenBefore: mv.fenBefore,
      playedSan: mv.san,
      playedUci: mv.uci,
      bestMoveSan: mv.bestMoveSan,
      bestMoveUci: mv.bestMoveUci,
      color: mv.color,
      moveNumber: mv.moveNumber,
      classification: mv.classification,
      cpLoss: mv.cpLoss,
      sourceLabel,
      createdAtMs: nowMs,
      attempts: 0,
      mastered: false,
    });
    addedCount++;
  }

  const next = [...byId.values()]
    .sort((a, b) => Number(a.mastered) - Number(b.mastered) || b.createdAtMs - a.createdAtMs)
    .slice(0, MAX_NOTEBOOK_ENTRIES);

  return { next, addedCount };
}

export function recordNotebookAttempt(
  entries: NotebookEntry[],
  id: string,
  solved: boolean,
): NotebookEntry[] {
  return entries.map((e) =>
    e.id === id
      ? {
          ...e,
          attempts: e.attempts + 1,
          mastered: solved ? true : e.mastered,
        }
      : e,
  );
}

export function removeNotebookEntry(entries: NotebookEntry[], id: string): NotebookEntry[] {
  return entries.filter((e) => e.id !== id);
}
