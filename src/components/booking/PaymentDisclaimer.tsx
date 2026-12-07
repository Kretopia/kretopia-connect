// Said on every screen where someone pays or checks a direct payment. Both languages are always shown: Bali clients and professionals read either,
// and the booking screens carry plain copy rather than the i18n resources.
export const PAYMENT_DISCLAIMER = {
  client: {
    en: "Kretopia does not process, hold or guarantee payments. You pay the professional directly, and Kretopia only records the status the people involved declare.",
    id: "Kretopia tidak memproses, menahan, atau menjamin pembayaran. Pembayaran dilakukan langsung kepada profesional, dan Kretopia hanya mencatat status yang dinyatakan oleh para pihak.",
  },
  studio: {
    en: "Kretopia does not process, hold or guarantee payments. Clients pay you directly, and Kretopia only records the status you and your client declare. Confirming here records what you checked in your own account.",
    id: "Kretopia tidak memproses, menahan, atau menjamin pembayaran. Klien membayar langsung kepada Anda, dan Kretopia hanya mencatat status yang dinyatakan oleh Anda dan klien Anda. Konfirmasi di sini mencatat apa yang Anda periksa di rekening Anda sendiri.",
  },
} as const;

export function PaymentDisclaimer({ variant }: { variant: keyof typeof PAYMENT_DISCLAIMER }) {
  const text = PAYMENT_DISCLAIMER[variant];
  return (
    <div data-testid="payment-disclaimer" className="space-y-1 rounded-md bg-secondary px-3 py-2 text-xs text-muted-foreground">
      <p lang="en">{text.en}</p>
      <p lang="id">{text.id}</p>
    </div>
  );
}
