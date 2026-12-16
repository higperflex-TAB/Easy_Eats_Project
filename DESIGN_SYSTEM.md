# QuickEats — Visual Design System

Use this guide as the visual reference when building or updating QuickEats
screens. It consolidates the supplied Stitch design system and the styles
currently implemented in the React Native app.

## 1. Brand direction

QuickEats should feel **appetizing, quick, trustworthy, and easy to scan**.
Use rich food photography, a crisp light canvas, near-black text, and confident
crimson actions. Keep the interface friendly and uncluttered; make food,
delivery estimates, and local-currency prices easy to find.

Design for one-handed mobile use first, with a reference viewport around
390 × 844–884 dp. Let content flow on smaller and larger screens rather than
hard-coding the reference width.

## 2. Color palette

| Token | Hex | Use |
| --- | --- | --- |
| Brand red | `#E7192D` | Brand containers, promotional accents, welcome CTA. |
| Primary red | `#BD001E` | High-contrast primary actions and active navigation. |
| Brand black / ink | `#171717` | Headlines, important text, welcome backdrop. |
| Canvas | `#F4F4F6` | Main screen background. |
| White | `#FFFFFF` | Cards, fields, buttons with inverse text, bottom bar. |
| Pale red | `#FFEDEB` | Soft selection, favorite, and logout backgrounds. |
| Muted text | `#777477` | Supporting copy, hints, and secondary labels. |
| Divider | `#E5E2E1` | Hairline borders and separators. |
| Rating amber | `#F59E0B` | Intended restaurant star-rating accent. |
| Error | `#BA1A1A` | Error messaging when introduced. |
| Dark background | `#131313` | Optional future dark theme foundation. |

### Contrast and color behavior

- Use white text on crimson buttons and dark scrims.
- Use `#BD001E` rather than the lighter brand red for small red text/icons.
- Keep amber limited to ratings; do not use it as a general accent.
- Use the light canvas for page backgrounds and white for elevated cards.
- Dark mode is not currently implemented; keep the light theme as the default.

## 3. Typography

### Target font pairing from the supplied design

- **Lexend:** display, headline, restaurant names, and key prices.
- **Radio Canada Big:** body copy, descriptions, labels, and navigation.
- **Fira Code:** order identifiers or tabular technical values, if added.

| Role | Target size / line height | Weight |
| --- | --- | --- |
| Display mobile | 32 / 38 px | 700 |
| Large mobile headline | 24 / 30 px | 700 |
| Medium headline | 20 / 26 px | 700 |
| Large title | 18 / 24 px | 600 |
| Body large | 16 / 24 px | 400 |
| Body medium | 14 / 20 px | 400 |
| Body small | 12 / 16 px | 400 |
| Large label | 15 / 20 px | 600 |
| Medium label | 13 / 18 px | 600 |
| Small label | 11 / 14 px | 600 |

**Implementation note:** the current React Native screens use platform/system
fonts with explicit font sizes and weights. The target font families above are
design guidance and have not yet been bundled or applied as custom fonts.

## 4. Layout and spacing

Use a 4 px base grid, with 8 px and 16 px as the most common spacing units.

| Token | Value | Typical use |
| --- | --- | --- |
| `xs` | 4 px | Icon/text and micro-spacing. |
| `sm` | 8 px | Related controls and compact gaps. |
| `md` | 12 px | Card internals and carousel gutters. |
| `lg` | 16 px | Standard page margin and card padding. |
| `xl` | 24 px | Section spacing and larger insets. |
| Section | 24 px | Separation between major home sections. |
| Page margin | 16 px | Main screen horizontal inset. |

- Keep tap targets comfortable (aim for at least 44 × 44 dp for primary
  interactive controls).
- Use horizontal scroll for restaurant and category carousels.
- Reserve bottom space wherever a fixed navigation bar or sticky checkout bar
  is present so content is not obscured.
- Prefer a single-column mobile layout and clear grouping over dense grids.

## 5. Shape, borders, and elevation

| Element | Recommended shape |
| --- | --- |
| Small control | 12 px radius |
| Compact meal tile image | 16 px radius |
| White list / section card | 16 px radius |
| Image-led card and hero | 20 px radius |
| Large promotional surface | 20 px radius |
| CTA, badge, avatar, quantity control, heart | Full pill / circle |

