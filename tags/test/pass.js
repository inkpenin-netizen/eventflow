import { createPassAttachment } from '../../src/email-pass.js'
import { writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
const token = randomBytes(32).toString('base64url')
const attachment = await createPassAttachment(
  { id: 'TEMPORARY-TEST', token, name: 'Test Visitor', created_at: new Date().toISOString() },
  {
    name: 'Erode GENZ Agri Expo 2027',
    color: '#197243',
    venue: 'Texvalley',
    startsOn: '2026-12-31',
    endsOn: '2027-01-03',
  }
)
writeFileSync(process.argv[2] + '.pdf', Buffer.from(attachment.content, 'base64'))
writeFileSync(process.argv[2] + '.txt', token)
