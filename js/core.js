
// ====================== CORE (không dùng DOM) ======================
const ADJ_SHEET = "BK ĐIỀU CHỈNH";
const FIELD_HEADERS = {
  stt:"stt", cn:"chi nhánh", gh:"tên gian hàng", so:"số hóa đơn / chứng từ", ngay:"ngày", ky:"kỳ thuế",
  ncc:"nhà cung cấp", mst:"mst", loai:"loại chứng từ", tien:"tiền chưa thuế", thue:"tiền thuế", tong:"tổng thanh toán",
  tt:"tình trạng kê khai", kykk:"kỳ kê khai", ngaykk:"ngày kê khai", gc:"ghi chú"
};
const MONTHS = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};

const xesc = s => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const xunesc = s => String(s ?? "").replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16)))
  .replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&lt;/g,"<").replace(/&gt;/g,">")
  .replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&");
const attr = (tag, name) => { const m = tag.match(new RegExp("\\s" + name.replace(":","\\:") + '="([^"]*)"')); return m ? xunesc(m[1]) : null; };
const normH = s => String(s||"").normalize("NFC").toLowerCase().replace(/\s+/g," ").trim();
const colIdx = c => { let n=0; for (const ch of c) n = n*26 + ch.charCodeAt(0)-64; return n; };
const colLet = n => { let s=""; while(n>0){ const m=(n-1)%26; s=String.fromCharCode(65+m)+s; n=Math.floor((n-1)/26);} return s; };
const toSerial = (y,m,d) => Math.round((Date.UTC(y,m-1,d) - Date.UTC(1899,11,30))/864e5);
const fromSerial = n => { const dt = new Date(Date.UTC(1899,11,30) + Math.round(n)*864e5); return {y:dt.getUTCFullYear(), m:dt.getUTCMonth()+1, d:dt.getUTCDate()}; };
const pad2 = n => String(n).padStart(2,"0");
const fmtDate = o => o ? `${pad2(o.d)}/${pad2(o.m)}/${o.y}` : "";
const parseDateVN = s => { const m = String(s||"").match(/^\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\s*$/); return m ? {d:+m[1], m:+m[2], y:+m[3]} : null; };
const fmtN = n => (n==null || isNaN(n)) ? "" : Math.round(n).toLocaleString("vi-VN");
function parseMoney(s){
  if (s==null) return null;
  if (typeof s === "number") return s;
  s = String(s).trim(); if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^[-−–]/.test(s);
  const d = s.replace(/[^\d]/g,""); if (!d) return null;
  const n = parseInt(d,10); return neg ? -n : n;
}
const kyOf = (m,y) => `T${pad2(m)}/${y}`;
const prevKy = (m,y) => m===1 ? kyOf(12,y-1) : kyOf(m-1,y);
// Chuẩn hóa số HĐ (một số PDF TikTok bị mất chữ "E" in hoa khi trích text)
function normInvNo(s){
  s = String(s||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
  if (/^VNC/.test(s)) s = "VNE" + s.slice(2);
  return s;
}
const digitsOf = s => String(s||"").replace(/\D/g,"");

// ---------- PDF ----------
async function pdfToText(data){
  const doc = await pdfjsLib.getDocument({data}).promise;
  let out = "";
  for (let p=1; p<=doc.numPages; p++){
    const tc = await (await doc.getPage(p)).getTextContent();
    out += tc.items.map(i => i.str + (i.hasEOL ? "\n" : " ")).join("") + "\n";
  }
  return out;
}

function parseInvoiceText(text, fileName, ctx){
  ctx = ctx || {};
  const warn = [];
  const T = text.replace(/\u00a0/g," ").replace(/[\u0000-\u0008\u000b-\u001f]/g,"");
  const MONEY = "(\\(?-?[\\d.,]+\\)?)\\s*₫";
  // Số hóa đơn
  const cands = [...T.matchAll(/\b([A-Z]{2,8}\d{12,})\b/g)].map(m => normInvNo(m[1]));
  let labelled = null;
  const ml = T.match(/(?:invoice|credit\s*note|debit\s*note|adjustment)[^\n:]{0,25}?(?:number|no\.?)\s*:\s*([A-Z0-9\-]+)/i);
  if (ml && /^[A-Z]{2,8}\d{12,}$/.test(normInvNo(ml[1]))) labelled = normInvNo(ml[1]);
  const fnm = String(fileName||"").toUpperCase().match(/([A-Z]{2,8}\d{12,})/);
  const fromFile = fnm ? normInvNo(fnm[1]) : null;
  let so = labelled || cands[0] || null;
  if (fromFile && (!so || digitsOf(fromFile) === digitsOf(so))) so = fromFile;
  if (!so) warn.push("Không đọc được số hóa đơn");
  // Ngày
  let ngay = null;
  const dateRe = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/;
  const md = T.match(/(?:invoice|credit\s*note|issue)[^\n:]{0,10}date\s*:\s*([^\n]+)/i);
  const tryDate = s => { if(!s) return null; let m = s.match(dateRe); if (m && MONTHS[m[1].toLowerCase()]) return {d:+m[2], m:MONTHS[m[1].toLowerCase()], y:+m[3]};
    m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/); if (m) return {d:+m[1], m:+m[2], y:+m[3]}; return null; };
  ngay = tryDate(md && md[1]) || tryDate(T);
  if (!ngay) warn.push("Không đọc được ngày");
  // Nhà cung cấp
  const mm = T.match(/Tax\s*Registration\s*Number\s*:?\s*(\d{6,})/i) || T.match(/Registration[^\n:]*:\s*(\d{6,})/i);
  const mst = mm ? mm[1] : null;
  let ncc = (mst && ctx.suppliers && ctx.suppliers[mst]) || null;
  if (!ncc){
    const ma = T.match(/([^\n]+)\n\s*Address\s*:/i);
    if (ma) ncc = ma[1].trim();
    if (so && /^TOK/.test(so)) ncc = ncc || "Tokgistic Pte. Ltd.";
  }
  // Số tiền
  const grab = re => { const m = T.match(re); return m ? parseMoney(m[1]) : null; };
  let sub = grab(new RegExp("Subtotal[^\\n]*?" + MONEY, "i"));
  let tax = grab(new RegExp("Total\\s*Tax[^\\n]*?" + MONEY, "i"));
  let tot = grab(new RegExp("Total\\s*Amount[^\\n]*?" + MONEY, "i"));
  const lines = [];
  for (const ln of T.split("\n")){
    const m = ln.match(/^\s*-?\s*(.+?)\s+(\(?-?[\d.,]+\)?)₫\s+(\(?-?[\d.,]+\)?)₫\s+(\(?-?[\d.,]+\)?)₫\s*$/);
    if (m && !/total|subtotal/i.test(m[1])) lines.push({desc:m[1].trim(), excl:parseMoney(m[2]), tax:parseMoney(m[3]), incl:parseMoney(m[4])});
  }
  const sumLines = lines.reduce((a,l)=>a+(l.excl||0),0);
  if (sub==null && lines.length) sub = sumLines;
  if (tax==null) tax = lines.length ? lines.reduce((a,l)=>a+(l.tax||0),0) : 0;
  if (sub==null && tot!=null) sub = tot - tax;
  if (tot==null && sub!=null) tot = sub + tax;
  if (sub==null) warn.push("Không đọc được số tiền");
  if (lines.length && sub!=null && Math.abs(sumLines) !== Math.abs(sub)) warn.push(`Tổng các dòng (${fmtN(sumLines)}) ≠ Subtotal (${fmtN(sub)})`);
  // Loại chứng từ
  const isCN = (so && /CN\d/.test(so)) || /credit\s*note|adjustment\s*(invoice|note)/i.test(T) || (sub!=null && sub<0);
  if (isCN && sub>0){ sub=-sub; tax=-Math.abs(tax||0); tot=-Math.abs(tot||0); }
  // HĐ gốc (cho chứng từ điều chỉnh)
  let goc = null;
  if (isCN){ const o = cands.find(c => digitsOf(c) !== digitsOf(so)); if (o) goc = o; }
  return {so, ngay, mst, ncc, sub, tax, tot, lines, isCN, goc, warn};
}

