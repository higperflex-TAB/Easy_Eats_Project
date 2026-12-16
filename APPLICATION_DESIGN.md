# QuickEats — Application Design

## 1. Product overview

QuickEats is a mobile-first food delivery app prototype for customers browsing
restaurants, selecting menu items, reviewing a cart, and following an order.
The active product context is Zimbabwe (`ZW`) by default, with prices shown
in Zimbabwean dollars (`$`). Zambia (`ZM`) remains configured as a secondary
region with kwacha (`K`) formatting and the existing Zambian catalog.

The Supabase backend and seed now contain both regions. Catalog rows carry a
`region_code`; the app selects `ZW` or `ZM` through
`EXPO_PUBLIC_ACTIVE_REGION` and loads only that region's menu. Zimbabwe uses
`$` prices and a `$1.50` delivery fee; Zambia preserves `K` formatting and its
existing `K15` delivery fee.

The app now includes a Supabase-backed development menu layer and a prototype
order pipeline. When `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` are configured, restaurants, categories, menu
items, ingredients, and customization options are read from Supabase. Checkout
then creates a real order in Postgres, and restaurant staff can accept, prepare,
and complete it from the in-app restaurant portal. Without configuration, the app
falls back to the local sample menu so browsing and the cart prototype still work
offline (live ordering requires the backend).

Customer accounts are implemented with Supabase email/password authentication.
Saved addresses are regional, private to the signed-in customer, and available
for checkout selection. Payments and courier assignment remain unimplemented.
Guest orders can be followed on the device that placed them through a private
tracking link. Order push notifications, app-icon badges, and kitchen re-alerts
are implemented; remote delivery requires a development build with an EAS project
id and the deployed push worker (see §9 in [BACKEND_NOTES.md](./BACKEND_NOTES.md)).

For a plain-language explanation of the backend rules — what the server decides,
the order state machine, which settings are enforced, and where to change them —
see [BACKEND_NOTES.md](./BACKEND_NOTES.md).

## 2. Platforms and runtime

- React Native with Expo SDK 58.
- Expo Router provides file-based navigation for Android, iOS, and web.
- Expo Go is the intended quick-start path for QR-based Android testing.
- Supabase (Postgres, Row Level Security, Auth, Realtime, and the JavaScript
  client) provides the development menu and order API. The mobile app uses the
  publishable/anon key only.
- The project uses TypeScript, React Native Web, and shared native/web screens.
- App metadata and the Expo Router plugin are configured in `app.json`.

## 3. Screen map

| Route | Screen | Main purpose |
| --- | --- | --- |
| `/` | Welcome | Splash, plus the first-run Get Started / Login choice. |
| `/home` | Home | Browse/search restaurants, categories, featured food, and the full Restaurants feed. |
| `/location` | Delivery location | Choose the current location with GPS or enter an address/area manually. |
| `/restaurants` | Legacy redirect | Redirects to the Restaurants feed on `/home`; the app has one restaurant directory. |
| `/restaurant` | Restaurant fallback | Open the first available restaurant. |
| `/restaurant/[restaurantSlug]` | Restaurant menu | View a specific restaurant and its available menu items. |
| `/food/[itemId]` | Food details | Review ingredients and configure a specific food item. |
| `/cart` | Cart | Adjust quantities, inspect fees, and place the order. |
| `/orders` | Order tracking | Restore this device's latest order and follow kitchen progress. |
| `/profile` | Profile | Sign in or create an account; once signed in, order history, saved addresses, and the restaurant portal entry. |
| `/reset-password` | Reset password | Finish an emailed password reset and choose a new password. |
| `/merchant` | Restaurant portal | Staff sign-in, invite claim, live kitchen queue, and pause/sound settings. |
| `/merchant/order/[orderId]` | Merchant order detail | Items, options, notes, drop-off, totals, and status actions. |

The home, orders, and profile routes show a shared four-item bottom navigation.
The cart uses a dedicated summary and checkout footer so the checkout action is
not covered by the tab bar. Restaurant detail has a sticky cart action when the
cart contains items. The restaurant portal is a separate full-screen surface
reached from the Profile menu.

## 4. Typical customer flow

