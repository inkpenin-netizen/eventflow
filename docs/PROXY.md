# Production identity and routing

Run the combined Node service on an internal port. Put a TLS reverse proxy in front of it. The service trusts only headers from a proxy that presents the configured secret. The organizer's email must come from a verified identity. Use the existing portal's authenticated server session or an identity-aware gateway.

## Route policy

| Paths | Proxy and application behavior |
|---|---|
| /, /tags, /portal, /desk/*, /join/* | Require verified portal sign-in with suitable return routing. Invite acceptance requires identity even before assignment |
| /api/v1/* | For service calls forward the original bearer authorization only for the supported connector paths. For browser calls pass verified identity. In both cases retain application checks |
| /register/*, /pass/*, /api/public/*, /api/pass/* | Public visitor routes. A pass token is private. Disable caching of personalized data and redact token paths from logs |
| /stalls/*, /entry/*, /access/* | Dedicated registration and password login. Do not force organizer SSO. Preserve Set-Cookie and Cookie including path scope |
| /smart/*, /assets/* | Browser assets for all screens |
| /signin-with-chatgpt, /signout-with-chatgpt | Handled by your verified login provider. Restrict returns to the current origin |
| /health | Availability checks. Keep internal when possible |
| Other /api/* | Require a verified session. Preserve the original API access checks |

## Example for a trusted Node gateway

Use this pattern inside your existing, authenticated reverse proxy. Construct upstream headers from an allowlist. The example covers identity fields only. Your gateway still owns identity verification, forwarding, cookie handling, TLS and trusted client IP extraction.

```js
function upstreamIdentity(verifiedSession, trustedClientIP) {
  const headers = new Headers()
  headers.set('X-EventFlow-Proxy', process.env.AUTH_PROXY_SECRET)
  headers.set('CF-Connecting-IP', trustedClientIP)
  if (verifiedSession?.emailVerified && verifiedSession.subject && verifiedSession.email) {
    headers.set('OAI-Authenticated-User-Id', verifiedSession.subject)
    headers.set('OAI-Authenticated-User-Email', verifiedSession.email)
  }
  return headers
}
```

Never copy identity headers from the public request. Only use verified session data supplied by your authentication middleware. Use stable subject IDs that agree with existing staff records. If the identity provider changes and identifiers are incompatible, reissue staff access before launch. Keep proxy secrets separate from any connector key.

## Staging tests

1. Confirm an anonymous client cannot see administrator data. Confirm a verified owner can open /#access. Confirm another verified user without an assignment cannot access the event.
2. Confirm visitor registration and the three dedicated portal pages open independently. Check the entry and stall sessions survive a refresh in separate tabs.
3. Confirm `npm run check:connection` succeeds from the integration backend. Confirm the same service user cannot manage portal logins or export visitor lists. A wrong event ID should fail the check.
4. Confirm an HTTPS mobile camera works. Verify all canonical URLs, CSRF origin checks, timeouts for downloads, backups, log redaction and the ability to revoke staff access.