// ---------- XLSX đọc ----------
function joinPath(baseDir, target){
  if (target.startsWith("/")) return target.slice(1);
  const parts = (baseDir + target).split("/"); const out = [];
  for (const p of parts){ if (p==="..") out.pop(); else if (p!=="." && p!=="") out.push(p); }
  return out.join("/");
}
function parseRels(xml){ const m={}; for (const r of xml.matchAll(/<Relationship\b[^>]*\/?>/g)){ m[attr(r[0],"Id")] = {target:attr(r[0],"Target"), type:attr(r[0],"Type")}; } return m; }
function parseSST(xml){
  const out=[]; for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)){
    let s=""; for (const t of si[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) s += xunesc(t[1]||""); out.push(s);
  } return out;
}
const ROW_RE = /<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
const CELL_RE = /<c\b[^>]*?\br="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
function cellValue(attrs, inner, sst){
  if (inner==null) return null;
  const t = (attrs.match(/\bt="([^"]+)"/)||[])[1];
  if (t==="inlineStr"){ let s=""; for (const m of inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) s+=xunesc(m[1]); return s; }
  const v = (inner.match(/<v>([\s\S]*?)<\/v>/)||[])[1];
  if (v==null) return null;
  if (t==="s") return sst[+v] ?? "";
  if (t==="str" || t==="e") return xunesc(v);
  if (t==="b") return v==="1";
  const n = parseFloat(v); return isNaN(n) ? xunesc(v) : n;
}
function readCells(rowInner, sst){
  const cells = {};
  if (!rowInner) return cells;
  for (const c of rowInner.matchAll(CELL_RE)) cells[c[1]] = {attrs:c[3], inner:c[4], v:cellValue(c[3], c[4], sst), s:(c[3].match(/\bs="(\d+)"/)||[])[1]};
  return cells;
}
const parseRef = ref => { const m = ref.match(/^\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/); return {c1:m[1], r1:+m[2], c2:m[3]||m[1], r2:+(m[4]||m[2])}; };

