/* POST /api/chat: the chat assistant in the corner of cadrebench.com (site/assets/js/chat.js).
   The assistant answers from the site's own text (knowledge.mjs, written by tools/knowledge.py) under the rules in
   prompt.mjs. It can show a contact form inside the chat, and the booking calendar once the page has one. Replies
   stream back as one JSON object per line: {t:"d", v:"text"} as it is written, {t:"contact", name, email} or
   {t:"book", name, email} to show the form or the calendar, then {t:"done"} or {t:"error"}.

   Nothing from the conversation is stored here. When a visitor sends the contact form, the page posts it with the
   conversation to the Netlify form "chat-lead", whose submission notification emails the team.

   Reply limits are counted in Netlify Blobs (store "chat-limits"): per connection per hour, and for the whole site per
   day, so a runaway visitor or a script can't run up the Claude bill. The connection's address is only kept as a
   salted hash.

   Environment variables (Netlify > Project configuration > Environment variables, scope Functions):
     ANTHROPIC_API_KEY    Claude API key. Without it the chat says it can't answer and offers the contact form.
     CHAT_MODEL           optional, defaults to claude-opus-5-5
     CHAT_DAILY_LIMIT     optional, replies per day across the site, defaults to 300 */

import crypto from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { getStore } from '@netlify/blobs';
import { instructions } from './prompt.mjs';
import { KNOWLEDGE } from './knowledge.mjs';

const SITE = 'https://cadrebench.com';
const MODEL = process.env.CHAT_MODEL || 'claude-opus-5-5';
const system = calendar => `${instructions(calendar)}\n\nWebsite content, the text of cadrebench.com:\n<website>\n${KNOWLEDGE}\n</website>`;
// a conversation is at most 30 visitor messages; one connection gets 40 replies an hour; the site gets CHAT_DAILY_LIMIT a day
const LIMIT = { turns: 30, perHour: 40, perDay: Number(process.env.CHAT_DAILY_LIMIT) || 300, userChars: 1200, botChars: 4000, entries: 80 };
// the live site, its Netlify addresses (deploy previews too) and a local preview
const ORIGIN = /^https:\/\/((www\.)?cadrebench\.com|([a-z0-9-]+--)?cadrebench\.netlify\.app)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const SORRY = "Sorry, I can't help with that one here. I'm happy to tell you about CadreBench, or I can pass your details to the team.";
const LONG = "We've covered a lot here. The best next step is to talk to the team directly.";
const BUSY = "I've had a lot of questions in the last little while. Please leave your details and the team will get back to you, or email info@cadrebench.com.";

const person = {
  type: 'object',
  properties: {
    name: { type: 'string', description: "The visitor's name, if they gave it in this chat" },
    email: { type: 'string', description: "The visitor's email address, if they gave it in this chat" }
  },
  additionalProperties: false
};
const CONTACT_TOOL = {
  name: 'show_contact_form',
  description: 'Shows a short form inside the chat where the visitor can send their name, email and a note to the CadreBench team, '
    + 'together with this conversation. Use it when the visitor wants the team to contact them. Include name and email only if the visitor typed them in this chat.',
  input_schema: person,
  eager_input_streaming: true
};
const CALENDAR_TOOL = {
  name: 'show_booking_calendar',
  description: "Shows CadreBench's booking calendar inside the chat so the visitor can pick a time for a call with the team. "
    + 'Use it when the visitor wants to book or agrees to a call. Include name and email only if the visitor typed them in this chat.',
  input_schema: person,
  eager_input_streaming: true
};

let client;   // created on first use, so a missing key fails the request rather than the deploy

