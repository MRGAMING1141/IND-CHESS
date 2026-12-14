import type { AiDifficulty, AnalyzedMove } from './types';
import { analyzeGamePgn, findBestMove, type EngineSearchResult } from './engine';

interface PendingTask {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

class ChessEngineClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingTask>();

  private getWorker(): Worker | null {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (event: MessageEvent<{ id: number; type: string; result?: EngineSearchResult | null; analysis?: { moves: AnalyzedMove[]; whiteAccuracy: number; blackAccuracy: number }; error?: string }>) => {
          const data = event.data;
          const task = this.pending.get(data.id);
          if (!task) return;
          this.pending.delete(data.id);
          if (data.type === 'error') {
            task.reject(new Error(data.error || 'Engine error'));
          } else if (data.type === 'searchResult') {
            task.resolve(data.result ?? null);
          } else if (data.type === 'analyzeResult') {
            task.resolve(data.analysis);
          }
        };
        this.worker.onerror = () => {
          // Reset worker on fatal error so next request falls back cleanly
          this.worker?.terminate();
          this.worker = null;
          for (const [, task] of this.pending) {
            task.reject(new Error('Chess engine worker restarted'));
          }
          this.pending.clear();
        };
      } catch {
        this.worker = null;
      }
    }
    return this.worker;
  }

  async searchBestMove(
    fen: string,
    difficulty: AiDifficulty,
    timeLimitMs?: number,
    deterministic?: boolean,
  ): Promise<EngineSearchResult | null> {
    const worker = this.getWorker();
    if (!worker) {
      return findBestMove(fen, { difficulty, timeLimitMs, deterministic });
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) => resolve(v as EngineSearchResult | null),
        reject,
      });
      worker.postMessage({ id, type: 'search', fen, difficulty, timeLimitMs, deterministic });
    });
  }

  async analyzePgn(
    pgn: string,
    depth: number = 2,
  ): Promise<{ moves: AnalyzedMove[]; whiteAccuracy: number; blackAccuracy: number }> {
    const worker = this.getWorker();
    if (!worker) {
      return analyzeGamePgn(pgn, depth);
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) =>
          resolve(v as { moves: AnalyzedMove[]; whiteAccuracy: number; blackAccuracy: number }),
        reject,
      });
      worker.postMessage({ id, type: 'analyze', pgn, depth });
    });
  }
}

export const engineClient = new ChessEngineClient();
