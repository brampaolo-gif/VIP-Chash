#!/usr/bin/env python3
"""Genera los workflows n8n (JSON importable) a partir del código en n8n/src/.
Edita los .js y vuelve a correr:  python3 scripts/build-workflows.py
"""
import json, pathlib, uuid

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "n8n" / "src"
OUT = ROOT / "n8n" / "workflows"
NS = uuid.UUID("6f1c2b1e-6a43-4d8e-9a8e-1f3c5b7d9e01")

def uid(name):
    return str(uuid.uuid5(NS, name))

def js(*files):
    return "\n\n".join((SRC / f).read_text() for f in files)

def code(name, src, pos):
    return {"id": uid(name), "name": name, "type": "n8n-nodes-base.code", "typeVersion": 2,
            "position": pos, "parameters": {"mode": "runOnceForAllItems", "jsCode": src}}

def webhook(name, path, pos, raw=False):
    opts = {"rawBody": True} if raw else {}
    return {"id": uid(name), "name": name, "type": "n8n-nodes-base.webhook", "typeVersion": 2,
            "position": pos, "webhookId": uid(name + "-hook"),
            "parameters": {"httpMethod": "POST", "path": path, "responseMode": "onReceived", "options": opts}}

def if_true(name, expr, pos):
    return {"id": uid(name), "name": name, "type": "n8n-nodes-base.if", "typeVersion": 2, "position": pos,
            "parameters": {"conditions": {
                "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
                "conditions": [{"id": uid(name + "-c"), "leftValue": expr, "rightValue": "",
                                "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                "combinator": "and"}, "options": {}}}

def evolution_send(name, number_expr, text_expr, pos):
    return {"id": uid(name), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2,
            "position": pos, "onError": "continueRegularOutput", "retryOnFail": True, "maxTries": 3, "waitBetweenTries": 3000,
            "parameters": {
                "method": "POST",
                "url": "={{ $env.EVOLUTION_URL }}/message/sendText/{{ $env.EVOLUTION_INSTANCE }}",
                "sendHeaders": True,
                "headerParameters": {"parameters": [{"name": "apikey", "value": "={{ $env.EVOLUTION_API_KEY }}"}]},
                "sendBody": True, "specifyBody": "json",
                "jsonBody": "={{ JSON.stringify({ number: %s, text: %s, delay: 1500 }) }}" % (number_expr, text_expr),
                "options": {"timeout": 20000}}}

def conn(*pairs):
    c = {}
    for src, outputs in pairs:
        c[src] = {"main": [[{"node": n, "type": "main", "index": 0} for n in out] for out in outputs]}
    return c

def workflow(wid, name, nodes, connections):
    return {"id": wid, "name": name, "active": False, "nodes": nodes, "connections": connections,
            "settings": {"executionOrder": "v1", "timezone": "America/Lima", "saveDataSuccessExecution": "all",
                         "saveDataErrorExecution": "all"},
            "pinData": {}, "tags": []}

wf1 = workflow("VipChashPedidoWa01", "01 · Shopify pedido nuevo → WhatsApp confirmación", [
    webhook("Shopify: pedido creado", "shopify/orders-create", [0, 0], raw=True),
    code("Verificar y armar mensaje", js("01-preparar-mensaje.js"), [240, 0]),
    if_true("¿Teléfono válido?", "={{ $json.sendable }}", [480, 0]),
    evolution_send("Evolution: enviar WhatsApp", "$json.phone", "$json.text", [720, -100]),
    code("Etiquetar pedido en Shopify", js("shopify-helper.js", "01-etiquetar-pedido.js"), [960, 0]),
], conn(
    ("Shopify: pedido creado", [["Verificar y armar mensaje"]]),
    ("Verificar y armar mensaje", [["¿Teléfono válido?"]]),
    ("¿Teléfono válido?", [["Evolution: enviar WhatsApp"], ["Etiquetar pedido en Shopify"]]),
    ("Evolution: enviar WhatsApp", [["Etiquetar pedido en Shopify"]]),
))

wf2 = workflow("VipChashRespuestaWa02", "02 · WhatsApp respuesta → confirmar / cancelar pedido", [
    webhook("Evolution: mensaje recibido", "evolution/whatsapp", [0, 0]),
    code("Interpretar respuesta", js("02-interpretar-respuesta.js"), [240, 0]),
    code("Buscar pedido pendiente", js("shopify-helper.js", "02-buscar-pedido.js"), [480, 0]),
    if_true("¿Responder?", "={{ $json.hasReply }}", [720, 0]),
    evolution_send("Evolution: responder", "$json.phone", "$json.reply", [960, -100]),
    code("Actualizar etiquetas en Shopify", js("shopify-helper.js", "02-actualizar-pedido.js"), [1200, 0]),
], conn(
    ("Evolution: mensaje recibido", [["Interpretar respuesta"]]),
    ("Interpretar respuesta", [["Buscar pedido pendiente"]]),
    ("Buscar pedido pendiente", [["¿Responder?"]]),
    ("¿Responder?", [["Evolution: responder"], ["Actualizar etiquetas en Shopify"]]),
    ("Evolution: responder", [["Actualizar etiquetas en Shopify"]]),
))

OUT.mkdir(parents=True, exist_ok=True)
for fname, wf in [("01-shopify-pedido-whatsapp.json", wf1), ("02-whatsapp-respuesta-pedido.json", wf2)]:
    (OUT / fname).write_text(json.dumps(wf, ensure_ascii=False, indent=2) + "\n")
    print("ok", OUT / fname)