function clean(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }
function text(v, n) { return String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, n); }
function path(v) { const p = clean(v, 200); return /^\/[\w\-/.%#]*$/.test(p) ? p : ''; }
function email(v) { const e = clean(v, 200); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ''; }

/* The visitor's side of the conversation as the page kept it: [{r:"u"|"a", t, p: page, b: calendar shown,
   c: contact form shown, k: booked, s: details sent}]. Only text, trimmed, so nothing else reaches the model. */
function sanitise(list) {
  return (Array.isArray(list) ? list : []).slice(-LIMIT.entries).filter(m => m && (m.r === 'u' || m.r === 'a')).map(m => {
    const out = { r: m.r, t: text(m.t, m.r === 'u' ? LIMIT.userChars : LIMIT.botChars) };
    if (m.r === 'u' && path(m.p)) out.p = path(m.p);
    ['b', 'c', 'k', 's'].forEach(k => { if (m[k]) out[k] = 1; });
    return out;
  });
}

/* The same conversation as Claude messages. The page a message was sent from goes in front of it when it changes; the
   opening greeting is in the instructions; the form, the calendar, a booking and sent details are noted in the
   assistant's words. */
function toMessages(history) {
  const out = [];
  let page = '';
  const push = (role, content) => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += '\n\n' + content;
    else out.push({ role, content });
  };
  for (const m of history) {
    if (m.r === 'u') {
      if (!m.t) continue;
      const note = m.p && m.p !== page ? `[Reading ${SITE}${m.p}]\n` : '';
      if (m.p) page = m.p;
      push('user', note + m.t);
    } else if (out.length) {
      const parts = [m.t,
        m.b && '(I showed the booking calendar here.)',
        m.c && '(I showed the contact form here.)',
        m.k && '(The visitor booked a call in the calendar.)',
        m.s && '(The visitor sent their details to the team with the contact form.)'];
      const said = parts.filter(Boolean).join('\n\n');
      if (said) push('assistant', said);
    }
  }
  return out;
}

/* ---- reply limits, counted in Netlify Blobs; a counting failure never blocks a visitor ---- */
function ipHash(ip) {
  if (!ip) return '';
  const day = new Date().toISOString().slice(0, 10);
  return crypto.createHash('sha256').update(`${day}|${ip}|${process.env.ANTHROPIC_API_KEY || ''}`).digest('hex').slice(0, 32);
}

async function overLimit(ip) {
  try {
    const store = getStore({ name: 'chat-limits', consistency: 'strong' });
    const now = new Date().toISOString();
    const keys = [`day/${now.slice(0, 10)}`];
    const hash = ipHash(ip);
    if (hash) keys.push(`hour/${now.slice(0, 13)}/${hash}`);
    const counts = await Promise.all(keys.map(k => store.get(k, { type: 'json' }).then(v => Number(v && v.n) || 0)));
    if (counts[0] >= LIMIT.perDay || (counts[1] || 0) >= LIMIT.perHour) return true;
    await Promise.all(keys.map((k, i) => store.setJSON(k, { n: counts[i] + 1 })));
    return false;
  } catch (err) {
    console.error('chat limits', err.message || err);
    return false;
  }
}

function fromSite(req) {
  const origin = req.headers.get('origin') || (String(req.headers.get('referer') || '').match(/^https?:\/\/[^/]+/) || [''])[0];
  return ORIGIN.test(origin);
}

const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export default async (req, context) => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!fromSite(req)) return json({ ok: false }, 403);
  let b;
  try { b = await req.json(); } catch (err) { b = {}; }
  const history = sanitise(b && b.messages);
  const calendar = !!(b && b.cal);
  const messages = toMessages(history);
  if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ ok: false }, 400);
  const turns = history.filter(m => m.r === 'u').length;

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = o => controller.enqueue(enc.encode(JSON.stringify(o) + '\n'));
      const end = () => { send({ t: 'done' }); controller.close(); };

      if (turns > LIMIT.turns) { send({ t: 'd', v: LONG }); send(calendar ? { t: 'book' } : { t: 'contact' }); return end(); }
      if (await overLimit(context && context.ip)) { send({ t: 'd', v: BUSY }); send({ t: 'contact' }); return end(); }
      if (!process.env.ANTHROPIC_API_KEY) {
        console.error('chat: ANTHROPIC_API_KEY is not set');
        send({ t: 'error' }); return controller.close();
      }

      client = client || new Anthropic();
      let reply = '', shown = false;
      try {
        const stream = client.beta.messages.stream({
          model: MODEL,
          max_tokens: 4000,   // replies are a few sentences; thinking counts toward this too
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',   // if a safety check declines a harmless question, another model answers instead
          output_config: { effort: 'low' },
          cache_control: { type: 'ephemeral' },   // the conversation so far, read back on the next message
          system: [{ type: 'text', text: system(calendar), cache_control: { type: 'ephemeral' } }],   // shared by every visitor
          tools: calendar ? [CALENDAR_TOOL, CONTACT_TOOL] : [CONTACT_TOOL],
          messages
        });
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            reply += event.delta.text;
            send({ t: 'd', v: event.delta.text });
          }
        }
        const message = await stream.finalMessage();
        if (message.stop_reason === 'refusal') {
          const v = (reply ? '\n\n' : '') + SORRY;
          reply += v; send({ t: 'd', v });
        } else if (message.stop_reason === 'tool_use') {
          // the tool input streams eagerly, so the API doesn't validate it: keep only a plausible name and email
          const call = message.content.find(c => c.type === 'tool_use' && (c.name === CONTACT_TOOL.name || (calendar && c.name === CALENDAR_TOOL.name)));
          if (call) {
            const input = call.input && typeof call.input === 'object' ? call.input : {};
            send({ t: call.name === CONTACT_TOOL.name ? 'contact' : 'book', name: clean(input.name, 120), email: email(input.email) });
            shown = true;
          }
        }
        if (!reply && !shown) send({ t: 'd', v: SORRY });
        end();
      } catch (err) {
        if (err instanceof Anthropic.RateLimitError) console.error('chat: rate limited', err.message);
        else if (err instanceof Anthropic.APIError) console.error('chat: api', err.status, err.message);
        else console.error('chat', err);
        send({ t: 'error' });
        controller.close();
      }
    }
  });
  return new Response(body, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }
  });
};

export const config = { path: '/api/chat' };
