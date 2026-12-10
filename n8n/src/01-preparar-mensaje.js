// ===== Pedido nuevo de Shopify -> verifica firma, arma el WhatsApp de confirmación =====
// Lee configuración de variables de entorno (ver .env.example).
const crypto = require('crypto');

const item = $input.first();
const headers = item.json.headers || {};
const order = item.json.body || {};

// ---------- 1. Verificar firma HMAC de Shopify ----------
async function rawBody() {
  try {
    return await this.helpers.getBinaryDataBuffer(0, 'data');
  } catch (e) {
    const b = item.binary && item.binary.data;
    if (b && b.data) return Buffer.from(b.data, 'base64');
    return null;
  }
}
const secret = $env.SHOPIFY_WEBHOOK_SECRET || '';
const received = headers['x-shopify-hmac-sha256'] || '';
const raw = await rawBody.call(this);
if (!secret || !raw || !received) {
  throw new Error('Webhook rechazado: falta SHOPIFY_WEBHOOK_SECRET, cuerpo o cabecera HMAC.');
}
const expected = crypto.createHmac('sha256', secret).update(raw).digest('base64');
const a = Buffer.from(expected);
const b = Buffer.from(String(received));
if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
  throw new Error('Webhook rechazado: firma HMAC inválida.');
}

// ---------- 2. No procesar dos veces el mismo webhook (Shopify reintenta) ----------
const store = $getWorkflowStaticData('global');
store.seen = store.seen || [];
const dedupeKey = String(order.id || headers['x-shopify-webhook-id'] || '');
if (store.seen.includes(dedupeKey)) return [];
store.seen.push(dedupeKey);
if (store.seen.length > 1000) store.seen = store.seen.slice(-1000);

// ---------- 3. Datos del pedido ----------
const ship = order.shipping_address || {};
const bill = order.billing_address || {};
const cust = order.customer || {};

// Teléfono Perú -> 51 + 9 dígitos (celular empieza con 9)
function normalizePE(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0051')) d = d.slice(2);
  if (d.length === 9 && d.startsWith('9')) d = '51' + d;
  if (d.length === 11 && d.startsWith('519')) return d;
  return null;
}
const phone = [ship.phone, bill.phone, cust.phone, order.phone]
  .map(normalizePE).find(Boolean) || null;

function cap(s) {
  return String(s || '').trim().toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
}
const firstName = cap((ship.first_name || cust.first_name || bill.first_name || '').split(' ')[0]) || 'hola';

const money = (v) => {
  const n = Number(v || 0);
  const cur = order.currency || 'PEN';
  return (cur === 'PEN' ? 'S/ ' : cur + ' ') + n.toFixed(2);
};

const items = (order.line_items || []).slice(0, 6).map((li) => {
  const v = li.variant_title && li.variant_title !== 'Default Title' ? ` (${li.variant_title})` : '';
  return `• ${li.quantity} x ${li.title}${v}`;
});
if ((order.line_items || []).length > 6) items.push('• y más productos…');

// Lima Metropolitana + Callao vs provincia  [SUPUESTO: ajusta la lista si tu courier define otra zona]
const prov = String(ship.province || ship.province_code || '').toLowerCase();
const city = String(ship.city || '').toLowerCase();
const limaProvinciaFuera = ['huaral', 'huacho', 'huaura', 'barranca', 'cañete', 'canete', 'huarochiri', 'huarochirí', 'canta', 'yauyos', 'oyon', 'oyón', 'cajatambo', 'chancay', 'mala', 'paramonga'];
const isLima = /callao/.test(prov) || /callao/.test(city) ||
  (/lima|lim/.test(prov) && !limaProvinciaFuera.some((c) => city.includes(c)));
const zona = isLima ? 'lima' : 'provincia';
const eta = isLima ? ($env.DELIVERY_LIMA || '24 a 48 horas hábiles') : ($env.DELIVERY_PROVINCIA || '2 a 5 días hábiles');

const address = [ship.address1, ship.address2, ship.city, ship.province].filter(Boolean).join(', ');
const store_name = $env.STORE_NAME || 'nuestra tienda';
const paid = order.financial_status === 'paid';
const orderName = order.name || ('#' + (order.order_number || ''));

const pago = paid
  ? '✅ Tu pedido ya está *pagado*. Solo te queda recibirlo.'
  : `✅ *Pagas al recibir* en la puerta de tu casa: efectivo, Yape o Plin. Sin adelantos, cero riesgo.`;

const text = [
  `¡Hola ${firstName}! 👋 Gracias por tu compra en *${store_name}*.`,
  ``,
  `Te escribimos para confirmar tu pedido *${orderName}*:`,
  ...items,
  ``,
  `💰 Total: *${money(order.total_price)}*`,
  address ? `📍 Entrega en: ${address}` : null,
  `🚚 Tiempo de entrega: ${eta}.`,
  ``,
  pago,
  ``,
  `Para coordinar tu envío, respóndenos con un número:`,
  `*1* ✅ Confirmo mi pedido`,
  `*2* ❌ Deseo cancelarlo`,
  ``,
  `Si algún dato está mal, escríbenos por aquí y lo corregimos al toque. 🙌`,
].filter((l) => l !== null).join('\n');

return [{
  json: {
    sendable: Boolean(phone),
    phone,
    text,
    orderGid: order.admin_graphql_api_id || (order.id ? `gid://shopify/Order/${order.id}` : null),
    orderName,
    zona,
    tags: phone ? ['wa-pendiente', `zona-${zona}`] : ['wa-telefono-invalido', `zona-${zona}`],
  },
}];
