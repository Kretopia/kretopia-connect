import { stubBankLinkProvider } from "./stubAdapter";
import type { BankLinkProvider } from "./types";

export * from "./types";

/** The adapter in use. Choosing a provider later changes this one line, not the screens. */
export const getBankLinkProvider = (): BankLinkProvider => stubBankLinkProvider;
