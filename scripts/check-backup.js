// Проверка копии базы: открывается ли ключом DB_KEY и сколько в ней строк. Ничего не пишет.
// Запуск: node --env-file=/opt/mct/.env scripts/check-backup.js /путь/к/копии.db
import Database from 'better-sqlite3-multiple-ciphers';

const file = process.argv[2];
if (!file) {
	console.error('Укажите файл копии');
	process.exit(1);
}
const db = new Database(file, { readonly: true, fileMustExist: true });
db.pragma("cipher='sqlcipher'");
db.pragma('legacy=4');
db.pragma(`key='${process.env.DB_KEY ?? ''}'`);
const n = (t) => db.prepare(`SELECT count(*) AS n FROM "${t}"`).get().n;
const p = db.prepare('SELECT current_stage, started_at FROM profile WHERE id = 1').get();
console.log(
	`[check] открывается ключом; этап ${p.current_stage}, практика с ${p.started_at}; записей в дневнике ${n('journal_entries')}, ` +
		`убеждений ${n('beliefs')}, экспериментов ${n('experiments')}, разборов ${n('stage_reviews')}`
);
db.close();
