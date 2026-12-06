import * as React from 'npm:react@18.3.1'
import { KretopiaEmail, P, B, Panel, Code, Small } from '../email-kit.tsx'
import type { TemplateEntry } from './registry.ts'

// The six-digit code a guest types to confirm their email before booking. It carries no link, no token and no booking
// details, so a forwarded or intercepted message cannot open anything by itself. No unsubscribe row: it is a one-off
// security message the person just asked for.
interface Props {
  code?: string
  hostName?: string
  minutes?: number
}

const BookingVerificationEmail = ({ code, hostName, minutes }: Props) => (
  <KretopiaEmail
    preview={`Your Kretopia code is ${code || '------'}`}
    eyebrow="Booking"
    title="Confirm your email"
    note="If you didn't ask for this, you can ignore this message. Nothing is booked until you finish on the page."
  >
    <P>
      Enter this code to continue{hostName ? <> booking with <B>{hostName}</B></> : null}.
    </P>
    <Panel label="Your code">
      <Code>{code || '------'}</Code>
      <Small style={{ textAlign: 'center' }}>It works for {minutes || 10} minutes and only once.</Small>
    </Panel>
  </KretopiaEmail>
)

export const template = {
  component: BookingVerificationEmail,
  subject: (data: Record<string, any>) => `Your Kretopia code: ${data.code || ''}`.trim(),
  displayName: 'Booking email verification code',
  previewData: { code: '123456', hostName: 'Nara Ink', minutes: 10 },
} satisfies TemplateEntry
