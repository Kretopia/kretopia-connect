import { describe, it, expect } from "vitest";
import { describePayoutError } from "@/lib/payoutSetupError";

const httpError = (status: number, body: unknown) => ({
  name: "FunctionsHttpError",
  message: "Edge Function returned a non-2xx status code",
  context: new Response(JSON.stringify(body), { status }),
});

describe("describePayoutError", () => {
  it("reads the real reason from the response body, not the generic client message", async () => {
    const p = await describePayoutError(httpError(500, { error: "Stripe not configured", message: "STRIPE_SECRET_KEY is not set." }));
    expect(p.message).toMatch(/isn't switched on yet/);
    expect(p.detail).toBe("STRIPE_SECRET_KEY is not set.");
  });

  it("says plainly when the function is not on this server", async () => {
    expect((await describePayoutError(httpError(404, { error: "Function not found" }))).message).toMatch(/isn't available on this server yet/);
  });

  it("asks for a new sign-in when the session is rejected", async () => {
    expect((await describePayoutError(httpError(500, { error: "User not authenticated" }))).message).toMatch(/Sign in again/);
  });

  it("explains a network failure without blaming the account", async () => {
    expect((await describePayoutError({ name: "FunctionsFetchError", message: "Failed to send a request" })).message).toMatch(/Check your connection/);
  });

  it("names Stripe's own Connect refusal", async () => {
    const p = await describePayoutError(httpError(500, { error: "You can only create new accounts if you've signed up for Connect" }));
    expect(p.message).toMatch(/hasn't enabled payouts/);
  });

  it("falls back to a retry message and still shows what the server said", async () => {
    const p = await describePayoutError(httpError(500, { error: "Something odd" }));
    expect(p.message).toMatch(/Try again/);
    expect(p.detail).toBe("Something odd");
  });
});
