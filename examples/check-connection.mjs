// Run on your trusted backend with staging credentials in the environment.
// Read-only connectivity check. Does not fetch or log a visitor record.
import { eventFlowClient } from './connector.mjs'
const { PUBLIC_ORIGIN: origin, CONNECTOR_KEY: key, CONNECTOR_EVENT: event } = process.env
try {
  if (!origin || !event || !key || key.length < 32)
    throw Error('Set PUBLIC_ORIGIN, CONNECTOR_EVENT and a CONNECTOR_KEY of at least 32 characters.')
  if (new URL(origin).origin !== origin) throw Error('Use the origin only, without a trailing slash or path.')
  const client = eventFlowClient({ origin, key, event })
  const session = await client.session()
  if (
    session.actor?.id !== 'connector' ||
    session.owner ||
    session.events?.length !== 1 ||
    session.events[0].id !== event ||
    session.events[0].role !== 'operator'
  )
    throw Error(
      'The service did not receive the expected single-event connector session. Check event ID and proxy settings.'
    )
  const form = await client.form()
  if (form.id !== event) throw Error('Different event returned by /state.')
  console.log('Connector verified. No records changed.')
  console.log('Event ID', form.id, '| Status', form.status)
  console.log('Registration', origin + '/register/' + form.slug)
  console.log('Stall requests', origin + '/stalls/' + form.slug + '/register')
  console.log('Stall sign-in', origin + '/stalls/' + form.slug)
  console.log('Counter sign-in', origin + '/entry/' + form.slug)
  if (!['published', 'active'].includes(form.status))
    console.log('The staff portals remain closed until the event is published or active.')
} catch (e) {
  if (e.status)
    console.error('EventFlow returned HTTP', e.status, 'Check the server key, event ID and proxy routing.')
  else if (e instanceof SyntaxError || e instanceof TypeError)
    console.error(
      'Check the origin, TLS, connectivity and JSON response. Do not redirect API calls to a browser login page.'
    )
  else console.error(e.message)
  process.exitCode = 1
}
