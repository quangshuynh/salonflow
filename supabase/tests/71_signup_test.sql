-- Signing up: one account makes one salon, on the clock of the place it is in.

insert into auth.users (id, email) values
  ('71000000-0000-4000-8000-0000000000a5', 'old@signup.example'),
  ('71000000-0000-4000-8000-0000000000a6', 'new@signup.example'),
  ('71000000-0000-4000-8000-0000000000a7', 'odd@signup.example');
set role authenticated;
select test.sign_in('71000000-0000-4000-8000-0000000000a5');
select test.accepts($$select create_business_with_owner(business_name => 'Old', owner_name => 'O')$$,
  'sign-up: an app that says nothing about time zones still works');
select test.eq((select timezone from businesses), 'UTC', 'sign-up: which leaves it to be chosen');
select test.sign_in('71000000-0000-4000-8000-0000000000a6');
select test.accepts($$select create_business_with_owner('New', 'N', 'America/Denver')$$,
  'sign-up: takes the zone the salon is in');
select test.eq((select timezone from businesses), 'America/Denver', 'sign-up: and runs on its clock from the start');
select test.eq((select plan from subscriptions), 'preview', 'sign-up: with a plan like everybody''s');
select test.raises($$select create_business_with_owner('Second', 'N', 'America/Denver')$$, 'P0001',
  'sign-up: one salon per account');
select test.sign_in('71000000-0000-4000-8000-0000000000a7');
select test.accepts($$select create_business_with_owner('Odd', 'O', 'Mars/Olympus_Mons')$$,
  'sign-up: is not refused over a zone nobody here has heard of');
select test.eq((select timezone from businesses), 'UTC', 'sign-up: that one is left to be chosen');
set role anon;
select test.sign_out();
select test.raises($$select create_business_with_owner('Nope', 'N', 'UTC')$$, '42501',
  'sign-up: takes an account');
reset role;
