// Pure domain logic for 3-mode inventory alerts (fixed, seasonal, auto),
// Vietnam retail holiday calendar, proactive push notifications, and assistant Q&A.

export const RETAIL_EVENTS = [
  { code: 'NOEL', name: 'Giáng sinh (Noel)', month: 12, day: 24, durationDays: 7, multiplier: 1.25, keywords: ['socola', 'chocolate', 'cacao', 'dâu', 'trái cây', 'sữa chua'], tip: 'Nhu cầu quà tặng & thức uống vị socola, trái cây, sữa chua tăng dịp lễ Giáng sinh.' },
  { code: 'NEW_YEAR', name: 'Tết Dương lịch', month: 1, day: 1, durationDays: 7, multiplier: 1.20, keywords: ['thùng', 'sữa tươi', 'nước giải khát', 'trà'], tip: 'Khách mua theo thùng cho kỳ nghỉ lễ đầu năm dương lịch.' },
  { code: 'TET', name: 'Tết Nguyên Đán (Cao điểm)', month: 2, day: 1, durationDays: 21, multiplier: 1.38, keywords: ['thùng', 'sữa đặc', 'sữa bột', 'sữa tươi', 'nước'], tip: 'Cao điểm lớn nhất năm: ưu tiên sữa thùng, sữa đặc làm bánh/biếu tặng và sữa bột.' },
  { code: 'CHILDREN_DAY', name: 'Quốc tế Thiếu nhi (1/6)', month: 6, day: 1, durationDays: 10, multiplier: 1.22, keywords: ['sữa chua', 'trái cây', 'dâu', 'chuối', 'socola', 'nho'], tip: 'Tăng mạnh các dòng sữa uống liền vị trái cây, sữa chua uống cho trẻ em.' },
  { code: 'SUMMER', name: 'Mùa hè cao điểm (Tháng 6–7)', month: 6, day: 15, durationDays: 30, multiplier: 1.25, keywords: ['nước', 'trà', 'sữa chua', 'trái cây', 'kem'], tip: 'Thời tiết nóng làm tăng tiêu thụ nước giải khát, sữa chua uống và sữa mát.' },
  { code: 'BACK_TO_SCHOOL', name: 'Mùa tựu trường (Tháng 9)', month: 9, day: 5, durationDays: 15, multiplier: 1.22, keywords: ['180ml', '110ml', 'sữa tươi', 'tổ yến', 'dinh dưỡng'], tip: 'Phụ huynh mua sữa hộp 110ml/180ml và sữa dinh dưỡng cho học sinh trở lại trường.' },
  { code: 'MID_AUTUMN', name: 'Tết Trung Thu', month: 9, day: 25, durationDays: 10, multiplier: 1.20, keywords: ['sữa đặc', 'sữa bột', 'thùng', 'trà'], tip: 'Nhu cầu biếu tặng sữa bột, sữa thùng và nguyên liệu làm bánh tăng.' },
];

export function vnToday(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600000);
  return {
    year: vn.getUTCFullYear(),
    month: vn.getUTCMonth() + 1,
    day: vn.getUTCDate(),
    iso: vn.toISOString().slice(0, 10),
    ms: Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()),
  };
}

export function getUpcomingEvents(now = new Date(), horizonDays = 60) {
  const today = vnToday(now);
  const upcoming = [];
  for (const ev of RETAIL_EVENTS) {
    let targetMs = Date.UTC(today.year, ev.month - 1, ev.day);
    let diffDays = Math.round((targetMs - today.ms) / 86400000);
    if (diffDays < -3) {
      targetMs = Date.UTC(today.year + 1, ev.month - 1, ev.day);
      diffDays = Math.round((targetMs - today.ms) / 86400000);
    }
    if (diffDays <= horizonDays) {
      upcoming.push({
        ...ev,
        eventDate: new Date(targetMs).toISOString().slice(0, 10),
        daysUntil: Math.max(0, diffDays),
      });
    }
  }
  return upcoming.sort((a, b) => a.daysUntil - b.daysUntil);
}