1. The welcome screen doubles as the app splash. On the first launch on a
   device, the brand appears briefly and then reveals **Get Started** and
   **Login**. Get Started opens Home; Login opens Profile, where the customer can
   sign in or create an account. Once that choice has been shown, the device is
   marked as onboarded and later launches show the brand briefly before going
   straight to Home. The choice is not shown again; account actions stay
   available on Profile.
2. The customer searches restaurant or food names/categories, or selects a
   food category. Search filters matching restaurants and foods. Selecting a
   category filters both the restaurant carousel and food cards; tapping the
   active category again clears the filter and restores the full feed.
3. Selecting a restaurant card opens that restaurant's menu. Selecting a food
   card or menu row opens that product's detail route. Restaurants with no
   available menu items are hidden.
4. If the Supabase menu cannot be loaded, Home shows a short notice and keeps
   using the local sample menu with a Retry action.
5. On Food Details, customers can inspect ingredients, select required and
   optional product-specific choices, add extras, enter a cooking note, and set
   quantity. The displayed unit/line total updates as priced choices change.
6. **Add to cart** stores the product and its configuration. Identical item
   configurations merge into one line; different options or notes remain
   separate lines.
7. In Cart, quantity controls update configured line totals, subtotal, and the
   delivery fee. The delivery fee is set by each restaurant's
   `restaurant_settings` row (seeded at `$1.50` for ZW and `K15` for ZM).
8. **Proceed to Checkout** calls the `place_order` Postgres function with item
   slugs, quantities, option keys, and notes. Prices, fees, and totals are
   recomputed server-side; the response is the authoritative order. The cart is
   cleared and the tracking screen shows that order snapshot. Mixed-restaurant
   carts are rejected with a message instead of being split.
9. Guests do not need an account. Orders are written by a `SECURITY DEFINER`
   function, so the publishable client never gets direct insert access to the
   order tables.
10. `place_order` also returns a private `tracking_token` for the new order. The
   app stores that token on the device and re-reads the order with
   `track_order(token)`, so a guest can close the app and still reopen the same
   order. The token reads exactly one order and does not open the `orders` table.
11. While the tracking screen is open, it refreshes the token every 10 seconds
    and shows the real kitchen timestamps (`placed → accepted → preparing →
    ready → completed`). A rejected order shows the kitchen's reason and a Browse
    restaurants action. Tracking ends at `completed`, when staff confirm the food
    left the counter; courier location and payment capture are not implemented.
12. Before cooking starts (`placed` or `accepted`), the tracking screen offers
    **Cancel order** with an inline confirmation. Signed-in customers cancel by
    order id (`cancel_order`); guests cancel with the same private token
    (`cancel_order_by_token`). The server stamps `cancelled_at`, writes an audit
    event, queues a restaurant notification, and refuses the cancel once the
    order is `preparing` or later. A cancelled order shows the closed-order state
    and is not restored to the cart.
13. Checkout also respects each restaurant's `max_active_orders` ceiling: when
    the kitchen already has its limit of `placed`, `accepted`, `preparing`, or
    `ready` orders, `place_order` refuses with `RESTAURANT_AT_CAPACITY` and the
    app explains that the kitchen is busy rather than creating a late ticket.
14. Signing in or creating an account while a guest order is on this device calls
    `claim_order(token)`, which fills the empty `orders.customer_id`. The recent
    order then appears in the account's order history on any device. An order
    already linked to another account is left alone.
15. Checkout asks for the delivery phone number in the region's local format
    (`077 123 4567` in Zimbabwe, `097 123 4567` in Zambia) and stores it in
    E.164 (`+263771234567`). It is required because a phone call is the reliable
    way to reach a customer about a delivery in both markets: the kitchen uses it
    now, and a courier assignment feature would use the same field at handover.
    It is never exposed on public catalog reads. `place_order` refuses a number
    that is not E.164 with `INVALID_PHONE`, and the merchant order detail shows
    the number with a tap-to-call action.

## 4a. Restaurant (merchant) flow

1. Staff open **Restaurant portal** from Profile and sign in with a Supabase Auth
   email/password account. `supabase/dev-staff.sql` can seed a confirmed
   development account (`kitchen@quickeats.dev`) when email confirmation is on.
