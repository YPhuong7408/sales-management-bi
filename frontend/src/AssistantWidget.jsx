import { formatSourceLabel } from './sourceLabel.mjs';
import './assistant.css';
import {analyticsView} from './AnalyticsView.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { IconClose, IconMessage, IconSparkles } from './components/Icons.jsx';

const QUICK_PROMPTS = [
  'Chuẩn bị hàng cho Noel',
  'Ưu tiên nhập gì?',
  'So sánh bán nhanh và bán chậm',
  'Hàng sắp hết hạn',
];

export default function AssistantWidget({ open, setOpen }) {
  const local=import.meta.env.DEV&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const [source,setSource]=useState(analyticsView==='live'?'auto':analyticsView);
  const log=useRef(null);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Bạn cần kiểm tra kho nào? Hãy nhập mã hàng hoặc chi nhánh, ví dụ “VM-REF-001 tại CN01 còn bao nhiêu?”'+(local?' Chọn nguồn kho phù hợp bên dưới.':''),
    },
  ]);

  useEffect(()=>{
    const panel=log.current;
    if(panel?.lastElementChild)panel.scrollTop=panel.lastElementChild.offsetTop;
  },[open,busy,messages]);

  async function ask(text) {
    const q = (text ?? question).trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setQuestion('');
    setBusy(true);
    try {
      const res = await fetch('/api/alerts/assistant', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, mode: 'auto', source }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Không thể xử lý câu hỏi.');
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: data.answer, sections:data.sections, source: formatSourceLabel(data.sourceLabel), engine: data.engine },
      ]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', text: `Lỗi: ${err.message}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="assistant-root">
      {!open && (
        <button type="button" className="assistant-fab" onClick={() => setOpen(true)}>
          <IconMessage size={17} />
          <span>Trợ lý tồn kho</span>
        </button>
      )}
      {open && (
        <section className="assistant-panel" role="dialog" aria-label="Trợ lý tồn kho và xu hướng">
          <header className="assistant-header">
            <span className="assistant-header-title">
              <IconSparkles size={16} />
              <span>Trợ lý Tồn kho &amp; Xu hướng</span>
            </span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Đóng trợ lý">
              <IconClose size={15} />
            </button>
          </header>
          <label className="assistant-source">Nguồn phân tích
            <select value={source} disabled={busy} onChange={e=>{setSource(e.target.value);setMessages(m=>m.slice(0,1));}}>
              <option value="auto">Tồn vận hành · Tốc độ bán tự động</option>
              <option value="operational">Chỉ dữ liệu vận hành</option>
              {local&&<option value="sales25">Kho 25 tháng</option>}
              {local&&<option value="history24">Kho 24 tháng</option>}
            </select>
          </label>
          <div className="assistant-prompts">
            {QUICK_PROMPTS.map((p) => (
              <button key={p} type="button" disabled={busy} onClick={() => ask(p)}>
                {p}
              </button>
            ))}
          </div>
          <div className="assistant-messages" ref={log} role="log" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`assistant-msg assistant-${m.role}`}>
                {m.sections?.length ? m.sections.map((section,index)=>(
                  <div className="assistant-block" key={index}>
                    <strong>{section.title}</strong>
                    {section.lines.map((line,j)=><p key={j}>{formatSourceLabel(line)}</p>)}
                  </div>
                )) : <div style={{ whiteSpace: 'pre-line' }}>{m.role === 'assistant' ? formatSourceLabel(m.text) : m.text}</div>}
                {m.source && (
                  <small className="muted" style={{ display: 'block', marginTop: 4, fontSize: 11 }}>
                    Nguồn: {m.source}
                  </small>
                )}
              </div>
            ))}
            {busy && <div className="assistant-msg assistant-assistant">Đang phân tích dữ liệu…</div>}
          </div>
          <form
            className="assistant-form"
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              aria-label="Câu hỏi về tồn kho" placeholder="Ví dụ: Top 3 hàng bán nhanh tại CN02"
              maxLength={500}
              disabled={busy}
            />
            <button type="submit" disabled={busy || !question.trim()}>
              Gửi
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
