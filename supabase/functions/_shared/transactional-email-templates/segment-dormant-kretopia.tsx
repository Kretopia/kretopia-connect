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
// Segment 1, Kretopia era.
const DormantKretopiaEmail = ({ name, unsubscribeUrl }: Props) => (
  <KretopiaEmail
    preview="Your account is still here whenever you want it"
    eyebrow="Your account"
    title={name ? `${name}, it has been a while` : 'It has been a while'}
    actions={<Cta href={`${APP_URL}/profile`}>Open my account</Cta>}
    note="The Kretopia Team"
    unsubscribeUrl={unsubscribeUrl}
  >
    <P>
      You created a Kretopia account and have not been back for some time. Your account is still open, and so is your Passport: the page people see when they look you up.
    </P>
    <P>
      If you have finished a project since then, adding it is a good way back in. If Kretopia is not for you, unsubscribe below and we will stop writing.
    </P>
    <Small>
      Why you are getting this: this address was used to create a Kretopia account, and nobody has signed in to it for a while.
    </Small>
  </KretopiaEmail>
)

export const template = {
  component: DormantKretopiaEmail,
  subject: 'Your Kretopia account is still here',
  displayName: 'Segment 1: dormant, account created on Kretopia (DRAFT for CEO and legal review)',
  previewData: { name: 'Jane' },
  bulk: true,
  sender: 'founder',
  draft: true,
} satisfies TemplateEntry
