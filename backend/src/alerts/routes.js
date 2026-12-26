import express from 'express';
import { alertsRepository } from './repository.js';
import { RETAIL_EVENTS } from './domain.js';

export function createAlertsRouter({ alertStore = alertsRepository } = {}) {
  const router = express.Router();
  const run = fn => async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try { await fn(req, res); } catch (error) { next(error); }
  };
  const managerOnly = (req, res, next) =>
    ['Admin', 'StoreManager', 'WarehouseManager'].includes(req.user.role)
      ? next()
      : res.status(403).json({ error: 'FORBIDDEN', message: 'Chỉ Admin hoặc Quản lý được chỉnh sửa xu hướng cảnh báo.' });

  const sourceOf=(req,value)=>{
    if(process.env.NODE_ENV!=='production'&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      &&['sales25','history24'].includes(value))return value;
    return ['operational','simulation'].includes(value)?value:'auto';
  };

  router.get('/events', (_req, res) => res.json({ data: RETAIL_EVENTS }));

  router.get('/inventory', run(async (req, res) => {
    const mode = ['auto', 'fixed', 'seasonal'].includes(req.query.mode) ? req.query.mode : 'auto';
    const source = sourceOf(req,req.query.source);
    const customThreshold = req.query.customThreshold !== undefined && req.query.customThreshold !== ''
      ? Number(req.query.customThreshold)
      : null;
    if (customThreshold !== null && (!Number.isInteger(customThreshold) || customThreshold < 0 || customThreshold > 1000000)) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Ngưỡng cố định phải là số nguyên không âm.' });
    }
    const leadTimeDays = req.query.leadTimeDays ? Number(req.query.leadTimeDays) : 2;
    const safetyDays = req.query.safetyDays ? Number(req.query.safetyDays) : 3;
    if (!Number.isInteger(leadTimeDays) || leadTimeDays < 0 || leadTimeDays > 30 || !Number.isInteger(safetyDays) || safetyDays < 1 || safetyDays > 60) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Ngày giao hàng (0–30) hoặc ngày dự phòng (1–60) không hợp lệ.' });
    }
    const warehouseId = req.query.warehouseId && /^\d+$/.test(req.query.warehouseId) ? Number(req.query.warehouseId) : null;
    const result = await alertStore.evaluate(req.user, {
      mode,
      source,
      customThreshold,
      eventCode: typeof req.query.eventCode === 'string' ? req.query.eventCode : '',
      leadTimeDays,
      safetyDays,
      warehouseId,
    });
    res.json(result);
  }));

  router.get('/push', run(async (req, res) => {
    const source = sourceOf(req,req.query.source);
    res.json(await alertStore.push(req.user, { source }));
  }));

  router.get('/trends', run(async (_req, res) => {
    res.json({ data: alertStore.listTrends() });
  }));

  router.post('/trends', managerOnly, run(async (req, res) => {
    const { title, keywords, multiplier = 1.35, durationDays = 30, note = '' } = req.body ?? {};
    const kwList = Array.isArray(keywords)
      ? keywords
      : typeof keywords === 'string' ? keywords.split(',').map(s => s.trim()).filter(Boolean) : [];
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 150 || !kwList.length ||
      typeof multiplier !== 'number' || !Number.isFinite(multiplier) || multiplier < 1 || multiplier > 5 ||
      !Number.isInteger(durationDays) || durationDays < 1 || durationDays > 180) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Nhập tiêu đề xu hướng, ít nhất 1 từ khóa sản phẩm, hệ số 1–5 và số ngày 1–180.' });
    }
    res.status(201).json({ data: alertStore.addTrend({ title, keywords: kwList, multiplier, durationDays, note: String(note || '') }) });
  }));

  router.patch('/trends/:id', managerOnly, run(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || typeof req.body?.active !== 'boolean') {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Mã xu hướng hoặc trạng thái không hợp lệ.' });
    }
    const updated = alertStore.toggleTrend(id, req.body.active);
    if (!updated) return res.status(404).json({ error: 'NOT_FOUND', message: 'Không tìm thấy xu hướng.' });
    res.json({ data: updated });
  }));

  router.delete('/trends/:id', managerOnly, run(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'VALIDATION_ERROR' });
    if (!alertStore.deleteTrend(id)) return res.status(404).json({ error: 'NOT_FOUND', message: 'Không tìm thấy xu hướng.' });
    res.status(204).end();
  }));

  router.post('/assistant', run(async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length > 500) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Nhập câu hỏi (tối đa 500 ký tự).' });
    }
    const mode = ['auto', 'fixed', 'seasonal'].includes(req.body?.mode) ? req.body.mode : 'auto';
    const source=sourceOf(req,req.body?.source);
    res.json(await alertStore.ask(req.user, { question, mode, source }));
  }));

  return router;
}
