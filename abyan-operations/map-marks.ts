import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Express } from 'express';
import { rooms, type Account, type MapMark, type MapPoint, type Room } from './model.ts';
import { fail, required } from './services.ts';
import type { OperationsStore } from './store.ts';

type Audience = MapMark['audience'];
const operational = (account: Account) => account.role !== 'admin';

export function registerMapMarks(app: Express, store: OperationsStore) {
  const path = '/api/map-marks';
  function audience(body: unknown, user: Account, accounts: Map<string, Account>, units: ReadonlyMap<string, unknown>): Audience {
    if (!body || typeof body !== 'object') fail(400, 'حدد نطاق المشاركة');
    const { kind, id } = body as { kind?: string; id?: string };
    if (kind === 'private') return { kind };
    if (kind === 'room' && id && (Object.hasOwn(rooms, id) || units.has(id)) && (id === user.room || user.role === 'supervisor')) return { kind, id: id as Room };
    if (kind === 'account' && id) {
      const target = accounts.get(id);
      if (target && operational(target) && (target.room === user.room || user.role === 'supervisor')) return { kind, id, room: target.room };
    }
    fail(403, 'نطاق المشاركة غير متاح لهذا الحساب');
  }
  function visible(mark: MapMark, user: Account, accounts: Map<string, Account>) {
    if (mark.owner === user.id) return true;
    const owner = accounts.get(mark.owner);
    if (!owner) return false;
    const share = mark.audience;
    if (share.kind === 'private') return false;
    const room = share.kind === 'room' ? share.id : share.room;
    if (room !== user.room || (room !== owner.room && owner.role !== 'supervisor')) return false;
    return share.kind === 'room' || share.id === user.id;
  }
  app.get(path + '/targets', (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => ({
      rooms: user.role === 'supervisor' ? [...Object.keys(rooms), ...state.units.keys()] : [user.room],
      accounts: [...state.accounts.values()].filter(account => account.id !== user.id && operational(account) &&
        (account.room === user.room || user.role === 'supervisor')),
    })));
  });
  app.get(path, (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => [...state.mapMarks.values()].filter(mark => visible(mark, user, state.accounts))));
  });
  app.post(path, (req, res) => {
    const user: Account = res.locals.user;
    const { points, color, importId } = req.body;
    const name = required(req.body.name, 'اسم العنصر', 100);
    if (!Array.isArray(points) || points.length > 150 || (points.length !== 1 && points.length < 3) ||
        points.some(point => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite) ||
          point[0] < 12.6 || point[0] > 15.05 || point[1] < 44.65 || point[1] > 47.55) ||
        (points.length > 1 && new Set(points.map(point => point.join(','))).size < 3)) fail(400, 'إحداثيات العنصر غير صالحة');
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) fail(400, 'لون العنصر غير صالح');
    if (importId !== undefined && (typeof importId !== 'string' || !/^[a-f0-9-]{36}$/i.test(importId))) fail(400, 'معرّف الاستيراد غير صالح');
    const saved = store.update(state => {
      const prior = importId && [...state.mapMarks.values()].find(mark => mark.owner === user.id && mark.importId === importId);
      if (prior) return prior;
      const mark: MapMark = { id: randomUUID(), owner: user.id, name, points: points as MapPoint[], color,
        audience: audience(req.body.audience, user, state.accounts, state.units), ...(importId ? { importId } : {}) };
      state.mapMarks.set(mark.id, mark);
      return mark;
    });
    res.status(201).json(saved);
  });
  function owned(req: Request, res: Response, next: NextFunction) {
    const mark = store.read(state => state.mapMarks.get(req.params.id));
    if (!mark || mark.owner !== res.locals.user.id) fail(404, 'العنصر غير متاح للتعديل');
    next();
  }
  app.patch(path + '/:id', owned, (req, res) => {
    const updated = store.update(state => {
      const mark = state.mapMarks.get(req.params.id)!;
      mark.audience = audience(req.body.audience, res.locals.user, state.accounts, state.units);
      return mark;
    });
    res.json(updated);
  });
  app.delete(path + '/:id', owned, (req, res) => {
    store.update(state => state.mapMarks.delete(req.params.id));
    res.sendStatus(204);
  });
}

