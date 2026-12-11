/**
 * Response utilities
 */

import type { ErrorResponse } from '../types';

/** This worker is called server-to-server only (service bindings and
 * Razorpay webhooks), so responses carry no CORS headers. */
export function corsPreflightResponse(_request: Request): Response {
  return new Response(null, { status: 204 });
}

export function jsonResponse(
  data: unknown,
  status = 200,
  _request?: Request,
  additionalHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...additionalHeaders,
    },
  });
}

/**
 * Options for errorResponse.
 * @property requestId         - UUID for the current request; added as X-Request-ID header and request_id body field
 * @property request           - Incoming Request object; used to read Origin for CORS headers
 * @property additionalHeaders - Extra headers merged into the response (e.g. Retry-After)
 */
export interface ErrorResponseOptions {
  requestId?: string;
  request?: Request;
  additionalHeaders?: Record<string, string>;
}

/**
 * Build a structured JSON error response.
 * Always pass options as an object — no positional overloads exist.
 */
export function errorResponse(
  code: string,
  message: string,
  details?: unknown,
  status = 500,
  options?: ErrorResponseOptions
): Response {
  const opts = options ?? {};

  const errorBody: ErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined && { details }),
    },
    timestamp: new Date().toISOString(),
    ...(opts.requestId && { request_id: opts.requestId }),
  };

  return new Response(JSON.stringify(errorBody), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.requestId && { 'X-Request-ID': opts.requestId }),
      ...opts.additionalHeaders,
    },
  });
}

/**
 * Constant-time string comparison to prevent timing attacks.
 * Never short-circuits on length — pads both buffers to the same length
 * and XORs the length difference into the result so different-length
 * strings can never match.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  const len = Math.max(bufA.length, bufB.length);
  const padA = new Uint8Array(len); padA.set(bufA);
  const padB = new Uint8Array(len); padB.set(bufB);
  let result = 0;
  for (let i = 0; i < len; i++) result |= padA[i] ^ padB[i];
  result |= bufA.length ^ bufB.length;
  return result === 0;
}

/**
 * Returns a 415 response if the request Content-Type is not application/json.
 * Call this before request.json() in any POST handler.
 */
export function requireJsonContentType(request: Request, requestId?: string): Response | null {
  const ct = request.headers.get('Content-Type') || '';
  if (!ct.includes('application/json')) {
    return errorResponse(
      'UNSUPPORTED_MEDIA_TYPE',
      'Unsupported Media Type',
      'Content-Type must be application/json',
      415,
      { requestId, request }
    );
  }
  return null;
}
