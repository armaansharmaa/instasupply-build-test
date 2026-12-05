import { handler } from '../_shared/otp.ts';
import { dependencies } from '../_shared/otpRuntime.ts';
Deno.serve(handler('challenge', dependencies()));
