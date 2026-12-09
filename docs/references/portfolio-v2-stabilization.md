# Portfolio V2 stabilization

## Visual identity
Palette "Mürdüm & Kayısı": primary `#5b3a78`, strong `#432a5a`, soft `#eee6f4`, background `#f8f5fa`, text `#27172f`, accent `#e8934a` (used sparingly: highlights, upcoming-event rail, KPI emphasis).
Success, warning and danger colours are unchanged. Tokens live in `app/globals.css`; the public site maps its own `--ac-*` variables in `components/public-site/public-site.css`.

## Secure client links
- The clinic UI shows a full URL built from trusted server configuration only (`AFTERCARE_PUBLIC_SITE_URL`, else the loopback `PHASE11_APP_ORIGIN`). Request headers are never used.
- Without a trusted origin the relative path is shown with a hint.
- The link is shown once, with a copy button. Tokens are never logged; the plan page revalidates after create, rotate and revoke so "active link" status follows immediately.

## Templates
`/clinic/templates/new` requires `template.create` (owner, admin). Staff are redirected to `/unauthorized`; the create action also enforces the permission and no longer converts permission redirects into form errors.

## Demo data dates
`supabase/demo/portfolio-showcase.sql` creates everything relative to the clinic's current day. For an already seeded **local** database run:

    npm run demo:refresh-dates            # dry run
    npm run demo:refresh-dates -- --apply # shift demo-clinic dates to today

The script refuses non-local targets and only touches the synthetic demo clinic. Immutable history rows (reports, events) are left unchanged. It never runs against a hosted database.
