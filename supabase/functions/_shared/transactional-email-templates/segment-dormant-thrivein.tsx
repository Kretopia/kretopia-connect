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
// Segment 1, ThriveIN era. It must say where the account comes from, and stay short.
const DormantThriveinEmail = ({ name, unsubscribeUrl }: Props) => (
  <KretopiaEmail
    preview="ThriveIN is now Kretopia, and your account is still here"
    eyebrow="Your account"
    title={name ? `${name}, your ThriveIN account is still here` : 'Your ThriveIN account is still here'}
    actions={<Cta href={`${APP_URL}/profile`}>Open my account</Cta>}
    note="The Kretopia Team"
    unsubscribeUrl={unsubscribeUrl}
  >
    <P>
      You created an account on ThriveIN. ThriveIN is now called Kretopia, and your account came with it.
    </P>
    <P>
      If you would like to pick things up again, it is open to you. If not, no hard feelings: unsubscribe below and we will stop writing.
    </P>
    <Small>
      Why you are getting this: this address was used to create a ThriveIN account, and nobody has signed in to it for a while.
    </Small>
  </KretopiaEmail>
)

export const template = {
  component: DormantThriveinEmail,
  subject: 'Your ThriveIN account is now on Kretopia',
  displayName: 'Segment 1: dormant, account created on ThriveIN (DRAFT for CEO and legal review)',
  previewData: { name: 'Jane' },
  bulk: true,
  sender: 'founder',
  draft: true,
} satisfies TemplateEntry
