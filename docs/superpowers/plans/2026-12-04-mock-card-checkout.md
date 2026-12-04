# Mock Card Checkout Implementation Plan

**Goal:** Turn the existing demo checkout into a polished mock payment experience: a realistic card form that only accepts test cards, success / failed / pending outcomes, mock transaction IDs, matching admin views, and less repetitive "demo" wording while the test status stays obvious.

**Spec (from the owner, 2026-12-04):** a simulated payment environment, no real transactions; realistic premium card interface (number with spacing, cardholder, expiry MM/YY, CVV, live card preview, Visa and Mastercard indicators, validation errors, processing animation, order summary beside the form, responsive); predefined test credentials; card details never submitted to the application, database or admin; success, failed and pending outcomes with unique mock transaction IDs; confirmation pages; admin shows all orders, customer details, amount, payment status, mock transaction ID, date, method, with successful / failed / pending filters; clearly disclosed as a test before submission; simulated transactions marked DEMO in the system; product pages no longer send buyers to external vendor sites. A separate real-gateway request (Stripe/Razorpay, webhooks, refunds, product management) is NOT part of this plan: it needs credentials and business details the owner has not supplied.

## Global Constraints

- Next 16.4.6 App Router, TypeScript strict, `cacheComponents: true` (no `runtime` export). Read the relevant guide in `node_modules/next/dist/docs/` before using Next APIs.
- Card number, expiry, CVV and cardholder name exist only in browser component state. They are never sent to any server (no request body, URL, server action argument, cookie, localStorage/sessionStorage, log or analytics), never stored, never shown in admin or on confirmations (not even brand or last four digits).
- The card number field can only ever hold digits that are a prefix of a listed test card. Any other keystroke or paste is rejected with a visible message telling the visitor never to enter a real card. Card inputs have no `name` attribute, use `autoComplete="off"`, and ask password managers to ignore them.
- Before the pay button, every payment screen says plainly that this is a test, no money is charged, and not to enter a real card. Confirmation pages keep the printed TEST banner. Statuses/transaction records in the system stay marked DEMO/TEST.
- The server, never the client, decides and persists the payment status; the client only proposes a scenario that goes through `lib/payments/simulate.ts`, which `DEMO_PAYMENT_FORCE_OUTCOME` can override.
- `payOrderAction` stays idempotent and safe under concurrency; admin actions re-verify the session, validate input and check state under the store lock. Order and attempt caps stay.
- Every admin page keeps `requireAdmin()` first (`lib/admin/protected-routes.test.ts` must keep passing).
- Money is integer cents. Reuse existing primitives. No new npm dependency. Usable from 320px with no horizontal page scroll, keyboard accessible, visible focus, `prefers-reduced-motion` respected.
- Existing saved orders (methods `paypal`/`razorpay`, statuses `pending`/`demo_success`/`demo_failed`) must keep loading.

## Review Focus

- Can any path get card data off the page, or let a real card number be typed or pasted?
- Pending: cannot be re-paid by the customer; only a signed-in admin resolves it, exactly once.
- No screen can be mistaken for a real charge.

### Task 1: Pending payments, mock transaction IDs and admin

**Interfaces produced:** `PaymentOutcome = "success" | "failure" | "pending"`; `PaymentStatus` gains `"demo_pending"` (payment submitted, awaiting confirmation) alongside `"pending"` (no payment submitted yet); `orderStore.resolvePendingPayment(id, attempt, "demo_success" | "demo_failed")`; `resolvePaymentAction({ orderId, result: "success" | "failure" })`.

