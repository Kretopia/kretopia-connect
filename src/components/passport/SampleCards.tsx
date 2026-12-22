import { MapPin } from "lucide-react";
import { CardPill, CardShell } from "@/components/cards/CardShell";
import { KretoScene } from "@/components/brand/KretoScene";
import { ProfileCard } from "@/components/passport/ProfileCard";
import { EvidenceStateBadge, SAMPLE_CREDITS } from "@/components/passport/PassportEvidence";
import { MenuIdentityCard } from "@/components/nav/MenuIdentityCard";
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
