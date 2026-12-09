-- Optional portfolio dataset. Synthetic names only. Never part of db reset or hosted seed.
begin;

update public.organizations set name = 'Ardıç Kıyısı Bakım Kliniği'
where id = '00000000-0000-4000-8000-00000000d901' and slug = 'demo-pilot-clinic';

update public.user_profiles as profile set display_name = name.label
from (values
  ('00000000-0000-4000-8000-00000000d911'::uuid, 'Ekin Koral'),
  ('00000000-0000-4000-8000-00000000d912'::uuid, 'Aylin Ilgaz'),
  ('00000000-0000-4000-8000-00000000d913'::uuid, 'Deniz Akçıl')
) as name(id, label)
where profile.id = name.id;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000d911', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

update public.clients set full_name = 'Duru Ilgın', phone = '+90 000 000 00 01', phone_normalized = '+900000000001'
where organization_id = '00000000-0000-4000-8000-00000000d901' and id = '00000000-0000-4000-8000-00000000d931';

-- The 000 national prefix makes the placeholder numbers non-dialable.
insert into public.clients (id, organization_id, full_name, phone, phone_normalized, email, responsible_membership_id, created_by_user_id)
select id, '00000000-0000-4000-8000-00000000d901', full_name, phone, replace(phone, ' ', ''), email, member_id, '00000000-0000-4000-8000-00000000d911'
from (values
  ('00000000-0000-4000-8000-00000000fa01'::uuid, 'Mert Yalın', '+90 000 000 00 02', 'portfolyo-mert@example.test', '00000000-0000-4000-8000-00000000d921'::uuid),
  ('00000000-0000-4000-8000-00000000fa02'::uuid, 'Selin Tunçer', '+90 000 000 00 03', 'portfolyo-selin@example.test', '00000000-0000-4000-8000-00000000d922'::uuid),
  ('00000000-0000-4000-8000-00000000fa03'::uuid, 'Toprak Serez', '+90 000 000 00 04', 'portfolyo-toprak@example.test', '00000000-0000-4000-8000-00000000d923'::uuid)
) as people(id, full_name, phone, email, member_id)
on conflict (id) do nothing;

update public.procedures
set name = 'Cilt bakımı sonrası takip', normalized_name = 'cilt bakımı sonrası takip', category = 'Bakım takibi'
where organization_id = '00000000-0000-4000-8000-00000000d901' and id = '00000000-0000-4000-8000-00000000d941';

insert into public.procedures (id, organization_id, name, normalized_name, category, created_by_user_id)
values ('00000000-0000-4000-8000-00000000fa11', '00000000-0000-4000-8000-00000000d901',
  'Bakım kontrol görüşmesi', 'bakım kontrol görüşmesi', 'Kontrol', '00000000-0000-4000-8000-00000000d911')
on conflict (id) do nothing;

update public.care_templates set name = 'İlk hafta bakım planı', normalized_name = 'ilk hafta bakım planı'
where organization_id = '00000000-0000-4000-8000-00000000d901' and id = '00000000-0000-4000-8000-00000000d951';

-- The appointment rows feed the existing calendar and analytics queries.
reset role;
with clinic as (
  select '00000000-0000-4000-8000-00000000d901'::uuid as id,
    (now() at time zone 'Europe/Istanbul')::date as today
), slots as (
  select n, id,
    (array['00000000-0000-4000-8000-00000000d931','00000000-0000-4000-8000-00000000fa01',
      '00000000-0000-4000-8000-00000000fa02','00000000-0000-4000-8000-00000000fa03']::uuid[])[1 + n % 4] as client,
    (array['00000000-0000-4000-8000-00000000d921','00000000-0000-4000-8000-00000000d922',
      '00000000-0000-4000-8000-00000000d923']::uuid[])[1 + (n + n / 12) % 3] as specialist,
    ((today + (case when n >= 60 then n - 59 else -(n % 12) end) + time '08:30')
      + (n / 12 * 75) * interval '1 minute') at time zone 'Europe/Istanbul' as starts
  from clinic cross join generate_series(0, 61) as n
)
insert into public.appointments (id, organization_id, client_id, procedure_id, membership_id, source, kind, status, starts_at, ends_at, time_zone)
select ('00000000-0000-4000-8000-00000000fb' || lpad(to_hex(n), 2, '0'))::uuid,
  id, client, case when n % 4 = 0 then '00000000-0000-4000-8000-00000000fa11'::uuid
    else '00000000-0000-4000-8000-00000000d941'::uuid end,
  specialist, 'clinic', case when n % 4 = 0 then 'follow_up' else 'procedure' end,
  case when n = 61 then 'pending' when starts > now() then 'confirmed'
    else (array['completed','completed','completed','cancelled','no_show'])[1 + n % 5] end,
  starts, starts + interval '20 minutes', 'Europe/Istanbul'
