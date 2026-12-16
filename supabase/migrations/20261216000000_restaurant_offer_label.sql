-- Restaurants can publish one short customer-facing offer line. A null value
-- means there is no active offer, which is the current state for every
-- restaurant: the customer Offers filter is wired to this column so real
-- offers appear as soon as they are added, without inventing promotions in
-- the meantime.
alter table public.restaurants
  add column if not exists offer_label text
  constraint restaurants_offer_label_length
    check (offer_label is null or char_length(offer_label) between 3 and 60);

comment on column public.restaurants.offer_label is
  'Short customer-facing offer text, or null when the restaurant has no active offer.';
