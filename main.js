// ===========================
// Theme Toggle
// ===========================
const themeToggle = document.getElementById('themeToggle');
const html = document.documentElement;
const savedTheme = localStorage.getItem('theme');
const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

if (savedTheme) {
    html.setAttribute('data-theme', savedTheme);
} else if (systemPrefersDark) {
    html.setAttribute('data-theme', 'dark');
}

themeToggle.addEventListener('click', () => {
    const currentTheme = html.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    if (newTheme === 'light') {
        html.removeAttribute('data-theme');
    } else {
        html.setAttribute('data-theme', newTheme);
    }
    localStorage.setItem('theme', newTheme);
});

// ===========================
// Header Scroll Effect
// ===========================
window.addEventListener('scroll', () => {
    const header = document.querySelector('header');
    if (window.scrollY > 50) {
        header.classList.add('scrolled');
    } else {
        header.classList.remove('scrolled');
    }
});

// ===========================
// Scroll Animations
// ===========================
const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry, index) => {
        if (entry.isIntersecting) {
            setTimeout(() => {
                entry.target.classList.add('animate');
            }, index * 100);
        }
    });
}, { threshold: 0.1 });

document.querySelectorAll('.problem-card, .service-card, .pricing-card, .step, .approach-card, .path-card')
    .forEach(el => observer.observe(el));

// ===========================
// Auto-update Copyright Year
// ===========================
document.getElementById('year').textContent = new Date().getFullYear();

// ===========================
// Analytics — GA4 loads only when a measurement ID is set below (get one from
// analytics.google.com; required for Google Ads conversion import). Until then
// track() is a safe no-op, and Cloudflare Web Analytics (dashboard toggle)
// covers basic traffic.
// ===========================
const ANALYTICS_ID = ''; // e.g. 'G-XXXXXXXXXX'
if (ANALYTICS_ID) {
    const gs = document.createElement('script');
    gs.async = true;
    gs.src = 'https://www.googletagmanager.com/gtag/js?id=' + ANALYTICS_ID;
    document.head.appendChild(gs);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', ANALYTICS_ID);
}
const track = (name, props) => { if (window.gtag) window.gtag('event', name, props || {}); };

// ===========================
// Attribution — first-touch UTMs + referrer, kept for the session so the lead
// form and Calendly links carry them into the CRM (which channel produced this
// lead). First touch wins: a later internal navigation never overwrites it.
// ===========================
const ATTR_KEY = 'km_attr';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
(() => {
    if (sessionStorage.getItem(ATTR_KEY)) return;
    const params = new URLSearchParams(location.search);
    const external = document.referrer && !document.referrer.includes(location.host);
    if (!external && !UTM_KEYS.some((k) => params.get(k))) return;
    const attr = { landing: location.pathname };
    if (external) attr.referrer = document.referrer;
    UTM_KEYS.forEach((k) => { if (params.get(k)) attr[k] = params.get(k); });
    try { sessionStorage.setItem(ATTR_KEY, JSON.stringify(attr)); } catch { /* private mode */ }
})();
const getAttr = () => { try { return JSON.parse(sessionStorage.getItem(ATTR_KEY)) || {}; } catch { return {}; } };
// Partner referral tag (?p=<partner-slug>, from a partner's referral link or a
// workshop QR code). Unlike the UTMs it is not first-touch only: arriving
// through a partner's link later in the visit still credits that partner.
(() => {
    const p = new URLSearchParams(location.search).get('p');
    if (!p || !/^[a-z0-9-]{1,60}$/.test(p)) return;
    try { sessionStorage.setItem(ATTR_KEY, JSON.stringify({ ...getAttr(), p })); } catch { /* private mode */ }
})();

// ===========================
// Calendly links — tag each with its placement + the visitor's UTMs. Calendly
// forwards these into the booking webhook, so booked leads land in the CRM
// already attributed; clicks are also tracked per placement.
// ===========================
document.querySelectorAll('a[href*="calendly.com"], a[href$="/book"], a[href*="/book?"]').forEach((a) => {
    const card = a.closest('.pricing-card');
    const placement =
        (a.classList.contains('header-cta') && 'header') ||
        (a.classList.contains('hero-cta') && 'hero') ||
        (card && 'pricing-' + (card.querySelector('h3')?.textContent || 'card').trim().toLowerCase().replace(/\s+/g, '-')) ||
        (a.closest('section[id]')?.id || 'page');
    const attr = getAttr();
    try {
        const u = new URL(a.href);
        u.searchParams.set('utm_source', attr.utm_source || 'website');
        if (attr.utm_medium) u.searchParams.set('utm_medium', attr.utm_medium);
        if (attr.utm_campaign) u.searchParams.set('utm_campaign', attr.utm_campaign);
        u.searchParams.set('utm_content', placement);
        a.href = u.toString();
    } catch { /* leave the link as-is */ }
    a.addEventListener('click', () => track('calendly_click', { placement }));
});

