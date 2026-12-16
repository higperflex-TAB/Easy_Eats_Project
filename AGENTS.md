# QuickEats Project Rules

These are repository-wide instructions for every contributor and coding agent.
Follow them before implementing or reviewing features. If a task explicitly
requires a product or design change, update the relevant documentation and
implementation together.

## Project source of truth

- Read [APPLICATION_DESIGN.md](./APPLICATION_DESIGN.md) for product scope,
  implemented screens, route structure, state ownership, and current prototype
  boundaries.
- Read [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) before creating or restyling UI.
  Treat its palette, mobile-first layout, components, and content guidance as
  the project visual rules.
- Read [BACKEND_NOTES.md](./BACKEND_NOTES.md) before explaining backend behaviour
  or changing money, visibility, or order status rules. It is the plain-language
  map of the same rules stated in the migration.
- Keep both documents accurate when a task intentionally changes architecture,
  navigation, product behavior, or design tokens. Do not silently let the code
  and documents drift apart.
- The app is currently a development prototype. Do not present sample user,
  restaurant, review, courier, delivery, or ETA values as live or verified. A
  Supabase-backed development menu and order pipeline are implemented, including
  staff authentication and a restaurant portal. Customer accounts, order
  history, saved addresses, guest-order claiming, customer cancellation before
  cooking starts, and a per-restaurant capacity ceiling are implemented.
  Order push notifications, app-icon badges, and kitchen re-alerts are
  implemented in code, but remote delivery only works in a development or
  production build with an EAS project id and the Vault key plus cron schedule
  for the deployed `push-worker`; never call push "live" before a physical-device
  test.
  Payments, courier assignment, and live tracking are not implemented.

## Backend (Supabase)

- The menu catalog is a development Supabase feature. Keep
  `src/data/foodCatalog.ts` as the local sample/fallback and ensure the app
  still works without Supabase credentials.
- Use only the publishable/anon key in `EXPO_PUBLIC_*` variables. Never commit
  the service-role/secret key or use it in client code.
- Schema changes belong in `supabase/migrations/`; prototype menu content
  belongs in `supabase/seed.sql`. Keep Row Level Security enabled and make
  public catalog tables read-only for `anon` and `authenticated`.
- Order money and state are server-authoritative. Clients send item slugs,
  quantities, and option keys only; they must never post totals or write
  `orders`, `order_items`, or `order_status_events` directly. Add new customer
  or merchant mutations as `SECURITY DEFINER` functions with explicit
  `EXECUTE` grants, and keep the timestamp/status machine in Postgres.
- Guest checkout must keep working without a customer account. Restaurant staff
  use Supabase Auth plus `restaurant_members`; never authorize on an email or a
  client-supplied role.
- Customer and staff auth sessions are separate Supabase clients. Merchant
  repository calls and the Realtime channel use `merchantSupabase`, so a staff
  sign-in never replaces the customer session on the same device.
- Checkout requires a delivery phone number. Normalize it to E.164 in
  `src/lib/phone.ts` before calling `place_order`; the database rejects anything
  else with `INVALID_PHONE`. Password recovery ends on `/reset-password`, which
  requires the app URLs in the Supabase redirect allow-list. Customer →
  restaurant calling is deferred until verified restaurant lines exist; never
  seed placeholder contact numbers.
- `supabase/seed.sql` invite codes are development credentials. Do not describe
  them as production access, and rotate/remove them before real deployment.
- Notification side effects go through `notification_outbox`, not direct sends
  from clients or triggers. `supabase/functions/push-worker` (service role) is the
  only sender; `pg_cron` invokes it through `pg_net` using a key stored in Vault.
- Push tokens are written only through `register_push_token`,
  `register_order_push_token`, and `unregister_push_token`. `push_tokens` stays
  closed to `anon` and `authenticated`; never expose another device's token.
  Remote push needs a development build and an EAS project id, so keep the app
  working when registration returns `unavailable`.
- Server-side verification lives in `scripts/verify-orders.mjs`. Keep it on the
  publishable key only, and keep it passing before changing order logic.
  `supabase/dev-staff.sql` is a development-only auth seed; never run it against
  a real deployment or add its account to production data.
- When a change affects menu data, restaurant routing, menu loading/error
  states, order flow, staff access, or the merchant surface, update
  `APPLICATION_DESIGN.md` alongside the code.

## Stack and platform requirements

- This is a TypeScript React Native application using Expo SDK 58, Expo Router,
  and React Native Web. Preserve Android, iOS, and web compatibility.
- Before changing Expo, Expo Router, or React Native APIs, check the installed
  Expo version in `package.json` and consult that SDK's versioned documentation:
  `https://docs.expo.dev/versions/v<major>.0.0/`.
- For broader or corrected Expo guidance, use `https://docs.expo.dev/llms.txt`
  and follow its links to the relevant current documentation. Do not rely on
  memory for version-sensitive APIs.
- Use Expo's Continuous Native Generation. Do not hand-create or edit
  generated `android/` or `ios/` directories; configure native behavior via
  `app.json` and supported config plugins.
- Prefer Expo SDK packages and APIs when they meet the requirement. Check the
  SDK-compatible version before adding dependencies and update
  `package-lock.json` with `package.json`.
- This project uses npm. Do not introduce another package manager or lockfile
  unless the user explicitly requests it.
- Expo Go only includes its bundled native modules. If a feature adds a native
  dependency that Expo Go does not include, explain that a development build is
  needed and use the SDK-documented workflow.
