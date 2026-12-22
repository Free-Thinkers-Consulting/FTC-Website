/* ============================================================
   WEBSITE LEAD CHECKER  (/api/lead)
   The contact, get-started, get-your-pdf and scorecard forms post here.
   1. Hidden bot trap filled in  -> pretend success, send nothing.
   2. Ask Google whether the "I'm not a robot" box was really ticked.
   3. Pass the lead to Salesforce Web-to-Lead with the same fields as
      before, plus a private key only this function knows.

   Salesforce's "Web Lead Spam Check" flow marks any Web / Org Health
   Scorecard lead WITHOUT that key as Spam. So if Google is down or a key
   is missing here, the lead is still sent (without the key) and waits in
   the Spam pile instead of being lost.

   Do not turn "Require reCAPTCHA Verification" back on in Salesforce:
   it silently drops every AppExchange lead.

   Netlify environment variables (secret, set by Olivia):
     RECAPTCHA_SECRET_KEY   Google reCAPTCHA site "ftc website"
     WEBSITE_FORM_KEY       must equal Salesforce custom label Website_Form_Key
   ============================================================ */
const ORG_ID = "00Da500000I9TVx";
const SALESFORCE_URL = `https://webto.salesforce.com/servlet/servlet.WebToLead?encoding=UTF-8&orgId=${ORG_ID}`;
const GOOGLE_URL = "https://www.google.com/recaptcha/api/siteverify";
const KEY_FIELD = "Website_Check__c";
const TRAP_FIELD = "hp_confirm_email"; // must match js/lead-form-guard.js
const SITE = "https://freethinkersconsulting.com";
const THANK_YOU_PAGES = ["/thank-you/", "/thank-you-4/"];
const LEAD_SOURCES = ["Web", "Org Health Scorecard"];
const LEAD_FIELDS = [
  "first_name", "last_name", "email", "company", "description",
  "Looking_For_Details__c", "Product_of_Interest__c", "Sequence__c",
  "assign_using_active_assignment_rule",
];
const MAX_BYTES = 64 * 1024;

export const config = { path: "/api/lead" };

export default async function handler(req) {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  const wantsJson = (req.headers.get("accept") || "").includes("application/json");

  let form;
  try {
    const body = await req.text();
    if (body.length > MAX_BYTES) return problem(wantsJson, 413, "That message is too long.");
    form = new URLSearchParams(body);
  } catch {
    return problem(wantsJson, 400, "We couldn’t read the form.");
  }

  const thanks = thankYouPage(form.get("retURL"));
  if (form.get(TRAP_FIELD)) return success(wantsJson, thanks);
  if (!form.get("last_name") || !form.get("email")) return problem(wantsJson, 400, "Please fill in your name and email.");

  const human = await checkRobotBox(form.get("g-recaptcha-response"));
  if (human === "no") return problem(wantsJson, 400, "The “I’m not a robot” check didn’t go through. Please go back, tick the box again, and resend.");

  const lead = new URLSearchParams({ oid: ORG_ID, retURL: SITE + thanks });
  const source = form.get("lead_source");
  lead.set("lead_source", LEAD_SOURCES.includes(source) ? source : "Web");
  for (const name of LEAD_FIELDS) for (const value of form.getAll(name)) if (value) lead.append(name, value);

  const key = process.env.WEBSITE_FORM_KEY;
  if (!key) console.error("lead: WEBSITE_FORM_KEY is not set, so this lead will land in the Spam pile");
  if (human === "yes" && key) lead.set(KEY_FIELD, key);

  try {
    const res = await fetch(SALESFORCE_URL, { method: "POST", body: lead, redirect: "manual", signal: AbortSignal.timeout(8000) });
    const processed = res.headers.get("is-processed") || "";
    if (res.status >= 400 || processed.startsWith("false")) throw new Error(`Salesforce said ${res.status} ${processed}`);
  } catch (err) {
    console.error("lead: Salesforce did not take the lead:", err.message);
    return problem(wantsJson, 502, "Something went wrong on our side and your message wasn’t sent.");
  }
  return success(wantsJson, thanks);
}

// "yes" = Google confirmed, "no" = Google said no, "unknown" = could not ask Google.
async function checkRobotBox(token) {
  if (!token) return "no";
  const secret = process.env.RECAPTCHA_SECRET_KEY;
  if (!secret) {
    console.error("lead: RECAPTCHA_SECRET_KEY is not set, so this lead will land in the Spam pile");
    return "unknown";
  }
  try {
    const res = await fetch(GOOGLE_URL, { method: "POST", body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(5000) });
    const result = await res.json();
    if (result.success) return "yes";
    const codes = result["error-codes"] || [];
    if (codes.some((c) => c.includes("input-secret"))) {
      console.error("lead: Google rejected RECAPTCHA_SECRET_KEY:", codes.join(", "));
      return "unknown";
    }
    return "no";
  } catch (err) {
    console.error("lead: could not reach Google:", err.message);
    return "unknown";
  }
}

// Only our own thank-you pages, so the form can't be used to send people elsewhere.
function thankYouPage(retURL) {
  try {
    const { pathname } = new URL(retURL, SITE);
    return THANK_YOU_PAGES.includes(pathname) ? pathname : THANK_YOU_PAGES[0];
  } catch {
    return THANK_YOU_PAGES[0];
  }
}

function success(wantsJson, page) {
  if (wantsJson) return Response.json({ ok: true });
  return new Response(null, { status: 303, headers: { Location: page, "Cache-Control": "no-store" } });
}

function problem(wantsJson, status, message) {
  if (wantsJson) return Response.json({ ok: false, message }, { status });
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Message not sent | Free Thinkers Consulting</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0d;color:#f5f5f5;font:18px/1.6 system-ui,sans-serif}main{max-width:34rem;padding:2rem}a{color:inherit}</style></head><body><main><h1>Your message wasn’t sent</h1><p>${message}</p><p><a href="javascript:history.back()">Go back to the form</a>, or email us at <a href="mailto:hey@freethinkersconsulting.com">hey@freethinkersconsulting.com</a>.</p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
