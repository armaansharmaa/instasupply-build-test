import { supabase } from '../../lib/supabase';

export type Challenge = { challenge_id: string; phone_masked: string; expires_at: string };
export type SessionStatus = {
  role: 'customer' | 'driver';
  phone_confirmed: boolean;
  verified: boolean;
};
export type OtpErrorCode =
  | 'unauthorized'
  | 'not_password_session'
  | 'invalid_body'
  | 'invalid_phone'
  | 'invalid_code'
  | 'challenge_not_found'
  | 'phone_already_enrolled'
  | 'no_phone_enrolled'
  | 'challenge_expired'
  | 'too_many_attempts'
  | 'rate_limited'
  | 'auth_provider_error';
const messages: Record<OtpErrorCode, string> = {
  unauthorized: 'Your session has ended. Please sign in again.',
  not_password_session: 'Please sign in with your email and password again.',
  invalid_body: 'Something went wrong. Please try again.',
  invalid_phone: 'Enter a valid North American phone number.',
  invalid_code: 'That code is incorrect. Please try again.',
  challenge_not_found: 'This code is no longer available. Request a new one.',
  phone_already_enrolled: 'A phone number is already enrolled. Please sign in again.',
  no_phone_enrolled: 'Add a phone number before requesting a code.',
  challenge_expired: 'This code has expired. Request a new one.',
  too_many_attempts: 'Too many attempts. Request a new code.',
  rate_limited: 'Too many requests. Please wait a little and try again.',
  auth_provider_error: 'We could not send or verify your code. Please try again.',
};
export class OtpError extends Error {
  constructor(
    public code: string,
    public attemptsLeft?: number,
  ) {
    super(messages[code as OtpErrorCode] ?? 'Something went wrong. Please try again.');
  }
}
async function invoke<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (error) {
    let payload: { error?: { code?: string; attempts_left?: number } } | undefined;
    try {
      if (error.context instanceof Response) payload = await error.context.json();
    } catch {
      /* Network and malformed responses use a generic message. */
    }
    throw new OtpError(payload?.error?.code ?? 'unknown', payload?.error?.attempts_left);
  }
  if (!data) throw new OtpError('unknown');
  return data;
}
export function requestChallenge(purpose: 'login' | 'enroll', phone?: string) {
  return invoke<Challenge>(
    'otp-challenge',
    purpose === 'enroll' ? { purpose, phone } : { purpose },
  );
}
export function verifyChallenge(challenge_id: string, code: string) {
  return invoke<{ verified: true; role: 'customer' | 'driver' }>('otp-verify', {
    challenge_id,
    code,
  });
}
