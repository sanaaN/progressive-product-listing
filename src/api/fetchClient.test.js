import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchClient, HttpError } from './fetchClient.js';

const URL = 'https://example.test/products';

// Returns a promise that stays pending until the signal is aborted,
// then rejects with the signal's reason (an AbortError), like real fetch does.
function rejectOnAbort(signal) {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

describe('fetchClient', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('success', () => {
    it('returns the parsed JSON body', async () => {
      const data = { products: [{ id: 1, title: 'Phone' }] };
      fetchMock.mockResolvedValue(new Response(JSON.stringify(data), { status: 200 }));

      await expect(fetchClient(URL)).resolves.toEqual(data);
    });

    it('forwards the URL and options, including the signal, to fetch', async () => {
      fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
      const options = { signal: new AbortController().signal };

      await fetchClient(URL, options);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(URL, options);
      expect(fetchMock.mock.calls[0][1].signal).toBe(options.signal);
    });

    it('calls fetch with empty options when none are given', async () => {
      fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));

      await fetchClient(URL);

      expect(fetchMock).toHaveBeenCalledWith(URL, {});
    });
  });

  describe('HTTP errors', () => {
    it('throws HttpError with status and exact message for 404', async () => {
      fetchMock.mockResolvedValue(new Response('{}', { status: 404, statusText: 'Not Found' }));

      const error = await fetchClient(URL).catch((e) => e);

      expect(error).toBeInstanceOf(HttpError);
      expect(error.name).toBe('HttpError');
      expect(error.status).toBe(404);
      expect(error.message).toBe('Request failed with status 404 Not Found');
    });

    it('throws HttpError with status and exact message for 500', async () => {
      fetchMock.mockResolvedValue(
        new Response('{}', { status: 500, statusText: 'Internal Server Error' }),
      );

      const error = await fetchClient(URL).catch((e) => e);

      expect(error).toBeInstanceOf(HttpError);
      expect(error.status).toBe(500);
      expect(error.message).toBe('Request failed with status 500 Internal Server Error');
    });

    it('omits statusText from the message when it is empty', async () => {
      fetchMock.mockResolvedValue(new Response('{}', { status: 404, statusText: '' }));

      const error = await fetchClient(URL).catch((e) => e);

      expect(error.message).toBe('Request failed with status 404');
    });

    it('does not read the body of an error response', async () => {
      const json = vi.fn();
      fetchMock.mockResolvedValue({ ok: false, status: 503, statusText: '', json });

      await expect(fetchClient(URL)).rejects.toBeInstanceOf(HttpError);
      expect(json).not.toHaveBeenCalled();
    });
  });

  describe('errors passed through unchanged', () => {
    it('rethrows network errors as the same object', async () => {
      const networkError = new TypeError('Failed to fetch');
      fetchMock.mockRejectedValue(networkError);

      const error = await fetchClient(URL).catch((e) => e);

      expect(error).toBe(networkError);
      expect(error).not.toBeInstanceOf(HttpError);
    });

    it('rethrows JSON parsing errors as the same object', async () => {
      const parseError = new SyntaxError('Unexpected token');
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(parseError),
      });

      const error = await fetchClient(URL).catch((e) => e);

      expect(error).toBe(parseError);
      expect(error).not.toBeInstanceOf(HttpError);
    });

    it('rejects with SyntaxError for a real invalid JSON body', async () => {
      fetchMock.mockResolvedValue(new Response('not json', { status: 200 }));

      const error = await fetchClient(URL).catch((e) => e);

      expect(error).toBeInstanceOf(SyntaxError);
      expect(error).not.toBeInstanceOf(HttpError);
    });
  });

  describe('cancellation', () => {
    it('rejects with the AbortError when aborted while fetch is pending', async () => {
      fetchMock.mockImplementation((url, options) => rejectOnAbort(options.signal));
      const controller = new AbortController();

      const promise = fetchClient(URL, { signal: controller.signal });

      // The request is pending: fetch was called with the caller's signal.
      expect(fetchMock).toHaveBeenCalledWith(URL, { signal: controller.signal });

      controller.abort();
      const error = await promise.catch((e) => e);

      expect(error).toBe(controller.signal.reason);
      expect(error.name).toBe('AbortError');
      expect(error).not.toBeInstanceOf(HttpError);
    });

    it('rejects with the AbortError when aborted while reading the body', async () => {
      const controller = new AbortController();
      const json = vi.fn(() => rejectOnAbort(controller.signal));
      fetchMock.mockResolvedValue({ ok: true, status: 200, json });

      const promise = fetchClient(URL, { signal: controller.signal });

      // Wait until headers have "arrived" and the body is being read.
      await vi.waitFor(() => expect(json).toHaveBeenCalled());

      controller.abort();
      const error = await promise.catch((e) => e);

      expect(error).toBe(controller.signal.reason);
      expect(error.name).toBe('AbortError');
      expect(error).not.toBeInstanceOf(HttpError);
    });
  });
});