- For cloud builds, signing, submissions, or over-the-air updates, follow
  Expo's current services guidance at `https://docs.expo.dev/eas/index.md`.
  Do not assume local Android Studio or Xcode is required for cloud builds.

## Architecture and navigation

- Use Expo Router for all screen navigation. Route files belong in `src/app/`;
  `_layout.tsx` files define navigators. Do not add a separate navigation
  library or implement route changes with a screen-name state variable.
- Keep route files thin. The current top-level routes render the matching
  screen from the root `App.tsx`; the dynamic `src/app/food/[itemId].tsx` route
  renders `src/components/FoodDetailsScreen.tsx`. Retain that pattern unless
  the task calls for a deliberate, documented refactor.
- Keep non-route code outside `src/app/`. Put shared state in
  `src/context/`, reusable components in `src/components/`, catalog data in
  `src/data/`, and feature utilities or hooks in appropriately named folders
  under `src/`.
- `src/app/_layout.tsx` is the root layout and owns app-wide providers. Do not
  duplicate providers in individual route files.
- Use the existing `QuickEatsContext` for state that must persist across route
  changes (configured cart lines and favorite state). Keep purely
  presentation-local state local. Derive cart counts and totals from item
  data, selected options, and quantities rather than maintaining duplicate
  totals.
- Treat `src/data/foodCatalog.ts` as the source for food descriptions,
  ingredients, categories, base prices, and customization options. Model
  options per product/category, including required/optional state, single or
  multiple selection, defaults, and price adjustments.
- Food selection should open `/food/[itemId]`. Keep the detail experience
  usable on Android and web, and persist the selected options, option-adjusted
  price, quantity, and special instructions when adding to cart. Only merge
  cart lines when product, options, and instructions match.
- Preserve the current customer journey and route intent unless the task
  explicitly changes it: welcome, home, restaurant, cart, order tracking, and
  profile. Keep the cart checkout action clear of fixed navigation.

## Product and behavior rules

- The active market is Zimbabwe (`ZW`) by default. Use the centralized region
  config in `src/config/regions.ts` for currency, category, and catalog
  selection. Zambia (`ZM`) remains available with whole-kwacha formatting
  (`K65`). Keep delivery estimates in a readable minutes range.
- Keep restaurant/menu data and fee calculations clearly identified as
  prototype data until an actual service is connected.
- Do not imply that login, checkout/payment, address selection, order status,
  reviews, courier contact, or delivery estimates are real unless they are
  backed by working integrations.
- Preserve quantity constraints: quantities cannot become negative; item
  counts and monetary totals must reflect the current cart.
- Required customizations must have a valid selection before adding the item.
  Optional selections must not be required by accident. Apply option price
  adjustments once per item and multiply the configured unit price by quantity.
- Make any added interactive control functional. Do not ship decorative
  controls that appear actionable but do nothing; if an action is a prototype
  placeholder, label or document it clearly.

## UI and accessibility rules

- Follow [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for colors, spacing, typography
  direction, shapes, cards, buttons, search, navigation, photography, and
  motion. Do not introduce a competing palette or visual language without an
  explicit design change.
- Build mobile-first, support narrow screens, and use safe areas appropriately.
  Avoid fixed widths or heights that clip content on different devices.
- Keep touch targets comfortable and ensure scroll content is not obscured by
  fixed bottom navigation or sticky actions.
- Use accessible labels for icon-only buttons and meaningful names for inputs;
  preserve roles and selected/pressed state where applicable.
- Provide legible contrast, visible pressed/selected states, and clear loading,
  empty, and error states when adding asynchronous or service-backed flows.
- Use food imagery that supports the content and remains legible with suitable
  cropping/scrims. Do not add large binary assets or new image services without
  a clear need.

## Working with the project owner

The project owner leads design and user-facing behaviour, has intermediate
general software knowledge, and is developing front-end skills. Backend depth
(SQL, RLS, policies, deployment plumbing) is expected to come from the agent, not
from the owner.

- Start with what changes for the customer, the kitchen, or the screen. Put the
  database/architecture detail after that, in plain language and short.
- Make the technical call and recommend one option with its tradeoff, rather
  than presenting several equally weighted technical choices.
- Translate errors into cause, impact, and the next action. Do not hand over a
  raw Postgres or CLI error as the explanation.
- Be explicit about the split: what the agent can do here, and the short list of
  manual steps the owner must perform (device testing, dashboard clicks,
  approvals).
- Treat product direction, flows, and visual decisions as the owner's area; ask
  before changing them, and keep the "prototype, not live" honesty rules.

## Windows development and validation

The workspace path contains spaces and an ampersand. When using Windows
Command Prompt, quote the entire project path. The app's npm scripts invoke
local tools through Node to avoid Windows shim/path parsing problems.

```cmd
cd /d "D:\Program Files\VIBE_Projects\App&Web_Projects\AppProjects\Easy eats\QuickEats"
npm install
npm run start:tunnel
```

`npm run start:tunnel` launches Expo Go mode and provides a QR code suitable
for scanning with Expo Go on Android. `npm start` uses the local network.
`npm run android` attempts to launch a connected Android device/emulator and
requires Android tooling; it is not required for QR testing.
Do not create generated native folders as part of routine Expo Go testing.

Before declaring a code change complete, run the smallest relevant checks.
For typical app changes run:

```cmd
npm run lint
npm run typecheck
npm exec --yes -- expo-doctor
```

For route, bundler, or UI changes, also verify a web export or run the app in
Expo Go when available. Report any validation that could not be completed.
