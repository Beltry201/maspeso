-- Extractos: nombre legible + archivo original en AppData

ALTER TABLE import_batch ADD COLUMN display_name TEXT;
ALTER TABLE import_batch ADD COLUMN stored_relpath TEXT;
