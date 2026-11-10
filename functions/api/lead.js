// Proxies the lead form to the CRM's public intake endpoint. Runs server-side on
// Cloudflare Pages so the shared secret (INTAKE_TOKEN_FORM, a Pages secret) never
// reaches the browser. Bots that fill the hidden honeypot field get a fake success
// and are dropped.
const CRM_INTAKE = "https://sales.kaymacktechnologies.com/api/intake";

export async function onRequestPost({ request, env }) {
    let b;
    try { b = await request.json(); } catch { b = {}; }
    if (b.website) return json({ ok: true }); // honeypot

    // Turnstile: the browser widget puts a single-use token in the form; we
    // confirm it with Cloudflare before anything reaches the CRM. No secret
    // configured = check skipped, so the form can never break on deploy order.
    if (env.TURNSTILE_SECRET) {
        const tsToken = clip(b["cf-turnstile-response"], 2048);
        const ok = await verifyTurnstile(env.TURNSTILE_SECRET, tsToken, request.headers.get("CF-Connecting-IP"));
        if (!ok) return json({ error: "verification_failed" }, 403);
    }

    const name = clip(b.name, 200);
    const business = clip(b.business, 200);
    const email = clip(b.email, 200);
    const phone = clip(b.phone, 50);
    const message = clip(b.message, 1500);
    if (!name && !email) return json({ error: "name_or_email_required" }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400);

    // Attribution captured client-side (main.js): UTMs + referrer. utm_source becomes
    // part of the CRM's lead source; the rest lands in the first note.
    const attr = b.attribution && typeof b.attribution === "object" ? b.attribution : {};
    const utmSource = clip(attr.utm_source, 100);
    const attrLine = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "referrer", "landing", "page"]
        .map((k) => (attr[k] ? `${k}=${clip(attr[k], 200)}` : null))
        .filter(Boolean)
        .join(" · ");

    const r = await fetch(CRM_INTAKE, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "X-Intake-Token": env.INTAKE_TOKEN_FORM,
        },
        body: JSON.stringify({
            company: business || name || email,
            contact: name || null,
            email: email || null,
            phone: phone || null,
            source: utmSource ? `Web form — ${utmSource}` : "Web form",
            notes: [message, attrLine && `Attribution: ${attrLine}`].filter(Boolean).join("\n\n") || null,
        }),
    });
    if (!r.ok) return json({ error: "upstream" }, 502);
    return json({ ok: true });
}

async function verifyTurnstile(secret, token, ip) {
    if (!token) return false;
    try {
        const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ secret, response: token, remoteip: ip || undefined }),
        });
        const d = await r.json();
        return !!d.success;
    } catch {
        // Cloudflare's verifier being unreachable shouldn't eat a real lead;
        // the CRM's own rate limits and AI triage still stand behind this.
        return true;
    }
}

const clip = (v, n) => String(v || "").trim().slice(0, n);
const json = (d, status = 200) =>
    new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
