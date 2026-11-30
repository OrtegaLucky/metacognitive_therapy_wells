-- Цветовая тема приложения: lime («Лайм») или sky («Ночное небо»)
ALTER TABLE profile ADD COLUMN theme TEXT NOT NULL DEFAULT 'lime';