export function matchesKeywords(productName, categoryName, keywords = []) {
  if (!keywords?.length) return false;
  const hay = `${productName || ''} ${categoryName || ''}`.toLocaleLowerCase('vi');
  return keywords.some(k => hay.includes(String(k).toLocaleLowerCase('vi')));
}

export function evaluateInventoryAlerts({
  rows,
  mode = 'auto',
  customThreshold = null,
  eventCode = '',
  leadTimeDays = 2,
  safetyDays = 3,
  trends = [],
  now = new Date(),
}) {
  const upcoming = getUpcomingEvents(now, 45);
  const nearestEvent = upcoming[0] ?? null;
  const selectedEvent = RETAIL_EVENTS.find(e => e.code === eventCode) ?? nearestEvent ?? RETAIL_EVENTS[0];
  const coverDays = Math.max(1, Number(leadTimeDays) + Number(safetyDays));

  const evaluated = rows.map(row => {
    const avgDaily = Number(row.avgDailySales || 0);
    const recent7Daily = Number(row.recent7Daily || 0);
    const prevDaily = Number(row.prevDaily || 0);
    const growthPct = prevDaily > 0 ? Math.round(((recent7Daily - prevDaily) / prevDaily) * 100) : 0;
    const usable = Number(row.usable ?? row.available ?? 0);
    const configuredMin = row.configured ? Number(row.minimum ?? 10) : 10;

    // Velocity tier
    const velocityClass = avgDaily <= 0
      ? 'Chưa có lịch sử bán'
      : avgDaily >= 3
        ? 'Bán nhanh'
        : avgDaily >= 0.8
          ? 'Bán trung bình'
          : 'Bán chậm';

    const matchedTrends = trends.filter(t => t.active && matchesKeywords(row.name, row.category, t.keywords));
    const trendBoost = matchedTrends.reduce((m, t) => Math.max(m, Number(t.multiplier || 1)), 1);

    let effectiveThreshold = configuredMin;
    let expectedDemand = 0;
    let reason = '';

    if (mode === 'fixed') {
      effectiveThreshold = customThreshold !== null ? Number(customThreshold) : configuredMin;
      reason = customThreshold !== null
        ? `Áp dụng ngưỡng cố định người dùng nhập (${effectiveThreshold} ${row.unit || 'ĐV'}).`
        : row.configured
          ? `Dùng ngưỡng cố định đã cấu hình cho từng sản phẩm (${effectiveThreshold} ${row.unit || 'ĐV'}).`
          : `Chưa cấu hình ngưỡng riêng; tạm dùng mặc định ${effectiveThreshold}.`;
    } else if (mode === 'seasonal') {
      const eventMatch = matchesKeywords(row.name, row.category, selectedEvent.keywords);
      const boost = eventMatch ? selectedEvent.multiplier : 1 + (selectedEvent.multiplier - 1) * 0.4;
      const baseDaily = avgDaily > 0 ? avgDaily : Math.max(0.5, configuredMin / 7);
      expectedDemand = Math.ceil(baseDaily * selectedEvent.durationDays * boost);
      effectiveThreshold = Math.max(2, Math.ceil(expectedDemand * 0.5));
      reason = `Mùa vụ ${selectedEvent.name} (${selectedEvent.durationDays} ngày, hệ số ×${boost.toFixed(2)}): dự kiến cần ${expectedDemand} ${row.unit || 'ĐV'}.`;
    } else {
      // AUTO mode: velocity-based dynamic threshold + upcoming holiday + active market trends
      const nearHolidayBoost = nearestEvent && nearestEvent.daysUntil <= 21 && matchesKeywords(row.name, row.category, nearestEvent.keywords)
        ? nearestEvent.multiplier
        : 1;
      const growthBoost = growthPct >= 20 ? 1.15 : 1;
      const combinedBoost = Math.max(nearHolidayBoost, trendBoost) * growthBoost;

      if (avgDaily > 0) {
        effectiveThreshold = Math.max(2, Math.ceil(avgDaily * coverDays * combinedBoost));
        expectedDemand = Math.ceil(avgDaily * (coverDays + 7) * combinedBoost);
        const notes = [`Tốc độ bán ${avgDaily.toFixed(2)} ${row.unit || 'ĐV'}/ngày (${velocityClass}) × ${coverDays} ngày phủ tồn`];
        if (nearHolidayBoost > 1) notes.push(`dịp ${nearestEvent.name} (×${nearHolidayBoost})`);
        if (trendBoost > 1) notes.push(`xu hướng "${matchedTrends[0].title}" (×${trendBoost})`);
        if (growthPct >= 20) notes.push(`tăng trưởng +${growthPct}%`);
        reason = notes.join(' · ');
      } else {
        effectiveThreshold = Math.max(2, Math.ceil(configuredMin * Math.max(nearHolidayBoost, trendBoost)));
        expectedDemand = effectiveThreshold;
        reason = matchedTrends.length
          ? `Chưa có lịch sử bán 30 ngày; tăng ngưỡng theo xu hướng "${matchedTrends[0].title}" (×${trendBoost}).`
          : `Chưa có lịch sử bán 30 ngày; dùng ngưỡng nền (${effectiveThreshold}).`;
      }
    }

    const daysOfCover = avgDaily > 0 ? Number((usable / avgDaily).toFixed(1)) : null;
    const alertLevel = usable <= effectiveThreshold
      ? 'red'
      : usable <= Math.ceil(effectiveThreshold * 1.25)
        ? 'yellow'
        : 'green';
    const suggestedOrderQty = alertLevel === 'green'
      ? 0
      : Math.max(0, Math.max(effectiveThreshold * 2, expectedDemand) - usable);

    return {
      ...row,
      avgDailySales: Number(avgDaily.toFixed(2)),
      growthPct,
      velocityClass,
      daysOfCover,
      effectiveThreshold,
      expectedDemand,
      alertLevel,
      suggestedOrderQty,
      matchedTrend: matchedTrends[0]?.title ?? null,
      reason,
    };
  });

  // Sort: Red first, then highest suggestedOrderQty / velocity
  const rank = { red: 0, yellow: 1, green: 2 };
  evaluated.sort((a, b) => rank[a.alertLevel] - rank[b.alertLevel] || b.suggestedOrderQty - a.suggestedOrderQty || b.avgDailySales - a.avgDailySales);

  return {
    mode,
    selectedEvent,
    upcomingEvents: upcoming,
    summary: {
      total: evaluated.length,
      red: evaluated.filter(x => x.alertLevel === 'red').length,
      yellow: evaluated.filter(x => x.alertLevel === 'yellow').length,
      green: evaluated.filter(x => x.alertLevel === 'green').length,
      fastMovers: evaluated.filter(x => x.velocityClass === 'Bán nhanh').length,
      slowMovers: evaluated.filter(x => x.velocityClass === 'Bán chậm').length,
      expiring: evaluated.filter(x => Number(x.expiringQuantity || 0) > 0).length,
      expired: evaluated.filter(x => Number(x.expiredQuantity || 0) > 0).length,
    },
    items: evaluated,
  };
}