from slots
on conflict (id) do nothing;

-- Previous-period appointments (days 31..50 back) so period comparisons are meaningful.
-- All dates are relative to the clinic's current day: re-running the file never creates stale data.
with clinic as (
  select (now() at time zone 'Europe/Istanbul')::date as today
), prior as (
  select n,
    (array['00000000-0000-4000-8000-00000000d931','00000000-0000-4000-8000-00000000fa01',
      '00000000-0000-4000-8000-00000000fa02','00000000-0000-4000-8000-00000000fa03']::uuid[])[1 + n % 4] as client,
    (array['00000000-0000-4000-8000-00000000d921','00000000-0000-4000-8000-00000000d922',
      '00000000-0000-4000-8000-00000000d923']::uuid[])[1 + (n + n / 7) % 3] as specialist,
    ((today - (31 + n % 20) + time '09:00') + ((n / 20) * 90 + (n % 5) * 15) * interval '1 minute')
      at time zone 'Europe/Istanbul' as starts
  from clinic cross join generate_series(0, 39) as n
)
insert into public.appointments (id, organization_id, client_id, procedure_id, membership_id, source, kind, status, starts_at, ends_at, time_zone)
select ('00000000-0000-4000-8000-00000000fd' || lpad(to_hex(n), 2, '0'))::uuid,
  '00000000-0000-4000-8000-00000000d901', client,
  case when n % 3 = 0 then '00000000-0000-4000-8000-00000000fa11'::uuid else '00000000-0000-4000-8000-00000000d941'::uuid end,
  specialist, case when n % 3 = 1 then 'online_demo' else 'clinic' end, case when n % 3 = 0 then 'follow_up' else 'procedure' end,
  (array['completed','completed','completed','completed','cancelled','no_show'])[1 + n % 6],
  starts, starts + interval '20 minutes', 'Europe/Istanbul'
from prior
on conflict (id) do nothing;

-- Three additional synthetic care plans with a few past days so task, check-in, alert and photo metrics have content.
select set_config('app.creating_care_plan_snapshot', 'on', true);

insert into public.care_plans (id, organization_id, client_id, procedure_id, care_template_id, template_version_id,
  responsible_membership_id, status, start_date, end_date, control_date, created_by_user_id)
select ('00000000-0000-4000-8000-00000000fc0' || k)::uuid, '00000000-0000-4000-8000-00000000d901', client,
  '00000000-0000-4000-8000-00000000d941', '00000000-0000-4000-8000-00000000d951', '00000000-0000-4000-8000-00000000d961',
  member_id, 'active', public.portal_today() - 5, public.portal_today() + 1, public.portal_today() + 8,
  '00000000-0000-4000-8000-00000000d911'
from (values
  (1, '00000000-0000-4000-8000-00000000fa01'::uuid, '00000000-0000-4000-8000-00000000d921'::uuid),
  (2, '00000000-0000-4000-8000-00000000fa02'::uuid, '00000000-0000-4000-8000-00000000d922'::uuid),
  (3, '00000000-0000-4000-8000-00000000fa03'::uuid, '00000000-0000-4000-8000-00000000d923'::uuid)
) as plans(k, client, member_id)
on conflict (id) do nothing;

insert into public.care_plan_days (id, organization_id, care_plan_id, source_template_day_id, day_number, scheduled_date, title, status)
select ('00000000-0000-4000-8000-00000000fc' || k || d)::uuid, '00000000-0000-4000-8000-00000000d901',
  ('00000000-0000-4000-8000-00000000fc0' || k)::uuid, '00000000-0000-4000-8000-00000000d971',
  d + 1, public.portal_today() - (5 - d), 'Takip günü ' || (d + 1), case when d < 5 then 'completed' else 'pending' end
from generate_series(1, 3) as k cross join generate_series(0, 5) as d
on conflict (id) do nothing;

