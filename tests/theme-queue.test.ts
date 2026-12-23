import { describe, expect, it, vi } from 'vitest';
import { createThemeSyncQueue } from '@/core/theme-queue';
import type { ThemeMode } from '@/core/types';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface FakeResponse {
  theme: ThemeMode;
  seq: number;
}

describe('theme sync queue', () => {
  it('TQ-01: serializes rapid Light -> Dark -> Light clicks so server always converges in order', async () => {
    const requests: Array<{ theme: ThemeMode; deferred: Deferred<FakeResponse> }> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const confirmed: Array<{ theme: ThemeMode; isLatest: boolean }> = [];
    const onRollback = vi.fn();

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: (theme) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        const deferred = createDeferred<FakeResponse>();
        requests.push({ theme, deferred });
        return deferred.promise.finally(() => {
          inFlight -= 1;
        });
      },
      extractTheme: (res) => res.theme,
      onConfirmed: ({ theme, isLatest }) => {
        confirmed.push({ theme, isLatest });
      },
      onRollback,
    });

    const p1 = queue.enqueue('dark');
    const p2 = queue.enqueue('light');

    expect(queue.isBusy()).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.theme).toBe('dark');

    requests[0]?.deferred.resolve({ theme: 'dark', seq: 1 });
    const r1 = await p1;
    expect(r1).toEqual({ status: 'superseded', theme: 'light' });
    expect(confirmed).toEqual([{ theme: 'dark', isLatest: false }]);
    expect(queue.getConfirmedTheme()).toBe('dark');

    await Promise.resolve();
    expect(requests).toHaveLength(2);
    expect(requests[1]?.theme).toBe('light');

    requests[1]?.deferred.resolve({ theme: 'light', seq: 2 });
    const r2 = await p2;
    expect(r2).toEqual({ status: 'confirmed', theme: 'light', value: { theme: 'light', seq: 2 } });
    expect(confirmed).toEqual([
      { theme: 'dark', isLatest: false },
      { theme: 'light', isLatest: true },
    ]);
    expect(maxInFlight).toBe(1);
    expect(onRollback).not.toHaveBeenCalled();
    expect(queue.isBusy()).toBe(false);
  });

  it('TQ-02: coalesces intermediate queued clicks and skips redundant confirm for matching theme', async () => {
    const requests: Array<{ theme: ThemeMode; deferred: Deferred<FakeResponse> }> = [];
    const confirmed: Array<{ theme: ThemeMode; isLatest: boolean }> = [];

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: (theme) => {
        const deferred = createDeferred<FakeResponse>();
        requests.push({ theme, deferred });
        return deferred.promise;
      },
      extractTheme: (res) => res.theme,
      onConfirmed: ({ theme, isLatest }) => {
        confirmed.push({ theme, isLatest });
      },
    });

    const p1 = queue.enqueue('dark');
    const p2 = queue.enqueue('light');
    const p3 = queue.enqueue('dark');

    expect(await p2).toEqual({ status: 'superseded', theme: 'dark' });
    expect(requests).toHaveLength(1);

    requests[0]?.deferred.resolve({ theme: 'dark', seq: 1 });
    expect(await p1).toEqual({ status: 'superseded', theme: 'dark' });
    expect(await p3).toEqual({
      status: 'confirmed',
      theme: 'dark',
      value: { theme: 'dark', seq: 1 },
    });
    expect(requests).toHaveLength(1);
    expect(confirmed).toEqual([
      { theme: 'dark', isLatest: false },
      { theme: 'dark', isLatest: true },
    ]);
    expect(queue.getConfirmedTheme()).toBe('dark');
    expect(queue.isBusy()).toBe(false);
  });

  it('TQ-03: rolls back to the latest confirmed theme when a subsequent request fails', async () => {
    const requests: Array<{ theme: ThemeMode; deferred: Deferred<FakeResponse> }> = [];
    const rollbacks: ThemeMode[] = [];

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: (theme) => {
        const deferred = createDeferred<FakeResponse>();
        requests.push({ theme, deferred });
        return deferred.promise;
      },
      extractTheme: (res) => res.theme,
      onRollback: (theme) => {
        rollbacks.push(theme);
      },
    });

    const p1 = queue.enqueue('dark');
    const p2 = queue.enqueue('system');

    requests[0]?.deferred.resolve({ theme: 'dark', seq: 1 });
    expect(await p1).toEqual({ status: 'superseded', theme: 'system' });
    expect(queue.getConfirmedTheme()).toBe('dark');

    await Promise.resolve();
    expect(requests[1]?.theme).toBe('system');

    requests[1]?.deferred.reject(new Error('Network error'));
    await expect(p2).rejects.toThrow('Network error');
    expect(rollbacks).toEqual(['dark']);
    expect(queue.getConfirmedTheme()).toBe('dark');
    expect(queue.isBusy()).toBe(false);
  });

  it('TQ-04: suppresses premature rollback when a failed request is already superseded', async () => {
    const requests: Array<{ theme: ThemeMode; deferred: Deferred<FakeResponse> }> = [];
    const rollbacks: ThemeMode[] = [];

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: (theme) => {
        const deferred = createDeferred<FakeResponse>();
        requests.push({ theme, deferred });
        return deferred.promise;
      },
      extractTheme: (res) => res.theme,
      onRollback: (theme) => {
        rollbacks.push(theme);
      },
    });

    const p1 = queue.enqueue('dark');
    const p2 = queue.enqueue('light');

    requests[0]?.deferred.reject(new Error('Temporary failure'));
    expect(await p1).toEqual({ status: 'superseded', theme: 'light' });
    expect(rollbacks).toEqual([]);

    await Promise.resolve();
    expect(requests).toHaveLength(2);
    expect(requests[1]?.theme).toBe('light');

    requests[1]?.deferred.resolve({ theme: 'light', seq: 2 });
    expect(await p2).toEqual({
      status: 'confirmed',
      theme: 'light',
      value: { theme: 'light', seq: 2 },
    });
    expect(queue.getConfirmedTheme()).toBe('light');
  });

  it('TQ-05: ignores stale success and failure responses after invalidate() from restoreBackup', async () => {
    const requests: Array<{ theme: ThemeMode; deferred: Deferred<FakeResponse> }> = [];
    const onConfirmed = vi.fn();
    const onRollback = vi.fn();

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: (theme) => {
        const deferred = createDeferred<FakeResponse>();
        requests.push({ theme, deferred });
        return deferred.promise;
      },
      extractTheme: (res) => res.theme,
      onConfirmed,
      onRollback,
    });

    const p1 = queue.enqueue('dark');
    const p2 = queue.enqueue('system');

    // Simulate restoreBackup restoring a backup with theme = 'light' while p1 is in flight.
    queue.invalidate('light');
    expect(queue.isBusy()).toBe(false);
    expect(queue.getConfirmedTheme()).toBe('light');
    expect(await p2).toEqual({ status: 'cancelled', theme: 'system' });

    // Stale in-flight response arrives later and must be ignored.
    requests[0]?.deferred.resolve({ theme: 'dark', seq: 1 });
    expect(await p1).toEqual({ status: 'cancelled', theme: 'dark' });
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(onRollback).not.toHaveBeenCalled();
    expect(queue.getConfirmedTheme()).toBe('light');

    // Next click after restore must proceed normally at the new epoch.
    const p3 = queue.enqueue('dark');
    expect(requests).toHaveLength(2);
    requests[1]?.deferred.reject(new Error('late error'));
    queue.invalidate('light');
    expect(await p3).toEqual({ status: 'cancelled', theme: 'dark' });
    expect(onRollback).not.toHaveBeenCalled();
    expect(queue.getConfirmedTheme()).toBe('light');
  });

  it('TQ-06: serializes mixed settings barrier behind in-flight theme request and rolls back on error', async () => {
    const requests: Array<{ theme: ThemeMode; deferred: Deferred<FakeResponse> }> = [];
    const events: string[] = [];
    const rollbacks: ThemeMode[] = [];
    const barrierDeferred = createDeferred<FakeResponse>();

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: (theme) => {
        events.push(`theme:${theme}`);
        const deferred = createDeferred<FakeResponse>();
        requests.push({ theme, deferred });
        return deferred.promise;
      },
      extractTheme: (res) => res.theme,
      onConfirmed: ({ theme }) => {
        events.push(`confirmed:${theme}`);
      },
      onRollback: (theme) => {
        rollbacks.push(theme);
      },
    });

    const pTheme1 = queue.enqueue('dark');
    const pTheme2 = queue.enqueue('system');

    const pBarrier = queue.runBarrier(
      () => {
        events.push('barrier:start');
        return barrierDeferred.promise;
      },
      {
        extractTheme: (res) => res.theme,
        rollbackOnError: true,
      },
    );

    expect(await pTheme2).toEqual({ status: 'cancelled', theme: 'system' });
    expect(events).toEqual(['theme:dark']);

    // Stale theme request finishes; barrier must run strictly after it, without stale callback.
    requests[0]?.deferred.resolve({ theme: 'dark', seq: 1 });
    expect(await pTheme1).toEqual({ status: 'cancelled', theme: 'dark' });

    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual(['theme:dark', 'barrier:start']);

    // Barrier fails -> rolls back to confirmed theme ('light' since stale epoch was ignored).
    barrierDeferred.reject(new Error('Validation failed'));
    await expect(pBarrier).rejects.toThrow('Validation failed');
    expect(rollbacks).toEqual(['light']);
    expect(queue.isBusy()).toBe(false);
  });

  it('TQ-07 (R2B-01): reports isBusy() === false immediately after await runBarrier resolves or rejects', async () => {
    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: async (theme) => ({ theme, seq: 1 }),
      extractTheme: (res) => res.theme,
    });

    const okResult = await queue.runBarrier(async () => ({ theme: 'dark' as ThemeMode, seq: 1 }), {
      extractTheme: (res) => res.theme,
    });
    expect(okResult).toEqual({ status: 'completed', value: { theme: 'dark', seq: 1 } });
    expect(queue.isBusy()).toBe(false);
    expect(queue.getConfirmedTheme()).toBe('dark');

    await expect(
      queue.runBarrier(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(queue.isBusy()).toBe(false);
  });

  it('TQ-08 (R2B-04): clears cached value on setConfirmedTheme and after burst drain', async () => {
    const sendCalls: ThemeMode[] = [];
    const received: FakeResponse[] = [];
    let seq = 0;

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: async (theme) => {
        sendCalls.push(theme);
        seq += 1;
        return { theme, seq };
      },
      extractTheme: (res) => res.theme,
      onConfirmed: ({ value }) => {
        received.push(value);
      },
    });

    const first = await queue.enqueue('dark');
    expect(first).toEqual({ status: 'confirmed', theme: 'dark', value: { theme: 'dark', seq: 1 } });
    expect(sendCalls).toEqual(['dark']);

    queue.setConfirmedTheme('light');
    queue.setConfirmedTheme('dark');

    const second = await queue.enqueue('dark');
    expect(second).toEqual({
      status: 'confirmed',
      theme: 'dark',
      value: { theme: 'dark', seq: 2 },
    });
    expect(sendCalls).toEqual(['dark', 'dark']);
    expect(received).toEqual([
      { theme: 'dark', seq: 1 },
      { theme: 'dark', seq: 2 },
    ]);
  });

  it('TQ-09 (R2B-04): rejects cleanly without dangling or false rollback when onConfirmed throws', async () => {
    const requests: Array<Deferred<FakeResponse>> = [];
    const onRollback = vi.fn();

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: () => {
        const deferred = createDeferred<FakeResponse>();
        requests.push(deferred);
        return deferred.promise;
      },
      extractTheme: (res) => res.theme,
      onConfirmed: () => {
        throw new Error('listener crash');
      },
      onRollback,
    });

    // Normal branch throw -> rejects waiter, does not falsely roll back server-confirmed theme.
    const p1 = queue.enqueue('dark');
    requests[0]?.resolve({ theme: 'dark', seq: 1 });
    await expect(p1).rejects.toThrow('listener crash');
    expect(queue.getConfirmedTheme()).toBe('dark');
    expect(onRollback).not.toHaveBeenCalled();
    expect(queue.isBusy()).toBe(false);

    // Cached burst branch throw -> q3 rejects cleanly rather than dangling.
    const queueCached = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: () => {
        const deferred = createDeferred<FakeResponse>();
        requests.push(deferred);
        return deferred.promise;
      },
      extractTheme: (res) => res.theme,
      onConfirmed: ({ isLatest }) => {
        if (isLatest) {
          throw new Error('cached listener crash');
        }
      },
      onRollback,
    });

    const q1 = queueCached.enqueue('dark');
    const qMid = queueCached.enqueue('light');
    const q3 = queueCached.enqueue('dark');
    expect(await qMid).toEqual({ status: 'superseded', theme: 'dark' });

    requests[1]?.resolve({ theme: 'dark', seq: 2 });
    expect(await q1).toEqual({ status: 'superseded', theme: 'dark' });
    await expect(q3).rejects.toThrow('cached listener crash');
    expect(queueCached.getConfirmedTheme()).toBe('dark');
    expect(queueCached.isBusy()).toBe(false);
    expect(onRollback).not.toHaveBeenCalled();
  });

  it('TQ-10 (R2B-05): keeps concurrent runBarrier calls serialized and avoids stale rollback', async () => {
    const events: string[] = [];
    const rollbacks: ThemeMode[] = [];
    const b1Deferred = createDeferred<FakeResponse>();
    const b2Deferred = createDeferred<FakeResponse>();

    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: async (theme) => ({ theme, seq: 0 }),
      extractTheme: (res) => res.theme,
      onRollback: (theme) => {
        rollbacks.push(theme);
      },
    });

    const p1 = queue.runBarrier(
      () => {
        events.push('b1:start');
        return b1Deferred.promise;
      },
      { extractTheme: (res) => res.theme, rollbackOnError: true },
    );

    const p2 = queue.runBarrier(
      () => {
        events.push('b2:start');
        return b2Deferred.promise;
      },
      { extractTheme: (res) => res.theme, rollbackOnError: true },
    );

    // b2 must not start before b1 finishes.
    expect(events).toEqual(['b1:start']);

    // b1 commits 'dark' on the server; superseded client result is 'cancelled', but confirmedTheme advances to 'dark'.
    b1Deferred.resolve({ theme: 'dark', seq: 1 });
    expect(await p1).toEqual({ status: 'cancelled' });

    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual(['b1:start', 'b2:start']);

    // b2 fails -> must roll back to 'dark' (committed by b1), NOT stale 'light'.
    b2Deferred.reject(new Error('b2 failed'));
    await expect(p2).rejects.toThrow('b2 failed');
    expect(rollbacks).toEqual(['dark']);
    expect(queue.getConfirmedTheme()).toBe('dark');
    expect(queue.isBusy()).toBe(false);

    // If an earlier barrier fails while a newer barrier is queued, the earlier failure must NOT roll back.
    const b3Deferred = createDeferred<FakeResponse>();
    const b4Deferred = createDeferred<FakeResponse>();
    const p3 = queue.runBarrier(() => b3Deferred.promise, {
      extractTheme: (res) => res.theme,
      rollbackOnError: true,
    });
    const p4 = queue.runBarrier(() => b4Deferred.promise, {
      extractTheme: (res) => res.theme,
      rollbackOnError: true,
    });
    b3Deferred.reject(new Error('b3 stale error'));
    expect(await p3).toEqual({ status: 'cancelled' });
    expect(rollbacks).toEqual(['dark']);

    b4Deferred.resolve({ theme: 'system', seq: 4 });
    expect(await p4).toEqual({ status: 'completed', value: { theme: 'system', seq: 4 } });
    expect(queue.getConfirmedTheme()).toBe('system');
    expect(queue.isBusy()).toBe(false);
  });

  it('TQ-11: handles synchronous send throw cleanly without leaving queue busy', async () => {
    const rollbacks: ThemeMode[] = [];
    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: () => {
        throw new Error('sync throw');
      },
      extractTheme: (res) => res.theme,
      onRollback: (theme) => {
        rollbacks.push(theme);
      },
    });

    await expect(queue.enqueue('dark')).rejects.toThrow('sync throw');
    expect(rollbacks).toEqual(['light']);
    expect(queue.isBusy()).toBe(false);
  });

  it('TQ-12 (R2B-05): ignores stale in-flight barrier commit after explicit invalidate()', async () => {
    const b1Deferred = createDeferred<FakeResponse>();
    const queue = createThemeSyncQueue<FakeResponse>({
      initialTheme: 'light',
      send: async (theme) => ({ theme, seq: 0 }),
      extractTheme: (res) => res.theme,
    });

    const p1 = queue.runBarrier(() => b1Deferred.promise, {
      extractTheme: (res) => res.theme,
    });

    queue.invalidate('system');
    b1Deferred.resolve({ theme: 'dark', seq: 1 });
    expect(await p1).toEqual({ status: 'cancelled' });
    expect(queue.getConfirmedTheme()).toBe('system');
    expect(queue.isBusy()).toBe(false);
  });
});
