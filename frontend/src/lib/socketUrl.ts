// Resolve at connection time so a copied build always uses its own proxy.
export function socketUrl(service: 'sim' | 'mp', id: string) {
  const key = encodeURIComponent(id)
  const path = service === 'sim' ? `/sim/match/${key}/live` : `/mp/room/${key}/ws`
  const url = new URL(path, window.location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}
