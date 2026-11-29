// Only the bounded, already claimed batch may wait for a slot. A shared network
// verification round uses its own two sockets, outside the customer work limit.
export type WaitForVerification = <T>(verification: Promise<T>) => Promise<T>;

export async function runAvailabilityCheckTasks<Check, Result>(
  checks: Check[],
  concurrency: number,
  processCheck: (check: Check, waitForVerification: WaitForVerification) => Promise<Result>
): Promise<Result[]> {
  let available = concurrency;
  const waitingToStart: Array<() => void> = [];
  const waitingToRecord: Array<() => void> = [];

  function acquire(queue: Array<() => void>): Promise<void> | void {
    if (available > 0) {
      available--;
      return;
    }
    return new Promise<void>((resolve) => queue.push(resolve));
  }

  function release(): void {
    // Persist a completed observation ahead of starting another customer request.
    const next = waitingToRecord.shift() ?? waitingToStart.shift();
    if (next) next();
    else available++;
  }

  async function waitForVerification<T>(verification: Promise<T>): Promise<T> {
    release();
    try {
      return await verification;
    } finally {
      // Reacquire even on error so every task releases exactly one slot on exit.
      await acquire(waitingToRecord);
    }
  }

  return Promise.all(
    checks.map(async (check) => {
      await acquire(waitingToStart);
      try {
        return await processCheck(check, waitForVerification);
      } finally {
        release();
      }
    })
  );
}
