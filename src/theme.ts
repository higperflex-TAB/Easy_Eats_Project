/**
 * QuickEats design tokens.
 *
 * This is the single source for the shared palette and shape scale. Screens
 * should import these values instead of re-declaring a local `colors` object,
 * so a palette or radius change lands everywhere at once.
 *
 * Radius tiers:
 * - `pill`    full-round controls, badges, hearts
 * - `hero`    image-led carousel / hero surfaces
 * - `card`    white list and section cards
 * - `control` inputs, compact rows, thumbnails
 */
export const colors = {
  red: '#E7192D',
  redChip: '#E61E2A',
  redDark: '#BD001E',
  ink: '#171717',
  muted: '#777477',
  homeSecondary: '#6B686B',
  canvas: '#F4F4F6',
  white: '#FFFFFF',
  line: '#E5E2E1',
  paleRed: '#FFEDEB',
  amber: '#F59E0B',
  amberSoft: '#FEF3C7',
  /** Contrast-safe amber for numeric rating text (about 6.3:1 on amberSoft). */
  amberInk: '#92400E',
  imagePlaceholder: '#EAE7E7',
  disabled: '#B7B3B3',
  success: '#1B7F4B',
  successSoft: '#E8F6ED',
  successInk: '#267342',
  successDot: '#268A4A',
  error: '#BA1A1A',
  promoTagText: '#FFDAD7',
  welcomeSubtitle: '#F3F0EF',
  optionRowSelected: '#FFFCFC',
  quantityTrack: '#F0EDED',
  timelineIdle: '#C8C5C5',
  timelineLine: '#DAD7D7',
  scooterRoad: '#EDB8B3',
};

export const radii = {
  pill: 999,
  hero: 20,
  card: 16,
  control: 12,
};
