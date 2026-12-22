-- Rows as an installation that predates 0004 has them. Runs straight after
-- migration 0003, so every later migration is applied on top of real data
-- instead of an empty schema. 05_upgrade_test.sql checks what became of it.
--
-- The awkward cases are the point: a double booking that was possible at the
-- time, a repriced service, and appointments that have already finished.

insert into auth.users (id, email) values
  ('90000000-0000-4000-8000-0000000000a1', 'owner@legacy.example');

insert into businesses (id, name) values
  ('90000000-0000-4000-8000-0000000000b1', 'Legacy Salon');

insert into profiles (id, business_id, full_name) values
  ('90000000-0000-4000-8000-0000000000a1',
   '90000000-0000-4000-8000-0000000000b1', 'Legacy Owner');

insert into customers (id, business_id, name, email) values
  ('90000000-0000-4000-8000-0000000000c1',
   '90000000-0000-4000-8000-0000000000b1', 'Lena Legacy', 'lena@example.com');

insert into staff (id, business_id, name, role) values
  ('90000000-0000-4000-8000-0000000000d1',
   '90000000-0000-4000-8000-0000000000b1', 'First Stylist', 'stylist'),
  ('90000000-0000-4000-8000-0000000000d2',
   '90000000-0000-4000-8000-0000000000b1', 'Second Stylist', 'stylist');

insert into services (id, business_id, name, category, duration_min, price_cents) values
  ('90000000-0000-4000-8000-0000000000e1',
   '90000000-0000-4000-8000-0000000000b1', 'Cut', 'hair', 60, 7000),
  ('90000000-0000-4000-8000-0000000000e2',
   '90000000-0000-4000-8000-0000000000b1', 'Fringe trim', 'hair', 15, 1500);

insert into appointments
  (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
values
  -- Two open appointments for the same person at the same time.
  ('90000000-0000-4000-8000-0000000000f1', '90000000-0000-4000-8000-0000000000b1',
   '90000000-0000-4000-8000-0000000000c1', '90000000-0000-4000-8000-0000000000d1',
   '90000000-0000-4000-8000-0000000000e1', '2026-02-03 17:00+00', '2026-02-03 18:00+00', 'confirmed'),
  ('90000000-0000-4000-8000-0000000000f2', '90000000-0000-4000-8000-0000000000b1',
   '90000000-0000-4000-8000-0000000000c1', '90000000-0000-4000-8000-0000000000d1',
   '90000000-0000-4000-8000-0000000000e2', '2026-02-03 17:30+00', '2026-02-03 17:45+00', 'pending'),
  -- Back to back, which is not a conflict.
  ('90000000-0000-4000-8000-0000000000f3', '90000000-0000-4000-8000-0000000000b1',
   '90000000-0000-4000-8000-0000000000c1', '90000000-0000-4000-8000-0000000000d1',
   '90000000-0000-4000-8000-0000000000e1', '2026-02-03 18:00+00', '2026-02-03 19:00+00', 'confirmed'),
  -- Same time as f1 but already cancelled, so it held nothing.
  ('90000000-0000-4000-8000-0000000000f4', '90000000-0000-4000-8000-0000000000b1',
   '90000000-0000-4000-8000-0000000000c1', '90000000-0000-4000-8000-0000000000d1',
   '90000000-0000-4000-8000-0000000000e1', '2026-02-03 17:00+00', '2026-02-03 18:00+00', 'cancelled'),
  -- Finished work, whose price must survive the next price change.
  ('90000000-0000-4000-8000-0000000000f5', '90000000-0000-4000-8000-0000000000b1',
   '90000000-0000-4000-8000-0000000000c1', '90000000-0000-4000-8000-0000000000d2',
   '90000000-0000-4000-8000-0000000000e1', '2026-01-06 17:00+00', '2026-01-06 18:00+00', 'completed');
