/* ============================================================
   [CODE180] PHẦN IV – TỰ LUẬN (KHÔNG DÙNG AI, GIÁO VIÊN CHẤM)
   - Học sinh làm trên giấy → "Chụp bài làm" → ảnh được gửi về giáo viên.
   - Nộp bài xong: hiển thị điểm Phần I, II, III; Phần IV hiện "chờ giáo viên chấm".
   - Giáo viên chấm: Bảng kết quả > "Xem chi tiết" > nhập điểm (+ nhận xét) > LƯU.
     Điểm tổng được tính lại, tự đồng bộ về học sinh (mọi thiết bị) + Bảng kết quả của giáo viên,
     và ẢNH BÀI LÀM TỰ XÓA để tiết kiệm dữ liệu (máy giáo viên, máy học sinh, máy chủ).
   userAnswers[qid] = { type:'es', imgs:[dataURL], status:'new|graded', score, comment, nImgs, imgsRemoved }
   ============================================================ */
(function () {
    'use strict';

    try {
        if (typeof document !== 'undefined' && !document.getElementById('es-module-style')) {
            var _st = document.createElement('style');
            _st.id = 'es-module-style';
            _st.textContent = '.es-box{border:2px dashed #a78bfa;background:#faf5ff;border-radius:12px;padding:10px;margin-top:6px}.es-note{font-size:14px;font-weight:700;color:#5b21b6;margin-bottom:8px}.es-btn{display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:12px;background:#7c3aed;color:#fff;font-weight:900;font-size:15px;border:0;cursor:pointer}.es-btn:active{transform:scale(.96)}.es-btn.es-sec{background:#fff;color:#6d28d9;border:2px solid #a78bfa}.es-th{position:relative;display:inline-block;margin:8px 10px 0 0}.es-th img{height:120px;max-width:100%;border-radius:8px;border:2px solid #c4b5fd;cursor:zoom-in;background:#fff}.es-th b{position:absolute;top:-8px;right:-8px;width:24px;height:24px;border-radius:50%;background:#ef4444;color:#fff;text-align:center;line-height:24px;font-size:14px;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.3)}.es-st{display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;font-size:14px;font-weight:800}.es-ok{background:#dcfce7;color:#166534}.es-wait{background:#fef3c7;color:#92400e}.es-err{background:#fee2e2;color:#991b1b}.es-cm{margin-top:6px;padding:8px 10px;border-left:4px solid #8b5cf6;background:#fff;border-radius:6px;font-size:15px;font-weight:600;color:#1e293b}.es-tc{margin-top:10px;padding:8px;border-radius:10px;background:#eef2ff;border:1px solid #c7d2fe;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:14px;font-weight:800}.es-tc input{width:84px;padding:4px 6px;border:2px solid #a5b4fc;border-radius:8px;font-weight:900;text-align:center}.es-tc button{padding:6px 12px;border-radius:10px;font-weight:900;border:0;cursor:pointer;color:#fff;background:#4f46e5}.es-tc input.es-cin{width:260px;max-width:100%;text-align:left;font-weight:700}.es-tc button.sv{background:#059669}.es-ov{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:12px}.es-ov img{max-width:100%;max-height:100%;border-radius:8px}';
            (document.head || document.documentElement).appendChild(_st);
        }
    } catch (e) { }

    var MAXIMG = 3;
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function f2(x) { try { return fmtPoints(x); } catch (e) { return String(x); } }
    function toast(m) { try { if (typeof showModal === 'function') { showModal('Tự luận', m, 'info'); return; } } catch (e) { } alert(m); }
    function flash(msg) {
        try {
            var el = document.createElement('div');
            el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f766e;color:#fff;padding:10px 18px;border-radius:14px;font:800 15px/1.35 Roboto,Arial,sans-serif;z-index:100001;max-width:92vw;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.35)';
            el.textContent = msg; document.body.appendChild(el);
            setTimeout(function () { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 450); }, 3800);
        } catch (e) { }
    }
    function maxOf(q) { try { return questionMaxPoints(q); } catch (e) { return 1; } }
    function withState(qs, ans, topic, fn) {
        var sv = { q: questionsData, a: userAnswers, s: currentScoring, j: currentSubject };
        try { questionsData = qs; userAnswers = ans || {}; currentScoring = (topic && topic.scoring) || null; currentSubject = (topic && topic.subject) || 'Hóa học'; return fn(); }
        finally { questionsData = sv.q; userAnswers = sv.a; currentScoring = sv.s; currentSubject = sv.j; }
    }

    /* ---------- Nén ảnh để gửi nhẹ (tiết kiệm dữ liệu) ---------- */
    function compress(file, cb) {
        var fr = new FileReader();
        fr.onload = function () {
            var im = new Image();
            im.onload = function () {
                var s = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas');
                c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
                var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
                cb(c.toDataURL('image/jpeg', 0.6));
            };
            im.onerror = function () { cb(null); };
            im.src = fr.result;
        };
        fr.onerror = function () { cb(null); };
        fr.readAsDataURL(file);
    }
    function zoom(src) {
        var o = document.createElement('div'); o.className = 'es-ov'; o.innerHTML = '<img src="' + src + '">';
        o.onclick = function () { o.remove(); }; document.body.appendChild(o);
    }

    /* ---------- Trạng thái bài tự luận ---------- */
    function hasSub(ua) { return !!(ua && ((ua.imgs && ua.imgs.length) || ua.nImgs)); }
    function nSub(ua) { return ua ? ((ua.imgs && ua.imgs.length) || ua.nImgs || 0) : 0; }
    function isGraded(ua) { return !!ua && ua.status === 'graded'; }
    /* true nếu bài (detail) còn câu tự luận đã nộp ảnh mà giáo viên chưa chấm */
    function pendingOf(d) {
        try {
            if (!d || !Array.isArray(d.qs) || !d.ans) return false;
            return d.qs.some(function (q) { var u = d.ans[q.id]; return q.type === 'es' && hasSub(u) && !isGraded(u); });
        } catch (e) { return false; }
    }

    /* ---------- Giao diện thẻ câu hỏi (học sinh đang làm bài) ---------- */
    function repaint(q) { var b = document.querySelector('[data-es-box="' + q.id + '"]'); if (b) paint(b, q); }
    function progress() { try { updateAnsweredProgressUI(); checkAllCompleted(); } catch (e) { } }
    function stLine(ua, q, reviewing) {
        var m = maxOf(q);
        if (isGraded(ua)) {
            return '<span class="es-st es-ok" style="background:#dcfce7;color:#166534">✅ Giáo viên chấm: <b>' + f2(ua.score) + '/' + f2(m) + '</b> điểm</span>' +
                (ua.comment ? '<div class="es-cm">' + esc(ua.comment) + '</div>' : '');
        }
        if (reviewing) return '<span class="es-st es-wait" style="background:#fef3c7;color:#92400e">⏳ Đã gửi ' + nSub(ua) + ' ảnh – chờ giáo viên chấm (tối đa ' + f2(m) + ' điểm). Điểm sẽ tự cập nhật khi giáo viên chấm xong.</span>';
        return '<span class="es-st es-wait" style="background:#fef3c7;color:#92400e">✔ Đã chụp – bài này sẽ được gửi về giáo viên chấm.</span>';
    }
    function paint(box, q) {
        var ua = userAnswers[q.id] || { imgs: [] }, locked = !!(isTimeOut || isQuizSubmitted), n = (ua.imgs || []).length, h = '';
        h += '<div class="es-note">✍️ Làm bài trên giấy, sau đó chụp rõ nét toàn bộ bài làm (tối đa ' + MAXIMG + ' ảnh). Ảnh được gửi về giáo viên để chấm; điểm Phần IV được cập nhật sau khi giáo viên chấm xong.</div>';
        (ua.imgs || []).forEach(function (d, i) { h += '<span class="es-th"><img src="' + d + '" data-z="' + i + '">' + (locked ? '' : '<b data-d="' + i + '">✕</b>') + '</span>'; });
        if (!locked && n < MAXIMG) h += '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><label class="es-btn">📷 ' + (n ? 'Chụp thêm' : 'Chụp bài làm') + '<input type="file" accept="image/*" capture="environment" style="display:none"></label><label class="es-btn es-sec">🖼 Chọn ảnh có sẵn<input type="file" accept="image/*" multiple style="display:none"></label></div>';
        if (n) h += '<div>' + stLine(ua, q, false) + '</div>';
        box.innerHTML = h;
        [].forEach.call(box.querySelectorAll('input[type=file]'), function (inp) { inp.onchange = function () { onFiles(q, inp, box); }; });
        [].forEach.call(box.querySelectorAll('img[data-z]'), function (im) { im.onclick = function () { zoom(im.src); }; });
        [].forEach.call(box.querySelectorAll('b[data-d]'), function (b) {
            b.onclick = function () {
                var u = userAnswers[q.id]; if (!u) return;
                u.imgs.splice(+b.getAttribute('data-d'), 1);
                if (!u.imgs.length) delete userAnswers[q.id]; else u.status = 'new';
                paint(box, q); progress();
            };
        });
    }
    function onFiles(q, inp, box) {
        var fs = [].slice.call(inp.files || []); inp.value = '';
        if (!fs.length || isTimeOut || isQuizSubmitted) return;
        if (typeof isStudentMode !== 'undefined' && isStudentMode && !hasStartedQuiz) return;
        var ua = userAnswers[q.id]; if (!ua || ua.type !== 'es') ua = { type: 'es', imgs: [], status: 'new' };
        fs = fs.slice(0, MAXIMG - ua.imgs.length); var left = fs.length; if (!left) return;
        fs.forEach(function (f) {
            compress(f, function (d) {
                if (d) ua.imgs.push(d);
                if (--left === 0) { if (!ua.imgs.length) return; ua.status = 'new'; userAnswers[q.id] = ua; paint(box, q); progress(); }
            });
        });
    }

    /* ---------- Xem lại bài (học sinh) / Chấm bài (giáo viên) ---------- */
    function reviewBox(q, ua, qCard, qTitle) {
        var m = maxOf(q), graded = isGraded(ua), sc = graded ? (+ua.score || 0) : 0, rd = !!window.__RD, n = (ua && ua.imgs) ? ua.imgs.length : 0, h = '';
        var st = (!hasSub(ua) && !graded) ? 'bad' : (graded ? (sc >= m - 0.001 ? 'ok' : (sc > 0 ? 'part' : 'bad')) : 'part');
        try { frameReviewCard(qCard, qTitle, st, ''); } catch (e) { }
        var box = document.createElement('div'); box.className = 'es-box';
        if (!hasSub(ua) && !graded) {
            box.innerHTML = '<span class="es-st es-err" style="background:#fee2e2;color:#991b1b">⚠ Học sinh chưa nộp ảnh bài làm</span>';
        } else {
            if (n) (ua.imgs).forEach(function (d, i) { h += '<span class="es-th"><img src="' + d + '" data-z="' + i + '"></span>'; });
            else h += '<span class="es-st es-wait" style="background:#f1f5f9;color:#475569">🗑 Ảnh bài làm (' + nSub(ua) + ' ảnh) đã được xóa tự động' + (graded ? ' sau khi chấm xong' : ' khỏi thiết bị này') + ' để tiết kiệm dữ liệu.</span>';
            var s2 = graded ? stLine(ua, q, true) : (rd ? '<span class="es-st es-wait" style="background:#fef3c7;color:#92400e">⏳ Chưa chấm – nhập điểm bên dưới rồi bấm LƯU</span>' : stLine(ua, q, true));
            box.innerHTML = '<div>' + h + '</div><div>' + s2 + '</div>';
            [].forEach.call(box.querySelectorAll('img[data-z]'), function (im) { im.onclick = function () { zoom(im.src); }; });
        }
        if (rd && typeof _rdItem !== 'undefined' && _rdItem) {
            var tc = document.createElement('div'); tc.className = 'es-tc';
            tc.innerHTML = 'Điểm GV: <input type="number" step="0.25" min="0" max="' + m + '" value="' + esc(graded ? ua.score : '') + '"> / ' + f2(m) +
                ' <input class="es-cin" type="text" maxlength="400" placeholder="Nhận xét (không bắt buộc)" value="' + esc((ua && ua.comment) || '') + '">' +
                ' <button class="sv" type="button">💾 Lưu điểm' + (n ? ' &amp; xóa ảnh' : '') + '</button>';
            tc.querySelector('.sv').onclick = function () {
                var v = tc.querySelector('input[type=number]').value, cm = tc.querySelector('.es-cin').value;
                if (n && !confirm('Lưu điểm và XÓA ảnh bài làm của câu này để tiết kiệm dữ liệu?\n(Điểm vẫn có thể sửa lại sau, nhưng ảnh sẽ không xem lại được.)')) return;
                rdSave(q.id, v, cm);
            };
            box.appendChild(tc);
        }
        return box;
    }
    /* ---------- [CODE185] ÔN LUYỆN tự luận: học sinh tự đối chiếu lời giải mẫu rồi tự chấm (không gửi giáo viên, không cần chụp ảnh) ---------- */
    function isPractice() { try { return typeof isPracticeMode !== 'undefined' && !!isPracticeMode; } catch (e) { return false; } }
    function selfState(ua, q) {
        if (!ua || ua.status !== 'graded') return '';
        var m = maxOf(q), s = +ua.score || 0;
        return s >= m - 0.001 ? 'ok' : (s > 0 ? 'part' : 'bad');
    }
    var SG = [['ok', 1, '✅ Em làm đúng', '#16a34a'], ['part', 0.5, '🟡 Đúng một phần', '#d97706'], ['bad', 0, '❌ Chưa đúng', '#dc2626']];
    function paintPG(box, q, locked) {
        var ua = userAnswers[q.id], st = selfState(ua, q), m = maxOf(q);
        var h = '<div style="font-weight:900;font-size:15px;color:#334155;margin-bottom:6px">📝 Sau khi đối chiếu lời giải, em tự chấm câu này:</div><div style="display:flex;flex-wrap:wrap;gap:8px">';
        SG.forEach(function (g) {
            var on = st === g[0];
            h += '<button type="button" data-sg="' + g[1] + '"' + (locked ? ' disabled' : '') + ' style="border:2px solid ' + g[3] + ';border-radius:12px;padding:8px 14px;font-weight:900;font-size:15px;touch-action:manipulation;cursor:' + (locked ? 'default' : 'pointer') + ';background:' + (on ? g[3] : '#fff') + ';color:' + (on ? '#fff' : g[3]) + '">' + g[2] + '</button>';
        });
        h += '</div>';
        if (st) h += '<div style="margin-top:6px;font-weight:800;font-size:14px;color:#475569">Điểm tự chấm: ' + f2(ua.score) + '/' + f2(m) + '</div>';
        box.innerHTML = h;
        [].forEach.call(box.querySelectorAll('button[data-sg]'), function (b) {
            b.onclick = function () {
                if (isTimeOut || isQuizSubmitted) return;
                var fr = parseFloat(b.getAttribute('data-sg'));
                userAnswers[q.id] = { type: 'es', imgs: [], status: 'graded', score: Math.round(m * fr * 100) / 100, self: true };
                paintPG(box, q, false); progress();
            };
        });
    }
    function practiceCard(q, qCard, qTitle, ua, reviewing) {
        var note = document.createElement('div'); note.className = 'es-note';
        var has = !!(q && ((q.solution && String(q.solution).trim()) || false));
        note.innerHTML = '✍️ Ôn luyện tự luận: em làm bài ra giấy nháp, bấm “XEM HƯỚNG DẪN” để đối chiếu lời giải rồi tự chấm. Bài này không gửi cho giáo viên.' + (has ? '' : ' (Câu này chưa có lời giải mẫu – em có thể nhờ giáo viên góp ý.)');
        qCard.appendChild(note);
        if (reviewing) {
            var st = selfState(ua, q) || 'bad';
            try { frameReviewCard(qCard, qTitle, st, ''); } catch (e) { }
            var v = document.createElement('div'); v.style.cssText = 'margin-top:8px;font-weight:900;font-size:15px';
            if (!selfState(ua, q)) { v.style.color = '#b91c1c'; v.textContent = '⚠ Em chưa tự chấm câu này'; }
            else { v.style.color = st === 'ok' ? '#166534' : (st === 'part' ? '#92400e' : '#991b1b'); v.textContent = (st === 'ok' ? '✅ Em tự chấm: làm đúng' : st === 'part' ? '🟡 Em tự chấm: đúng một phần' : '❌ Em tự chấm: chưa đúng') + ' • ' + f2(ua.score) + '/' + f2(maxOf(q)) + ' điểm'; }
            qCard.appendChild(v);
            try { appendSolutionBlock(qCard, q); } catch (e) { }
        } else {
            try { appendSolutionBlock(qCard, q); } catch (e) { }
            var box = document.createElement('div'); box.style.cssText = 'margin-top:10px'; paintPG(box, q, !!(isTimeOut || isQuizSubmitted)); qCard.appendChild(box);
        }
        return qCard;
    }
    function card(q, qCard, qTitle, userAns, reviewing, isLocked) {
        if (isPractice() && !(typeof isPrintingMode !== 'undefined' && isPrintingMode)) return practiceCard(q, qCard, qTitle, userAns, reviewing);   // [CODE185]
        if (typeof isPrintingMode !== 'undefined' && isPrintingMode) {
            var pb = document.createElement('div'); pb.innerHTML = '<div style="border-bottom:1px dotted #64748b;height:34px"></div>'.repeat(6); qCard.appendChild(pb); return qCard;
        }
        if (reviewing) {
            qCard.appendChild(reviewBox(q, userAns, qCard, qTitle));
            try { appendSolutionBlock(qCard, q); } catch (e) { }
            return qCard;
        }
        var box = document.createElement('div'); box.className = 'es-box'; box.setAttribute('data-es-box', q.id);
        paint(box, q); qCard.appendChild(box); return qCard;
    }

    /* ---------- Giáo viên chấm: lưu điểm, xóa ảnh, tính lại tổng, đồng bộ ---------- */
    function topicOf(tid) { try { return (savedTopics || []).filter(function (t) { return t.id === tid; })[0] || null; } catch (e) { return null; } }
    function dropImgs(ua) {
        if (ua.imgs && ua.imgs.length) ua.nImgs = ua.imgs.length;
        ua.imgs = []; ua.imgsRemoved = true;
    }
    /* ---------- [CODE182] Đồng nhất điểm chấm giữa các bản sao của cùng một bài nộp ---------- */
    var ES_F = ['score', 'status', 'comment', 'manual', 'gradedAt', 'nImgs', 'imgsRemoved'];
    function gCount(r) {
        var n = 0;
        try { var a = r && r.detail && r.detail.ans; if (a) Object.keys(a).forEach(function (q) { var u = a[q]; if (u && u.type === 'es' && u.status === 'graded') n++; }); } catch (e) { }
        return n;
    }
    function better(a, b) { var ga = gCount(a), gb = gCount(b); if (ga !== gb) return ga > gb; return (a.updatedAt || 0) > (b.updatedAt || 0); }
    function copyGrade(src, dst) {
        ['score10', 'scorePercent', 'firstTryCorrect', 'updatedAt', 'gradedAt', 'esPending'].forEach(function (k) { if (src[k] !== undefined) dst[k] = src[k]; });
        if (src.res) dst.res = JSON.parse(JSON.stringify(src.res));
        var sa = src.detail && src.detail.ans;
        if (!sa || Array.isArray(src.detail)) return;
        if (!dst.detail) { dst.detail = JSON.parse(JSON.stringify(src.detail)); return; }
        if (Array.isArray(dst.detail) || !dst.detail.ans) return;
        Object.keys(sa).forEach(function (qid) {
            var ra = sa[qid]; if (!ra || ra.type !== 'es') return;
            var la = dst.detail.ans[qid] || (dst.detail.ans[qid] = { type: 'es' });
            ES_F.forEach(function (f) { if (ra[f] !== undefined) la[f] = ra[f]; });
            if (ra.status === 'graded') { if (ra.comment === undefined) delete la.comment; la.imgs = []; }
        });
    }
    function reconcile(save) {
        var changed = false;
        try {
            var R = studentResultsByTopic, byId = {};
            Object.keys(R || {}).forEach(function (tid) { (Array.isArray(R[tid]) ? R[tid] : []).forEach(function (r) { if (r && r.id) (byId[r.id] = byId[r.id] || []).push(r); }); });
            Object.keys(byId).forEach(function (id) {
                var L = byId[id]; if (L.length < 2) return;
                var best = L.reduce(function (a, b) { return better(b, a) ? b : a; });
                L.forEach(function (r) { if (r !== best && better(best, r)) { copyGrade(best, r); changed = true; } });
            });
            if (changed && save) { try { saveStudentResultsToStorage(); } catch (e) { } }
        } catch (e) { }
        return changed;
    }
    function commit(item, d, topic) {
        var res = withState(d.qs, d.ans, topic, function () {
            d.qs.forEach(function (q) { var u = d.ans[q.id]; if (u) u.isCorrect = !!questionFullyCorrect(q, u); });
            return computeResult();
        });
        var pend = pendingOf(d), now = Date.now();
        item.score10 = fmtPoints(res.score10); item.scorePercent = res.percent; item.firstTryCorrect = res.full;
        item.esPending = pend; item.gradedAt = now; item.updatedAt = now;
        item.res = Object.assign({}, item.res || {}, {
            correct: res.full, total: d.qs.length, percent: res.percent, score10: item.score10,
            parts: res.parts, earned: res.earned, max: res.max, esPending: pend
        });
        try { reconcile(false); } catch (e) { }   /* [CODE182] áp điểm cho MỌI bản sao của bài nộp này (đề trùng tên / khác mã đề) */
        try { saveStudentResultsToStorage(); } catch (e) { }
        try { if (window.CloudSync && CloudSync.schedule) CloudSync.schedule(true); } catch (e) { }
    }
    function rdRefresh() {
        try { renderResultDetail(); } catch (e) { }
        try { var rm = document.getElementById('results-modal'); if (rm && !rm.classList.contains('hidden')) renderResultsModalContent(); } catch (e) { }
    }
    function rdSave(qid, val, comment) {
        try { if (window.__rdLive) window.__rdLive(); } catch (e) { }   /* [CODE182] chấm vào đúng bản ghi hiện tại */
        var d = _rdData, ua = d && d.ans && d.ans[qid]; if (!ua) { toast('Không tìm thấy bài làm của câu này.'); return; }
        var q = d.qs.filter(function (x) { return String(x.id) === String(qid); })[0], topic = topicOf(currentViewingResultsTopicId);
        var m = withState(d.qs, d.ans, topic, function () { return questionMaxPoints(q); }), v = parseFloat(String(val).replace(',', '.'));
        if (!isFinite(v)) { toast('Hãy nhập điểm hợp lệ.'); return; }
        var hadImgs = !!(ua.imgs && ua.imgs.length);
        ua.score = Math.max(0, Math.min(m, Math.round(v * 4) / 4));
        ua.status = 'graded'; ua.manual = true; ua.gradedAt = Date.now();
        ua.comment = String(comment || '').trim().slice(0, 400);
        if (!ua.comment) delete ua.comment;
        dropImgs(ua);
        commit(_rdItem, d, topic);
        rdRefresh();
        flash('✅ Đã lưu điểm ' + f2(ua.score) + '/' + f2(m) + (hadImgs ? ' • ảnh bài làm đã được xóa' : '') + ' • đang đồng bộ về học sinh');
    }

    /* ---------- Dọn cấu hình AI cũ (không còn dùng): xóa API key đã lưu trong đề / trình duyệt ---------- */
    try { localStorage.removeItem('essay_ai_cfg_v1'); } catch (e) { }
    window.ESSAY_TOPIC_CFG = null;
    setTimeout(function () {
        try {
            var chg = false;
            (savedTopics || []).forEach(function (t) { if (t && t.essayAI) { delete t.essayAI; chg = true; } });
            var stu = (typeof isStudentMode !== 'undefined' && isStudentMode);
            if (chg && !stu && typeof saveToStorage === 'function') saveToStorage();
        } catch (e) { }
    }, 2500);

    window.ESSAY = {
        card: card,
        cfgForSave: function () { return null; },
        openCfg: function () { },
        pendingOf: pendingOf,
        hasPending: function (item) { return !!item && (item.detail ? pendingOf(item.detail) : !!item.esPending); },   // [CODE181]
        /* [CODE181] câu tự luận đã chấm -> xóa ảnh còn sót; trả về true nếu có thay đổi */
        sanitize: function (rec) {
            var ch = false;
            try {
                var a = rec && rec.detail && rec.detail.ans; if (!a) return false;
                Object.keys(a).forEach(function (q) {
                    var u = a[q];
                    if (u && u.type === 'es' && u.status === 'graded' && u.imgs && u.imgs.length) { u.nImgs = u.imgs.length; u.imgs = []; u.imgsRemoved = true; ch = true; }
                });
                if (ch && rec.esPending && !pendingOf(rec.detail)) rec.esPending = false;
            } catch (e) { }
            return ch;
        },
        rdSave: rdSave,
        reconcile: reconcile   /* [CODE182] */
    };
})();
