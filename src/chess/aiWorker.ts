import { analyzeGamePgn, findBestMove, findTopLines, type EngineSearchOptions } from './engine';
import { chooseCustomAiMove, type CustomGameState } from './customRules';
import type { AiDifficulty } from './types';

export type EngineWorkerRequest =
  | {
      id: number;
      type: 'search';
      fen: string;
      difficulty: AiDifficulty;
      timeLimitMs?: number;
      deterministic?: boolean;
      overrides?: Partial<EngineSearchOptions>;
    }
  | {
      id: number;
      type: 'searchCustom';
      state: CustomGameState;
      difficulty: AiDifficulty;
      timeLimitMs?: number;
    }
  | {
      id: number;
      type: 'analyze';
      pgn: string;
      depth?: number;
    }
  | {
      id: number;
      type: 'topLines';
      fen: string;
      count?: number;
      depth?: number;
      timeLimitMs?: number;
    };

self.onmessage = (event: MessageEvent<EngineWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'search') {
      const result = findBestMove(msg.fen, {
        ...msg.overrides,
        difficulty: msg.difficulty,
        timeLimitMs: msg.timeLimitMs,
        deterministic: msg.deterministic,
      });
      self.postMessage({ id: msg.id, type: 'searchResult', result });
    } else if (msg.type === 'searchCustom') {
      const result = chooseCustomAiMove(msg.state, msg.difficulty, msg.timeLimitMs ?? 350);
      self.postMessage({ id: msg.id, type: 'searchCustomResult', result });
    } else if (msg.type === 'analyze') {
      const analysis = analyzeGamePgn(msg.pgn, msg.depth ?? 3);
      self.postMessage({ id: msg.id, type: 'analyzeResult', analysis });
    } else if (msg.type === 'topLines') {
      const lines = findTopLines(msg.fen, msg.count ?? 3, msg.depth ?? 2, msg.timeLimitMs ?? 650);
      self.postMessage({ id: msg.id, type: 'topLinesResult', result: lines });
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      type: 'error',
      error: err instanceof Error ? err.message : 'Engine calculation failed',
    });
  }
};
