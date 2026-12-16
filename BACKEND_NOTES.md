# QuickEats backend notes

A plain-language map of the Supabase backend, written for someone who works on
screens and flows rather than databases. It explains what the backend decides,
where to change a product rule, and how to tell a real bug from a prototype
limit. The authoritative detail lives in
[`APPLICATION_DESIGN.md`](./APPLICATION_DESIGN.md) and
`supabase/migrations/`.

## 1. The one idea that explains everything

**Screens ask. The database decides.**

The app never sends a price, a total, a delivery fee, or an order status change
on its own authority. It sends *intent* — "2 Chicken Meals with these options,
to this address" — and Postgres answers with either a finished order or a refusal
with a machine code.

| The app decides | The server decides |
| --- | --- |
| Which screen, layout, copy, and animation | Item prices, option price changes, subtotal |
| What the user picked in the customization sheet | Whether those options exist for that item |
| Guest vs signed-in staff | Delivery fee, total, order number |
| Cart presentation and quantities being edited | Whether a status change is legal |
| Friendly wording for each error code | Who is allowed to see or change a row |

That split is the reason a tampered or stale client cannot invent a K5 total.

## 2. The three users of the backend

- **Customer** — may be completely anonymous. Can browse the menu and place an
  order. A guest cannot read the `orders` table, because there is no identity to
  match a row against. A signed-in customer can read only their own orders,
  and Profile displays the active region's order history.
- **Kitchen staff** — a real Supabase Auth account *plus* a membership row that
  ties it to one restaurant. Can read and advance only that restaurant's orders.
- **System** — Realtime notifies open apps, and `expire_stale_orders()` closes
  orders nobody acknowledged. Neither acts as a customer or staff member.

## 3. What is stored

| Table | Holds | Who can read it |
| --- | --- | --- |
| `restaurants`, `menu_categories`, `menu_items`, `menu_option_groups`, `menu_options` | The live catalog | Anyone (active restaurants and available items only) |
| `restaurant_settings` | Pause state, auto-accept, deadlines, prep time, delivery fee | Anyone; only members can update, and only specific columns |
| `restaurant_members` | Which account belongs to which restaurant, and its role | Each account sees its own rows |
| `restaurant_staff_invites` | Dev invite codes | Nobody through the client — only the claim function reads them |
| `orders` | Totals, address, status, timestamps, rejection reason | The owning customer, or staff of that restaurant |
| `order_items` | Frozen snapshot of what was ordered, including chosen options | Same as its order |
| `order_status_events` | Append-only audit trail of every status change | Same as its order |
| `notification_outbox` | Queued "tell someone about this" jobs | Not readable by clients; drained by the push worker |
| `push_tokens` | Expo push tokens, owned by an account or one guest order | Not readable by clients; written only through the register functions |

Region-sensitive client actions go through Postgres RPCs. A request must include
`p_region_code`, and the server verifies that the invite, restaurant, order,
membership, and settings belong to that region. A mismatched region raises
`REGION_MISMATCH`. Direct settings writes are revoked; the portal uses
`update_restaurant_settings(...)` instead.

Two details that matter for design work:

- `order_items` stores the item **name and option labels as text at the moment of
  ordering**, so renaming a menu item later does not rewrite old receipts.
- Catalog and order prices are integer **ngwee** everywhere. `K1 = 100` for
  Zambia and `$0.01 = 1` for Zimbabwe. The currency symbol is a display concern.
- `restaurants`, `menu_categories`, and `menu_items` carry `region_code`
  (`ZW` or `ZM`). The app filters menu reads by the active region, and
  `place_order` validates both the restaurant and item slugs against that
  region before the existing server-authoritative checkout implementation runs.
- `restaurants.offer_label` is the short customer-facing offer line. `NULL`
  means no active offer; no restaurant has one today, so the Home **Offers**
  filter is intentionally empty until real offer data is added. The label is
  read-only catalog data for the app and is not written by clients.

## 4. Checkout, step by step

1. The cart keeps `restaurantSlug`, each item's slug, quantity, selected option
   keys (`groupKey:optionKey`), any note, and the active `regionCode`.
2. Tapping checkout generates a one-time **idempotency key** and calls
   `place_order` with `p_region_code`, the customer's name (when signed in), and
   the delivery phone.
3. Postgres validates: known active restaurant, cart not empty or oversized,
   address present, each item belongs to that restaurant and is available, every
   option exists for that item, required groups satisfied, duplicates rejected,
   quantities in range.
