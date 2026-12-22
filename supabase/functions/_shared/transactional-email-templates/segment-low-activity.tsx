import * as React from 'npm:react@18.3.1'
import { KretopiaEmail, P, Small, Cta } from '../email-kit.tsx'
import type { TemplateEntry } from './registry.ts'

const APP_URL = 'https://www.kretopia.com'

interface Props {
  /** First name only; omitted when the account has no real first name. */
  name?: string | null
  /** Injected by send-transactional-email (one-click unsubscribe for this address). */
  unsubscribeUrl?: string
}

// DRAFT COPY for CEO and legal review (docs/product/SEGMENT_EMAILS.md). `draft: true` makes both senders refuse it; only an approved text loses the flag.
// Segment 2: signed up, did little. States no number and no comparison with other people.
const LowActivityEmail = ({ name, unsubscribeUrl }: Props) => (
  <KretopiaEmail
    preview="One finished project is a good place to start"
    eyebrow="Your Passport"
    title={name ? `${name}, your Passport has room for your work` : 'Your Passport has room for your work'}
    actions={<Cta href={`${APP_URL}/profile`}>Open my Passport</Cta>}
    note="The Kretopia Team"
    unsubscribeUrl={unsubscribeUrl}
  >
    <P>
      Thank you for joining Kretopia. Your Passport is the page people see when they look you up: your craft, your credits and who you have worked with.
    </P>
    <P>
      There is still room in yours, and one finished project is a good place to start.
    </P>
    <P>
      If something got in your way, reply to this email and tell us. It helps.
    </P>
    <Small>
      Why you are getting this: you created a Kretopia account and have not added much to it yet.
    </Small>
  </KretopiaEmail>
)

export const template = {
  component: LowActivityEmail,
  subject: 'Your Passport has room for your work',
  displayName: 'Segment 2: signed up, did little (DRAFT for CEO and legal review)',
  previewData: { name: 'Jane' },
  bulk: true,
  sender: 'founder',
  draft: true,
} satisfies TemplateEntry
