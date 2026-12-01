type PendingCounter = (userId: string) => Promise<number>;

let counter: PendingCounter | null = null;

export function registerPendingWorkCounter(next: PendingCounter): () => void {
  counter = next;
  return () => {
    if (counter === next) counter = null;
  };
}

export async function countPendingWork(userId: string): Promise<number> {
  if (!counter) return 0;
  try {
    return await counter(userId);
  } catch {
    return 0;
  }
}