// ===========================
// Workshop registration → /api/lead (form: "workshop") → CRM as an Event lead,
// credited to the host partner when the visitor came in through its link.
// ===========================
const workshopForm = document.getElementById('workshopForm');
if (workshopForm) {
    const w = new URLSearchParams(location.search).get('w');
    if (w && /^[a-z0-9-]{1,60}$/.test(w)) document.getElementById('wf-workshop').value = w;
    workshopForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const status = document.getElementById('wf-status');
        const btn = document.getElementById('wf-submit');
        const data = Object.fromEntries(new FormData(workshopForm).entries());
        if (!data.name.trim() || !data.email.trim()) {
            status.textContent = 'Add your name and email so we can save your seat.';
            status.className = 'lf-status error';
            return;
        }
        if (data.consent !== 'yes') {
            status.textContent = 'Please check the box so we can contact you about the workshop.';
            status.className = 'lf-status error';
            return;
        }
        btn.disabled = true;
        status.textContent = 'Saving your seat…';
        status.className = 'lf-status';
        try {
            const r = await fetch('/api/lead', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...data, form: 'workshop', attribution: { ...getAttr(), page: location.pathname } }),
            });
            if (r.status === 403) throw new Error('verify');
            if (!r.ok) throw new Error('send failed');
            workshopForm.reset();
            status.textContent = data.consult === 'yes'
                ? "You're registered. We'll reach out about your free checkup too."
                : "You're registered. See you there!";
            status.className = 'lf-status success';
            track('workshop_register', { consult: data.consult === 'yes' });
        } catch (err) {
            status.textContent = err && err.message === 'verify'
                ? "We couldn't verify your browser. Give it a second and try again, or email hello@kaymacktechnologies.com."
                : 'Something went wrong on our end. Try again in a minute, or email hello@kaymacktechnologies.com.';
            status.className = 'lf-status error';
            try { window.turnstile && window.turnstile.reset(); } catch { /* widget absent */ }
        } finally {
            btn.disabled = false;
        }
    });
}

// ===========================
// Workshop request (events.html) → /api/lead (form: "workshop-request") → CRM.
// A group asking us to come teach: lands as an Event lead to follow up on.
// ===========================
const workshopRequestForm = document.getElementById('workshopRequestForm');
if (workshopRequestForm) {
    workshopRequestForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const status = document.getElementById('wr-status');
        const btn = document.getElementById('wr-submit');
        const data = Object.fromEntries(new FormData(workshopRequestForm).entries());
        if (!data.name.trim() || !data.email.trim() || !data.business.trim()) {
            status.textContent = 'Add your name, your group, and an email so we can reach you.';
            status.className = 'lf-status error';
            return;
        }
        btn.disabled = true;
        status.textContent = 'Sending…';
        status.className = 'lf-status';
        try {
            const r = await fetch('/api/lead', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...data, form: 'workshop-request', attribution: { ...getAttr(), page: location.pathname } }),
            });
            if (r.status === 403) throw new Error('verify');
            if (!r.ok) throw new Error('send failed');
            workshopRequestForm.reset();
            status.textContent = "Thank you. We'll be in touch within one business day to talk dates.";
            status.className = 'lf-status success';
            track('workshop_request', {});
        } catch (err) {
            status.textContent = err && err.message === 'verify'
                ? "We couldn't verify your browser. Give it a second and try again, or email hello@kaymacktechnologies.com."
                : 'Something went wrong on our end. Try again in a minute, or email hello@kaymacktechnologies.com.';
            status.className = 'lf-status error';
            try { window.turnstile && window.turnstile.reset(); } catch { /* widget absent */ }
        } finally {
            btn.disabled = false;
        }
    });
}

// ===========================
// Lead form → /api/lead (Pages Function → CRM)
// ===========================
const leadForm = document.getElementById('leadForm');
if (leadForm) {
    leadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const status = document.getElementById('lf-status');
        const btn = document.getElementById('lf-submit');
        const data = Object.fromEntries(new FormData(leadForm).entries());
        if (!data.name.trim() || !data.email.trim()) {
            status.textContent = 'Add your name and email so we can reach you.';
            status.className = 'lf-status error';
            return;
        }
        btn.disabled = true;
        status.textContent = 'Sending…';
        status.className = 'lf-status';
        try {
            const r = await fetch('/api/lead', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...data, attribution: { ...getAttr(), page: location.pathname } }),
            });
            if (r.status === 403) throw new Error('verify');
            if (!r.ok) throw new Error('send failed');
            leadForm.reset();
            status.textContent = "Got it — we'll be in touch within one business day.";
            status.className = 'lf-status success';
            track('lead_form_submit', {});
        } catch (err) {
            status.textContent = err && err.message === 'verify'
                ? "We couldn't verify your browser. Give it a second and send again, or email hello@kaymacktechnologies.com."
                : 'Something went wrong on our end — book a free Tech Check above instead, or try again in a minute.';
            status.className = 'lf-status error';
            // Turnstile tokens are single-use; a failed submit needs a fresh one.
            try { window.turnstile && window.turnstile.reset(); } catch { /* widget absent */ }
        } finally {
            btn.disabled = false;
        }
    });
}
