-- 1. Create the person in Supabase: Authentication > Users > Add user.
-- 2. Run this with their email to let them into the studio.
insert into public.peter_members (user_id)
select id from auth.users where email = 'salesperson@example.com'
on conflict do nothing;