async function loadWorkbook(buf){
  const zip = await JSZip.loadAsync(buf);
  const wbXml = await zip.file("xl/workbook.xml").async("string");
  const wbRels = parseRels(await zip.file("xl/_rels/workbook.xml.rels").async("string"));
  const sstFile = zip.file("xl/sharedStrings.xml");
  const sst = sstFile ? parseSST(await sstFile.async("string")) : [];
  const sheets = [...wbXml.matchAll(/<sheet\b[^>]*?\/>/g)].map((m,i) => ({
    idx:i, tag:m[0], name:attr(m[0],"name"), sheetId:+attr(m[0],"sheetId"), rid:attr(m[0],"r:id"),
    path: joinPath("xl/", wbRels[attr(m[0],"r:id")].target)
  }));
  // Tìm Table có cột "Số hóa đơn"
  let data = null;
  for (const sh of sheets){
    const relPath = sh.path.replace(/([^\/]+)$/, "_rels/$1.rels");
    const rf = zip.file(relPath); if (!rf) continue;
    const rels = parseRels(await rf.async("string"));
    for (const id in rels){
      if (!/\/table$/.test(rels[id].type)) continue;
      const tPath = joinPath(sh.path.replace(/[^\/]+$/,""), rels[id].target);
      const tXml = await zip.file(tPath).async("string");
      const names = [...tXml.matchAll(/<tableColumn\b[^>]*?name="([^"]*)"/g)].map(m=>xunesc(m[1]));
      if (!names.some(n => normH(n).startsWith("số hóa đơn"))) continue;
      const tag = tXml.match(/<table\b[^>]*>/)[0];
      const ref = parseRef(attr(tag,"ref"));
      const cols = {}; names.forEach((n,i) => {
        const h = normH(n);
        for (const k in FIELD_HEADERS){ const fh = FIELD_HEADERS[k]; if (h===fh || (k==="so" && h.startsWith("số hóa đơn"))) cols[k] = colLet(colIdx(ref.c1)+i); }
      });
      const calcF = {}; for (const m of tXml.matchAll(/<tableColumn\b([^>]*?[^\/])>([\s\S]*?)<\/tableColumn>/g)){
        const f = m[2].match(/<calculatedColumnFormula>([\s\S]*?)<\/calculatedColumnFormula>/); if (f) calcF[colLet(colIdx(ref.c1)+names.indexOf(attr("<x"+m[1]+">","name")))] = xunesc(f[1]);
      }
      data = {sheet:sh, tablePath:tPath, tableXml:tXml, tableName:attr(tag,"displayName")||attr(tag,"name"), ref, cols, calcF};
      break;
    }
    if (data) break;
  }
  if (!data) throw new Error("Không tìm thấy bảng (Table) có cột “Số hóa đơn / chứng từ” trong file.");
  const sheetXml = await zip.file(data.sheet.path).async("string");
  const rows = [];
  for (const m of sheetXml.matchAll(ROW_RE)){
    const r = +m[1]; if (r <= data.ref.r1 || r > data.ref.r2) continue;
    const cells = readCells(m[2], sst);
    const rec = {r}; for (const k in data.cols) rec[k] = cells[data.cols[k]] ? cells[data.cols[k]].v : null;
    if (rec.so==null && rec.tien==null) continue;
    rows.push(rec);
  }
  // Sheet bảng kê điều chỉnh đã có (nếu xuất lần trước)
  let prevAdj = null;
  const adjSh = sheets.find(s => s.name === ADJ_SHEET);
  if (adjSh){
    const ax = await zip.file(adjSh.path).async("string");
    prevAdj = {rows:[], ky:null};
    for (const m of ax.matchAll(ROW_RE)){
      const cells = readCells(m[2], sst); const r = +m[1];
      const g = c => cells[c] ? cells[c].v : null;
      if (r===2 && typeof g("A")==="string"){ const k = g("A").match(/Kỳ lập:\s*([^\s—]+)/); if (k) prevAdj.ky = k[1]; }
      if (r>=6 && typeof g("A")==="number" && g("D")){
        prevAdj.rows.push({so:String(g("D")), cn:g("B")||"", gh:g("C")||"", ngay: typeof g("E")==="number" ? fromSerial(g("E")) : parseDateVN(g("E")),
          ky:g("F")||"", ncc:g("G")||"", mst:String(g("H")||""), kykk:g("I")||"", daKK:g("J"), dung:g("K"), note:g("P")||"", src:"sheet"});
      }
    }
  }
  return {zip, wbXml, wbRels, sst, sheets, data, sheetXml, rows, prevAdj};
}

