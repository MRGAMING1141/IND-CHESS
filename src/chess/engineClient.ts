import type { AiDifficulty, AnalyzedMove } from './types';
import {
  analyzeGamePgn,
  findBestMove,
  findTopLines,
  type EngineSearchOptions,
  type EngineSearchResult,
  type MultiPvLine,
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
          } else if (
            data.type === 'searchResult' ||
            data.type === 'searchCustomResult' ||
            data.type === 'topLinesResult'
          ) {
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

    const runSync = () =>
      findBestMove(fen, {
        ...effectiveOverrides,
        difficulty,
        timeLimitMs: budget.timeLimitMs,
        deterministic,
      });

    const worker = this.getWorker();
    if (!worker) {
      return runSync();
    }
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timeoutMs = Math.max(2500, budget.timeLimitMs + 2800);
      const timer = window.setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        this.worker?.terminate();
        this.worker = null;
        try {
          resolve(runSync());
        } catch {
          resolve(null);
        }
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (v) => {
          window.clearTimeout(timer);
          resolve(v as EngineSearchResult | null);
        },
        reject: () => {
          window.clearTimeout(timer);
          try {
            resolve(runSync());
          } catch {
            resolve(null);
          }
        },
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
    const runSync = () => chooseCustomAiMove(state, difficulty, budget.timeLimitMs);
    const worker = this.getWorker();
    if (!worker) {
      return runSync();
    }
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timeoutMs = Math.max(2500, budget.timeLimitMs + 2800);
      const timer = window.setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        this.worker?.terminate();
        this.worker = null;
        try {
          resolve(runSync());
        } catch {
          resolve(null);
        }
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (v) => {
          window.clearTimeout(timer);
          resolve(v as { move: CustomMove; evalCpWhite: number } | null);
        },
        reject: () => {
          window.clearTimeout(timer);
          try {
            resolve(runSync());
          } catch {
            resolve(null);
          }
        },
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
    depth: number = 3,
  ): Promise<ReturnType<typeof analyzeGamePgn>> {
    const hints = getDeviceHints();
    const safeDepth = hints.isTouchMobile ? Math.min(depth, 3) : Math.min(depth, 4);
    const worker = this.getWorker();
    if (!worker) {
      return analyzeGamePgn(pgn, safeDepth);
    }
    const id = this.nextId++;
    const timeoutMs = safeDepth >= 4 ? 18000 : safeDepth >= 3 ? 13000 : 8000;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        this.worker?.terminate();
        this.worker = null;
        try {
          resolve(analyzeGamePgn(pgn, 2));
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Analysis timeout'));
        }
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (v) => {
          window.clearTimeout(timer);
          resolve(v as ReturnType<typeof analyzeGamePgn>);
        },
        reject: (err) => {
          window.clearTimeout(timer);
          reject(err);
        },
      });
      worker.postMessage({ id, type: 'analyze', pgn, depth: safeDepth });
    });
  }

  async getTopLines(
    fen: string,
    count: number = 3,
    depth: number = 2,
    timeLimitMs: number = 650,
  ): Promise<MultiPvLine[]> {
    const hints = getDeviceHints();
    const safeDepth = hints.isTouchMobile ? Math.min(depth, 2) : Math.min(depth, 3);
    const runSync = () => findTopLines(fen, count, safeDepth, timeLimitMs);
    const worker = this.getWorker();
    if (!worker) {
      return runSync();
    }
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        resolve([]);
      }, Math.max(2500, timeLimitMs + 2200));

      this.pending.set(id, {
        resolve: (v) => {
          window.clearTimeout(timer);
          resolve(Array.isArray(v) ? (v as MultiPvLine[]) : []);
        },
        reject: () => {
          window.clearTimeout(timer);
          resolve([]);
        },
      });
      worker.postMessage({ id, type: 'topLines', fen, count, depth: safeDepth, timeLimitMs });
    });
  }
}

export const engineClient = new ChessEngineClient();
