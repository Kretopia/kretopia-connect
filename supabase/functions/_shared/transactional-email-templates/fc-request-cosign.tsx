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
const RequestCosignEmail = ({ name, unsubscribeUrl }: Props) => (
  <KretopiaEmail
    preview="Ask someone who worked with you to co-sign a credit"
    eyebrow="Your Passport"
    title={name ? `${name}, ask someone to co-sign your work` : 'Ask someone to co-sign your work'}
    hero={<KretoHero />}
    actions={<Cta href={`${APP_URL}/profile`}>Request a co-sign →</Cta>}
    unsubscribeUrl={unsubscribeUrl}
  >
    <P>
      A credit on your Passport means more when someone who was there says so. A co-sign is one person who worked with you confirming a credit, from their own account.
    </P>
    <Panel label="How it works">
      <P style={{ margin: 0, fontSize: '14px', lineHeight: '26px' }}>
        • Pick <B>one credit</B> you are proud of<br />
        • Choose <B>one person</B> who worked on it with you<br />
        • Send the request. They decide, and nothing shows as confirmed until they do
      </P>
    </Panel>
    <P>
      You are getting this because you have a Kretopia account. You can unsubscribe at the bottom of this email.
    </P>
  </KretopiaEmail>
)

export const template = {
  component: RequestCosignEmail,
  subject: 'Ask someone who worked with you to co-sign a credit',
  displayName: 'Request a co-sign (existing accounts, prepared, not sent)',
  previewData: { name: 'Jane' },
  bulk: true,
} satisfies TemplateEntry
