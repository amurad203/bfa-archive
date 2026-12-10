// Local stand-in for the Supabase gateway (TEST USE ONLY):
//   /rest/v1/*  -> PostgREST on :54398
//   /auth/v1/*  -> minimal stub (the app only reads its saved session)
//   anything else -> 404
import http from 'node:http'

const REST = { host: '127.0.0.1', port: 54398 }
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, range, x-supabase-api-version',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-expose-headers': 'content-range, range',
}

http
  .createServer((req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
    if (req.url.startsWith('/rest/v1/')) {
      const up = http.request(
        {
          ...REST,
          method: req.method,
          path: req.url.slice('/rest/v1'.length),
          headers: { ...req.headers, host: `${REST.host}:${REST.port}` },
        },
        (r) => {
          res.writeHead(r.statusCode, { ...r.headers, ...cors })
          r.pipe(res)
        },
      )
      up.on('error', (e) => res.writeHead(502, cors).end(String(e)))
      return req.pipe(up)
    }
    if (req.url.startsWith('/auth/v1/user')) {
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      return res.end(
        JSON.stringify({
          id: process.env.TEST_USER_ID,
          email: 'admin@test.local',
          aud: 'authenticated',
          role: 'authenticated',
        }),
      )
    }
    res.writeHead(404, { ...cors, 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'not available in local test' }))
  })
  .listen(54321, '127.0.0.1', () =>
    console.log('local gateway on http://127.0.0.1:54321'),
  )