export function buildPushNotifications({ evaluated, trends = [], now = new Date() }) {
  const notifications = [];
  const upcoming = getUpcomingEvents(now, 30);

  if (upcoming.length > 0) {
    const ev = upcoming[0];
    const matching = evaluated.items.filter(i => matchesKeywords(i.name, i.category, ev.keywords) && i.alertLevel !== 'green');
    notifications.push({
      id: `event-${ev.code}`,
      type: 'holiday',
      severity: ev.daysUntil <= 7 ? 'high' : 'medium',
      title: `Sắp tới ${ev.name} (còn ${ev.daysUntil} ngày — ${ev.eventDate})`,
      message: `${ev.tip} Hệ thống phát hiện ${matching.length} sản phẩm thuộc nhóm liên quan cần kiểm tra/nhập thêm.`,
      suggestedProducts: matching.slice(0, 3).map(p => `${p.name} (còn ${p.usable}, gợi ý nhập +${p.suggestedOrderQty})`),
    });
  }

  for (const trend of trends.filter(t => t.active)) {
    const matching = evaluated.items.filter(i => matchesKeywords(i.name, i.category, trend.keywords));
    notifications.push({
      id: `trend-${trend.id}`,
      type: 'trend',
      severity: 'medium',
      title: `Xu hướng nổi bật: ${trend.title} (dự kiến ${trend.durationDays} ngày · ×${trend.multiplier})`,
      message: `${trend.note || 'Xu hướng do quản lý ghi nhận.'} Khớp ${matching.length} sản phẩm trong danh mục.`,
      suggestedProducts: matching.slice(0, 3).map(p => `${p.name} (khả dụng ${p.usable}, ngưỡng động ${p.effectiveThreshold})`),
    });
  }

  const organicHot = evaluated.items.filter(i => i.growthPct >= 20 && i.avgDailySales > 0).slice(0, 3);
  if (organicHot.length > 0) {
    notifications.push({
      id: 'organic-growth',
      type: 'velocity',
      severity: 'medium',
      title: `Phát hiện ${organicHot.length} sản phẩm tăng tốc bán mạnh trong 7 ngày qua`,
      message: organicHot.map(p => `${p.name} (+${p.growthPct}%, ${p.avgDailySales}/ngày)`).join(' · '),
      suggestedProducts: organicHot.map(p => `${p.name}: còn ${p.usable}, gợi ý nhập +${p.suggestedOrderQty}`),
    });
  }

  if (evaluated.summary.red > 0 || evaluated.summary.expiring > 0) {
    notifications.push({
      id: 'stock-critical',
      type: 'stock',
      severity: 'high',
      title: `Cảnh báo tồn kho tự động: ${evaluated.summary.red} dòng dưới ngưỡng động`,
      message: `Có ${evaluated.summary.red} mặt hàng mức Đỏ, ${evaluated.summary.yellow} mức Vàng và ${evaluated.summary.expiring} mặt hàng sắp hết hạn trong 7 ngày.`,
      suggestedProducts: evaluated.items.filter(i => i.alertLevel === 'red').slice(0, 3).map(p => `${p.name} (tồn ${p.usable} / ngưỡng ${p.effectiveThreshold})`),
    });
  }

  return notifications;
}

