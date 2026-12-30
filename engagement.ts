import type { DatabaseSync } from 'node:sqlite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'

export function engagement(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS visitor_comments (
      id TEXT PRIMARY KEY, target TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL,
      visitor TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created INTEGER NOT NULL,
      reports INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS visitor_reactions (
      target TEXT NOT NULL, visitor TEXT NOT NULL, reaction TEXT NOT NULL,
      PRIMARY KEY(target, visitor)
    );
  `)
  return async function handle(request: IncomingMessage, response: ServerResponse, targets: string[], staff: boolean) {
    const url = new URL(request.url!, 'http://localhost')
    if (!url.pathname.startsWith('/engagement')) return false
    const reply = (status: number, data: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      response.end(JSON.stringify(data))
      return true
    }
    if (url.pathname === '/engagement/moderation' && request.method === 'GET') {
      return staff ? reply(200, database.prepare("SELECT id,target,name,body,status,reports FROM visitor_comments ORDER BY created DESC LIMIT 100").all()) : reply(401, {error:'Staff sign-in required'})
    }
    const target = url.searchParams.get('target') || ''
    if (!targets.includes(target) && url.pathname !== '/engagement/moderation') return reply(404, {error:'Room or media unavailable'})
    if (request.method === 'GET') {
      return reply(200, {
        reactions: database.prepare('SELECT reaction,COUNT(*) AS total FROM visitor_reactions WHERE target=? GROUP BY reaction').all(target),
        comments: database.prepare("SELECT id,name,body FROM visitor_comments WHERE target=? AND status='approved' ORDER BY created DESC LIMIT 50").all(target),
      })
    }
    if (request.method !== 'POST' || request.headers['sec-fetch-site'] === 'cross-site' || request.headers['content-type'] !== 'application/json') return reply(403, {error:'Invalid request'})
    let body = ''
    for await (const chunk of request) {
      body += chunk
      if (Buffer.byteLength(body) > 4096) return reply(413, {error:'Request too large'})
    }
    let data: Record<string, unknown>
    try { data = JSON.parse(body) } catch { return reply(400, {error:'Invalid request'}) }
    if (!data || typeof data !== 'object') return reply(400, {error:'Invalid request'})
    if (url.pathname === '/engagement/moderation') {
      if (!staff) return reply(401, {error:'Staff sign-in required'})
      if (typeof data.id !== 'string' || !['approved','rejected','hidden','pending'].includes(String(data.status))) return reply(422,{error:'Invalid moderation action'})
      database.prepare('UPDATE visitor_comments SET status=? WHERE id=?').run(String(data.status), data.id)
      return reply(200,{saved:true})
    }
    const cookie = request.headers.cookie?.match(/(?:^|;\s*)ch_visitor=([a-f0-9-]{36})(?:;|$)/)?.[1]
    const visitor = cookie || randomUUID()
    if (!cookie) response.setHeader('Set-Cookie', 'ch_visitor=' + visitor + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000' + (process.env.NODE_ENV === 'production' ? '; Secure' : ''))
    if (url.pathname === '/engagement/reaction') {
      if (!['Like','Love','Wow',''].includes(String(data.reaction))) return reply(422,{error:'Invalid reaction'})
      if (!data.reaction) database.prepare('DELETE FROM visitor_reactions WHERE target=? AND visitor=?').run(target,visitor)
      else database.prepare('INSERT INTO visitor_reactions VALUES(?,?,?) ON CONFLICT(target,visitor) DO UPDATE SET reaction=excluded.reaction').run(target,visitor,String(data.reaction))
      return reply(200,{saved:true})
    }
    if (url.pathname === '/engagement/comment') {
      const name = String(data.name || '').trim()
      const comment = String(data.comment || '').trim()
      if (!name || name.length > 60 || !comment || comment.length > 500 || /@|https?:|\d{7,}/i.test(name + ' ' + comment)) return reply(422,{error:'Enter a name and a comment up to 500 characters, without links or contact details.'})
      const recent = database.prepare('SELECT COUNT(*) AS total FROM visitor_comments WHERE created>?').get(Date.now()-60000)!
      const own = database.prepare('SELECT id FROM visitor_comments WHERE visitor=? AND created>?').get(visitor,Date.now()-60000)
      if (own || Number(recent.total) >= 20) return reply(429,{error:'Please wait a minute before commenting again.'})
      database.prepare('INSERT INTO visitor_comments(id,target,name,body,visitor,created) VALUES(?,?,?,?,?,?)').run(randomUUID(),target,name,comment,visitor,Date.now())
      return reply(201,{saved:true,message:'Your comment is awaiting approval.'})
    }
    if (url.pathname === '/engagement/report' && typeof data.id === 'string') {
      database.prepare("UPDATE visitor_comments SET status='hidden', reports=reports+1 WHERE id=? AND target=? AND status='approved'").run(data.id,target)
      return reply(200,{saved:true})
    }
    return reply(404,{error:'Action not found'})
  }
}
