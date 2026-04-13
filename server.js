/**
 * server.js — GraphQL Subscription API (Apollo Server v5 + graphql-ws)
 *
 * Because Apollo Server v5 removed the express4 middleware we handle HTTP
 * requests with a lightweight built-in handler (same approach as
 * startStandaloneServer) while attaching graphql-ws to the SAME http.Server
 * for WebSocket subscriptions.
 *
 * Endpoints
 *   HTTP  →  http://localhost:4000/graphql   (Query / Mutation)
 *   WS    →  ws://localhost:4000/graphql     (Subscription)
 *   Page  →  http://localhost:4000/
 */

import { ApolloServer }                         from '@apollo/server';
import { ApolloServerPluginDrainHttpServer }    from '@apollo/server/plugin/drainHttpServer';
import { makeExecutableSchema }                 from '@graphql-tools/schema';
import { PubSub }                               from 'graphql-subscriptions';
import { useServer }                            from 'graphql-ws/lib/use/ws';
import { WebSocketServer }                      from 'ws';
import { HeaderMap }                            from '@apollo/server';
import http                                     from 'http';
import { parse as urlParse }                    from 'url';
import { parse as parseContentType }            from 'content-type';

import { typeDefs }         from './schema.js';
import { generateCustomer } from './generator.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const PORT             = process.env.PORT || 4002;
const RAILWAY_HOST     = process.env.RAILWAY_PUBLIC_DOMAIN || null;
const IS_PROD          = !!RAILWAY_HOST;
const PUBLIC_HTTP      = IS_PROD ? `https://${RAILWAY_HOST}` : `http://localhost:${PORT}`;
const PUBLIC_WS        = IS_PROD ? `wss://${RAILWAY_HOST}`  : `ws://localhost:${PORT}`;

const EMIT_INTERVAL_MS = 2000;
const CUSTOMER_CREATED = 'CUSTOMER_CREATED';
const MAX_HISTORY      = 100;

// ─── State ────────────────────────────────────────────────────────────────────

const pubsub    = new PubSub();
const customers = [];

// ─── Resolvers ────────────────────────────────────────────────────────────────

const resolvers = {
  Query: {
    customers: (_parent, { limit }) =>
      [...customers].reverse().slice(0, limit),
  },

  Mutation: {
    generateCustomer: () => emitCustomer(),
  },

  Subscription: {
    customerCreated: {
      subscribe: () => pubsub.asyncIterator([CUSTOMER_CREATED]),
      resolve:   (payload) => payload.customerCreated,
    },
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function emitCustomer() {
  const customer = generateCustomer();
  customers.push(customer);
  if (customers.length > MAX_HISTORY) customers.shift();
  pubsub.publish(CUSTOMER_CREATED, { customerCreated: customer });
  console.log(`[emit] #${customer.id} — ${customer.name} <${customer.email}>`);
  return customer;
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const schema = makeExecutableSchema({ typeDefs, resolvers });

// ─── HTTP Server ─────────────────────────────────────────────────────────────
// We build the raw http.Server ourselves so we can share it with graphql-ws.

const httpServer = http.createServer(async (req, res) => {
  const url = urlParse(req.url ?? '/');

  // ── Landing page ──────────────────────────────────────────────────────────
  if (url.pathname === '/' || url.pathname === '') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(landingPage());
    return;
  }

  // ── GraphQL HTTP endpoint ─────────────────────────────────────────────────
  if (url.pathname === '/graphql') {
    // CORS pre-flight
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    // Parse JSON body
    let body;
    if (req.method === 'POST') {
      const raw = await new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
      });
      try {
        const ct = parseContentType(req.headers['content-type'] || 'application/json');
        if (ct.type === 'application/json') body = JSON.parse(raw);
      } catch {
        res.writeHead(400); res.end('Bad Request'); return;
      }
    }

    // Build Apollo HeaderMap
    const headers = new HeaderMap();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value != null) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
    }

    try {
      const result = await apollo.executeHTTPGraphQLRequest({
        httpGraphQLRequest: {
          method:  req.method?.toUpperCase() ?? 'GET',
          headers,
          search:  url.search ?? '',
          body,
        },
        context: async () => ({}),
      });

      for (const [key, val] of result.headers) res.setHeader(key, val);
      res.statusCode = result.status ?? 200;

      if (result.body.kind === 'complete') {
        res.end(result.body.string);
      } else {
        for await (const chunk of result.body.asyncIterator) res.write(chunk);
        res.end();
      }
    } catch (err) {
      console.error(err);
      res.writeHead(500); res.end('Internal Server Error');
    }
    return;
  }

  res.writeHead(404); res.end('Not Found');
});

