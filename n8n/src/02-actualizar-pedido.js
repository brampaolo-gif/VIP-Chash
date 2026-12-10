// ===== Actualiza etiquetas del pedido en Shopify =====
const d = $('Buscar pedido pendiente').first().json;
if (d.add.length || d.remove.length) await updateTags(this, d.orderGid, d.add, d.remove);
return [{ json: { order: d.orderName, intent: d.intent, added: d.add, removed: d.remove } }];
