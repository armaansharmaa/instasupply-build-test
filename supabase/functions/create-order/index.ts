import { createOrderHandler } from '../_shared/payments/handlers.ts';
import { dependencies } from '../_shared/payments/runtime.ts';
Deno.serve(createOrderHandler(dependencies()));