2. A new account enters a kitchen invite code (`KFC-DEV-01`, `PIZZA-DEV-01`, and
   so on in development) to link itself to a restaurant through
   `claim_restaurant_staff`.
3. The queue lists active orders oldest-first. Each card shows the short order
   code, status, elapsed time, item summary, total, and drop-off address.
4. Staff accept, reject (with a required reason), start preparing, mark the
   order ready for pickup, and finally hand it over. Handing over sets
   `completed`, which closes the order and removes it from the queue; illegal
   transitions and non-members are rejected inside `advance_order_status`.
5. Refreshing the queue also expires stale `placed` orders for that staff
   account's restaurants. The hosted project additionally runs a `pg_cron` job,
   `quickeats-expire-orders`, every minute.
6. New orders trigger an in-app sound plus vibration, a "new" badge count, and —
   once this device has registered for push — an OS notification with the
   unaccepted-order count as the app-icon badge. Tapping it opens that order.
   Unaccepted orders re-alert on the restaurant's `re_alert_every_seconds`
   cadence until they expire. Remote push needs a development build; Expo Go on
   Android cannot receive it.
7. Staff can pause new orders and turn the alert sound off. Settings persist in
   `restaurant_settings`.
8. The queue refreshes through Supabase Realtime and falls back to a 20-second
   poll if the socket drops.
9. `npm run verify:orders -- --staff` replays the customer and kitchen flows
   against the live project with the publishable key, checking server-side
   pricing, delivery phone format, RLS isolation, pause enforcement, legal status
   transitions, guest claim, cancellation, address isolation, push-token rules,
   and the capacity ceiling. The default region is `ZW`; pass `--region=ZM` for
   Zambia.

## 5. Application structure

