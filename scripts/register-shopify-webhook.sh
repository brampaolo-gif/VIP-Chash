#!/usr/bin/env bash
# Registra el webhook orders/create de tu app de Shopify apuntando a n8n.
# Requisitos: app del Dev Dashboard instalada en tu tienda, N8N_PUBLIC_URL con HTTPS público.
# Uso: ./scripts/register-shopify-webhook.sh          (registrar)
#      ./scripts/register-shopify-webhook.sh --list   (ver los existentes)
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
BASE="https://${SHOPIFY_SHOP}.myshopify.com"
VER="${SHOPIFY_API_VERSION:-2026-10}"
URL="${N8N_PUBLIC_URL%/}/webhook/shopify/orders-create"

TOKEN=$(curl -sf -X POST "$BASE/admin/oauth/access_token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "grant_type=client_credentials" \
  --data-urlencode "client_id=$SHOPIFY_CLIENT_ID" \
  --data-urlencode "client_secret=$SHOPIFY_CLIENT_SECRET" | python3 -c 'import json,sys;print(json.load(sys.stdin)["access_token"])')

gql() {
  curl -sf -X POST "$BASE/admin/api/$VER/graphql.json" \
    -H "X-Shopify-Access-Token: $TOKEN" -H "Content-Type: application/json" -d "$1"
}

if [ "${1:-}" = "--list" ]; then
  gql '{"query":"{ webhookSubscriptions(first: 50) { nodes { id topic uri } } }"}' | python3 -m json.tool
  exit 0
fi

echo "Registrando orders/create -> $URL"
gql "$(python3 -c 'import json,sys;print(json.dumps({"query":"mutation($u:String!){ webhookSubscriptionCreate(topic: ORDERS_CREATE, webhookSubscription:{uri:$u, format: JSON}){ webhookSubscription{ id uri } userErrors{ field message } } }","variables":{"u":sys.argv[1]}}))' "$URL")" | python3 -m json.tool
echo "Listo. Shopify firmará los webhooks con SHOPIFY_CLIENT_SECRET: pon el mismo valor en SHOPIFY_WEBHOOK_SECRET."
