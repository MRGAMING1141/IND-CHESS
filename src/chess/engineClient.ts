import type { AiDifficulty, AnalyzedMove } from './types';
import {
  analyzeGamePgn,
  findBestMove,
  type EngineSearchOptions,
  type EngineSearchResult,
} from './engine';
import {
  chooseCustomAiMove,
  type CustomGameState,
  type CustomMove,
} from './customRules';
import { capEngineBudgetForDevice } from './hardening';

interface PendingTask {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

function getDeviceHints(): { cores?: number; memoryGb?: number; isTouchMobile: boolean } {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isTouchMobile: false };
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const isTouchMobile =
    window.innerWidth <= 768 && ('ontouchstart' in window || (nav.maxTouchPoints ?? 0) > 0);
  return {
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    isTouchMobile,
  };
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
        this.worker.onmessage = (
          event: MessageEvent<{
            id: number;
            type: string;
            result?: unknown;
            analysis?: { moves: AnalyzedMove[]; whiteAccuracy: number; blackAccuracy: number };
            error?: string;
          }>,
        ) => {
          const data = event.data;
          const task = this.pending.get(data.id);
          if (!task) return;
          this.pending.delete(data.id);
          if (data.type === 'error') {
            task.reject(new Error(data.error || 'Engine error'));
          } else if (data.type === 'searchResult' || data.type === 'searchCustomResult') {
            task.resolve(data.result ?? null);
          } else if (data.type === 'analyzeResult') {
            task.resolve(data.analysis);
          }
        };
        this.worker.onerror = () => {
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
    overrides?: Partial<EngineSearchOptions>,
  ): Promise<EngineSearchResult | null> {
    const hints = getDeviceHints();
    const budget = capEngineBudgetForDevice(
      timeLimitMs ?? 600,
      overrides?.maxDepth,
      hints.cores,
      hints.memoryGb,
      hints.isTouchMobile,
    );
    const effectiveOverrides: Partial<EngineSearchOptions> | undefined =
      overrides || budget.maxDepth !== undefined
        ? { ...overrides, maxDepth: budget.maxDepth }
        : undefined;

    const worker = this.getWorker();
    if (!worker) {
      return findBestMove(fen, {
        ...effectiveOverrides,
        difficulty,
        timeLimitMs: budget.timeLimitMs,
        deterministic,
      });
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) => resolve(v as EngineSearchResult | null),
        reject,
      });
      worker.postMessage({
        id,
        type: 'search',
        fen,
        difficulty,
        timeLimitMs: budget.timeLimitMs,
        deterministic,
        overrides: effectiveOverrides,
      });
    });
  }

  async searchCustomMove(
    state: CustomGameState,
    difficulty: AiDifficulty,
    timeLimitMs?: number,
  ): Promise<{ move: CustomMove; evalCpWhite: number } | null> {
    const hints = getDeviceHints();
    const budget = capEngineBudgetForDevice(
      timeLimitMs ?? 400,
      3,
      hints.cores,
      hints.memoryGb,
      hints.isTouchMobile,
    );
    const worker = this.getWorker();
    if (!worker) {
      return chooseCustomAiMove(state, difficulty, budget.timeLimitMs);
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) => resolve(v as { move: CustomMove; evalCpWhite: number } | null),
        reject,
      });
      worker.postMessage({
        id,
        type: 'searchCustom',
        state,
        difficulty,
        timeLimitMs: budget.timeLimitMs,
      });
    });
  }

  async analyzePgn(
    pgn: string,
    depth: number = 2,
  ): Promise<{ moves: AnalyzedMove[]; whiteAccuracy: number; blackAccuracy: number }> {
    const hints = getDeviceHints();
    const safeDepth = hints.isTouchMobile ? Math.min(depth, 2) : depth;
    const worker = this.getWorker();
    if (!worker) {
      return analyzeGamePgn(pgn, safeDepth);
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: (v) =>
          resolve(v as { moves: AnalyzedMove[]; whiteAccuracy: number; blackAccuracy: number }),
        reject,
      });
      worker.postMessage({ id, type: 'analyze', pgn, depth: safeDepth });
    });
  }
}

export const engineClient = new ChessEngineClient();
