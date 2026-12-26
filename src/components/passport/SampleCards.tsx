import { MapPin } from "lucide-react";
import { CardPill, CardShell } from "@/components/cards/CardShell";
import { KretoScene } from "@/components/brand/KretoScene";
import { ProfileCard } from "@/components/passport/ProfileCard";
import { EvidenceStateBadge, SAMPLE_CREDITS } from "@/components/passport/PassportEvidence";
import { MenuIdentityCard } from "@/components/nav/MenuIdentityCard";
import { PassportCreditsTrust, type TrustProof } from "@/components/passport/PassportCreditsTrust";
import { PassportExpertise } from "@/components/passport/PassportExpertise";
import type { CreditsTrust } from "@/lib/passport/creditsTrust";
import type { Expertise } from "@/lib/passport/expertise";
import { ScoutPayChip, ScoutPill } from "@/components/scout/ScoutGigCard";
import cover from "@/assets/brand/photos/kt-director-on-set.webp";

/**
 * The application's own cards (ProfileCard on CardShell, MenuIdentityCard, ScoutGigCard) filled with invented sample data.
 * One place for the sample, so every public page that shows a Passport or a listing shows the same one.
 * Nothing is read from the app, and none of these cards links into it.
 */
export const SAMPLE_PERSON = { name: "Ana Costa", username: "anacosta", role: "Director", place: "Porto", bio: "Director and editor. Music videos and short documentary." } as const;

/** The credits of the sample Passport, on the back of its card, each with its state. */
const CreditsBack = () => (
  <ul aria-label="Creative Credits" className="space-y-3">
    {Object.values(SAMPLE_CREDITS).map((credit) => (
      <li key={credit.project} className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{credit.project}</p>
          <p className="text-xs text-muted-foreground">{credit.role}</p>
        </div>
        <EvidenceStateBadge state={credit.state} />
      </li>
    ))}
  </ul>
);

/** A Passport as the app draws it in a list: cover, name, role and place, disciplines. "Quick look" turns it to show the credits. */
export const SamplePassportCard = () => (
  <ProfileCard
    name={SAMPLE_PERSON.name}
    meta={`${SAMPLE_PERSON.role} · ${SAMPLE_PERSON.place}`}
    coverUrl={cover}
    bio={SAMPLE_PERSON.bio}
    tags={[<CardPill key="pv">Photo &amp; Video</CardPill>, <CardPill key="mu">Music</CardPill>]}
    backContent={<CreditsBack />}
  />
);

/** The mini passport at the top of the app's menu. */
export const SampleIdentityCard = () => (
  <MenuIdentityCard
    isCompany={false}
    name={SAMPLE_PERSON.name}
    avatarUrl={null}
    username={SAMPLE_PERSON.username}
    summary="Director · Music videos and short documentary"
    location={SAMPLE_PERSON.place}
  />
);

/**
 * A listing as Scout draws its front: the same flat CardShell, pay chip and pills, with Scout's illustration. A sample: no source, no
 * action, and none of the back (Quick look, Apply with Kreto), which calls the app's services.
 */
export const SampleGigCard = () => (
  <CardShell
    flat
    title="Video editor for a music video"
    cover={<KretoScene scene="scout" size="thumb" className="h-full w-full" />}
    coverStart={<><ScoutPill tone="origin">Sample</ScoutPill><ScoutPill>Paid job</ScoutPill></>}
    meta={<>Sample production company · <MapPin className="mr-1 inline h-3 w-3 align-[-1px]" aria-hidden />Remote</>}
    description="Asks for picture editing and colour grading. It does not state a deadline."
    tags={[<ScoutPayChip key="pay" compensation="£500–1,000" />, <ScoutPill key="ve">Video editing</ScoutPill>, <ScoutPill key="cg">Colour grading</ScoutPill>]}
    trust="Illustrative listing with sample data. Not a live opportunity."
  />
);

/** Invented figures and credits for the public Passport sample. */
const SAMPLE_TRUST: CreditsTrust = { total: 12, verified: 4, cosigned: 4, cosignedIsLowerBound: false, pending: 0, unconfirmed: 0, verifiedShare: 33 };
const SAMPLE_PROOF: readonly TrustProof[] = [
  { id: "mv", project: "Sample music video", role: "Director", year: 2025, evidence: "co_signed", basis: "" },
  { id: "doc", project: "Sample short documentary", role: "Editor", year: 2024, evidence: "verified", basis: "" },
  { id: "live", project: "Sample live session", role: "Camera operator", year: 2024, evidence: "co_signed", basis: "" },
];
const SAMPLE_EXPERTISE: Expertise = { roles: ["Director", "Editor"], skills: ["Music video", "Colour grading", "Documentary"], interests: [], credentials: [], awards: [], featuredIn: [] };

/**
 * The public Passport as a visitor sees it: who it is, Credits & Co-Signs (the app's PassportCreditsTrust, visitor view) and Expertise
 * (the app's PassportExpertise), filled with invented data. No owner actions, no links, nothing read from the app.
 */
export const SamplePublicPassport = () => (
  <article aria-label="Public Creative Passport, sample" className="kt-ppv space-y-3 rounded-[20px] border border-border bg-card/80 p-3 shadow-lg sm:p-4">
    <header className="flex items-center gap-3 px-1">
      <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted text-base font-semibold ring-2 ring-card">{SAMPLE_PERSON.name.slice(0, 1)}</span>
      <div className="min-w-0">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Passport</p>
        <p className="text-xl font-black tracking-tight text-foreground">Ana’s <span className="k-gradient-text">Creative Passport</span></p>
        <p className="truncate text-xs text-muted-foreground">@{SAMPLE_PERSON.username} · {SAMPLE_PERSON.role} · {SAMPLE_PERSON.place}</p>
      </div>
    </header>
    <PassportCreditsTrust trust={SAMPLE_TRUST} proof={SAMPLE_PROOF} isOwner={false} />
    <PassportExpertise expertise={SAMPLE_EXPERTISE} />
    <p className="px-1 text-xs text-muted-foreground">Sample data. A real Passport shows only what its owner has chosen to publish.</p>
  </article>
);
