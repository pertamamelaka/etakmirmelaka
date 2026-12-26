-- Migrasi 002: pengumuman/artikel "Ahli sahaja". Jalankan SEKALI, sebelum deploy kod baharu.
-- Pos sedia ada kekal awam. Kod lama tetap berfungsi selepas migrasi ini.
ALTER TABLE posts ADD COLUMN khalayak TEXT NOT NULL DEFAULT 'awam' CHECK (khalayak IN ('awam','ahli'));
