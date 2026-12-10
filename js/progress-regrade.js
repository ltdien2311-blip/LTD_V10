/* [MT-84] CODE178 Progress & Bank Regrade + CODE193 Student Feedback */
(function () {
    try {
        if (typeof document !== 'undefined' && !document.getElementById('code178-css')) {
            var st = document.createElement('style');
            st.id = 'code178-css';
            st.textContent = '/* [CODE178] Quản lí lớp: 6 thẻ -> điện thoại xếp 2 hàng x 3 thẻ */\n@media screen and (max-width: 700px) {\n    #class-modal #cm-tabs .cm-tab:nth-child(n+4) { grid-column: span 2; }\n}';
            (document.head || document.documentElement).appendChild(st);
        }
    } catch (e) {}
})();

/* [CODE178] (1) QUẢN LÍ LỚP HỌC > tab "📈 Tiến bộ": đánh giá tiến bộ / giảm sút của từng học sinh theo kỳ chốt NGÀY 30 HÀNG THÁNG,
       tự nhận xét động viên - khích lệ, xuất Excel (.xlsx).
   (2) ĐỒNG BỘ ĐÁP ÁN: sửa đáp án / nội dung câu hỏi trong NGÂN HÀNG ĐỀ -> tự cập nhật các đề thi đã tạo từ ngân hàng
       (đề đã lưu trong Thư viện + đề đang soạn) -> kết quả học sinh tự CHẤM LẠI theo đáp án mới (cả phía giáo viên lẫn phía học sinh).
       Sửa đáp án trực tiếp trong đề thi cũng làm kết quả học sinh tự chấm lại.
   (3) Chạy trên GitHub Pages (index.html). */
