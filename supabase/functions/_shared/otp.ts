import { z } from 'zod';
import { claims, type GetUser, requirePasswordSession } from './auth.ts';
import { corsHeaders } from './cors.ts';
import { errorResponse, HttpError, json, rpcError } from './errors.ts';

export type Dependencies = {
  now: () => number;
  getUser: GetUser;
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  auth: (
    path: string,
    method: string,
    data: unknown,
    jwt?: string,
  ) => Promise<{ status: number; data: Record<string, unknown> }>;
};

const challengeSchema = z.discriminatedUnion('purpose', [
  z.object({ purpose: z.literal('enroll'), phone: z.string() }).strict(),
  z.object({ purpose: z.literal('login') }).strict(),
]);
const verifySchema = z.object({ challenge_id: z.uuid(), code: z.string().regex(/^\d{6}$/) })
  .strict();

async function body(req: Request): Promise<unknown> {
  if (Number(req.headers.get('content-length')) > 2048) throw new HttpError(400, 'invalid_body');
  if (!req.body) throw new HttpError(400, 'invalid_body');
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 2048) {
      await reader.cancel();
      throw new HttpError(400, 'invalid_body');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new HttpError(400, 'invalid_body');
  }
}

async function invoke(deps: Dependencies, name: string, args: Record<string, unknown>) {
  try {
    return await deps.rpc(name, args);
  } catch (error) {
    rpcError(error instanceof Error ? error.message : '');
  }
}

async function authRequest(
  deps: Dependencies,
  path: string,
  method: string,
  data: unknown,
  jwt?: string,
) {
  try {
    return await deps.auth(path, method, data, jwt);
  } catch {
    throw new HttpError(502, 'auth_provider_error');
  }
}

export function handler(kind: 'challenge' | 'verify', deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    if (req.method !== 'POST') {
      return json({ error: { code: 'invalid_body', message: 'invalid_body' } }, 405);
    }
    try {
      const session = await requirePasswordSession(req, deps.getUser);
      const input = await body(req);
      if (kind === 'challenge') {
        const parsed = challengeSchema.safeParse(input);
        if (!parsed.success) throw new HttpError(400, 'invalid_body');
        const { purpose } = parsed.data;
        let phone: string;
        if (purpose === 'enroll') {
          if (session.user.phone_confirmed_at) throw new HttpError(409, 'phone_already_enrolled');
          phone = parsed.data.phone;
          if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new HttpError(400, 'invalid_phone');
        } else {
          if (!session.user.phone_confirmed_at || !session.user.phone) {
            throw new HttpError(409, 'no_phone_enrolled');
          }
          phone = `+${session.user.phone.replace(/^\+/, '')}`;
        }
        const challenge = await invoke(deps, 'srv_create_otp_challenge', {
          p_user: session.userId,
          p_session: session.sessionId,
          p_phone: phone,
          p_purpose: purpose,
        }) as { id: string; expires_at: string };
        const expiresAt = Date.parse(challenge.expires_at);
        if (!Number.isFinite(expiresAt) || expiresAt <= deps.now()) {
          throw new HttpError(502, 'auth_provider_error');
        }
        const digits = phone.slice(1);
        const result = purpose === 'enroll'
          ? await authRequest(deps, '/user', 'PUT', { phone: digits }, session.jwt)
          : await authRequest(deps, '/otp', 'POST', { phone: digits, create_user: false });
        if (result.status === 429) throw new HttpError(429, 'rate_limited');
        if (result.status < 200 || result.status >= 300) {
          throw new HttpError(502, 'auth_provider_error');
        }
        return json({
          challenge_id: challenge.id,
          phone_masked: `•••${digits.slice(-4)}`,
          expires_at: challenge.expires_at,
        });
      }
      const parsed = verifySchema.safeParse(input);
      if (!parsed.success) throw new HttpError(400, 'invalid_body');
      const { challenge_id, code } = parsed.data;
      const rows = await invoke(deps, 'srv_begin_otp_attempt', {
        p_challenge: challenge_id,
        p_session: session.sessionId,
        p_user: session.userId,
      }) as Array<{ attempts_left: number; phone: string; purpose: string }>;
      const attempt = rows[0];
      if (!attempt) throw new HttpError(502, 'auth_provider_error');
      const result = await authRequest(deps, '/verify', 'POST', {
        type: attempt.purpose === 'enroll' ? 'phone_change' : 'sms',
        phone: attempt.phone.replace(/^\+/, ''),
        token: code,
      }, session.jwt);
      if (result.status === 429) throw new HttpError(429, 'rate_limited');
      if (result.status >= 400 && result.status < 500) {
        throw new HttpError(400, 'invalid_code', { attempts_left: attempt.attempts_left });
      }
      if (result.status < 200 || result.status >= 300) {
        throw new HttpError(502, 'auth_provider_error');
      }
      const token = typeof result.data.access_token === 'string' ? result.data.access_token : null;
      let otpUser: unknown;
      let otpSession: unknown;
      if (token) {
        try {
          const otpClaims = claims(token);
          otpSession = otpClaims.session_id;
          otpUser = otpClaims.sub;
        } catch {
          throw new HttpError(502, 'auth_provider_error');
        }
        if (typeof otpSession !== 'string' || otpSession === session.sessionId) {
          throw new HttpError(502, 'auth_provider_error');
        }
      }
      let role: unknown;
      let completionError: unknown;
      try {
        if (token && otpUser !== session.userId) throw new HttpError(502, 'auth_provider_error');
        role = await invoke(deps, 'srv_complete_otp_challenge', {
          p_challenge: challenge_id,
          p_session: session.sessionId,
        });
      } catch (error) {
        completionError = error;
      }
      if (token) {
        const logout = await authRequest(deps, '/logout?scope=local', 'POST', {}, token);
        if (logout.status < 200 || logout.status >= 300) {
          throw new HttpError(502, 'auth_provider_error');
        }
      }
      if (completionError) throw completionError;
      if (role !== 'customer' && role !== 'driver') throw new HttpError(502, 'auth_provider_error');
      return json({ verified: true, role });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
