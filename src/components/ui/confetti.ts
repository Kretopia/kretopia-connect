import type { ComponentType } from "react";
import * as ConfettiModule from "react-dom-confetti";

/**
 * The celebration burst, imported from here and never from the package directly.
 *
 * The package is CommonJS, and depending on how it is bundled its default export arrives either as the component or wrapped one level
 * deeper. Rendering the wrapper crashed the whole screen ("Element type is invalid") right after a project was created, so the
 * component is unwrapped once, here, and a missing one renders nothing: a celebration must never take the page down.
 */
type ConfettiProps = { active: boolean; config?: Record<string, unknown>; className?: string };

function unwrap(value: unknown, depth = 0): ComponentType<ConfettiProps> | null {
  if (typeof value === "function") return value as ComponentType<ConfettiProps>;
  if (depth < 3 && value && typeof value === "object" && "default" in value) return unwrap((value as { default: unknown }).default, depth + 1);
  return null;
}

const Confetti: ComponentType<ConfettiProps> = unwrap(ConfettiModule) ?? (() => null);

export default Confetti;