```text
QuickEats/
├── App.tsx                         # Welcome, home, restaurant, cart, order, profile UI
├── app.json                        # Expo app identity and native/web config
├── package.json                    # Dependencies and Windows-friendly scripts
├── package-lock.json               # Reproducible npm dependency versions
├── tsconfig.json                   # Strict TypeScript configuration
├── eslint.config.js                # Expo ESLint rules
├── .env.example                    # Supabase environment template
├── assets/                         # App icons, favicon, kitchen alert sound
├── supabase/
│   ├── config.jsonc                # Supabase CLI project configuration
│   ├── migrations/
│   │   ├── 20261209000000_menu_foundation.sql
│   │   ├── 20261210000000_orders_and_merchant.sql
│   │   ├── 20261211000000_order_tracking.sql
│   │   ├── 20261212000000_order_completed_status.sql
│   │   ├── 20261212000100_order_completion_and_expiry.sql
│   │   ├── 20261213000000_multi_region_catalog.sql
│   │   ├── 20261213000100_region_place_order_fix.sql
│   │   ├── 20261213000200_region_place_order_cleanup.sql
│   │   ├── 20261213000300_region_hardening.sql
│   │   ├── 20261213000400_region_settings_rpc.sql
│   │   ├── 20261213000500_region_tracking_cleanup.sql
│   │   ├── 20261213000600_customer_account_region_payload.sql
│   │   ├── 20261213000700_customer_addresses.sql
│   │   ├── 20261214000000_order_control_and_intake.sql
│   │   ├── 20261214000100_settings_capacity.sql
│   │   ├── 20261215000000_checkout_phone_guard.sql
│   │   ├── 20261215000100_order_phone_error.sql
│   │   ├── 20261216000000_restaurant_offer_label.sql
│   │   ├── 20261217000000_push_notifications.sql
│   │   └── 20261217000100_order_re_alerts.sql
│   ├── functions/
│   │   └── push-worker/
│   │       └── index.ts            # Claim outbox jobs and send Expo pushes
│   ├── push-worker-cron.sql        # One-off pg_cron/pg_net schedule (operator)
│   ├── dev-staff.sql               # Dev-only confirmed staff auth account
│   └── seed.sql                    # Prototype menu, settings, and invite codes
├── scripts/
│   └── verify-orders.mjs           # Server-side order/RLS/merchant checks
├── src/
│   ├── app/
│   │   ├── _layout.tsx             # Root Stack with Menu/QuickEats/Merchant providers
│   │   ├── index.tsx               # Welcome route
│   │   ├── home.tsx                # Home route
│   │   ├── location.tsx            # Delivery location route
│   │   ├── restaurants.tsx         # Full restaurant list route
│   │   ├── restaurant.tsx          # /restaurant fallback -> first restaurant
│   │   ├── restaurant/
│   │   │   └── [restaurantSlug].tsx # Restaurant-specific menu route
│   │   ├── food/
│   │   │   └── [itemId].tsx        # Configurable food detail route
│   │   ├── merchant/
│   │   │   ├── index.tsx           # Restaurant portal route
│   │   │   └── order/
│   │   │       └── [orderId].tsx   # Merchant order detail route
│   │   ├── cart.tsx                # Cart route
│   │   ├── orders.tsx              # Order tracking route
│   │   ├── profile.tsx             # Profile route
│   │   └── reset-password.tsx      # Emailed password recovery route
│   ├── components/
│   │   ├── FoodDetailsScreen.tsx   # Product detail, options, quantity, instructions
│   │   ├── FeaturedMeals.tsx       # Compact square meal carousel on Home
│   │   ├── LocationScreen.tsx      # GPS/manual delivery location flow
│   │   ├── RatingBadge.tsx         # Shared rating star + contrast-safe value
│   │   ├── MerchantScreen.tsx      # Staff auth, invite claim, live queue, settings
│   │   ├── MerchantOrderDetailScreen.tsx # Order detail and status actions
│   │   ├── PushNotificationBridge.tsx # Tap-to-open routing for order pushes
│   │   ├── ResetPasswordScreen.tsx # Recovery link, new password, confirmation
│   │   └── merchant/
│   │       └── shared.tsx          # Status pill, order actions, formatting
│   ├── context/
│   │   ├── MenuContext.tsx         # Remote/local menu snapshot, status, retry
│   │   ├── CustomerContext.tsx     # Customer session, history, reset/confirmation
│   │   ├── AddressContext.tsx      # Saved address CRUD and default handling
│   │   ├── MerchantContext.tsx     # Staff session, memberships, auth actions
│   │   └── QuickEatsContext.tsx    # Configured cart lines and favorite state
│   ├── data/
│   │   ├── foodCatalog.ts          # Local sample/fallback catalog
│   │   ├── localMenu.ts            # Adapts foodCatalog into a MenuSnapshot
│   │   ├── menuRepository.ts       # Supabase select + row-to-UI mapping
│   │   ├── menuTypes.ts            # Menu snapshot, restaurant, category types
│   │   ├── addressRepository.ts    # Saved address RPCs
│   │   ├── activeOrderToken.ts     # Device-local guest tracking token
│   │   ├── welcomeState.ts         # One-time first-run onboarding flag
│   │   ├── orderRepository.ts      # place_order, queue, status, settings, realtime
│   │   └── orderTypes.ts           # Order, settings, membership types
│   ├── lib/
│   │   ├── supabase.ts             # Customer + staff Supabase clients
│   │   ├── pushNotifications.ts    # Permission, channel, token registration, badge
│   │   └── phone.ts                # E.164 normalisation and display formatting
│   └── theme.ts                    # Shared palette and radius tokens
├── APPLICATION_DESIGN.md          # This application/architecture document
├── DESIGN_SYSTEM.md                # Reusable visual style guide
└── README.md                       # Setup and Android Expo Go instructions
```

### Navigation

`src/app/_layout.tsx` wraps the Expo Router stack in `MenuProvider`,
`QuickEatsProvider`, and `MerchantProvider` and disables the default route
headers. A root-level `PushNotificationBridge` opens `/merchant/order/<id>` or
`/orders` when an order notification is tapped, including the tap that starts the
app. Top-level routes render the corresponding screen from `App.tsx`. The
dynamic `/food/[itemId]` route resolves a menu item and renders
`FoodDetailsScreen`. The `/restaurant/[restaurantSlug]` route renders that
restaurant's menu, while `/restaurant` is a compatibility fallback that opens the
first available restaurant. `/merchant` and `/merchant/order/[orderId]` render
the restaurant portal screens. Navigation uses Expo Router.

### Shared state

