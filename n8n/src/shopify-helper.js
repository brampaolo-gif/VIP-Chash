// ---- Helper Shopify Admin GraphQL (token por client credentials, cacheado 23 h) ----
async function shopifyToken(ctx) {
  const store = $getWorkflowStaticData('global');
  const now = Date.now();
  if (store.shopifyToken && store.shopifyTokenExp > now) return store.shopifyToken;
  const base = $env.SHOPIFY_ADMIN_BASE_URL || `https://${$env.SHOPIFY_SHOP}.myshopify.com`;
  const res = await ctx.helpers.httpRequest({
    method: 'POST',
    url: `${base}/admin/oauth/access_token`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: [
      ['grant_type', 'client_credentials'],
      ['client_id', $env.SHOPIFY_CLIENT_ID],
      ['client_secret', $env.SHOPIFY_CLIENT_SECRET],
    ].map(([k, v]) => `${k}=${encodeURIComponent(v || '')}`).join('&'),
    json: true,
  });
  const data = typeof res === 'string' ? JSON.parse(res) : res;
  if (!data.access_token) throw new Error('Shopify no devolvió access_token. Revisa SHOPIFY_CLIENT_ID/SECRET y que la app esté instalada.');
  store.shopifyToken = data.access_token;
  store.shopifyTokenExp = now + Math.min((data.expires_in || 86399) - 3600, 82800) * 1000;
  return data.access_token;
}

async function shopifyGQL(ctx, query, variables) {
  const base = $env.SHOPIFY_ADMIN_BASE_URL || `https://${$env.SHOPIFY_SHOP}.myshopify.com`;
  const token = await shopifyToken(ctx);
  const res = await ctx.helpers.httpRequest({
    method: 'POST',
    url: `${base}/admin/api/${$env.SHOPIFY_API_VERSION || '2026-10'}/graphql.json`,
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    body: { query, variables },
    json: true,
  });
  if (res.errors) throw new Error('Shopify GraphQL: ' + JSON.stringify(res.errors));
  return res.data;
}

async function updateTags(ctx, id, add, remove) {
  const out = {};
  if (add && add.length) {
    const d = await shopifyGQL(ctx, 'mutation($id:ID!,$t:[String!]!){tagsAdd(id:$id,tags:$t){userErrors{field message}}}', { id, t: add });
    out.add = d.tagsAdd.userErrors;
  }
  if (remove && remove.length) {
    const d = await shopifyGQL(ctx, 'mutation($id:ID!,$t:[String!]!){tagsRemove(id:$id,tags:$t){userErrors{field message}}}', { id, t: remove });
    out.remove = d.tagsRemove.userErrors;
  }
  const errs = [...(out.add || []), ...(out.remove || [])];
  if (errs.length) throw new Error('Shopify tags: ' + JSON.stringify(errs));
  return out;
}
