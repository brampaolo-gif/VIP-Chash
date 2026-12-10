// ===== Busca el pedido pendiente de ese teléfono y decide respuesta + etiquetas =====
const msg = $input.first().json;
const since = new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString().slice(0, 10);
const data = await shopifyGQL(this, `query($q:String!){
  orders(first: 50, sortKey: CREATED_AT, reverse: true, query: $q) {
    nodes { id name tags displayFinancialStatus
      totalPriceSet { shopMoney { amount currencyCode } }
      phone customer { firstName phone } shippingAddress { firstName phone } billingAddress { phone } }
  }
}`, { q: `tag:wa-pendiente AND created_at:>=${since}` });

const last9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
const target = last9(msg.phone);
const order = (data.orders.nodes || []).find((o) =>
  [o.phone, o.customer && o.customer.phone, o.shippingAddress && o.shippingAddress.phone, o.billingAddress && o.billingAddress.phone]
    .some((p) => p && last9(p) === target));
if (!order) return []; // No hay pedido pendiente: es otra conversación, la atiende un humano.

const cap = (s) => String(s || '').trim().toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
const name = cap(((order.shippingAddress && order.shippingAddress.firstName) || (order.customer && order.customer.firstName) || msg.pushName || '').split(' ')[0]);
const hola = name ? `, ${name}` : '';
const amt = order.totalPriceSet.shopMoney;
const total = (amt.currencyCode === 'PEN' ? 'S/ ' : amt.currencyCode + ' ') + Number(amt.amount).toFixed(2);
const paid = order.displayFinancialStatus === 'PAID';

let reply = null, add = [], remove = [];
if (msg.intent === 'confirmar') {
  add = ['wa-confirmado']; remove = ['wa-pendiente', 'wa-revisar'];
  reply = [
    `¡Listo${hola}! ✅ Tu pedido *${order.name}* quedó *confirmado*.`,
    ``,
    `Ya lo estamos preparando para el envío. El courier te contactará antes de llegar. 🚚`,
    paid ? `Tu pedido ya está pagado, solo recíbelo.` : `Ten a la mano *${total}* para pagar al recibir: efectivo, Yape o Plin.`,
    ``,
    `¡Gracias por confiar en nosotros! 🙌`,
  ].join('\n');
} else if (msg.intent === 'cancelar') {
  add = ['wa-cancelado']; remove = ['wa-pendiente', 'wa-revisar'];
  reply = [
    `Entendido${hola}. Registramos la cancelación de tu pedido *${order.name}* y no se te enviará nada. 👍`,
    ``,
    `Si cambias de opinión o quieres otro producto, escríbenos por aquí cuando gustes. ¡Que tengas un excelente día! 🙏`,
  ].join('\n');
} else if (!order.tags.includes('wa-revisar')) {
  // Primera vez que escribe otra cosa: respuesta amable una sola vez y aviso al equipo.
  add = ['wa-revisar'];
  reply = [
    `¡Gracias por escribirnos${hola}! 😊 Un asesor te responde en breve.`,
    ``,
    `Si solo deseas confirmar tu pedido *${order.name}*, responde *1*. Para cancelarlo, responde *2*.`,
  ].join('\n');
}

return [{ json: { phone: msg.phone, intent: msg.intent, orderGid: order.id, orderName: order.name, reply, add, remove, hasReply: Boolean(reply) } }];
