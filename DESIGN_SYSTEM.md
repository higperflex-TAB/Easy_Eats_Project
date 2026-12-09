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
| Small control | 8 px radius |
| Search field / compact surface | 12 px radius |
| Food / restaurant card | 16–20 px radius |
| Large promotional surface | 20–24 px radius |
| CTA, badge, avatar, quantity control | Full pill / circle |

Use white cards on the cool-grey canvas to create hierarchy. Add subtle
shadows sparingly; use `#E5E2E1` hairlines where a shadow is unnecessary.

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

### Restaurant cards

- Lead with a landscape food/restaurant image.
- Follow with restaurant name, cuisine/type, star rating, and delivery estimate.
- Keep rating and delivery time visually distinct and easy to scan.
- Use a warm amber star only for rating.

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
- Use neutral icons/labels for inactive tabs and primary red for the active tab.
- Place a small crimson quantity badge on Cart when items are present.
- Avoid placing this bar over essential primary actions; the cart checkout uses
  its own footer.

## 7. Imagery and content

- Favor bright, appetizing, high-quality food photos with useful crops.
- Keep text legible over photos using a dark scrim or a solid surface.
- Supply meaningful accessibility labels for food images and controls.
- Use warm, direct copy and local context: Lusaka, Zambia; prices such as `K65`;
  delivery windows such as `30–45 min`.
- Do not imply live tracking, verified reviews, restaurant availability, or
  payment success when the displayed content is sample data.

## 8. Motion and interaction

- Button press feedback should feel immediate (roughly 100 ms).
- Route/surface changes should feel smooth and restrained (roughly 200–250 ms).
- Quantity changes should update totals and cart badge immediately.
- Maintain clear selected, pressed, disabled, and loading states as real
  services are introduced.

## 9. Current implementation alignment

Implemented now: crimson/white/grey palette, mobile-first spacing, rounded
cards and pill controls, food-photo banners/cards, K currency labels, restaurant
ratings/ETA, category-filtered food discovery, product-specific detail and
customization screens, dynamic item pricing, special instructions, configured
cart lines, active navigation, and quantity badge.

Not yet implemented: custom Lexend/Radio Canada Big/Fira Code fonts, amber
rating color in all rating labels, complete dark theme, backend-driven data,
real checkout, and live order tracking.