`src/context/MenuContext.tsx` owns the menu snapshot. It starts with the local
sample menu, then replaces it with Supabase data when the environment variables
are configured. It exposes `status` (`loading`, `ready`, or `error`), `source`
(`local` or `remote`), `error`, and `refresh`. If the live request fails, the
local snapshot stays available and Home offers a Retry action.

`src/context/QuickEatsContext.tsx` owns:

- `cartLines`: configured product snapshots with quantity, unit price, selected
  option labels and ids, restaurant slug, and special instructions. Identical
  configurations merge; distinct configurations stay separate.
- `favoriteRestaurants`: restaurant slugs the customer has hearted. The
  Popular Restaurants carousel, Restaurants feed, and restaurant hero all
  read and write the same list, so a heart set in one place is filled in
  everywhere. Featured Meals tiles do not carry a heart.
- `deliveryLocation`: the one locally saved delivery location, including the
  display area, full address, optional GPS coordinates, and source (`gps` or
  `manual`). It is restored from
  `AsyncStorage` and is available to checkout.

`src/context/MerchantContext.tsx` owns the staff Supabase Auth session,
membership lookup, sign-in/sign-up/sign-out, and invite claiming. It exposes the
first membership for the active region (restaurant identity, region code, plus
settings) to the portal screens. This keeps a ZM KFC membership from being
selected when the app is running in ZW mode.

Customer and staff sessions are **separate identities on purpose**. The app
creates two Supabase clients over the same project: `supabase` for customers and
`merchantSupabase` with its own storage key for staff (`src/lib/supabase.ts`).
Signing into the portal therefore does not replace the customer signed in on the
same device, and signing out of the customer account does not log the kitchen
out mid-service. Merchant repository calls and the Realtime channel use the
merchant client; every customer call uses the customer client.

Region isolation is enforced in both UI and database RPCs. The active region
is passed to invite claiming, queue reads, order detail reads, status changes,
settings updates, expiry, tracking, and checkout. Postgres rejects a region
mismatch with `REGION_MISMATCH`, even if a client sends a valid restaurant or
order ID from another region.

The local sample catalog in `src/data/foodCatalog.ts` defines product
descriptions, ingredients, categories, base prices, and customization groups.
`src/data/localMenu.ts` adapts it into the same `MenuSnapshot` shape returned by
`src/data/menuRepository.ts`, which reads the Supabase catalog and maps rows into
the UI types. Choice groups support single or multiple selection,
required/optional state, default selections, and price adjustments. Cart counts
and totals are derived from configured cart lines; the checkout total becomes
authoritative only after `place_order` returns. Cart state is in memory only;
restarting the app resets the cart and favorites. The welcome route stores a
one-time `quickeats.welcomeCompleted` flag in `AsyncStorage`: first launch shows
the Get Started / Login choice, later launches use the same screen as a splash
and continue to Home. The tracking screen persists the
last order's private tracking token in `AsyncStorage` and re-reads it on launch,
so the order survives a restart; it polls the server while visible and stops
once the order is completed, rejected, expired, or cancelled.

## 6. Main interface components

- **Welcome:** Full-screen food photo with dark scrim and QuickEats wordmark.
  Acts as a splash on every launch; on the first launch only, it reveals the
  Get Started and Login actions after a short brand moment. Login opens the
  Profile account form rather than pretending to authenticate.
- **Home:** A compact, rounded sticky two-column bar with the QuickEats brand
  in the left column and a location-pin action on the right.
  Search and category pills remain in the scrolling feed beneath it. Once the
  feed scrolls past 10 px, the bar receives a soft drop shadow; search and
  category pills scroll away naturally. The location block opens the full-screen
  location flow. A first launch shows “Your location”; a saved location shows
  the saved area name. Below the header are the hero promo, the **Popular
  Restaurants** carousel, and the **FEATURED MEALS** carousel. The restaurant
  carousel uses landscape photo-first cards; Featured Meals uses compact square
  tiles that lead with the price, then the meal name, optional portion, and
  restaurant. Selecting a category filters both carousels and the
  **Restaurants** feed; the removable chips in its `Filtered by` row clear the
  active category, search, or rating filter.
