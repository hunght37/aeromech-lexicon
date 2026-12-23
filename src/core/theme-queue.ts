import type { ThemeMode } from './types';

export type ThemeEnqueueResult<T> =
  | { status: 'confirmed'; theme: ThemeMode; value: T }
  | { status: 'superseded'; theme: ThemeMode }
  | { status: 'cancelled'; theme: ThemeMode };

export type ThemeBarrierResult<R> =
  | { status: 'completed'; value: R }
  | { status: 'cancelled' };

export interface ThemeSyncQueueOptions<T> {
  initialTheme: ThemeMode;
  send: (theme: ThemeMode) => Promise<T>;
  extractTheme: (value: T) => ThemeMode;
  onConfirmed?: (info: { theme: ThemeMode; value: T; isLatest: boolean }) => void;
  onRollback?: (confirmedTheme: ThemeMode) => void;
}

export interface ThemeSyncQueue<T> {
  enqueue: (theme: ThemeMode) => Promise<ThemeEnqueueResult<T>>;
  runBarrier: <R>(
    fn: () => Promise<R>,
    options?: {
      extractTheme?: (value: R) => ThemeMode;
      rollbackOnError?: boolean;
    },
  ) => Promise<ThemeBarrierResult<R>>;
  invalidate: (confirmedTheme?: ThemeMode) => void;
  setConfirmedTheme: (theme: ThemeMode) => void;
  getConfirmedTheme: () => ThemeMode;
  isBusy: () => boolean;
}

interface Waiter<T> {
  resolve: (result: ThemeEnqueueResult<T>) => void;
  reject: (err: unknown) => void;
}

interface QueuedTheme<T> {
  theme: ThemeMode;
  epoch: number;
  waiters: Waiter<T>[];
}

interface PendingBarrier {
  epoch: number;
  run: () => Promise<void>;
  cancel: () => void;
}

type CachedValue<T> =
  | { hasValue: false }
  | { hasValue: true; value: T; epoch: number };

/**
 * Serializes and coalesces rapid theme persistence requests so at most one
 * mutation is in flight at a time and the server always converges on the
 * user's latest choice.
 */