insert into public.care_plan_tasks (id, organization_id, care_plan_day_id, source_template_task_id, title, description, task_type, required, display_order, status, completed_at)
select ('00000000-0000-4000-8000-00000000fe' || k || d)::uuid, '00000000-0000-4000-8000-00000000d901',
  ('00000000-0000-4000-8000-00000000fc' || k || d)::uuid, '00000000-0000-4000-8000-00000000d981',
  'Günlük bakım adımı', 'Kliniğinizin bu gün için belirlediği adımı tamamladığınızda işaretleyin.', 'do', true, 1,
  case when d < 5 and (k + d) % 4 <> 0 then 'completed' else 'pending' end,
  case when d < 5 and (k + d) % 4 <> 0 then now() - ((5 - d) * interval '1 day') else null end
from generate_series(1, 3) as k cross join generate_series(0, 5) as d
on conflict (id) do nothing;

select set_config('app.creating_care_plan_snapshot', 'off', true);
select public.snapshot_care_plan_checkin_configuration(('00000000-0000-4000-8000-00000000fc0' || k)::uuid) from generate_series(1, 3) as k;

insert into public.secure_links (id, organization_id, care_plan_id, token_hash, token_prefix, status, expires_at, created_by_user_id)
select ('00000000-0000-4000-8000-00000000ff0' || k)::uuid, '00000000-0000-4000-8000-00000000d901',
  ('00000000-0000-4000-8000-00000000fc0' || k)::uuid, 'showcase-fixture-hash-only-not-a-token-' || k, 'dem',
  'expired', now() + interval '3 days', '00000000-0000-4000-8000-00000000d911'
from generate_series(1, 3) as k on conflict (id) do nothing;

insert into public.portal_sessions (id, organization_id, secure_link_id, care_plan_id, session_hash, status, expires_at)
select ('00000000-0000-4000-8000-00000000ff1' || k)::uuid, '00000000-0000-4000-8000-00000000d901',
  ('00000000-0000-4000-8000-00000000ff0' || k)::uuid, ('00000000-0000-4000-8000-00000000fc0' || k)::uuid,
  'showcase-fixture-session-hash-only-' || k, 'revoked', now()
from generate_series(1, 3) as k on conflict (id) do nothing;

insert into public.symptom_reports (id, organization_id, care_plan_id, care_plan_day_id, portal_session_id, report_date, status, submitted_at)
select ('00000000-0000-4000-8000-00000000fa' || k || d)::uuid, '00000000-0000-4000-8000-00000000d901',
  ('00000000-0000-4000-8000-00000000fc0' || k)::uuid, ('00000000-0000-4000-8000-00000000fc' || k || d)::uuid,
  ('00000000-0000-4000-8000-00000000ff1' || k)::uuid, public.portal_today() - (5 - d), 'submitted',
  now() - ((5 - d) * interval '1 day')
from generate_series(1, 3) as k cross join generate_series(0, 4) as d
where (k + d) % 3 <> 0
on conflict (id) do nothing;

insert into public.symptom_report_items (id, organization_id, symptom_report_id, care_plan_symptom_option_id, selected, severity)
select ('00000000-0000-4000-8000-00000000fb' || k || d)::uuid, '00000000-0000-4000-8000-00000000d901',
  r.id, cpso.id, (k + d) % 2 = 0, 1 + (k + d) % 3
from generate_series(1, 3) as k cross join generate_series(0, 4) as d
join public.symptom_reports r on r.id = ('00000000-0000-4000-8000-00000000fa' || k || d)::uuid
join public.care_plan_symptom_options cpso on cpso.care_plan_id = r.care_plan_id
  and cpso.source_symptom_option_id = '00000000-0000-4000-8000-00000000d991'
on conflict (id) do nothing;

insert into public.photo_requests (id, organization_id, care_plan_id, care_plan_day_id, label, required, status, created_by_user_id)
select ('00000000-0000-4000-8000-00000000fc' || '9' || k)::uuid, '00000000-0000-4000-8000-00000000d901',
  ('00000000-0000-4000-8000-00000000fc0' || k)::uuid, ('00000000-0000-4000-8000-00000000fc' || k || '2')::uuid,
  'Bakım alanı fotoğrafı', false, 'active',
  '00000000-0000-4000-8000-00000000d911'
from generate_series(1, 3) as k on conflict (id) do nothing;

commit;
