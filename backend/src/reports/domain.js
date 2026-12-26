export const reportError=code=>Object.assign(new Error(code),{code});
export const reportKinds=['sales','products','customers','employees','purchases','inventory'];
export function reportFilters(query,user,kind,now=new Date()){
 if(!['Admin','StoreManager','WarehouseManager'].includes(user.role)||(user.location==='Central'&&user.role==='StoreManager'))throw reportError('REPORT_FORBIDDEN');
 if(!reportKinds.includes(kind))throw reportError('REPORT_FILTER');
 if(user.role==='WarehouseManager'&&!['purchases','inventory'].includes(kind))throw reportError('REPORT_FORBIDDEN');
 if(Object.keys(query).some(k=>!['from','to','storeId','categoryId','group','sort','alert','page','pageSize'].includes(k)))throw reportError('REPORT_FILTER');
 const today=new Date(now.getTime()+7*3600000).toISOString().slice(0,10),from=query.from??today.slice(0,8)+'01',to=query.to??today;
 const valid=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!valid(from)||!valid(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>765)throw reportError('REPORT_FILTER');
 const number=(value,max=2147483647)=>{if(typeof value!=='string'||!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)>max)throw reportError('REPORT_FILTER');return Number(value);};
 let storeId=query.storeId==null||query.storeId===''?null:number(query.storeId);
 if(user.role==='WarehouseManager'){if(storeId!==null)throw reportError('REPORT_FORBIDDEN');}
 else if(user.role!=='Admin'){if(!Number.isSafeInteger(user.storeId)||user.storeId<1||(storeId!==null&&storeId!==user.storeId))throw reportError('REPORT_FORBIDDEN');storeId=user.storeId;}
 const group=query.group??'day',sort=query.sort??'revenue',alert=query.alert??'';
 if(!['day','month','quarter','year'].includes(group)||!['revenue',...(kind==='products'?['quantity','slow']:[]),...(kind==='customers'?['inactive']:[])].includes(sort)||!['','low','high','unconfigured','expiring','expired'].includes(alert)||(alert!==''&&kind!=='inventory'))throw reportError('REPORT_FILTER');
 return {kind,from,to,start:new Date(from+'T00:00:00+07:00'),end:new Date(Date.parse(to+'T00:00:00+07:00')+86400000),storeId,categoryId:query.categoryId==null||query.categoryId===''?null:number(query.categoryId),group,sort,alert,page:query.page===undefined?1:number(query.page,1000000),pageSize:query.pageSize===undefined?20:number(query.pageSize,100)};
}
export function seasonalInventoryFilters(query,user,now=new Date()){
 if(!['Admin','StoreManager'].includes(user.role)||(user.location==='Central'&&user.role!=='Admin'))throw reportError('REPORT_FORBIDDEN');
 const allowed=['eventName','eventFrom','eventTo','referenceFrom','referenceTo','storeId','categoryId'];
 if(Object.keys(query).some(k=>!allowed.includes(k))||typeof query.eventName!=='string'||!query.eventName.trim()||query.eventName.trim().length>80)throw reportError('REPORT_FILTER');
 const today=new Date(now.getTime()+7*3600000).toISOString().slice(0,10);
 const valid=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const {eventFrom,eventTo,referenceFrom,referenceTo}=query;
 if(!valid(eventFrom)||!valid(eventTo)||!valid(referenceFrom)||!valid(referenceTo)||eventFrom<today||eventFrom>eventTo||referenceFrom>referenceTo||referenceTo>=today)throw reportError('REPORT_FILTER');
 const eventDays=(Date.parse(eventTo)-Date.parse(eventFrom))/86400000+1,referenceDays=(Date.parse(referenceTo)-Date.parse(referenceFrom))/86400000+1;
 if(eventDays>90||referenceDays>90)throw reportError('REPORT_FILTER');
 const number=value=>{if(typeof value!=='string'||!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)>2147483647)throw reportError('REPORT_FILTER');return Number(value);};
 let storeId=query.storeId==null||query.storeId===''?null:number(query.storeId);
 if(user.role!=='Admin'){if(!Number.isSafeInteger(user.storeId)||user.storeId<1||(storeId!==null&&storeId!==user.storeId))throw reportError('REPORT_FORBIDDEN');storeId=user.storeId;}
 return {eventName:query.eventName.trim(),eventFrom,eventTo,referenceFrom,referenceTo,eventDays,referenceDays,
  referenceStart:new Date(referenceFrom+'T00:00:00+07:00'),referenceEnd:new Date(Date.parse(referenceTo+'T00:00:00+07:00')+86400000),storeId,
  categoryId:query.categoryId==null||query.categoryId===''?null:number(query.categoryId)};
}
export const reportColumns={
 sales:[['period','Kỳ'],['orders','Đơn hoàn tất phù hợp'],['gross','Tiền hàng'],['discount','Giảm giá'],['revenue','Giá trị bán']],
 products:[['sku','Mã sản phẩm'],['name','Sản phẩm'],['category','Danh mục'],['unit','Đơn vị'],['quantity','Lượng bán'],['orders','Đơn phù hợp'],['discount','Giảm giá'],['revenue','Giá trị bán']],
 customers:[['code','Mã khách'],['name','Khách hàng'],['orders','Đơn phù hợp trong kỳ'],['revenue','Giá trị mua trong kỳ'],['firstPurchase','Lần mua đầu trong phạm vi (giờ VN)'],['lastPurchase','Lần mua cuối đến cuối kỳ (giờ VN)'],['daysSincePurchase','Ngày chưa mua đến cuối kỳ'],['segment','Phân loại trong kỳ']],
 employees:[['name','Nhân viên'],['branch','Chi nhánh ghi trên đơn'],['orders','Đơn phù hợp'],['discount','Giảm giá'],['revenue','Giá trị bán']],
 purchases:[['sourceType','Loại nhập'],['code','Chứng từ'],['at','Ngày nhận (giờ VN)'],['source','Kho xuất'],['destination','Kho nhận'],['sku','Mã sản phẩm'],['name','Sản phẩm'],['quantity','Số lượng'],['unit','Đơn vị'],['amount','Giá trị theo giá nhập lưu trên lô']],
 inventory:[['warehouse','Kho'],['sku','Mã sản phẩm'],['name','Sản phẩm'],['unit','Đơn vị'],['onHand','Ghi sổ'],['reserved','Giữ chỗ'],['shipping','Đang giao'],['available','Khả dụng'],['usable','Còn hạn xuất'],['minimum','Ngưỡng thấp'],['maximum','Ngưỡng cao'],['expiring','Sắp hết hạn'],['expired','Đã hết hạn']],
};
export function reportCsv(kind,rows){const cell=v=>'"'+String(v??'').replace(/^(\s*[=+@\-]|[\t\r\n])/,"'$&").replaceAll('"','""')+'"';const columns=reportColumns[kind];return '\ufeff'+[columns.map(([,label])=>label),...rows.map(r=>columns.map(([key])=>{const v=r[key];if(key==='sourceType')return {Transfer:'Nhận từ kho tổng',CentralIntake:'Nhập kho tổng (Vinamilk)'}[v]??v;if(key==='segment')return {New:'Mua lần đầu trong kỳ',Returning:'Quay lại trong kỳ',NoPurchase:'Không mua theo bộ lọc trong kỳ',Never:'Chưa có đơn hoàn tất',Anonymous:'Khách lẻ'}[v]??v;if(['at','firstPurchase','lastPurchase'].includes(key)&&v)return new Date(v).toLocaleString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});return v;}))].map(r=>r.map(cell).join(',')).join('\r\n');}