Use white cards on the cool-grey canvas to create hierarchy, but keep one
hairline token (`#E5E2E1`) and one radius per job. List and feed cards are flat:
border or shadow, not both. Reserve shadows for sticky or floating elements such
as the scrolled Home header. The shared palette and radius scale live in
`src/theme.ts`; screens import them instead of declaring local colour objects.

## 6. Component guidance

### Primary button

- Crimson fill (`#E7192D`), white label, full-pill radius.
- Label should be a clear action: “Get Started”, “Order now”, or
  “Proceed to Checkout”.
- Use a minimum height around 48–52 dp and provide visible pressed feedback.
- Reserve arrows or leading/trailing icons for navigation/forward actions.

### Search

- White surface, 12–14 px radius, fine neutral border.
- Leading search icon and concise hint text.
- Keep text input accessible by a meaningful label.
- Show an explicit clear action when the field contains text.

### Restaurant and food cards

- Lead with a landscape food/restaurant image, then the name and a short
  secondary row. Keep the same flat photo-first card in both Home carousels and
  the Restaurants feed.
- The Restaurants feed is the only restaurant directory. The white `All ›`
  pill beside “Popular Restaurants” scrolls to that feed; `/restaurants`
  redirects to Home. Search and category filters therefore operate on one list
  with one vocabulary, and the same category means the same set of dishes and
  restaurants everywhere.
- Use one rating contract everywhere: an amber star followed by an ink number
  (`★ 4.5`) through `RatingBadge`, with the accessibility label “Rated 4.5 out
  of 5”. Do not render a grey star or amber numeric text on white.
- Draw the favorite heart with `MaterialCommunityIcons` (`heart` /
  `heart-outline`), never with `♥` / `♡` text glyphs. Android resolves those
  characters from a different platform font than iOS, so size, weight, and
  alignment drift between devices.
- Restaurant cards in the Popular Restaurants carousel and Restaurants feed
  sit directly on the canvas: 2:1 image at 20 px radius, a 44 px translucent
  white circle holding the heart icon at the top-right, then a name/rating row
  and a delivery-time / cuisine row. Do not add a white panel, border, or shadow
  to these cards.
- Home shows a short horizontal carousel of featured restaurants, with a wide
  landscape image, overlaid favorite control, name/rating row, and
  delivery-time / cuisine row. Keep cards compact so the carousel previews
  discovery without taking over the page.
- Home’s **FEATURED MEALS** carousel is deliberately more compact than the
  restaurant carousel. Use a row header with only the uppercase section title on
  the left — no action pill. The carousel is a horizontal `FlatList` with a 16 px
  right inset and 12–16 px gaps, so the next tile peeks in. Tiles are about 42%
  of the viewport (clamped to 134–172 px), transparent, borderless, and
  shadowless. Each tile is a square `cover` image at 16 px radius on a soft
  off-white placeholder, followed by an 8 px gap and this strict text
  stack: price (18–20 px, weight 800), meal name (14–15 px, weight 400, max two
  lines), optional portion/weight (13–14 px, muted), then restaurant name
  (14–15 px, weight 600, one line). The whole tile opens meal details; it has no
  heart and no “Customize” label.
- When a category or search is active, the Featured Meals header takes the
  active title, but still carries no action. Clear filters with the removable
  chips in the Restaurants `Filtered by` row (category, search, rating), the
  category pills, or the search field’s own clear control.
- Home’s **Restaurants** feed uses the same flat restaurant card, full width,
  with 22 px gaps. Put the section title, count badge, and the
  `Rating` / `Fastest` / `Offers` control above the cards. `Rating` is the
  default: it sorts by rating and expands a compact “Minimum rating” panel with
  five tappable stars. Tap a star to treat that many stars as the minimum (the
  stars fill up to it); a `Clear` action appears once a threshold is set. The
  active value appears as a removable `Rating 4+` chip in the `Filtered by`
  row. `Fastest` sorts by the ETA lower bound. `Offers` shows
  only restaurants with a published offer label. Only one of the three is active
  at a time, so a hidden rating filter is never left behind. When a real offer
  label exists, show it as a compact white pill at the bottom-left of the card
  image; today no restaurant has one, so the image carries only the favorite
  control and the Offers view explains that no offers are live.
- Sort and filter only on data the app actually has (rating, ETA lower bound,
  offer label); do not imply distance or open-now status.
- Keep the region-wide delivery fee in the cart or on the restaurant screen, not
  repeated on every card. Add it to cards only when fees genuinely vary per
  restaurant.
