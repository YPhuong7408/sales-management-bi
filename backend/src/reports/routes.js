import {powerBiConfig} from './powerBi.js';
import {readDwAnalytics} from './dwAnalytics.js';
import express from 'express';
import {reportRepository} from './repository.js';
import {reportColumns,reportCsv,reportFilters,seasonalInventoryFilters} from './domain.js';
export function createReportRouter({reportStore=reportRepository,dwStore=readDwAnalytics}={}){
 const router=express.Router(),run=fn=>async(q,r,next)=>{r.set('Cache-Control','no-store');try{await fn(q,r);}catch(e){next(e);}};
 router.use((q,r,next)=>['GET','HEAD'].includes(q.method)?next():r.status(405).set('Allow','GET, HEAD').json({error:'METHOD_NOT_ALLOWED',message:'Báo cáo chỉ hỗ trợ đọc dữ liệu.'}));
 router.get('/power-bi',powerBiConfig);
 router.get('/dw-analytics',run(async(q,r)=>r.json(await dwStore(q.user,q.query))));
 const options=run(async(q,r)=>r.json({...await reportStore.options(q.user),columns:reportColumns}));router.get('/',options);router.get('/options',options);
 router.get('/inventory/seasonal',run(async(q,r)=>r.json(await reportStore.seasonalInventory(q.user,seasonalInventoryFilters(q.query,q.user)))));
 router.get('/:kind.csv',run(async(q,r)=>{const f=reportFilters(q.query,q.user,q.params.kind),result=await reportStore.read(q.user,f,{exportAll:true});r.set('Content-Type','text/csv; charset=utf-8').set('Content-Disposition',f.kind==='inventory'?'attachment; filename="bao-cao-ton-kho-hien-tai.csv"':`attachment; filename="bao-cao-${f.kind}-${f.from}-${f.to}.csv"`).send(reportCsv(f.kind,result.data));}));
 router.get('/:kind',run(async(q,r)=>r.json(await reportStore.read(q.user,reportFilters(q.query,q.user,q.params.kind)))));
 router.use((e,_q,r,next)=>{const x={REPORT_FILTER:[400,'Kiểm tra loại báo cáo, ngày, danh mục, cách nhóm và phân trang. Ngày đầu và cuối cách nhau tối đa 765 ngày.'],REPORT_FORBIDDEN:[403,'Bạn không có quyền xem báo cáo hoặc chi nhánh này.'],REPORT_TARGET:[503,'Database không đúng đích báo cáo.'],REPORT_TOO_MANY:[413,'Báo cáo có hơn 10.000 dòng; thu hẹp bộ lọc trước khi xuất CSV.']}[e.code]??(e.number===55511?[400,'Chi nhánh hoặc danh mục không tồn tại.']:null);if(!x)return next(e);r.status(x[0]).json({error:e.code??'REPORT_FILTER',message:x[1]});});return router;
}
