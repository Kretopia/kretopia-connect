import type { CreatorCardProfile } from "@/components/discover/CreatorPassportCard";

/** Invented examples for the signed-out Match page. Nothing here is a Kretopia member; the page labels them "Sample data". */
export const PERSON_SAMPLES: (CreatorCardProfile & { key: string })[] = [
  { key: "mara", full_name: "Mara A.", role: "Sound designer", location: "Porto", avatar_url: null, bio: "Sound for short film and games. Foley, field recording, mixing.", professional_skills: ["Sound design", "Foley", "Film"], collab_intent: "seeking_collaborators", match_reasons: [{ key: "past-collab", label: "Both credited on a short film" }] },
  { key: "jun", full_name: "Jun K.", role: "Director", location: "Seoul", avatar_url: null, bio: "Directing music videos and short documentary.", professional_skills: ["Direction", "Documentary"], collab_intent: "looking_to_hire", match_reasons: [{ key: "complementary-craft", label: "Looks for sound design" }] },
  { key: "tess", full_name: "Tess S.", role: "Composer", location: "Leeds", avatar_url: null, bio: "Scores for film and theatre.", professional_skills: ["Composition", "Orchestration"], collab_intent: "available_for_hire", match_reasons: [{ key: "shared-craft", label: "Works with your Passport's genres" }] },
  { key: "leo", full_name: "Leo B.", role: "Editor", location: "Lagos", avatar_url: null, bio: "Editor for commercials and documentary.", professional_skills: ["Editing", "Colour"], collab_intent: "networking" },
  { key: "noor", full_name: "Noor V.", role: "Illustrator", location: "Amsterdam", avatar_url: null, bio: "Illustration and title design.", professional_skills: ["Illustration", "Title design"], collab_intent: "open_to_trade" },
  { key: "dana", full_name: "Dana R.", role: "Producer", location: "Toronto", avatar_url: null, bio: "Producing indie film and branded content.", professional_skills: ["Producing", "Budgeting"], collab_intent: "seeking_collaborators" },
];
