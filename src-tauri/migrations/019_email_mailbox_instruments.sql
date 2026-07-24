-- Varios instrumentos por buzón de correo (multi-banco)

CREATE TABLE email_mailbox_instrument (
  mailbox_id TEXT NOT NULL REFERENCES email_mailbox(id) ON DELETE CASCADE,
  instrument_id TEXT NOT NULL REFERENCES instrument(id) ON DELETE CASCADE,
  PRIMARY KEY (mailbox_id, instrument_id)
);

CREATE INDEX idx_email_mailbox_instrument_instrument
  ON email_mailbox_instrument(instrument_id);

INSERT INTO email_mailbox_instrument (mailbox_id, instrument_id)
SELECT id, instrument_id
FROM email_mailbox
WHERE instrument_id IS NOT NULL;
