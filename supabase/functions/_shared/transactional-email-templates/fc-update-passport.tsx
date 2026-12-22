import * as React from 'npm:react@18.3.1'
import { KretopiaEmail, KretoHero, P, B, Panel, Cta } from '../email-kit.tsx'
import type { TemplateEntry } from './registry.ts'

const APP_URL = 'https://www.kretopia.com'

interface Props {
  /** First name only; omitted when the account has no real first name. */
  name?: string | null
  /** Injected by send-transactional-email (one-click unsubscribe for this address). */
  unsubscribeUrl?: string
}

// PREPARED, NOT SENT. There is no sender for this template and none may be added without the CEO's explicit approval
// (docs/product/FOUNDING_CIRCLE_EMAILS.md). It says nothing about the Founding Circle: the pilot is not announced.
// Sent from noreply@: it must not invite replies or offer a personal contact line.
const UpdatePassportEmail = ({ name, unsubscribeUrl }: Props) => (
  <KretopiaEmail
    preview="Two minutes to bring your Kretopia Passport up to date"
    eyebrow="Your Passport"
    title={name ? `${name}, a quick refresh for your Passport` : 'A quick refresh for your Passport'}
    hero={<KretoHero />}
    actions={<Cta href={`${APP_URL}/profile`}>Open my Passport →</Cta>}
    unsubscribeUrl={unsubscribeUrl}
  >
    <P>
      Your Passport is the page people see when they look you up on Kretopia: your craft, your credits and who you have worked with. It is free, and it is yours to keep current.
    </P>
    <Panel label="Two minutes">
      <P style={{ margin: 0, fontSize: '14px', lineHeight: '26px' }}>
        • Check that your name and craft are right<br />
        • <B>Add the last project you finished</B><br />
        • Keep the work you are proud of at the top
      </P>
    </Panel>
    <P>
      You are getting this because you have a Kretopia account. You can unsubscribe at the bottom of this email.
    </P>
  </KretopiaEmail>
)

export const template = {
  component: UpdatePassportEmail,
  subject: 'Two minutes to bring your Passport up to date',
  displayName: 'Update your Passport (existing accounts, prepared, not sent)',
  previewData: { name: 'Jane' },
  bulk: true,
} satisfies TemplateEntry
