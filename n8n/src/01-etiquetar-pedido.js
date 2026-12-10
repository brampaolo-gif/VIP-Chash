// ===== Etiqueta el pedido en Shopify según el resultado del envío =====
// Etiquetas: wa-pendiente (esperando respuesta), wa-telefono-invalido, wa-error-envio, zona-lima / zona-provincia
const prep = $('Verificar y armar mensaje').first().json;
const sent = $input.first().json;

let tags = prep.tags;
let status = prep.sendable ? 'enviado' : 'telefono_invalido';
if (prep.sendable && (sent.error || !sent.key)) {
  tags = ['wa-error-envio', `zona-${prep.zona}`];
  status = 'error_envio';
}
if (prep.orderGid) await updateTags(this, prep.orderGid, tags, []);
return [{ json: { order: prep.orderName, phone: prep.phone, status, tags, evolution: sent } }];