(function () {
    'use strict';
    if (window.CODE178) return;

    /* ============================================================
       TIỆN ÍCH CHUNG
       ============================================================ */
    function esc(s) { return (typeof _escHtml === 'function') ? _escHtml(String(s == null ? '' : s)) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase(); }
    function pad(n) { return String(n).padStart(2, '0'); }
    function hash(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + '.' + str.length.toString(36); }
    function clone(o) { return JSON.parse(JSON.stringify(o)); }
    function qT(q) { return (q && (q.type === 'tf' || q.type === 'sa' || q.type === 'es')) ? q.type : 'mc'; }
    function fmt(n) { return (n === null || n === undefined || !isFinite(n)) ? '—' : String(Math.round(n * 100) / 100).replace('.', ','); }
    function r2(n) { return (n === null || n === undefined || !isFinite(n)) ? '' : Math.round(n * 100) / 100; }
    function isStu() { try { return typeof isStudentMode !== 'undefined' && !!isStudentMode; } catch (e) { return false; } }

    var toastEl = null, toastTimer = 0;
    function toast(msg, ms) {
        try {
            if (!toastEl) {
                toastEl = document.createElement('div');
                toastEl.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483000;max-width:92vw;background:#0f766e;color:#fff;font-weight:800;font-size:15px;line-height:1.35;padding:10px 18px;border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.35);text-align:center;transition:opacity .3s';
                document.body.appendChild(toastEl);
            }
            toastEl.textContent = msg; toastEl.style.opacity = '1'; toastEl.style.display = 'block';
            clearTimeout(toastTimer);
            toastTimer = setTimeout(function () { toastEl.style.opacity = '0'; setTimeout(function () { if (toastEl) toastEl.style.display = 'none'; }, 350); }, ms || 4500);
        } catch (e) {}
    }

    /* ============================================================
       PHẦN 2A: ĐỒNG BỘ ĐÁP ÁN  NGÂN HÀNG ĐỀ  ->  ĐỀ THI
       Nhận diện cùng 1 câu hỏi bằng "dấu vân tay" = loại câu + nội dung + các đáp án (trước khi sửa).
       ============================================================ */
    function fpQ(q) {
        if (!q) return '';
        var o = (q.options || []).map(function (x) { return norm(x && x.text); }).sort().join('|');
        return qT(q) + '#' + norm(q.text) + '||' + o;
    }
    var LET = ['A', 'B', 'C', 'D', 'E', 'F'];

    function keyOf(q) {
        var t = qT(q), opts = q.options || [], i;
        if (t === 'mc') {
            for (i = 0; i < opts.length; i++) if (opts[i] && opts[i].letter === q.correct) return 'mc:' + norm(opts[i].text);
            return 'mc:' + (opts[0] ? norm(opts[0].text) : '');
        }
        if (t === 'tf') return 'tf:' + [0, 1, 2, 3].map(function (k) { return norm(opts[k] && opts[k].text) + '=' + (q.tfAnswers && q.tfAnswers[k] ? 1 : 0); }).sort().join('|');
        return 'sa:' + norm(q.shortAnswer);
    }

    /* Chép nội dung + đáp án từ câu của ngân hàng (bq) sang câu của đề thi (tq); giữ nguyên điểm riêng, nhóm câu... của đề. Trả về true nếu có thay đổi */
    function applyBankToTopicQ(tq, bq) {
        var snap = function () { return JSON.stringify([tq.text, tq.options, tq.correct, tq.tfAnswers, tq.shortAnswer, tq.solution, tq.tfSol, tq.level]); };
        var before = snap(), t = qT(bq);
        tq.text = bq.text;
        if (t === 'mc') {
            var bo = bq.options || [], ci = 0, i;
            for (i = 0; i < bo.length; i++) if (bo[i] && bo[i].letter === bq.correct) { ci = i; break; }
            tq.options = bo.map(function (o, k) { return Object.assign({}, o, { letter: LET[k] || String(k + 1) }); });
            tq.correct = LET[ci] || 'A';
        } else if (t === 'tf') {
            var old = tq.options || [];
            tq.options = [0, 1, 2, 3].map(function (k) { return Object.assign({}, old[k] || {}, { letter: 'abcd'.charAt(k), text: (bq.options && bq.options[k] && bq.options[k].text) || '' }); });
            tq.tfAnswers = [0, 1, 2, 3].map(function (k) { return !!(bq.tfAnswers && bq.tfAnswers[k]); });
            if (Array.isArray(bq.tfSol)) tq.tfSol = bq.tfSol.slice(); else delete tq.tfSol;
        } else {
            tq.shortAnswer = String(bq.shortAnswer == null ? '' : bq.shortAnswer);
        }
        if (bq.solution) tq.solution = bq.solution; else delete tq.solution;
        if (bq.level) tq.level = bq.level; else delete tq.level;
        return snap() !== before;
    }

    function touchTopic(t) {
        t.updatedAt = Date.now();
        try { if (typeof markTopicLocallyModified === 'function') markTopicLocallyModified(t.id); } catch (e) {}
    }
    function persistTopics() {
        try { if (typeof saveToStorage === 'function') saveToStorage(); } catch (e) { console.error(e); }
        try { if (window.CloudSync && CloudSync.schedule) CloudSync.schedule(true); } catch (e) {}
    }

    /* Giáo viên vừa sửa 1 câu trong NGÂN HÀNG ĐỀ (oldQ = bản trước khi sửa, newQ = bản sau khi sửa) */
    function onBankEdit(bankKey, oldQ, newQ) {
        var out = { topics: 0, questions: 0, drafts: 0, results: 0 };
        if (!oldQ || !newQ) return out;
        var ofp = fpQ(oldQ), ot = qT(oldQ);
        if (!ofp) return out;

        // 1) Đề thi đã lưu trong Thư viện
        var list = (typeof savedTopics !== 'undefined' && Array.isArray(savedTopics)) ? savedTopics : [];
        var topicChanged = false;
        list.forEach(function (topic) {
            if (!topic || !Array.isArray(topic.questions)) return;
            var ch = false;
            topic.questions.forEach(function (tq) {
                if (!tq || qT(tq) !== ot || fpQ(tq) !== ofp) return;
                if (applyBankToTopicQ(tq, newQ)) { ch = true; out.questions++; }
            });
            if (ch) { touchTopic(topic); out.topics++; topicChanged = true; }
        });
        if (topicChanged) persistTopics();

        // 2) Đề đang soạn trong khung "Tạo và chỉnh sửa đề thi" (chưa lưu)
        try {
            if (typeof editorDraftQuestions !== 'undefined' && Array.isArray(editorDraftQuestions) && editorDraftQuestions.length) {
                var dch = false;
                editorDraftQuestions.forEach(function (d) {
                    if (!d || qT(d) !== ot) return;
                    var dq = { type: d.type, text: d.text, options: (d.options || []).map(function (o) { return { text: o && o.text }; }) };
                    if (fpQ(dq) !== ofp) return;
                    var t = qT(newQ);
                    d.text = newQ.text;
                    if (t === 'mc') {
                        var bo = newQ.options || [], ci = 0, i;
                        for (i = 0; i < bo.length; i++) if (bo[i] && bo[i].letter === newQ.correct) { ci = i; break; }
                        d.options = bo.map(function (o) { return { text: o.text }; });
                        d.correctIndex = ci;
                    } else if (t === 'tf') {
                        d.options = [0, 1, 2, 3].map(function (k) { return { text: (newQ.options && newQ.options[k] && newQ.options[k].text) || '' }; });
                        d.tf = [0, 1, 2, 3].map(function (k) { return !!(newQ.tfAnswers && newQ.tfAnswers[k]); });
                        if (Array.isArray(newQ.tfSol)) d.tfSol = [0, 1, 2, 3].map(function (k) { return String(newQ.tfSol[k] || ''); });
                    } else d.answer = String(newQ.shortAnswer == null ? '' : newQ.shortAnswer);
                    d.solution = String(newQ.solution || '');
                    if (newQ.level) d.level = newQ.level; else delete d.level;
                    dch = true; out.drafts++;
                });
                if (dch && typeof renderEditorForm === 'function') renderEditorForm();
            }
        } catch (e) { console.error('[CODE178] drafts', e); }

        // 3) Kết quả học sinh tự chấm lại theo đáp án mới
        var rg = regradeAll(true, true);
        out.results = rg.results + rg.snaps;
        return out;
    }

    /* Đồng bộ toàn bộ: mọi câu trong các đề thi trùng với câu trong Ngân hàng đề nhưng khác đáp án -> cập nhật theo Ngân hàng đề */
    function syncAllFromBank(silent) {
        var B = window.CODE129Bank;
        if (!B || !B.allKeys || !B.getQuestions) { toast('Chưa mở được Ngân hàng đề.'); return null; }
        var map = {}, keys = B.allKeys();
        keys.forEach(function (k) { (B.getQuestions(k) || []).forEach(function (q) { var f = fpQ(q); if (f) map[f] = q; }); });
        var list = (typeof savedTopics !== 'undefined' && Array.isArray(savedTopics)) ? savedTopics : [];
        var todo = [];
        list.forEach(function (topic) {
            if (!topic || !Array.isArray(topic.questions)) return;
            topic.questions.forEach(function (tq) {
                var bq = map[fpQ(tq)];
                if (bq && qT(bq) === qT(tq) && keyOf(bq) !== keyOf(tq)) todo.push({ topic: topic, tq: tq, bq: bq });
            });
        });
        if (!todo.length) {
            var r0 = regradeAll(true, true);
            if (!silent) toast(r0.results + r0.snaps ? 'Đã chấm lại ' + (r0.results + r0.snaps) + ' bài làm theo đáp án hiện tại.' : 'Mọi đề thi đã khớp với Ngân hàng đề; điểm học sinh đã đúng theo đáp án hiện tại.');
            return { questions: 0, topics: 0, results: r0.results + r0.snaps };
        }
        if (!silent && !confirm('Có ' + todo.length + ' câu trong các đề thi đang có đáp án KHÁC Ngân hàng đề.\nCập nhật các câu này theo Ngân hàng đề và chấm lại điểm của học sinh?')) return null;
        var ids = {};
        todo.forEach(function (x) { if (applyBankToTopicQ(x.tq, x.bq)) { ids[x.topic.id] = x.topic; } });
        Object.keys(ids).forEach(function (id) { touchTopic(ids[id]); });
        persistTopics();
        var rg = regradeAll(true, true);
        var res = { questions: todo.length, topics: Object.keys(ids).length, results: rg.results + rg.snaps };
        if (!silent) toast('Đã đồng bộ ' + res.questions + ' câu / ' + res.topics + ' đề thi; chấm lại ' + res.results + ' bài làm của học sinh.', 6000);
        return res;
    }

    /* ============================================================
       PHẦN 2B: CHẤM LẠI KẾT QUẢ HỌC SINH THEO ĐÁP ÁN HIỆN TẠI CỦA ĐỀ
       detail.qs  = bản đề học sinh đã làm (có thể đã đảo câu / đảo đáp án), detail.ans = bài làm.
       Chỉ chấm lại khi đáp án đúng của đề KHÁC với bản học sinh đã làm (điểm cũ không bị đụng tới nếu đáp án không đổi).
       ============================================================ */
    function topicSig(topic, cache) {
        if (cache && cache[topic.id]) return cache[topic.id];
        var s = hash(JSON.stringify([
            topic.questions.map(function (q) { return [q.type, (q.options || []).map(function (o) { return o && [o.letter, o.text]; }), q.correct, q.tfAnswers, q.shortAnswer, q.pts, q.tfPts]; }),
            topic.scoring || null, topic.subject || '', topic.shuffle || null
        ]));
        if (cache) cache[topic.id] = s;
        return s;
    }

    function tfPermutation(dq, b, shuffled) {
        var bt = (b.options || []).map(function (o) { return norm(o && o.text); });
        var dt = (dq.options || []).map(function (o) { return norm(o && o.text); });
        var used = {}, perm = [], j, k, found;
        for (j = 0; j < dt.length; j++) {
            found = -1;
            for (k = 0; k < bt.length; k++) if (!used[k] && bt[k] === dt[j]) { found = k; break; }
            if (found < 0) { perm = null; break; }
            used[found] = 1; perm.push(found);
        }
        if (perm) return perm;
        return shuffled ? null : dt.map(function (_, i) { return i; });
    }

    /* Cập nhật đáp án đúng trong bản đề học sinh đã làm theo đáp án hiện tại của đề. Trả về true nếu có câu đổi đáp án */
    function syncKeysIntoDetail(qs, topic) {
        var base = normalizeQuestionLetters(clone(topic.questions)), byId = {}, byFp = {}, changed = false;
        base.forEach(function (b) { byId[b.id] = b; byFp[fpQ(b)] = b; });
        var sameCount = base.length === qs.length, shuf = (topic.shuffle && topic.shuffle.o) || {};
        qs.forEach(function (dq) {
            var b = byId[dq.id];
            if (!(b && qT(b) === qT(dq) && (sameCount || fpQ(b) === fpQ(dq)))) { b = byFp[fpQ(dq)]; if (b && qT(b) !== qT(dq)) b = null; }
            if (!b) return;
            var t = qT(dq);
            if (t === 'mc') {
                var map = dq._letterMap, nc = map ? map[b.correct] : b.correct;
                if (nc && nc !== dq.correct) { dq.correct = nc; changed = true; }
            } else if (t === 'tf') {
                var perm = tfPermutation(dq, b, !!shuf.tf);
                if (perm) {
                    var na = perm.map(function (k) { return !!(b.tfAnswers && b.tfAnswers[k]); }), oa = (dq.tfAnswers || []).map(Boolean);
                    if (JSON.stringify(na) !== JSON.stringify(oa)) { dq.tfAnswers = na; changed = true; }
                }
            } else {
                var ns = String(b.shortAnswer == null ? '' : b.shortAnswer);
                if (ns !== String(dq.shortAnswer == null ? '' : dq.shortAnswer)) { dq.shortAnswer = ns; changed = true; }
            }
        });
        return changed;
    }

    function computeFor(qs, ans, topic) {
        var sv = { q: questionsData, a: userAnswers, s: currentScoring, j: currentSubject };
        try {
            questionsData = qs; userAnswers = ans || {};
            currentScoring = topic.scoring || null; currentSubject = topic.subject || 'Hóa học';
            qs.forEach(function (q) { var ua = userAnswers[q.id]; if (ua) ua.isCorrect = !!questionFullyCorrect(q, ua); });
            return computeResult();
        } finally { questionsData = sv.q; userAnswers = sv.a; currentScoring = sv.s; currentSubject = sv.j; }
    }

    var lastRun = 0;
    function regradeAll(quiet, force, urgent) {
        var out = { results: 0, snaps: 0 };
        if (!force && !urgent && Date.now() - lastRun < 3000) return out;   // tránh chạy dồn dập khi giao diện vẽ lại liên tục
        lastRun = Date.now();
        try {
            if (typeof studentResultsByTopic === 'undefined' || typeof savedTopics === 'undefined') return out;
            var byId = {}, sigCache = {};
            (savedTopics || []).forEach(function (t) { if (t && t.id && Array.isArray(t.questions) && t.questions.length) byId[t.id] = t; });

            var resChanged = false;
            Object.keys(studentResultsByTopic || {}).forEach(function (tid) {
                var topic = byId[tid], arr = studentResultsByTopic[tid];
                if (!topic || !Array.isArray(arr)) return;
                var sig = null;
                arr.forEach(function (r) {
                    if (!r || !r.detail || Array.isArray(r.detail) || !Array.isArray(r.detail.qs) || !r.detail.qs.length) return;
                    if (sig === null) sig = topicSig(topic, sigCache);
                    if (!force && r.ks === sig) return;
                    var d = r.detail;
                    if (syncKeysIntoDetail(d.qs, topic)) {
                        var res = computeFor(d.qs, d.ans, topic), ns = fmtPoints(res.score10);
                        if (r.prevScore10 == null) r.prevScore10 = r.score10;
                        r.score10 = ns; r.scorePercent = res.percent; r.firstTryCorrect = res.full; r.regradedAt = Date.now();
                        out.results++; resChanged = true;
                    }
                    r.ks = sig;
                });
            });
            if (resChanged) { try { saveStudentResultsToStorage(); } catch (e) {} }

            // Bài làm đã lưu để "Xem lại kết quả" (phía học sinh)
            if (typeof loadAttempts === 'function') {
                var map = loadAttempts(), snChanged = false;
                Object.keys(map).forEach(function (k) {
                    var sn = map[k], topic = sn && byId[sn.topicId];
                    if (!topic || !Array.isArray(sn.questions) || !sn.questions.length) return;
                    var sig = topicSig(topic, sigCache);
                    if (!force && sn.ks === sig) return;
                    if (syncKeysIntoDetail(sn.questions, topic)) {
                        var res = computeFor(sn.questions, sn.answers, topic);
                        sn.result = Object.assign(sn.result || {}, { correct: res.full, percent: res.percent, score10: fmtPoints(res.score10), parts: res.parts, earned: res.earned, max: res.max });
                        out.snaps++; snChanged = true;
                    }
                    sn.ks = sig;
                });
                if (snChanged || Object.keys(map).some(function (k) { return map[k] && map[k].ks; })) { try { saveAttempts(map); } catch (e) {} }
            }

            if (out.results || out.snaps) {
                try { if (window.CloudSync && CloudSync.schedule) CloudSync.schedule(true); } catch (e) {}
                if (!quiet) {
                    toast(isStu() ? 'Giáo viên vừa điều chỉnh đáp án: điểm bài làm của em đã được cập nhật.' : 'Đáp án đề đã được điều chỉnh: đã tự chấm lại ' + (out.results + out.snaps) + ' bài làm của học sinh.', 6000);
                }
                try { if (typeof renderLibraryList === 'function') renderLibraryList(); } catch (e) {}
                try { var m = document.getElementById('class-modal'); if (m && !m.classList.contains('hidden') && typeof cmRender === 'function') cmRender(); } catch (e) {}
                try { var rm = document.getElementById('results-modal'); if (rm && !rm.classList.contains('hidden') && typeof renderResultsModalContent === 'function') renderResultsModalContent(); } catch (e) {}
            }
        } catch (e) { console.error('[CODE178] regrade', e); }
        return out;
    }

    /* ============================================================
       PHẦN 1: TAB TIẾN BỘ - kỳ đánh giá chốt ngày 30 hàng tháng
       Kỳ của "tháng M" = từ hết ngày 30 tháng M-1 đến hết ngày 30 tháng M (tháng ngắn hơn: chốt ngày cuối tháng).
       ============================================================ */
    var UP = 0.5, BIG = 1.5;      // ngưỡng chênh lệch điểm TB: ≥ +0,5 tiến bộ; ≥ +1,5 tiến bộ vượt bậc; ≤ -0,5 giảm sút; ≤ -1,5 giảm nhiều
    var pgKey = null, pgFilter = 'all';

    function cutoff(y, m) { var d = Math.min(30, new Date(y, m + 1, 0).getDate()); return new Date(y, m, d, 23, 59, 59, 999).getTime(); }
    function periodOf(y, m) {
        var dt = new Date(y, m, 1), yy = dt.getFullYear(), mm = dt.getMonth(), pm = new Date(yy, mm - 1, 1);
        var s = cutoff(pm.getFullYear(), pm.getMonth()) + 1, e = cutoff(yy, mm);
        return { key: yy + '-' + pad(mm + 1), y: yy, m: mm, start: s, end: e, label: 'Tháng ' + (mm + 1) + '/' + yy };
    }
    function prevOf(p) { return periodOf(p.y, p.m - 1); }
    function dmy(ts) { var d = new Date(ts); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); }
    function closedNow(p) { return Date.now() >= p.end - 86399999; }       // từ 0h ngày chốt trở đi là đã chốt
    function periodList() {
        var now = new Date(), out = [];
        for (var i = 0; i < 12; i++) out.push(periodOf(now.getFullYear(), now.getMonth() - i));
        return out;
    }
    function defaultKey() { var l = periodList(); return (closedNow(l[0]) ? l[0] : l[1]).key; }
    function periodByKey(k) { var l = periodList(); for (var i = 0; i < l.length; i++) if (l[i].key === k) return l[i]; return l[0]; }

    function pickAttempt(all) {
        var mode = (typeof cmScoreMode !== 'undefined') ? cmScoreMode : 'latest';
        if (mode === 'first') return all[0];
        if (mode === 'best') return all.reduce(function (b, x) { return (x.val !== null && (b.val === null || x.val > b.val)) ? x : b; }, all[0]);
        return all[all.length - 1];
    }
    function statsOf(cls, s, start, end) {
        var vals = [], done = 0, due = 0, late = 0, tries = 0;
        (cls.assignments || []).forEach(function (a) {
            var isDue = (a.assignedAt >= start && a.assignedAt <= end) || (a.dueAt && a.dueAt >= start && a.dueAt <= end);
            var all = cmAttemptsOf(cls, s, a).filter(function (x) { return x.ts >= start && x.ts <= end; });
            if (isDue) due++;
            if (!all.length) return;
            tries += all.length;
            var p = pickAttempt(all);
            if (isDue) done++;
            if (p.late) late++;
            if (p.val !== null) vals.push(p.val);
        });
        var sum = vals.reduce(function (p, c) { return p + c; }, 0);
        return { avg: vals.length ? sum / vals.length : null, n: vals.length, max: vals.length ? Math.max.apply(null, vals) : null, due: due, done: done, late: late, tries: tries, rate: due ? Math.min(1, done / due) : null };
    }

    function rankOf(v) { return v === null ? '' : v >= 8 ? 'Giỏi' : v >= 6.5 ? 'Khá' : v >= 5 ? 'Trung bình' : 'Yếu'; }
    function pick(arr, seed) { return arr[parseInt(hash(seed).split('.')[0], 36) % arr.length]; }

    function makeComment(s, cur, prev, delta, trend, p) {
        var fn = (typeof cmLastName === 'function' ? cmLastName(s.name) : String(s.name).split(/\s+/).pop()) || 'em';
        var seed = s.id + '|' + p.key + '|' + trend, a = fmt(prev && prev.avg), b = fmt(cur.avg), d = fmt(Math.abs(delta));
        var txt = '';
        if (trend === 'none') {
            txt = pick([
                'Em ' + fn + ' chưa có bài nộp trong kỳ này. Thầy/Cô tin em vẫn đang cố gắng, hãy làm bài sớm để Thầy/Cô đồng hành cùng em nhé!',
                'Kỳ này Thầy/Cô chưa thấy bài làm của em ' + fn + '. Mỗi bài làm là một bước tiến, em hãy bắt đầu lại từ bài đầu tiên nhé, Thầy/Cô luôn ủng hộ em!'
            ], seed);
        } else if (trend === 'new') {
            txt = cur.avg >= 8
                ? 'Khởi đầu thật ấn tượng! Em ' + fn + ' đạt điểm trung bình ' + b + ' ngay kỳ đầu. Hãy giữ vững phong độ này nhé, Thầy/Cô rất tự hào về em!'
                : cur.avg >= 5
                    ? 'Em ' + fn + ' có khởi đầu tốt với điểm trung bình ' + b + '. Cứ đều đặn làm bài và xem lại các câu sai, em sẽ tiến bộ rất nhanh. Cố lên em!'
                    : 'Em ' + fn + ' đã bắt đầu làm bài, đó là điều đáng khen! Điểm trung bình hiện là ' + b + ', em hãy ôn kĩ lí thuyết và xem lời giải các câu sai, Thầy/Cô tin em sẽ bứt phá ở kỳ tới.';
        } else if (trend === 'up') {
            txt = delta >= BIG
                ? pick([
                    '🎉 Tiến bộ vượt bậc! Điểm trung bình của em ' + fn + ' tăng từ ' + a + ' lên ' + b + ' (+' + d + '). Đây là kết quả của sự chăm chỉ và nỗ lực đáng khen. Thầy/Cô rất tự hào, em hãy giữ vững nhịp học này nhé!',
                    '🌟 Em ' + fn + ' đã có bước nhảy ấn tượng: từ ' + a + ' lên ' + b + ' điểm (+' + d + '). Sự cố gắng của em đã được đền đáp xứng đáng. Tiếp tục phát huy, em còn có thể làm tốt hơn nữa!'
                ], seed)
                : pick([
                    '👏 Em ' + fn + ' đã tiến bộ rõ rệt: điểm trung bình tăng từ ' + a + ' lên ' + b + ' (+' + d + '). Thầy/Cô ghi nhận sự cố gắng của em, hãy tiếp tục duy trì nhé!',
                    '💪 Điểm trung bình của em ' + fn + ' đã nhích lên từ ' + a + ' đến ' + b + ' (+' + d + '). Từng bước nhỏ mỗi ngày tạo nên thành công lớn, cố lên em!'
                ], seed);
            if (cur.avg >= 8) txt += ' Em đang ở mức Giỏi, thật xuất sắc!';
        } else if (trend === 'down') {
            txt = delta <= -BIG
                ? pick([
                    'Điểm trung bình của em ' + fn + ' kỳ này giảm từ ' + a + ' xuống ' + b + ' (-' + d + '). Ai cũng có lúc gặp khó khăn, em đừng nản lòng nhé. Em hãy xem lại các câu sai, hỏi Thầy/Cô phần chưa hiểu; Thầy/Cô luôn sẵn sàng hỗ trợ và tin em sẽ lấy lại phong độ!',
                    'Kỳ này kết quả của em ' + fn + ' chưa được như mong đợi (' + a + ' → ' + b + '). Đây chỉ là một khúc quanh, em hãy dành thêm thời gian ôn lại kiến thức nền tảng, Thầy/Cô sẽ đồng hành cùng em. Cố lên em!'
                ], seed)
                : pick([
                    'Điểm trung bình của em ' + fn + ' giảm nhẹ từ ' + a + ' xuống ' + b + ' (-' + d + '). Không sao đâu em, hãy xem lại các câu làm sai để rút kinh nghiệm, kỳ sau chắc chắn em sẽ làm tốt hơn!',
                    'Em ' + fn + ' có chút chững lại (' + a + ' → ' + b + '). Thầy/Cô tin em hoàn toàn có thể lấy lại phong độ, hãy ôn lại phần chưa vững và làm bài đều đặn hơn nhé!'
                ], seed);
        } else {
            txt = cur.avg >= 8
                ? pick([
                    'Em ' + fn + ' duy trì phong độ xuất sắc với điểm trung bình ' + b + ' (' + rankOf(cur.avg) + '). Thầy/Cô rất hài lòng, em hãy tiếp tục giữ vững và thử sức với các câu vận dụng cao nhé!',
                    '🌟 Kết quả ổn định ở mức cao (' + b + ' điểm) – em ' + fn + ' học rất đều tay. Hãy phát huy và giúp đỡ các bạn cùng tiến bộ nhé!'
                ], seed)
                : cur.avg >= 5
                    ? 'Em ' + fn + ' giữ được kết quả ổn định (điểm trung bình ' + b + '). Để bứt phá, em hãy xem lại lời giải các câu sai và luyện thêm các câu vận dụng, Thầy/Cô tin em sẽ tiến bộ hơn ở kỳ tới!'
                    : 'Điểm trung bình của em ' + fn + ' đang ở mức ' + b + ' – cần cố gắng thêm. Em hãy ôn lại kiến thức cơ bản, làm bài đều mỗi tuần và hỏi Thầy/Cô khi chưa hiểu, từng bước nhỏ sẽ giúp em tiến lên!';
        }
        if (trend !== 'none') {
            if (cur.rate !== null && cur.due > 0 && cur.rate < 0.6) txt += ' Em cũng nhớ hoàn thành đầy đủ các bài được giao (' + cur.done + '/' + cur.due + ' bài) để kết quả tốt hơn nhé.';
            else if (cur.rate === 1 && cur.due >= 2) txt += ' Em còn nộp đủ ' + cur.done + '/' + cur.due + ' bài được giao – rất đáng khen!';
            if (cur.late >= 2) txt += ' Lưu ý nộp bài đúng hạn hơn nhé.';
        }
        return txt;
    }

    function compute(cls, p) {
        var pv = prevOf(p), rows = [];
        var notes = ((cls.pgNotes || {})[p.key]) || {};
        (typeof cmSortedStudents === 'function' ? cmSortedStudents(cls) : cls.students).forEach(function (s) {
            var cur = statsOf(cls, s, p.start, p.end), prev = statsOf(cls, s, pv.start, pv.end), trend, delta = null;
            if (cur.avg === null) trend = 'none';
            else if (prev.avg === null) trend = 'new';
            else { delta = cur.avg - prev.avg; trend = delta >= UP ? 'up' : delta <= -UP ? 'down' : 'steady'; }
            var auto = makeComment(s, cur, prev, delta, trend, p);
            rows.push({ s: s, cur: cur, prev: prev, delta: delta, trend: trend, auto: auto, note: notes[s.id] || '', comment: notes[s.id] || auto });
        });
        var cnt = { up: 0, down: 0, steady: 0, 'new': 0, none: 0 };
        rows.forEach(function (r) { cnt[r.trend]++; });
        var avgOf = function (key) { var v = rows.map(function (r) { return r[key].avg; }).filter(function (x) { return x !== null; }); return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null; };
        var ca = avgOf('cur'), pa = avgOf('prev');
        return { p: p, pv: pv, rows: rows, cnt: cnt, classAvg: ca, prevAvg: pa, classDelta: (ca !== null && pa !== null) ? ca - pa : null };
    }

    var TR = {
        up: { ico: '▲', txt: 'Tiến bộ', bg: '#dcfce7', fg: '#166534', bd: '#86efac' },
        down: { ico: '▼', txt: 'Giảm sút', bg: '#fee2e2', fg: '#991b1b', bd: '#fca5a5' },
        steady: { ico: '●', txt: 'Ổn định', bg: '#e0f2fe', fg: '#075985', bd: '#7dd3fc' },
        'new': { ico: '★', txt: 'Có điểm kỳ đầu', bg: '#fef9c3', fg: '#854d0e', bd: '#fde047' },
        none: { ico: '—', txt: 'Chưa có bài', bg: '#f1f5f9', fg: '#475569', bd: '#cbd5e1' }
    };
    function chip(t) { var x = TR[t]; return '<span style="display:inline-block;padding:2px 10px;border-radius:999px;font-weight:900;font-size:13px;background:' + x.bg + ';color:' + x.fg + ';border:1px solid ' + x.bd + '">' + x.ico + ' ' + x.txt + '</span>'; }
    function deltaTxt(d) { if (d === null) return '—'; return (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d)); }
    function deltaColor(d) { return d === null ? '#64748b' : d >= UP ? '#16a34a' : d <= -UP ? '#dc2626' : '#0369a1'; }

    function curCls() { return (typeof cmGetClass === 'function' && typeof cmClassId !== 'undefined') ? cmGetClass(cmClassId) : null; }

    function progressHtml(cls) {
        if (!cls.students.length) return '<div class="cm-card p-8 text-center text-sm font-bold text-slate-500">Lớp chưa có học sinh. Hãy thêm ở thẻ <b>👥 Học sinh</b>.</div>';
        if (!cls.assignments.length) return '<div class="cm-card p-8 text-center text-sm font-bold text-slate-500">Chưa giao đề nào. Hãy sang thẻ <b>📤 Giao đề</b> để giao đề cho lớp, kết quả sẽ được đánh giá theo từng tháng.</div>';
        if (!pgKey) pgKey = defaultKey();
        var p = periodByKey(pgKey), D = compute(cls, p), closed = closedNow(p);

        var opts = periodList().map(function (x) {
            return '<option value="' + x.key + '"' + (x.key === p.key ? ' selected' : '') + '>' + x.label + ' (' + dmy(x.start) + ' → ' + dmy(x.end) + ')' + (closedNow(x) ? '' : ' – đang diễn ra') + '</option>';
        }).join('');

        // Nhắc ngày chốt 30 hàng tháng
        var now = new Date(), thisCut = periodOf(now.getFullYear(), now.getMonth()), nextEnd = closedNow(thisCut) ? periodOf(now.getFullYear(), now.getMonth() + 1) : thisCut;
        var todayIsCut = new Date().getDate() === new Date(thisCut.end).getDate() && now.getMonth() === thisCut.m;
        var left = Math.max(0, Math.ceil((nextEnd.end - 86399999 - Date.now()) / 86400000));
        var banner = todayIsCut
            ? '<div style="background:#fef3c7;border:2px solid #f59e0b;border-radius:12px;padding:10px 14px;font-weight:800;color:#92400e;margin-bottom:12px">📅 Hôm nay là ngày chốt đánh giá tiến bộ tháng ' + (thisCut.m + 1) + '. Hãy xem nhận xét bên dưới, sao chép gửi học sinh / phụ huynh hoặc xuất Excel nhé!</div>'
            : '<div style="background:#ecfeff;border:1px solid #a5f3fc;border-radius:12px;padding:8px 14px;font-weight:700;color:#0e7490;margin-bottom:12px;font-size:14px">📅 Kỳ đánh giá tiếp theo chốt vào ngày ' + dmy(nextEnd.end) + (left > 0 ? ' (còn ' + left + ' ngày)' : '') + '. Điểm của kỳ đang diễn ra là tạm tính.</div>';

        banner += sentLine(cls, p);   // [CODE193]
        var head = '<div class="flex flex-wrap items-center gap-2 mb-3">'
            + '<label class="text-xs font-black text-slate-600 uppercase">Kỳ đánh giá:</label>'
            + '<select class="cm-inp cursor-pointer" onchange="CODE178.setPeriod(this.value)">' + opts + '</select>'
            + '<div class="flex-1"></div>'
            + '<button type="button" class="cm-btn bg-amber-50 text-amber-800 border-amber-300" onclick="CODE178.syncAll()" title="Cập nhật đáp án các đề thi theo Ngân hàng đề và chấm lại điểm học sinh">🔄 Đồng bộ đáp án &amp; chấm lại</button>'
            + '<button type="button" class="cm-btn bg-sky-50 text-sky-700 border-sky-300" onclick="CODE178.copyAll()">📋 Sao chép nhận xét</button>'
            + '<button type="button" class="cm-btn bg-indigo-600 text-white" onclick="CODE178.sendFeedback()" title="Gửi nhận xét của kỳ đang chọn đến từng học sinh">📨 Gửi nhận xét</button>'
            + '<button type="button" class="cm-btn bg-emerald-600 text-white" onclick="CODE178.exportXlsx()">⬇️ Xuất Excel</button></div>';

        var c = D.cnt;
        var card = function (label, v, bg, fg) { return '<div style="background:' + bg + ';border-radius:14px;padding:8px 12px;text-align:center;min-width:92px;flex:1"><div style="font-size:24px;font-weight:900;color:' + fg + ';line-height:1.1">' + v + '</div><div style="font-size:12px;font-weight:900;color:' + fg + ';text-transform:uppercase">' + label + '</div></div>'; };
        var cd = D.classDelta;
        var sum = '<div class="cm-card p-3 mb-3"><div class="flex flex-wrap items-center gap-2 mb-2">'
            + '<div style="font-weight:900;color:#0f766e;font-size:15px">' + p.label + ' • ' + dmy(p.start) + ' → ' + dmy(p.end) + (closed ? ' • <span style="color:#16a34a">đã chốt</span>' : ' • <span style="color:#d97706">tạm tính</span>') + '</div>'
            + '<div class="flex-1"></div>'
            + '<div style="font-weight:800;font-size:14px;color:#334155">ĐTB lớp: <b>' + fmt(D.classAvg) + '</b> (kỳ trước ' + fmt(D.prevAvg) + ')' + (cd !== null ? ' <span style="color:' + deltaColor(cd) + ';font-weight:900">' + (cd >= UP ? '▲' : cd <= -UP ? '▼' : '●') + ' ' + deltaTxt(cd) + '</span>' : '') + '</div></div>'
            + '<div class="flex flex-wrap gap-2">' + card('Tiến bộ', c.up, '#dcfce7', '#166534') + card('Ổn định', c.steady, '#e0f2fe', '#075985') + card('Giảm sút', c.down, '#fee2e2', '#991b1b') + card('Điểm kỳ đầu', c['new'], '#fef9c3', '#854d0e') + card('Chưa có bài', c.none, '#f1f5f9', '#475569') + '</div></div>';

        // Tuyên dương / Cần quan tâm
        var ups = D.rows.filter(function (r) { return r.trend === 'up'; }).sort(function (a, b) { return b.delta - a.delta; }).slice(0, 5);
        var downs = D.rows.filter(function (r) { return r.trend === 'down'; }).sort(function (a, b) { return a.delta - b.delta; }).slice(0, 5);
        var tops = D.rows.filter(function (r) { return r.cur.avg !== null; }).sort(function (a, b) { return b.cur.avg - a.cur.avg; }).slice(0, 3);
        var li = function (r, kind) { return '<div style="font-weight:800;font-size:14px;color:#0f172a">' + (kind === 'top' ? '🏅 ' : kind === 'up' ? '🌱 ' : '🤝 ') + esc(r.s.name) + ' <span style="color:' + (kind === 'top' ? '#0f766e' : deltaColor(r.delta)) + ';font-weight:900">' + (kind === 'top' ? fmt(r.cur.avg) + ' điểm' : fmt(r.prev.avg) + ' → ' + fmt(r.cur.avg) + ' (' + deltaTxt(r.delta) + ')') + '</span></div>'; };
        var box = function (title, color, items, empty) { return '<div class="cm-card p-3" style="flex:1;min-width:230px;border-color:' + color + '"><div style="font-weight:900;color:' + color + ';font-size:13px;text-transform:uppercase;margin-bottom:4px">' + title + '</div>' + (items.length ? items.join('') : '<div style="font-size:13px;color:#94a3b8;font-weight:700">' + empty + '</div>') + '</div>'; };
        var hl = '<div class="flex flex-wrap gap-3 mb-3">'
            + box('🎖️ Tuyên dương tiến bộ', '#16a34a', ups.map(function (r) { return li(r, 'up'); }), 'Chưa có học sinh tăng ≥ ' + fmt(UP) + ' điểm.')
            + box('🏆 Điểm trung bình cao nhất', '#0d9488', tops.map(function (r) { return li(r, 'top'); }), 'Chưa có dữ liệu.')
            + box('💛 Cần quan tâm, động viên', '#d97706', downs.map(function (r) { return li(r, 'down'); }), 'Không có học sinh giảm sút.') + '</div>';

        var fl = [['all', 'Tất cả'], ['up', '▲ Tiến bộ'], ['steady', '● Ổn định'], ['down', '▼ Giảm sút'], ['new', '★ Kỳ đầu'], ['none', '— Chưa có bài']].map(function (x) {
            return '<button type="button" class="cm-btn ' + (pgFilter === x[0] ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-600 border-slate-300') + '" onclick="CODE178.setFilter(\'' + x[0] + '\')">' + x[1] + '</button>';
        }).join(' ');

        var shown = D.rows.filter(function (r) { return pgFilter === 'all' || r.trend === pgFilter; });
        var cards = shown.map(function (r, i) {
            var x = TR[r.trend];
            return '<div class="cm-card p-3" style="border-left:6px solid ' + x.fg + '">'
                + '<div class="flex flex-wrap items-center gap-2"><b style="font-size:16px;color:#0f172a">' + esc(r.s.name) + '</b>' + chip(r.trend) + '<div class="flex-1"></div>'
                + '<button type="button" class="cm-btn bg-slate-50 text-slate-600 border-slate-300" style="padding:2px 10px" onclick="CODE178.editNote(\'' + esc(r.s.id) + '\')">✏️ Sửa nhận xét</button></div>'
                + '<div class="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2" style="font-size:14px;font-weight:800;color:#334155">'
                + '<span>Kỳ trước: <b>' + fmt(r.prev.avg) + '</b></span><span>Kỳ này: <b style="color:#0f766e">' + fmt(r.cur.avg) + '</b> ' + (r.cur.avg !== null ? '<span style="font-size:12px;color:#64748b">(' + rankOf(r.cur.avg) + ')</span>' : '') + '</span>'
                + '<span>Chênh lệch: <b style="color:' + deltaColor(r.delta) + '">' + deltaTxt(r.delta) + '</b></span>'
                + '<span>Bài nộp: <b>' + r.cur.done + '/' + r.cur.due + '</b>' + (r.cur.n > r.cur.done ? ' <span style="font-size:12px;color:#64748b">(' + r.cur.n + ' bài có điểm)</span>' : '') + '</span>'
                + (r.cur.max !== null ? '<span>Cao nhất: <b>' + fmt(r.cur.max) + '</b></span>' : '') + '</div>'
                + '<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:' + x.bg + ';color:#0f172a;font-weight:700;font-size:14px;line-height:1.45">💬 ' + esc(r.comment) + (r.note ? ' <span style="font-size:11px;color:#64748b">(đã chỉnh sửa)</span>' : '') + '</div></div>';
        }).join('');
        return banner + head + sum + hl + '<div class="flex flex-wrap items-center gap-2 mb-3">' + fl + '</div>'
            + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:10px">' + (cards || '<div class="cm-card p-6 text-center font-bold text-slate-500">Không có học sinh nào ở nhóm này.</div>') + '</div>'
            + '<div style="font-size:12px;font-weight:700;color:#64748b;margin-top:10px">Cách tính: điểm trung bình của các bài nộp trong kỳ (theo cách tính điểm đang chọn ở thẻ 📒 Bảng điểm). Tiến bộ / giảm sút khi ĐTB chênh ≥ ' + fmt(UP) + ' điểm so với kỳ trước. Kỳ chốt vào ngày 30 hàng tháng (tháng ngắn hơn: ngày cuối tháng).</div>';
    }

    function rerender() { try { if (typeof cmRender === 'function') cmRender(); } catch (e) {} }
    function setPeriod(k) { pgKey = k; rerender(); }
    function setFilter(f) { pgFilter = f; rerender(); }

    function editNote(sid) {
        var cls = curCls(); if (!cls || !pgKey) return;
        var D = compute(cls, periodByKey(pgKey)), row = D.rows.filter(function (r) { return r.s.id === sid; })[0]; if (!row) return;
        var v = prompt('Nhận xét cho ' + row.s.name + ' (để trống = dùng nhận xét tự động):', row.comment);
        if (v === null) return;
        cls.pgNotes = cls.pgNotes || {}; cls.pgNotes[pgKey] = cls.pgNotes[pgKey] || {};
        v = v.trim();
        if (!v || v === row.auto) delete cls.pgNotes[pgKey][sid]; else cls.pgNotes[pgKey][sid] = v;
        try { cmSave(); } catch (e) {}
        rerender();
    }

    function copyAll() {
        var cls = curCls(); if (!cls) return;
        var p = periodByKey(pgKey || defaultKey()), D = compute(cls, p);
        var text = 'NHẬN XÉT TIẾN BỘ ' + p.label.toUpperCase() + ' – LỚP ' + cls.name + ' (' + dmy(p.start) + ' → ' + dmy(p.end) + ')\n\n'
            + D.rows.map(function (r, i) { return (i + 1) + '. ' + r.s.name + ' – ' + TR[r.trend].txt + ' (ĐTB ' + fmt(r.prev.avg) + ' → ' + fmt(r.cur.avg) + ')\n   ' + r.comment; }).join('\n\n');
        try { if (typeof copyTextToClipboard === 'function') copyTextToClipboard(text); else navigator.clipboard.writeText(text); toast('Đã sao chép nhận xét của cả lớp.'); }
        catch (e) { prompt('Sao chép nhận xét:', text); }
    }

    /* ============================================================
       [CODE193] GỬI NHẬN XÉT TIẾN BỘ ĐẾN HỌC SINH (theo từng tháng)
       Lưu trên máy chủ tại s/fb/<mã lớp>/<mã học sinh>/<kỳ>; học sinh chỉ đọc đúng nhánh của mình.
       ============================================================ */
    function sentLine(cls, p) {
        var s = (cls.pgSent || {})[p.key]; if (!s) return '';
        var when = ''; try { when = (typeof cmFmtDate === 'function') ? cmFmtDate(s.ts) : new Date(s.ts).toLocaleString('vi-VN'); } catch (e) {}
        return '<div style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:12px;padding:8px 14px;font-weight:700;color:#3730a3;margin-bottom:12px;font-size:14px">📨 Đã gửi nhận xét ' + esc(p.label) + ' cho ' + s.n + ' học sinh lúc ' + esc(when) + '. Nếu vừa chỉnh sửa nhận xét, hãy bấm “Gửi nhận xét” lần nữa để cập nhật cho học sinh.</div>';
    }
    function sendFeedback() {
        var cls = curCls(); if (!cls) return;
        var a = window.CloudSync && CloudSync.api;
        if (!a || !a.teacherReady()) {
            try { alert('Chưa bật ĐỒNG BỘ nên chưa gửi được nhận xét đến học sinh.\nHãy bật ĐỒNG BỘ (Firebase) rồi bấm lại “Gửi nhận xét”.'); } catch (e) {}
            try { CloudSync.openUI(); } catch (e) {}
            return;
        }
        var p = periodByKey(pgKey || defaultKey()), D = compute(cls, p);
        if (!D.rows.length) { alert('Lớp chưa có học sinh để gửi nhận xét.'); return; }
        var old = (cls.pgSent || {})[p.key];
        var msg = 'Gửi nhận xét ' + p.label + ' của lớp ' + cls.name + ' đến ' + D.rows.length + ' học sinh?\n\nMỗi học sinh chỉ thấy nhận xét của riêng mình, trong mục LỚP HỌC CỦA TÔI.'
            + (closedNow(p) ? '' : '\n\n⚠️ Kỳ này chưa chốt (ngày 30) nên điểm đang là tạm tính.')
            + (old ? '\n\nKỳ này đã gửi trước đó, gửi lại sẽ cập nhật nội dung mới.' : '');
        if (!confirm(msg)) return;
        var now = Date.now(), body = {};
        D.rows.forEach(function (r) {
            var k = a.enc(a.hash(cmNormLoose(r.s.name)));
            body[k + '/' + p.key] = { c: r.comment, t: r.trend, a: r2(r.prev.avg), b: r2(r.cur.avg), d: r2(r.delta), m: p.label, ts: now };
        });
        toast('⏳ Đang gửi nhận xét…', 2500);
        a.req('PATCH', 's', 'fb/' + a.enc(cls.id), body).then(function () {
            cls.pgSent = cls.pgSent || {}; cls.pgSent[p.key] = { ts: now, n: D.rows.length };
            try { cmSave(); } catch (e) {}
            toast('✅ Đã gửi nhận xét ' + p.label + ' đến ' + D.rows.length + ' học sinh.', 4500);
            rerender();
        }).catch(function (e) {
            alert('Chưa gửi được nhận xét: ' + ((e && e.message) || 'kiểm tra mạng / Rules Firebase') + '\nHãy thử lại.');
        });
    }

    function dl(blob, name) {
        var url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    async function exportXlsx() {
        var cls = curCls(); if (!cls) return;
        var p = periodByKey(pgKey || defaultKey()), D = compute(cls, p);
        var safe = String(cls.name).replace(/[^a-zA-Z0-9À-ỹ_-]/g, '');
        var title = 'Danh_gia_tien_bo_' + safe + '_' + p.key;
        var head = ['STT', 'Họ và tên', 'ĐTB kỳ trước', 'ĐTB kỳ này', 'Chênh lệch', 'Xếp loại kỳ này', 'Số bài giao', 'Số bài nộp', 'Số bài nộp trễ', 'Điểm cao nhất', 'Xu hướng', 'Nhận xét'];
        var aoa = D.rows.map(function (r, i) { return [i + 1, r.s.name, r2(r.prev.avg), r2(r.cur.avg), r2(r.delta), rankOf(r.cur.avg), r.cur.due, r.cur.done, r.cur.late, r2(r.cur.max), TR[r.trend].txt, r.comment]; });
        var sum = [
            ['ĐÁNH GIÁ TIẾN BỘ - LỚP ' + cls.name], ['Kỳ đánh giá', p.label + ' (' + cmFmtDate(p.start).slice(0, 10) + ' → ' + cmFmtDate(p.end).slice(0, 10) + ')'],
            ['Trạng thái', closedNow(p) ? 'Đã chốt (ngày 30)' : 'Tạm tính'], ['Sĩ số', cls.students.length],
            ['ĐTB lớp kỳ này', r2(D.classAvg)], ['ĐTB lớp kỳ trước', r2(D.prevAvg)], ['Chênh lệch ĐTB lớp', r2(D.classDelta)], [],
            ['Tiến bộ', D.cnt.up], ['Ổn định', D.cnt.steady], ['Giảm sút', D.cnt.down], ['Có điểm kỳ đầu', D.cnt['new']], ['Chưa có bài', D.cnt.none]
        ];
        if (typeof XLSX === 'undefined' && window.__code98LoadLib) {
            toast('Đang tải thư viện Excel…', 2500);
            try { await window.__code98LoadLib('XLSX', ['https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js']); } catch (e) {}
        }
        if (typeof XLSX !== 'undefined') {
            try {
                var wb = XLSX.utils.book_new();
                var ws1 = XLSX.utils.aoa_to_sheet([head].concat(aoa));
                ws1['!cols'] = [{ wch: 5 }, { wch: 26 }, { wch: 12 }, { wch: 12 }, { wch: 11 }, { wch: 14 }, { wch: 11 }, { wch: 11 }, { wch: 13 }, { wch: 12 }, { wch: 14 }, { wch: 90 }];
                var ws2 = XLSX.utils.aoa_to_sheet(sum); ws2['!cols'] = [{ wch: 26 }, { wch: 40 }];
                XLSX.utils.book_append_sheet(wb, ws1, 'Tiến bộ HS');
                XLSX.utils.book_append_sheet(wb, ws2, 'Tổng hợp lớp');
                XLSX.writeFile(wb, title + '.xlsx');
                return;
            } catch (e) { console.error(e); }
        }
        // Dự phòng: bảng HTML mở được bằng Excel
        var e2 = function (x) { return esc(x == null ? '' : x); };
        var h = '<tr>' + head.map(function (x) { return '<th>' + e2(x) + '</th>'; }).join('') + '</tr>' + aoa.map(function (r) { return '<tr>' + r.map(function (x) { return '<td>' + e2(x) + '</td>'; }).join('') + '</tr>'; }).join('');
        var doc = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body><h3>Đánh giá tiến bộ lớp ' + e2(cls.name) + ' - ' + e2(p.label) + '</h3><table border="1">' + h + '</table></body></html>';
        dl(new Blob(['\ufeff' + doc], { type: 'application/vnd.ms-excel;charset=utf-8' }), title + '.xls');
    }

    /* ============================================================
       NỐI VÀO ỨNG DỤNG
       ============================================================ */
    function wrap(name, fn, before) {
        var orig = window[name];
        if (typeof orig !== 'function' || orig.__c178) return;
        var w = function () {
            if (before) { try { fn.apply(this, arguments); } catch (e) { console.error(e); } }
            var r = orig.apply(this, arguments);
            if (!before) { try { fn.apply(this, arguments); } catch (e) { console.error(e); } }
            return r;
        };
        w.__c178 = 1; window[name] = w;
    }

    var API = {
        version: 'CODE178',
        progressHtml: progressHtml, setPeriod: setPeriod, setFilter: setFilter, editNote: editNote, copyAll: copyAll, exportXlsx: exportXlsx, sendFeedback: sendFeedback,   /* [CODE193] */
        onBankEdit: onBankEdit, syncAll: function () { syncAllFromBank(false); rerender(); }, syncAllFromBank: syncAllFromBank,
        regradeAll: regradeAll, regradeNow: function () { return regradeAll(false, true); },
        _t: { periodOf: periodOf, cutoff: cutoff, compute: compute, makeComment: makeComment, fpQ: fpQ, applyBankToTopicQ: applyBankToTopicQ, syncKeysIntoDetail: syncKeysIntoDetail }
    };
    window.CODE178 = API;

    function boot() {
        wrap('loadStudentResultsFromStorage', function () { regradeAll(false); });
        wrap('saveToStorage', function () { setTimeout(function () { regradeAll(false, false, true); }, 60); });
        wrap('renderLibraryList', function () { regradeAll(false); }, true);
        setTimeout(function () { regradeAll(false); }, 2500);
        setInterval(function () { if (!document.hidden) regradeAll(false); }, 20000);   // bắt kịp đề / đáp án mới tải từ máy chủ
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* [CODE193] HỌC SINH: nhận & xem nhận xét tiến bộ giáo viên gửi theo từng tháng (mục LỚP HỌC CỦA TÔI).
   Dữ liệu lấy từ s/fb/<mã lớp>/<mã học sinh>; lưu vào máy để xem lại, báo khi có nhận xét mới. */
(function () {
    'use strict';
    var LS = 'matrix_c193_fb_v1', LS_SEEN = 'matrix_c193_seen_v1', last = {}, busy = {};
    function ls(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
    function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function api() { return window.CloudSync && CloudSync.api; }
    function gk(cl) { return cmNormLoose(cl.name); }
    function myKey() { var a = api(), i = getStudentIdentity(); if (!a || !i || !i.name) return ''; return a.enc(a.hash(cmNormLoose(i.name))); }
    function num(n) { return (typeof n === 'number' && isFinite(n)) ? String(Math.round(n * 100) / 100).replace('.', ',') : '—'; }
    var TR = {
        up: ['▲', 'Tiến bộ', '#dcfce7', '#166534'], down: ['▼', 'Cần cố gắng thêm', '#fee2e2', '#991b1b'], steady: ['●', 'Ổn định', '#e0f2fe', '#075985'],
        'new': ['★', 'Có điểm kỳ đầu', '#fef9c3', '#854d0e'], none: ['—', 'Chưa có bài', '#f1f5f9', '#475569']
    };
    function toast(t) {
        try {
            var d = document.createElement('div'); d.textContent = t;
            d.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:100001;background:#4338ca;color:#fff;padding:12px 22px;border-radius:12px;font-weight:800;box-shadow:0 8px 24px rgba(0,0,0,.3);max-width:92vw;text-align:center';
            document.body.appendChild(d); setTimeout(function () { d.remove(); }, 5000);
        } catch (e) { }
    }
    function redraw() {
        try { var m = document.getElementById('student-class-modal'); if (m && !m.classList.contains('hidden') && window.ClassNet && ClassNet.redraw) ClassNet.redraw(); } catch (e) { }
    }
    function fetchFor(classes, my, force) {
        var a = api(), k = myKey();
        if (!a || !k || !a.effStu()) return;
        (classes || []).forEach(function (cl) {
            if (!cl || !my || my[cl.id] !== 'approved') return;
            var key = gk(cl), now = Date.now();
            if (busy[key]) return;
            if (!force && last[key] && now - last[key] < 30000) return;
            busy[key] = 1; last[key] = now;
            Promise.all((cl.ids || [cl.id]).map(function (id) {
                return a.req('GET', 's', 'fb/' + a.enc(id) + '/' + k + '?cb=' + now).catch(function () { return null; });
            })).then(function (res) {
                var cache = ls(LS, {}), cur = cache[key] || {}, fresh = {}, changed = false;
                res.forEach(function (o) {
                    if (!o || typeof o !== 'object') return;
                    Object.keys(o).forEach(function (p) {
                        var e = o[p]; if (!e || typeof e.c !== 'string') return;
                        if (!fresh[p] || (e.ts || 0) > (fresh[p].ts || 0)) fresh[p] = e;
                    });
                });
                Object.keys(fresh).forEach(function (p) {
                    var o = cur[p];
                    if (!o || (fresh[p].ts || 0) > (o.ts || 0)) { changed = true; cur[p] = fresh[p]; }
                });
                if (!changed) return;
                cache[key] = cur; lsSet(LS, cache);
                var seen = ls(LS_SEEN, {}), un = Object.keys(cur).filter(function (p) { return seen[key + '|' + p] !== cur[p].ts; }).sort().reverse();
                if (un.length) toast('💬 Thầy/Cô vừa gửi nhận xét ' + String(cur[un[0]].m || ('kỳ ' + un[0])).toLowerCase() + ' cho em. Mở LỚP HỌC để xem nhé!');
                redraw();
            }).then(function () { busy[key] = 0; }, function () { busy[key] = 0; });
        });
    }
    function studentHtml(cl) {
        var key = gk(cl), cur = (ls(LS, {})[key]) || {}, seen = ls(LS_SEEN, {}), ps = Object.keys(cur).sort().reverse();
        if (!ps.length) return '<div class="border-t mt-3 pt-2 text-sm font-bold text-slate-400">💬 Chưa có nhận xét nào từ thầy/cô.</div>';
        var h = '<div class="border-t mt-3 pt-3"><div style="font-weight:900;color:#4338ca;font-size:16px;margin-bottom:6px">💬 Nhận xét của thầy/cô theo tháng</div>', mark = [];
        ps.forEach(function (p, i) {
            var e = cur[p], t = TR[e.t] || TR.steady, isNew = seen[key + '|' + p] !== e.ts, when = '';
            try { when = (typeof cmFmtDate === 'function') ? cmFmtDate(e.ts) : new Date(e.ts).toLocaleString('vi-VN'); } catch (x) { }
            mark.push([key + '|' + p, e.ts]);
            var stat = (typeof e.b === 'number')
                ? '<div style="font-size:14px;font-weight:800;color:#334155;margin-bottom:6px">ĐTB kỳ trước: <b>' + num(e.a) + '</b> &nbsp;→&nbsp; kỳ này: <b style="color:#0f766e">' + num(e.b) + '</b>' + (typeof e.d === 'number' ? ' <span style="color:' + (e.d >= 0.5 ? '#16a34a' : e.d <= -0.5 ? '#dc2626' : '#0369a1') + ';font-weight:900">(' + (e.d > 0 ? '+' : e.d < 0 ? '−' : '') + num(Math.abs(e.d)) + ')</span>' : '') + '</div>'
                : '';
            h += '<details ' + (i === 0 ? 'open ' : '') + 'style="margin-bottom:8px;border:1px solid ' + t[3] + '55;border-radius:12px;background:#fff;overflow:hidden">'
                + '<summary style="cursor:pointer;padding:9px 12px;font-weight:900;font-size:15px;background:' + t[2] + ';color:' + t[3] + '">📅 ' + esc(e.m || ('Kỳ ' + p)) + ' &nbsp;•&nbsp; ' + t[0] + ' ' + t[1] + (isNew ? ' <span style="background:#ef4444;color:#fff;border-radius:999px;padding:1px 8px;font-size:12px;margin-left:6px">MỚI</span>' : '') + '</summary>'
                + '<div style="padding:10px 12px">' + stat
                + '<div style="font-weight:700;font-size:15px;line-height:1.5;color:#0f172a">💬 ' + esc(e.c) + '</div>'
                + '<div style="margin-top:6px;font-size:12px;font-weight:700;color:#94a3b8">Gửi lúc ' + esc(when) + '</div></div></details>';
        });
        setTimeout(function () { var sn = ls(LS_SEEN, {}); mark.forEach(function (m) { sn[m[0]] = m[1]; }); lsSet(LS_SEEN, sn); }, 2500);
        return h + '</div>';
    }
    window.CODE193 = { studentHtml: studentHtml, fetchFor: fetchFor };
})();
