-- Словарь ударений для озвучки: слово (строчными) → то же слово с «+» перед ударной гласной
CREATE TABLE stress_words (
	word TEXT PRIMARY KEY,
	marked TEXT NOT NULL,
	created_at TEXT NOT NULL
);
