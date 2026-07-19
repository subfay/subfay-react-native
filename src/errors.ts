/**
 * Errors raised by the React Native layer itself. Anything originating from the
 * API surfaces as the core SDK's error types, which are re-exported from the
 * package root so callers only ever import from one place.
 */

export class SubfayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
    // Required for `instanceof` to survive the ES5 target React Native still
    // compiles to on older toolchains.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** The API key is missing, malformed, or the wrong role for a client app. */
export class SubfayConfigurationError extends SubfayError {}

/** A method was called before configure(). */
export class SubfayNotConfiguredError extends SubfayError {}

/** A method that needs a customer was called before identify(). */
export class SubfayNotIdentifiedError extends SubfayError {}