- Use a small, relevant food icon in each category filter; provide a general
  dining icon when a category has no specific match. Derive filters from
  available data and do not imply distance or open-now status without supporting
  data.

### Menu and cart rows

- Use a square food thumbnail with a softly rounded corner.
- Show item name, short description, and `K` price.
- Make customization and quantity controls obvious and accessible.
- Keep the cart subtotal, delivery fee, and total grouped together.
- Totals must be calculated from the selected quantities; show local currency
  without decimals for whole-kwacha prices.

### Food detail and customization

- Open a dedicated detail screen when a customer selects a food card or menu
  item. Show the food image, name, restaurant/category, short description,
  base price, and ingredient list.
- Define customization choices per product/category rather than showing
  irrelevant controls on every item:
  - Pizza: size, crust, flavor, extra toppings, and sauces.
  - Burgers: size, patty, cheese, sauce, and additional ingredients.
  - Chicken: portion, flavor, spice level, sides, and sauces.
  - Drinks: bottle/cup size and ice/sugar preferences.
  - Pasta: portion, pasta type, sauce, and extra ingredients.
  - Salads: portion, dressing, and additional ingredients.
- Mark required and optional groups clearly. Use single-select radio rows for
  one-of choices and checkboxes for multiple selections.
- Show each priced option's adjustment and update the displayed unit and
  quantity total immediately when a selection changes.
- Include a quantity selector, a special-instructions field, and a prominent
  **Add to Cart** action. Keep the action visible without covering scrollable
  options or input.
- Preserve the selected option labels, price, quantity, and instructions in
  the cart. Merge only identical product configurations.
- Keep ingredients and customization content clearly identified as sample
  catalog information until restaurant data is connected.

### Bottom navigation

- Four destinations: Home, Orders, Cart, Profile.
- Use the same outline icon set and icon size for every destination.
- Use neutral icons/labels for inactive tabs and primary red for the active tab.
- Place a small crimson quantity badge on Cart when items are present.
- Avoid placing this bar over essential primary actions; the cart checkout uses
  its own footer.

### Home header

- Keep the compact rounded header white, with 16 px horizontal padding and
  10–12 px vertical padding.
- Use a two-column row: QuickEats brand and location selector in the left
  stack, hamburger menu in the right column.
- Add the soft drop shadow only after the feed has scrolled.

## 7. Imagery and content

- Favor bright, appetizing, high-quality food photos with useful crops.
- Keep text legible over photos using a dark scrim or a solid surface.
- Supply meaningful accessibility labels for food images and controls.
- Use warm, direct copy and region-aware local context. Zimbabwe uses `$4.50`;
  Zambia uses `K65`. Delivery windows such as `30–45 min` remain readable.
- Do not imply live tracking, verified reviews, restaurant availability, or
  payment success when the displayed content is sample data.

## 8. Motion and interaction

- Button press feedback should feel immediate (roughly 100 ms).
- Route/surface changes should feel smooth and restrained (roughly 200–250 ms).
- Quantity changes should update totals and cart badge immediately.
- Maintain clear selected, pressed, disabled, and loading states as real
  services are introduced.

## 9. Current implementation alignment

Implemented now: crimson/white/grey palette with shared tokens in
`src/theme.ts`, mobile-first spacing, rounded flat cards and pill controls,
food-photo banners/cards, a single rating contract through `RatingBadge`, K
currency labels, restaurant ratings/ETA, one restaurant directory on Home with
per-restaurant favorites, category-filtered food discovery, product-specific
detail and customization screens, dynamic item pricing, special instructions,
configured cart lines, active navigation, quantity badge, Supabase-backed menu
loading with offline fallback, real order placement with server-recomputed
totals, an order tracking screen, and a restaurant portal with staff sign-in,
live kitchen queue, status actions, new-order sound/vibration, and a pause
toggle.

The restaurant portal follows the same palette and shape language, with denser
white cards for fast scanning in a kitchen environment. Status information uses
text pills rather than a second accent colour: pale red for new orders, neutral
for in-progress, and ink for ready.

Not yet implemented: custom Lexend/Radio Canada Big/Fira Code fonts, complete
dark theme, payments, courier assignment, live customer tracking, and merchant
catalog editing. OS-level push notifications and app-icon badges are implemented
and need a development build to test on a device; Expo Go cannot receive them.
