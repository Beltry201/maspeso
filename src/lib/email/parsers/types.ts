import type { Currency, EntryDirection } from "../../types";

export type ParsedMovement = {
  parserKey: string;
  direction: EntryDirection;
  amountMinor: number;
  currency: Currency;
  bookedAt: string;
  label: string;
  rawDescription: string;
  category: string;
  merchantKey: string | null;
  isSubscription: boolean;
  confidence: number;
};

export type EmailParserContext = {
  from: string;
  subject: string;
  bodyText: string;
  receivedAt: string;
};

export type EmailParser = {
  key: string;
  matches: (ctx: EmailParserContext) => boolean;
  parse: (ctx: EmailParserContext) => ParsedMovement | null;
};
