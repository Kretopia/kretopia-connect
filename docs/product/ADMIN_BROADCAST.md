# Admin broadcast: count, test, confirm

Status: **built and tested locally. Switched off, not deployed. No email was sent.**

Admin > System > Broadcast Email used to send to every profile in one click. The new card replaces it when `ADMIN_BROADCAST_PUBLISHED.enabled` (`src/config/adminBroadcast.ts`) is `true`. While it is `false`, the older card and the older behaviour of `send-broadcast-email` are unchanged.

## What the admin does
1. **Choose who.** Every member, signed in during the last N days, no sign-in for more than N days, or never signed in. N is typed by the admin; there is no default.
2. **Count.** How many people will get it, and why the others are left out.
3. **Send a test to me.** The real message, to the address of the signed-in admin and nowhere else. It does not use up the admin's own turn in the frequency cap.
4. **Send**, then confirm the number shown. Send opens only when a test of this exact message was sent and the count is current.

## What the server guarantees
- Every step needs a signed-in admin and `BULK_EMAIL_GATE=on`. If the opt-out check does not answer, nothing is sent.
- If the number of people changed since the count, nothing leaves and the new number is shown.
- Each person is checked again right before their message, and gets their own unsubscribe link in the body and in the `List-Unsubscribe` header.
- Sending goes in groups of 40, because one long request would be cut by the platform. Someone who already got it does not get it twice if the run is started again, for as long as the frequency cap lasts.
- The answer never contains a member's address.

## Settings (secrets of `send-broadcast-email`, none has a default)
| Secret | Without it |
|---|---|
| `BULK_SENDER_NAME`, `BULK_SENDER_ADDRESS`, `BULK_REPLY_TO` | no test and no send. Both addresses must be on kretopia.com |
| `BULK_POSTAL_ADDRESS` | a test works and shows `[COMPANY_POSTAL_ADDRESS]`; a real send is refused |
| `BULK_EMAIL_GATE` | nothing works |

## Order to switch it on
1. The sending domain is verified at the email provider.
2. Deploy `send-broadcast-email` with `broadcastReview.tsx`, `bulkSenderIdentity.ts` and its `deno.json`. Production's copy of the function differs from this repository's: add the `action` branch to it, do not paste over it.
3. Set the secrets.
4. Set `enabled: true` in a pull request, publish, and send a test. Read the headers of the message received.
5. Then remove the older path of `send-broadcast-email`.

## Limits
- Groups use the last **sign-in**. Someone who never signs out can look absent while they still use the site.
- The four segment drafts (`docs/product/SEGMENT_EMAILS.md`) have their own sender and still wait for their thresholds. They are not in this card.
- Two admins who send at the same second could reach the same person twice.

## OPEN DECISIONS
- `[COMPANY_POSTAL_ADDRESS]`, sender name, address and reply inbox.
- Whether accounts that never confirmed their address are included. They are today, as before.
- The wording of the card, and of the email's footer.
