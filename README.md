# VIP-Chash · Confirmación de pedidos COD por WhatsApp

Cada pedido nuevo de Shopify recibe al instante un WhatsApp de confirmación ("pagas al recibir", efectivo/Yape/Plin).
El cliente responde **1** para confirmar o **2** para cancelar, y el pedido queda etiquetado en Shopify
para que despaches en Dropi solo lo confirmado. Menos rechazos en puerta = más margen.

```
Shopify (orders/create) ──HMAC──▶ n8n ──▶ Evolution API ──▶ WhatsApp del cliente
                                   ▲                              │
                                   └──── responde 1 / 2 ◀─────────┘
                                   └──▶ etiquetas en el pedido de Shopify
```

## Qué hay aquí

| Archivo | Para qué |
|---|---|
| `docker-compose.yml` | n8n 3.5.6 + Evolution API v2.3.8 + Postgres 17 + Redis (+ túnel Cloudflare opcional) |
| `.env.example` | Plantilla de configuración. Copia a `.env` (nunca se sube al repo) |
| `n8n/workflows/01-shopify-pedido-whatsapp.json` | Pedido nuevo → verifica firma → WhatsApp → etiqueta |
| `n8n/workflows/02-whatsapp-respuesta-pedido.json` | Respuesta del cliente → confirma/cancela → etiqueta + respuesta |
| `n8n/src/*.js` | Código y textos de los mensajes. Edita aquí y corre `python3 scripts/build-workflows.py` |
| `scripts/setup-evolution.sh` | Crea la instancia de WhatsApp, conecta el webhook y genera el QR |
| `scripts/register-shopify-webhook.sh` | Registra el webhook `orders/create` en tu tienda |
| `scripts/test-pedido.sh` | Envía un pedido de prueba firmado a tu propio celular |

## Etiquetas que verás en Shopify

| Etiqueta | Significa | Acción |
|---|---|---|
| `wa-pendiente` | Mensaje enviado, esperando respuesta | Si pasan 24 h, llama al cliente |
| `wa-confirmado` | Cliente respondió 1 | Despachar en Dropi |
| `wa-cancelado` | Cliente respondió 2 | **Cancelar en Shopify y Dropi** (no se cancela solo) |
| `wa-revisar` | Escribió otra cosa (pregunta, cambio de dirección) | Responder a mano desde WhatsApp |
| `wa-telefono-invalido` | El celular no es un número peruano válido | Llamar / corregir |
| `wa-error-envio` | El número no tiene WhatsApp o falló el envío | Llamar |
| `zona-lima` / `zona-provincia` | Destino del pedido | Filtro para logística |

Tip: en Shopify > Pedidos crea vistas guardadas por etiqueta (`wa-confirmado`, `wa-pendiente`).

## Puesta en marcha (MacBook, ~20 min)

```bash
git clone https://github.com/brampaolo-gif/VIP-Chash.git && cd VIP-Chash
cp .env.example .env
# Genera los secretos y pégalos en .env (POSTGRES_PASSWORD, N8N_ENCRYPTION_KEY, EVOLUTION_API_KEY, EVOLUTION_WEBHOOK_TOKEN):
for i in 1 2 3 4; do openssl rand -hex 32; done
```

### 1. URL pública HTTPS para n8n
Shopify necesita llegar a tu n8n. Opción recomendada, Cloudflare Tunnel (gratis):
1. Cloudflare Zero Trust → Networks → Tunnels → Create tunnel → copia el token a `CLOUDFLARE_TUNNEL_TOKEN`.
2. En "Public hostname" apunta `n8n.tudominio.pe` → `http://n8n:5678`.
3. En `.env`: `N8N_PUBLIC_URL=https://n8n.tudominio.pe/`, `N8N_HOST=n8n.tudominio.pe`.

> Para producción 24/7 conviene un VPS (la Mac dormida = mensajes que no salen). El mismo compose funciona en un VPS Linux.

### 2. App de Shopify (Dev Dashboard)
1. https://dev.shopify.com → Create app → versión con scopes `read_orders`, `write_orders`.
2. Solicita acceso a **datos protegidos de clientes** (nombre, teléfono, dirección); sin esto el webhook llega sin teléfono.
3. Instala la app en tu tienda. Copia Client ID y Client secret a `.env` (`SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`) y pon el mismo secret en `SHOPIFY_WEBHOOK_SECRET`.
4. `SHOPIFY_SHOP` = el subdominio de `xxxx.myshopify.com`.

### 3. Levantar todo
```bash
docker compose --profile tunnel up -d        # sin túnel: docker compose up -d
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=VipChashPedidoWa01
docker compose exec n8n n8n publish:workflow --id=VipChashRespuestaWa02
docker compose restart n8n
```
Abre http://localhost:5678, crea tu usuario dueño y verás los 2 workflows publicados.

### 4. Vincular WhatsApp
```bash
./scripts/setup-evolution.sh
```
Escanea `whatsapp-qr.png` desde **WhatsApp Business** del número de la tienda (Dispositivos vinculados).

### 5. Conectar Shopify y probar
```bash
./scripts/register-shopify-webhook.sh
./scripts/test-pedido.sh 9XXXXXXXX     # tu celular: debe llegarte el mensaje
```
Responde `1` desde tu celular: el bot contesta. (El pedido de prueba no existe en Shopify, así que el etiquetado de esa prueba falla: es normal.)
Luego haz un pedido real de prueba en la tienda con tu número y verifica las etiquetas.

## Mensaje que recibe el cliente

```
¡Hola María! 👋 Gracias por tu compra en *Mi Tienda Perú*.

Te escribimos para confirmar tu pedido *#1001*:
• 1 x Faja Reductora (Negro)

💰 Total: *S/ 129.90*
📍 Entrega en: Av. Larco 123, Miraflores, Lima
🚚 Tiempo de entrega: 24 a 48 horas hábiles.

✅ *Pagas al recibir* en la puerta de tu casa: efectivo, Yape o Plin. Sin adelantos, cero riesgo.

Para coordinar tu envío, respóndenos con un número:
*1* ✅ Confirmo mi pedido
*2* ❌ Deseo cancelarlo

Si algún dato está mal, escríbenos por aquí y lo corregimos al toque. 🙌
```

## Seguridad
- El repo es **público**: solo `.env.example` con valores de ejemplo. `.env` está en `.gitignore`.
- Los webhooks de Shopify se validan con HMAC; los de Evolution con `EVOLUTION_WEBHOOK_TOKEN`.
- Puertos 5678 y 8080 solo escuchan en `127.0.0.1`; lo público pasa por el túnel.

## Supuestos a validar
- **Yape/Plin en puerta**: depende del courier de Dropi para cada zona. Si alguno no acepta, edita el texto en `n8n/src/01-preparar-mensaje.js`.
- **Tiempos de entrega** (`DELIVERY_LIMA`, `DELIVERY_PROVINCIA`): valores típicos, ajústalos a tus datos reales de Dropi.
- **Lima vs provincia**: Lima Metropolitana + Callao = "lima"; Huaral, Cañete, Huacho, Barranca, etc. = "provincia".
- **Números @lid de WhatsApp**: el workflow busca el número real en los campos que envía Evolution v2.3; si un cliente responde y no se procesa, revisa la ejecución en n8n.
- Si un cliente confirma y luego escribe "2", ya no se cancela solo (el pedido dejó de estar pendiente): lo atiende un humano.
- **Riesgo de bloqueo**: Evolution usa WhatsApp Web (no oficial). Mensajes 1 a 1 a compradores reales tienen riesgo bajo, pero no lo uses para envíos masivos.
