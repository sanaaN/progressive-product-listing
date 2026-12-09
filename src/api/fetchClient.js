/**
 * Error thrown when the server responds with a non-2xx HTTP status.
 */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/**
 * Fetches a URL and returns the parsed JSON body.
 *
 * - Throws HttpError when response.ok is false.
 * - Network, JSON parsing and cancellation (AbortError) errors are not caught,
 *   so they reach the caller unchanged.
 *
 * @param {string} url
 * @param {RequestInit} [options] Passed to fetch as-is (e.g. { signal }).
 * @returns {Promise<unknown>}
 */
export async function fetchClient(url, options = {}) {
  const response = await fetch(url, options);

  if (!response.ok) {
    const statusText = response.statusText ? ` ${response.statusText}` : '';
    throw new HttpError(
      response.status,
      `Request failed with status ${response.status}${statusText}`,
    );
  }

  return response.json();
}
