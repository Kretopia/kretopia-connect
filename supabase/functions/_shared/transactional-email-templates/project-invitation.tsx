import * as React from 'npm:react@18.3.1'
import { KretopiaEmail, P, Panel, Small, Cta, K } from '../email-kit.tsx'
import type { TemplateEntry } from './registry.ts'

interface ProjectInvitationProps {
  inviterName?: string
  projectTitle?: string
  /** Sign-in link, read-only preview or acceptance page: decided by send-project-invitation. */
  projectUrl?: string
  /** True when the link signs the person in. */
  signsIn?: boolean
  brief?: { summary: string; reason: string } | null
}

const subject = (inviterName = 'A Kretopia user', projectTitle = 'a Kretopia workspace') => `${inviterName} invited you to "${projectTitle}" on Kretopia`

const ProjectInvitationEmail = ({
  inviterName = 'A Kretopia user',
  projectTitle = 'a Kretopia workspace',
  projectUrl = 'https://www.kretopia.com',
  signsIn = false,
  brief,
}: ProjectInvitationProps) => (
  <KretopiaEmail
    preview={subject(inviterName, projectTitle)}
    title={projectTitle}
    subtitle={`${inviterName} invited you to a workspace`}
    actions={
      <>
        <Cta href={projectUrl}>Open the workspace →</Cta>
        <Small style={{ textAlign: 'center', margin: '6px 0 0' }}>
          {signsIn ? 'This link signs you in for 24 hours.' : 'You can claim a free profile later if you want to keep working together.'}
        </Small>
      </>
    }
    note={<>This invitation was sent by {inviterName} via Kretopia. If you weren't expecting this, you can safely ignore this email.</>}
  >
    <P>Open the workspace to see the brief, drop files, leave notes, and chat with the team. One tap signs you in — no password required.</P>
    {brief && (
      <>
        <Panel label="The project">
          <div style={{ fontSize: '14px', lineHeight: '21px', color: K.white }}>{brief.summary}</div>
        </Panel>
        <Panel label="Why working together">
          <div style={{ fontSize: '14px', lineHeight: '21px', color: K.white }}>{brief.reason}</div>
        </Panel>
      </>
    )}
  </KretopiaEmail>
)

export const template = {
  component: ProjectInvitationEmail,
  subject: (data: Record<string, any>) => subject(data?.inviterName, data?.projectTitle),
  displayName: 'Project invitation',
  previewData: {
    inviterName: 'Maya Chen',
    projectTitle: 'Midnight Sessions EP',
    projectUrl: 'https://www.kretopia.com/accept-invite/sample',
    signsIn: true,
  },
} satisfies TemplateEntry
