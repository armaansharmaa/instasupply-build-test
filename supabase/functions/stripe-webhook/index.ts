import { webhookHandler } from '../_shared/payments/handlers.ts';
import { dependencies } from '../_shared/payments/runtime.ts';
Deno.serve(webhookHandler(dependencies()));