4. It recomputes unit prices, line totals, subtotal, the restaurant's delivery
   fee, and the total, then writes the order, its items, a `placed` event, and a
   `restaurant` notification job.
5. If the restaurant has **auto-accept** on, the same call immediately records
   `accepted` and a customer notification job.
6. The finished order comes back with a private **tracking token** and the
   tracking screen shows that snapshot.

**Delivery phone:** the app turns the local number the customer typed
(`077 123 4567`) into E.164 (`+263771234567`) before sending it. A phone call is
the contact channel that works in both markets, so the number is required and
shared only with the restaurant's staff; it is never part of the public catalog
payload. The same `orders.customer_phone` field is what a future courier
assignment would read at handover. A database trigger raises `INVALID_PHONE` for
anything that is not E.164, and a `CHECK` constraint holds the same rule, so a
hand-made request cannot store a number the kitchen cannot dial. Zimbabwe uses
`+263`, Zambia `+260`, and both have 9-digit national numbers.

The idempotency key is why a double tap or a retry does not create two orders:
the second call returns the first order instead of inserting a new one. Replay
is scoped to the caller: a signed-in customer can only replay their own order,
and keys must look generated (16–128 letters, digits, `_`, or `-`), so a leaked
or logged key is not a receipt for someone else. Guest keys share the guest key
space because a guest has no identity to scope them to.

A kitchen can also refuse new work. Each restaurant has a `max_active_orders`
ceiling; checkout counts orders that are `placed`, `accepted`, `preparing`, or
`ready` and raises `RESTAURANT_AT_CAPACITY` instead of silently stacking more
tickets on the counter. The check is serialised per restaurant so two checkouts
cannot both squeeze under the limit.

Because a guest has no account, the app keeps that token on the device and asks
the server for the order again with `track_order(token)`. The token reads exactly
one order, so it works like a receipt rather than a login, and the `orders` table
itself stays closed to guests. A new order replaces the saved token; an unknown
or deleted token is cleared silently.

While the customer watches the screen, the app re-checks every 10 seconds. That
is honest polling, not a live subscription, and it stops once the order is
completed, rejected, expired, or cancelled.

## 4a. Customer accounts

Sign-up and sign-in are Supabase email/password. The app checks the email shape
and password length before calling the server, offers show/hide on the password,
asks for confirmation on sign-up, and turns Supabase's raw errors ("invalid login
credentials", "email not confirmed", rate limits, offline) into sentences a
customer can act on.

Three flows hang off that:

- **Confirm your email.** If the project requires confirmation, the account is
  created but cannot sign in yet. The app says so and offers **Resend
  confirmation email** rather than leaving the customer stuck.
- **Forgot password.** The app asks Supabase to email a recovery link and always
  answers the same way, whether or not the address exists, so it cannot be used
  to discover accounts. The link returns to `/reset-password`, which adopts the
  session carried in the link and writes the new password.
- **Guest order claim.** Signing in adopts the guest order already on the device
  (see the tracking section above).

The recovery and confirmation links must be allowed in the Supabase dashboard
(Authentication → URL Configuration → Redirect URLs) before they can come back
into the app: the web origin plus `/reset-password` and `/profile`, and the app
scheme deep links for a development build. Until then the email is sent but the
link lands on the dashboard's Site URL.

## 5. Order lifecycle

```
placed ──accept──▶ accepted ──start──▶ preparing ──ready──▶ ready ──hand over──▶ completed
   │                    │
   ├────customer cancel─┴────────▶ cancelled  (before cooking starts)
   │
   └────reject──────────┴────────▶ rejected   (reason required)
   │
   └──deadline passed──▶ expired   (system)
```

| From | To | Who | Notes |
| --- | --- | --- | --- |
| `placed` | `accepted` | staff or auto-accept | stamps `accepted_at` |
| `placed`, `accepted` | `cancelled` | customer | stamps `cancelled_at`; refused once cooking starts |
| `placed`, `accepted` | `rejected` | staff | reason is mandatory |
| `accepted` | `preparing` | staff | |
| `preparing` | `ready` | staff | kitchen work ends here |
| `ready` | `completed` | staff | food left the counter; stamps `completed_at` |
| `placed` | `expired` | system | acceptance deadline passed |

Customers cancel through `cancel_order(order id)` when signed in, or
`cancel_order_by_token(token)` for guest orders. Both paths are region-checked,
write an audit event, and queue a restaurant notification. Everything else
outside the table is refused with `INVALID_TRANSITION` (or
`ORDER_NOT_CANCELLABLE` for a late cancel). `completed` is where the order stops
for now: the courier milestone records an actual pickup against the same status,
so it is not throwaway work.