- **Featured Meals:** A horizontal carousel with an uppercase section header.
  The header has no action control; when a category or search is active it takes
  that context as its title. Each tile links to the meal details, shows
  region-formatted prices, and omits the heart so the compact tile stays
  uncluttered. The tile component lives in
  `src/components/FeaturedMeals.tsx` and accepts `title`, `items`,
  `onPressItem`, and `emptyLabel`.
- **Restaurants feed:** Zone 2 of Home, directly below **Featured Meals**, and
  the app’s single restaurant directory. The white `All ›` pill beside “Popular
  Restaurants” scrolls to this feed instead of opening a second list. A bold
  section title, a restaurant-count badge, and a three-way control
  (`Rating`, `Fastest`, `Offers`) sit above full-width cards that use the same
  flat photo-first language as the restaurant carousel: a 2:1 cover image at
  20 px radius with the heart control, then name + rating and a delivery-time /
  cuisine row on the canvas, with no white surface or shadow. `Rating` is the
  default view: it orders by rating and opens a compact minimum-rating panel
  with five tappable stars. Tapping a star sets that star value as the minimum,
  fills the stars up to it, and shows a `Clear` action. A chosen threshold
  becomes a removable `Rating 4+` chip beside the category and search chips.
  `Fastest` orders by the ETA lower bound, and `Offers` shows only restaurants
  with an offer label. The `Filtered by` row can wrap, and each chip clears only
  its own filter.
  Choosing a new view clears the previous rating threshold, so only one filter
  applies at a time. Category filters use the same food-category vocabulary as
  the carousels. The feed lists every available restaurant in the active region
  (8 in Zimbabwe, 5 in Zambia today), ends with “You’ve seen all restaurants in
  your area” (or “every restaurant that matches” when a filter is active), and
  clears the bottom navigation with the scroll view’s 112 px bottom inset. When
  an offer label exists, a compact white pill on the image shows it; no offer is
  seeded today, so the Offers view explains that none are live yet. The
  region-wide delivery fee is not repeated on every card.
- **Delivery location:** Full-screen GPS/manual flow with foreground permission,
  current-position lookup, reverse geocoding, a confirmation card, and a save
  action. Manual entry remains available when
  permission, GPS, or network access fails.
- **Restaurants:** `/restaurants` is a legacy path that redirects to Home. The
  Restaurants feed is the only directory, so search and category filters
  always produce the same results on one screen.
- **Restaurant:** Restaurant-specific hero image, back/favorite controls,
  identity, rating, delivery estimate, available menu item cards, and sticky
  cart.
- **Food Details:** Product photo, name and description, ingredient list,
  product-specific single/multiple choice groups, option price deltas, special
  instructions, quantity selector, dynamic total, and Add to Cart action.
- **Cart:** Restaurant summary, item rows, quantity steppers, delivery address
  row, a required delivery phone number field with a local-format hint, fee
  breakdown, total, and checkout action.
- **Tracking:** Latest order with a status badge, target ready time, kitchen
  progress timeline, order summary, and an explicit notice that courier pickup
  and live tracking are not connected yet. Restores the saved order on launch,
  refreshes every 10 seconds while open, shows the rejection reason with a
  Browse restaurants action when a kitchen rejects the order, offers a confirmed
  Cancel order action while the order is `placed` or `accepted`, and ends with
  "Picked up from the restaurant" when staff hand it over.
- **Profile / account:** Signed out, it is the customer sign-in or create-account
  card plus the Restaurant portal entry; the account rows are hidden so nothing
  looks tappable without an effect. The card validates the email and password
  before submitting, has a show/hide password control, a password confirmation
  on sign-up, a Forgot password flow, and a Resend confirmation email action
  when the account is not confirmed yet. Signed in, it shows the customer
  identity, recent orders, saved addresses, the account menu, and Sign Out.
  Payment Methods, Notifications, Help & Support, and About QuickEats are
  labelled "Coming soon" and are not pressable, so no row pretends to work.
- **Reset password:** Route opened by the emailed recovery link. It adopts the
  session from the link, asks for a new password and confirmation, reports an
  expired or missing link clearly, and leaves the customer signed in.
