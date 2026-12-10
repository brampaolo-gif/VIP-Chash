#!/usr/bin/env bash
# Simula un pedido nuevo de Shopify FIRMADO contra tu n8n, para probar sin hacer una compra real.
# Uso: ./scripts/test-pedido.sh 987654321            (tu propio celular, 9 dígitos)
#      N8N=https://n8n.tudominio.pe ./scripts/test-pedido.sh 987654321
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
PHONE="${1:?Pasa tu celular de 9 dígitos, ej: 987654321}"
N8N="${N8N:-http://localhost:5678}"
ORDER_ID="${ORDER_ID:-$(date +%s)}"
BODY=$(cat <<JSON
{"id":${ORDER_ID},"admin_graphql_api_id":"gid://shopify/Order/${ORDER_ID}","name":"#TEST-${ORDER_ID: -4}","currency":"PEN","total_price":"129.90","financial_status":"pending","phone":null,
"customer":{"first_name":"PAOLO","phone":null},
"shipping_address":{"first_name":"Paolo","address1":"Av. Larco 123","address2":"Dpto 402","city":"Miraflores","province":"Lima","phone":"${PHONE}"},
"line_items":[{"title":"Producto de prueba","variant_title":"Negro","quantity":1}]}
JSON
)
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$SHOPIFY_WEBHOOK_SECRET" -binary | base64)
curl -sS -X POST "$N8N/webhook/shopify/orders-create" \
  -H "Content-Type: application/json" \
  -H "X-Shopify-Topic: orders/create" \
  -H "X-Shopify-Hmac-Sha256: $SIG" \
  -H "X-Shopify-Webhook-Id: test-${ORDER_ID}" \
  --data-raw "$BODY"
echo; echo "Enviado. Revisa WhatsApp y las ejecuciones en n8n (pedido de prueba: el etiquetado en Shopify fallará porque el pedido no existe)."