**Claiming a guest order:** `claim_order(token)` attaches a guest order to the
signed-in account without changing its status, so the order that prompted the
account still appears in that account's history on other devices. It only fills
an empty `customer_id`; an order already linked to someone else is refused.

**Expiry:** the hosted development project runs `expire_stale_orders()` from a
`pg_cron` job named `quickeats-expire-orders`, every minute; it closes
unacknowledged `placed` orders once the restaurant's
`accept_deadline_seconds` has passed. The portal also calls
`expire_my_restaurant_orders()` on queue refresh, limited to the staff member's
restaurants, which keeps a project without `pg_cron` self-cleaning. If the job is
ever missing, re-run the scheduling block at the end of the orders migration or
run `select public.expire_stale_orders();` in the SQL editor.

## 6. Restaurant settings are the product levers

| Setting | What it changes for the user | Where it is changed |
| --- | --- | --- |
| `is_accepting_orders` | Pausing blocks new checkouts with a clear message | Portal toggle |
| `notification_sound` | Whether new orders chime as well as vibrate | Portal toggle |
| `auto_accept` | Orders skip the human accept step | Seed or SQL |
| `prep_time_minutes` | Sets the ready-time estimate (prep + 15 min) | Seed or SQL |
| `accept_deadline_seconds` | How long before an unacknowledged order expires | Seed or SQL |
| `re_alert_every_seconds` | How often the kitchen is reminded about an order nobody accepted | Seed or SQL |
| `max_active_orders` | Kitchen load ceiling; checkout refuses over it | Seed, SQL, or `update_restaurant_settings` |
| `delivery_fee_ngwee` | The K amount added at checkout | Seed or SQL; not in the update grant |

The portal deliberately exposes only the two switches staff need mid-service.
Everything else is a seed or SQL change, because a mis-set fee or deadline should
not be one accidental tap away. In the current seed, auto-accept is on for KFC
and QuickEats Drinks only; the other restaurants wait for a human.
`re_alert_every_seconds` is now read: an order that stays `placed` re-alerts the
kitchen on that cadence (15–900 seconds) until it is accepted or the acceptance
deadline passes. The capacity ceiling is enforced; staff settings can change it
through the RPC, and the portal UI for it is still to come.

The ready-time estimate is `prep_time_minutes + 15`; it is a stated estimate, not
a measured one.

## 7. Staff access is two steps, on purpose

1. **Account** — email and password through Supabase Auth.
2. **Membership** — the account enters an invite code and
   `claim_restaurant_staff` writes a row linking it to one restaurant.

One code per restaurant in development: `KFC-DEV-01`, `PIZZA-DEV-01`,
`INN-DEV-01`, `DRINKS-DEV-01`, `KITCHEN-DEV-01`. A signed-in account with no
membership sees the claim card and nothing else. Roles are `owner`, `manager`,
and `staff`; today all three can run the queue, and role-based restrictions are
not implemented.

Development credentials and the seeded staff account
(`kitchen@quickeats.dev` / `QuickEatsDev1!`, from `supabase/dev-staff.sql`) must
never reach a real deployment.

**Two sessions, two clients.** Customer and staff sign-ins are separate. The app
builds `supabase` for customers and `merchantSupabase` (its own storage key) for
staff, both against the same project. So signing into the portal on a phone does
not knock the customer out, and signing out of the customer account does not end
a kitchen shift. Merchant reads, status changes, settings, and the Realtime
channel use the staff client; everything customer-facing uses the customer
client.

## 8. Security, in plain language

- The key inside the app is **public by design**. It identifies the project, it
  does not grant power.
- Every table has **Row Level Security**: even with a valid key, a query returns
  only rows the caller is allowed to see. Customers' addresses are not readable
  by other customers, or by staff of a different restaurant.
- Clients have **no write access** to orders. Creating one is a function call
  that validates everything; changing one is another function call that checks
  membership and the status machine.
- The **service-role key** bypasses all of that. It is never used in the app, is
  not in this repository, and must not be pasted into an `EXPO_PUBLIC_` variable.
- When a rule refuses, Postgres raises a machine code (`RESTAURANT_PAUSED`,
  `ITEM_UNAVAILABLE:chicken-meal`). The app translates it into a sentence; the
  detail after the colon is the item, not user-facing copy.

Anonymous callers are refused with `401`, not with an empty list — that is the
expected shape of a denial and what the verification script asserts.