// ---------- XLSX ghi ----------
function cellXml(ref, s, val, f){
  const sa = s!=null ? ` s="${s}"` : "";
  if (f) return `<c r="${ref}"${sa}><f>${xesc(f)}</f>${val!=null && val!=="" ? `<v>${val}</v>` : ""}</c>`;
  if (val==null || val==="") return `<c r="${ref}"${sa}/>`;
  if (typeof val === "number") return `<c r="${ref}"${sa}><v>${val}</v></c>`;
  return `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${xesc(val)}</t></is></c>`;
}
function setCell(rowText, ref, val, f, sOverride){
  const re = new RegExp(`<c\\b[^>]*?\\br="${ref}"([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/c>)`);
  const m = rowText.match(re);
  if (m){
    const s = sOverride ?? (m[1].match(/\bs="(\d+)"/)||[])[1];
    return rowText.replace(m[0], cellXml(ref, s, val, f));
  }
  const col = colIdx(ref.match(/[A-Z]+/)[0]);
  const nc = cellXml(ref, sOverride, val, f);
  if (/\/>$/.test(rowText) && !/<\/row>$/.test(rowText)) return rowText.replace(/\/>$/, `>${nc}</row>`);
  const cells = [...rowText.matchAll(CELL_RE)];
  const after = cells.find(c => colIdx(c[1]) > col);
  if (after) return rowText.replace(after[0], nc + after[0]);
  return rowText.replace(/<\/row>$/, nc + "</row>");
}
function insertStyleItems(xml, tag, items){
  const re = new RegExp(`<${tag}\\b([^>]*?)count="(\\d+)"([^>]*)>`);
  let m = xml.match(re);
  if (!m){
    if (tag!=="numFmts") throw new Error("styles.xml thiếu " + tag);
    xml = xml.replace(/(<styleSheet\b[^>]*>)/, `$1<numFmts count="0"></numFmts>`);
    m = xml.match(re);
  }
  const base = +m[2];
  xml = xml.replace(m[0], `<${tag}${m[1]}count="${base+items.length}"${m[3]}>`);
  xml = xml.replace(`</${tag}>`, items.join("") + `</${tag}>`);
  return {xml, base};
}
function addStyles(xml){
  const F = "Times New Roman";
  let r = insertStyleItems(xml, "fonts", [
    `<font><b/><sz val="16"/><color rgb="FF00703C"/><name val="${F}"/><family val="1"/></font>`,
    `<font><i/><sz val="11"/><color rgb="FF404040"/><name val="${F}"/><family val="1"/></font>`,
    `<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="${F}"/><family val="1"/></font>`,
    `<font><sz val="12"/><color rgb="FF000000"/><name val="${F}"/><family val="1"/></font>`,
    `<font><b/><sz val="12"/><color rgb="FF000000"/><name val="${F}"/><family val="1"/></font>`
  ]); xml = r.xml; const fT=r.base, fI=r.base+1, fH=r.base+2, fN=r.base+3, fB=r.base+4;
  r = insertStyleItems(xml, "fills", [
    `<fill><patternFill patternType="solid"><fgColor rgb="FF00703C"/><bgColor indexed="64"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="FFE2EFDA"/><bgColor indexed="64"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill>`
  ]); xml = r.xml; const flH=r.base, flT=r.base+1, flY=r.base+2;
  const bc = `<color rgb="FFA6A6A6"/>`;
  r = insertStyleItems(xml, "borders", [`<border><left style="thin">${bc}</left><right style="thin">${bc}</right><top style="thin">${bc}</top><bottom style="thin">${bc}</bottom><diagonal/></border>`]);
  xml = r.xml; const bT = r.base;
  const ids = [...xml.matchAll(/numFmtId="(\d+)"/g)].map(m=>+m[1]);
  const n0 = Math.max(200, ...ids) + 1;
  r = insertStyleItems(xml, "numFmts", [
    `<numFmt numFmtId="${n0}" formatCode="+#,##0;[Red]\\-#,##0;0"/>`,
    `<numFmt numFmtId="${n0+1}" formatCode="dd/mm/yyyy"/>`,
    `<numFmt numFmtId="${n0+2}" formatCode="#,##0;[Red]\\-#,##0;0"/>`
  ]); xml = r.xml; const nDiff=n0, nDate=n0+1, nAmt=n0+2;
  const xf = (num, font, fill, border, h, wrap) =>
    `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment${h?` horizontal="${h}"`:""} vertical="center"${wrap?' wrapText="1"':""}/></xf>`;
  const defs = {
    title:   xf(0,fT,0,0,"center"),
    sub:     xf(0,fI,0,0,"center"),
    boldL:   xf(0,fB,0,0,"left"),
    boldR:   xf(0,fB,0,0,"right"),
    pct:     xf(9,fB,flY,bT,"center"),
    head:    xf(0,fH,flH,bT,"center",1),
    txt:     xf(0,fN,0,bT,"left",1),
    txtC:    xf(0,fN,0,bT,"center"),
    date:    xf(nDate,fN,0,bT,"center"),
    amt:     xf(nAmt,fN,0,bT,"right"),
    amtY:    xf(nAmt,fB,flY,bT,"right"),
    diff:    xf(nDiff,fN,0,bT,"right"),
    totL:    xf(0,fB,flT,bT,"center"),
    totA:    xf(nAmt,fB,flT,bT,"right"),
    totD:    xf(nDiff,fB,flT,bT,"right"),
    signB:   xf(0,fB,0,0,"center"),
    signI:   xf(0,fI,0,0,"center"),
  };
  const keys = Object.keys(defs);
  r = insertStyleItems(xml, "cellXfs", keys.map(k=>defs[k])); xml = r.xml;
  const S = {}; keys.forEach((k,i) => S[k] = r.base + i);
  return {xml, S};
}

