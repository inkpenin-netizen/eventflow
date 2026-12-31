import nodemailer from 'nodemailer'

const DEFAULT_PORTAL_URL = 'https://eventflow-production-772410e0.up.railway.app/stalls/genz-agri-expo-2027'

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getSmtpConfig(env = process.env) {
  const user = env.SMTP_USER?.trim() || ''
  const pass = env.SMTP_PASS?.trim() || ''
  const from = env.EMAIL_FROM?.trim() || user
  const replyTo = env.EMAIL_REPLY_TO?.trim() || ''
  const host = env.SMTP_HOST?.trim() || (user.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '')
  const port = Number(env.SMTP_PORT || 465)
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE.trim().toLowerCase() !== 'false' : port === 465
  return { host, port, secure, user, pass, from, replyTo }
}

function createSmtpTransport(cfg) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    family: 4,
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 6_000,
    greetingTimeout: 6_000,
    socketTimeout: 10_000,
  })
}

export async function verifyMailer(env = process.env) {
  const cfg = getSmtpConfig(env)
  if (!cfg.host || !cfg.user || !cfg.pass || !cfg.from) {
    return { verified: false, error: 'SMTP credentials not configured.' }
  }
  const transporter = createSmtpTransport(cfg)
  try {
    await transporter.verify()
    return { verified: true, error: null }
  } catch (err) {
    return { verified: false, error: err?.message || 'SMTP verification failed.' }
  } finally {
    transporter.close()
  }
}

export async function sendMail({ to, subject, text, html }, env = process.env) {
  const cfg = getSmtpConfig(env)

  // Prefer HTTPS email API (Resend) when configured — works on Railway plans that block outbound SMTP ports
  if (env.RESEND_API_KEY?.trim() && cfg.from) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: cfg.from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(15_000),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data?.message || `Resend failed (${res.status})`)
    return { provider: 'resend', messageId: data?.id || null }
  }

  if (cfg.host && cfg.user && cfg.pass && cfg.from) {
    const retryableCodes = new Set(['EDNS', 'EAI_AGAIN', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'ESOCKET', 'ECONNECTION'])
    let lastErr
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const transporter = createSmtpTransport(cfg)
      try {
        const info = await transporter.sendMail({
          from: cfg.from,
          to,
          ...(cfg.replyTo ? { replyTo: cfg.replyTo } : {}),
          subject,
          text,
          html,
          headers: { 'X-Auto-Response-Suppress': 'OOF, AutoReply' },
        })
        return { provider: 'smtp', messageId: info?.messageId || null }
      } catch (err) {
        lastErr = err
        const isDnsOrNet =
          retryableCodes.has(err?.code) ||
          /dns|enotfound|eai_again|etimedout|econnreset/i.test(String(err?.message || ''))
        if (isDnsOrNet && attempt < 2) {
          await new Promise((r) => setTimeout(r, 500))
          continue
        }
        throw err
      } finally {
        transporter.close()
      }
    }
    throw lastErr
  }

  throw new Error('No email provider configured (set RESEND_API_KEY + EMAIL_FROM, or SMTP_*).')
}

export async function sendExhibitorCredentialsEmail(
  { to, companyName, contactName, password, eventName, portalUrl },
  env = process.env
) {
  const link = (portalUrl || env.EXHIBITOR_PORTAL_URL || DEFAULT_PORTAL_URL).trim()
  const greeting = contactName?.trim() || companyName?.trim() || 'Exhibitor'
  const title = eventName?.trim() || 'EventFlow'
  const subject = `${title} — Your Exhibitor Portal Access`

  const text = [
    `Hello ${greeting},`,
    '',
    `Your exhibitor account for ${companyName || title} has been created on ${title}.`,
    '',
    `Portal Link: ${link}`,
    `Email: ${to}`,
    `Password: ${password || '(not set)'}`,
    '',
    'Please keep these login details safe.',
  ].join('\n')

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111827;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#0f5132;">${escapeHtml(title)}</h2>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.5;">
        Hello <strong>${escapeHtml(greeting)}</strong>,
      </p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.5;">
        Your exhibitor account for <strong>${escapeHtml(companyName || title)}</strong> is ready. Use the credentials below to access the portal:
      </p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin:0 0 20px;">
        <p style="margin:0 0 8px;font-size:14px;"><strong>Email:</strong> ${escapeHtml(to)}</p>
        <p style="margin:0 0 8px;font-size:14px;"><strong>Password:</strong> ${escapeHtml(password || '(not set)')}</p>
        <p style="margin:0;font-size:14px;"><strong>Portal Link:</strong> <a href="${escapeHtml(link)}" style="color:#0f5132;">${escapeHtml(link)}</a></p>
      </div>
      <p style="margin:0 0 20px;">
        <a href="${escapeHtml(link)}" style="display:inline-block;background:#0f5132;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px;">
          Open EventFlow Portal
        </a>
      </p>
      <p style="margin:0;font-size:12px;color:#6b7280;">
        Please keep your login details confidential.
      </p>
    </div>
  `

  return sendMail({ to, subject, text, html }, env)
}