## 9. Live updates and alerts

The portal keeps a Realtime subscription on `orders` for its restaurant and also
polls every 20 seconds, so a dropped socket degrades to "slightly late" instead
of "silent". Realtime itself respects RLS: staff only receive rows they may read.

Alerts today are **in-app plus OS-level push**:

- vibration always fires for a genuinely new order while the portal is open,
- the chime plays if the sound setting is on (audio is configured to play even
  when the phone is on silent); the same setting silences the push sound,
- the portal's "new" badge counts `placed` orders, and the app icon shows that
  same count.

**How push delivery works.** Order state changes only write a row to
`notification_outbox`. The `push-worker` Edge Function claims due rows atomically
and sends Expo push messages to registered devices. `pg_cron` calls it every
minute through `pg_net`. Failed sends retry with 30s, 60s, 120s … backoff capped
at 15 minutes, dead-letter after five attempts, and tokens Expo reports as
`DeviceNotRegistered` are deleted.

**Who is notified.** Restaurant devices are found through `restaurant_members`;
signed-in customers through `orders.customer_id`; guests through the tracking
token they registered for that one order. Tapping a notification opens the
kitchen order (`/merchant/order/<id>`) or the tracked order (`/orders`). The
kitchen badge counts unaccepted orders; a signed-in customer's badge counts their
orders still in progress. iOS shows the number reliably; Android launchers vary,
so treat the icon badge there as best-effort and keep the in-app counts as the
source of truth.

**Re-alerts.** While an order stays `placed`, `enqueue_order_re_alerts()` queues a
kitchen re-alert every `re_alert_every_seconds`, stopping at acceptance or at the
acceptance deadline.

**What is still manual.** Remote push needs a development/production build (Expo
Go on Android cannot receive remote push since SDK 53), an EAS project id in
`extra.eas.projectId`, the project secret key stored in Vault plus
`supabase/push-worker-cron.sql` to run the deployed worker every minute. Until
all of that exists, registration resolves to `unavailable` and the app keeps
working with in-app alerts and tracking polling. Do not describe push as live
until a physical-device test passes.

## 10. What is real, what is prototype

| Area | State |
| --- | --- |
| Menu catalog | Real Supabase data, with a local fallback catalog |
| Checkout and pricing | Real, server-computed, refuses invalid carts |
| Order persistence | Real rows with an audit trail |
| Kitchen queue and statuses | Real, enforced in Postgres |
| Pause / auto-accept / sound | Real and persisted; only pause and sound are switchable in the portal |
| Payment | Prototype: cash on delivery, `payment_status` stays `pending` |
| Customer accounts | Built; email/password sign-up, sign-in, sign-out, and order history |
| Password reset / email confirmation | Built; recovery link route and resend. Needs the app URLs in the Supabase redirect allow-list |
| Staff and customer sessions | Separate; a staff sign-in does not replace the customer on the same device |
| Delivery phone number | Built; required at checkout, stored as E.164, refused if malformed, shown to staff |
| Guest → account order claim | Built; a signed-in account can adopt its guest order by tracking token |
| Saved addresses | Built; authenticated, regional, private address CRUD |
| Customer order tracking | Real on the placing device: private token, 10-second polling, kitchen-driven states |
| Customer cancel | Built; allowed while `placed` or `accepted`, refused once cooking starts |
| Kitchen capacity ceiling | Built; checkout refuses when the restaurant's active-order limit is reached |
| Live courier tracking, ETA accuracy | Not built; tracking ends at "completed" (handed over at the counter) |
| Push notifications / app-icon badge | Built: token registry, worker, re-alerts, badge, deep links. Delivery needs the Vault key + cron schedule, an EAS project id, and a development build |
| Invite management UI | Not built; codes live in the seed |

## 11. Where to make a change

