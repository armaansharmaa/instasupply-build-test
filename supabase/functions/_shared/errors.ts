import { corsHeaders } from './cors.ts';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    public details: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function errorResponse(error: unknown): Response {
  const e = error instanceof HttpError ? error : new HttpError(502, 'auth_provider_error');
  return json({ error: { code: e.code, message: e.message, ...e.details } }, e.status);
}

export function rpcError(message: string): never {
  const mapping: Record<string, [number, string]> = {
    challenge_not_found: [404, 'challenge_not_found'],
    challenge_consumed: [404, 'challenge_not_found'],
    challenge_expired: [410, 'challenge_expired'],
    too_many_attempts: [429, 'too_many_attempts'],
    rate_limited: [429, 'rate_limited'],
  };
  const [status, code] = mapping[message] ?? [502, 'auth_provider_error'];
  throw new HttpError(status, code);
}
