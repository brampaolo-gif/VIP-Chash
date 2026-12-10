// ===== Mensaje entrante de WhatsApp (Evolution API) -> ¿es respuesta a una confirmación? =====
const item = $input.first().json;
const token = (item.query && item.query.token) || '';
if (!$env.EVOLUTION_WEBHOOK_TOKEN || token !== $env.EVOLUTION_WEBHOOK_TOKEN) {
  throw new Error('Webhook de Evolution rechazado: token inválido.');
}
const body = item.body || {};
const event = String(body.event || '').toLowerCase().replace('_', '.');
if (event !== 'messages.upsert') return [];
const data = Array.isArray(body.data) ? body.data[0] : (body.data || {});
const key = data.key || {};
if (key.fromMe) return [];

// WhatsApp puede enviar el chat como @lid; buscamos el JID con número real.  [SUPUESTO: campos de Evolution v2.3]
const jids = [key.remoteJid, key.remoteJidAlt, key.senderPn, key.participantAlt, data.sender].filter(Boolean);
const jid = jids.find((j) => /@s\.whatsapp\.net$/.test(j));
if (!jid) return [];
const phone = jid.split('@')[0].split(':')[0];
if (!/^519\d{8}$/.test(phone)) return [];

const m = data.message || {};
const text = (m.conversation || (m.extendedTextMessage && m.extendedTextMessage.text) ||
  (m.buttonsResponseMessage && m.buttonsResponseMessage.selectedDisplayText) ||
  (m.listResponseMessage && m.listResponseMessage.title) || '').trim();

const norm = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').trim();
const words = norm.split(/\s+/).filter(Boolean);
const short = words.length <= 3 && !/\b(se|que|cuando|donde|como|llega|puedo|tengo|hay|esta)\b/.test(norm);
let intent = 'otro';
if ((short && /^(1|si|sii+|confirmo|confirmar|confirmado|ok|okey|dale|listo|claro|correcto)$/.test(words[0] || '')) || /\bconfirm/.test(norm)) intent = 'confirmar';
if ((short && /^(2|no|cancelar|cancelo|cancela)$/.test(words[0] || '')) || /\bcancel|\banul|ya no (lo |la )?quiero|^no\b.*confirm/.test(norm)) intent = 'cancelar';
if (!text && (m.audioMessage || m.imageMessage || m.stickerMessage)) intent = 'otro';

return [{ json: { phone, pushName: data.pushName || '', text, intent } }];
