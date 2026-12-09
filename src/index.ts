/**
 * Cloudflare Worker: Razorpay API v2.0
 *
 * Exports:
 * - PaymentService (WorkerEntrypoint) — RPC methods for service binding callers (default export for entrypoint)
 * - fetch handler attached to PaymentService.prototype for HTTP requests (webhooks, health checks)
 *
 * Architecture:
 * - RPC methods: Use PaymentService class methods directly via service bindings
 * - HTTP requests: Use fetch handler for webhooks and health checks
 * This dual-purpose pattern allows one worker to serve both use cases
 */

import { PaymentService } from './entrypoint';
import type { Env, RateLimitInfo } from './types';
import { ERROR_CODES } from './constants';
import { corsPreflightResponse, errorResponse } from './utils/response';
import { createLogger } from './middleware/logger';
import { checkRateLimit } from './middleware/rateLimit';
import { handleHealthCheck } from './routes/health';
import { handleVerifyWebhook } from './routes/payments';

function attachRateLimitHeaders(response: Response, rl: RateLimitInfo): Response {
  const headers = new Headers(response.headers);
  headers.set('X-RateLimit-Limit', rl.limit.toString());
  headers.set('X-RateLimit-Remaining', rl.remaining.toString());
  headers.set('X-RateLimit-Reset', new Date(rl.resetAt).toISOString());
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function methodNotAllowed(requestId: string, request: Request, env: Env): Response {
  return errorResponse(
    ERROR_CODES.METHOD_NOT_ALLOWED,
    'Method not allowed',
    `${request.method} is not allowed on this endpoint`,
    405,
    { requestId, request, env }
  );
}

async function handleHttpRequest(
  request: Request,
  env: Env,
  _ctx: ExecutionContext
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();
  let logger = createLogger(requestId);

  try {
    if (request.method === 'OPTIONS') {
      return corsPreflightResponse(request, env);
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // Health check — no auth required
    if (path === '/health') {
      return await handleHealthCheck(request, env, logger);
    }

    // Webhook verification — no JWT auth required
    if (path === '/verify-webhook') {
      if (request.method !== 'POST') return methodNotAllowed(requestId, request, env);
      logger = createLogger(requestId, 'razorpay-webhook');
      const rl = await checkRateLimit('razorpay-webhook', 'verify-webhook', env);
      if (rl instanceof Response) return rl;
      const response = await handleVerifyWebhook(request, env, logger, requestId);
      return attachRateLimitHeaders(response, rl);
    }

    // All payment operations other than webhook intake are RPC-only
    // (PaymentService methods via service bindings); there are no other
    // HTTP payment routes.
    return errorResponse(ERROR_CODES.NOT_FOUND, 'Not found',
      `Unknown endpoint: ${path}`, 404, { requestId, request, env });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error('Unhandled error', error instanceof Error ? error : undefined, { duration });

    return errorResponse(ERROR_CODES.INTERNAL_ERROR, 'Internal server error',
      error instanceof Error ? error.message : String(error),
      500, { requestId, request, env });
  }
}

// Attach fetch handler to PaymentService prototype
// WorkerEntrypoint.fetch only receives Request; env and ctx are available via this.env and this.ctx
PaymentService.prototype.fetch = async function(request: Request): Promise<Response> {
  return handleHttpRequest(request, this.env, this.ctx);
};

export { PaymentService };
export default PaymentService;