function buildAdjSheetXml(S, meta, rows){
  const out = []; const merges = [];
  const row = (r, cells, ht) => out.push(`<row r="${r}"${ht?` ht="${ht}" customHeight="1"`:""}>${cells.join("")}</row>`);
  const rG = meta.rateG/100, rT = meta.rateT/100;
  row(1,[cellXml("A1",S.title,"BẢNG KÊ ĐIỀU CHỈNH HÓA ĐƠN DỊCH VỤ NHÀ THẦU TIKTOK")],27); merges.push("A1:P1");
  row(2,[cellXml("A2",S.sub,`Kỳ lập: ${meta.ky} — Ngày lập: ${meta.ngay}`)]); merges.push("A2:P2");
  row(3,[cellXml("A3",S.boldL,`Đơn vị: ${meta.company} — MST: ${meta.mst}`)]); merges.push("A3:P3");
  row(4,[cellXml("L4",S.boldR,"Thuế suất:"), cellXml("M4",S.pct,rG), cellXml("N4",S.pct,rT)]);
  const H = ["STT","Chi nhánh","Tên gian hàng","Số hóa đơn / chứng từ","Ngày HĐ","Kỳ thuế","Nhà cung cấp","MST","Kỳ đã kê khai",
    "Số đã kê khai (chưa thuế)","Số đúng theo hóa đơn","Chênh lệch (+ tăng / − giảm)","Thuế GTGT điều chỉnh","Thuế TNDN điều chỉnh","Tổng thuế điều chỉnh","Lý do / Ghi chú"];
  row(5, H.map((h,i)=>cellXml(colLet(i+1)+"5",S.head,h)), 48);
  let r = 6; const first = 6;
  rows.forEach((a,i) => {
    const diff = (a.dung||0) - (a.daKK||0);
    const g = Math.round(diff*rG), t = Math.round(diff*rT);
    row(r, [
      cellXml(`A${r}`,S.txtC,i+1), cellXml(`B${r}`,S.txtC,a.cn||""), cellXml(`C${r}`,S.txt,a.gh||""), cellXml(`D${r}`,S.txtC,a.so||""),
      cellXml(`E${r}`,S.date,a.ngay ? toSerial(a.ngay.y,a.ngay.m,a.ngay.d) : ""), cellXml(`F${r}`,S.txtC,a.ky||""),
      cellXml(`G${r}`,S.txt,a.ncc||""), cellXml(`H${r}`,S.txtC,a.mst||""), cellXml(`I${r}`,S.txtC,a.kykk||""),
      cellXml(`J${r}`,S.amt,a.daKK??0), cellXml(`K${r}`,S.amtY,a.dung??0),
      cellXml(`L${r}`,S.diff,diff,`K${r}-J${r}`),
      cellXml(`M${r}`,S.diff,g,`ROUND(L${r}*$M$4,0)`), cellXml(`N${r}`,S.diff,t,`ROUND(L${r}*$N$4,0)`),
      cellXml(`O${r}`,S.diff,g+t,`M${r}+N${r}`), cellXml(`P${r}`,S.txt,a.note||"")
    ], 33);
    r++;
  });
  const last = r-1, tr = r;
  const sum = k => rows.reduce((s,a)=>{ const d=(a.dung||0)-(a.daKK||0); return s + (k==="J"?(a.daKK||0):k==="K"?(a.dung||0):k==="L"?d:k==="M"?Math.round(d*rG):k==="N"?Math.round(d*rT):Math.round(d*rG)+Math.round(d*rT)); },0);
  const tc = [cellXml(`A${tr}`,S.totL,"TỔNG CỘNG")];
  for (let c=2;c<=9;c++) tc.push(cellXml(colLet(c)+tr,S.totL,""));
  for (const k of ["J","K","L","M","N","O"]) tc.push(cellXml(k+tr, (k==="J"||k==="K")?S.totA:S.totD, sum(k), rows.length?`SUM(${k}${first}:${k}${last})`:"0"));
  tc.push(cellXml(`P${tr}`,S.totL,""));
  row(tr, tc, 22); merges.push(`A${tr}:I${tr}`);
  const d = parseDateVN(meta.ngay) || {d:"…",m:"…",y:"…"};
  row(tr+2,[cellXml(`M${tr+2}`,S.signI,`${meta.place}, ngày ${pad2(d.d)} tháng ${pad2(d.m)} năm ${d.y}`)]); merges.push(`M${tr+2}:P${tr+2}`);
  row(tr+3,[cellXml(`B${tr+3}`,S.signB,"NGƯỜI LẬP BIỂU"), cellXml(`G${tr+3}`,S.signB,"KẾ TOÁN TRƯỞNG"), cellXml(`M${tr+3}`,S.signB,"GIÁM ĐỐC")]);
  merges.push(`B${tr+3}:D${tr+3}`,`G${tr+3}:J${tr+3}`,`M${tr+3}:P${tr+3}`);
  row(tr+4,[cellXml(`B${tr+4}`,S.signI,"(Ký, ghi rõ họ tên)"), cellXml(`G${tr+4}`,S.signI,"(Ký, ghi rõ họ tên)"), cellXml(`M${tr+4}`,S.signI,"(Ký, họ tên, đóng dấu)")]);
  merges.push(`B${tr+4}:D${tr+4}`,`G${tr+4}:J${tr+4}`,`M${tr+4}:P${tr+4}`);
  const widths = [6,11,18,27,12,11,22,13,12,17,17,16,15,15,15,48];
  const cols = widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:P${tr+4}"/><sheetViews><sheetView workbookViewId="0" zoomScaleNormal="85"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${out.join("")}</sheetData><mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${m}"/>`).join("")}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.25" footer="0.3"/><pageSetup paperSize="9" scale="60" fitToHeight="0" orientation="landscape"/></worksheet>`;
}