- **Restaurant portal:** Staff sign-in or account creation, invite-code claim,
  live queue with elapsed timers, new-order badge, pause and sound settings,
  accept/reject/preparing/ready actions, a Handed over action that completes the
  order, and an order detail screen with items,
  options, notes, drop-off, totals, and progress.

## 7. Data and integration boundaries

The menu catalog and the order pipeline are implemented for development through
Supabase. The following areas remain prototype-only or unimplemented:

- Customer account recovery flows.
- Menu browsing is backed by Supabase when configured. Restaurant discovery,
  availability flags, and category/item data are read from Postgres through RLS
  policies. The local `foodCatalog.ts` remains the offline/fallback sample.
- Order placement is real: `place_order` validates items, options, availability,
  restaurant pause state, and recomputes subtotal, delivery fee, and total in
  Postgres. It also enforces the restaurant's `max_active_orders` ceiling.
  Clients cannot write orders or order items directly.
- Staff authentication is implemented with Supabase Auth email/password accounts
  plus restaurant invite codes. Customer accounts use the same Supabase Auth
  service, and signed-in customer orders are linked through `orders.customer_id`.
  Profile displays region-filtered customer order history, including an order
  claimed from this device after a guest checkout. A guest reopens their own
  order only through the private tracking token saved on that device.
- Order status changes are real and audited. Only restaurant members can move an
  order, and only through the legal `placed → accepted → preparing → ready →
  completed` transitions. Rejections require a reason. Customers can set
  `cancelled` themselves while the order is `placed` or `accepted`, through an
  order id (signed in) or the tracking token (guest).
- Customer accounts are real: Supabase email/password sign-up, sign-in, session
  persistence, sign-out, and a recovery link that ends on `/reset-password`.
  Password reset needs the app's own URLs added to the Supabase redirect
  allow-list before the emailed link can come back into the app; until then the
  request is sent but the link lands wherever the dashboard Site URL points.
- Delivery phone numbers are collected at checkout in local format, normalised to
  E.164, enforced by the database, and shown to the kitchen with a tap-to-call
  action.
- Stale unaccepted orders expire automatically: a `pg_cron` job runs every
  minute, and the queue refresh triggers the same expiry scoped to the staff
  member's restaurants.
- No payment authorization or capture; orders are cash-on-delivery and stay
  `payment_status = pending`.
- No courier assignment, live location, or live customer tracking.
- Push notifications are built, including the app-icon badge and kitchen
  re-alerts. Remote delivery needs a development build (Expo Go on Android cannot
  receive remote push), an EAS project id, and the Vault key plus cron schedule
  for the deployed `push-worker`. Without those the app still works: token
  registration reports `unavailable` and in-app alerts continue. Tapping a push
  opens `/merchant/order/<id>` for staff or `/orders` for the customer. The OS
  permission prompt appears when a customer places an order and when staff open
  the kitchen queue; there is no notification-preferences screen yet, so the
  Profile "Notifications" row stays "Coming soon".
- Communication is one-way today: the restaurant can call the customer, but the
  app has no restaurant contact number, so customers cannot call the restaurant,
  and no courier exists to call either side. The stored E.164 number is ready for
  that handover when courier assignment is built. A customer → restaurant call
  action is deliberately deferred until verified restaurant lines are available;
  do not seed placeholder numbers that a customer could dial.
- The merchant surface has no catalog editing, opening-hours editor, printer/KDS
  integration, or invite-management UI; those remain dashboard/migration work.
- No live order subscription. Tracking is one device, one order, refreshed by
  polling every 10 seconds; the tracking token is a receipt, not a login. Account
  history is loaded on Profile, region-filtered, and capped at the newest 50
  orders per region rather than paginated.
- Server-side search, pagination, and menu caching beyond the in-memory snapshot.
- Cart totals on the Cart screen are a client-side preview only; the authoritative
  total is returned by `place_order`.
- Durable cart, profile, and favorite data.

### Order data model

