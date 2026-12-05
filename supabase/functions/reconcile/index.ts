import { reconcileHandler } from '../_shared/payments/handlers.ts';
import { dependencies } from '../_shared/payments/runtime.ts';
const secret = Deno.env.get('INTERNAL_FUNCTION_SECRET');
if (!secret) throw new Error('Missing internal function secret');
Deno.serve(reconcileHandler(dependencies(), secret));
