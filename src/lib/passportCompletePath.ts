// The "Complete Passport" button on Today. It opens the owner's own Passport at the first thing that is missing, instead of
// the page top: a missing name, role, bio, photo, location or skills opens the edit dialog; a missing first work item opens
// Add credit. `missing` holds the labels from checkProfileCompletion / getDiscoveryMissingFields (src/lib/profileCompletion.ts).

export function completePassportPath(missing: readonly string[]): string {
  if (missing.length === 0) return "/profile";
  const needsEdit = missing.some((m) => /name|role|title|bio|picture|photo|location|skill/i.test(m));
  if (needsEdit) return "/profile?edit=true";
  if (missing.some((m) => /work item|credit|portfolio/i.test(m))) return "/profile?add=credit";
  return "/profile";
}
