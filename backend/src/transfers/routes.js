import express from 'express';
import { transferRepository } from './repository.js';
import {workflowRepository} from './workflow-repository.js';
import { actionBody, listFilters, requestDraft } from './domain.js';
import { integer } from '../warehouse/domain.js';

export function createTransferRouter({ transferStore = transferRepository, workflowReady = () => workflowRepository.ready() } = {}) {
  const router = express.Router();
  router.use(async(req,res,next)=>{try{if(/^\/(stock-requests|transfers)(\/|$)/.test(req.path)&&!['GET','HEAD'].includes(req.method)&&transferStore===transferRepository&&await workflowReady())return res.status(409).json({error:'WORKFLOW_V2_REQUIRED',message:'Quy trình cũ chỉ để tra cứu. Tải lại module Nhập hàng và thao tác theo luồng hai cấp duyệt.'});next();}catch(e){next(e);}});
  function endpoint(method, path, work) {
    router[method](path, async (req, res, next) => {
      try { await work(req, res); } catch (error) { next(error); }
    });
  }
  endpoint('get', '/stock-requests/options', async (req, res) => res.json(await transferStore.options(req.user)));
  endpoint('get', '/stock-requests', async (req, res) => res.json(await transferStore.list(req.user, 'requests', listFilters(req.query, 'requests'))));
  endpoint('get', '/stock-requests/:id', async (req, res) => res.json({ data: await transferStore.getRequest(req.user, integer(req.params.id)) }));
  endpoint('post', '/stock-requests', async (req, res) => {
    const id = await transferStore.saveRequest(req.user, requestDraft(req.body));
    res.status(201).json({ data: await transferStore.getRequest(req.user, id) });
  });
  endpoint('patch', '/stock-requests/:id', async (req, res) => {
    const id = await transferStore.saveRequest(req.user, requestDraft(req.body, true), integer(req.params.id));
    res.json({ data: await transferStore.getRequest(req.user, id) });
  });
  for (const [path, action] of Object.entries({ submit: 'Submit', reject: 'Reject', cancel: 'Cancel' })) {
    endpoint('post', `/stock-requests/:id/${path}`, async (req, res) => {
      const id = integer(req.params.id);
      await transferStore.requestAction(req.user, id, action, actionBody(req.body, path));
      res.json({ data: await transferStore.getRequest(req.user, id) });
    });
  }
  endpoint('get', '/transfers', async (req, res) => res.json(await transferStore.list(req.user, 'transfers', listFilters(req.query, 'transfers'))));
  endpoint('get', '/transfers/:id', async (req, res) => res.json({ data: await transferStore.getTransfer(req.user, integer(req.params.id)) }));
  endpoint('post', '/transfers', async (req, res) => {
    const id = await transferStore.createTransfer(req.user, integer(req.body?.requestId), actionBody(req.body, 'create'));
    res.status(201).json({ data: await transferStore.getTransfer(req.user, id) });
  });
  for (const [path, action] of Object.entries({ approve: 'Approve', dispatch: 'Dispatch', receive: 'Receive', cancel: 'Cancel', incidents: 'Incident', resolve: 'Resolve' })) {
    endpoint('post', `/transfers/:id/${path}`, async (req, res) => {
      const id = integer(req.params.id);
      await transferStore.transferAction(req.user, id, action, actionBody(req.body, action.toLowerCase()));
      res.json({ data: await transferStore.getTransfer(req.user, id) });
    });
  }
  router.use((error, _req, res, next) => {
    const errors = {
      TRANSFER_VALIDATION: [400, 'Dữ liệu cấp hàng chưa hợp lệ. Tối đa 50 sản phẩm và 500 lô trên một phiếu.'],
      WAREHOUSE_VALIDATION: [400, 'Kiểm tra mã, số lượng, lý do, phiên bản và khóa thao tác.'],
      TRANSFER_EMPLOYEE: [400, 'Chọn nhân viên thực tế tại chi nhánh thực hiện.'],
      TRANSFER_FORBIDDEN: [403, 'Bạn chưa có quyền thao tác tại kho này.'],
      TRANSFER_NOT_FOUND: [404, 'Không tìm thấy chứng từ trong phạm vi kho được giao.'],
      TRANSFER_NOT_READY: [503, 'Chuyển và nhận hàng đang chờ triển khai migration 015–016.'],
      TRANSFER_TARGET: [503, 'Database chưa đúng đích module chuyển hàng.'],
    };
    const sqlErrors = {
      55201: [409, 'Kho nguồn hoặc đích chưa sẵn sàng.'], 55202: errors.TRANSFER_EMPLOYEE, 55203: errors.TRANSFER_FORBIDDEN,
      55204: errors.TRANSFER_VALIDATION, 55205: [409, 'Khóa thao tác đã dùng với nội dung khác.'],
      55206: [409, 'Chứng từ đã thay đổi hoặc trạng thái chưa phù hợp. Tải lại chi tiết trước khi tiếp tục.'],
      55207: errors.TRANSFER_NOT_FOUND, 55208: [409, 'Kho tổng không đủ hàng khả dụng còn hạn để cấp đầy đủ yêu cầu.'],
      55209: [409, 'Hàng/lô thực nhận chưa khớp hoặc còn sự cố. Kiểm tra và ghi nhận sự cố trước khi xử lý tiếp.'],
      55109: [409, 'Kho đang được cập nhật đồng thời. Vui lòng thử lại.'], 1205: [409, 'Có giao dịch đồng thời. Vui lòng thử lại.'],
      2627: [409, 'Chứng từ hoặc khóa thao tác đã tồn tại.'], 2601: [409, 'Chứng từ hoặc khóa thao tác đã tồn tại.'],
    };
    const mapped = errors[error.code] ?? sqlErrors[error.number];
    if (!mapped) return next(error);
    res.status(mapped[0]).json({ error: errors[error.code] ? error.code : `TRANSFER_SQL_${error.number}`, message: mapped[1] });
  });
  return router;
}
