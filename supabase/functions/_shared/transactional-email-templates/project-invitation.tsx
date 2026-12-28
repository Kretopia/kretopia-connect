import * as React from 'npm:react@18.3.1'
import { Link } from 'npm:@react-email/components@0.0.22'
import { KretopiaEmail, SITE_URL, P, B, Panel, Person, Small, Cta, K } from '../email-kit.tsx'
import type { TemplateEntry } from './registry.ts'

interface Props {
  inviterName?: string
  /** Public picture of the inviter; initials when absent. */
  inviterAvatar?: string | null
  projectTitle?: string
  /** What the invitee is invited as: it changes what the e-mail promises. */
  role?: 'client' | 'creative' | 'collaborator'
  /** Already shortened and cleaned by projectBrief.ts. */
  brief?: string | null
  /** Why this person: only a request written from a Passport carries it. */
  reason?: string | null
  projectType?: string | null
  /** "29 Mar 2027". */
  deadline?: string | null
  /** People already in the Studio, the owner included. */
  teamCount?: number
  /** The button: a personal sign-in link when `signsIn`, else the invitation or preview page. */
  studioUrl?: string
  signsIn?: boolean
  /** Permanent invitation page, for when the one-time button was already used or has expired. */
  fallbackUrl?: string
}

const COPY = {
  client: {
    as: 'invited you as the client',
    intro: 'Follow the work from first idea to final delivery, without chasing updates across threads.',
    inside: [
      ['See where it stands', 'The brief, the plan and the latest work in one place.'],
      ['Give feedback in context', 'Comment on the work itself and approve it when it is right.'],
      ['Talk to the team directly', 'One conversation, kept with the project.'],
    ],
  },
  creative: {
    as: 'invited you as a creative',
    intro: 'Your craft is wanted on this one. Open the Studio to meet the team and see what is being made.',
    inside: [
      ['Know what is expected', 'The brief, the plan and the deadlines in one place.'],
      ['Share work, get answers', 'Files, notes and feedback stay together.'],
      ['Keep the credit', 'Add the finished project to your Creative Passport.'],
    ],
  },
  collaborator: {
    as: 'invited you to collaborate',
    intro: 'There is a place for you on this project. Open the Studio to meet the team and make it together.',
    inside: [
      ['Get up to speed', 'The brief, files and conversation live in one place.'],
      ['Work side by side', 'Tasks, notes and feedback in one shared Studio.'],
      ['Keep the credit', 'Add the finished project to your Creative Passport.'],
    ],
  },
} as const

/** The Kretopia signature: violet, magenta, amber, in that order. */
const SIGNATURE = ['#9413D2', '#E0179C', '#FEA61A']

const ProjectInvitationEmail = ({
  inviterName = 'A Kretopia member',
  inviterAvatar,
  projectTitle = 'a new project',
  role = 'collaborator',
  brief,
  reason,
  projectType,
  deadline,
  teamCount = 0,
  studioUrl = SITE_URL,
  signsIn = false,
  fallbackUrl,
}: Props) => {
  const copy = COPY[role] ?? COPY.collaborator
  const facts = [
    projectType,
    deadline ? `Due ${deadline}` : null,
    teamCount > 1 ? `${teamCount} people inside` : null,
  ].filter(Boolean)

  return (
    <KretopiaEmail
      preview={brief || copy.intro}
      eyebrow="Studio invitation"
      title={role === 'client' ? <>Your Studio for {projectTitle} is open</> : <>You’re invited to {projectTitle}</>}
      note={
        <>
          {signsIn && fallbackUrl && (
            <>
              Button expired? <Link href={fallbackUrl} style={{ color: K.muted, textDecoration: 'underline' }}>Open your invitation on kretopia.com</Link>
              <br /><br />
            </>
          )}
          Don’t know {inviterName}? You can ignore this email. You won’t join the project unless you open the invitation.
        </>
      }
    >
      <Person name={inviterName} role={copy.as} avatar={inviterAvatar} />
      <P style={{ margin: '10px 0 16px' }}>{copy.intro}</P>

      <Panel>
        <table role="presentation" cellPadding={0} cellSpacing={0} style={{ margin: '0 0 12px' }}>
          <tbody>
            <tr>
              {SIGNATURE.map((color) => (
                <td key={color} style={{ paddingRight: '5px', fontSize: 0, lineHeight: 0 }}>
                  <div style={{ width: '7px', height: '7px', borderRadius: '999px', backgroundColor: color, fontSize: 0, lineHeight: 0 }}>&nbsp;</div>
                </td>
              ))}
              <td style={{ paddingLeft: '4px', fontSize: '10px', lineHeight: '12px', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: K.muted }}>
                {brief ? 'The brief' : 'The project'}
              </td>
            </tr>
          </tbody>
        </table>
        <div style={{ fontSize: '19px', lineHeight: '26px', fontWeight: 800, color: K.white, wordBreak: 'break-word' }}>{projectTitle}</div>
        {facts.length > 0 && <div style={{ margin: '4px 0 0', fontSize: '12px', lineHeight: '18px', color: K.muted }}>{facts.join(' · ')}</div>}
        {brief && (
          <div style={{ margin: '12px 0 0', paddingTop: '12px', borderTop: `1px solid ${K.edge}`, fontSize: '14px', lineHeight: '22px', color: K.muted, wordBreak: 'break-word' }}>{brief}</div>
        )}
        {reason && (
          <div style={{ margin: '12px 0 0', fontSize: '14px', lineHeight: '22px', color: K.muted, wordBreak: 'break-word' }}>
            <B>Why working together</B>
            <br />
            {reason}
          </div>
        )}
      </Panel>

      {/* The button comes right after the brief, so it shows without a long scroll on a phone. */}
      <div style={{ padding: '6px 0 18px', textAlign: 'center' }}>
        <Cta href={studioUrl}>Open the Studio</Cta>
        <Small style={{ textAlign: 'center', margin: '4px 0 0' }}>
          {signsIn ? 'No password needed. This button is personal, so please don’t forward it.' : 'See the project before you decide to join.'}
        </Small>
      </div>

      <div style={{ padding: '18px 2px 0', borderTop: `1px solid ${K.line}` }}>
        {copy.inside.map(([title, body]) => (
          <div key={title} style={{ margin: '0 0 12px', fontSize: '13px', lineHeight: '20px', color: K.muted }}>
            <B>{title}</B>
            <br />
            {body}
          </div>
        ))}
      </div>
    </KretopiaEmail>
  )
}

export const template = {
  component: ProjectInvitationEmail,
  subject: (data: Record<string, any>) =>
    data?.role === 'client'
      ? `${data?.inviterName ?? 'A Kretopia member'} opened a Studio for you: ${data?.projectTitle ?? 'your project'}`
      : `${data?.inviterName ?? 'A Kretopia member'} invited you to ${data?.projectTitle ?? 'a project'}`,
  displayName: 'Project invitation',
  previewData: {
    inviterName: 'Maya Chen',
    projectTitle: 'Midnight Sessions',
    role: 'creative',
    brief: 'A three-part live music film shot after dark in Bali. We are looking for a warm, close, handheld feel and an edit that lets each song breathe.',
    projectType: 'Video / film shoot',
    deadline: '29 Mar 2027',
    teamCount: 4,
    studioUrl: 'https://www.kretopia.com/accept-invite/sample',
    signsIn: true,
    fallbackUrl: 'https://www.kretopia.com/accept-invite/sample',
  },
} satisfies TemplateEntry
