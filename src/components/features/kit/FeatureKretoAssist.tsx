import { KretoMark } from "@/components/brand/KretoMark";
import { KretoScene } from "@/components/brand/KretoScene";
import { Button } from "@/components/ui/button";
import { KREPAY_CTA } from "@/lib/krePayCta";
import { cn } from "@/lib/utils";

interface FeatureKretoAssistProps {
  /** The gradient headline, a question the person might be asking. */
  title: string;
  body: string;
  /** What the button says and the prompt Kreto opens with. */
  label: string;
  prompt: string;
  /** Read when the button is pressed and appended to the prompt, so Kreto sees what is on screen. */
  getPromptContext?: () => string | undefined;
  className?: string;
}

/**
 * Kreto's place at the foot of a feature (Scout, Talent Manager): one promise, a draft for the person's review, and one button that only
 * opens Kreto with the prompt. It never acts by itself.
 */
export function FeatureKretoAssist({ title, body, label, prompt, getPromptContext, className }: FeatureKretoAssistProps) {
  const ask = () => {
    const context = getPromptContext?.();
    window.dispatchEvent(new CustomEvent("thrive-copilot:open", { detail: { prompt: context ? `${prompt}\n\n${context}` : prompt } }));
  };
  return (
    <aside aria-label="Kreto can help" className={cn("relative flex flex-wrap items-center gap-3 overflow-hidden rounded-3xl border border-primary/25 bg-card p-4 sm:flex-nowrap sm:gap-4 sm:p-5", className)}>
      <KretoMark size="md" />
      <div className="min-w-0 flex-1 basis-40">
        <p className="k-gradient-text inline-block text-base font-black tracking-tight">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{body}</p>
      </div>
      <KretoScene scene="assistant" size="thumb" className="hidden h-14 w-28 shrink-0 rounded-xl border border-border md:block" />
      <Button onClick={ask} className={cn(KREPAY_CTA, "w-full shrink-0 sm:w-auto")}>{label}</Button>
    </aside>
  );
}
