-- Delivery contact numbers are stored in E.164 so the kitchen, the tracking
-- screen, and any future courier integration all read one format. The app
-- normalises local Zimbabwean/Zambian numbers before checkout; this constraint
-- keeps a hand-made request or a future client from storing something unusable.

alter table public.orders
  add constraint orders_customer_phone_e164
  check (customer_phone is null or customer_phone ~ '^\+[1-9][0-9]{7,14}$');
