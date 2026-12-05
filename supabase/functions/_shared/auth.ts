import { HttpError } from './errors.ts';

export type AuthUser = { id: string; phone?: string; phone_confirmed_at?: string };
export type PasswordSession = { userId: string; sessionId: string; jwt: string; user: AuthUser };
export type GetUser = (jwt: string) => Promise<AuthUser | null>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function claims(jwt: string): Record<string, unknown> {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) throw new Error();
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const result = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result;
  } catch {
    throw new HttpError(401, 'unauthorized');
  }
}

export async function requirePasswordSession(
  req: Request,
  getUser: GetUser,
): Promise<PasswordSession> {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '');
  if (!match) throw new HttpError(401, 'unauthorized');
  const jwt = match[1];
  const data = claims(jwt);
  if (
    typeof data.sub !== 'string' || !uuid.test(data.sub) || typeof data.session_id !== 'string' ||
    !uuid.test(data.session_id)
  ) {
    throw new HttpError(401, 'unauthorized');
  }
  let user: AuthUser | null;
  try {
    user = await getUser(jwt);
  } catch {
    throw new HttpError(401, 'unauthorized');
  }
  if (!user || user.id !== data.sub) throw new HttpError(401, 'unauthorized');
  if (!Array.isArray(data.amr) || !data.amr.some((entry) => entry?.method === 'password')) {
    throw new HttpError(401, 'not_password_session');
  }
  return { userId: user.id, sessionId: data.session_id, jwt, user };
}

export type VerifiedRoleDeps = {
  getUser: GetUser;
  sessionStatus: (jwt: string) => Promise<{ verified: boolean; role: string } | null>;
};

export async function requireVerifiedRole(
  req: Request,
  role: 'customer' | 'driver',
  deps: VerifiedRoleDeps,
): Promise<PasswordSession> {
  const session = await requirePasswordSession(req, deps.getUser);
  let status: { verified: boolean; role: string } | null;
  try {
    status = await deps.sessionStatus(session.jwt);
  } catch {
    throw new HttpError(401, 'unauthorized');
  }
  if (!status || !status.verified || status.role !== role) throw new HttpError(403, 'forbidden');
  return session;
}
