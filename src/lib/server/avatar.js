// 3D-модель аватара (GLB с мимикой ARKit) лежит рядом с базой: data/avatar.glb (на сервере — /opt/mct/data/avatar.glb).
// В git не попадает: модель сделана по фото лица — это личные данные. Отдаётся только вошедшему (см. /api/avatar).
import fs from 'node:fs';
import path from 'node:path';

export const avatarFile = () =>
	path.resolve(process.env.AVATAR_PATH || path.join(path.dirname(path.resolve(process.env.DB_PATH || 'data/app.db')), 'avatar.glb'));

export const hasAvatar3d = () => fs.existsSync(avatarFile());
