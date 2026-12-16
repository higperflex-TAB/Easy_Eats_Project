# QuickEats

## Project documents

- [Contributor and agent rules](./AGENTS.md)
- [Application design and structure](./APPLICATION_DESIGN.md)
- [Visual design system and style guide](./DESIGN_SYSTEM.md)
- [Backend notes for front-end work](./BACKEND_NOTES.md)

## Development backend (Supabase)

The menu catalog and order pipeline can be served by a Supabase development
project. When `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are
set, the app loads restaurants, categories, menu items, ingredients, and
customization options from Postgres, and checkout creates a real order. If they
are blank, or the request fails, the app uses the local sample catalog in
`src/data/foodCatalog.ts` so browsing and the cart still work (live ordering
requires the backend).

Customer accounts use Supabase email/password authentication. Profile can
create an account, sign in, sign out, and display region-filtered order history;
signing in adopts the guest order already on the device. The account card
validates the email and password, can show or hide the password, offers a
**Forgot password** link that finishes on `/reset-password`, and offers to resend
a confirmation email when the account is not confirmed. Staff use a separate
session, so signing into the restaurant portal does not replace the customer
signed in on the same device. Payments and courier assignment are not implemented
yet. Orders are cash-on-delivery, and checkout requires a delivery phone number,
which is stored in international format and shown to the kitchen with a
tap-to-call action, so staff can reach the customer about the delivery. The
tracking
screen follows the order on the device that placed it using a private token,
refreshes every 10 seconds, lets the customer cancel before cooking starts, and
ends when staff confirm the food was handed over; live courier tracking comes
later. Order push notifications, app-icon badges, and kitchen re-alerts are built,
but remote delivery needs a development build: Expo Go on Android cannot receive
remote push since SDK 53. Checkout also respects each restaurant's active-order
capacity.

### 1. Create the development project

Create a project in the [Supabase dashboard](https://supabase.com/dashboard),
then copy its project URL and publishable/anon key.

### 2. Configure the app

Copy `.env.example` to `.env.local` and fill both values:

```text
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable-or-anon-key>
EXPO_PUBLIC_ACTIVE_REGION=ZW
```

The publishable/anon key is safe in the app because Row Level Security protects
every table. Never put the service-role/secret key in an `EXPO_PUBLIC_`
variable or any file committed to git.

Restart Expo after changing environment variables.

**Password-reset links (one dashboard step).** In
[Authentication → URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration),
add the app's own URLs to **Redirect URLs**:

```text
http://localhost:8082/reset-password
http://localhost:8082/profile
exp://127.0.0.1:8082/--/reset-password
exp://127.0.0.1:8082/--/profile
quickeats://reset-password
quickeats://profile
```

The first two cover the web dev server (password reset and email confirmation);
the deep links cover Expo Go and a development build. Until they are listed, the
reset or confirmation email is still sent but the link returns to the dashboard
Site URL instead of the app.

### 3. Apply migrations and seed data

The project already includes the Supabase CLI as a dev dependency. From Windows
Command Prompt, run:

```cmd
cd /d "D:\Program Files\VIBE_Projects\App&Web_Projects\AppProjects\Easy eats\QuickEats"
node ./node_modules/supabase/dist/supabase.js link --project-ref <project-ref>
node ./node_modules/supabase/dist/supabase.js db push --remote --include-seed --yes
```

The CLI prompts for the project database password during the push. With the
Supabase CLI on `PATH`, the shorter commands are:

```cmd
supabase link --project-ref <project-ref>
supabase db push --remote --include-seed --yes
```

Supabase migrations live in `supabase/migrations/`, and the prototype menu seed
is `supabase/seed.sql`. For a local Supabase stack, use `supabase db reset` to
recreate the database and reload the seed.

### 4. Verify the menu and orders

Open the app, reach Home, and confirm the restaurant cards show
restaurant-specific menus. The Home screen shows a Retry notice if the live menu
cannot be reached. Without credentials the app intentionally falls back to the
sample menu.

The order pipeline has a server-side check that talks to the project with the
publishable key, exactly like the app:

```cmd
npm run verify:orders
npm run verify:orders -- --staff
npm run verify:orders -- --region=ZW
npm run verify:orders -- --region=ZW --staff
```

The first run checks customer checkout, pricing, validation, and RLS; the second
also signs in and drives the kitchen queue. It proves that prices and fees come
from Postgres rather than the request, that invalid carts are refused, that
anonymous clients cannot read orders or claim staff access, that a tracking token
reads only its own order and can cancel it before cooking starts, and (with
`--staff`) that only legal status transitions are accepted, guest orders can be
claimed and cancelled by their owner, saved addresses stay in their region and
out of other accounts, the capacity ceiling refuses overflow orders, a ready
order can be completed and leaves the queue, stale orders can be expired without
touching fresh ones, and one restaurant cannot touch another's orders. The
script creates real rows labelled `[verify] automated check`; remove them with
`delete from public.orders where delivery_notes like '[verify]%';` in the SQL
editor. Staff mode uses the development account from `supabase/dev-staff.sql`.
Use `KFC-DEV-01` for Zambia or `ZW-KFC-DEV-01` for Zimbabwe. The default region
is `ZW`; add `--region=ZM` for Zambia.

### 5. Restaurant portal (development staff access)

Email confirmation only blocks **Create account** in the portal; existing staff
accounts sign in regardless. Two ways to get a working account:

1. **Seeded dev account (no email round trip).** Run
   `supabase/dev-staff.sql` in the SQL editor, then sign in with
   `kitchen@quickeats.dev` / `QuickEatsDev1!`. This bypasses signup only, not the
   invite step, and must never be used outside development.
2. **Self signup.** Keep Email auth enabled and turn **Confirm email** off in
   Authentication → Providers → Email so new accounts can sign in immediately.
   `supabase/config.jsonc` already sets `enable_confirmations = false`, and
   `supabase config push` applies it when the CLI is authenticated.
3. Sign in through Profile → **Restaurant portal** and enter one of the seed
   invite codes: Zambia uses `KFC-DEV-01`, `PIZZA-DEV-01`, `INN-DEV-01`,
   `DRINKS-DEV-01`, or `KITCHEN-DEV-01`. Zimbabwe uses `ZW-KFC-DEV-01`,
   `ZW-CHICKEN-INN-DEV-01`, `ZW-NANDOS-DEV-01`, `ZW-LOCAL-DEV-01`,
   `ZW-PIZZA-DEV-01`, `ZW-GALITOS-DEV-01`, `ZW-BAKERS-DEV-01`, or
   `ZW-CREAMY-DEV-01`.
4. Place a customer order, drive it through accept → preparing → ready, then
   press **Handed over**. The card leaves the queue and the customer screen ends
   with "Picked up from the restaurant". These codes are development
   credentials; remove or rotate them before any real deployment.

Order expiry runs every minute from the `quickeats-expire-orders` `pg_cron` job
(`expire_stale_orders()`), and the portal also triggers the same expiry, scoped
to the signed-in staff member's restaurants, whenever the queue refreshes.
`quickeats-order-re-alerts` adds a kitchen reminder every
`re_alert_every_seconds` while an order is still unaccepted.

### Push notifications (development build only)

The worker code and the order pipeline are in place; these manual steps switch
remote delivery on:

```cmd
node ./node_modules/supabase/dist/supabase.js functions deploy push-worker --no-verify-jwt
npx eas-cli init            :: writes extra.eas.projectId into app.json
```

Then store the project's default **secret key** (Settings → API keys) in Vault and
schedule the worker once:

```sql
select vault.create_secret('<secret-key>', 'push_worker_service_key', 'apikey used by pg_cron to invoke push-worker');
```

Replace the `<project-ref>` placeholder in `supabase/push-worker-cron.sql`, run it,
and rebuild the app as a development build (`npx eas-cli build:configure` once,
then `npx eas-cli build --profile development`; `npx expo run:android` also works
for a local build). Until `extra.eas.projectId` exists, the app skips token
registration and keeps using the in-app kitchen alert.

## Test on Android with Expo Go

Install **Expo Go** from Google Play on your Android phone. In Windows Command
Prompt, run:

```cmd
cd /d "D:\Program Files\VIBE_Projects\App&Web_Projects\AppProjects\Easy eats\QuickEats"
npm install
npm run start:tunnel
```

When Expo shows the QR code, open Expo Go on your phone and scan it. Keep the
development server running while testing. The tunnel option works when the
phone and computer are on different networks or the local network blocks LAN
connections.

If both devices are on the same Wi-Fi, `npm start` uses the local network and
usually connects faster. `npm run android` is for launching an Android emulator
or a USB-connected device and requires Android tooling; it is not needed to
scan the QR code with Expo Go.

## Quality checks

```cmd
npm run lint
npm run typecheck
npm exec --yes -- expo-doctor
```