| You want to… | Touch |
| --- | --- |
| Change a price or menu item | `supabase/seed.sql` (live) and `src/data/foodCatalog.ts` (fallback) |
| Add a customization group | Seed `menu_option_groups` + `menu_options`, then the catalog type |
| Change the delivery fee | `restaurant_settings.delivery_fee_ngwee` in the seed or SQL |
| Add a restaurant | Seed `restaurants` plus at least one available item, then settings and an invite |
| Add or change a restaurant offer | `restaurants.offer_label` (max 60 characters); no merchant editor exists yet |
| Add a field to an order | New migration + `order_payload()` + `src/data/orderTypes.ts` + `orderRepository.ts` + the screen |
| Change what a tracking token returns | `order_payload()`; `track_order()` only selects the row |
| Change the tracking refresh rate | `src/data/activeOrderToken.ts` neighbour effect in `App.tsx` (10s timer) |
| Add a status | Enum, transition rules in `advance_order_status`, `orderTypes.ts`, UI copy |
| Add a setting | Column, the update grant list, `orderTypes.ts`, repository mapping, portal control |
| Change who may do what | Policies and grants at the bottom of the orders migration |
| Change the login form or its messages | `src/context/CustomerContext.tsx` (`friendlyAuthMessage`) and the account card in `App.tsx` |
| Change the phone rule | `src/lib/phone.ts` and the trigger + constraint in the 20261215 migrations |
| Change alert copy or which events notify | `supabase/functions/push-worker/index.ts` (message table) |
| Change how often the kitchen is re-alerted | `restaurant_settings.re_alert_every_seconds` |
| Change when the app asks for notification permission | `src/lib/pushNotifications.ts` call sites (checkout, kitchen queue, restored guest order) |
| Add a device management screen | `push_tokens` plus a new read RPC; the table is not client readable |
| Let customers call the restaurant | Deferred until verified lines exist: add `restaurants.contact_phone`, carry it in `order_payload()`, then add a call action on tracking |

Rule of thumb: if a change affects money, visibility, or what a status means, it
belongs on the server; if it affects presentation only, it belongs in `src/`.

## 12. When something looks broken

Three different failures look similar from the app:

1. **Nothing is configured** — the app says live orders need Supabase. Check
   `.env.local` and restart Expo.
2. **Schema or seed missing** — the app loads but checkout or the portal fails.
   The verification script names the missing piece before doing anything else.
3. **A business rule refused** — the message is specific and correct
   ("paused", "no longer available", "add a reason"). That is the system working.

The commands worth remembering:

```cmd
npm run verify:orders            :: customer checkout, pricing, validation, RLS, cancel, push token rules
npm run verify:orders -- --staff :: also sign in, claim/cancel, addresses, phone, capacity, queue, push token
npm run typecheck                :: the app still matches its own types
```

The default region is `ZW`, matching the app. Pass `--region=ZM` to exercise the
Zambian catalog instead.

Apply migrations and seed with the CLI (after `supabase login`):

```cmd
node ./node_modules/supabase/dist/supabase.js db push --remote --include-seed --yes
```

Push delivery is a separate deploy, because it needs a secret:

```cmd
node ./node_modules/supabase/dist/supabase.js functions deploy push-worker --no-verify-jwt
:: then store the secret key in Vault and run supabase/push-worker-cron.sql
```

The function is deliberately deployed with JWT verification off, because the
new `sb_secret_...` keys are not JWTs. It accepts only the project's secret key
(on the `apikey` header), so a publishable key still gets `401`.

The script creates real rows labelled `[verify] automated check` and prints the
cleanup statement. Rejecting, accepting, and completing test orders is expected
behaviour, not damage.

If the portal shows only the sign-in card after a successful login, the account
has no membership yet: enter an invite code. If the queue stays empty while
orders exist, check that the account claimed the right restaurant.

## 13. Glossary

- **RLS (Row Level Security)** — a rule attached to a table that filters rows per
  caller. It is why a public key does not mean public data.
- **RPC / function** — a named database operation the app calls with arguments;
  here `place_order`, `advance_order_status`, `claim_restaurant_staff`.
- **SECURITY DEFINER** — the function runs with the privileges of its owner, not
  the caller. That is what lets a guest place an order without being able to read
  the orders table.
- **Idempotency key** — a caller-supplied ID that makes retrying safe.
- **ngwee** — 1/100 of a kwacha; all stored money is an integer.
- **Realtime** — Supabase's live row-change feed over a websocket.
- **Outbox** — a table of pending notifications, so sending never happens inside
  a database trigger.
- **Expo push token** — the device address Expo's push service delivers to; it is
  stored in `push_tokens`, never sent from the app to another client.
- **Vault** — Supabase's encrypted secret store, used here to keep the project
  secret key out of the repository.
- **Migration** — a versioned SQL file that changes the schema; applied in order.

## See also

- [`APPLICATION_DESIGN.md`](./APPLICATION_DESIGN.md) — screens, routes, state.
- [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) — visual rules.
- `supabase/migrations/20261210000000_orders_and_merchant.sql` — the actual rules.
- `scripts/verify-orders.mjs` — executable proof of those rules.
