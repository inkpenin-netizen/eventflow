import React, { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, ScanLine, Store } from 'lucide-react'
import { Btn, Field } from './ui'
import { portal, portalAction, portalPath, returnToPortal } from './portalAuth'

// Fragments keep the one-time secret out of HTTP access logs and referrers.
const setup = new URLSearchParams(location.hash.slice(1)).get('setup')
if (portal && setup) history.replaceState(null, '', location.pathname)
export function PortalGate({ children }) {
  const [info, set] = useState(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [sent, done] = useState(false),
    [visible, show] = useState(false)
  const stall = portal.kind === 'stalls',
    register = stall && portal.register,
    Icon = stall ? Store : ScanLine
  const title = stall ? 'Stall portal' : 'Entry counter'
  const heading = sent
    ? 'Request received'
    : register
      ? 'Register your stall'
      : setup
        ? 'Set your password'
        : 'Sign in'
  useEffect(() => {
    document.title = title + ' · EventFlow'
    portalAction('info')
      .then(set)
      .catch((e) => fail(e.message))
    const restore = (e) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])
  if (!info && !error)
    return (
      <div className="gate">
        <div className="loading" />
      </div>
    )
  if (info?.signedIn && !register && !setup) return children
  async function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    fail('')
    wait(true)
    try {
      if (register) {
        await portalAction('request', values)
        done(true)
      } else {
        if (setup && values.password !== values.confirm)
          throw Error('Enter the same password in both fields.')
        await portalAction(
          setup ? 'activate' : 'login',
          setup ? { password: values.password, code: setup } : values
        )
        returnToPortal()
      }
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <main className="portalGate">
      <section className="portalPanel">
        <div className={'portalPhoto' + (portal.slug === 'genz-agri-expo-2027' ? ' agri' : '')}>
          <div className="portalMark">
            <img src="/assets/eventflow.svg" alt="" />
            EventFlow
          </div>
          <div>
            <span className="portalLabel">
              <Icon />
              {title}
            </span>
            <h2>{info?.name || 'EventFlow'}</h2>
          </div>
        </div>
        <div className="portalForm stack">
          {info && (
            <>
              <div>
                {sent && <CheckCircle2 className="portalCheck" />}
                <h1>{heading}</h1>
                <p>
                  {sent
                    ? 'The organizer will review your stall details and send you a private setup link once approved. Each email needs only one request.'
                    : register
                      ? 'Enter your booking details for organizer approval.'
                      : setup
                        ? 'Choose a password for this ' +
                          (stall ? 'stall' : 'counter') +
                          '. Use your invited email to sign in next time.'
                        : stall
                          ? 'Scan wristbands and manage your stall’s leads.'
                          : 'Verify visitor tickets, assign wristbands and admit visitors.'}
                </p>
              </div>
              {!sent && (
                <form className="stack" onSubmit={submit}>
                  {register && (
                    <>
                      <Field
                        label="Exhibitor or company"
                        name="companyName"
                        required
                        maxLength={110}
                        autoComplete="organization"
                      />
                      <div className="portalPair">
                        <Field
                          label="Stall number"
                          name="number"
                          placeholder="A-024"
                          required
                          maxLength={110}
                        />
                        <Field
                          label="Contact name"
                          name="name"
                          autoComplete="name"
                          required
                          maxLength={110}
                        />
                      </div>
                      <Field
                        label="Phone number"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        required
                        maxLength={30}
                      />
                    </>
                  )}
                  {!setup && (
                    <Field
                      label="Email address"
                      name="email"
                      type="email"
                      required
                      autoComplete={register ? 'email' : 'username'}
                      maxLength={254}
                    />
                  )}
                  {!register && (
                    <>
                      <div className="passwordBox">
                        <Field
                          label={setup ? 'New password' : 'Password'}
                          name="password"
                          type={visible ? 'text' : 'password'}
                          autoComplete={setup ? 'new-password' : 'current-password'}
                          minLength={setup ? 12 : 1}
                          maxLength={128}
                          required
                          hint={setup ? 'Use at least 12 characters.' : ''}
                        />
                        <Btn
                          icon={visible ? EyeOff : Eye}
                          aria-label={visible ? 'Hide password' : 'Show password'}
                          kind="flat"
                          onClick={() => show(!visible)}
                        />
                      </div>
                      {setup && (
                        <Field
                          label="Confirm password"
                          type={visible ? 'text' : 'password'}
                          name="confirm"
                          minLength={12}
                          maxLength={128}
                          required
                          autoComplete="new-password"
                        />
                      )}
                    </>
                  )}
                  {error && (
                    <div className="warn" role="alert">
                      {error}
                    </div>
                  )}
                  <Btn type="submit" kind="primary" busy={busy}>
                    {register ? 'Submit request' : setup ? 'Activate and sign in' : 'Sign in'}
                    <ArrowRight />
                  </Btn>
                </form>
              )}
              <div className="portalFooter">
                {register || setup ? (
                  <a className="link" href={portalPath}>
                    Back to sign in
                  </a>
                ) : (
                  <>
                    {stall && (
                      <p>
                        New exhibitor?{' '}
                        <a href={portalPath + '/register'} className="link">
                          Register your stall
                        </a>
                      </p>
                    )}
                    <small>
                      <KeyRound /> For a new password, ask the organizer for a setup link.
                    </small>
                  </>
                )}
              </div>
            </>
          )}
          {!info && error && (
            <div role="alert" className="warn">
              {error}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
