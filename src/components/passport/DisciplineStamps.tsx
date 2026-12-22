import software from "@/assets/brand/passport/stamps/software.webp";
import fashion from "@/assets/brand/passport/stamps/fashion.webp";
import music from "@/assets/brand/passport/stamps/music.webp";
import photoVideo from "@/assets/brand/passport/stamps/photo-video.webp";
import design from "@/assets/brand/passport/stamps/design.webp";
import writing from "@/assets/brand/passport/stamps/writing.webp";
import dance from "@/assets/brand/passport/stamps/dance.webp";
import crew from "@/assets/brand/passport/stamps/crew.webp";
import model from "@/assets/brand/passport/stamps/model.webp";
import creator from "@/assets/brand/passport/stamps/creator.webp";

/** The ten official Discipline Stamps, in the order of the supplied board. A stamp names a discipline: it is not an earned badge. */
export const DISCIPLINE_STAMPS = [
  { id: "software", label: "Software", src: software },
  { id: "fashion", label: "Fashion", src: fashion },
  { id: "music", label: "Music", src: music },
  { id: "photo-video", label: "Photo & Video", src: photoVideo },
  { id: "design", label: "Design", src: design },
  { id: "writing", label: "Writing", src: writing },
  { id: "dance", label: "Dance", src: dance },
  { id: "crew", label: "Crew", src: crew },
  { id: "model", label: "Model", src: model },
  { id: "creator", label: "Creator", src: creator },
] as const;

export type DisciplineStampId = (typeof DISCIPLINE_STAMPS)[number]["id"];

export const stampById = (id: DisciplineStampId) => DISCIPLINE_STAMPS.find((stamp) => stamp.id === id)!;

/** The grid on the public page: five columns by two rows on a desktop, fewer on smaller screens. */
export const DisciplineStamps = ({ className }: { className?: string }) => (
  <ul className={className} aria-label="Discipline Stamps">
    {DISCIPLINE_STAMPS.map((stamp) => (
      <li key={stamp.id}>
        <img src={stamp.src} alt={`${stamp.label} Discipline Stamp`} width={640} height={640} loading="lazy" decoding="async" />
        <span>{stamp.label}</span>
      </li>
    ))}
  </ul>
);
