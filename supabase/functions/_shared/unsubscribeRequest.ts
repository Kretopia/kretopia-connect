// Which unsubscribe token a request carries. Pure, so the one-click path (RFC 8058) is tested instead of trusted.
//
// A mail client that supports one-click unsubscribe POSTs "List-Unsubscribe=One-Click" (form-encoded) to the address in the List-Unsubscribe header,
// which carries the token in its query string. The app's own page POSTs JSON. The visible link opens the page, which then validates with GET.

/** The token for a form-encoded POST: the query-string token for a one-click request, or a "token" form field for an ordinary form post. */
export function tokenFromForm(queryToken: string | null, formText: string): string | null {
  const params = new URLSearchParams(formText);
  if (!params.get("List-Unsubscribe")) {
    const formToken = params.get("token");
    if (formToken) return formToken;
  }
  return queryToken;
}

/** True for the RFC 8058 one-click body. */
export const isOneClickBody = (formText: string): boolean => new URLSearchParams(formText).get("List-Unsubscribe") === "One-Click";
