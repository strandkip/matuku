-- How each zone was read: from CZDS, or by zone transfer ("axfr").
ALTER TABLE readings ADD COLUMN source TEXT NOT NULL DEFAULT 'czds';
ALTER TABLE tlds ADD COLUMN source TEXT NOT NULL DEFAULT 'czds';