// ─── WebSocket Server (subscriptions) ────────────────────────────────────────

const wsServer = new WebSocketServer({ server: httpServer, path: '/graphql' });
const wsCleanup = useServer({ schema }, wsServer);

// ─── Apollo Server ────────────────────────────────────────────────────────────

const apollo = new ApolloServer({
  schema,
  plugins: [
    ApolloServerPluginDrainHttpServer({ httpServer }),
    {
      async serverWillStart() {
        return {
          async drainServer() { await wsCleanup.dispose(); },
        };
      },
    },
  ],
});

await apollo.start();

// ─── Boot ─────────────────────────────────────────────────────────────────────

httpServer.listen(PORT, () => {
  console.log(`\n🚀  GraphQL HTTP  → ${PUBLIC_HTTP}/graphql`);
  console.log(`📡  Subscriptions → ${PUBLIC_WS}/graphql`);
  console.log(`🏠  Landing page  → ${PUBLIC_HTTP}/\n`);
  setInterval(emitCustomer, EMIT_INTERVAL_MS);
  console.log(`⏱   Emitting a new Customer every ${EMIT_INTERVAL_MS / 1000}s …\n`);
});

// ─── Landing page HTML ────────────────────────────────────────────────────────

function landingPage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>GraphQL Customer Subscription API</title>
  <style>
    *{box-sizing:border-box}
    body{font-family:system-ui,sans-serif;max-width:760px;margin:60px auto;padding:0 24px;color:#2d2d2d;background:#fafafa}
    h1{color:#e535ab;margin-bottom:4px}
    h2{color:#444;border-bottom:1px solid #ddd;padding-bottom:4px;margin-top:36px}
    pre{background:#1e1e2e;color:#cdd6f4;padding:18px 20px;border-radius:10px;overflow-x:auto;font-size:13px;line-height:1.6}
    code{background:#f0f0f0;padding:2px 6px;border-radius:4px;font-size:.9em}
    a{color:#e535ab}
    .badge{display:inline-block;background:#e535ab;color:#fff;font-size:11px;padding:2px 8px;border-radius:99px;vertical-align:middle;margin-left:6px}
  </style>
</head>
<body>
  <h1>🚀 Customer Subscription API <span class="badge">Live</span></h1>
  <p>A <strong>random Customer record</strong> is generated and pushed to all subscribers every <strong>2 seconds</strong>.</p>

  <h2>Endpoints</h2>
  <ul>
    <li>GraphQL (HTTP) — <a href="/graphql">/graphql</a></li>
    <li>Subscriptions (WebSocket) — <code>${PUBLIC_WS}/graphql</code></li>
  </ul>

  <h2>Schema</h2>
  <pre>type Customer {
  id:    ID!
  name:  String!
  email: String!
}

type Query        { customers(limit: Int = 10): [Customer!]! }
type Mutation     { generateCustomer: Customer! }
type Subscription { customerCreated: Customer! }</pre>

  <h2>Subscribe (graphql-ws)</h2>
  <pre>import { createClient } from 'graphql-ws';

const client = createClient({ url: '${PUBLIC_WS}/graphql' });

client.subscribe(
  { query: \`subscription { customerCreated { id name email } }\` },
  {
    next:     ({ data }) => console.log('New customer:', data.customerCreated),
    error:    (err)     => console.error(err),
    complete: ()        => console.log('Stream closed'),
  }
);</pre>

  <h2>Query history</h2>
  <pre>query {
  customers(limit: 5) { id  name  email }
}</pre>

  <h2>Trigger manually</h2>
  <pre>mutation {
  generateCustomer { id  name  email }
}</pre>
</body>
</html>`;
}
