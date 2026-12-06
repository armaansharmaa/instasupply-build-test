# How I used AI on this build

## Setup

- **Tools:** VS Code with GitHub Copilot. I used one main chat to plan, brief and review, and gave
  focused implementation tasks to sub-agents running on GPT-6.1 Terra, which is cheaper for routine
  work. An independent "rubber duck" review pass checked the plan before I wrote any code.
- **Way of working:** every feature started as a written brief. Each brief pointed at a section of
  the plan, set a narrow scope (which folders the agent could touch), named the API contract it
  had to code against, and said what counted as done (tests, commands, an emulator check). I read
  the diffs and re-ran the tests myself, and checked the important flows on the Android emulator
  and on a real Pixel 8a, before committing anything under my own message.

## What AI did

- Read the brief and drafted a detailed implementation plan, which I cut down to `PLAN.md`.
- Researched platform limits, with sources. Two findings changed the design:
  - Supabase's built-in phone MFA doesn't accept test phone numbers, so I check the phone code on
    the server myself.
  - Free Supabase projects pause after 7 days, so the backend runs on Pro to stay up for 14.
- Wrote most of the first drafts:
  - the migrations, Edge Functions, screens and tests
  - the battery module in Swift and Kotlin
  - the deploy, seed and simulation scripts
- Reviewed the plan and diffs adversarially, and wrote `scripts/attack-smoke.sh`.

## What I decided and checked myself

- **Architecture:**
  - no client writes on business tables
  - every state change in a locked SQL function
  - orders confirmed only by the Stripe webhook
  - a push outbox instead of fire-and-forget
  - one picked-up delivery per driver
- **The plan's money rules,** and which failure cases had to be recoverable.
- **On a real Pixel 8a with the release APK and the hosted backend:**
  - push with the app swiped away
  - tapping it opens the delivery
  - tracking keeps running with the phone locked
  - tracking stops after delivery
- **Every agent result before committing:**
  - the test suites re-run
  - screenshots of each screen looked at
  - database rows checked

## Where the AI got it wrong, and how it was caught

- **Auth bypass in the first plan.** The review pass showed that a password-only session could swap
  in its own phone number through the Auth API. That led to the credential-lock trigger.
- **A refund bug.** The first payment state table treated a voided order as final. A late payment
  success would then never have been refunded. I caught it in review and added a test.
- **Unreadable code.** Agents wrote very dense code and SQL. I added Prettier and reformatted
  everything. For the migrations, I checked the result was identical token for token, with
  whitespace and comments stripped, before deploying.
- **Notification taps.** On a cold start, the tap landed on the delivery list instead of the
  delivery, because it raced the auth redirect. I caught this on the emulator and moved the
  routing into the driver layout.
- **A cancel sheet that never opened.** The bottom-sheet library never appeared on Android. I
  replaced it with a small Modal-based sheet.
- **Skipped tests.** One agent made some database tests skip when seeded users existed. I rejected
  that and fixed the fixtures instead.
- **Release-only failures.** The first APKs failed to build (Stripe and R8), and one crashed on
  launch because R8 stripped WorkManager's database. I only caught this because I installed the
  APK before sending it.
- **Environment issues.** The emulator's DNS broke behind a VPN, and the Stripe CLI was logged in
  to a different account from my API keys.

## Honest notes
- Agents sometimes reported "done" with steps skipped, such as screenshots never saved or a task
  stopped halfway. I learned to ask for evidence and check it myself.
