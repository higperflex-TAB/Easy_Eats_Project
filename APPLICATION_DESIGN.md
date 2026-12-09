# QuickEats — Application Design

## 1. Product overview

QuickEats is a mobile-first food delivery app prototype for customers browsing
restaurants, selecting menu items, reviewing a cart, and following an order.
The initial product context is Lusaka, Zambia, with prices displayed in
Zambian kwacha (`K`).

The current app is a client-side prototype. Restaurant and menu data are
defined in the app, and checkout simulates an order; there is no API,
authentication, payment processor, live courier location, or persistent
database yet.

## 2. Platforms and runtime

- React Native with Expo SDK 58.
- Expo Router provides file-based navigation for Android, iOS, and web.
- Expo Go is the intended quick-start path for QR-based Android testing.
- The project uses TypeScript, React Native Web, and shared native/web screens.
- App metadata and the Expo Router plugin are configured in `app.json`.

## 3. Screen map

| Route | Screen | Main purpose |
| --- | --- | --- |
| `/` | Welcome | Introduce QuickEats and enter the app. |
| `/home` | Home | Browse/search restaurants, categories, and featured food. |
| `/restaurant` | Restaurant menu | View KFC details and add menu items. |
| `/food/[itemId]` | Food details | Review ingredients and configure a specific food item. |
| `/cart` | Cart | Adjust quantities, inspect fees, and simulate checkout. |
| `/orders` | Order tracking | Show a mock delivery status and courier card. |
| `/profile` | Profile | Show account options and return to welcome. |

The home, orders, and profile routes show a shared four-item bottom navigation.
The cart uses a dedicated summary and checkout footer so the checkout action is
not covered by the tab bar. Restaurant detail has a sticky cart action when the
cart contains items.

## 4. Typical customer flow

1. The welcome screen's **Get Started** or **Login** action opens Home. Login
   currently does not authenticate.
2. The customer searches restaurant or food names/categories, or selects a
   food category. Search filters matching restaurants and foods; category chips
   filter the available food cards.
3. Selecting a restaurant card opens the KFC restaurant menu. Selecting a food
   card or KFC menu row opens that product's detail route.
4. On Food Details, customers can inspect ingredients, select required and
   optional product-specific choices, add extras, enter a cooking note, and set
   quantity. The displayed unit/line total updates as priced choices change.
5. **Add to cart** stores the product and its configuration. Identical item
   configurations merge into one line; different options or notes remain
   separate lines.
6. In Cart, quantity controls update configured line totals, subtotal, and the
   delivery fee. The current delivery fee is a flat `K15` whenever the cart is
   non-empty.
7. **Proceed to Checkout** clears the cart and opens the mock tracking screen.
   No address validation or payment is performed.

## 5. Application structure

```text
QuickEats/
├── App.tsx                         # Welcome, home, restaurant, cart, order, profile UI
├── app.json                        # Expo app identity and native/web config
├── package.json                    # Dependencies and Windows-friendly scripts
├── package-lock.json               # Reproducible npm dependency versions
├── tsconfig.json                   # Strict TypeScript configuration
├── eslint.config.js                # Expo ESLint rules
├── assets/                         # Expo app icons and favicon
├── src/
│   ├── app/
│   │   ├── _layout.tsx             # Root Stack and shared provider
│   │   ├── index.tsx               # Welcome route
│   │   ├── home.tsx                # Home route
│   │   ├── restaurant.tsx          # Restaurant route
│   │   ├── food/
│   │   │   └── [itemId].tsx        # Configurable food detail route
│   │   ├── cart.tsx                # Cart route
│   │   ├── orders.tsx              # Order tracking route
│   │   └── profile.tsx             # Profile route
│   ├── components/
│   │   └── FoodDetailsScreen.tsx   # Product detail, options, quantity, instructions
│   ├── context/
│   │   └── QuickEatsContext.tsx    # Configured cart lines and favorite state
│   └── data/
│       └── foodCatalog.ts          # Food descriptions, ingredients, options and prices
├── APPLICATION_DESIGN.md          # This application/architecture document
├── DESIGN_SYSTEM.md                # Reusable visual style guide
└── README.md                       # Setup and Android Expo Go instructions
```

### Navigation

`src/app/_layout.tsx` wraps the Expo Router stack in `QuickEatsProvider` and
disables the default route headers. The existing top-level routes render the
corresponding screen from `App.tsx`. The dynamic `/food/[itemId]` route resolves
a catalog item and renders `FoodDetailsScreen`. Navigation uses Expo Router.

### Shared state

`src/context/QuickEatsContext.tsx` currently owns:

- `cartLines`: configured product snapshots with quantity, unit price, selected
  options, and special instructions. Identical configurations merge; distinct
  configurations stay separate.
- `favorite`: the restaurant favorite toggle, shared across routes.

The product catalog in `src/data/foodCatalog.ts` defines product descriptions,
ingredients, categories, base prices, and customization groups. Choice groups
support single or multiple selection, required/optional state, default
selections, and price adjustments. Cart counts and totals are derived from
configured cart lines. State is in memory only; restarting the app resets the
cart and favorite.

## 6. Main interface components

- **Welcome:** Full-screen food photo with dark scrim, QuickEats wordmark, and
  primary start action.
- **Home:** Location header, greeting, search field, promotional food banner,
  restaurant carousel, category-filtered food cards, and bottom tabs.
- **Restaurant:** Food hero image, back/favorite controls, restaurant identity,
  rating and delivery estimate, customizable menu item cards, and sticky cart.
- **Food Details:** Product photo, name and description, ingredient list,
  product-specific single/multiple choice groups, option price deltas, special
  instructions, quantity selector, dynamic total, and Add to Cart action.
- **Cart:** Restaurant summary, item rows, quantity steppers, delivery address
  placeholder, fee breakdown, total, and checkout action.
- **Tracking:** Mock ETA, delivery progress timeline, status badge, and courier
  contact card.
- **Profile:** Sample customer identity, account menu rows, logout action, and
  bottom tabs.

## 7. Data and integration boundaries

The app is ready for later replacement of sample constants with services, but
the following are not implemented:

- Customer registration, login, and session management.
- Restaurant discovery API, menus, availability, and server-side search.
- Backend-controlled catalog/customization availability and pricing. Current
  Pizza, Burger, Chicken, Drinks, Pasta, and Salad options are local examples.
- Real address selection, geocoding, or delivery-zone validation.
- Server-side price, tax, fee, discount, and order calculations.
- Checkout/payment authorization and order creation.
- Live order status, courier assignment, maps, or push notifications.
- Durable cart/profile data and error/empty/loading states from APIs.

Treat all current displayed customer, courier, delivery, review, and ETA values
as sample content, not production data.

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

Quality checks:

```cmd
npm run lint
npm run typecheck
npm exec --yes -- expo-doctor
```

## 9. Related visual specification

See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for color tokens, typography,
spacing, shape, component, and image guidance. Use it when adding or restyling
screens so new work remains visually consistent.
