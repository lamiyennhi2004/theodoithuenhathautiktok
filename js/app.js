// ====================== GIAO DIỆN ======================
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const uid = () => Math.random().toString(36).slice(2, 9);
const FS_OK = typeof window.showDirectoryPicker === "function" && typeof window.showOpenFilePicker === "function";
const store = { get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }, set(k,v){ try{ localStorage.setItem(k,v); }catch(e){} } };

const st = {
  books: [],   // {id, name, handle, buf, wb, locked}
  dirs: [],    // {id, name, handle, files, locked, bookId}
  filter: "new", dirFilter: "",
  items: [], adj: [], suggestions: [], dismissed: new Set(), dirtyBooks: new Set()
};

// ---------- IndexedDB: nhớ file / thư mục cho lần sau ----------
const idb = {
  open(){ return new Promise((res,rej)=>{ const r = indexedDB.open("tra-hd-tiktok", 2); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("h")) r.result.createObjectStore("h"); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(k){ try{ const db = await this.open(); return await new Promise(res=>{ const q = db.transaction("h").objectStore("h").get(k); q.onsuccess=()=>res(q.result); q.onerror=()=>res(null); }); }catch(e){ return null; } },
  async set(k,v){ try{ const db = await this.open(); db.transaction("h","readwrite").objectStore("h").put(v,k); }catch(e){} }
};
function persist(){
  idb.set("books", st.books.filter(b => b.handle).map(b => ({id:b.id, name:b.name, handle:b.handle})));
  idb.set("dirs", st.dirs.filter(d => d.handle).map(d => ({id:d.id, name:d.name, handle:d.handle, bookId:d.bookId||""})));
}
async function ensurePerm(h, mode){
  if (!h || !h.queryPermission) return true;
  const o = {mode}; if (await h.queryPermission(o) === "granted") return true;
  return (await h.requestPermission(o)) === "granted";
}
function msg(t, cls){ const m = $("msg"); m.textContent = t; m.className = "msg" + (cls ? " "+cls : ""); }

// ---------- khởi tạo ----------
const today = new Date();
$("kyDC").value = kyOf(today.getMonth()+1, today.getFullYear());
$("ngayLap").value = fmtDate({d:today.getDate(), m:today.getMonth()+1, y:today.getFullYear()});
for (const k of ["defCN","defGH","company","companyMST","diaDanh"]){ const v = store.get(k); if (v) $(k).value = v; }
for (const k of ["company","companyMST","diaDanh"]) $(k).addEventListener("change", () => store.set(k, $(k).value));
if (!$("company").value) $("setBox").open = true;
$("fsNote").textContent = FS_OK ? "" : "Trình duyệt này không lưu thẳng vào file được – dùng Chrome/Edge để có đủ tính năng.";
(async () => {
  for (const b of (await idb.get("books")) || []) st.books.push({ ...b, wb:null, buf:null, locked:true });
  for (const d of (await idb.get("dirs")) || []) st.dirs.push({ ...d, files:[], locked:true });
  renderAll();
  if (st.books.length || st.dirs.length) msg("Bấm vào các mục 🔒 bên trái để mở lại file / thư mục lần trước.");
})();

// ---------- File theo dõi ----------
$("addBook").onclick = async () => {
  try {
    if (!FS_OK) return $("inX").click();
    const hs = await window.showOpenFilePicker({ multiple:true, id:"file-theo-doi",
      types:[{description:"Excel", accept:{"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":[".xlsx"]}}] });
    for (const h of hs){
      let dup = false; for (const b of st.books) if (b.handle && await b.handle.isSameEntry(h)) dup = true;
      if (dup) continue;
      const b = { id:uid(), name:h.name, handle:h, wb:null, buf:null, locked:false };
      st.books.push(b);
      await loadBook(b, await h.getFile());
    }
    persist(); renderAll();
  } catch(e){ if (e.name !== "AbortError") msg("Lỗi mở Excel: " + e.message, "err"); }
};
$("inX").onchange = async () => {
  for (const f of $("inX").files){ const b = { id:uid(), name:f.name, handle:null, wb:null, buf:null, locked:false }; st.books.push(b); await loadBook(b, f); }
  $("inX").value = ""; renderAll();
};
async function loadBook(b, file, keepAdj){
  try {
    const buf = await file.arrayBuffer();
    b.wb = await loadWorkbook(buf.slice(0)); b.buf = buf; b.locked = false; b.name = file.name || b.name;
    if (!keepAdj){
      st.adj = st.adj.filter(a => a.bookId !== b.id);
      if (b.wb.prevAdj){ b.wb.prevAdj.rows.forEach(a => st.adj.push({ ...a, bookId:b.id, dirty:false })); if (b.wb.prevAdj.ky) $("kyDC").value = b.wb.prevAdj.ky; }
    }
    refreshLookups();
    if (!keepAdj) msg(`Đã đọc ${b.name}: ${b.wb.rows.length} chứng từ.` + (st.suggestions.length ? ` Có ${st.suggestions.length} gợi ý điều chỉnh ở tab Bảng kê.` : ""));
  } catch(e){ console.error(e); b.err = e.message; msg(`Lỗi đọc ${b.name}: ${e.message}`, "err"); }
}
const loaded = () => st.books.filter(b => b.wb);
function refreshLookups(){
  const all = loaded().flatMap(b => b.wb.rows.map(r => ({b, r})));
  const uniq = k => [...new Set(all.map(x => x.r[k]).filter(Boolean))];
  $("dlCN").innerHTML = uniq("cn").map(v=>`<option value="${esc(v)}">`).join("");
  $("dlGH").innerHTML = uniq("gh").map(v=>`<option value="${esc(v)}">`).join("");
  $("dlSo").innerHTML = all.map(x=>`<option value="${esc(x.r.so)}">${esc(x.b.name)} · ${esc(x.r.gh||"")} · ${fmtN(x.r.tien)}</option>`).join("");
  buildSuggestions();
  st.dirs.forEach(d => d.files.forEach(markFile));
  st.items.forEach(classify);
}
$("bookList").onclick = async e => {
  const el = e.target.closest("[data-b]"); if (!el) return;
  const b = st.books.find(x => x.id === el.dataset.b); if (!b) return;
  if (e.target.dataset.act === "del"){
    if (!confirm(`Bỏ file “${b.name}” khỏi danh sách? (File trên máy không bị xóa)`)) return;
    st.books = st.books.filter(x => x !== b); st.adj = st.adj.filter(a => a.bookId !== b.id);
    st.dirs.forEach(d => { if (d.bookId === b.id) d.bookId = ""; });
    persist(); refreshLookups(); return renderAll();
  }
  if (b.locked && b.handle){
    try { if (await ensurePerm(b.handle, "read")){ await loadBook(b, await b.handle.getFile()); renderAll(); } }
    catch(err){ msg(`Không mở được ${b.name}: ${err.message}`, "err"); }
  }
};

// ---------- Thư mục PDF ----------
$("addDir").onclick = async () => {
  try {
    if (!FS_OK) return $("inD").click();
    const h = await window.showDirectoryPicker({ id:"thu-muc-pdf" });
    for (const d of st.dirs) if (d.handle && await d.handle.isSameEntry(h)) return msg("Thư mục này đã có trong danh sách.");
    const d = { id:uid(), name:h.name, handle:h, files:[], locked:false, bookId:"" };
    st.dirs.push(d); persist(); await scanDir(d);
  } catch(e){ if (e.name !== "AbortError") msg("Lỗi kết nối thư mục: " + e.message, "err"); }
};
$("inD").onchange = () => {
  const fs = [...$("inD").files].filter(f => /\.pdf$/i.test(f.name));
  if (!fs.length){ $("inD").value = ""; return msg("Thư mục không có file PDF."); }
  const root = (fs[0].webkitRelativePath || "").split("/")[0] || "Thư mục";
  const d = { id:uid(), name:root, handle:null, files:[], locked:false, bookId:"" };
  d.files = fs.map(f => ({ name:f.name, path:(f.webkitRelativePath||f.name).split("/").slice(1).join("/") || f.name, file:f, dirId:d.id, checked:false }));
  st.dirs.push(d); afterScan(d); $("inD").value = "";
};
async function scanDir(d){
  const out = [];
  async function walk(dir, prefix, depth){
    for await (const [name, h] of dir.entries()){
      if (h.kind === "file" && /\.pdf$/i.test(name)) out.push({ name, path: prefix + name, handle:h, dirId:d.id, checked:false });
      else if (h.kind === "directory" && depth < 4) await walk(h, prefix + name + "/", depth+1);
    }
  }
  msg(`Đang quét ${d.name}…`);
  await walk(d.handle, "", 0);
  const old = new Map(d.files.map(f => [f.path, f.checked]));
  out.forEach(f => f.checked = old.get(f.path) || false);
  d.files = out; d.locked = false; afterScan(d);
}
function afterScan(d){
  d.files.sort((a,b) => b.path.localeCompare(a.path));
  d.files.forEach(markFile);
  renderAll(); msg(`Thư mục “${d.name}”: ${d.files.length} file PDF.`);
}
$("dirList").onclick = async e => {
  const el = e.target.closest("[data-d]"); if (!el) return;
  const d = st.dirs.find(x => x.id === el.dataset.d); if (!d || e.target.tagName === "SELECT") return;
  const act = e.target.dataset.act;
  if (act === "del"){ st.dirs = st.dirs.filter(x => x !== d); if (st.dirFilter === d.id) st.dirFilter = ""; persist(); return renderAll(); }
  if (act === "re" || d.locked){
    if (!d.handle) return msg("Thư mục này mở bằng cách tải lên – hãy xóa và thêm lại để quét mới.");
    try { if (await ensurePerm(d.handle, "read")) await scanDir(d); } catch(err){ msg(`Không mở được ${d.name}: ${err.message}`, "err"); }
  }
};
$("dirList").onchange = e => {
  const el = e.target.closest("[data-d]"); const d = el && st.dirs.find(x => x.id === el.dataset.d); if (!d) return;
  d.bookId = e.target.value; persist();
  st.items.forEach(it => { if (it.dirId === d.id && it.status === "new" && !it.bookManual) it.bookId = pickBook(it); });
  renderKq(); updateBtns();
};

function markFile(f){
  const m = f.name.toUpperCase().match(/[A-Z]{2,8}\d{12,}/);
  f.so = m ? normInvNo(m[0]) : null;
  f.hit = f.so ? findHit(f.so) : null;
  f.done = st.items.some(it => it.path === f.path && it.dirId === f.dirId);
}
const allFiles = () => st.dirs.flatMap(d => d.files);
function visibleFiles(){
  const q = $("q").value.trim().toLowerCase();
  return allFiles().filter(f => (!st.dirFilter || f.dirId === st.dirFilter)
    && (st.filter === "all" || (st.filter === "new" ? !f.hit : !!f.hit)) && (!q || f.path.toLowerCase().includes(q)));
}

// ---------- render cột trái ----------
function renderSources(){
  $("bookList").innerHTML = st.books.length ? st.books.map(b => b.locked
    ? `<div class="si lock" data-b="${b.id}" title="Bấm để mở lại"><span>🔒</span><div class="n"><div>${esc(b.name)}</div><div class="s">bấm để mở lại</div></div><button class="x" data-act="del" title="Bỏ">×</button></div>`
    : `<div class="si" data-b="${b.id}"><span>📗</span><div class="n"><div title="${esc(b.name)}">${esc(b.name)}</div><div class="s">${b.wb ? `${b.wb.rows.length} chứng từ` : esc(b.err||"lỗi")}${b.handle ? "" : " · chỉ tải bản sao"}</div></div><button class="x" data-act="del" title="Bỏ">×</button></div>`
  ).join("") : `<div class="empty-s">Chưa có file theo dõi nào.</div>`;
  const bookOpts = sel => `<option value="">Ghi vào: tự chọn</option>` + loaded().map(b => `<option value="${b.id}" ${sel===b.id?"selected":""}>→ ${esc(b.name)}</option>`).join("");
  $("dirList").innerHTML = st.dirs.length ? st.dirs.map(d => d.locked
    ? `<div class="si lock" data-d="${d.id}" title="Bấm để mở lại"><span>🔒</span><div class="n"><div>${esc(d.name)}</div><div class="s">bấm để mở lại</div></div><button class="x" data-act="del" title="Bỏ">×</button></div>`
    : `<div class="si" data-d="${d.id}"><span>📁</span><div class="n"><div title="${esc(d.name)}">${esc(d.name)}</div><div class="s">${d.files.length} PDF</div></div>${loaded().length > 1 ? `<select title="File theo dõi nhận hóa đơn mới từ thư mục này">${bookOpts(d.bookId)}</select>` : ""}<button class="link" data-act="re" title="Quét lại">↻</button><button class="x" data-act="del" title="Bỏ">×</button></div>`
  ).join("") : `<div class="empty-s">Chưa kết nối thư mục nào.</div>`;
  const df = $("dirFilter"); df.innerHTML = `<option value="">Mọi thư mục</option>` + st.dirs.filter(d=>!d.locked).map(d => `<option value="${d.id}" ${st.dirFilter===d.id?"selected":""}>${esc(d.name)}</option>`).join("");
  $("defBook").innerHTML = `<option value="">File đích: tự chọn</option>` + loaded().map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join("");
  $("defBook").value = store.get("defBook") && loaded().some(b => b.id === store.get("defBook")) ? store.get("defBook") : "";
}
function renderFiles(){
  const vf = visibleFiles(), n = allFiles().length, multi = loaded().length > 1, multiDir = st.dirs.length > 1;
  if (!n) $("flist").innerHTML = `<div class="empty">Bấm <b>+ Thêm</b> ở mục Thư mục PDF để chọn nơi chứa hóa đơn.</div>`;
  else if (!vf.length) $("flist").innerHTML = `<div class="empty">Không có file phù hợp bộ lọc.</div>`;
  else {
    const dirName = id => (st.dirs.find(d => d.id === id) || {}).name || "";
    $("flist").innerHTML = vf.slice(0, 800).map(f => {
      const key = f.dirId + "|" + f.path;
      const b = !loaded().length ? "" : f.hit ? `<span class="badge b-same" title="${esc(f.hit.book.name)} – dòng ${f.hit.row.r}">Đã có</span>` : `<span class="badge b-new">Chưa có</span>`;
      const sub = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
      const parts = [multiDir ? dirName(f.dirId) : "", sub, f.hit && multi ? f.hit.book.name : "", f.done ? "đã tra" : ""].filter(Boolean);
      return `<label class="fi"><input type="checkbox" data-key="${esc(key)}" ${f.checked?"checked":""}><div class="n"><div title="${esc(f.path)}">${esc(f.name)}</div>${parts.length?`<div class="p">${esc(parts.join(" · "))}</div>`:""}</div>${b}</label>`;
    }).join("") + (vf.length > 800 ? `<div class="empty">… còn ${vf.length-800} file, hãy lọc bớt.</div>` : "");
  }
  const nSel = allFiles().filter(f => f.checked).length;
  $("btnTra").disabled = !nSel; $("btnTra").textContent = nSel ? `Tra dữ liệu (${nSel})` : "Tra dữ liệu";
  $("chkAll").checked = vf.length > 0 && vf.every(f => f.checked);
}
$("flist").onchange = e => { const k = e.target.dataset.key; if (k == null) return; const f = allFiles().find(f => f.dirId + "|" + f.path === k); if (f){ f.checked = e.target.checked; renderFiles(); } };
$("chkAll").onchange = e => { visibleFiles().forEach(f => f.checked = e.target.checked); renderFiles(); };
$("q").oninput = renderFiles;
$("dirFilter").onchange = e => { st.dirFilter = e.target.value; renderFiles(); };
$("seg").onclick = e => { const f = e.target.dataset.f; if (!f) return; st.filter = f; [...$("seg").children].forEach(b => b.classList.toggle("on", b.dataset.f === f)); renderFiles(); };

// ---------- tra cứu ----------
function findHit(so){
  if (!so) return null;
  const n = normInvNo(so), d = digitsOf(so);
  for (const b of loaded()){ const r = b.wb.rows.find(r => normInvNo(r.so) === n); if (r) return {book:b, row:r}; }
  if (d.length >= 12) for (const b of loaded()){ const r = b.wb.rows.find(r => digitsOf(r.so) === d); if (r) return {book:b, row:r}; }
  return null;
}
function suppliersMap(){ const m = {}; for (const b of loaded()) for (const r of b.wb.rows) if (r.mst && r.ncc) m[String(r.mst).trim()] = r.ncc; return m; }
function pickBook(it){
  const L = loaded(); if (!L.length) return "";
  if (it.bookManual && L.some(b => b.id === it.bookId)) return it.bookId;
  const d = st.dirs.find(x => x.id === it.dirId);
  if (d && d.bookId && L.some(b => b.id === d.bookId)) return d.bookId;
  const def = $("defBook").value; if (def) return def;
  if (it.gh){ const b = L.find(b => b.wb.rows.some(r => r.gh === it.gh)); if (b) return b.id; }
  return L[0].id;
}

$("btnTra").onclick = async () => {
  const sel = allFiles().filter(f => f.checked); if (!sel.length) return;
  $("btnTra").disabled = true;
  if (!window.pdfjsLib){ msg("Đang tải thư viện đọc PDF…"); await new Promise(res => window.addEventListener("pdfjs-ready", res, {once:true})); }
  showTab("kq");
  const sup = suppliersMap(); let n = 0;
  for (const f of sel){
    msg(`Đang đọc ${++n}/${sel.length}: ${f.name}`);
    st.items = st.items.filter(it => !(it.path === f.path && it.dirId === f.dirId));
    const it = { id:uid(), path:f.path, dirId:f.dirId, file:f.name, include:true };
    st.items.push(it);
    try {
      const file = f.handle ? await f.handle.getFile() : f.file;
      const p = parseInvoiceText(await pdfToText(new Uint8Array(await file.arrayBuffer())), f.name, {suppliers:sup});
      Object.assign(it, { so:p.so||"", ngay:p.ngay, ncc:p.ncc||"", mst:p.mst||"", tien:p.sub, thue:p.tax||0, lines:p.lines, warn:p.warn, goc:p.goc,
        loai: p.isCN ? "Điều chỉnh giảm" : "Hóa đơn", cn:$("defCN").value, gh:$("defGH").value, tt:$("defTT").value });
      const goc = p.goc ? findHit(p.goc) : null;
      if (p.ngay) it.ky = p.isCN ? (goc && goc.row.ky ? goc.row.ky : prevKy(p.ngay.m, p.ngay.y)) : kyOf(p.ngay.m, p.ngay.y);
      if (p.isCN && p.goc) it.gc = `Điều chỉnh giảm cho HĐ gốc ${p.goc}` + (goc && typeof goc.row.ngay === "number" ? ` (${fmtDate(fromSerial(goc.row.ngay))})` : "");
      if (goc){ if (!it.cn) it.cn = goc.row.cn; if (!it.gh) it.gh = goc.row.gh; it.bookId = goc.book.id; it.bookManual = true; }
    } catch(e){ console.error(e); Object.assign(it, { warn:["Không đọc được PDF: " + e.message], so:f.so || "" }); }
    if (!it.bookId) it.bookId = pickBook(it);
    f.checked = false;
  }
  allFiles().forEach(markFile);
  st.items.forEach(classify);
  renderAll();
  const c = k => st.items.filter(i => i.status === k).length;
  msg(`Tra xong ${sel.length} file: ${c("new")} mới · ${c("same")} đã có khớp · ${c("diff")} lệch · ${c("err")} cần nhập tay.`, "ok");
};

function classify(it){
  if (it.so == null && !it.warn) return;
  const idx = st.items.indexOf(it);
  const dupe = st.items.some((o,j) => j < idx && o.so && normInvNo(o.so) === normInvNo(it.so));
  const hit = findHit(it.so); it.hit = hit;
  if (!it.so || it.tien == null) it.status = "err";
  else if (dupe) it.status = "dup";
  else if (!hit) it.status = "new";
  else if (Math.round(hit.row.tien) === Math.round(it.tien)) it.status = "same";
  else it.status = "diff";
  if (it.status === "new" && !loaded().some(b => b.id === it.bookId)) it.bookId = pickBook(it);
  if (it.status === "diff"){
    const ex = st.adj.find(a => a.bookId === hit.book.id && normInvNo(a.so) === normInvNo(hit.row.so));
    if (ex){ if (ex.dung !== it.tien){ ex.dung = it.tien; ex.dirty = true; } }
    else st.adj.push(adjFromRow(hit.book, hit.row, hit.row.tien, it.tien, "Nhập sai số tiền – đối chiếu với hóa đơn PDF"));
  }
}

// ---------- tab Kết quả ----------
const BADGE = { new:["b-new","Mới – sẽ thêm"], same:["b-same","Đã có – khớp"], diff:["b-diff","Lệch số tiền"], err:["b-err","Cần nhập tay"], dup:["b-dup","Trùng"] };
function renderKq(){
  $("nKq").textContent = st.items.length;
  if (!st.items.length){ $("kq").innerHTML = `<div class="empty">Chọn file PDF bên trái rồi bấm <b>Tra dữ liệu</b>.</div>`; return; }
  const L = loaded(), multi = L.length > 1;
  const rows = st.items.map(it => {
    const [bc, bt] = BADGE[it.status] || ["b-wait","Đang đọc…"];
    const ed = it.status === "new" || it.status === "err";
    const show = k => k==="tien"||k==="thue" ? fmtN(it[k]) : k==="ngay" ? fmtDate(it[k]) : (it[k] ?? "");
    const inp = (k, cls, list) => ed ? `<input type="text" data-id="${it.id}" data-k="${k}" class="${cls||""}" ${list?`list="${list}"`:""} value="${esc(show(k))}">` : esc(show(k));
    let note = "";
    if (it.hit && (it.status === "diff" || it.status === "same")){
      const where = (multi ? it.hit.book.name + " · " : "") + `dòng ${it.hit.row.r}`;
      note = it.status === "diff" ? `${esc(where)}: ${fmtN(it.hit.row.tien)} · chênh <b class="neg">${fmtN(it.tien - it.hit.row.tien)}</b> → đã đưa vào bảng kê` : `${esc(where)} · ${esc(it.hit.row.gh||"")}`;
    }
    if (it.warn && it.warn.length) note += `<span style="color:var(--amb)"> ⚠ ${it.warn.map(esc).join(" · ")}</span>`;
    const tip = it.lines && it.lines.length ? ` title="${esc(it.lines.map(l => l.desc + ": " + fmtN(l.excl)).join("\n"))}"` : "";
    const bookCell = !multi ? "" : `<td>${it.status === "new" ? `<select data-id="${it.id}" data-k="bookId">${L.map(b => `<option value="${b.id}" ${it.bookId===b.id?"selected":""}>${esc(b.name)}</option>`).join("")}</select>` : `<span class="s">${esc(it.hit ? it.hit.book.name : "")}</span>`}</td>`;
    return `<tr>
      <td>${it.status==="new" ? `<input type="checkbox" data-id="${it.id}" data-k="include" ${it.include?"checked":""} title="Thêm vào file theo dõi">` : ""}</td>
      <td><span class="badge ${bc}">${bt}</span></td>
      <td${tip}>${inp("so","")}<div class="s">${note || esc(it.file)}</div></td>
      <td>${inp("ngay","w-m")}</td><td>${inp("ky","w-s")}</td>
      <td>${esc(it.ncc||"")}<div class="s">${esc(it.mst||"")}</div></td>
      <td>${ed ? `<select data-id="${it.id}" data-k="loai">${["Hóa đơn","Điều chỉnh giảm","Điều chỉnh tăng"].map(o=>`<option ${it.loai===o?"selected":""}>${o}</option>`).join("")}</select>` : esc(it.loai||"")}</td>
      <td class="r">${inp("tien","w-m num")}</td>
      <td>${ed ? inp("cn","w-s","dlCN") : esc(it.hit?.row.cn||"")}</td>
      <td>${ed ? inp("gh","w-l","dlGH") : esc(it.hit?.row.gh||"")}</td>
      ${bookCell}
      <td><button class="x" data-del="${it.id}" title="Bỏ">×</button></td></tr>`;
  }).join("");
  $("kq").innerHTML = `<table><thead><tr><th></th><th>Trạng thái</th><th>Số HĐ / chứng từ</th><th>Ngày</th><th>Kỳ thuế</th><th>Nhà cung cấp</th><th>Loại</th><th class="r">Tiền chưa thuế</th><th>Chi nhánh</th><th>Gian hàng</th>${multi?"<th>Ghi vào file</th>":""}<th></th></tr></thead><tbody>${rows}</tbody></table>`;
}
$("kq").onchange = e => {
  const t = e.target, it = st.items.find(i => i.id === t.dataset.id); if (!it) return;
  const k = t.dataset.k;
  if (k === "include") it.include = t.checked;
  else if (k === "bookId"){ it.bookId = t.value; it.bookManual = true; }
  else if (k === "tien" || k === "thue") it[k] = parseMoney(t.value);
  else if (k === "ngay") it.ngay = parseDateVN(t.value);
  else it[k] = t.value.trim();
  if (k === "gh" && !it.bookManual) it.bookId = pickBook(it);
  if (k === "so" || k === "tien" || k === "gh"){ classify(it); renderAll(); } else updateBtns();
};
$("kq").onclick = e => { const id = e.target.dataset.del; if (!id) return; st.items = st.items.filter(i => i.id !== id); allFiles().forEach(markFile); st.items.forEach(classify); renderAll(); };
$("applyDef").onclick = () => {
  store.set("defCN", $("defCN").value); store.set("defGH", $("defGH").value); store.set("defBook", $("defBook").value);
  st.items.forEach(it => { if (it.status === "new" || it.status === "err"){ it.cn = $("defCN").value; it.gh = $("defGH").value; it.tt = $("defTT").value; it.bookManual = false; it.bookId = pickBook(it); } });
  renderAll();
};
$("clearKq").onclick = () => { st.items = []; allFiles().forEach(markFile); renderAll(); };

// ---------- Bảng kê điều chỉnh ----------
function buildSuggestions(){
  st.suggestions = [];
  for (const b of loaded()) for (const r of b.wb.rows){
    const m = String(r.gc||"").match(/(?:đã tính|kê khai|đã khai)\s*([\d.,]+)[^\d]*?(?:hóa đơn gốc|hđ gốc|đúng|thực tế)\s*([\d.,]+)/i);
    if (!m) continue;
    const daKK = parseMoney(m[1]), dung = parseMoney(m[2]);
    if (daKK !== dung && r.tien === daKK) st.suggestions.push({book:b, row:r, daKK, dung, key:b.id + ":" + r.r});
  }
}
function adjFromRow(b, r, daKK, dung, note){
  return { bookId:b.id, so:r.so, cn:r.cn||"", gh:r.gh||"", ngay: typeof r.ngay === "number" ? fromSerial(r.ngay) : null, ky:r.ky||"", ncc:r.ncc||"", mst:String(r.mst||""),
    kykk:r.kykk||"", daKK, dung, note: note || "Nhập sai số tiền khi kê khai", r:r.r, dirty:true };
}
function rates(){ return { g: parseFloat(String($("rateG").value).replace(",", ".")) || 0, t: parseFloat(String($("rateT").value).replace(",", ".")) || 0 }; }
function renderBk(){
  $("nBk").textContent = st.adj.length;
  const multi = loaded().length > 1;
  const sg = st.suggestions.filter(s => !st.dismissed.has(s.key) && !st.adj.some(a => a.bookId === s.book.id && normInvNo(a.so) === normInvNo(s.row.so)));
  $("suggs").innerHTML = sg.map(s => `<div class="sugg"><div class="t">💡 <b>${esc(s.row.so)}</b> · ${esc(s.row.gh||"")}${multi?` · ${esc(s.book.name)}`:""} — ghi chú: đã kê khai <b>${fmtN(s.daKK)}</b>, hóa đơn gốc <b>${fmtN(s.dung)}</b> (chênh <span class="neg">${fmtN(s.dung-s.daKK)}</span>)</div>
    <button data-sg="${esc(s.key)}">Thêm vào bảng kê</button><button class="x" data-sgx="${esc(s.key)}" title="Ẩn">×</button></div>`).join("");
  const {g, t} = rates();
  if (!st.adj.length){ $("bk").innerHTML = `<div class="empty">Chưa có dòng điều chỉnh. Hóa đơn tra ra bị lệch sẽ tự vào đây, hoặc thêm tay bên dưới.</div>`; updateBtns(); return; }
  const tot = {da:0,dung:0,d:0,g:0,t:0};
  const sgn = v => (v>0?"+":"") + fmtN(v), cls = v => v<0 ? "neg" : v>0 ? "pos" : "";
  let html = "";
  const groups = st.books.filter(b => st.adj.some(a => a.bookId === b.id));
  for (const b of groups){
    if (multi || groups.length > 1) html += `<tr class="grp"><td colspan="11">📗 ${esc(b.name)}</td></tr>`;
    st.adj.forEach((a,i) => {
      if (a.bookId !== b.id) return;
      const d = (a.dung||0) - (a.daKK||0), tg = Math.round(d*g/100), tt = Math.round(d*t/100);
      tot.da += a.daKK||0; tot.dung += a.dung||0; tot.d += d; tot.g += tg; tot.t += tt;
      html += `<tr><td>${st.adj.filter((x,j) => j <= i && x.bookId === b.id).length}</td><td><b>${esc(a.so)}</b><div class="s">${esc(a.gh)} · ${esc(fmtDate(a.ngay))} · kỳ ${esc(a.ky)}</div></td>
        <td><input type="text" class="w-s" data-i="${i}" data-k="kykk" value="${esc(a.kykk)}"></td>
        <td class="r"><input type="text" class="w-m num" data-i="${i}" data-k="daKK" value="${fmtN(a.daKK)}"></td>
        <td class="r"><input type="text" class="w-m num" style="background:#fff8e1" data-i="${i}" data-k="dung" value="${fmtN(a.dung)}"></td>
        <td class="r ${cls(d)}"><b>${sgn(d)}</b></td><td class="r ${cls(tg)}">${sgn(tg)}</td><td class="r ${cls(tt)}">${sgn(tt)}</td><td class="r ${cls(tg+tt)}"><b>${sgn(tg+tt)}</b></td>
        <td><input type="text" data-i="${i}" data-k="note" value="${esc(a.note)}" style="min-width:200px"></td>
        <td><button class="x" data-adel="${i}" title="Xóa">×</button></td></tr>`;
    });
  }
  $("bk").innerHTML = `<table><thead><tr><th>#</th><th>Số HĐ / chứng từ</th><th>Kỳ đã KK</th><th class="r">Số đã kê khai</th><th class="r">Số đúng theo HĐ</th><th class="r">Chênh lệch</th><th class="r">GTGT ${g}%</th><th class="r">TNDN ${t}%</th><th class="r">Tổng thuế ĐC</th><th>Lý do</th><th></th></tr></thead>
    <tbody>${html}</tbody><tfoot><tr><td colspan="3">TỔNG CỘNG</td><td class="r">${fmtN(tot.da)}</td><td class="r">${fmtN(tot.dung)}</td><td class="r">${sgn(tot.d)}</td><td class="r">${sgn(tot.g)}</td><td class="r">${sgn(tot.t)}</td><td class="r">${sgn(tot.g+tot.t)}</td><td colspan="2"></td></tr></tfoot></table>`;
  updateBtns();
}
$("suggs").onclick = e => {
  const d = e.target.dataset;
  if (d.sg){ const s = st.suggestions.find(x => x.key === d.sg); if (s){ st.adj.push(adjFromRow(s.book, s.row, s.daKK, s.dung, `Nhập sai số tiền: đã kê khai ${fmtN(s.daKK)}, hóa đơn gốc ${fmtN(s.dung)}`)); renderBk(); } }
  if (d.sgx){ st.dismissed.add(d.sgx); renderBk(); }
};
$("bk").onchange = e => { const i = e.target.dataset.i; if (i == null) return; const a = st.adj[+i], k = e.target.dataset.k; a[k] = (k==="daKK"||k==="dung") ? parseMoney(e.target.value) : e.target.value; a.dirty = true; renderBk(); };
$("bk").onclick = e => { if (e.target.dataset.adel != null){ const [a] = st.adj.splice(+e.target.dataset.adel, 1); if (a) st.dirtyBooks.add(a.bookId); renderBk(); } };
["rateG","rateT"].forEach(id => $(id).oninput = renderBk);
$("addAdj").onclick = () => {
  const so = $("addSo").value.trim(); if (!so) return;
  const h = findHit(so); if (!h) return msg("Không thấy số hóa đơn này trong các file theo dõi.", "err");
  if (st.adj.some(a => a.bookId === h.book.id && normInvNo(a.so) === normInvNo(h.row.so))) return msg("Hóa đơn này đã có trong bảng kê.", "err");
  st.adj.push(adjFromRow(h.book, h.row, h.row.tien, h.row.tien, "")); $("addSo").value = ""; showTab("bk"); renderBk();
};

// ---------- chung ----------
function showTab(t){ document.querySelectorAll(".tab").forEach(b => b.classList.toggle("on", b.dataset.t === t)); $("pKq").classList.toggle("hidden", t!=="kq"); $("pBk").classList.toggle("hidden", t!=="bk"); }
document.querySelector(".tabs").onclick = e => { const b = e.target.closest(".tab"); if (b) showTab(b.dataset.t); };
function changedBooks(){
  return loaded().map(b => ({ b, append: st.items.filter(it => it.status === "new" && it.include && it.bookId === b.id), adj: st.adj.filter(a => a.bookId === b.id) }))
    .filter(x => x.append.length || x.adj.some(a => a.dirty) || st.dirtyBooks.has(x.b.id));
}
function updateBtns(){
  const ch = changedBooks();
  $("btnDl").disabled = !ch.length;
  const canSave = ch.filter(x => x.b.handle);
  $("btnSave").disabled = !canSave.length;
  $("btnSave").textContent = canSave.length > 1 ? `Lưu vào ${canSave.length} file Excel` : "Lưu vào file Excel";
  $("btnDl").textContent = ch.length > 1 ? `Tải ${ch.length} bản sao` : "Tải bản sao";
}
function renderAll(){ renderSources(); renderFiles(); renderKq(); renderBk(); updateBtns(); }

// ---------- Xuất / Lưu ----------
async function makeOutput(x){
  const wb = await loadWorkbook(x.b.buf.slice(0));
  const {g, t} = rates();
  const plan = {
    append: x.append.map(it => ({cn:it.cn, gh:it.gh, so:it.so, ngay:it.ngay, ky:it.ky, ncc:it.ncc, mst:it.mst, loai:it.loai, tien:it.tien, thue:it.thue||0, tt:it.tt, gc:it.gc})),
    fix: [], adj: x.adj.map(a => ({...a})),
    meta: { ky:$("kyDC").value.trim(), ngay:$("ngayLap").value.trim(), place:$("diaDanh").value.trim(), company:$("company").value.trim(), mst:$("companyMST").value.trim(), rateG:g, rateT:t }
  };
  if ($("fixData").checked) for (const a of x.adj){
    const r = wb.rows.find(y => normInvNo(y.so) === normInvNo(a.so));
    if (r && a.dung != null && r.tien !== a.dung) plan.fix.push({ r:r.r, tien:a.dung, note:`ĐC kỳ ${plan.meta.ky}: đã KK ${fmtN(a.daKK)} → đúng ${fmtN(a.dung)} (xem sheet ${ADJ_SHEET})` });
  }
  return buildOutput(wb, plan);
}
function checkMissing(list){
  const miss = list.flatMap(x => x.append).filter(it => !it.gh || !it.cn);
  return !miss.length || confirm(`${miss.length} hóa đơn mới chưa có Chi nhánh / Gian hàng. Vẫn tiếp tục?`);
}
$("btnDl").onclick = async () => {
  const ch = changedBooks(); if (!ch.length || !checkMissing(ch)) return;
  const done = [];
  for (const x of ch){
    try {
      const r = await makeOutput(x);
      const name = x.b.name.replace(/\.xlsx$/i, "") + "_capnhat.xlsx";
      const url = URL.createObjectURL(r.out); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      done.push(`✔ ${name}: ${r.log.join(" · ")}`);
    } catch(e){ console.error(e); done.push(`✖ ${x.b.name}: ${e.message}`); }
  }
  msg(done.join("\n"), done.some(d => d.startsWith("✖")) ? "err" : "ok");
};
$("btnSave").onclick = async () => {
  const ch = changedBooks().filter(x => x.b.handle); if (!ch.length || !checkMissing(ch)) return;
  if (!confirm(`Ghi kết quả vào ${ch.map(x => "“" + x.b.name + "”").join(", ")}?\n\nNhớ ĐÓNG các file này trong Excel trước khi lưu.`)) return;
  const done = [];
  for (const x of ch){
    try {
      const r = await makeOutput(x);
      if (!(await ensurePerm(x.b.handle, "readwrite"))){ done.push(`✖ ${x.b.name}: chưa được cấp quyền ghi`); continue; }
      const w = await x.b.handle.createWritable(); await w.write(r.out); await w.close();
      await loadBook(x.b, await x.b.handle.getFile(), true);
      x.adj.forEach(a => a.dirty = false); st.dirtyBooks.delete(x.b.id);
      done.push(`✔ ${x.b.name}: ${r.log.join(" · ")}`);
    } catch(e){
      console.error(e);
      done.push(`✖ ${x.b.name}: ` + (/lock|in use|NoModification|InvalidState|being used/i.test(e.name + e.message) ? "file đang mở trong Excel – đóng file rồi lưu lại" : e.message));
    }
  }
  refreshLookups(); renderAll();
  msg(done.join("\n"), done.some(d => d.startsWith("✖")) ? "err" : "ok");
};
renderAll();
