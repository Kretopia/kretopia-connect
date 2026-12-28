/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'

export interface TemplateEntry {
  component: React.ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  to?: string
  displayName?: string
  previewData?: Record<string, any>
  /** A bulk (non-transactional) kind: the shared gate (suppression, opt-out, one bulk email per person per window) is asked before it is sent. Keep in step with bulk_email_policy() in the SQL; a test fails if they differ. */
  bulk?: true
  /** Sent as the founder (configured name, address and Reply-To; fails closed when unset) instead of `Kretopia <noreply@>`. Only a bulk template may declare it, and it only sends while BULK_EMAIL_GATE is on. */
  sender?: 'founder'
  /** Copy that nobody has approved yet: send-transactional-email and the campaign command both refuse it. Approving a text means removing this line (and its name from
   *  DRAFT_TEMPLATES in fcEmailCampaign.ts; a test keeps the two in step). */
  draft?: true
}

import { template as applicationConfirmation } from './application-confirmation.tsx'
import { template as applicationStatusUpdate } from './application-status-update.tsx'
import { template as newApplicantNotification } from './new-applicant-notification.tsx'
import { template as eventRegistrationConfirmation } from './event-registration-confirmation.tsx'
import { template as onboardingReminder } from './onboarding-reminder.tsx'
import { template as eventReminder } from './event-reminder.tsx'
import { template as thrivefundPledgeConfirmed } from './thrivefund-pledge-confirmed.tsx'
import { template as thrivefundCampaignFunded } from './thrivefund-campaign-funded.tsx'
import { template as thrivefundCampaignFailed } from './thrivefund-campaign-failed.tsx'
import { template as eventBlast } from './event-blast.tsx'
import { template as eventInvite } from './event-invite.tsx'
import { template as day2Engagement } from './day2-engagement.tsx'
import { template as universeScanFindings } from './universe-scan-findings.tsx'
import { template as reEngagement } from './re-engagement.tsx'
import { template as welcome } from './welcome.tsx'
import { template as fcUpdatePassport } from './fc-update-passport.tsx'
import { template as fcRequestCosign } from './fc-request-cosign.tsx'
import { template as segmentDormantThrivein } from './segment-dormant-thrivein.tsx'
import { template as segmentDormantKretopia } from './segment-dormant-kretopia.tsx'
import { template as segmentLowActivity } from './segment-low-activity.tsx'
import { template as segmentActive } from './segment-active.tsx'
import { template as speedSessionRecap } from './speed-session-recap.tsx'
import { template as speedSessionReminder } from './speed-session-reminder.tsx'
import { template as speedSessionRsvpConfirmed } from './speed-session-rsvp-confirmed.tsx'
import { template as creditChainInvite } from './credit-chain-invite.tsx'
import { template as projectInvitation } from './project-invitation.tsx'
import { template as curatedStageInvite } from './curated-stage-invite.tsx'
import { template as curatedStageRegistrationConfirmation } from './curated-stage-registration-confirmation.tsx'
import { template as bookingVerification } from './booking-verification.tsx'
import { template as bookingDestinationChanged } from './booking-destination-changed.tsx'

export const TEMPLATES: Record<string, TemplateEntry> = {
  'welcome': welcome,
  // Prepared for the Founding Circle pilot, NOT sent: no function sends them, and the browser policy (transactionalEmailPolicy.ts) refuses them.
  'fc-update-passport': fcUpdatePassport,
  'fc-request-cosign': fcRequestCosign,
  // DRAFTS for CEO and legal review: refused by both senders while they carry `draft: true` (docs/product/SEGMENT_EMAILS.md).
  'segment-dormant-thrivein': segmentDormantThrivein,
  'segment-dormant-kretopia': segmentDormantKretopia,
  'segment-low-activity': segmentLowActivity,
  'segment-active': segmentActive,
  'universe-scan-findings': universeScanFindings,
  're-engagement': reEngagement,
  'application-confirmation': applicationConfirmation,
  'application-status-update': applicationStatusUpdate,
  'new-applicant-notification': newApplicantNotification,
  'event-registration-confirmation': eventRegistrationConfirmation,
  'onboarding-reminder': onboardingReminder,
  'event-reminder': eventReminder,
  'thrivefund-pledge-confirmed': thrivefundPledgeConfirmed,
  'thrivefund-campaign-funded': thrivefundCampaignFunded,
  'thrivefund-campaign-failed': thrivefundCampaignFailed,
  'event-blast': eventBlast,
  'event-invite': eventInvite,
  'day2-engagement': day2Engagement,
  'speed-session-recap': speedSessionRecap,
  'speed-session-reminder': speedSessionReminder,
  'speed-session-rsvp-confirmed': speedSessionRsvpConfirmed,
  'credit-chain-invite': creditChainInvite,
  'project-invitation': projectInvitation,
  'curated-stage-invite': curatedStageInvite,
  'curated-stage-registration-confirmation': curatedStageRegistrationConfirmation,
  'booking-verification': bookingVerification,
  'booking-destination-changed': bookingDestinationChanged,
}