const normalize = value => String(value ?? '').toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim();
const qty = value => Number(value).toLocaleString('vi-VN', {maximumFractionDigits:2});

export function answerAssistantQuestion({question,evaluated,trends=[],sourceLabel,now=new Date(),usedSimulation=false}) {
  const q = normalize(question);
  const sections = [];
  const add = (title,...lines) => sections.push({title,lines});
  let highlights = [];
  const finish = () => ({
    engine:'sql-analytics-rule-engine', sourceLabel, sections,
    answer:sections.map(s=>[s.title,...s.lines].join('\n')).join('\n\n'),
    recommended:highlights.filter(p=>p.alertLevel==='red'&&p.avgDailySales>0).map(({productId,sku,name,warehouseName,usable,avgDailySales,effectiveThreshold,suggestedOrderQty,velocityClass})=>
      ({productId,sku,name,warehouseName,usable,avgDailySales,effectiveThreshold,suggestedOrderQty,velocityClass})),
  });

  const branch = q.match(/\b(?:cn|chi nhanh) *(\d+)\b/);
  const warehouse = branch ? 'CN'+branch[1].padStart(2,'0') : /\b(kho tong|kt01)\b/.test(q) ? 'KT01' : null;
  const sku = q.match(/\bvm *ref *(\d+)\b/);
  const vnm = q.match(/\bvnm *(\d+)\b/);
  const code = sku ? 'VM-REF-'+sku[1].padStart(3,'0') : vnm ? 'VNM'+vnm[1].padStart(4,'0') : null;
  const keyword = q.match(/\b(sua chua|sua tuoi|sua bot|sua dac|socola|chocolate|chuoi|trai cay|dau tay|optimum|yoko|vinamilk green farm)\b/)?.[1];
  let rows=evaluated.items.filter(p=>(!warehouse||p.warehouseCode===warehouse) &&
    (code ? p.sku===code : !keyword || normalize(p.name+' '+p.category).includes(keyword)));
  if (!rows.length) {
    add('Chưa tìm thấy dữ liệu phù hợp','Kiểm tra lại mã sản phẩm hoặc kho trong phạm vi được phân quyền.');
    return finish();
  }
  const label = p => [p.warehouseCode||p.warehouseName,p.sku,p.name].filter(Boolean).join(' · ');
  const unit = p => p.unit||'đơn vị';
  const take = Math.min(5, Math.max(1,Number(q.match(/\btop *(\d+)/)?.[1]||3)));
  const event = /noel|giang sinh/.test(q) ? 'NOEL' : /tet duong/.test(q) ? 'NEW_YEAR' : /\btet\b/.test(q) ? 'TET' : null;
  const season = event || /\ble\b|mua vu|su kien|sap toi|xu huong|trend/.test(q);
  const expiry = /het han|can date|hsd|han dung|qua han/.test(q);
  const velocity = /ban nhanh|ban cham|ban chay|toc do|so sanh/.test(q);
  const intake = /nhap|bo sung|cap hang|dat hang/.test(q);
  const noStock = rows.every(p=>Number(p.stock??p.usable)===0);
  const scope = warehouse ? ' tại '+warehouse : '';
  if (expiry) {
    const expired=rows.filter(p=>p.expiredQuantity>0);
    const soon=rows.filter(p=>p.expiringQuantity>0);
    highlights=rows.filter(p=>p.expiredQuantity>0||p.expiringQuantity>0)
      .sort((a,b)=>b.expiredQuantity-a.expiredQuantity||b.expiringQuantity-a.expiringQuantity).slice(0,take);
    add('Hạn sử dụng'+scope,noStock?'Chưa ghi nhận tồn để kiểm tra hạn dùng.':
      expired.length+' dòng sản phẩm–kho đã hết hạn, '+soon.length+' dòng có hàng đến hạn trong 7 ngày.');
    for(const p of highlights) add(label(p),'Đã hết hạn '+qty(p.expiredQuantity)+' '+unit(p)+' · Sắp hết hạn '+qty(p.expiringQuantity)+' '+unit(p));
    if(highlights.length)add('Ưu tiên xử lý','Tách hàng quá hạn khỏi khu bán. Với hàng còn hạn, xuất lô có hạn dùng gần nhất trước.');
    return finish();
  }
  if (season) {
    const events=getUpcomingEvents(now,event?366:45).filter(e=>!event||e.code===event).slice(0,2);
    if(events.length) add('Kế hoạch mùa vụ',...events.map(e=>e.name+' · Mốc kế hoạch '+e.eventDate.split('-').reverse().join('/')+' · Hệ số dự kiến ×'+qty(e.multiplier)));
    const signals=trends.filter(t=>t.active).slice(0,2);
    if(signals.length)add('Tín hiệu do quản lý thiết lập',...signals.map(t=>t.title));
    if(event&&events.length&&!code&&!keyword) rows=rows.filter(p=>matchesKeywords(p.name,p.category,events[0].keywords));
    if(!rows.length){add('Chưa đủ căn cứ','Không có sản phẩm phù hợp nhóm mùa vụ trong kho đã chọn.');return finish();}
    if(!intake&&!velocity&&!/chuan bi/.test(q)){
      add('Bước tiếp theo','Đối chiếu sức bán và hạn dùng trước khi tăng lượng nhập. Hệ số mùa vụ là giả định lập kế hoạch.');
      return finish();
    }
  }
  if(velocity){
    const sales=rows.filter(p=>p.avgDailySales>0).sort((a,b)=>b.avgDailySales-a.avgDailySales);
    const slow=/ban cham/.test(q), both=slow&&/nhanh|so sanh/.test(q);
    const groups=both?['Bán nhanh','Bán chậm']:[slow?'Bán chậm':'Bán nhanh'];
    for(const group of groups){
      const matches=sales.filter(p=>p.velocityClass===group);
      if(group==='Bán chậm')matches.reverse();
      const top=matches.slice(0,both?2:take);
      highlights.push(...top);
      add(group+scope, ...(!top.length?['Chưa có dòng đạt tiêu chí.']:top.map(p=>label(p)+' · '+qty(p.avgDailySales)+' '+unit(p)+'/ngày · Ngưỡng '+qty(p.effectiveThreshold)+' '+unit(p))));
    }
    add('Cách đọc','Bình quân 30 ngày đến lần bán cuối. Bán nhanh từ 3 đơn vị/ngày, bán chậm dưới 0,8 và có phát sinh bán.');
    return finish();
  }
  if (!intake&&!season&&!code&&!keyword&&!warehouse&&!/ton|kho|hang|nguong|canh bao|sap het|rui ro/.test(q)) {
    add('Tôi có thể tra cứu tồn kho','Hãy nêu mã hàng, kho hoặc vấn đề cần kiểm tra. Ví dụ “VM-REF-001 tại CN01 còn bao nhiêu?”');
    return finish();
  }
  if(noStock){
    add('Chưa ghi nhận hàng tồn'+scope,code||keyword?'Không có lượng tồn cho sản phẩm đã chọn.':'Tất cả dòng trong phạm vi đang có tồn ghi sổ bằng 0.');
    add('Cần xác minh','Kiểm tra phiếu nhập đã xác nhận và phiếu chuyển đã thực nhận. Chưa nên đặt hàng chỉ dựa vào số 0.');
    return finish();
  }
  const low=rows.filter(p=>p.alertLevel==='red').sort((a,b)=>
    (a.daysOfCover??Infinity)-(b.daysOfCover??Infinity)||b.suggestedOrderQty-a.suggestedOrderQty);
  const lookup=(code||keyword)&&!intake;
  const candidates=low.filter(p=>p.avgDailySales>0);
  // A short runway is worth monitoring even when the stock is above the reorder point.
  const watchOnly=!lookup&&!candidates.length;
  const selected=lookup?rows:watchOnly?rows.filter(p=>p.avgDailySales>0&&p.daysOfCover!=null)
    .sort((a,b)=>a.daysOfCover-b.daysOfCover):candidates;
  highlights=selected.slice(0,take);
  add(lookup?'Tồn có thể xuất'+scope:'Ưu tiên bổ sung'+scope,
    lookup?('Khớp '+rows.length+' dòng sản phẩm–kho.'):(low.length+' trên '+rows.length+' dòng ở mức hoặc dưới ngưỡng.'),
    ...(selected.length>take?['Hiển thị '+take+' dòng đầu. Thêm mã kho hoặc mã hàng để thu hẹp.']:[]));
  if(!lookup&&low.length>candidates.length)add('Chưa đủ lịch sử bán',(low.length-candidates.length)+' dòng thiếu số liệu bán gần đây. Kiểm tra định mức và đơn đang giao trước khi quyết định.');
  if(watchOnly&&highlights.length)add('Theo dõi, chưa cần nhập','Trong nhóm có lịch sử bán, các mặt hàng sau có số ngày dự trữ thấp nhất nhưng vẫn trên ngưỡng.');
  for(const p of highlights){
    const info=['Có thể xuất '+qty(p.usable)+' '+unit(p)+' · Ngưỡng '+qty(p.effectiveThreshold)+' '+unit(p)];
    if(p.avgDailySales>0)info.push('Bán '+qty(p.avgDailySales)+'/ngày · Đủ khoảng '+qty(p.daysOfCover)+' ngày');
    if(!lookup&&!watchOnly&&p.suggestedOrderQty>0)info.push('Đề xuất thêm '+qty(p.suggestedOrderQty)+' '+unit(p));
    add(label(p),...info);
  }
  if(!lookup&&!watchOnly&&highlights.length)add('Trước khi đặt hàng',usedSimulation?'Đây là ước tính mô phỏng. Đối chiếu tồn hiện tại và hàng đang chuyển trước khi lập phiếu.':'Đối chiếu hàng đang chuyển và hạn sử dụng trước khi lập phiếu.');
  return finish();
}
