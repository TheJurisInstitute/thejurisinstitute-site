import { tierFor, apiBase, accessToken, json } from '../../_lib/paypal.js';
// Captures the PayPal order on the server, confirms it was paid in full for a known product,
// and only then returns that product's download link.
// After a confirmed sale it also adds the buyer to MailerLite (kits: Kit Buyers group;
// paid services: Hired Clients group) for the follow-up emails described at checkout.
const ML_FORMS = { kit: '205508167557187545', service: '205508457157101506' };
function addToMailerLite(kind, order, product) {
  const p = order.payer || {};
  const email = p.email_address;
  if (!email) return Promise.resolve();
  const fd = new FormData();
  fd.append('fields[email]', email);
  const first = (p.name || {}).given_name;
  if (first) fd.append('fields[name]', first);
  fd.append('fields[help_needed]', product);
  fd.append('ml-submit', '1');
  fd.append('anticsrf', 'true');
  return fetch('https://assets.mailerlite.com/jsonp/2808255/forms/' + ML_FORMS[kind] + '/subscribe', { method: 'POST', body: fd }).catch(() => {});
}
export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const { orderID } = await request.json();
    if (!orderID || !/^[A-Z0-9]{10,30}$/.test(orderID)) return json({ error: 'Invalid order' }, 400);
    const token = await accessToken(env);
    const h = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
    let r = await fetch(apiBase(env) + '/v2/checkout/orders/' + orderID + '/capture', { method: 'POST', headers: h });
    let order = await r.json();
    if (!r.ok) {
      // If the order was already captured (for example, the buyer reloaded), look it up instead.
      const g = await fetch(apiBase(env) + '/v2/checkout/orders/' + orderID, { headers: h });
      order = await g.json();
      if (!g.ok) return json({ error: 'Payment could not be confirmed' }, 402);
    }
    const pu = (order.purchase_units || [])[0] || {};
    const cap = ((pu.payments || {}).captures || [])[0] || {};
    const tierKey = pu.reference_id || cap.custom_id || pu.custom_id;
    const t = tierFor(env, tierKey);
    const amount = (cap.amount || pu.amount || {});
    if (order.status !== 'COMPLETED' || cap.status !== 'COMPLETED' || !t ||
        amount.currency_code !== 'USD' || amount.value !== t.price) {
      return json({ error: 'Payment not completed', status: cap.status || order.status || 'UNKNOWN' }, 402);
    }
    if (!t.testOnly && typeof waitUntil === 'function') {
      waitUntil(addToMailerLite(t.service ? 'service' : 'kit', order, t.name));
    }
    if (t.service) {
      return json({ ok: true, product: t.name, service: t.service, url: t.urlVar ? (env[t.urlVar] || null) : null, order: order.id, email: (order.payer || {}).email_address || null });
    }
    const url = env[t.urlVar];
    if (!url) return json({ error: 'Download not configured' }, 500);
    return json({ ok: true, product: t.name, url, email: (order.payer || {}).email_address || null });
  } catch (e) {
    return json({ error: 'Payment could not be confirmed' }, 500);
  }
}
