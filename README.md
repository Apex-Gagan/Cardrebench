# CadreBench website: handover notes

This folder holds the cadrebench.com website: a one-page static site hosted on Netlify, plus a chat assistant that runs as a Netlify function. Written on 30 November 2026.

## Where things stand

- The site is live at https://cadrebench.com on the Netlify project `cadrebench`. It was last deployed on 12 October 2026.
- This folder is one step ahead of the live site. It adds the chat assistant: `site/assets/js/chat.js`, the hidden `chat-lead` form near the end of `site/index.html`, and the function in `netlify/functions/chat/`. Everything else matches what is live.
- The talent pool form does not work live yet. Form detection is switched off on the Netlify project, so submissions never reach Netlify. See "Deploying" below.
- "Book a call" has no booking link yet. Until one is added, the dialog asks people to email info@cadrebench.com instead.
- Email: info@cadrebench.com is a Microsoft 365 mailbox bought through GoDaddy. Its mail records are in the domain's DNS.

## What's in the folder

| Path | What it is |
| --- | --- |
| `site/` | The website itself, and the folder Netlify publishes. `index.html`, `404.html`, `assets/css/site.css`, `assets/js/site.js` (menu, dialogs, booking, form, background effect), `assets/js/chat.js` (chat window), images, `robots.txt`, `sitemap.xml`. |
| `site/_redirects`, `site/_headers` | Netlify redirects (www to the bare domain, old `/leaders` page to `/#community`) and security and cache headers. |
| `netlify/functions/chat/` | The chat assistant's server side. `chat.mjs` handles `/api/chat`, `prompt.mjs` holds the instructions and greeting, `knowledge.mjs` is the site text it answers from (generated, don't edit by hand). |
| `netlify.toml` | Publish folder and function settings. |
| `package.json` | The function's two dependencies (`@anthropic-ai/sdk`, `@netlify/blobs`). The pages themselves need nothing installed. |
| `tools/` | Helper scripts, listed under "Working on it locally". |
| `original/` | A copy of the previous cadrebench.com page and the original logo, kept for reference. |

## Working on it locally

You need Node (any recent version) and Python 3.

- Preview: run `node tools/serve.mjs` from this folder and open http://localhost:4321. Outside cadrebench.com and netlify.app, the talent pool form shows a "Preview only" message instead of sending. The chat assistant needs the Netlify function and an API key, so it won't answer in this preview.
- Before deploying the chat function, run `npm install` once.
- After any change to the wording in `site/index.html`, run `python3 tools/knowledge.py`. It rewrites `netlify/functions/chat/knowledge.mjs` so the assistant answers from the current copy.
- `tools/build_map.py` builds the outlines for the APAC map in the talent pool section from `countries-50m.json`, and writes them to `tools/map.svg.part`. You only need it if the map changes.
- `tools/og.html` is the source of the social sharing image. Screenshot it at 1200 by 630 and save it as `site/assets/img/og.jpg`.
- `tools/preview.py` and `tools/archive/` came from the design rounds and can be ignored.

## Deploying

Deploy with the Netlify CLI from this folder. Don't drag the `site/` folder into Netlify: that skips the chat function.

1. Get access to the Netlify team that owns the `cadrebench` project.
2. `npx netlify-cli login`, then `npx netlify-cli link` and choose `cadrebench`.
3. Switch on form detection: in Netlify, open the project, go to Forms and enable form detection. It has to be on before the deploy, because Netlify finds the forms while it deploys.
4. Add the environment variables for the chat assistant (see below). If you deploy without `ANTHROPIC_API_KEY`, the chat still opens and shows its greeting, but every question gets "Sorry, I can't answer right now" with the info@ address. To deploy the form fix before there's a key, remove the `chat.js` script tag at the end of `site/index.html` for now.
5. `npm install`, then `npx netlify-cli deploy --prod`.
6. On the project's Forms page, check that `talent-pool` and `chat-lead` are listed, then send a test entry through each.
7. Set form notifications to email info@cadrebench.com (Project configuration, Notifications, Emails).

Netlify deploy previews on this team sit behind a Netlify login, so test on the live site after a production deploy.

## Chat assistant

"Ask CadreBench" answers visitors' questions using only the text of the site. When a visitor gives their name and email, the chat sends those and the conversation to the `chat-lead` Netlify form, which emails info@. The function keeps no copy of conversations. It opens on its own 5 seconds into a visit, once per visit, and makes no sound.

Environment variables, set in Netlify under Project configuration, Environment variables:

- `ANTHROPIC_API_KEY`: required. Agree with Tanishq whose Anthropic account it comes from, since that account pays for every reply.
- `CHAT_DAILY_LIMIT`: optional. Replies per day across the whole site, 300 if unset.
- `CHAT_MODEL`: optional. Defaults to `claude-opus-5-5`.

Other limits are set in `chat.mjs`: 30 visitor messages per conversation and 40 replies an hour per visitor. The counts sit in a Netlify Blobs store called `chat-limits`, keyed by a hashed IP address.

The client hasn't approved the chat wording yet: the greeting, the suggested questions, the contact form labels and the thank-you line. The greeting appears in both `prompt.mjs` and `chat.js` and the two must match.

## Booking link

Set `data-booking` on the `<body>` tag in `site/index.html` to the client's Calendly or Cal.com link, then deploy. `site.js` adds the embed settings itself. On a free Calendly plan, the "Powered by Calendly" ribbon shows and Calendly keeps its own blue for buttons.

## Domain, DNS and email

- The domain is registered at GoDaddy and expires on 5 September 2027. It uses GoDaddy's nameservers.
- DNS records in GoDaddy: `A @ 75.2.60.5` (Netlify), `CNAME www cadrebench.netlify.app`, the Microsoft 365 MX, SPF and `MS=` verification records, and GoDaddy's default `_dmarc` record.
- The domain used Cloudflare earlier. If a Cloudflare zone for it still exists, it is no longer in use.
- The old site used hello@cadrebench.com. Adding hello@ as an alias of info@ in GoDaddy's email admin catches mail sent to that address.

## Design decisions to keep

- One page. The separate leaders page was folded into the Community section, and `/leaders` redirects there.
- No photos. The site uses gradients, the moving "silk" background in the hero, and line drawings.
- Font: Schibsted Grotesk for everything. Colours: orange #FF6B45, ink #14161A, pale blue #DCE6F1, on a light background.
- The "Leaders available this month" card in the hero shows made-up example profiles and is labelled "Illustrative profiles". Keep the label unless it shows real people.
- The client's copy is unchanged from the old site, apart from long dashes removed.

## Access you'll need

- Netlify: a seat on the client's team, or the project moved to your team.
- GoDaddy: delegate access, only if you will manage DNS or the domain.
- info@cadrebench.com: only if you need to see form submissions.
- An Anthropic API key for the chat assistant (see above).

## Still to do

1. Turn on form detection, deploy, and test both forms live.
2. Set form notifications to info@cadrebench.com.
3. Add `ANTHROPIC_API_KEY` and test the chat assistant on the live site.
4. Add the client's booking link.
5. Get the client's sign-off on the chat wording and the "Email us to book a call" fallback.
6. Optional: add the hello@ alias.