export function createThemeSyncQueue<T>(options: ThemeSyncQueueOptions<T>): ThemeSyncQueue<T> {
  let confirmedTheme: ThemeMode = options.initialTheme;
  let lastConfirmedValue: CachedValue<T> = { hasValue: false };
  let epoch = 0;
  let invalidationVersion = 0;
  let lastCommittedBarrierEpoch = 0;
  let running = false;
  let activeEpoch = -1;
  let queuedTheme: QueuedTheme<T> | null = null;
  const pendingBarriers: PendingBarrier[] = [];

  function getQueuedTheme(): QueuedTheme<T> | null {
    return queuedTheme;
  }

  function resolveWaiters(waiters: Waiter<T>[], result: ThemeEnqueueResult<T>): void {
    for (const waiter of waiters) {
      waiter.resolve(result);
    }
  }

  function rejectWaiters(waiters: Waiter<T>[], err: unknown): void {
    for (const waiter of waiters) {
      waiter.reject(err);
    }
  }

  function cancelQueued(): void {
    if (queuedTheme !== null) {
      const stale = queuedTheme;
      queuedTheme = null;
      resolveWaiters(stale.waiters, { status: 'cancelled', theme: stale.theme });
    }
  }

  function cancelPendingBarriers(): void {
    while (pendingBarriers.length > 0) {
      const barrier = pendingBarriers.shift();
      barrier?.cancel();
    }
  }

  function hasPendingWork(): boolean {
    return queuedTheme !== null || pendingBarriers.length > 0;
  }

  function startDrain(): void {
    if (running) return;
    running = true;

    void (async () => {
      try {
        while (true) {
          if (pendingBarriers.length > 0) {
            const barrier = pendingBarriers.shift();
            if (!barrier) continue;
            if (barrier.epoch !== epoch) {
              barrier.cancel();
              continue;
            }
            activeEpoch = barrier.epoch;
            await barrier.run();
            continue;
          }

          if (queuedTheme === null) {
            break;
          }

          const item = queuedTheme;
          queuedTheme = null;

          if (item.epoch !== epoch) {
            resolveWaiters(item.waiters, { status: 'cancelled', theme: item.theme });
            continue;
          }

          activeEpoch = item.epoch;

          if (
            lastConfirmedValue.hasValue &&
            lastConfirmedValue.epoch === item.epoch &&
            confirmedTheme === item.theme &&
            !hasPendingWork()
          ) {
            const cachedValue = lastConfirmedValue.value;
            try {
              options.onConfirmed?.({ theme: confirmedTheme, value: cachedValue, isLatest: true });
            } catch (err) {
              rejectWaiters(item.waiters, err);
              continue;
            }
            resolveWaiters(item.waiters, {
              status: 'confirmed',
              theme: confirmedTheme,
              value: cachedValue,
            });
            continue;
          }

          let value: T;
          let serverTheme: ThemeMode;
          try {
            value = await options.send(item.theme);
            if (item.epoch !== epoch) {
              resolveWaiters(item.waiters, { status: 'cancelled', theme: item.theme });
              continue;
            }
            serverTheme = options.extractTheme(value);
          } catch (err) {
            lastConfirmedValue = { hasValue: false };
            if (item.epoch !== epoch) {
              resolveWaiters(item.waiters, { status: 'cancelled', theme: item.theme });
              continue;
            }

            if (hasPendingWork()) {
              const nextQueued = getQueuedTheme();
              resolveWaiters(item.waiters, {
                status: 'superseded',
                theme: nextQueued !== null ? nextQueued.theme : confirmedTheme,
              });
            } else {
              try {
                options.onRollback?.(confirmedTheme);
              } catch {
                // Preserve the original send error as the rejection reason.
              }
              rejectWaiters(item.waiters, err);
            }
            continue;
          }

          confirmedTheme = serverTheme;
          lastConfirmedValue = { hasValue: true, value, epoch: item.epoch };

          const isLatest = !hasPendingWork();
          try {
            options.onConfirmed?.({ theme: serverTheme, value, isLatest });
          } catch (err) {
            rejectWaiters(item.waiters, err);
            continue;
          }

          if (isLatest) {
            resolveWaiters(item.waiters, { status: 'confirmed', theme: serverTheme, value });
          } else {
            const nextQueued = getQueuedTheme();
            resolveWaiters(item.waiters, {
              status: 'superseded',
              theme: nextQueued !== null ? nextQueued.theme : serverTheme,
            });
          }
        }
      } finally {
        running = false;
        activeEpoch = -1;
        if (!hasPendingWork()) {
          lastConfirmedValue = { hasValue: false };
        }
      }
    })();
  }

  function enqueue(theme: ThemeMode): Promise<ThemeEnqueueResult<T>> {
    return new Promise<ThemeEnqueueResult<T>>((resolve, reject) => {
      const waiter: Waiter<T> = { resolve, reject };
      if (queuedTheme !== null && queuedTheme.epoch === epoch) {
        if (queuedTheme.theme === theme) {
          queuedTheme.waiters.push(waiter);
        } else {
          const previousWaiters = queuedTheme.waiters;
          queuedTheme = { theme, epoch, waiters: [waiter] };
          resolveWaiters(previousWaiters, { status: 'superseded', theme });
        }
      } else {
        cancelQueued();
        queuedTheme = { theme, epoch, waiters: [waiter] };
      }
      startDrain();
    });
  }

  function runBarrier<R>(
    fn: () => Promise<R>,
    barrierOptions?: {
      extractTheme?: (value: R) => ThemeMode;
      rollbackOnError?: boolean;
    },
  ): Promise<ThemeBarrierResult<R>> {
    // Supersede any queued theme-only toggles and ignore stale in-flight callbacks.
    epoch += 1;
    const myEpoch = epoch;
    const myInvalidation = invalidationVersion;
    lastConfirmedValue = { hasValue: false };
    cancelQueued();

    return new Promise<ThemeBarrierResult<R>>((resolve, reject) => {
      const barrier: PendingBarrier = {
        epoch: myEpoch,
        cancel: () => resolve({ status: 'cancelled' }),
        run: async () => {
          try {
            const value = await fn();
            if (
              barrierOptions?.extractTheme &&
              myInvalidation === invalidationVersion &&
              myEpoch > lastCommittedBarrierEpoch
            ) {
              try {
                confirmedTheme = barrierOptions.extractTheme(value);
                lastCommittedBarrierEpoch = myEpoch;
              } catch (extractErr) {
                if (myEpoch === epoch) {
                  throw extractErr;
                }
              }
            }
            lastConfirmedValue = { hasValue: false };
            if (activeEpoch === myEpoch) {
              activeEpoch = -1;
            }
            if (myEpoch !== epoch) {
              resolve({ status: 'cancelled' });
              return;
            }
            resolve({ status: 'completed', value });
          } catch (err) {
            lastConfirmedValue = { hasValue: false };
            if (myEpoch !== epoch) {
              if (activeEpoch === myEpoch) {
                activeEpoch = -1;
              }
              resolve({ status: 'cancelled' });
              return;
            }
            if (barrierOptions?.rollbackOnError && !hasPendingWork()) {
              try {
                options.onRollback?.(confirmedTheme);
              } catch {
                // Preserve the original barrier error as the rejection reason.
              }
            }
            if (activeEpoch === myEpoch) {
              activeEpoch = -1;
            }
            reject(err);
          }
        },
      };
      pendingBarriers.push(barrier);
      startDrain();
    });
  }

  function invalidate(nextConfirmedTheme?: ThemeMode): void {
    epoch += 1;
    invalidationVersion += 1;
    lastConfirmedValue = { hasValue: false };
    cancelQueued();
    cancelPendingBarriers();
    if (nextConfirmedTheme !== undefined) {
      confirmedTheme = nextConfirmedTheme;
    }
  }

  function setConfirmedTheme(theme: ThemeMode): void {
    confirmedTheme = theme;
    lastConfirmedValue = { hasValue: false };
  }

  function getConfirmedTheme(): ThemeMode {
    return confirmedTheme;
  }

  function isBusy(): boolean {
    return (running && activeEpoch === epoch) || hasPendingWork();
  }

  return {
    enqueue,
    runBarrier,
    invalidate,
    setConfirmedTheme,
    getConfirmedTheme,
    isBusy,
  };
}
