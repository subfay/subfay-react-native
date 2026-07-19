/**
 * A tiny synchronous emitter.
 *
 * The previous version of this SDK used NativeEventEmitter, which required a
 * native module that was never written. Entitlement changes originate in JS
 * here — from a refresh, an identify, or a logout — so there is nothing to
 * cross the bridge for.
 */
export class Emitter<T> {
  private listeners = new Set<(value: T) => void>();

  subscribe(listener: (value: T) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(value: T): void {
    // Copied before iterating so a listener that unsubscribes itself during
    // dispatch cannot mutate the set mid-loop.
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(value);
      } catch {
        // A throwing subscriber must not prevent the others from being told.
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
