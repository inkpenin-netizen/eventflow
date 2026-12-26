const match = location.pathname.match(/^\/(stalls|entry)\/([a-z0-9-]+)(\/register)?\/?$/i)
export const portal = match && { kind: match[1].toLowerCase(), slug: match[2], register: !!match[3] }
export const portalPath = portal && '/' + portal.kind + '/' + portal.slug
const endpoint = '/access' + portalPath
export const apiRoot = portal ? endpoint + '/v1/' : '/api/v1/'
export async function portalAction(action, body) {
  const response = await fetch(
    endpoint + '/' + action,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}
  )
  const data = await response.json().catch(() => ({ error: 'Cannot reach EventFlow. Try again.' }))
  if (!response.ok) throw Error(data.error || 'Try again.')
  return data
}
export function returnToPortal() {
  history.replaceState(null, '', portalPath)
  location.reload()
}
export async function signOut() {
  await portalAction('logout', {})
  returnToPortal()
}
