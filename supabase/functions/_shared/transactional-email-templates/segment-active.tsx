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
// Segment 3: did things. A thank you and one question; it announces nothing.
const ActiveEmail = ({ name, unsubscribeUrl }: Props) => (
  <KretopiaEmail
    preview="Thank you, and one question"
    eyebrow="Thank you"
    title={name ? `${name}, thank you for putting your work here` : 'Thank you for putting your work here'}
    actions={<Cta href={`${APP_URL}/profile`}>Open my Passport</Cta>}
    note="The Kretopia Team"
    unsubscribeUrl={unsubscribeUrl}
  >
    <P>
      You filled in your Passport and put real work on Kretopia. Thank you.
    </P>
    <P>
      One question: what would make Kretopia more useful to you? Reply to this email with a line or two.
    </P>
    <Small>
      Why you are getting this: you have a Kretopia account and have used it for a project or a Co-Sign.
    </Small>
  </KretopiaEmail>
)

export const template = {
  component: ActiveEmail,
  subject: 'Thank you, and one question',
  displayName: 'Segment 3: did things (DRAFT for CEO and legal review)',
  previewData: { name: 'Jane' },
  bulk: true,
  sender: 'founder',
  draft: true,
} satisfies TemplateEntry
