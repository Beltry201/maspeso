-- Liquidez para runway (docs/domain-model/04-decisions-closed.md)
ALTER TABLE profile ADD COLUMN cash_on_hand_minor INTEGER;
ALTER TABLE profile ADD COLUMN cash_on_hand_currency TEXT;
