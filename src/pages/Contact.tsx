import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { useRef, useState, type FormEvent } from "react";
import { SEO } from "@/components/SEO";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { GlassCtaButton, OutlineCtaButton } from "@/components/public/PublicCta";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import "@/components/landing/kretopia/landing-sections.css";
import "./Contact.css";

const TOPICS = ["General enquiries", "Partnerships", "Press & media", "Product feedback", "Help & support"] as const;
type Topic = typeof TOPICS[number];
type Field = "name" | "email" | "organization" | "message";
type Errors = Partial<Record<Field, string>>;
const STARTING_POINTS = [
  { topic: "General enquiries", description: "Questions about Kretopia and its creative ecosystem.", icon: "chat" },
  { topic: "Partnerships", description: "Collaborations, programmes and business opportunities.", icon: "connection" },
  { topic: "Press & media", description: "Media enquiries, interviews and editorial requests.", icon: "microphone" },
  { topic: "Product feedback", description: "Ideas, suggestions and feedback about Kretopia.", icon: "edit" },
  { topic: "Help & support", description: "Account assistance and technical questions.", icon: "help" },
] as const;
const SUPPORT_EMAIL = "support@kretopia.com";

export default function Contact() {
  const [topic, setTopic] = useState<Topic>(TOPICS[0]);
  const [values, setValues] = useState<Record<Field, string>>({ name: "", email: "", organization: "", message: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ text: "", href: "" });
  const [copyStatus, setCopyStatus] = useState("");
  const [addressStatus, setAddressStatus] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const previewRef = useRef<HTMLTextAreaElement>(null);

  function update(field: Field, value: string) {
    setValues(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: undefined }));
  }

  function prepareMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const nextErrors: Errors = {};
    if (values.name.trim().length < 2) nextErrors.name = "Please enter your name (at least 2 characters).";
    const emailInput = form.elements.namedItem("email") as HTMLInputElement;
    if (values.email.trim() && !emailInput.checkValidity()) nextErrors.email = "Please enter a valid email address, or leave this field empty.";
    if (values.message.trim().length < 12) nextErrors.message = "Please write at least 12 characters.";
    setErrors(nextErrors);
    const firstError = (Object.keys(nextErrors) as Field[])[0];
    if (firstError) {
      (form.elements.namedItem(firstError) as HTMLElement)?.focus();
      return;
    }
    const text = `Topic: ${topic}\nName: ${values.name.trim()}${values.email.trim() ? `\nEmail: ${values.email.trim()}` : ""}${values.organization.trim() ? `\nOrganisation: ${values.organization.trim()}` : ""}\n\nMessage:\n${values.message.trim()}`;
    setDraft({ text, href: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Kretopia — ${topic}`)}&body=${encodeURIComponent(text)}` });
    setCopyStatus("");
    setOpen(true);
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(draft.text);
      setCopyStatus("Message copied. Nothing has been sent.");
    } catch {
      previewRef.current?.focus();
      previewRef.current?.select();
      setCopyStatus("Copy the selected text using your device’s copy command.");
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setAddressStatus("Address copied.");
    } catch {
      setAddressStatus(`Copy this address: ${SUPPORT_EMAIL}`);
    }
  }

  return (
    <div className="k-contact">
      <SEO title="Contact the team — Kretopia" description="Questions, ideas, feedback or opportunities. Start a conversation with the Kretopia team." />

      <FeaturePageHeader
        eyebrow="CONTACT KRETOPIA"
        title="What's on your mind?"
        accentTitle="We're listening."
        subtitle="Questions, ideas, partnerships or support. Find the right way to connect with our team."
        editorial
      />

      <section className="kt" aria-labelledby="contact-heading">
        <div className="k-contact__container k-contact__layout kt-after-hero">
          <div className="k-contact__panel" id="contact-form">
            <SectionHead id="contact-heading" eyebrow="I — Contact the team" title="Prepare your" accent="message." />

            <ol className="k-contact__steps" aria-label="How this works">
              <li>Write</li><li>Review</li><li>Open email app</li>
            </ol>

            <form onSubmit={prepareMessage} noValidate className="k-contact__form">
              <div className="k-contact__topic-field">
                <Label htmlFor="contact-topic">Topic</Label>
                {/* Small screens: a compact selector. Wide screens: the list beside the form is the selector, and this shows its choice. */}
                <select id="contact-topic" name="topic" className="k-contact__select" value={topic} onChange={e => setTopic(e.target.value as Topic)}>
                  {TOPICS.map(value => <option key={value} value={value}>{value}</option>)}
                </select>
                <p className="k-contact__subject" aria-live="polite">{topic}<span>Change it in the list on the right.</span></p>
              </div>
              <div className="k-contact__fields">
                <div className="k-contact__field">
                  <Label htmlFor="contact-name">Your name <span className="k-contact__required" aria-hidden="true">*</span></Label>
                  <Input ref={nameRef} id="contact-name" name="name" autoComplete="name" required minLength={2} maxLength={100} placeholder="Full name" value={values.name} onChange={e => update("name", e.target.value)} error={!!errors.name} aria-describedby={errors.name ? "contact-name-error" : undefined} />
                  {errors.name && <p id="contact-name-error" className="k-contact__error" role="alert">{errors.name}</p>}
                </div>
                <div className="k-contact__field">
                  <Label htmlFor="contact-email">Email address <span className="k-contact__optional">(optional)</span></Label>
                  <Input id="contact-email" name="email" type="email" autoComplete="email" maxLength={180} placeholder="you@example.com" value={values.email} onChange={e => update("email", e.target.value)} error={!!errors.email} aria-describedby={`contact-email-hint${errors.email ? " contact-email-error" : ""}`} />
                  <p id="contact-email-hint" className="k-contact__field-note"><span>Added to the text of your message. Your email application sends from its own address.</span></p>
                  {errors.email && <p id="contact-email-error" className="k-contact__error" role="alert">{errors.email}</p>}
                </div>
                <div className="k-contact__field k-contact__full">
                  <Label htmlFor="contact-organization">Organisation <span className="k-contact__optional">(optional)</span></Label>
                  <Input id="contact-organization" name="organization" autoComplete="organization" maxLength={150} placeholder="Studio, company, collective…" value={values.organization} onChange={e => update("organization", e.target.value)} />
                </div>
                <div className="k-contact__field k-contact__full">
                  <Label htmlFor="contact-message">Your message <span className="k-contact__required" aria-hidden="true">*</span></Label>
                  <Textarea id="contact-message" name="message" required minLength={12} maxLength={2500} rows={6} placeholder="Tell us what you'd like to discuss…" value={values.message} onChange={e => update("message", e.target.value)} error={!!errors.message} aria-describedby={`contact-message-hint${errors.message ? " contact-message-error" : ""}`} />
                  <div id="contact-message-hint" className="k-contact__field-note"><span>At least 12 characters.</span><span aria-label={`${values.message.length} of 2,500 characters`}>{values.message.length.toLocaleString("en")} / 2,500</span></div>
                  {errors.message && <p id="contact-message-error" className="k-contact__error" role="alert">{errors.message}</p>}
                </div>
              </div>
              <div className="k-contact__form-actions">
                <p className="k-contact__disclaimer">This page prepares an email draft. It does not send or save your message.</p>
                <GlassCtaButton ref={submitRef} type="submit">Review your message</GlassCtaButton>
              </div>
            </form>
          </div>

          <aside className="k-contact__aside" aria-label="Topics and direct contact">
            <div className="k-contact__topics-block">
              <SectionHead id="contact-topics-heading" eyebrow="II — Different conversations. One team." title="The right place" accent="to start." />
              <p className="kt-sub">Choose the topic that best describes your message.</p>
              <div className="k-contact__routes" role="group" aria-labelledby="contact-topics-heading">
                {STARTING_POINTS.map(({ topic: value, description, icon }) => <OutlineCtaButton key={value} className="k-contact__route" aria-pressed={topic === value} onClick={() => setTopic(value)}>
                  <KretopiaIcon name={icon} size={19} aria-hidden="true" />
                  <span><strong>{value}</strong><span className="normal-case">{description}</span></span>
                  <span className="k-contact__mark" aria-hidden="true">{topic === value && <KretopiaIcon name="check" size={12} />}</span>
                </OutlineCtaButton>)}
              </div>
            </div>
            <div className="k-contact__direct">
              <p className="k-contact__direct-label">Prefer to write directly?</p>
              <a className="k-contact__press-email" href={`mailto:${SUPPORT_EMAIL}`}><KretopiaIcon name="mail" size={16} aria-hidden="true" />{SUPPORT_EMAIL}</a>
              <OutlineCtaButton className="k-contact__copy-address" onClick={copyAddress} icon={<KretopiaIcon name="copy" size={16} aria-hidden="true" />}>Copy address</OutlineCtaButton>
              <p role="status" className="k-contact__status">{addressStatus}</p>
            </div>
          </aside>
        </div>
      </section>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby="contact-preview-description" onCloseAutoFocus={event => { event.preventDefault(); submitRef.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>Review your message.</DialogTitle>
            <DialogDescription id="contact-preview-description">Nothing has been sent. Copy your message or open it in your email application to send it.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="contact-preview" className="sr-only">Email draft</Label>
          <Textarea ref={previewRef} id="contact-preview" readOnly rows={10} value={draft.text} />
          <div className="k-contact__preview-actions">
            <OutlineCtaButton onClick={() => setOpen(false)}>Edit message</OutlineCtaButton>
            <OutlineCtaButton onClick={copyMessage} icon={<KretopiaIcon name="copy" size={16} aria-hidden="true" />}>Copy message</OutlineCtaButton>
            <GlassCtaButton onClick={() => { window.location.assign(draft.href); setCopyStatus("Your email application should open with the draft. Nothing is sent until you send it there."); }}>Open email draft</GlassCtaButton>
          </div>
          <p role="status" className="text-sm text-muted-foreground">{copyStatus}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