| Table | Purpose |
| --- | --- |
| `orders` | Current status, money in integer ngwee, customer/drop-off snapshot, idempotency key, private tracking token, kitchen timestamps. |
| `order_items` | Immutable item/option snapshot with per-line totals. |
| `order_status_events` | Append-only audit trail (`from_status`, `to_status`, actor, note). |
| `notification_outbox` | Queued notification jobs drained by the `push-worker` Edge Function. |
| `push_tokens` | Expo push tokens owned by an account or one unfinished guest order; written only through the register functions. |
| `restaurant_settings` | Pause state, auto-accept, deadlines, prep time, active-order capacity, alert settings, delivery fee. |
| `restaurant_members` | Links Supabase Auth users to restaurants with a role. |
| `restaurant_staff_invites` | Development invite codes; not readable by client roles. |
| `customer_addresses` | Private, region-scoped saved addresses owned by an authenticated customer. |

`place_order` and `advance_order_status` are `SECURITY DEFINER` functions with
`EXECUTE` grants only where needed (`place_order` for `anon` and `authenticated`,
status changes for `authenticated`). `cancel_order`, `claim_order`, and the
address functions are authenticated-only; `cancel_order_by_token` and
`track_order` accept the private token for guests. Every other order table is
select-only under RLS for the order's customer or the restaurant's staff.

Treat all displayed customer, courier, delivery, review, and ETA values as
sample content, not production data. The seeded menu itself is development
content, not a verified live restaurant catalog.

## 8. Local development commands

From Windows Command Prompt:

```cmd
cd /d "D:\Program Files\VIBE_Projects\App&Web_Projects\AppProjects\Easy eats\QuickEats"
npm install
npm run start:tunnel
```

Scan the displayed QR with Expo Go on Android. Use `npm start` for a local
network connection, `npm run web` for web, and `npm run android` when an
emulator/USB Android device and Android tooling are configured.

### Supabase development setup

1. Create a Supabase project and copy its project URL and publishable/anon key.
2. Copy `.env.example` to `.env.local` and fill both `EXPO_PUBLIC_` values.
3. Link the CLI and apply the migration plus seed:

   ```cmd
   node ./node_modules/supabase/dist/supabase.js link --project-ref <project-ref>
   node ./node_modules/supabase/dist/supabase.js db push --remote --include-seed --yes
   ```

   The CLI prompts for the project database password. With the Supabase CLI on
   `PATH`, use `supabase link` and
   `supabase db push --remote --include-seed --yes` instead.
4. For staff accounts, keep Email auth enabled. In development, turn **Confirm
   email** off so a new restaurant account can sign in immediately; the checked-in
   `supabase/config.jsonc` already sets `enable_confirmations = false`, and
   `supabase config push` applies it to the linked project. If you cannot change
   that setting, run `supabase/dev-staff.sql` instead: it creates a confirmed
   development account (`kitchen@quickeats.dev` / `QuickEatsDev1!`).
5. Restart Expo after changing environment variables.
6. Run `npm run verify:orders` (add `-- --staff` for the kitchen flow) to confirm
   the server-side order rules before testing on a device.

### Restaurant portal access

1. Open Profile → **Restaurant portal** and sign in, or use **Create account**,
   with a staff email and password (6+ characters).
2. Enter the restaurant invite code from `supabase/seed.sql`:
   `KFC-DEV-01`, `PIZZA-DEV-01`, `INN-DEV-01`, `DRINKS-DEV-01`, or
   `KITCHEN-DEV-01`.
3. Place a customer order, then watch it appear in the kitchen queue.
4. These codes are development credentials. Rotate or delete
   `restaurant_staff_invites` rows before any real deployment, and add an
   invite-management flow later.

Order auto-expiry is scheduled on the hosted project: the `quickeats-expire-orders`
`pg_cron` job runs `expire_stale_orders()` every minute. The queue refresh also
calls the scoped `expire_my_restaurant_orders()`, so a project without `pg_cron`
still cleans itself when staff open the portal.

`supabase db reset` recreates a local stack and loads `supabase/seed.sql`. The
app uses the local sample menu when the environment variables are blank or when
the live menu request fails. Never put the service-role/secret key in an
`EXPO_PUBLIC_` variable, a source file, or a committed `.env` file.

Quality checks:

```cmd
npm run lint
npm run typecheck
npm exec --yes -- expo-doctor
```

## 10. Related visual specification

See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for color tokens, typography,
spacing, shape, component, and image guidance. Use it when adding or restyling
screens so new work remains visually consistent.
