// SPDX-License-Identifier: GPL-3.0-or-later
import type { SourceState } from '../contract/types';

export type ErrorCode = NonNullable<SourceState['error']>;

/** A failure of one source, with the reason that the page shows. */
export class SourceError extends Error {
  readonly code: ErrorCode;
  readonly retry: boolean;

  constructor(code: ErrorCode, retry = false) {
    super(code);
    this.name = 'SourceError';
    this.code = code;
    this.retry = retry;
  }
}

/** The page does not need the answer any more. */
export class CancelledError extends Error {}

/** An unexpected error while reading an answer means a bad answer. */
export function errorCode(error: unknown): ErrorCode {
  return error instanceof SourceError ? error.code : 'malformed';
}