/* plan = { append:[{cn,gh,so,ngay:{y,m,d},ky,ncc,mst,loai,tien,thue,tt,kykk,ngaykk,gc}],
            fix:[{r, tien, note}], adj:[...], meta:{ky,ngay,place,company,mst,rateG,rateT} } */
async function buildOutput(wb, plan){
  const {zip, data} = wb;
  let sx = wb.sheetXml, wbXml = wb.wbXml, log = [];
  const C = data.cols, end0 = data.ref.r2;
  // 1) Sửa dòng có sẵn
  for (const fx of plan.fix){
    const m = sx.match(new RegExp(`<row\\b[^>]*?\\br="${fx.r}"[^>]*?(?:\\/>|>[\\s\\S]*?<\\/row>)`));
    if (!m) continue;
    let rt = m[0];
    const cells = readCells((rt.match(/>([\s\S]*)<\/row>$/)||[])[1], wb.sst);
    if (C.tien) rt = setCell(rt, C.tien+fx.r, fx.tien);
    if (C.tong){ const thue = C.thue && typeof cells[C.thue]?.v === "number" ? cells[C.thue].v : 0;
      const f = (cells[C.tong]?.inner||"").match(/<f>([\s\S]*?)<\/f>/);
      rt = setCell(rt, C.tong+fx.r, fx.tien + thue, f ? xunesc(f[1]) : null); }
    if (C.gc && fx.note){ const old = cells[C.gc]?.v ? String(cells[C.gc].v) : "";
      if (!old.includes(fx.note)) rt = setCell(rt, C.gc+fx.r, old ? old + " | " + fx.note : fx.note); }
    sx = sx.replace(m[0], rt);
    log.push(`Sửa dòng ${fx.r} (sheet ${data.sheet.name}): tiền chưa thuế → ${fmtN(fx.tien)}`);
  }
  // 2) Thêm dòng mới vào cuối Table
  let end = end0;
  if (plan.append.length){
    const allRows = [...sx.matchAll(ROW_RE)];
    const below = allRows.filter(m => +m[1] > end0);
    if (below.some(m => /<(v|f|is)>/.test(m[0]))) throw new Error(`Sheet ${data.sheet.name} có dữ liệu bên dưới bảng (sau dòng ${end0}) – không chèn tự động được.`);
    for (const b of below) sx = sx.replace(b[0], "");
    const tpl = allRows.find(m => +m[1] === end0);
    if (!tpl) throw new Error("Không thấy dòng cuối của bảng để làm mẫu.");
    const tplOpen = tpl[0].match(/^<row\b[^>]*?(?=\/?>)/)[0];
    const tplCells = readCells(tpl[2], wb.sst);
    const maxStt = Math.max(0, ...wb.rows.map(r => typeof r.stt === "number" ? r.stt : 0));
    const newRows = [];
    plan.append.forEach((a,i) => {
      const r = end0 + 1 + i;
      const vals = {stt:maxStt+1+i, cn:a.cn, gh:a.gh, so:a.so, ngay:a.ngay?toSerial(a.ngay.y,a.ngay.m,a.ngay.d):"", ky:a.ky, ncc:a.ncc,
        mst:a.mst, loai:a.loai, tien:a.tien, thue:a.thue||0, tt:a.tt, kykk:a.kykk||"", ngaykk:a.ngaykk?toSerial(a.ngaykk.y,a.ngaykk.m,a.ngaykk.d):"", gc:a.gc||""};
      const byCol = {}; for (const k in C) byCol[C[k]] = k;
      const colsSet = new Set([...Object.keys(tplCells), ...Object.values(C)]);
      const cols = [...colsSet].sort((x,y)=>colIdx(x)-colIdx(y));
      const cells = cols.map(col => {
        const s = tplCells[col]?.s; const k = byCol[col];
        let f = null; const tf = (tplCells[col]?.inner||"").match(/<f>([\s\S]+?)<\/f>/);
        if (tf) f = xunesc(tf[1]).replace(new RegExp(`(?<![A-Za-z0-9_\\[])(\\$?[A-Z]{1,3}\\$?)${end0}(?!\\d)`,"g"), `$1${r}`);
        else if (/<f\b/.test(tplCells[col]?.inner||"") && data.calcF[col]) f = data.calcF[col].replace(new RegExp(`(?<![A-Za-z0-9_\\[])(\\$?[A-Z]{1,3}\\$?)${data.ref.r1+1}(?!\\d)`,"g"), `$1${r}`);
        let v = k ? vals[k] : null;
        if (k==="tong") v = (vals.tien||0) + (vals.thue||0);
        if (f && k!=="tong") v = null;
        if (k==="mst" && v!=null) v = String(v);
        return cellXml(col+r, s, v, f);
      });
      newRows.push(tplOpen.replace(/\br="\d+"/, `r="${r}"`) + ">" + cells.join("") + "</row>");
      log.push(`Thêm dòng ${r}: ${a.so} – ${fmtN(a.tien)} (${a.gh||"?"})`);
    });
    const tplNow = sx.match(new RegExp(`<row\\b[^>]*?\\br="${end0}"[^>]*?(?:\\/>|>[\\s\\S]*?<\\/row>)`))[0];
    sx = sx.replace(tplNow, tplNow + newRows.join(""));
    end = end0 + plan.append.length;
    // dimension
    sx = sx.replace(/<dimension ref="([^"]+)"\/>/, (_,ref) => { const p = parseRef(ref); return `<dimension ref="${p.c1}${p.r1}:${p.c2}${Math.max(p.r2,end)}"/>`; });
    // table ref
    const newRef = `${data.ref.c1}${data.ref.r1}:${data.ref.c2}${end}`;
    let tx = data.tableXml.replace(/(<table\b[^>]*?\sref=")[^"]+"/, `$1${newRef}"`).replace(/(<autoFilter\b[^>]*?\sref=")[^"]+"/, `$1${newRef}"`);
    zip.file(data.tablePath, tx);
    // print area / defined names của sheet DATA
    wbXml = wbXml.replace(/<definedName\b([^>]*)>([^<]*)<\/definedName>/g, (all, a, body) => {
      if (attr("<x"+a+">","localSheetId") !== String(data.sheet.idx)) return all;
      return `<definedName${a}>${body.replace(new RegExp(`\\$${end0}(?!\\d)`,"g"), "$"+end)}</definedName>`;
    });
  }
  zip.file(data.sheet.path, sx);

  // 3) Sheet bảng kê điều chỉnh
  if (plan.adj.length){
    const stFile = "xl/styles.xml";
    const st = addStyles(await zip.file(stFile).async("string"));
    zip.file(stFile, st.xml);
    const sheetXml = buildAdjSheetXml(st.S, plan.meta, plan.adj);
    const ex = wb.sheets.find(s => s.name === ADJ_SHEET);
    if (ex){ zip.file(ex.path, sheetXml); log.push(`Cập nhật sheet “${ADJ_SHEET}” (${plan.adj.length} dòng)`); }
    else {
      let n = 1; while (zip.file(`xl/worksheets/sheet${n}.xml`)) n++;
      const path = `xl/worksheets/sheet${n}.xml`;
      zip.file(path, sheetXml);
      let relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
      let rid = 1; while (new RegExp(`Id="rId${rid}"`).test(relsXml)) rid++;
      relsXml = relsXml.replace("</Relationships>", `<Relationship Id="rId${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/></Relationships>`);
      zip.file("xl/_rels/workbook.xml.rels", relsXml);
      const sid = Math.max(...wb.sheets.map(s=>s.sheetId)) + 1;
      wbXml = wbXml.replace("</sheets>", `<sheet name="${xesc(ADJ_SHEET)}" sheetId="${sid}" r:id="rId${rid}"/></sheets>`);
      let ct = await zip.file("[Content_Types].xml").async("string");
      ct = ct.replace("</Types>", `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
      zip.file("[Content_Types].xml", ct);
      log.push(`Tạo sheet “${ADJ_SHEET}” (${plan.adj.length} dòng)`);
    }
  }
  // 4) Bỏ calcChain, bật tính lại khi mở
  if (zip.file("xl/calcChain.xml")){
    zip.remove("xl/calcChain.xml");
    let relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
    relsXml = relsXml.replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, "");
    zip.file("xl/_rels/workbook.xml.rels", relsXml);
    let ct = await zip.file("[Content_Types].xml").async("string");
    ct = ct.replace(/<Override\b[^>]*calcChain[^>]*\/>/, "");
    zip.file("[Content_Types].xml", ct);
  }
  if (/<calcPr\b/.test(wbXml)){ if (!/fullCalcOnLoad/.test(wbXml)) wbXml = wbXml.replace(/<calcPr\b/, `<calcPr fullCalcOnLoad="1"`); }
  else wbXml = wbXml.replace("</workbook>", `<calcPr fullCalcOnLoad="1"/></workbook>`);
  zip.file("xl/workbook.xml", wbXml);
  const out = await zip.generateAsync({type: typeof window === "undefined" ? "nodebuffer" : "blob", compression:"DEFLATE", mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  return {out, log};
}
