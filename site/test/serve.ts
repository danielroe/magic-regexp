import type { AddressInfo } from 'node:net'

import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

async function resolveFile(root: string, pathname: string): Promise<string | undefined> {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '')
  for (const candidate of [
    safe,
    join(safe, 'index.html'),
    `${safe}.html`,
  ]) {
    const file = join(root, candidate)
    if (!file.startsWith(root))
      continue
    try {
      if ((await stat(file)).isFile())
        return file
    }
    catch {}
  }
}

/** Serves a generated site on 127.0.0.1 as a static host would, and resolves with its origin. */
export async function serve(root: string, port = 0): Promise<{ origin: string, close: () => Promise<void> }> {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1')
    const file = await resolveFile(root, pathname)
    const status = file ? 200 : 404
    const body = await readFile(file ?? join(root, '404.html'))
    response.writeHead(status, { 'content-type': types[extname(file ?? '.html')] ?? 'application/octet-stream' })
    response.end(body)
  })
  await new Promise<void>(resolve => server.listen(port, '127.0.0.1', resolve))
  const { port: bound } = server.address() as AddressInfo
  return {
    origin: `http://127.0.0.1:${bound}`,
    close: () => new Promise(resolve => server.close(() => resolve())),
  }
}
