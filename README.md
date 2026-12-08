# Peter's Demo Studio

Salespeople create a website concept for an auto detailing shop and share a preview link to start a conversation with Peter.
Node server (no npm dependencies), Supabase for sign-in and storage, Render for hosting. GoHighLevel is not required.

## Set up
1. **Supabase:** run `supabase/schema.sql` once in a project. Everything is prefixed `peter_`.
2. **Users:** Authentication > Users > Add user, then run `supabase/add-member.sql` with that email.
3. **GitHub:** push this folder to a repository.
4. **Render:** New > Blueprint, pick the repository, and enter `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
   No secret or service-role key is needed.

Run locally with `node --env-file=.env server.mjs` (see `.env.example`). Run tests with `npm test`.

## Sales walkthrough
1. Sign in, enter the shop's name, service area, verified services and Peter's email, and pick a template.
2. Generate, then open it from Demo history and check the copy.
3. Copy the link and open it on a phone while signed out. The email button should address Peter.
4. Edit a detail and reload the same link.
5. Deactivate to take the link down, reactivate to restore it, or download the HTML.

## Fields
Business name, service area and Peter's email are required. A logo (shrunk in the browser) and a custom accent color are optional. Headline, description and up to ten services are optional.
Services decide which cards show (tint, paint protection, ceramic coating, wraps); others are listed underneath. With no services
entered, all four show. The tint lab and film options show only when tint is offered.

## Templates
`templates/street.html` and `templates/luxe.html` are adapted from the two supplied mockups. Removed so a prospect never sees
unverified claims or blanks: the quote form and demo chat (replaced by an email link to Peter), bracketed rating, warranty,
price and year placeholders, street address and hours, and the FAQ. Sample reviews keep their "Sample review" labels.
Photos load from Unsplash and LeadConnector.

## Differences from the original handoff
- Individual Supabase sign-ins replace the shared `sales` password.
- Demos are stored as field data and rendered on request, so template changes also apply to existing links.

## Security notes
Preview links are unlisted, and anyone with a live link can open it. Signed-out visitors can only call
`peter_preview`, which returns one live demo for an exact random slug. Supabase's advisor may flag that function
and `peter_is_member` as `security definer`; both are intentional. All members can see and edit all demos.

## Add a template
Add `templates/<name>.html` containing `__TITLE__` and `const SHOP=/*SHOP*/null;`, add the name to `DESIGNS` in `render.mjs`,
add an option in `public/index.html`, and allow any new image host in `server.mjs`.
