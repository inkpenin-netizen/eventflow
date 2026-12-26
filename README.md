# EventFlow with smart wristbands

**[Start here](START-HERE.md)** for the local QR demo, existing database migration, staff routes and server connection. See the [printable integration guide](EventFlow-Integration-Guide.pdf).

This extends the supplied EventFlow project. The combined application serves the organizer portal, registration, pass delivery, entry desks, wristband printing and exhibitor leads from one Node host and one SQLite database.

## Run a local evaluation

Use Node.js 24, npm, and Poppler utilities for PDF uploads. Run these commands from this directory.

```sh
npm run setup
npm run bundle
HOST=127.0.0.1 npm run preview
```

Open http://localhost:3000. Preview mode simulates the original EventFlow development organizer. It grants full administrator access to anyone who can reach the process. Keep it private and use test data only. It must never be exposed publicly. The included operator guide explains how to test the flow.

| Route | Purpose |
|---|---|
| / or /tags | Event-scoped smart tag portal |
| /portal | Original organizer workspace, including the form designer and access invitations |
| /register/genz-agri-expo-2027 | Public visitor registration for the seeded event |
| /pass/{token} | Existing private ticket link |
| /desk/{event-slug} | Original ticket check-in |
| /#access | Organizer controls for registration requests, stall logins and counter logins |
| /stalls/genz-agri-expo-2027/register | Stall registration request |
| /stalls/genz-agri-expo-2027 | Stall portal sign-in |
| /entry/genz-agri-expo-2027 | Entry operator sign-in |
| /#entry | Ticket-to-wristband assignment |
| /#scan | Exhibitor scan |
| /health | Basic liveness check |

A fresh installation creates the supplied Erode GENZ Agri Expo 2027 event with zero registrations. The editable initial tag is a reconstruction of the chat image using the original expo logo in the ZIP. Sponsor artwork, text and dimensions need approval. Upload the final master before producing real wristbands. Never hand out the sample codes.

## Read before deployment

- [Integration and endpoints](docs/API.md) and the [Node client](examples/connector.mjs)
- [Operator, print and exhibitor guides](docs/OPERATIONS.md)
- [Hosting, migration and data model](docs/DEPLOYMENT.md)
- [Tests and outstanding production checks](docs/VERIFICATION.md)
- [Implementation tracker](tags/docs/IMPLEMENTATION.md)
- [Original EventFlow documentation](docs/ORIGINAL-PORTAL.md) for the original portal-only Worker

Use `npm start` for the combined host after setting up the proxy and storage. Use `npm run dev:portal` or `npm run build` to run or build just the original Worker application. The Worker build alone cannot run the Node print engine.
