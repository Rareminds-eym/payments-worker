/**
 * Health check endpoint
 */

import type { Env, HealthCheckResponse } from '../types';
import { API_VERSION, SERVICE_NAME } from '../constants';
import { jsonResponse } from '../utils/response';
import type { Logger } from '../middleware/logger';

const workerStartTime = Date.now();

export async function handleHealthCheck(
  request: Request,
  env: Env,
  logger: Logger
): Promise<Response> {
  const startTime = Date.now();

  // Basic health check
  const health: HealthCheckResponse = {
    status: 'ok',
    service: SERVICE_NAME,
    version: API_VERSION,
    environment: env.ENVIRONMENT,
    timestamp: new Date().toISOString(),
    isolate_uptime_ms: Date.now() - workerStartTime,
    endpoints: [
      'POST /verify-webhook',
      'GET /health',
    ],
  };

  const duration = Date.now() - startTime;
  logger.info('Health check completed', { duration, status: health.status });

  return jsonResponse(health, 200, request);
}