- `simulatePayment` accepts and forces `pending` too (`DEMO_PAYMENT_FORCE_OUTCOME=pending`).
- Recording: `demo_success` and `demo_pending` orders are final for the customer (returned unchanged, nothing written). A pending attempt keeps fulfillment `awaiting_payment`.
- Resolution: only from `demo_pending`, atomic under the lock, appends an attempt with a new mock transaction ref; success sets fulfillment `processing`. Admin-only, validated, refuses otherwise. It is not blocked by the customer attempt cap.
- Capacity eviction treats `demo_pending` like other not-succeeded orders.
- Pay page redirects to the confirmation for `demo_success` and `demo_pending`; the payment view moves to the confirmation on either. The confirmation shows a pending state ("Payment pending confirmation", no delivery promise) and still redirects to the pay page only for `pending`. The current PayPal/Razorpay panel gains a "Simulate pending payment" testing control.
- Admin: dashboard tiles distinguish awaiting payment, pending payments, successful, failed; orders table gains a Transaction ID column (latest attempt); search also matches transaction refs; status filter offers successful, failed, pending and awaiting payment; the order detail offers "Confirm as successful" and "Mark as failed" for a pending order.
- Labels: `pending` reads "Awaiting payment", `demo_pending` reads "Demo payment pending".
- Tests for all of the above, including concurrent resolution and re-pay of a pending order.

### Task 2: Test-card payment interface

**Interfaces consumed:** Task 1's outcomes. **Produced:** `PaymentMethod` gains `"card"`; `lib/payments/test-cards.ts` (pure, client-safe).

Test cards (all publicly known test numbers):

| Number | Brand | Outcome |
|---|---|---|
| 4242 4242 4242 4242 | Visa | success |
| 5555 5555 5555 4444 | Mastercard | success |
| 4000 0000 0000 0002 | Visa | failure ("card declined") |
| 5105 1051 0510 5100 | Mastercard | pending |

CVV must be `123`; expiry is any valid MM/YY not in the past; cardholder name is any 2-60 characters.

- `test-cards.ts`: the table, `acceptCardDigits(next)` (digits only, prefix of a listed card, else rejected), 4-4-4-4 formatting, expiry formatting and validation, brand detection, `matchTestCard`. Unit tested.
- `components/checkout/CardPaymentForm.tsx` and a live `CardPreview.tsx`: the fields, brand indicators (own simple marks, no downloaded logos), "Use this test card" buttons for each row that fill the form, inline errors with focus on the first invalid field, a test-mode notice before the pay button, button "Pay <amount> (test)".
- Processing state: an accessible animated step display shown for at least about 1.5 seconds while the server action runs; no motion under reduced motion; double submission impossible.
- Only the outcome of the matched card is passed on: `onSimulate(outcome)`. Card state is cleared after submission and when the page is hidden.
- Order summary (items, discount, tax, total) beside the form on wide screens, above it on narrow ones. The pay page may send items and amounts to the browser but still no customer details.
- Checkout offers Card (default), PayPal and Razorpay.
- Failed outcome shows a decline message and allows retry within the attempt cap; success and pending go to the confirmation.
- Tests: pure helpers; static markup (no `name` on card inputs, `autocomplete="off"`, notice present); a test proving the server action arguments contain nothing but order id and outcome.

### Task 3: Wording, vendor links, legal copy and verification

- Reduce repetitive wording on customer screens: "Tax (8%)", "Discount (DEMO10)", "Cart", "PayPal", "Razorpay", "Delivered", and similar. Keep one clear test notice per screen (cart, checkout, payment, confirmation banner), the line by "Add to cart", DEMO payment statuses and transaction records, a test-mode marker in the admin, and a "sample price" label wherever the price is the fallback rather than a published one.
- Remove the "Visit website" buttons from product pages (header, price glance, recommended software). Keep the price source citations. Fix any copy or test that refers to the removed buttons.
- Update privacy, terms, README and other copy: the payment page has a card form that accepts only listed test cards; what is typed stays in the browser and is never sent or stored. Do not change legal placeholders or invent legal commitments.
- Run typecheck, lint, the full tests and build; walk the whole journey in a browser at desktop and 320px with all four test cards, verify in the network log that no request carries card data, and resolve the pending order as admin.
