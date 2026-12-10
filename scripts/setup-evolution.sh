#!/usr/bin/env bash
# Crea la instancia de WhatsApp en Evolution API, la conecta a n8n y genera el QR para vincular tu número.
# Uso: ./scripts/setup-evolution.sh
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
EVO="${EVO:-http://localhost:8080}"
# Dentro de Docker, Evolution llega a n8n por la red interna:
HOOK="http://n8n:5678/webhook/evolution/whatsapp?token=${EVOLUTION_WEBHOOK_TOKEN}"
H=(-H "apikey: ${EVOLUTION_API_KEY}" -H "Content-Type: application/json")

if curl -sf "${H[@]}" "$EVO/instance/connectionState/$EVOLUTION_INSTANCE" >/dev/null; then
  echo "• La instancia '$EVOLUTION_INSTANCE' ya existe."
else
  echo "• Creando instancia '$EVOLUTION_INSTANCE'..."
  curl -sf "${H[@]}" -X POST "$EVO/instance/create" \
    -d "{\"instanceName\":\"$EVOLUTION_INSTANCE\",\"integration\":\"WHATSAPP-BAILEYS\",\"qrcode\":true,\"rejectCall\":true,\"msgCall\":\"Hola 👋 Por ahora no atendemos llamadas por WhatsApp. Escríbenos aquí y te respondemos al toque.\",\"groupsIgnore\":true,\"alwaysOnline\":false,\"readMessages\":false,\"syncFullHistory\":false}" >/dev/null
fi

echo "• Conectando webhook de mensajes entrantes -> n8n..."
curl -sf "${H[@]}" -X POST "$EVO/webhook/set/$EVOLUTION_INSTANCE" \
  -d "{\"webhook\":{\"enabled\":true,\"url\":\"$HOOK\",\"webhookByEvents\":false,\"webhookBase64\":false,\"events\":[\"MESSAGES_UPSERT\"]}}" >/dev/null

STATE=$(curl -sf "${H[@]}" "$EVO/instance/connectionState/$EVOLUTION_INSTANCE" | python3 -c 'import json,sys;print(json.load(sys.stdin)["instance"]["state"])')
if [ "$STATE" = "open" ]; then
  echo "✅ WhatsApp ya está conectado. Listo."
  exit 0
fi

echo "• Generando QR..."
rm -f whatsapp-qr.png
for i in 1 2 3 4 5 6; do
  curl -sf "${H[@]}" "$EVO/instance/connect/$EVOLUTION_INSTANCE" | python3 -c '
import json,sys,base64
d=json.load(sys.stdin); b=d.get("base64") or ""
if b.startswith("data:image"):
    open("whatsapp-qr.png","wb").write(base64.b64decode(b.split(",",1)[1]))
' || true
  [ -f whatsapp-qr.png ] && break
  sleep 3
done
if [ -f whatsapp-qr.png ]; then
  echo "✅ QR guardado en whatsapp-qr.png"; open whatsapp-qr.png 2>/dev/null || true
else
  echo "⚠️  Aún no hay QR. Revisa: docker compose logs evolution-api   o usa el panel $EVO/manager"
fi
echo "En tu celular: WhatsApp Business > Dispositivos vinculados > Vincular dispositivo > escanea el QR."
echo "También puedes usar el panel: $EVO/manager  (API key = EVOLUTION_API_KEY)"
