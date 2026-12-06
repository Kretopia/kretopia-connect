import * as React from 'npm:react@18.3.1'
import { KretopiaEmail, P, B, Panel, Small } from '../email-kit.tsx'
import type { TemplateEntry } from './registry.ts'

// Sent to the professional every time the payment details their clients are shown (QRIS image or bank account) change. Changing where
// clients send money is the most valuable thing a person who got into the account could change, so the real owner is always told.
// It carries no account number and no link that does anything: only a way to find the page. No unsubscribe row (security message).
interface Props {
  when?: string
  merchantName?: string
  hasQris?: boolean
  hasBank?: boolean
}

const BookingDestinationChangedEmail = ({ when, merchantName, hasQris, hasBank }: Props) => (
  <KretopiaEmail
    preview="Your booking payment details were changed"
    eyebrow="Security"
    title="Your payment details changed"
    note="Kretopia never moves your clients' money. This message is only so you always know when the details clients are shown change."
  >
    <P>
      The payment details shown to your booking clients{merchantName ? <> (<B>{merchantName}</B>)</> : null} were updated{when ? <> on <B>{when}</B></> : null}.
    </P>
    <Panel label="Now shown to clients">
      <Small>{[hasQris ? 'A QRIS image' : null, hasBank ? 'A bank account' : null].filter(Boolean).join(' and ') || 'Payment details'}</Small>
    </Panel>
    <P>
      Bookings that already have a payment request keep the details they were shown. If this wasn't you, sign in, change your password,
      and open Manage, then Bookings, then Payment details to put the right ones back.
    </P>
  </KretopiaEmail>
)

export const template = {
  component: BookingDestinationChangedEmail,
  subject: 'Your Kretopia booking payment details changed',
  displayName: 'Booking payment details changed',
  previewData: { when: '10 Dec 2026, 14:05 (Bali time)', merchantName: 'Nara Ink', hasQris: true, hasBank: true },
} satisfies TemplateEntry
