// === [anon_16] ===
/* [CODE37] CHƠI TRỰC TIẾP: kết nối giáo viên - học sinh qua PeerJS (WebRTC), không cần tài khoản cho học sinh */
(function () {
    const VER = 'b63';
    const $ = id => document.getElementById(id);
    const E = s => _escHtml(String(s == null ? '' : s));
    const F = t => formatMathAndChemHTML(t || '');
    const rid = n => Array.from({ length: n }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.random() * 32 | 0]).join('');
    const PEER_OPTS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }, { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }] } };   // [CODE170] dự phòng WebRTC: thêm STUN/TURN
    /* [CODE170] KÊNH FIREBASE cho CHƠI TRỰC TIẾP: đi qua HTTPS tới máy chủ Firebase của giáo viên (đã ĐỒNG BỘ) thay cho WebRTC/PeerJS
       -> vào được cả mạng 4G / mạng trường / mạng chặn WebRTC. API giống PeerJS (on open/connection/data/close/error, send, destroy). */
    function Em() { const h = {}; this.on = (e, f) => { (h[e] = h[e] || []).push(f); return this; }; this.emit = (e, ...a) => { (h[e] || []).slice().forEach(f => { try { f(...a); } catch (x) { console.warn(x); } }); }; }
    // [MT-55] Tối ưu fbReq (timeout 4.5s), fbRetry (backoff nhanh 150/350/700ms), fbSender không nghẽn hàng đợi & fbSse tự phục hồi
    const fbReq = (m, url, body, keep) => {
        const ctrl = (!keep && typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tm = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 4500) : null;
        const opts = {
            method: m,
            cache: 'no-store',
            keepalive: !!keep,
            headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
            body: body !== undefined ? JSON.stringify(body) : undefined
        };
        if (ctrl) opts.signal = ctrl.signal;
        return fetch(url, opts).then(r => {
            if (tm) clearTimeout(tm);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.status === 204 ? null : r.json();
        }, err => {
            if (tm) clearTimeout(tm);
            throw err;
        });
    };
    const fbRetry = async (fn, n) => {
        const waits = [150, 350, 700];
        const maxRetry = (n == null ? 3 : n);
        for (let i = 0; ; i++) {
            try { return await fn(); }
            catch (e) {
                if (i >= maxRetry) throw e;
                const d = waits[Math.min(i, waits.length - 1)];
                await new Promise(r => setTimeout(r, d));
            }
        }
    };
    const fbSender = url => {
        let q = Promise.resolve();
        return m => {
            const body = { d: JSON.stringify(m), ts: Date.now() };
            const sendOne = () => fbRetry(() => fbReq('POST', url, body), 2).catch(() => { });
            const p = q.then(sendOne, sendOne);
            q = p.catch(() => { });
            return p;
        };
    };
    const fbSse = (url, cb) => {
        let es = null, closed = false, reconTm = null;
        const h = ev => { try { const j = JSON.parse(ev.data); if (j) cb(j.path || '/', j.data); } catch (e) { } };
        const openEs = () => {
            if (closed) return;
            try { if (es) es.close(); } catch (e) {}
            try { es = new EventSource(url); } catch (e) { es = null; return; }
            es.addEventListener('put', h);
            es.addEventListener('patch', h);
            es.onerror = () => {
                if (closed) return;
                if (es && es.readyState === 2) {
                    clearTimeout(reconTm);
                    reconTm = setTimeout(openEs, 280);
                }
            };
        };
        openEs();
        return {
            close() { closed = true; clearTimeout(reconTm); try { es && es.close(); } catch (e) {} },
            wake() {
                if (closed) return;
                if (!es || es.readyState === 2) openEs();
                else {
                    // Làm mới kênh SSE nếu tab vừa quay lại từ nền điện thoại
                    clearTimeout(reconTm);
                    openEs();
                }
            }
        };
    };
    const fbEach = (path, data, fn) => { if (data == null) return; const sg = String(path).split('/').filter(Boolean); if (sg.length === 0) { for (const a in data) { const o = data[a]; if (o && typeof o === 'object') for (const k in o) fn(a, k, o[k]); } } else if (sg.length === 1) { for (const k in data) fn(sg[0], k, data[k]); } else fn(sg[0], sg[1], data); };
    const fbSort = a => a.sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0);
    function FbConn(peer, cid) { Em.call(this); this.peer = cid; this.open = true; this.reliable = true; this._s = fbSender(peer._B + '/down/' + cid + '.json'); }
    FbConn.prototype.send = function (m) { if (this.open) this._s(m); };
    FbConn.prototype.close = function () { this.open = false; };
    function FbPeer(id, cfg) {   /* phía giáo viên (chủ phòng) */
        Em.call(this); const me = this; me.id = id; me.destroyed = false; me.conns = {}; me._B = cfg.u + '/s/' + cfg.p + '/live/' + id; const seen = new Set();
        me._bcast = fbSender(me._B + '/bcast.json');
        setTimeout(() => {
            fbRetry(() => fbReq('PUT', me._B + '/host.json', { t: Date.now() }), 1).then(() => {
                if (me.destroyed) return;
                me.emit('open', id);
                // [MT-56] Dọn ngầm tối đa 5 phòng cũ > 24h trên /live/ để tránh phình dung lượng Firebase
                setTimeout(() => {
                    if (me.destroyed) return;
                    const baseLive = cfg.u + '/s/' + cfg.p + '/live';
                    fbReq('GET', baseLive + '.json?shallow=true').then(rooms => {
                        if (!rooms || typeof rooms !== 'object' || me.destroyed) return;
                        Object.keys(rooms).filter(rk => rk && rk !== id).slice(0, 5).forEach(rk => {
                            fbReq('GET', baseLive + '/' + rk + '/host.json').then(h => {
                                if (!h || !h.t || (Date.now() - Number(h.t) > 86400000)) {
                                    fbReq('DELETE', baseLive + '/' + rk + '.json').catch(() => {});
                                }
                            }).catch(() => {});
                        });
                    }).catch(() => {});
                }, 400);
                me._es = fbSse(me._B + '/up.json', (path, data) => {
                    const items = [];
                    fbEach(path, data, (cid, key, it) => { const k = cid + '/' + key; if (it && typeof it.d === 'string' && !seen.has(k)) { seen.add(k); items.push([key, cid, it]); } });
                    fbSort(items).forEach(([k, cid, it]) => {
                        let m; try { m = JSON.parse(it.d); } catch (e) { return; }
                        let c = me.conns[cid];
                        if (m && m.__bye) { if (c) { c.open = false; c.emit('close'); delete me.conns[cid]; } return; }
                        if (!c) { c = me.conns[cid] = new FbConn(me, cid); me.emit('connection', c); }
                        c.emit('data', m);
                    });
                });
            }).catch(() => { if (!me.destroyed) me.emit('error', { type: 'network' }); });
        }, 0);
    }
    FbPeer.prototype = Object.create(Em.prototype);
    FbPeer.prototype.bcast = function (m) { if (!this.destroyed && this._bcast) this._bcast(m); };
    FbPeer.prototype.reconnect = function () { };
    FbPeer.prototype.destroy = function () { this.destroyed = true; try { this._es && this._es.close(); } catch (e) { } try { fbReq('DELETE', this._B + '.json', undefined, true).catch(() => { }); } catch (e) { } };
    function FbStudent(cfg) {   /* phía học sinh */
        Em.call(this); this.cfg = cfg; this.id = 'st' + rid(10); this.destroyed = false; setTimeout(() => this.emit('open', this.id), 0);
    }
    FbStudent.prototype = Object.create(Em.prototype);
    FbStudent.prototype.connect = function (hostId) {
        const me = this, c = new Em(), cid = me.id, B = me.cfg.u + '/s/' + me.cfg.p + '/live/' + hostId, seen = new Set(), snd = fbSender(B + '/up/' + cid + '.json');
        const deliver = (path, data) => {
            const items = [], sg = String(path).split('/').filter(Boolean);
            if (data == null) return;
            if (sg.length === 0) { for (const k in data) items.push([k, data[k]]); } else items.push([sg[0], data]);
            fbSort(items.filter(([k, it]) => it && typeof it.d === 'string' && !seen.has(k) && seen.add(k))).forEach(([k, it]) => { try { c.emit('data', JSON.parse(it.d)); } catch (e) { } });
        };
        const seenBcast = new Set();
        const deliverBcast = (path, data) => {
            const items = [], sg = String(path).split('/').filter(Boolean);
            if (data == null) return;
            if (sg.length === 0) { for (const k in data) items.push([k, data[k]]); } else items.push([sg[0], data]);
            fbSort(items.filter(([k, it]) => it && typeof it.d === 'string' && !seenBcast.has(k) && seenBcast.add(k))).forEach(([k, it]) => {
                try { c.emit('data', JSON.parse(it.d)); } catch (e) { }
            });
        };
        c.open = false; c.peer = hostId;
        c.send = m => { if (c.open) snd(m); };
        c.close = () => { c.open = false; try { c._es && c._es.close(); } catch (e) { } try { c._esBcast && c._esBcast.close(); } catch (e) { } };
        c.wake = () => {
            if (me.destroyed || !c.open) return;
            try { c._es && c._es.wake && c._es.wake(); } catch (e) { }
            try { c._esBcast && c._esBcast.wake && c._esBcast.wake(); } catch (e) { }
            fbReq('GET', B + '/down/' + cid + '.json').then(data => { if (!me.destroyed && data) deliver('/', data); }).catch(() => { });
            fbReq('GET', B + '/bcast.json').then(data => { if (!me.destroyed && data) deliverBcast('/', data); }).catch(() => { });
        };
        fbRetry(() => fbReq('GET', B + '/host.json'), 2).then(h => {
            if (me.destroyed) return;
            if (!h) { me.emit('error', { type: 'peer-unavailable' }); return; }
            c._es = fbSse(B + '/down/' + cid + '.json', deliver);
            c._esBcast = fbSse(B + '/bcast.json', deliverBcast);
            c.open = true; c.emit('open');
        }).catch(() => me.emit('error', { type: 'network' }));
        // [MT-55] CẤM gửi __bye khi pagehide để học sinh chuyển tab/ứng dụng không bị xóa kết nối
        me._c = c; return c;
    };
    FbStudent.prototype.destroy = function () { this.destroyed = true; try { this._c && this._c.close(); } catch (e) { } };

    /* [HƯỚNG A - MICRO-TASK 5] KÊNH GOOGLE APPS SCRIPT CHO PHÒNG THI LIVE (LV / LS) */
    function gasPick(cfg) {
        var urls = (cfg && Array.isArray(cfg.urls) && cfg.urls.length) ? cfg.urls : (window.GasBridge ? GasBridge.getConfig().urls : []);
        if (!urls.length) return '';
        return urls[Math.floor(Math.random() * urls.length)];
    }
    function gasLivePost(cfg, bodyObj) {
        var u = gasPick(cfg);
        if (!u) return Promise.reject(new Error('NO_GAS_URL'));
        var payload = Object.assign({}, bodyObj, (cfg && cfg.key) ? { key: cfg.key } : {});
        return fetch(u, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload),
            redirect: 'follow'
        }).then(function (r) { return r.text(); }).then(function (t) {
            var d = JSON.parse(t);
            if (!d || !d.ok) throw new Error((d && d.error) || 'GAS_ERR');
            return d;
        });
    }
    function gasLiveGet(cfg, room) {
        var u = gasPick(cfg);
        if (!u) return Promise.reject(new Error('NO_GAS_URL'));
        var sep = u.indexOf('?') >= 0 ? '&' : '?';
        var qs = 'action=liveGet&room=' + encodeURIComponent(room) + ((cfg && cfg.key) ? '&key=' + encodeURIComponent(cfg.key) : '') + '&_t=' + Date.now();
        return fetch(u + sep + qs, { method: 'GET', redirect: 'follow' })
            .then(function (r) { return r.text(); })
            .then(function (t) { return JSON.parse(t); });
    }
    function GasConn(peer, cid) {
        Em.call(this);
        this.peer = cid;
        this.open = true;
        this.reliable = true;
        this._p = peer;
    }
    GasConn.prototype.send = function (m) {
        if (this.open && this._p) this._p._enqueue(this.peer, m);
    };
    GasConn.prototype.close = function () { this.open = false; };

    function GasPeer(id, cfg) {
        Em.call(this);
        const me = this;
        me.id = id;
        me.cfg = cfg || {};
        me.destroyed = false;
        me.conns = {};
        me._seq = 0;
        me._outbox = [];
        me._seen = {};
        me._flushTimer = null;
        me._flushing = false;
        me._dirtyFlush = false;
        me._enqueue = function (to, m) {
            if (me.destroyed) return;
            me._outbox.push({ seq: ++me._seq, to: to, m: m });
            if (me._outbox.length > 120) me._outbox = me._outbox.slice(-120);
            if (!me._flushTimer) {
                me._flushTimer = setTimeout(function () {
                    me._flushTimer = null;
                    me._flush();
                }, 150);
            }
        };
        me._flush = function () {
            if (me.destroyed) return Promise.resolve();
            if (me._flushing) { me._dirtyFlush = true; return Promise.resolve(); }
            me._flushing = true;
            me._dirtyFlush = false;
            return gasLivePost(me.cfg, {
                action: 'liveUpdate',
                room: me.id,
                state: { hostTs: Date.now(), seq: me._seq, msgs: me._outbox }
            }).catch(function () { }).finally(function () {
                me._flushing = false;
                if (me._dirtyFlush && !me.destroyed) {
                    me._dirtyFlush = false;
                    me._flush();
                }
            });
        };
        me._poll = function () {
            if (me.destroyed) return Promise.resolve();
            return gasLiveGet(me.cfg, me.id).then(function (res) {
                if (me.destroyed || !res || !res.ok || !res.answers) return;
                var entries = Array.isArray(res.answers)
                    ? res.answers.map(function (it) { return [it && it.studentId, it && it.answer]; })
                    : Object.keys(res.answers).map(function (k) { return [k, res.answers[k]]; });
                entries.forEach(function (pair) {
                    var sid = String(pair[0] || '');
                    var ans = pair[1];
                    if (!sid || !ans) return;
                    var msgs = Array.isArray(ans.msgs) ? ans.msgs : [];
                    var lastSeq = me._seen[sid] || 0;
                    msgs.forEach(function (pkt) {
                        if (!pkt || typeof pkt.seq !== 'number' || pkt.seq <= lastSeq) return;
                        lastSeq = pkt.seq;
                        var m = pkt.m;
                        var c = me.conns[sid];
                        if (m && m.__bye) {
                            if (c) { c.open = false; c.emit('close'); delete me.conns[sid]; }
                            return;
                        }
                        if (!c) { c = me.conns[sid] = new GasConn(me, sid); me.emit('connection', c); }
                        c.emit('data', m);
                    });
                    me._seen[sid] = lastSeq;
                });
            }).catch(function () { });
        };
        setTimeout(function () {
            gasLivePost(me.cfg, {
                action: 'liveUpdate',
                room: me.id,
                state: { hostTs: Date.now(), seq: 0, msgs: [] }
            }).then(function () {
                if (me.destroyed) return;
                me.emit('open', id);
                me._timer = setInterval(me._poll, 2500);
            }).catch(function () {
                if (!me.destroyed) me.emit('error', { type: 'network' });
            });
        }, 0);
    }
    GasPeer.prototype = Object.create(Em.prototype);
    GasPeer.prototype.reconnect = function () { };
    GasPeer.prototype.destroy = function () {
        this.destroyed = true;
        try { clearInterval(this._timer); clearTimeout(this._flushTimer); } catch (e) { }
    };

    function GasStudent(cfg) {
        Em.call(this);
        this.cfg = cfg || {};
        this.id = 'st' + rid(10);
        this.destroyed = false;
        setTimeout(() => this.emit('open', this.id), 0);
    }
    GasStudent.prototype = Object.create(Em.prototype);
    GasStudent.prototype.connect = function (hostId) {
        const me = this, c = new Em(), cid = me.id;
        let outSeq = 0, outbox = [], lastHostSeq = 0, sendTimer = null, sending = false, dirtySend = false;
        function flushOut() {
            if (me.destroyed) return;
            if (sending) { dirtySend = true; return; }
            sending = true;
            dirtySend = false;
            gasLivePost(me.cfg, { action: 'liveAnswer', room: hostId, studentId: cid, answer: { msgs: outbox } })
                .catch(function () { })
                .finally(function () {
                    sending = false;
                    if (dirtySend && !me.destroyed) { dirtySend = false; flushOut(); }
                });
        }
        c.open = false; c.peer = hostId;
        c.send = function (m) {
            if (!c.open) return;
            outbox.push({ seq: ++outSeq, m: m });
            if (outbox.length > 60) outbox = outbox.slice(-60);
            if (!sendTimer) {
                sendTimer = setTimeout(function () {
                    sendTimer = null;
                    flushOut();
                }, 100);
            }
        };
        c.close = function () {
            c.open = false;
            try { clearInterval(me._timer); clearTimeout(sendTimer); } catch (e) { }
        };
        function processState(st) {
            if (!st || !Array.isArray(st.msgs)) return;
            st.msgs.forEach(function (pkt) {
                if (!pkt || typeof pkt.seq !== 'number' || pkt.seq <= lastHostSeq) return;
                if (pkt.to && pkt.to !== cid && pkt.to !== '*') return;
                lastHostSeq = pkt.seq;
                try { c.emit('data', pkt.m); } catch (e) { }
            });
        }
        gasLiveGet(me.cfg, hostId).then(function (res) {
            if (me.destroyed) return;
            if (!res || !res.ok || !res.state) {
                me.emit('error', { type: 'peer-unavailable' });
                return;
            }
            c.open = true;
            c.emit('open');
            processState(res.state);
            me._timer = setInterval(function () {
                if (me.destroyed || !c.open) return;
                gasLiveGet(me.cfg, hostId).then(function (r2) {
                    if (r2 && r2.ok && r2.state) processState(r2.state);
                }).catch(function () { });
            }, 2500);
        }).catch(function () {
            if (!me.destroyed) me.emit('error', { type: 'network' });
        });
        me._c = c;
        return c;
    };
    GasStudent.prototype.destroy = function () {
        this.destroyed = true;
        try { clearInterval(this._timer); } catch (e) { }
        try { this._c && this._c.close(); } catch (e) { }
    };

    const fm = x => String(x).replace('.', ',');
    const GS = '.qc-live .q-options-one-row, .qc-live .q-options-two-rows, .qc-live .q-options-four-rows';
    const PL = { mc: 'PHẦN I. TRẮC NGHIỆM NHIỀU LỰA CHỌN', tf: 'PHẦN II. ĐÚNG – SAI', sa: 'PHẦN III. TRẢ LỜI NGẮN' };
    const TC = ['#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#db2777', '#0891b2', '#65a30d', '#ea580c', '#475569', '#0d9488', '#b91c1c'];
    const st = document.createElement('style');
    st.textContent = `.lv-w{max-width:900px;margin:0 auto;padding:16px}.lv-hd{background:linear-gradient(90deg,#db2777,#7c3aed);color:#fff;padding:14px 20px;display:flex;justify-content:space-between;align-items:center;gap:8px;position:sticky;top:0;z-index:5}
.lv-b{padding:10px 20px;border-radius:12px;font-weight:900;color:#fff;background:#7c3aed;cursor:pointer;border:0}.lv-b.g{background:#059669}.lv-b.r{background:#dc2626}.lv-b.s{background:#e2e8f0;color:#334155}
.lv-c{background:#fff;border-radius:16px;border:2px solid #e2e8f0;padding:14px;margin:10px 0}.lv-o{display:flex;gap:8px;width:100%;text-align:left;padding:10px 12px;margin:6px 0;border:2px solid #cbd5e1;border-radius:12px;background:#fff;font-weight:400;font-family:Roboto,Arial,sans-serif;cursor:pointer;font-size:17px}
.lv-o.sel{border-color:#7c3aed;background:#ede9fe}.lv-o.ok{border-color:#059669;background:#d1fae5}.lv-o.bad{border-color:#dc2626;background:#fee2e2}
.lv-t{display:inline-block;padding:3px 12px;border-radius:99px;font-weight:900;font-size:14px}.lv-tab{padding:12px 20px;margin-bottom:8px;border-radius:16px;font-weight:900;font-size:16px;cursor:pointer;border:0;color:#475569;background:linear-gradient(180deg,#fff 0%,#e2e8f0 100%);box-shadow:0 5px 0 #94a3b8,0 9px 14px rgba(15,23,42,.18),inset 0 2px 0 rgba(255,255,255,.95);transition:transform .08s,box-shadow .08s,filter .15s}.lv-tab:hover{filter:brightness(1.04)}.lv-tab:active{transform:translateY(4px);box-shadow:0 1px 0 #94a3b8,0 3px 6px rgba(15,23,42,.18),inset 0 2px 0 rgba(255,255,255,.95)}.lv-tab.on{color:#fff;background:linear-gradient(180deg,#c4b5fd 0%,#8b5cf6 45%,#6d28d9 100%);box-shadow:0 5px 0 #4c1d95,0 9px 18px rgba(124,58,237,.5),inset 0 2px 0 rgba(255,255,255,.5);text-shadow:0 1px 2px rgba(0,0,0,.4)}
.lv-tb{width:100%;border-collapse:collapse;background:#fff}.lv-tb th,.lv-tb td{border:1px solid #e2e8f0;padding:7px 10px;text-align:center}.lv-tb td:nth-child(2){text-align:left}.lv-tb th{background:#ede9fe}
.lv-qt,.lv-qt *:not(.katex):not(.katex *),.lv-ot,.lv-ot *:not(.katex):not(.katex *),.lv-o,.lv-o *:not(.katex):not(.katex *),.lv-sol,.lv-sol *:not(.katex):not(.katex *),.lv-i{}.lv-qt,.lv-qt .math-content,.lv-ot,.lv-ot .math-content{font-weight:400!important;text-align:justify!important;text-justify:inter-word}.lv-qt b,.lv-ot b,.lv-o>span:first-child{font-weight:700!important}.lv-o.lk{opacity:.55;cursor:not-allowed}.lv-tag{display:inline-block;margin-left:8px;font-size:13px;font-weight:700;padding:1px 10px;border-radius:99px;background:#1e293b;color:#fff}.lv-g{display:grid;gap:8px}.lv-g.c4{grid-template-columns:repeat(4,minmax(0,1fr))}.lv-g.c2{grid-template-columns:repeat(2,minmax(0,1fr))}.lv-g.c1{grid-template-columns:minmax(0,1fr)}.lv-g .lv-o{margin:0;min-width:0}.lv-tb th,.lv-tb td{white-space:nowrap}.lv-tb td:nth-child(2){width:100%}.lv-b{white-space:nowrap}#lv-s,#lv-t,#lv-d{overscroll-behavior:contain;-webkit-overflow-scrolling:touch}.lv-o,.lv-b,.lv-i{touch-action:manipulation;-webkit-tap-highlight-color:transparent}#lv-s.guard{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}#lv-s.guard input{-webkit-user-select:text;user-select:text}.lv-tag.r{background:#dc2626}.lv-i{border:2px solid #cbd5e1;border-radius:12px;padding:8px 12px;font-size:17px;font-weight:700;width:100%}.lv-tq{border-radius:18px;border:4px solid;background:#fff;overflow:hidden;text-align:center}.lv-tq h4{color:#fff;font-weight:900;font-size:20px;padding:8px 10px;word-break:break-word}.lv-qb{padding:10px;cursor:zoom-in}.lv-mem{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;margin-top:4px}.lv-mem span{font-size:13px;font-weight:700;padding:1px 8px;border-radius:99px}.lv-sh-t .lv-tag{font-size:12px;vertical-align:middle}`;
    document.head.appendChild(st);
    const fl = document.createElement('link'); fl.rel = 'stylesheet'; fl.href = 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap&subset=vietnamese'; document.head.appendChild(fl);
    /* [MT-93c4] Kích hoạt bộ ngắt phương trình KaTeX hóa học riêng cho khung Live Play */
    function fitLiveKatex(el) {
        if (!el || typeof window.__MT93C3_FIT_KATEX !== 'function') return;
        try { window.__MT93C3_FIT_KATEX(true, el); } catch (e) { }
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                try { if (el.isConnected !== false) window.__MT93C3_FIT_KATEX(true, el); } catch (e) { }
            });
        }
    }
    function layer(id, html) {
        let d = $(id);
        if (!d) { d = document.createElement('div'); d.id = id; d.style.cssText = 'position:fixed;inset:0;z-index:9000;overflow:auto;background:#f1f5f9'; document.body.appendChild(d); }
        d.innerHTML = html; d.classList.toggle('guard', id === 'lv-s' && !!(window.LS && window.LS.guard && window.LS.guard.on)); d.querySelectorAll(GS).forEach(fit); fitLiveKatex(d); return d;
    }
    /* [CODE49] Tự chọn bố cục đáp án 1 hàng / 2x2 / 4 hàng theo độ rộng thực tế (giống màn hình làm bài về nhà) */
    function fit(g) {
        const btns = [...g.querySelectorAll('.q-option-btn')]; if (!btns.length) return;
        const gw = g.clientWidth; if (!gw) return;
        g.removeAttribute('data-fit');
        const order = ['q-options-one-row', 'q-options-two-rows', 'q-options-four-rows'];
        /* [MT-93c4] Khóa cứng bố cục 4 hàng dọc nếu đáp án đã ngắt dòng phương trình KaTeX */
        if (g.querySelector && g.querySelector('.katex.mt93b6-wrapped')) {
            g.classList.remove.apply(g.classList, order); g.classList.add(order[2]); g.setAttribute('data-f', '1'); g.removeAttribute('data-fit'); return;
        }
        const fits = () => btns.every(btn => {   /* [CODE64] thử thật: nội dung đáp án (không xuống dòng) phải nhỏ hơn chỗ trống trong ô */
            const txt = btn.querySelector('.q-option-text'); if (!txt) return true;
            const avail = txt.clientWidth, keep = txt.style.cssText;
            ['flex:0 0 auto', 'width:max-content', 'max-width:none', 'min-width:0', 'white-space:nowrap', 'overflow:visible'].forEach(d => { const k = d.split(':'); txt.style.setProperty(k[0], k[1], 'important'); });
            const nat = txt.getBoundingClientRect().width;
            txt.style.cssText = keep;   // [CODE65] đo đúng bề rộng khi nằm 1 dòng (trước đây bị max-width:100% làm đo sai)
            return nat * 1.04 + 8 <= avail;
        });
        g.removeAttribute('data-f');
        let chosen = order[2];
        for (const cls of order.slice(0, 2)) {
            g.classList.remove.apply(g.classList, order); g.classList.add(cls);
            if (fits()) { chosen = cls; break; }
        }
        g.classList.remove.apply(g.classList, order); g.classList.add(chosen); g.setAttribute('data-f', '1'); g.removeAttribute('data-fit');
        /* [CODE124] kiểm tra tràn thật: còn tràn thì nâng dần 1 dòng -> 2 dòng -> 4 dòng */
        let ix = order.indexOf(chosen);
        const over = () => btns.some(b => { const t = b.querySelector('.q-option-text'); return b.scrollWidth > b.clientWidth + 1 || (t && t.scrollWidth > t.clientWidth + 1); });
        while (ix < 2 && over()) { ix++; g.classList.remove.apply(g.classList, order); g.classList.add(order[ix]); }
    }
    let fq = 0, fw = window.innerWidth;
    const fitAll = () => { cancelAnimationFrame(fq); fq = requestAnimationFrame(() => document.querySelectorAll(GS.split(',').map(x => x.trim() + ':not([data-f])').join(',')).forEach(fit)); };
    const refit = () => { document.querySelectorAll(GS).forEach(g => g.removeAttribute('data-f')); fitAll(); };
    new MutationObserver(fitAll).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', () => { if (window.innerWidth !== fw) { fw = window.innerWidth; refit(); } });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
    /* [CODE124] đo lại khi font Roboto / ảnh trong đáp án / trang tải xong (khung Thư viện, Chơi trực tiếp) */
    try {
        if (document.fonts) { if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', refit); if (document.fonts.load) document.fonts.load('400 20px Roboto').then(refit).catch(() => { }); }
        window.addEventListener('load', () => { refit(); setTimeout(refit, 700); });
        document.addEventListener('load', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.closest && t.closest('.q-option-text')) refit(); }, true);
    } catch (e) { }
    /* QR co giãn theo khung (dùng cho 4 mã QR của đội + khi phóng to) */
    const qrScal = url => {
        try {
            const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(), m = 2; let p = '';
            for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c + m},${r + m}h1v1h-1z`;
            return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" style="width:100%;height:auto;display:block;background:#fff"><path d="${p}" fill="#000"/></svg>`;
        } catch (e) { return ''; }
    };
    const qrSvg = url => { try { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag(6, 2); } catch (e) { return ''; } };
    const pub = q => { const m = (window.LV && window.LV.nm || {})[q.id] || {}, g = m.g; return { id: q.id, type: qType(q), text: q.text, options: (q.options || []).map(o => ({ letter: o.letter, text: o.text })), gid: q.gid, gm: q.gm, ginfo: g ? g.info : q.ginfo, num: m.num, gf: g ? g.from : undefined, gt: g ? g.to : undefined }; };
    const keyOf = q => ({ correct: q.correct, tf: q.tfAnswers, sa: q.shortAnswer, sol: q.solution || '', tfSol: q.tfSol || [] });

    /* ---------- [CODE49] Thẻ câu hỏi dùng chung (GV + HS): DÙNG ĐÚNG lớp giao diện của màn hình làm bài về nhà ----------
       h = tên đối tượng nhận sự kiện (null = chỉ xem); ctx = { nm: bảng số thứ tự, single: hiện 1 câu }; opt = { noSol, teacher } */
    const numMap = qs => {
        const c = { mc: 0, tf: 0, sa: 0 }, m = {}, gm = {};
        qs.forEach(q => { const t = q.type || qType(q); c[t]++; m[q.id] = { t, num: c[t] }; if (q.gid) (gm[q.gid] = gm[q.gid] || []).push(q); });
        Object.keys(gm).forEach(g => {
            const mem = gm[g], nums = mem.map(x => m[x.id].num), wi = mem.find(x => x.ginfo && String(x.ginfo).trim());
            mem.forEach((x, i) => { m[x.id].g = { first: i === 0, from: nums[0], to: nums[nums.length - 1], info: wi ? String(wi.ginfo) : '', gm: x.gm }; });
        });
        return m;
    };
    const partHd = t => {
        if (window.CODE121EN && CODE121EN.noPartHeader()) return '';   // [CODE121]
        const m = PART_META[t] || PART_META.mc;
        return `<div class="q-part-header bg-gradient-to-r ${m.soft} border-2 rounded-xl px-4 py-2 shadow-sm"><p class="q-part-line"><span class="q-part-badge ${m.badge} text-white font-black rounded-full px-3.5 py-0.5 text-[17px] tracking-wide">PHẦN ${m.roman}</span> <span class="q-part-title font-black text-[19px]">${E(m.title)}</span> <span class="q-part-desc text-[17px] font-bold italic opacity-90">${E(m.desc(0))}</span></p></div>`;
    };
    const grpBox = g => {
        if (!g) return '';
        const head = typeof GROUP_HEAD_TEXT !== 'undefined' ? GROUP_HEAD_TEXT : 'Sử dụng thông tin cho dưới đây để trả lời các câu số';
        const enG = Boolean(g.gm && window.CODE121EN);   // [CODE121]
        return `<div class="q-group-box q-title-text math-content mb-2 p-2.5 rounded-lg border-l-4 border-rose-500 bg-rose-50/70">${enG ? '' : `<div class="q-label-bold">${E(head)} ${g.from === g.to ? g.from : g.from + ' – ' + g.to}:</div>`}${g.info ? `<div class="q-stem-normal">${F(enG ? CODE121EN.fixRange(g.info, g.from, g.to) : g.info)}</div>` : ''}</div>`;
    };
    const estLen = x => { const r = String(x || ''); return /<img/i.test(r) ? 30 : (typeof estimateOptionTextLength === 'function' ? estimateOptionTextLength(r) : r.replace(/<[^>]*>/g, '').replace(/\\[a-zA-Z]+/g, 'x').replace(/[$\{\}\^_]/g, '').length); };
    const hasAns = a => !!(a && (a.sel || String(a.value || '').trim() || (a.values || []).some(v => v === true || v === false)));
    const solHtml = id => {
        const q = (window.LVSQ || {})[id]; if (!q) return '';
        let h = ''; try { h = buildSolutionInnerHtml(q); } catch (e) { }
        return h + `<button type="button" class="sol-toggle-btn open no-print" style="margin-top:10px" onclick="LVsol('${id}',false)">✖ ẨN HƯỚNG DẪN</button>`;
    };
    function card(q, a, k, h, once, ctx, opt) {
        opt = opt || {}; ctx = ctx || {};
        const t = q.type || qType(q), has = !!k && k.ok !== undefined, nmq = (ctx.nm || {})[q.id] || {}, num = nmq.num || '';
        const who = opt.teacher ? 'Học sinh' : 'Em';
        let frame = 'bg-slate-50/80 rounded-xl p-2.5 border border-slate-200 shadow-sm transition-all', stt = '', tfc = 0;
        if (has) {
            let st = k.ok ? 'ok' : 'bad';
            if (t === 'tf') { const key = k.tf || [], v = (a && a.values) || []; for (let j = 0; j < 4; j++) if ((v[j] === true || v[j] === false) && v[j] === !!key[j]) tfc++; st = tfc === 4 ? 'ok' : tfc === 0 ? 'bad' : 'part'; }
            frame = 'rounded-xl p-2.5 border-2 shadow-sm transition-all ' + ({ ok: 'bg-green-50/60 border-green-400', part: 'bg-amber-50/70 border-amber-400', bad: 'bg-red-50/60 border-red-400' })[st];
            const col = { ok: '#15803d', part: '#b45309', bad: '#dc2626' }[st];
            const tx = t === 'tf' ? (k.ok ? '✔ Đúng cả 4 ý' : (k.a ? '✘ Đúng ' + tfc + '/4 ý' : '✘ Chưa chọn')) : (k.ok ? '✔ Đúng' : (k.a ? '✘ Sai' : (t === 'sa' ? '✘ Chưa trả lời' : '✘ Chưa chọn')));
            stt = `<span class="q-label-bold lv-st" style="color:${col}">${tx} </span>`;
        }
        const grp = nmq.g && (nmq.g.first || ctx.single) ? grpBox(nmq.g) : '';
        let s = `<div class="${frame}" id="c_${q.id}" data-qid="${q.id}">${grp}<div class="q-title-text math-content text-[20px] font-normal text-slate-900 leading-snug mb-2"><strong class="q-label-bold font-bold">${q.gm ? 'Question' : 'Câu'} ${num}. </strong>${stt}<span class="q-stem-normal font-normal">${F(q.text)}</span></div>`;
        if (t === 'mc') {
            const opts = q.options || [], mxl = Math.max(0, ...opts.map(o => estLen(o.text)));
            const lay = mxl <= 14 ? 'q-options-one-row' : mxl <= 38 ? 'q-options-two-rows' : 'q-options-four-rows';
            const done = once && !k && a && a.sel;
            s += `<div class="${lay} grid gap-2">`;
            opts.forEach(o => {
                const me = a && a.sel === o.letter;
                let b = 'bg-white hover:bg-blue-50/60 text-slate-800 border-slate-300', g = 'q-opt-badge--def', lk = '';
                if (k) {
                    if (me) { if (o.letter === k.correct) { b = 'bg-green-600 text-yellow-300 border-green-700 shadow-md'; g = 'q-opt-badge--ok'; } else { b = 'bg-red-600 text-white border-red-700 shadow-md'; g = 'q-opt-badge--bad'; } }
                    else if (o.letter === k.correct) { b = 'bg-green-500 text-white border-green-700 shadow-md ring-2 ring-green-300'; g = 'q-opt-badge--key'; }
                } else if (me) { b = 'bg-blue-600 text-white border-blue-700 shadow-md'; g = 'q-opt-badge--sel'; }
                else if (done) lk = ' lv-lk';
                const can = h && !k && !done;
                s += `<button type="button" class="q-option-btn flex items-center gap-2 px-3 py-1.5 rounded-2xl border text-[20px] font-normal transition-all ${b} ${can ? 'active:scale-95 cursor-pointer' : 'cursor-default'}${lk}" ${can ? `onclick="${h}.pick('${q.id}','${o.letter}')"` : ''}><span class="q-opt-badge flex items-center justify-center shrink-0 ${g}">${E(o.letter)}</span><span class="q-option-text math-content font-normal break-words leading-snug text-left flex-1">${F(o.text)}</span></button>`;
            });
            s += '</div>';
            if (has && !k.a) s += `<div class="lv-note">${who} chưa chọn đáp án câu này</div>`;
        } else if (t === 'tf') {
            const key = (k && k.tf) || [];
            s += '<div class="q-tf-list">';
            const _tfOpts = (q.options || []).slice(0, 4);
            const _hasRealTfOpt = _tfOpts.some(o => { const _t = String((o && o.text) || '').trim(); return _t && _t !== '...'; });
            _tfOpts.forEach((o, j) => {
                const _optTxt = String((o && o.text) || '').trim();
                if (_hasRealTfOpt && (!_optTxt || _optTxt === '...')) return;
                const v = a && a.values ? a.values[j] : null, set = v === true || v === false;
                s += `<div class="q-tf-row"><div class="q-tf-text math-content"><span class="q-tf-label">${'abcd'[j]})</span> <span>${F(o.text)}</span></div><div class="q-tf-ctrl">`;
                [true, false].forEach(bv => {
                    let c = 'q-tf-btn';
                    if (k) { if (v === bv) c += bv === !!key[j] ? ' ok' : ' bad'; else if (bv === !!key[j]) c += ' key'; }
                    else if (v === bv) c += ' sel';
                    const can = h && !k && !(once && set);
                    if (!can) c += ' locked';
                    if (!k && once && set && v !== bv) c += ' lv-lk';
                    s += `<button type="button" class="${c}" ${can ? `onclick="${h}.tf('${q.id}',${j},${bv})"` : ''}>${bv ? 'Đúng' : 'Sai'}</button>`;
                });
                s += '</div></div>';
            });
            s += '</div>';
        } else {
            const val = String((a && a.value) || ''), N = Math.max(4, String((k && k.sa) || '').trim().length), lk = !!(a && a.locked);
            const ro = !!k || !h || (once && lk), cls = has ? (k.ok ? ' ok' : ' bad') : '';
            s += `<div class="q-sa-row"><span class="q-sa-label">Trả lời:</span><div class="q-sa-boxes" data-len="${val.length}">`;
            for (let i = 0; i < N; i++) s += `<input type="text" class="q-sa-box${cls}" inputmode="${window.SAKB ? SAKB.mode() : 'decimal'}" enterkeyhint="done" maxlength="1" autocomplete="off" spellcheck="false" autocapitalize="off" autocorrect="off" aria-label="Ô ${i + 1}" value="${E(val[i] || '')}" ${ro ? 'readonly' : `oninput="LVB.inp(this,'${h}','${q.id}')" onkeydown="LVB.key(event,this,'${h}','${q.id}')" onfocus="LVB.foc1(this)" onpaste="LVB.paste(event,this,'${h}','${q.id}')"`}>`;
            s += '</div>';
            if (!ro && window.SAKB) s += SAKB.btnHtml();   // [CODE77]
            if (once && !k && h && !lk) s += `<button type="button" class="lv-ok-btn" onclick="${h}.saOk('${q.id}')">CHỐT</button>`;
            if (k && k.sa !== undefined && !(has && k.ok)) s += `<span class="q-sa-key">Đáp án đúng: ${E(k.sa)}</span>`;
            s += '</div>';
            if (has && !k.ok) s += `<div class="lv-note">${k.a ? who + ' trả lời sai' : who + ' chưa trả lời câu này'}</div>`;
        }
        /* Hướng dẫn giải: học sinh có nút XEM HƯỚNG DẪN / ẨN HƯỚNG DẪN; giáo viên xem bài làm (noSol) thì không hiện */
        if (k && !opt.noSol && (k.sol || (k.tfSol || []).some(Boolean))) {
            (window.LVSQ = window.LVSQ || {})[q.id] = Object.assign({}, q, { type: t, solution: k.sol, tfSol: k.tfSol, tfAnswers: k.tf, correct: k.correct, shortAnswer: k.sa });
            const op = !!(window.LVSO || {})[q.id];
            s += `<button type="button" class="sol-toggle-btn no-print${op ? ' open' : ''}" id="lvsb_${q.id}" onclick="LVsol('${q.id}')">${op ? '✖ ẨN HƯỚNG DẪN' : '💡 XEM HƯỚNG DẪN'}</button><div class="sol-panel no-print" id="lvs_${q.id}" style="display:${op ? 'block' : 'none'}">${op ? solHtml(q.id) : ''}</div>`;
        }
        return s + '</div>';
    }
    window.LVsol = function (id, force) {
        const d = document.getElementById('lvs_' + id), b = document.getElementById('lvsb_' + id); if (!d) return;
        const open = force !== undefined ? !!force : d.style.display === 'none';
        if (open) d.innerHTML = solHtml(id);
        d.style.display = open ? 'block' : 'none';
        if (open) fitLiveKatex(d);
        if (b) { b.classList.toggle('open', open); b.textContent = open ? '✖ ẨN HƯỚNG DẪN' : '💡 XEM HƯỚNG DẪN'; }
        (window.LVSO = window.LVSO || {})[id] = open;
    };
    /* Ô trả lời ngắn 4 ô (giống làm bài về nhà): nhập từ trái sang phải, Backspace lùi ô, dán nhiều ký tự */
    window.LVB = {
        bx: w => [...w.querySelectorAll('.q-sa-box')],
        val: w => { const bs = window.LVB.bx(w); return bs.map(b => b.value).join('').replace(/\s+/g, '').slice(0, bs.length); },
        put: (w, v) => window.LVB.bx(w).forEach((b, k) => { b.value = v[k] || ''; }),
        idx: el => window.LVB.bx(el.parentNode).indexOf(el),
        foc: (w, k) => { const bs = window.LVB.bx(w), b = bs[Math.max(0, Math.min(bs.length - 1, k))]; if (!b) return; try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); } try { b.select(); } catch (e) { } },
        foc1: el => { const w = el.parentNode, len = window.LVB.val(w).length, i = window.LVB.idx(el); if (i > len) window.LVB.foc(w, len); else { try { el.select(); } catch (e) { } } },
        set: (w, v, h, id) => { window.LVB.put(w, v); w.setAttribute('data-len', v.length); try { window[h].sa(id, v); } catch (e) { } },
        inp: (el, h, id) => { const L = window.LVB, w = el.parentNode, prev = Number(w.getAttribute('data-len') || 0), v = L.val(w); L.set(w, v, h, id); L.foc(w, v.length < prev ? Math.min(L.idx(el), v.length) : v.length); },
        key: (e, el, h, id) => {
            const L = window.LVB, w = el.parentNode, i = L.idx(el);
            if (e.key === 'Enter') { e.preventDefault(); el.blur(); return; }
            if (e.key === 'Backspace' && !el.value && i > 0) { e.preventDefault(); const v = L.val(w); L.set(w, v.slice(0, i - 1) + v.slice(i), h, id); L.foc(w, i - 1); }
        },
        paste: (e, el, h, id) => {
            e.preventDefault(); const L = window.LVB, w = el.parentNode, i = L.idx(el), N = L.bx(w).length;
            const txt = ((e.clipboardData || window.clipboardData).getData('text') || '').replace(/\s+/g, ''), v = L.val(w), nv = (v.slice(0, Math.min(i, v.length)) + txt).slice(0, N);
            L.set(w, nv, h, id); L.foc(w, nv.length);
        }
    };
    function listHtml(qs, ans, keys, h, once, opt) {
        const ctx = { nm: numMap(qs) }; let last = '', s = '';
        qs.forEach(q => {
            const t = q.type || qType(q);
            if (t !== last) { s += partHd(t); last = t; }
            s += card(q, ans && ans[q.id], keys && keys[q.id], h, once, ctx, opt);
        });
        return `<div class="qc-live">${s}</div>`;
    }
    /* [CODE141] Dùng chung giao diện làm bài cho NGÂN HÀNG ĐỀ > Xem câu hỏi */
    window.BKView = { card: card, partHd: partHd, numMap: numMap };

    /* ======================= GIÁO VIÊN ======================= */
    const LV = window.LV = { st: {} };
    function prep(topic) {
        const qs = normalizeQuestionLetters(JSON.parse(JSON.stringify(topic.questions)));
        let per; try { per = computePartPer(qs, topic.scoring || null, topic.subject); } catch (e) { per = { mc: .25, tf: 1, sa: .5 }; }
        return { qs, per, sc: topic.scoring || null, nm: numMap(qs) };
    }
    const mx = q => { try { return maxPointsFor(q, LV.per, LV.sc) || 0; } catch (e) { return 1; } };
    function grade(q, ua) {
        const t = qType(q); if (!ua) return { e: 0, ok: false, a: false };
        if (t === 'tf') {
            const v = ua.values || [], key = q.tfAnswers || []; let k = 0, a = false, e = 0;
            const y = tfYPointsOf(q, LV.sc);
            const _opts = (q.options || []).slice(0, 4);
            const _realIdxs = _opts.map((o, idx) => { const _tx = String((o && o.text) || '').trim(); return (_tx && _tx !== '...') ? idx : -1; }).filter(idx => idx >= 0);
            const _activeIdxs = _realIdxs.length ? _realIdxs : [0, 1, 2, 3];
            _activeIdxs.forEach(j => { if (v[j] === true || v[j] === false) { a = true; if (v[j] === !!key[j]) { k++; if (y) e += y[j]; } } });
            if (!y) {
                const tr = tfTiersOf(LV.sc);
                e = _activeIdxs.length === 4 ? (tr ? (k ? tr[k - 1] : 0) : mx(q) * TF_LADDER[k]) : (mx(q) * (k / _activeIdxs.length));
            }
            return { e, ok: k === _activeIdxs.length, a };
        }
        if (t === 'sa') { const a = String(ua.value || '').trim() !== ''; const ok = a && shortAnswerMatches(ua.value, q.shortAnswer); return { e: ok ? mx(q) : 0, ok, a }; }
        const a = !!ua.sel, ok = a && ua.sel === q.correct; return { e: ok ? mx(q) : 0, ok, a };
    }
    function calc(s) {
        let e = 0, m = 0, ok = 0, wr = 0, bl = 0;
        LV.qs.forEach(q => { const g = grade(q, s.answers[q.id]); m += mx(q); e += g.e; if (g.ok) ok++; else if (g.a) wr++; else bl++; });
        s.sc = m ? Math.round(e / m * 1000) / 100 : 0; s.ok = ok; s.wr = wr; s.bl = bl;
    }
    const all = () => Object.values(LV.st);
    const tkey = s => LV.mode === 'sync' ? (s.tc || 0) : (s.at || 0);
    const better = (x, s) => x.sc > s.sc || (x.sc === s.sc && tkey(x) < tkey(s));
    const rankOf = s => 1 + all().filter(x => better(x, s)).length;
    LV.upTc = function (s) { const q = LV.qs[LV.qi]; (s.okq = s.okq || {})[q.id] = grade(q, s.answers[q.id]).ok; s.tc = LV.qs.reduce((a, x) => a + (s.okq[x.id] ? ((s.qrt || {})[x.id] || 0) : 0), 0); };
    const send = (s, m) => { try { if (s.conn && s.conn.open) s.conn.send(m); } catch (e) { } };
    const bcast = m => { if (LV.peer && typeof LV.peer.bcast === 'function') { LV.peer.bcast(m); return; } all().forEach(s => send(s, m)); };

    LV.open = function (tid) {
        const topic = savedTopics.find(t => t.id === tid); if (!topic) return;
        if (typeof Peer === 'undefined' && !(window.CloudSync && CloudSync.liveCfg && CloudSync.liveCfg())) { showModal('Chưa tải được thư viện', 'Cần có Internet để dùng Chơi trực tiếp (thư viện PeerJS chưa tải được). Bấm ĐỒNG BỘ (Firebase) để dùng kênh không cần PeerJS.', 'info'); return; }
        let sv = {}; try { sv = JSON.parse(localStorage.getItem('lvTeamCfg') || '{}') || {}; } catch (e) { }
        Object.assign(LV, prep(topic), { topic, mode: 'pace', tabSel: 'pace', team: false, teams: [], nT: Math.max(2, Math.min(12, Number(sv.nT) || 4)), tn: Array.isArray(sv.tn) ? sv.tn.slice(0, 12) : [], phase: 'pick', st: {}, qi: 0, rev: false, desc: true, view: 'podium', defMin: null, _useGas: false, _fbFailed: false, _fbTried: 0, _fbIdx: undefined, _fallbackReason: '' });
        LV.all0 = LV.qs; LV.pkInit();
        LV.draw();
    };
    LV.toggleFocusQ = function () { LV.focusQ = !LV.focusQ; const g = document.querySelector('#lv-run .lv-3col'); if (g) g.classList.toggle('focus-question', LV.focusQ); const b = $('lv-focus-btn'); if (b) b.textContent = LV.focusQ ? '↩ Hiện cột phải' : '🔍 Mở rộng câu hỏi'; };
    LV.tab = m => { if (LV.phase === 'setup') { LV.tabSel = m; LV.mode = m === 'pace' ? 'pace' : 'sync'; LV.team = m === 'team'; LV.draw(); } };

    /* ===== [CODE197 / MT-100a] BƯỚC ① CHỌN CÂU HỎI KIỂU THIẾT LẬP IN ===== */
    const PK = [['mc', 'Phần I', 'Trắc nghiệm nhiều lựa chọn'], ['tf', 'Phần II', 'Trắc nghiệm đúng/sai'], ['sa', 'Phần III', 'Trả lời ngắn']];
    const PK_LS_KEY = 'lvPickCfgV1';
    const PK_LS_MAX = 50;

    function pkTopicKey() {
        const tp = LV.topic || {};
        return String(tp.id || tp.subtitle || tp.title || 'default');
    }
    function pkPartQs(k) {
        return (LV.all0 || []).filter(q => qType(q) === k);
    }
    function pkAllIdx(maxN) {
        const a = [];
        for (let i = 1; i <= maxN; i++) a.push(i);
        return a;
    }
    function pkFormatRange(arr) {
        const nums = Array.from(new Set(arr || [])).filter(x => x >= 1).sort((a, b) => a - b);
        if (!nums.length) return '';
        const out = [];
        let s = nums[0], e = nums[0];
        for (let i = 1; i < nums.length; i++) {
            if (nums[i] === e + 1) e = nums[i];
            else { out.push(s === e ? String(s) : (s + '-' + e)); s = e = nums[i]; }
        }
        out.push(s === e ? String(s) : (s + '-' + e));
        return out.join(', ');
    }
    function pkParseRange(raw, maxN) {
        if (maxN <= 0) return [];
        const txt = String(raw == null ? '' : raw).trim();
        if (!txt) return [];
        const tokens = txt.split(/[,;\s]+/).filter(Boolean);
        const set = {};
        tokens.forEach(tok => {
            const m = tok.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
            if (m) {
                let a = parseInt(m[1], 10), b = parseInt(m[2], 10);
                if (isNaN(a) || isNaN(b)) return;
                if (a > b) { const tmp = a; a = b; b = tmp; }
                a = Math.max(1, a); b = Math.min(maxN, b);
                for (let x = a; x <= b; x++) set[x] = true;
            } else if (/^\d+$/.test(tok)) {
                const v = parseInt(tok, 10);
                if (v >= 1 && v <= maxN) set[v] = true;
            }
        });
        return Object.keys(set).map(Number).sort((a, b) => a - b);
    }
    function pkExpandGroups(qs, idxs) {
        const maxN = qs.length;
        const set = {};
        (idxs || []).forEach(idx => {
            const v = Math.floor(Number(idx));
            if (v >= 1 && v <= maxN) set[v] = true;
        });
        const gidSet = {};
        Object.keys(set).forEach(k => {
            const q = qs[Number(k) - 1];
            if (q && q.gid) gidSet[q.gid] = true;
        });
        if (Object.keys(gidSet).length) {
            qs.forEach((q, i) => {
                if (q && q.gid && gidSet[q.gid]) set[i + 1] = true;
            });
        }
        return Object.keys(set).map(Number).sort((a, b) => a - b);
    }
    function pkSnippet(q, maxLen) {
        maxLen = maxLen || 90;
        let s = String((q && q.text) || '');
        s = s.replace(/\[IMG_[^\]]*\]/gi, ' [Hình] ');
        s = s.replace(/<img\b[^>]*>/gi, ' [Hình] ');
        s = s.replace(/data:image\/[^\s"')]+/gi, ' [Hình] ');
        s = s.replace(/<[^>]+>/g, ' ');
        s = s.replace(/\s+/g, ' ').trim();
        if (s.length > maxLen) s = s.slice(0, maxLen - 1).trim() + '…';
        return s;
    }
    function pkDefaultPartCfg(c) {
        return { on: c > 0, mode: 'qty', n: c, auto: true, ord: 'first', sel: pkAllIdx(c), rangeText: c ? ('1-' + c) : '', preview: false };
    }
    function pkLoadAllCfg() {
        try {
            const raw = localStorage.getItem(PK_LS_KEY);
            const obj = raw ? JSON.parse(raw) : {};
            return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
        } catch (e) { return {}; }
    }
    function pkSaveCfg() {
        try {
            if (!LV.pk || !LV.pk.p) return;
            const key = pkTopicKey();
            const all = pkLoadAllCfg();
            const slim = {};
            PK.forEach(x => {
                const k = x[0], pc = LV.pk.p[k];
                if (!pc) return;
                slim[k] = {
                    on: !!pc.on,
                    mode: pc.mode === 'pick' ? 'pick' : 'qty',
                    n: Math.max(0, Math.floor(Number(pc.n) || 0)),
                    auto: !!pc.auto,
                    ord: pc.ord === 'rand' ? 'rand' : 'first',
                    sel: Array.isArray(pc.sel) ? pc.sel.slice() : [],
                    rangeText: String(pc.rangeText || '')
                };
            });
            all[key] = { t: Date.now(), p: slim };
            const keys = Object.keys(all);
            if (keys.length > PK_LS_MAX) {
                keys.sort((a, b) => ((all[b] && all[b].t) || 0) - ((all[a] && all[a].t) || 0));
                const trimmed = {};
                keys.slice(0, PK_LS_MAX).forEach(k => { trimmed[k] = all[k]; });
                localStorage.setItem(PK_LS_KEY, JSON.stringify(trimmed));
            } else {
                localStorage.setItem(PK_LS_KEY, JSON.stringify(all));
            }
        } catch (e) { }
    }
    function pkLoadCfg() {
        const all = pkLoadAllCfg();
        const entry = all[pkTopicKey()];
        return (entry && entry.p && typeof entry.p === 'object') ? entry.p : null;
    }
    function pkKeepScroll(fn) {
        const host = $('lv-t');
        const st = host ? host.scrollTop : 0;
        fn();
        const host2 = $('lv-t');
        if (host2 && st > 0) host2.scrollTop = st;
    }
    function pkRenderPreviewMath(root) {
        try {
            if (!root || !window.katex || typeof window.katex.renderToString !== 'function') return;
            root.querySelectorAll('.lv-pk-snip-txt').forEach(el => {
                const raw = el.getAttribute('data-raw') || '';
                if (!raw || raw.indexOf('$') === -1) return;
                const re = /(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g;
                const parts = raw.split(re);
                el.innerHTML = parts.map(pt => {
                    if (/^\$\$[\s\S]+\$\$$/.test(pt)) {
                        try { return window.katex.renderToString(pt.slice(2, -2), { throwOnError: false, displayMode: false }); }
                        catch (e) { return E(pt); }
                    }
                    if (/^\$[^$]+\$$/.test(pt)) {
                        try { return window.katex.renderToString(pt.slice(1, -1), { throwOnError: false, displayMode: false }); }
                        catch (e) { return E(pt); }
                    }
                    return E(pt);
                }).join('');
            });
        } catch (e) { }
    }

    LV._pkParseRange = pkParseRange;
    LV._pkFormatRange = pkFormatRange;
    LV._pkExpandGroups = pkExpandGroups;
    LV._pkSnippet = pkSnippet;
    LV._pkSaveCfg = pkSaveCfg;
    LV._pkLoadCfg = pkLoadCfg;

    LV.pkInit = function () {
        const saved = pkLoadCfg();
        const pCfg = {};
        let hasAnyOn = false;
        PK.forEach(x => {
            const k = x[0], qs = pkPartQs(k), c = qs.length;
            const d = pkDefaultPartCfg(c);
            const sp = saved && saved[k];
            if (c > 0 && sp && typeof sp === 'object') {
                d.on = !!sp.on;
                d.mode = sp.mode === 'pick' ? 'pick' : 'qty';
                d.ord = sp.ord === 'rand' ? 'rand' : 'first';
                const rawSel = Array.isArray(sp.sel) ? sp.sel.map(v => Math.floor(Number(v))).filter(v => v >= 1 && v <= c) : [];
                const cleanSel = pkExpandGroups(qs, rawSel);
                d.sel = cleanSel.length ? cleanSel : pkAllIdx(c);
                d.rangeText = pkFormatRange(d.sel);
                const sn = Math.floor(Number(sp.n));
                if (sp.auto || !(sn >= 1) || sn >= c) { d.auto = true; d.n = c; }
                else { d.auto = false; d.n = sn; }
            }
            if (d.on && c > 0) hasAnyOn = true;
            pCfg[k] = d;
        });
        if (!hasAnyOn) {
            PK.forEach(x => {
                const k = x[0], c = pkPartQs(k).length;
                if (c > 0) pCfg[k].on = true;
            });
        }
        LV.pk = { p: pCfg, parts: { mc: pCfg.mc.on, tf: pCfg.tf.on, sa: pCfg.sa.on }, ord: 'first', auto: true, n: 0, hasSaved: !!saved };
    };
    LV.pkSyncLegacy = function () {
        if (!LV.pk || !LV.pk.p) return;
        LV.pk.parts = { mc: !!LV.pk.p.mc.on, tf: !!LV.pk.p.tf.on, sa: !!LV.pk.p.sa.on };
        let anyRand = false, anyAuto = true, sumN = 0;
        PK.forEach(x => {
            const pc = LV.pk.p[x[0]], c = pkPartQs(x[0]).length;
            if (!pc || !pc.on || !c) return;
            if (pc.mode === 'qty') {
                const n = pc.auto ? c : Math.max(1, Math.min(c, Math.floor(Number(pc.n)) || c));
                sumN += n;
                if (n < c) anyAuto = false;
                if (n < c && pc.ord === 'rand') anyRand = true;
            } else {
                const sn = (pc.sel || []).length;
                sumN += sn;
                if (sn < c) anyAuto = false;
            }
        });
        LV.pk.ord = anyRand ? 'rand' : 'first';
        LV.pk.auto = anyAuto;
        LV.pk.n = sumN;
    };
    LV.pkPartMeta = function (k) {
        const qs = pkPartQs(k), avail = qs.length;
        const pc = (LV.pk && LV.pk.p && LV.pk.p[k]) || pkDefaultPartCfg(avail);
        const on = !!pc.on && avail > 0;
        let selCount = 0;
        if (on) {
            if (pc.mode === 'pick') selCount = (pc.sel || []).length;
            else selCount = pc.auto ? avail : Math.max(1, Math.min(avail, Math.floor(Number(pc.n)) || avail));
        }
        return { qs, avail, pc, on, selCount, hasGrp: qs.some(q => q.gid) };
    };
    LV.pkSel = function () {
        LV.pkSyncLegacy();
        const el = [];
        let avail = 0, n = 0;
        PK.forEach(x => {
            const m = LV.pkPartMeta(x[0]);
            if (m.on) {
                m.qs.forEach(q => el.push(q));
                avail += m.avail;
                n += m.selCount;
            }
        });
        return { el, avail, n };
    };
    LV.pkPickPart = function (k) {
        const m = LV.pkPartMeta(k);
        if (!m.on || !m.avail) return [];
        const qs = m.qs, pc = m.pc;
        if (pc.mode === 'pick') {
            const idxs = pkExpandGroups(qs, pc.sel || []);
            return idxs.map(i => qs[i - 1]).filter(Boolean);
        }
        const target = pc.auto ? m.avail : Math.max(1, Math.min(m.avail, Math.floor(Number(pc.n)) || m.avail));
        if (target >= m.avail) return qs.slice();
        const units = [], gm = {};
        qs.forEach((q, i) => {
            if (q.gid) {
                if (!gm[q.gid]) { gm[q.gid] = { qs: [], i }; units.push(gm[q.gid]); }
                gm[q.gid].qs.push(q);
            } else units.push({ qs: [q], i });
        });
        if (pc.ord === 'rand') {
            for (let i = units.length - 1; i > 0; i--) {
                const j = Math.random() * (i + 1) | 0;
                [units[i], units[j]] = [units[j], units[i]];
            }
        }
        const chosen = []; let c = 0;
        units.forEach(u => { if (c + u.qs.length <= target) { chosen.push(u); c += u.qs.length; } });
        if (!chosen.length) chosen.push(units.slice().sort((a, b) => a.qs.length - b.qs.length)[0]);
        chosen.sort((a, b) => a.i - b.i);
        return [].concat(...chosen.map(u => u.qs));
    };
    LV.pkPick = function () {
        const out = [];
        PK.forEach(x => {
            LV.pkPickPart(x[0]).forEach(q => out.push(q));
        });
        return out;
    };
    LV.pkRedraw = function () {
        LV.pkSyncLegacy();
        pkSaveCfg();
        pkKeepScroll(() => LV.draw());
    };
    LV.pkPart = function (k, on) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        LV.pk.p[k].on = !!on;
        LV.pkRedraw();
    };
    LV.pkMode = function (k, mode) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        const pc = LV.pk.p[k], qs = pkPartQs(k);
        pc.mode = mode === 'pick' ? 'pick' : 'qty';
        if (pc.mode === 'pick') {
            const valid = (pc.sel || []).filter(v => v >= 1 && v <= qs.length);
            pc.sel = valid.length ? pkExpandGroups(qs, valid) : pkAllIdx(qs.length);
            pc.rangeText = pkFormatRange(pc.sel);
        }
        LV.pkRedraw();
    };
    LV.pkPartN = function (k, v) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        const a = pkPartQs(k).length, x = Math.floor(Number(v)), pc = LV.pk.p[k];
        if (!(x >= 1) || x >= a) { pc.auto = true; pc.n = a; }
        else { pc.auto = false; pc.n = x; }
        LV.pkRedraw();
    };
    LV.pkPartOrd = function (k, v) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        LV.pk.p[k].ord = v === 'rand' ? 'rand' : 'first';
        LV.pkRedraw();
    };
    LV.pkRangeApply = function (k, rawVal) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        const qs = pkPartQs(k), pc = LV.pk.p[k];
        const parsed = pkParseRange(rawVal, qs.length);
        const expanded = pkExpandGroups(qs, parsed);
        pc.sel = expanded;
        pc.rangeText = pkFormatRange(expanded);
        LV.pkRedraw();
    };
    LV.pkToggle = function (k, idx) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        const qs = pkPartQs(k), pc = LV.pk.p[k];
        const i = Math.floor(Number(idx));
        if (i < 1 || i > qs.length) return;
        const cur = new Set(pc.sel || []);
        const q = qs[i - 1];
        const targetIdxs = (q && q.gid) ? qs.map((x, j) => (x.gid === q.gid ? j + 1 : -1)).filter(v => v > 0) : [i];
        const removing = cur.has(i);
        targetIdxs.forEach(ti => { if (removing) cur.delete(ti); else cur.add(ti); });
        pc.sel = Array.from(cur).sort((a, b) => a - b);
        pc.rangeText = pkFormatRange(pc.sel);
        LV.pkRedraw();
    };
    LV.pkPartAll = function (k) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        const c = pkPartQs(k).length, pc = LV.pk.p[k];
        if (pc.mode === 'pick') { pc.sel = pkAllIdx(c); pc.rangeText = pkFormatRange(pc.sel); }
        else { pc.auto = true; pc.n = c; }
        LV.pkRedraw();
    };
    LV.pkPartNone = function (k) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        const pc = LV.pk.p[k];
        pc.sel = [];
        pc.rangeText = '';
        LV.pkRedraw();
    };
    LV.pkPartInvert = function (k) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        const qs = pkPartQs(k), pc = LV.pk.p[k];
        const cur = new Set(pc.sel || []);
        const next = [];
        for (let i = 1; i <= qs.length; i++) if (!cur.has(i)) next.push(i);
        pc.sel = pkExpandGroups(qs, next);
        pc.rangeText = pkFormatRange(pc.sel);
        LV.pkRedraw();
    };
    LV.pkTogglePreview = function (k) {
        if (LV.phase !== 'pick' || !LV.pk || !LV.pk.p[k]) return;
        LV.pk.p[k].preview = !LV.pk.p[k].preview;
        pkKeepScroll(() => LV.draw());
    };
    LV.pkReset = function () {
        if (LV.phase !== 'pick') return;
        try {
            const all = pkLoadAllCfg();
            delete all[pkTopicKey()];
            localStorage.setItem(PK_LS_KEY, JSON.stringify(all));
        } catch (e) { }
        LV.pkInit();
        pkKeepScroll(() => LV.draw());
    };
    // Backwards-compatible aliases
    LV.pkN = function (v) {
        const firstOn = PK.map(x => x[0]).find(k => LV.pk && LV.pk.p[k] && LV.pk.p[k].on);
        if (firstOn) LV.pkPartN(firstOn, v);
    };
    LV.pkAll = function () { LV.pkReset(); };
    LV.pkOrd = function (v) {
        if (LV.phase !== 'pick' || !LV.pk) return;
        PK.forEach(x => { if (LV.pk.p[x[0]] && LV.pk.p[x[0]].on) LV.pk.p[x[0]].ord = v === 'rand' ? 'rand' : 'first'; });
        LV.pkRedraw();
    };
    LV.pkGo = function () {
        if (LV.phase !== 'pick') return;
        LV.pkSyncLegacy();
        pkSaveCfg();
        const picked = LV.pkPick();
        if (!picked.length) { showModal('Chưa chọn câu hỏi', 'Hãy chọn ít nhất 1 câu hỏi trong Phần I, II hoặc III trước khi tiếp tục.', 'info'); return; }
        const full = (LV.all0 || []).filter(q => qType(q) !== 'es').length, topic = LV.topic;
        Object.assign(LV, prep(Object.assign({}, topic, { questions: picked })));
        LV.defMin = picked.length === full ? null : Math.max(1, Math.round((Number(topic.timeLimit) || 10) * picked.length / Math.max(1, full)));
        LV.phase = 'setup'; LV.draw();
    };
    LV.pkBack = function () { if (LV.phase !== 'setup' || LV.peer) return; LV.phase = 'pick'; LV.draw(); };
    LV.stepsHtml = function (cur) {
        const t = (on, txt, fn) => `<button class="lv-tab ${on ? 'on' : ''}" style="font-size:15px;padding:9px 16px" onclick="${fn}">${txt}</button>`;
        let h = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:2px 2px 0">${t(cur === 'pick', '① Chọn câu hỏi', cur === 'pick' ? '' : 'LV.pkBack()')}<span style="font-weight:900;color:#94a3b8">➜</span>${t(cur === 'setup', '② Chọn chế độ chơi', cur === 'setup' ? '' : 'LV.pkGo()')}</div>`;
        if (cur === 'setup') {
            const c = { mc: 0, tf: 0, sa: 0 }; (LV.qs || []).forEach(q => { const k = qType(q); if (c[k] !== undefined) c[k]++; });
            const parts = PK.filter(x => c[x[0]]).map(x => x[1] + ' (' + c[x[0]] + ')').join(' · ');
            let modeTag = '';
            if (LV.pk && LV.pk.p) {
                const anyCustom = PK.some(x => {
                    const pc = LV.pk.p[x[0]], avail = pkPartQs(x[0]).length;
                    return pc && pc.on && avail > 0 && pc.mode === 'pick' && (pc.sel || []).length < avail;
                });
                const anyRand = PK.some(x => {
                    const pc = LV.pk.p[x[0]], avail = pkPartQs(x[0]).length;
                    return pc && pc.on && avail > 0 && pc.mode === 'qty' && !pc.auto && pc.n < avail && pc.ord === 'rand';
                });
                if (anyCustom) modeTag += ' • chọn tùy chỉnh';
                if (anyRand) modeTag += ' • lấy ngẫu nhiên';
            }
            h += `<div style="margin:4px 2px 2px;padding:8px 12px;border-radius:12px;background:#ecfdf5;border:1.5px solid #6ee7b7;color:#065f46;font-weight:800;font-size:15px">✅ Đã chọn ${(LV.qs || []).length} câu: ${parts}${modeTag} <button class="lv-b s" style="padding:3px 12px;font-size:14px;margin-left:6px" onclick="LV.pkBack()">✎ Đổi</button></div>`;
        }
        return h;
    };
    LV.pickHtml = function () {
        LV.pkSyncLegacy();
        const s = LV.pkSel();
        const rows = PK.map(x => {
            const k = x[0], m = LV.pkPartMeta(k), dis = !m.avail, on = m.on, pc = m.pc;
            let cfgHtml = '';
            if (on) {
                const mBtn = (val, label) => `<button type="button" onclick="LV.pkMode('${k}','${val}')" style="padding:5px 12px;border-radius:10px;border:1.5px solid ${pc.mode === val ? '#7c3aed' : '#cbd5e1'};background:${pc.mode === val ? '#7c3aed' : '#fff'};color:${pc.mode === val ? '#fff' : '#334155'};font-weight:800;font-size:13px;cursor:pointer">${label}</button>`;
                if (pc.mode === 'qty') {
                    const curN = pc.auto ? m.avail : Math.max(1, Math.min(m.avail, Math.floor(Number(pc.n)) || m.avail));
                    const ordHtml = curN < m.avail ? `<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;font-size:14px;font-weight:700;color:#334155"><label style="cursor:pointer"><input type="radio" name="lv-ord-${k}" ${pc.ord !== 'rand' ? 'checked' : ''} onchange="LV.pkPartOrd('${k}','first')"> Theo thứ tự (từ câu đầu)</label><label style="cursor:pointer"><input type="radio" name="lv-ord-${k}" ${pc.ord === 'rand' ? 'checked' : ''} onchange="LV.pkPartOrd('${k}','rand')"> Lấy ngẫu nhiên</label></div>` : '';
                    cfgHtml = `<div style="margin-top:10px;padding-top:10px;border-top:1px dashed #cbd5e1">
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">${mBtn('qty', '🔢 Theo số lượng')}${mBtn('pick', '🎯 Tùy chọn từng câu')}</div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                            <input type="number" min="1" max="${m.avail}" value="${curN}" class="lv-i" style="width:92px;padding:6px 10px" onchange="LV.pkPartN('${k}',this.value)">
                            <b style="font-size:15px">/ ${m.avail} câu</b>
                            <button type="button" class="lv-b s" style="padding:5px 12px;font-size:13px" onclick="LV.pkPartAll('${k}')">Tất cả</button>
                        </div>${ordHtml}
                        ${(m.hasGrp && curN < m.avail) ? '<div style="margin-top:6px;font-size:13px;font-weight:700;color:#92400e">ℹ Câu chùm (chung dữ kiện) được giữ nguyên cả nhóm.</div>' : ''}
                    </div>`;
                } else {
                    const selSet = new Set(pc.sel || []);
                    const gridBtns = m.qs.map((q, idx) => {
                        const num = idx + 1, active = selSet.has(num);
                        const tip = E('Câu ' + num + ': ' + pkSnippet(q, 90));
                        const gDot = q.gid ? ' title="' + tip + ' [câu chùm]"' : ' title="' + tip + '"';
                        return `<button type="button" onclick="LV.pkToggle('${k}',${num})"${gDot} style="min-width:36px;height:34px;padding:0 6px;border-radius:9px;border:1.5px solid ${active ? '#7c3aed' : '#cbd5e1'};background:${active ? '#7c3aed' : '#fff'};color:${active ? '#fff' : '#475569'};font-weight:800;font-size:13px;cursor:pointer">${num}${q.gid ? '•' : ''}</button>`;
                    }).join('');
                    const prevHtml = pc.preview ? `<div class="lv-pk-prev-list" style="margin-top:10px;max-height:240px;overflow-y:auto;border:1px solid #e2e8f0;border-radius:10px;background:#fff;padding:6px 8px">${m.qs.map((q, idx) => {
                        const num = idx + 1, active = selSet.has(num), raw = pkSnippet(q, 140);
                        return `<label style="display:flex;align-items:flex-start;gap:8px;padding:6px 4px;border-bottom:1px solid #f1f5f9;cursor:pointer;font-size:13.5px;color:${active ? '#0f172a' : '#64748b'};font-weight:${active ? '700' : '500'}"><input type="checkbox" style="margin-top:3px;width:16px;height:16px" ${active ? 'checked' : ''} onchange="LV.pkToggle('${k}',${num})"><span><b style="color:${active ? '#6d28d9' : '#64748b'}">Câu ${num}:</b> <span class="lv-pk-snip-txt" data-raw="${E(raw)}">${E(raw)}</span>${q.gid ? ' <span style="font-size:11px;color:#92400e">[chùm]</span>' : ''}</span></label>`;
                    }).join('')}</div>` : '';
                    cfgHtml = `<div style="margin-top:10px;padding-top:10px;border-top:1px dashed #cbd5e1">
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">${mBtn('qty', '🔢 Theo số lượng')}${mBtn('pick', '🎯 Tùy chọn từng câu')}</div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
                            <input id="lv-rng-${k}" type="text" value="${E(pc.rangeText || '')}" placeholder="VD: 1-5, 8, 12-15" class="lv-i" style="flex:1;min-width:170px;padding:6px 10px;font-size:14px" onkeydown="if(event.key==='Enter'){event.preventDefault();LV.pkRangeApply('${k}',this.value);}" onchange="LV.pkRangeApply('${k}',this.value)">
                            <button type="button" class="lv-b s" style="padding:6px 12px;font-size:13px" onclick="LV.pkRangeApply('${k}',(document.getElementById('lv-rng-${k}')||{}).value||'')">Áp dụng</button>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
                            <button type="button" class="lv-b s" style="padding:4px 10px;font-size:12.5px" onclick="LV.pkPartAll('${k}')">Chọn hết</button>
                            <button type="button" class="lv-b s" style="padding:4px 10px;font-size:12.5px" onclick="LV.pkPartNone('${k}')">Bỏ hết</button>
                            <button type="button" class="lv-b s" style="padding:4px 10px;font-size:12.5px" onclick="LV.pkPartInvert('${k}')">Đảo chọn</button>
                            <button type="button" class="lv-b s" style="padding:4px 10px;font-size:12.5px;${pc.preview ? 'border-color:#7c3aed;color:#6d28d9;background:#f5f3ff' : ''}" onclick="LV.pkTogglePreview('${k}')">👁 ${pc.preview ? 'Ẩn nội dung câu' : 'Xem nội dung câu'}</button>
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:5px">${gridBtns}</div>${prevHtml}
                        ${m.hasGrp ? '<div style="margin-top:6px;font-size:12.5px;font-weight:700;color:#92400e">ℹ Nút có dấu • là câu chùm (tích/bỏ sẽ tự đồng bộ cả nhóm).</div>' : ''}
                    </div>`;
                }
            }
            const badge = dis ? 'Không có câu' : (on ? (m.selCount + '/' + m.avail + ' câu') : (m.avail + ' câu'));
            return `<div style="padding:12px 14px;margin:10px 0;border:2px solid ${on ? '#7c3aed' : '#e2e8f0'};border-radius:14px;background:${dis ? '#f8fafc' : (on ? '#f5f3ff' : '#fff')};opacity:${dis ? .55 : 1}">
                <label style="display:flex;align-items:center;gap:10px;font-weight:900;cursor:${dis ? 'not-allowed' : 'pointer'}">
                    <input type="checkbox" style="width:22px;height:22px" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''} onchange="LV.pkPart('${k}',this.checked)">
                    <span style="flex:1;font-size:17px">${x[1]} <span style="font-weight:700;color:#475569">– ${x[2]}</span></span>
                    <span class="lv-t" style="background:${dis ? '#e2e8f0' : '#ede9fe'};color:${dis ? '#64748b' : '#6d28d9'}">${badge}</span>
                </label>${cfgHtml}
            </div>`;
        }).join('');
        setTimeout(() => { try { pkRenderPreviewMath($('lv-t')); } catch (e) { } }, 0);
        const totalPartsSummary = PK.filter(x => LV.pkPartMeta(x[0]).selCount > 0).map(x => x[1] + ': ' + LV.pkPartMeta(x[0]).selCount).join(' · ');
        return LV.stepsHtml('pick') + `<div class="lv-c">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                <div><div style="font-weight:900;font-size:19px">📚 Thiết kế câu hỏi buổi chơi</div><div style="color:#475569;font-weight:600;font-size:14.5px">Tích từng phần rồi chọn <b>Theo số lượng</b> hoặc <b>Tùy chọn từng câu</b> (giống chọn trang khi in).</div></div>
                <button type="button" class="lv-b s" style="padding:6px 12px;font-size:13px" onclick="LV.pkReset()">↺ Đặt lại mặc định</button>
            </div>
            ${rows}
            <div style="margin:14px 0;padding:10px 14px;border-radius:12px;background:#f1f5f9;font-weight:900;color:#334155">▶ Sẽ chơi: <span style="color:#6d28d9">${s.n} câu</span>${totalPartsSummary ? ' <span style="font-weight:700;color:#475569">(' + totalPartsSummary + ')</span>' : ''}</div>
            <button class="lv-b g" style="font-size:18px${s.n > 0 ? '' : ';opacity:.5;cursor:not-allowed'}" ${s.n > 0 ? '' : 'disabled'} onclick="LV.pkGo()">▶ TIẾP TỤC — CHỌN CHẾ ĐỘ CHƠI</button>
        </div>`;
    };
    LV.close = function () {
        if (LV.phase !== 'setup' && LV.phase !== 'pick' && LV.phase !== 'done' && !confirm('Đóng sẽ ngắt buổi chơi đang diễn ra. Đóng?')) return;
        clearInterval(LV.tm); (LV.pt || []).forEach(clearTimeout); try { LV.peer && LV.peer.destroy(); } catch (e) { } LV.peer = null; LV.phase = 'setup';
        ['lv-t', 'lv-d', 'lv-qb'].forEach(i => { const d = $(i); if (d) d.remove(); });
    };
    LV.draw = function () {
        const focusBtn = LV.phase === 'run' ? `<button class="lv-b" id="lv-focus-btn" style="background:#ffffff26;font-size:13px;padding:6px 12px" onclick="LV.toggleFocusQ()">${LV.focusQ ? '↩ Hiện cột phải' : '🔍 Mở rộng câu hỏi'}</button>` : '';
        const head = `<div class="lv-hd"><div style="font-size:22px;font-weight:900">🎮 CHƠI TRỰC TIẾP — ${E(LV.topic.subtitle)}</div><div style="display:flex;align-items:center;gap:8px">${focusBtn}<button class="lv-b" style="background:#ffffff33" onclick="LV.close()">✕</button></div></div>`;
        let body = '';
        if (LV.phase === 'pick') {
            body = LV.pickHtml();
        } else if (LV.phase === 'setup') {
            const p = LV.mode === 'pace';
            const sel = LV.tabSel;
            body = LV.stepsHtml('setup') + `<div style="display:flex;gap:10px;flex-wrap:wrap;padding:4px 2px 0"><button class="lv-tab ${sel === 'pace' ? 'on' : ''}" onclick="LV.tab('pace')">Học sinh chủ động</button><button class="lv-tab ${sel === 'sync' ? 'on' : ''}" onclick="LV.tab('sync')">Giáo viên điều khiển</button><button class="lv-tab ${sel === 'team' ? 'on' : ''}" onclick="LV.tab('team')">👥 Chơi theo đội/nhóm</button></div>
            <div class="lv-c"><p style="margin-bottom:10px;font-weight:600;color:#475569;text-align:justify;text-justify:inter-word">${p ? 'Mỗi học sinh làm bài theo tốc độ riêng, nộp bài khi xong hoặc hết giờ. ⚠ Mỗi câu học sinh chỉ được chọn đáp án 1 lần, không được chọn lại.' : (LV.team ? 'Chia lớp thành các đội/nhóm. Giáo viên điều khiển: cả lớp cùng làm từng câu, giáo viên hiện đáp án sau mỗi câu. Mỗi đội có một mã QR riêng, học sinh quét mã QR của đội mình để vào chơi. Đội xếp hạng theo ĐIỂM TRUNG BÌNH của các thành viên. ⚠ Mỗi câu học sinh chỉ được chọn đáp án 1 lần duy nhất, không được đổi.' : 'Cả lớp cùng làm từng câu theo thứ tự; giáo viên hiện đáp án và thống kê sau mỗi câu. ⚠ Mỗi câu học sinh chỉ được chọn đáp án 1 lần duy nhất, không được đổi.')}</p>
            ${p ? `<label style="font-weight:900">⏱ Giới hạn thời gian làm bài (phút):</label><input id="lv-min" type="number" min="1" value="${LV.defMin || Number(LV.topic.timeLimit) || 10}" class="lv-i" style="width:120px;margin:6px 0 12px;display:block">
            <label style="font-weight:900;display:block;margin-bottom:12px"><input id="lv-shuf" type="checkbox" checked> 🔀 Đảo thứ tự câu hỏi (mỗi học sinh một thứ tự khác nhau)</label>`
                    : `<label style="font-weight:900">⏱ Thời gian mỗi câu (giây, 0 = không giới hạn):</label><input id="lv-sec" type="number" min="0" value="60" class="lv-i" style="width:120px;margin:6px 0 12px;display:block">`}
            ${LV.team ? LV.teamCfgHtml() : ''}
            <label style="font-weight:900;display:block;margin:6px 0"><input id="lv-g" type="checkbox" checked> 🛡 Bật chế độ giám sát màn hình (chống gian lận)</label>
            ${(window.GasBridge && GasBridge.isGasEnabled && GasBridge.isGasEnabled()) ? `<label style="font-weight:900;display:block;margin:6px 0;color:#0369a1"><input id="lv-use-gas" type="checkbox"${(GasBridge.getConfig().mode === 'gas' || LV._useGas) ? ' checked' : ''}> 📊 Dùng kênh Google Sheets (Apps Script) — chống rớt phòng khi lớp đông</label>` : ''}
            <div style="margin:0 0 14px 24px;font-weight:600;color:#475569;text-align:justify">${p ? 'Tự động nộp bài sau <input id="lv-gm" type="number" min="0" value="3" class="lv-i" style="width:70px;display:inline-block;padding:4px 8px"> lần rời khỏi màn hình (0 = chỉ cảnh báo).' : 'Ghi nhận và cảnh báo học sinh rời khỏi màn hình.'} Giám sát: chuyển tab/thu nhỏ trình duyệt, sao chép - dán, chuột phải, phím tắt, in/chụp màn hình, thoát toàn màn hình.</div>
            <button class="lv-b g" style="font-size:18px" onclick="LV.go()">▶ VÀO CHƠI</button></div>`;
        } else if (LV.phase === 'lobby' && LV.team) {
            body = LV.lobbyTeamHtml();
        } else if (LV.phase === 'lobby') {
            const url = LV.link();
            body = `<div class="lv-c" style="text-align:center">${LV.chanBadgeHtml()}<div style="font-weight:900;font-size:20px">Học sinh quét mã QR hoặc mở liên kết để vào chơi</div><div style="width:260px;margin:10px auto">${qrSvg(url)}</div>
            <input class="lv-i" readonly value="${E(url)}" onclick="this.select()"><div style="margin-top:6px"><button class="lv-b s" onclick="navigator.clipboard&&navigator.clipboard.writeText('${E(url)}')">📋 Sao chép liên kết</button></div>
            ${location.protocol === 'file:' ? '<p style="color:#dc2626;font-weight:900">⚠ Cần mở app từ địa chỉ web (GitHub Pages) thì học sinh mới vào được.</p>' : ''}</div>
            <div class="lv-c"><div style="font-weight:900;font-size:18px">👥 Học sinh đã vào: <span id="lv-n">0</span></div><div id="lv-ls" style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0"></div><button class="lv-b g" style="font-size:18px" onclick="LV.start()">▶ BẮT ĐẦU</button></div>`;
        } else if (LV.phase === 'run') {
            body = '<div id="lv-run"></div>';
        } else body = '<div id="lv-res"></div>';
        layer('lv-t', head + `<div class="lv-w" ${(LV.phase === 'done' || LV.phase === 'run') ? 'style="max-width:none;width:100%"' : (LV.phase === 'lobby' && LV.team ? 'style="max-width:1300px"' : '')}>${body}</div>`);
        if (LV.phase === 'lobby') LV.upd();
        if (LV.phase === 'run') LV.upd();
        if (LV.phase === 'done') { if (LV.view === 'table') LV.result(); else LV.podium(); }
    };
    LV.go = function () {
        LV.min = Math.max(1, Number(($('lv-min') || {}).value) || 10);
        LV.shuf = $('lv-shuf') ? $('lv-shuf').checked : false;
        LV.sec = Math.max(0, Number(($('lv-sec') || {}).value) || 0);
        LV.guard = { on: !!($('lv-g') && $('lv-g').checked), max: Math.max(0, Number(($('lv-gm') || {}).value) || 0) };
        if (LV.peer) return;
        if (LV.team) {
            const seen = {};
            LV.teams = Array.from({ length: LV.nT }, (_, i) => { let nm = (String(LV.tn[i] || '').trim() || ('Đội ' + (i + 1))).slice(0, 30); if (seen[nm.toLowerCase()]) nm += ' (' + (i + 1) + ')'; seen[nm.toLowerCase()] = 1; return { name: nm }; });
            try { localStorage.setItem('lvTeamCfg', JSON.stringify({ nT: LV.nT, tn: LV.tn })); } catch (e) { }
        }
        LV.audio(); /* mở khóa âm thanh bằng thao tác bấm của giáo viên để chuông kêu được */
        LV.pid = 'hs' + rid(8);
        let gCfg = null; try { gCfg = (window.GasBridge && GasBridge.isGasEnabled && GasBridge.isGasEnabled()) ? GasBridge.getConfig() : null; } catch (e) { }
        const fbPool = (!LV._fbFailed && !(gCfg && gCfg.mode === 'gas') && window.CloudSync && CloudSync.getFbPool) ? CloudSync.getFbPool() : (window.CloudSync && CloudSync.liveCfg && !LV._fbFailed && !(gCfg && gCfg.mode === 'gas') && CloudSync.liveCfg() ? [CloudSync.liveCfg()] : []);
        if (fbPool.length && typeof LV._fbIdx !== 'number') { LV._fbIdx = (window.CloudSync && CloudSync.nextFbIdx) ? CloudSync.nextFbIdx() : 0; LV._fbTried = 0; }
        let fbc = fbPool.length ? fbPool[LV._fbIdx % fbPool.length] : null;
        const forceGas = !!($('lv-use-gas') && $('lv-use-gas').checked);
        const useGas = !!(gCfg && (forceGas || gCfg.mode === 'gas' || LV._useGas || (!fbc && typeof Peer === 'undefined')));
        if (useGas && !LV._fallbackReason) {
            if (forceGas) LV._fallbackReason = 'Theo tùy chọn dùng Google Sheets đã tích';
            else if (gCfg && gCfg.mode === 'gas') LV._fallbackReason = 'Chế độ cấu hình đang đặt Chỉ Apps Script';
            else if (!fbc) LV._fallbackReason = 'Chưa có kho Firebase khả dụng';
        }
        LV.fb = useGas ? null : fbc;
        LV.gas = useGas ? gCfg : null;
        if (!LV.fb && !LV.gas && typeof Peer === 'undefined') { showModal('Chưa tải được thư viện', 'Cần có Internet để dùng Chơi trực tiếp (thư viện PeerJS chưa tải được). Bấm ĐỒNG BỘ (Firebase hoặc Apps Script) để dùng kênh không cần PeerJS.', 'info'); return; }
        const pr = LV.peer = LV.gas ? new GasPeer(LV.pid, LV.gas) : (LV.fb ? new FbPeer(LV.pid, LV.fb) : new Peer(LV.pid, PEER_OPTS));
        const openTo = setTimeout(() => { if (LV.peer === pr && LV.phase === 'setup') try { pr.emit('error', { type: 'timeout' }); } catch (e) { } }, 12000);
        pr.on('open', () => { clearTimeout(openTo); LV.phase = 'lobby'; LV.draw(); });
        pr.on('connection', c => { c.on('data', m => LV.msg(c, m)); c.on('close', () => { all().forEach(s => { if (s.conn === c) { s.on = false; LV.upd(); } }); }); });
        pr.on('disconnected', () => { try { if (!pr.destroyed) pr.reconnect(); } catch (e) { } });
        pr.on('error', e => {
            if (LV.phase === 'setup') {
                try { pr.destroy(); } catch (x) { }
                if (LV.peer === pr) LV.peer = null;
                const _pool = (window.CloudSync && CloudSync.getFbPool) ? CloudSync.getFbPool() : [];
                if (LV.fb && _pool.length > 1 && (LV._fbTried || 0) + 1 < _pool.length) { LV._fbTried = (LV._fbTried || 0) + 1; LV._fbIdx = ((LV._fbIdx || 0) + 1) % _pool.length; LV.go(); return; }
                if (LV.fb && !LV._fbFailed && typeof Peer !== 'undefined') { LV._fbFailed = true; LV.go(); return; }
                if (!LV.gas && gCfg && gCfg.mode !== 'firebase' && gCfg.urls.length > 0 && !LV._useGas) { LV._useGas = true; LV._fallbackReason = 'Firebase lỗi (' + (e && (e.type || e.message) || e) + '), tự chuyển dự phòng sang Google Sheets'; LV.go(); return; }
                showModal('Lỗi kết nối', 'Không tạo được phòng chơi: ' + (e.type || e) + '. Hãy bấm VÀO CHƠI lần nữa.', 'info');
            }
        });
    };
    LV.audio = function () {
        try {
            const ac = LV.ac || (LV.ac = new (window.AudioContext || window.webkitAudioContext)());
            if (ac.state === 'suspended' && ac.resume) ac.resume();
            return ac;
        } catch (e) { return null; }
    };
    LV.bell = function (name) {
        try {
            const ac = LV.audio();
            if (ac) {
                [0, 0.5].forEach(off => {
                    [880, 1760, 2640].forEach((f, i) => {
                        const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + off;
                        o.type = 'sine'; o.frequency.value = f;
                        g.gain.setValueAtTime(.0001, t0);
                        g.gain.exponentialRampToValueAtTime(.35 / (i + 1), t0 + .01);
                        g.gain.exponentialRampToValueAtTime(.0001, t0 + 1.3);
                        o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 1.4);
                    });
                });
            }
        } catch (e) { }
        try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) { }
        try {
            const d = document.createElement('div');
            d.style.cssText = 'position:fixed;top:78px;right:16px;z-index:9600;background:#059669;color:#fff;padding:10px 18px;border-radius:14px;font-weight:900;box-shadow:0 8px 24px #0004;max-width:80%;word-break:break-word';
            d.textContent = '🔔 ' + name + ' vừa vào phòng';
            document.body.appendChild(d);
            setTimeout(() => d.remove(), 3500);
        } catch (e) { }
    };
    LV.msg = function (c, m) {
        if (!m) return;
        if (m.t === 'join') {
            const normLvName = v => String(v || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
            const tv = LV.team && Number.isInteger(m.team) && m.team >= 0 && m.team < LV.teams.length ? m.team : -1;
            let s = LV.st[m.cid];
            if (!s && m.stuUser) {
                s = Object.values(LV.st).find(x => x && x.stuUser && String(x.stuUser) === String(m.stuUser) && (!LV.team || tv < 0 || x.team === tv));
            }
            if (!s && m.name) {
                const targetN = normLvName(m.name);
                if (targetN) {
                    s = Object.values(LV.st).find(x => x && normLvName(x.name) === targetN && (!LV.team || tv < 0 || x.team === tv));
                }
            }
            if (!s) {
                // [MT-120] Cho phép vào phòng Live lúc nào cũng được khi đang chạy (lobby hoặc run)
                if (LV.phase === 'done') { try { c.send({ t: 'late', reason: 'done' }); } catch (e) { } return; }
                if (LV.phase === 'run' && LV.mode === 'pace' && (LV.endAt - Date.now()) <= 1000) {
                    try { c.send({ t: 'late', reason: 'timeout' }); } catch (e) { } return;
                }
                if (LV.team && tv < 0) { try { c.send({ t: 'pick', teams: LV.teams.map(t => t.name), title: LV.topic.subtitle }); } catch (e) { } return; }
                s = LV.st[m.cid] = { cid: m.cid, name: String(m.name || 'Học sinh').slice(0, 40), stuUser: String(m.stuUser || ''), stuCls: String(m.stuCls || ''), isGuest: !!m.isGuest, lateJoin: LV.phase === 'run', team: tv, answers: {}, done: false, sc: 0, ok: 0, wr: 0, bl: LV.qs.length, qrt: {}, okq: {}, tc: 0 };
                LV.bell(s.name + (s.stuCls ? ' (' + s.stuCls + ')' : (s.isGuest ? ' (Khách)' : '')) + (LV.team ? ' (' + LV.teams[tv].name + ')' : '') + (s.lateJoin ? ' — vào giữa trận' : ''));
            } else {
                if (m.stuUser && !s.stuUser) s.stuUser = String(m.stuUser);
                if (m.stuCls && !s.stuCls) s.stuCls = String(m.stuCls);
                if (m.isGuest !== undefined) s.isGuest = !!m.isGuest;
                if (LV.team && tv >= 0 && LV.phase === 'lobby') s.team = tv;
            }
            s.conn = c; s.on = true; send(s, { t: 'hi', mode: LV.mode, title: LV.topic.subtitle, guard: LV.guard, ver: VER, team: LV.team ? s.team : undefined, tname: LV.team ? LV.teams[s.team].name : '' });
            if (LV.phase === 'run') LV.resend(s); else if (LV.phase === 'done') LV.sendRes(s, true);
            LV.upd(); return;
        }
        const s = Object.values(LV.st).find(x => x.conn === c); if (!s || LV.phase !== 'run') return;
        if (m.t === 'ans' && LV.mode === 'pace' && !s.done) { s.answers = m.answers || {}; calc(s); LV.upd(); }
        if (m.t === 'ans1' && LV.mode === 'sync' && !LV.rev && String(m.qid) === String(LV.qs[LV.qi].id)) {
            const q = LV.qs[LV.qi], t = qType(q), old = s.answers[q.id], ua = m.ua || {}; let nu = ua;
            if (t === 'mc') { if (old && old.sel) return; }
            else if (t === 'tf') { const ov = (old && old.values) || [], nv = (ua.values || []).slice(); for (let j = 0; j < 4; j++) if (ov[j] === true || ov[j] === false) nv[j] = ov[j]; nu = { values: nv }; }
            else if (old && old.locked) return;
            s.answers[q.id] = nu; (s.qrt = s.qrt || {})[q.id] = Date.now() - LV.qStart; LV.upd();
        }
        if (m.t === 'vio') { s.vio = (s.vio || 0) + 1; (s.vlog = s.vlog || []).push({ k: String(m.k).slice(0, 60), at: Date.now() - LV.t0 }); LV.upd(); }
        if (m.t === 'vback') { const l = (s.vlog || []).slice(-1)[0]; if (l) l.sec = Number(m.sec) || 0; LV.upd(); }
        if (m.t === 'submit' && LV.mode === 'pace' && !s.done) { s.answers = m.answers || {}; s.done = true; s.at = Date.now() - LV.t0; calc(s); LV.sendRes(s); LV.upd(); if (all().every(x => x.done)) LV.finish(); }
    };
    LV.resend = function (s) {
        if (LV.mode === 'pace') { if (s.done) LV.sendRes(s); else send(s, { t: 'start', mode: 'pace', qs: LV.qs.map(pub), shuf: LV.shuf, remain: LV.endAt - Date.now(), answers: s.answers, guard: LV.guard, vio: s.vio || 0 }); }
        else { const q = LV.qs[LV.qi]; send(s, { t: 'q', q: pub(q), i: LV.qi, n: LV.qs.length, remain: LV.qEnd ? LV.qEnd - Date.now() : 0, guard: LV.guard, vio: s.vio || 0, a: s.answers[q.id] || null }); if (LV.rev) LV.sendRev(s); }
    };
    LV.keysFor = function (s) {
        const keys = {}; LV.qs.forEach(q => { const g = grade(q, s.answers[q.id]); keys[q.id] = Object.assign(keyOf(q), { ok: g.ok, a: g.a }); });
        return keys;
    };
    LV.sendRes = function (s, fin) {
        const m = { t: 'end', sc: s.sc, ok: s.ok, wr: s.wr, bl: s.bl, keys: LV.keysFor(s), answers: s.answers };
        if (LV.mode === 'sync') m.qs = LV.qs.map(pub);
        if (fin) { if (LV.team) Object.assign(m, LV.tinfo(s)); else { m.rk = rankOf(s); m.nn = all().length; } }
        send(s, m);
    };
    /* [CODE54] ĐẾM NGƯỢC 3-2-1 KÈM ÂM THANH (dùng chung cho màn hình giáo viên & học sinh) */
    window.lvCountdown = function (n, done) {
        const old = document.getElementById('lv-cd'); if (old) { try { old._stop(); } catch (e) { } }
        const ov = document.createElement('div'); ov.id = 'lv-cd';
        ov.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,#7c3aed 0%,#4c1d95 60%,#1e1b4b 100%);color:#fff;font-family:Roboto,Arial,sans-serif;text-align:center;user-select:none';
        ov.innerHTML = '<div style="font-size:clamp(18px,3.2vw,30px);font-weight:900;letter-spacing:2px;opacity:.9;margin-bottom:10px">CHUẨN BỊ — BÀI LÀM BẮT ĐẦU SAU</div><div id="lv-cd-n" style="font-size:clamp(150px,34vw,360px);font-weight:900;line-height:1;text-shadow:0 10px 40px #0008"></div><div id="lv-cd-bar" style="width:min(70vw,520px);height:12px;border-radius:99px;background:#ffffff33;margin-top:26px;overflow:hidden"><i style="display:block;height:100%;width:100%;background:#fde047;border-radius:99px;transition:width 1s linear"></i></div>';
        document.body.appendChild(ov);
        const tone = (f, d, v, type) => {
            try {
                const ac = LV.audio(); if (!ac) return;
                const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime;
                o.type = type || 'sine'; o.frequency.value = f;
                g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(v || .4, t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
                o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + d + .05);
            } catch (e) { }
        };
        let k = n, fin = false, tm = null;
        const num = ov.querySelector('#lv-cd-n'), bar = ov.querySelector('#lv-cd-bar i');
        const stop = () => { fin = true; clearTimeout(tm); ov.remove(); };
        ov._stop = stop;
        const tick = () => {
            if (fin) return;
            if (k <= 0) {
                tone(1318, .5, .5, 'triangle'); tone(1760, .6, .35, 'sine');
                num.textContent = 'BẮT ĐẦU!'; num.style.fontSize = 'clamp(60px,14vw,150px)';
                tm = setTimeout(() => { stop(); try { done && done(); } catch (e) { console.error(e); } }, 450);
                return;
            }
            num.textContent = k; num.style.transform = 'scale(1.18)'; num.style.transition = 'none';
            requestAnimationFrame(() => requestAnimationFrame(() => { num.style.transition = 'transform .6s ease-out'; num.style.transform = 'scale(1)'; }));
            bar.style.transition = 'none'; bar.style.width = (k / n * 100) + '%';
            requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width 1s linear'; bar.style.width = ((k - 1) / n * 100) + '%'; }));
            tone(880, .22, .45, 'square');
            k--; tm = setTimeout(tick, 1000);
        };
        tick();
    };
    LV.start = function () {
        if (LV.cding) return;
        if (!all().length) { showModal('Chưa có học sinh', 'Hãy đợi ít nhất một học sinh vào phòng.', 'info'); return; }
        if (LV.team) { const em = LV.teams.filter((t, i) => !all().some(x => x.team === i)); if (em.length && !confirm('Chưa có học sinh ở: ' + em.map(t => t.name).join(', ') + '.\nVẫn bắt đầu?')) return; }
        LV.cding = true; LV.audio();
        bcast({ t: 'cd', n: 3 });
        window.lvCountdown(3, () => { LV.cding = false; LV.begin(); });
    };
    LV.begin = function () {
        LV.phase = 'run'; LV.t0 = Date.now(); LV.qi = 0;
        if (LV.mode === 'pace') {
            LV.endAt = LV.t0 + LV.min * 60000;
            bcast({ t: 'start', mode: 'pace', qs: LV.qs.map(pub), shuf: LV.shuf, remain: LV.min * 60000, answers: {}, guard: LV.guard });
            LV.tm = setInterval(() => { if (Date.now() >= LV.endAt) LV.finish(); else LV.upd(); }, 1000);
        } else LV.showQ();
        LV.draw();
    };
    LV.showQ = function () {
        LV.rev = false; LV.qStart = Date.now(); LV.qEnd = LV.sec ? Date.now() + LV.sec * 1000 : 0; clearInterval(LV.tm);
        bcast({ t: 'q', q: pub(LV.qs[LV.qi]), i: LV.qi, n: LV.qs.length, remain: LV.sec * 1000, guard: LV.guard });
        LV.tm = setInterval(() => { if (LV.qEnd && Date.now() >= LV.qEnd + 1200 && !LV.rev) LV.reveal(); else LV.upd(); }, 1000);
        if (LV.phase === 'run') LV.upd();
    };
    LV.sendRev = function (s) {
        const q = LV.qs[LV.qi], g = grade(q, s.answers[q.id]); LV.upTc(s); calc(s);
        send(s, Object.assign(LV.team ? LV.tinfo(s) : {}, { t: 'rev', qid: q.id, key: Object.assign(keyOf(q), { sol: '', tfSol: [] }), ok: g.ok, e: Math.round(g.e * 1000) / 1000, sc: s.sc, rk: LV.team ? 0 : rankOf(s), nn: all().length }));
    };
    LV.reveal = function () { if (LV.rev) return; LV.rev = true; clearInterval(LV.tm); all().forEach(s => { LV.upTc(s); calc(s); }); all().forEach(s => LV.sendRev(s)); LV.upd(); };
    LV.next = function () { if (LV.qi < LV.qs.length - 1) { LV.qi++; LV.showQ(); } else LV.finish(); };
    LV.saveLiveResults = function () {
        if (LV._resultsSynced || !LV.topic || !LV.topic.id) return;
        LV._resultsSynced = true;
        try {
            var tid = String(LV.topic.id);
            var cur = {};
            try { cur = JSON.parse(localStorage.getItem('matrix_student_results_v1') || '{}') || {}; } catch (e) { cur = {}; }
            if (!Array.isArray(cur[tid])) cur[tid] = [];
            var accList = (window.HSAuth && typeof window.HSAuth.list === 'function') ? window.HSAuth.list() : [];
            var clsList = [];
            try { clsList = JSON.parse(localStorage.getItem('matrix_classes_v1') || '[]') || []; } catch (eCls) { clsList = []; }
            if (!Array.isArray(clsList)) clsList = [];
            var normNm = function (s) {
                return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            };
            all().forEach(function (s) {
                if (!s) return;
                var isGuestRec = !!s.isGuest;
                var nKey = normNm(s.name);
                var stuCls = isGuestRec ? 'Khách' : String(s.stuCls || '');
                var stuUser = isGuestRec ? '' : String(s.stuUser || '');
                var clsIds = [];
                // [MT-120] Khách vẫn được lưu kết quả đề nhưng TUYỆT ĐỐI không tự dò tên vào lớp chính thức
                if (!isGuestRec) {
                    if (!stuCls || !stuUser) {
                        var matched = accList.filter(function (a) { return a && normNm(a.name) === nKey; });
                        if (!stuCls && matched.length === 1) stuCls = String(matched[0].cls || '');
                        if (!stuUser && matched.length === 1) stuUser = String(matched[0].u || '');
                    }
                    if (stuCls && clsList.length) {
                        clsList.forEach(function (c) {
                            if (c && String(c.name || '').trim() === stuCls.trim()) clsIds.push(c.id);
                        });
                    }
                    if (!stuCls && clsList.length) {
                        var clsHits = [];
                        clsList.forEach(function (c) {
                            if (c && Array.isArray(c.students) && c.students.some(function (st) { return st && normNm(st.name) === nKey; })) {
                                clsHits.push(c);
                            }
                        });
                        if (clsHits.length === 1) {
                            stuCls = String(clsHits[0].name || '');
                            clsIds = [clsHits[0].id];
                        }
                    }
                }
                var lvClipStr = function (val, lim) {
                    var str = String(val == null ? '' : val);
                    return str.length > lim ? str.replace(/@@[A-Z]+_[^@]*@@/g, ' ') : str;
                };
                var lvBuildDetail = function (stu) {
                    try {
                        var qsClone = JSON.parse(JSON.stringify(LV.qs || [])).map(function (q) {
                            if (q && typeof q === 'object') { delete q.solution; delete q.tfSol; }
                            return q;
                        });
                        var clipAll = function (lim) {
                            qsClone.forEach(function (q) {
                                if (!q) return;
                                if (typeof q.text === 'string') q.text = lvClipStr(q.text, lim);
                                if (typeof q.ginfo === 'string') q.ginfo = lvClipStr(q.ginfo, lim);
                                (q.options || []).forEach(function (o) {
                                    if (o && typeof o.text === 'string') o.text = lvClipStr(o.text, lim);
                                });
                            });
                        };
                        clipAll(60000);
                        var ansMap = {};
                        var rawAns = (stu && stu.answers) || {};
                        qsClone.forEach(function (q) {
                            if (!q || q.id == null) return;
                            var ua = rawAns[q.id];
                            if (!ua) return;
                            var g = grade(q, ua);
                            if (!g || !g.a) return;
                            var t = qType(q);
                            if (t === 'tf') {
                                ansMap[q.id] = { type: 'tf', values: Array.isArray(ua.values) ? ua.values.slice(0, 4) : [], isCorrect: !!g.ok };
                            } else if (t === 'sa') {
                                ansMap[q.id] = { type: 'sa', value: String(ua.value == null ? '' : ua.value), isCorrect: !!g.ok };
                            } else {
                                ansMap[q.id] = { type: 'mc', selectedLetter: ua.sel, isCorrect: !!g.ok };
                            }
                        });
                        var d = { v: 2, qs: qsClone, ans: ansMap };
                        if (JSON.stringify(d).length > 600000) {
                            clipAll(0);
                            d = { v: 2, qs: qsClone, ans: ansMap };
                        }
                        return d;
                    } catch (eDet) { return null; }
                };
                var rid = 'live_' + String(LV.pid || 'session') + '_' + String(s.cid || Math.random().toString(36).slice(2, 6));
                var rec = {
                    id: rid,
                    mode: 'live',
                    isGuest: isGuestRec ? true : undefined,
                    lateJoin: s.lateJoin ? true : undefined,
                    studentName: String(s.name || 'Học sinh'),
                    studentClass: stuCls,
                    studentUser: stuUser,
                    classIds: (!isGuestRec && clsIds.length) ? clsIds : undefined,
                    scorePercent: LV.qs.length ? Math.round(((s.ok || 0) / LV.qs.length) * 100) : 0,
                    score10: Math.round(Number(s.sc || 0) * 100) / 100,
                    firstTryCorrect: Number(s.ok || 0),
                    totalQuestions: Number(LV.qs.length || 0),
                    submittedAt: new Date().toLocaleString('vi-VN'),
                    submittedTs: Date.now(),
                    detail: lvBuildDetail(s)
                };
                if (!cur[tid].some(function (x) { return x && x.id === rid; })) {
                    cur[tid].unshift(rec);
                }
                try {
                    if (window.GasBridge && typeof GasBridge.submitResult === 'function') {
                        GasBridge.submitResult(tid, rec, LV.topic.subtitle || '', { maxJitterMs: 1200 });
                    }
                } catch (e2) {}
            });
            (function saveResultsWithQuotaGuard(mapObj) {
                var allRecs = [];
                Object.keys(mapObj).forEach(function (k) {
                    (Array.isArray(mapObj[k]) ? mapObj[k] : []).forEach(function (r) { if (r) allRecs.push(r); });
                });
                allRecs.sort(function (a, b) { return (a.submittedTs || 0) - (b.submittedTs || 0); });
                var stripped = [];
                for (;;) {
                    try {
                        var out = {};
                        Object.keys(mapObj).forEach(function (k) {
                            out[k] = (Array.isArray(mapObj[k]) ? mapObj[k] : []).map(function (r) {
                                return stripped.indexOf(r) >= 0 ? Object.assign({}, r, { detail: null }) : r;
                            });
                        });
                        localStorage.setItem('matrix_student_results_v1', JSON.stringify(out));
                        return;
                    } catch (e3) {
                        var oldest = allRecs.find(function (r) { return r && r.detail && stripped.indexOf(r) < 0; });
                        if (!oldest) return;
                        stripped.push(oldest);
                    }
                }
            })(cur);
            try { if (typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e4) {}
        } catch (e) {}
    };
    LV.finish = function () {
        if (LV.phase === 'done') return; clearInterval(LV.tm);
        all().forEach(s => { if (!s.done) { s.done = true; s.at = Date.now() - LV.t0; } calc(s); });
        all().forEach(s => LV.sendRes(s, true));
        LV.saveLiveResults();
        LV.phase = 'done'; LV.view = 'podium'; LV.desc = true; LV.draw();
    };

    /* ======================= [CODE51] CHƠI THEO ĐỘI/NHÓM ======================= */
    LV.tstat = () => LV.teams.map((t, i) => {
        const m = all().filter(x => x.team === i), n = m.length;
        const avg = n ? Math.round(m.reduce((a, x) => a + x.sc, 0) / n * 100) / 100 : 0;
        return { i, name: t.name, n, avg, m, tm: n ? m.reduce((a, x) => a + tkey(x), 0) / n : Infinity };
    });
    /* Điểm trung bình thành viên: cao → thấp; bằng điểm: thời gian trả lời đúng trung bình ngắn hơn xếp trước; đội chưa có thành viên xếp cuối */
    LV.tcmp = (a, b) => ((b.n > 0) - (a.n > 0)) || (b.avg - a.avg) || (a.tm === b.tm ? 0 : a.tm < b.tm ? -1 : 1);
    LV.trank = () => LV.tstat().sort((a, b) => LV.tcmp(a, b) || a.i - b.i);
    LV.trkOf = i => { const st = LV.tstat(), me = st.find(x => x.i === i); return me ? 1 + st.filter(x => LV.tcmp(x, me) < 0).length : 0; };
    LV.tinfo = s => { const me = LV.tstat().find(x => x.i === s.team) || { name: '', avg: 0 }; return { tn: me.name, tavg: me.avg, trk: LV.trkOf(s.team), tnn: LV.teams.length }; };
    LV.namesHtml = () => Array.from({ length: LV.nT }, (_, i) => `<div style="display:flex;align-items:center;gap:8px"><span style="width:14px;height:34px;border-radius:6px;flex-shrink:0;background:${TC[i % TC.length]}"></span><input class="lv-i" maxlength="30" value="${E(LV.tn[i] || '')}" placeholder="Đội ${i + 1}" oninput="LV.tn[${i}]=this.value"></div>`).join('');
    LV.teamCfgHtml = () => `<div style="margin:6px 0 14px;padding:12px;border-radius:14px;background:#faf5ff;border:2px solid #e9d5ff"><label style="font-weight:900">👥 Số đội/nhóm (2 – 12):</label><div style="display:flex;align-items:center;gap:8px;margin:6px 0 10px"><button type="button" class="lv-b s" onclick="LV.setNT(LV.nT-1)">−</button><input id="lv-nt" type="number" min="2" max="12" value="${LV.nT}" class="lv-i" style="width:90px;text-align:center" onchange="LV.setNT(this.value)"><button type="button" class="lv-b s" onclick="LV.setNT(LV.nT+1)">+</button></div><div style="font-weight:900;margin-bottom:6px">✏ Đặt tên đội/nhóm <span style="font-weight:600;color:#64748b">(để trống = “Đội 1”, “Đội 2”…)</span>:</div><div id="lv-tnames" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">${LV.namesHtml()}</div></div>`;
    LV.setNT = v => { LV.nT = Math.max(2, Math.min(12, parseInt(v) || 4)); const i = $('lv-nt'); if (i) i.value = LV.nT; const d = $('lv-tnames'); if (d) d.innerHTML = LV.namesHtml(); };
    LV.chanBadgeHtml = () => {
        const lbl = LV.gas ? '📊 Kênh Live: Google Sheets (Dự phòng)' : (LV.fb ? '⚡ Kênh Live: Firebase (Tức thì)' : '⚡ Kênh Live: PeerJS (Tức thì)');
        const bg = LV.gas ? '#e0f2fe;color:#0369a1;border:1.5px solid #7dd3fc' : '#ecfdf5;color:#047857;border:1.5px solid #6ee7b7';
        const note = (LV.gas && LV._fallbackReason) ? `<div style="font-size:12px;font-weight:700;color:#0369a1;margin:-4px 0 8px">(${E(LV._fallbackReason)})</div>` : '';
        return `<div style="display:inline-block;margin-bottom:8px;padding:4px 12px;border-radius:999px;font-size:13px;font-weight:900;background:${bg}">${lbl}</div>${note}`;
    };
    const gasLiveParam = () => {
        if (!LV.gas) return '';
        try { return '&tr=gas&gu=' + encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify({ urls: LV.gas.urls || [], key: LV.gas.key || '' }))))); } catch (e) { return '&tr=gas'; }
    };
    const fbLiveParam = () => '&tr=fb&cl=' + encodeURIComponent(CloudSync.tokenFor ? CloudSync.tokenFor(LV.fb) : CloudSync.liveToken());
    LV.link = () => location.origin + location.pathname + '?live=' + LV.pid + (LV.fb ? fbLiveParam() : gasLiveParam()) + '&v=' + VER;
    LV.url = i => location.origin + location.pathname + '?live=' + LV.pid + (LV.fb ? fbLiveParam() : gasLiveParam()) + '&team=' + i + '&tn=' + encodeURIComponent(LV.teams[i].name) + '&v=' + VER;
    LV.lobbyTeamHtml = () => {
        const cards = LV.teams.map((t, i) => { const c = TC[i % TC.length]; return `<div class="lv-tq" style="border-color:${c}"><h4 style="background:${c}">👥 ${E(t.name)}</h4><div class="lv-qb" onclick="LV.qrBig(${i})" title="Bấm để phóng to">${qrScal(LV.url(i))}</div><div style="padding:0 8px 10px"><button class="lv-b" style="background:${c};width:100%;margin-bottom:6px" onclick="LV.qrBig(${i})">🔍 PHÓNG TO MÃ QR</button><div style="font-weight:900">Đã vào: <span id="lv-tn${i}">0</span> học sinh</div><div id="lv-tl${i}" class="lv-mem"></div><button class="lv-b s" style="padding:4px 10px;margin-top:6px;font-size:13px" onclick="LV.cp(${i})">📋 Sao chép liên kết</button></div></div>`; }).join('');
        return `<div class="lv-c" style="text-align:center">${LV.chanBadgeHtml()}<div style="font-weight:900;font-size:22px">Học sinh quét mã QR của ĐỘI MÌNH để vào chơi</div><div style="font-weight:600;color:#475569;margin-top:2px">Bấm vào mã QR (hoặc nút “Phóng to”) để chiếu lên màn hình lớn cho cả lớp quét.</div>${location.protocol === 'file:' ? '<p style="color:#dc2626;font-weight:900">⚠ Cần mở app từ địa chỉ web (GitHub Pages) thì học sinh mới vào được.</p>' : ''}<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-top:12px;align-items:start">${cards}</div></div>
        <div class="lv-c" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><div style="font-weight:900;font-size:18px">👥 Tổng số học sinh đã vào: <span id="lv-n">0</span></div><button class="lv-b g" style="font-size:18px" onclick="LV.start()">▶ BẮT ĐẦU</button></div>`;
    };
    LV.flash = t => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:9700;background:#059669;color:#fff;padding:10px 18px;border-radius:14px;font-weight:900;box-shadow:0 8px 24px #0004'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); };
    LV.cp = i => { const u = LV.url(i); try { navigator.clipboard.writeText(u).then(() => LV.flash('✅ Đã sao chép liên kết ' + LV.teams[i].name)); } catch (e) { prompt('Sao chép liên kết:', u); } };
    /* Phóng to mã QR của một đội (chiếu lên màn hình lớn); ◀ ▶ chuyển đội, Esc / bấm nền để đóng */
    LV.qrBig = function (i) {
        const n = LV.teams.length; i = (i + n) % n; const c = TC[i % TC.length], old = $('lv-qb'); if (old) old.remove();
        const d = document.createElement('div'); d.id = 'lv-qb'; d.setAttribute('data-i', i);
        d.style.cssText = 'position:fixed;inset:0;z-index:9400;background:rgba(15,23,42,.94);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px;gap:12px;cursor:zoom-out';
        d.onclick = () => d.remove();
        d.innerHTML = `<div style="color:#fff;font-weight:900;font-size:clamp(24px,4.5vw,48px);text-align:center;word-break:break-word"><span style="display:inline-block;width:.6em;height:.6em;border-radius:50%;background:${c};margin-right:.3em"></span>${E(LV.teams[i].name)}</div><div style="background:#fff;padding:14px;border-radius:22px;border:10px solid ${c};width:min(92vw,calc(100vh - 230px),820px);cursor:default" onclick="event.stopPropagation()">${qrScal(LV.url(i))}</div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center" onclick="event.stopPropagation()"><button class="lv-b s" onclick="LV.qrBig(${i - 1})">◀ Đội trước</button><button class="lv-b r" onclick="document.getElementById('lv-qb').remove()">✕ ĐÓNG</button><button class="lv-b s" onclick="LV.qrBig(${i + 1})">Đội sau ▶</button></div>`;
        document.body.appendChild(d);
    };
    document.addEventListener('keydown', e => {
        const d = $('lv-qb'); if (!d) return; const i = Number(d.getAttribute('data-i')) || 0;
        if (e.key === 'Escape') d.remove(); else if (e.key === 'ArrowRight') LV.qrBig(i + 1); else if (e.key === 'ArrowLeft') LV.qrBig(i - 1);
    });
    const teamRankHtml = () => {
        const r = LV.trank(), q = LV.qs[LV.qi], med = ['🥇', '🥈', '🥉'];
        const rows = r.map(t => {
            const rk = t.n ? LV.trkOf(t.i) : '—', c = TC[t.i % TC.length];
            const ansd = !LV.rev && q ? t.m.filter(x => hasAns(x.answers[q.id])).length : null;
            const mem = t.m.slice().sort((a, b) => b.sc - a.sc).map(x => `${E(x.name)} <b>${fm(x.sc)}</b>`).join(' • ');
            return `<div style="padding:8px 12px;border-radius:12px;background:${c}1f;border-left:8px solid ${c};margin:6px 0"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:900;font-size:18px"><span>${t.n && rk <= 3 ? med[rk - 1] : ''} Hạng ${rk} — ${E(t.name)} <small style="font-weight:700;color:#475569">(${t.n} học sinh${ansd !== null ? ' • ✍ ' + ansd + '/' + t.n : ''})</small></span><span style="font-size:24px">${t.n ? fm(t.avg) : '—'}</span></div><div style="height:8px;border-radius:6px;background:#e2e8f0;margin:6px 0"><div style="height:8px;border-radius:6px;background:${c};width:${Math.min(100, t.avg * 10)}%"></div></div><div style="font-size:13px;color:#475569">${mem || '<i>Chưa có thành viên</i>'}</div></div>`;
        }).join('');
        return `<div class="lv-c"><b style="color:#7c3aed;font-size:19px">🏆 Thứ tự các đội/nhóm</b> <small style="color:#475569">(điểm trung bình của các thành viên, cao → thấp; bằng điểm: trả lời đúng nhanh hơn xếp trước)</small>${rows}</div>`;
    };
    const teamTable = () => `<div style="margin-bottom:12px"><b style="font-size:20px;color:#7c3aed">👥 XẾP HẠNG ĐỘI/NHÓM <small style="font-weight:600;color:#475569">(điểm trung bình các thành viên, cao → thấp)</small></b><div style="overflow-x:auto;margin-top:6px"><table class="lv-tb"><tr><th>Hạng</th><th>Đội/nhóm</th><th>Số học sinh</th><th>Điểm TB</th><th>Thành viên (điểm)</th></tr>${LV.trank().map(t => `<tr><td><b>${t.n ? LV.trkOf(t.i) : '—'}</b></td><td><b style="color:${TC[t.i % TC.length]}">${E(t.name)}</b></td><td>${t.n}</td><td><b>${t.n ? fm(t.avg) : '—'}</b></td><td style="text-align:left;white-space:normal">${t.m.slice().sort((a, b) => b.sc - a.sc).map(x => E(x.name) + ' (' + fm(x.sc) + ')').join(', ') || '—'}</td></tr>`).join('')}</table></div></div>`;
    const rank = () => all().sort((a, b) => b.sc - a.sc || (a.at || 0) - (b.at || 0));
    const rankHtml = () => {
        const r = all().slice().sort((a, b) => b.sc - a.sc || tkey(a) - tkey(b)), n = r.length, rk = rankOf;
        const top = r.slice(0, 3), bot = r.slice(3).slice(-3).reverse(), med = ['🥇', '🥈', '🥉'];
        const li = (arr, c, m) => arr.map(s => `<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:10px;background:${c};margin:4px 0;font-weight:800"><span>${m ? med[rk(s) - 1] || '' : ''} Hạng ${rk(s)} — ${E(s.name)}</span><span>${fm(s.sc)} <small style="font-weight:600;color:#475569">⏱ ${(tkey(s) / 1000).toFixed(1)}s</small></span></div>`).join('') || '<i>—</i>';
        return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px"><div class="lv-c"><b style="color:#059669">🏆 3 học sinh cao nhất (${n} học sinh)</b> <small style="color:#475569">(bằng điểm: chọn đúng nhanh hơn xếp trước)</small>${li(top, '#d1fae5', true)}</div><div class="lv-c"><b style="color:#dc2626">⚠ 3 học sinh thấp nhất</b>${li(bot, '#fee2e2', false)}</div></div>`;
    };
    const vioHtml = () => {
        if (!LV.guard || !LV.guard.on) return '';
        const v = all().filter(s => s.vio).sort((a, b) => b.vio - a.vio);
        return `<div class="lv-c"><b style="color:#b45309">🛡 Giám sát màn hình: ${v.length} học sinh vi phạm</b>${v.map(s => `<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 10px;margin:4px 0;border-radius:10px;background:#fef3c7;font-weight:700"><span>${E(s.name)}</span><span>⚠ ${s.vio} lần — ${E((s.vlog.slice(-1)[0] || {}).k || '')}</span></div>`).join('') || '<div style="color:#64748b;margin-top:4px">Chưa phát hiện vi phạm.</div>'}</div>`;
    };
    LV._updTm = 0;
    LV._updAt = 0;
    LV.upd = function (force) {
        if (!force) {
            const now = Date.now(), gap = now - (LV._updAt || 0);
            if (gap < 200) {
                if (!LV._updTm) LV._updTm = setTimeout(() => { LV._updTm = 0; LV._updAt = Date.now(); LV._updRun(); }, 200 - gap);
                return;
            }
        }
        if (LV._updTm) { clearTimeout(LV._updTm); LV._updTm = 0; }
        LV._updAt = Date.now();
        return LV._updRun();
    };
    LV._updRun = function () {
        const n = all().length;
        if (LV.fb && n >= 85 && typeof document !== 'undefined') {
            let w = $('lv-fb-warn');
            if (!w && $('lv-run')) {
                w = document.createElement('div'); w.id = 'lv-fb-warn';
                w.style.cssText = 'background:#fef3c7;color:#92400e;border:1px solid #f59e0b;padding:8px 12px;border-radius:10px;font-weight:700;margin-bottom:8px;font-size:.9rem';
                $('lv-run').prepend ? $('lv-run').prepend(w) : $('lv-run').appendChild(w);
            }
            if (w) w.textContent = '⚠️ Phòng đang có ' + n + '/100 kết nối Firebase (gần ngưỡng miễn phí).';
        }
        if (LV.phase === 'lobby') {
            if ($('lv-n')) $('lv-n').textContent = n;
            if (LV.team) LV.teams.forEach((t, i) => {
                const m = all().filter(x => x.team === i), c = TC[i % TC.length];
                if ($('lv-tn' + i)) $('lv-tn' + i).textContent = m.length;
                if ($('lv-tl' + i)) $('lv-tl' + i).innerHTML = m.map(x => `<span style="background:${x.on ? c + '26' : '#fee2e2'};color:#0f172a">${E(x.name)}</span>`).join('');
            });
            if ($('lv-ls')) $('lv-ls').innerHTML = all().map(s => `<span class="lv-t" style="background:${s.on ? '#d1fae5' : '#fee2e2'}">${E(s.name)}</span>`).join('');
            return;
        }
        const d = $('lv-run'); if (!d || LV.phase !== 'run') return;
        const focusCls = LV.focusQ ? ' focus-question' : '';
        if (LV.mode === 'pace') {
            const rem = Math.max(0, LV.endAt - Date.now()), r = rank(), top = r.slice(0, 5), bot = r.slice(5).slice(-5).reverse();
            const li = (arr, c) => arr.map((s, i) => `<div style="display:flex;justify-content:space-between;padding:6px 10px;border-radius:10px;background:${c};margin:4px 0;font-weight:800"><span>${E(s.name)}</span><span>${fm(s.sc)}</span></div>`).join('') || '<i>—</i>';
            d.innerHTML = `<div class="lv-3col${focusCls}">
                <aside class="lv-col-ctrl">
                    <div class="lv-c">
                        <div class="lv-stat-mini"><span class="lbl">⏳ Còn lại</span><span class="val">${Math.floor(rem / 60000)}:${String(Math.floor(rem / 1000) % 60).padStart(2, '0')}</span></div>
                        <div class="lv-stat-mini"><span class="lbl">📨 Đã nộp</span><span class="val">${all().filter(s => s.done).length}/${n}</span></div>
                        <button class="lv-b r" style="width:100%;margin-top:6px" onclick="LV.finish()">KẾT THÚC SỚM</button>
                    </div>
                    ${vioHtml()}
                </aside>
                <main class="lv-col-stage"><div class="lv-c"><b style="color:#059669;font-size:18px">🏆 5 học sinh điểm cao nhất</b>${li(top, '#d1fae5')}</div></main>
                <aside class="lv-col-stat"><div class="lv-c"><b style="color:#dc2626;font-size:16px">⚠ 5 học sinh cần chú ý</b>${li(bot, '#fee2e2')}</div></aside>
            </div>`;
        } else {
            const q = LV.qs[LV.qi], g = all().map(s => grade(q, s.answers[q.id])), ans = g.filter(x => x.a).length, okc = g.filter(x => x.ok).length;
            const rem = LV.qEnd ? Math.max(0, Math.ceil((LV.qEnd - Date.now()) / 1000)) : '∞';
            const pct = n ? Math.round(ans / n * 100) : 0;
            let stat = `<div class="lv-c"><div style="font-weight:900;font-size:14px;color:#1e3a8a;margin-bottom:6px">📊 Tiến độ trả lời</div><div style="height:8px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-bottom:4px"><div style="width:${pct}%;height:100%;background:linear-gradient(90deg,#2563eb,#059669)"></div></div><div style="font-size:12px;font-weight:700;color:#475569">${ans}/${n} học sinh (${pct}%)</div>`;
            if (LV.rev) {
                stat += `<div style="margin-top:10px;padding-top:8px;border-top:1px dashed #cbd5e1"><b style="font-size:14px;color:#059669">✅ Đúng: ${okc}/${n} (${n ? Math.round(okc / n * 100) : 0}%)</b>`;
                if (qType(q) === 'mc') stat += (q.options || []).map(o => { const c = all().filter(s => (s.answers[q.id] || {}).sel === o.letter).length; return `<div style="display:flex;align-items:center;gap:6px;margin:4px 0"><b style="width:18px">${o.letter}</b><div style="flex:1;background:#e2e8f0;border-radius:6px"><div style="width:${n ? c / n * 100 : 0}%;background:${o.letter === q.correct ? '#059669' : '#dc2626'};border-radius:6px;color:#fff;padding:1px 6px;min-width:20px;font-size:12px">${c}</div></div></div>`; }).join('');
                stat += '</div>';
            }
            stat += '</div>';
            d.innerHTML = `<div class="lv-3col${focusCls}">
                <aside class="lv-col-ctrl">
                    <div class="lv-c">
                        <div class="lv-stat-mini"><span class="lbl">⏱ Còn lại</span><span class="val">${rem}</span></div>
                        <div class="lv-stat-mini"><span class="lbl">📌 Câu</span><span class="val">${LV.qi + 1}/${LV.qs.length}</span></div>
                        <div class="lv-stat-mini"><span class="lbl">✍ Trả lời</span><span class="val">${ans}/${n}</span></div>
                        <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
                            ${LV.rev ? `<button class="lv-b g" style="width:100%" onclick="LV.next()">${LV.qi < LV.qs.length - 1 ? 'CÂU TIẾP ▶' : '🏁 KẾT QUẢ'}</button>` : '<button class="lv-b" style="width:100%" onclick="LV.reveal()">👁 HIỆN ĐÁP ÁN</button>'}
                            <button class="lv-b s" style="width:100%" onclick="LV.finish()">🏁 Kết thúc</button>
                        </div>
                    </div>
                    ${vioHtml()}
                </aside>
                <main class="lv-col-stage"><div class="lv-pane" style="margin-top:0"><div class="qc-live">${partHd(qType(q))}${card(q, null, LV.rev ? keyOf(q) : null, null, false, { nm: LV.nm, single: true }, { noSol: true, teacher: true })}</div></div></main>
                <aside class="lv-col-stat">${stat}${LV.team ? teamRankHtml() : (LV.rev ? rankHtml() : '')}</aside>
            </div>`;
        }
    };
    const tm = ms => { const t = Math.round((ms || 0) / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
    const sorted = () => { const r = all().sort((x, y) => (x.sc - y.sc) || (tkey(y) - tkey(x))); return LV.desc ? r.reverse() : r; };
    LV.fx = function (i) {
        try {
            const ac = LV.ac || (LV.ac = new (window.AudioContext || window.webkitAudioContext)()); ac.resume && ac.resume();
            const notes = i === 0 ? [523, 659, 784, 1047, 1319] : i === 1 ? [523, 659, 784, 1047] : [523, 659, 784];
            notes.forEach((f, k) => { const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + k * .15; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.25, t0 + .03); g.gain.exponentialRampToValueAtTime(.0001, t0 + .5); o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + .55); });
        } catch (e) { }
        try {
            const end = Date.now() + (i === 0 ? 3500 : 1500), n = i === 0 ? 40 : 20;
            confetti({ particleCount: i === 0 ? 220 : 110, spread: 100, origin: { x: .5, y: .5 }, zIndex: 9500 });
            (function f() { confetti({ particleCount: n, angle: 60, spread: 70, origin: { x: 0, y: .7 }, zIndex: 9500 }); confetti({ particleCount: n, angle: 120, spread: 70, origin: { x: 1, y: .7 }, zIndex: 9500 }); if (Date.now() < end) setTimeout(f, 250); })();
        } catch (e) { }
    };
    LV.podium = function () {
        (LV.pt || []).forEach(clearTimeout); LV.pt = []; LV.view = 'podium';
        const d = $('lv-res'); if (!d) return;
        const top = LV.team ? LV.trank().filter(t => t.n > 0).slice(0, 3).map(t => ({ name: t.name, sc: t.avg, note: '👥 ' + t.n + ' học sinh • điểm trung bình' })) : all().sort((x, y) => (y.sc - x.sc) || ((x.at || 0) - (y.at || 0))).slice(0, 3).map(x => ({ name: x.name, sc: x.sc, note: '⏱ ' + tm(x.at) }));
        const cfg = [{ i: 1, h: 150, c: '#94a3b8', m: '🥈' }, { i: 0, h: 210, c: '#f59e0b', m: '🥇' }, { i: 2, h: 110, c: '#c2763d', m: '🥉' }];
        d.innerHTML = `<div class="lv-c" style="text-align:center;background:linear-gradient(#1e1b4b,#4c1d95);color:#fff;border:0"><div style="font-size:30px;font-weight:900">🏆 BỤC VINH DANH ${LV.team ? 'ĐỘI/NHÓM ' : ''}🏆</div>
        <div style="display:flex;justify-content:center;align-items:flex-end;gap:10px;margin:20px 0;min-height:340px">${cfg.map(c => { const s = top[c.i]; if (!s) return '<div style="flex:1;max-width:220px"></div>'; return `<div id="pd${c.i}" style="flex:1;max-width:220px;opacity:0;transform:translateY(40px);transition:all .8s"><div style="font-size:44px">${c.m}</div><div style="font-weight:900;font-size:20px;word-break:break-word">${E(s.name)}</div><div style="font-weight:900;font-size:24px;color:#fde68a">${fm(s.sc)} điểm</div><div style="font-size:14px;opacity:.8">${s.note}</div><div style="height:${c.h}px;background:${c.c};border-radius:12px 12px 0 0;display:flex;align-items:center;justify-content:center;font-size:56px;font-weight:900;margin-top:6px">${c.i + 1}</div></div>`; }).join('')}</div>
        <button class="lv-b g" style="font-size:18px" onclick="LV.result()">📊 XEM BẢNG KẾT QUẢ ▶</button></div>`;
        [[2, 400], [1, 3000], [0, 5600]].forEach(([i, t]) => LV.pt.push(setTimeout(() => { const e = $('pd' + i); if (!e) return; e.style.opacity = 1; e.style.transform = 'none'; LV.fx(i); }, t)));
    };
    LV.flip = () => { LV.desc = !LV.desc; LV.result(); };
    LV.result = function () {
        (LV.pt || []).forEach(clearTimeout); LV.view = 'table';
        const r = sorted(), d = $('lv-res'); if (!d) return;
        const avg = r.length ? Math.round(r.reduce((a, s) => a + s.sc, 0) / r.length * 100) / 100 : 0;
        d.innerHTML = `<div class="lv-c"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px"><b style="font-size:22px">📊 BẢNG KẾT QUẢ (${r.length} học sinh)</b><div style="display:flex;gap:6px"><button class="lv-b" style="background:#f59e0b" onclick="LV.podium()">🏆 Bục vinh danh</button><button class="lv-b s" onclick="LV.flip()">⇅ Đang xếp: ${LV.desc ? 'điểm cao → thấp' : 'điểm thấp → cao'}</button><button class="lv-b g" onclick="LV.xl()">⬇ Xuất Excel</button></div></div>
        <div style="padding:10px 14px;border-radius:12px;background:#ede9fe;font-weight:900;font-size:19px;margin-bottom:8px">⭐ Điểm trung bình cả lớp: ${fm(avg)}</div>${LV.team ? teamTable() : ''}
        <div style="overflow-x:auto"><table class="lv-tb"><tr><th>Hạng</th><th>Họ và tên</th>${LV.team ? '<th>Đội</th>' : ''}<th>Điểm</th><th>Câu đúng</th><th>Câu sai</th><th>Bỏ trống</th><th>Thời gian nộp</th>${LV.guard && LV.guard.on ? '<th>Vi phạm</th>' : ''}<th>Chi tiết</th></tr>${r.map((s, i) => `<tr><td>${rankOf(s)}</td><td><b>${E(s.name)}</b>${s.isGuest ? ' <span style="font-size:11px;background:#f1f5f9;color:#475569;padding:2px 6px;border-radius:6px;font-weight:700">Khách</span>' : (s.stuCls ? ' <span style="font-size:11px;background:#dbeafe;color:#1d4ed8;padding:2px 6px;border-radius:6px;font-weight:700">' + E(s.stuCls) + '</span>' : '')}</td>${LV.team ? `<td style="font-weight:700;color:${TC[s.team % TC.length]}">${E((LV.teams[s.team] || {}).name || '')}</td>` : ''}<td><b>${fm(s.sc)}</b></td><td style="color:#059669">${s.ok}</td><td style="color:#dc2626">${s.wr}</td><td>${s.bl}</td><td>${tm(s.at)}</td>${LV.guard && LV.guard.on ? `<td style="font-weight:900;color:${s.vio ? '#dc2626' : '#64748b'}" title="${E((s.vlog || []).map(x => tm(x.at) + ' ' + x.k + (x.sec ? ' (' + x.sec + 's)' : '')).join('; '))}">${s.vio ? '⚠ ' + s.vio : '—'}</td>` : ''}<td><button class="lv-b" style="padding:4px 10px" onclick="LV.detail('${s.cid}')">🔍 Xem bài làm</button></td></tr>`).join('')}</table></div></div>`;
    };
    LV.detail = function (cid) {
        const s = LV.st[cid]; if (!s) return;
        const d = layer('lv-d', `<div class="lv-hd"><div style="font-size:20px;font-weight:900">👤 ${E(s.name)}${LV.team && LV.teams[s.team] ? ' (' + E(LV.teams[s.team].name) + ')' : ''} — ${fm(s.sc)} điểm</div><button class="lv-b" style="background:#ffffff33" onclick="document.getElementById('lv-d').remove()">✕</button></div><div class="lv-w"><div class="lv-c" style="font-weight:900;font-size:18px"><span style="color:#059669">✔ Đúng: ${s.ok}</span> &nbsp; <span style="color:#dc2626">✘ Sai: ${s.wr}</span> &nbsp; <span style="color:#64748b">○ Bỏ trống: ${s.bl}</span> &nbsp; ⏱ ${tm(s.at)}</div>${(s.vlog || []).length ? `<div class="lv-c" style="background:#fef3c7"><b style="color:#b45309">🛡 Vi phạm giám sát (${s.vio}):</b>${s.vlog.map(x => `<div>• ${tm(x.at)} — ${E(x.k)}${x.sec ? ' (' + x.sec + ' giây)' : ''}</div>`).join('')}</div>` : ''}<div class="lv-pane" style="margin-top:0">${listHtml(LV.qs, s.answers, LV.keysFor(s), null, false, { noSol: true, teacher: true })}</div></div>`);
        d.style.zIndex = 9100;
    };
    LV.xl = function () {
        const T = !!LV.team;
        const rows = [['STT', 'Họ và tên'].concat(T ? ['Đội'] : [], ['Điểm', 'Câu đúng', 'Câu sai', 'Bỏ trống', 'Thời gian nộp', 'Vi phạm'])].concat(sorted().map(s => [rankOf(s), s.name].concat(T ? [(LV.teams[s.team] || {}).name || ''] : [], [s.sc, s.ok, s.wr, s.bl, tm(s.at), s.vio || 0])));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'KetQua');
        if (T) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Hạng', 'Đội/nhóm', 'Số học sinh', 'Điểm trung bình']].concat(LV.trank().map(t => [t.n ? LV.trkOf(t.i) : '', t.name, t.n, t.n ? t.avg : '']))), 'XepHangDoi');
        XLSX.writeFile(wb, 'KetQua_ChoiTrucTiep.xlsx');
    };
    window.addEventListener('beforeunload', e => { if (LV.phase === 'lobby' || LV.phase === 'run') { e.preventDefault(); e.returnValue = ''; } });

    /* ======================= HỌC SINH ======================= */
    const LS = window.LS = { a: {} };
    window.liveBootIfNeeded = function () {
        const p = new URLSearchParams(location.search).get('live'); if (!p) return false;
        const l = $('login-modal'); if (l) l.classList.add('hidden');
        document.body.classList.add('live-student'); LS.host = p; {
        const _tr = new URLSearchParams(location.search);
        const _trMode = _tr.get('tr');
        LS.tr = _trMode === 'fb';
        LS.trGas = _trMode === 'gas';
        try { LS.cfg = LS.tr && window.CloudSync && CloudSync.parseToken ? CloudSync.parseToken(_tr.get('cl')) : null; } catch (e) { LS.cfg = null; }
        try {
            const gu = _tr.get('gu');
            if (LS.trGas && gu) LS.gasCfg = JSON.parse(decodeURIComponent(escape(atob(gu))));
            else if (LS.trGas && window.GasBridge) LS.gasCfg = GasBridge.getConfig();
            else LS.gasCfg = null;
        } catch (e) { LS.gasCfg = (window.GasBridge ? GasBridge.getConfig() : null); }
    } { const tp = new URLSearchParams(location.search).get('team'); LS.team = tp !== null && /^\d{1,2}$/.test(tp) ? parseInt(tp, 10) : null; LS.tname = LS.team !== null ? String(new URLSearchParams(location.search).get('tn') || '').slice(0, 30) : ''; LS.tidx = LS.team || 0; }
    const _cidKey = 'lv_cid_' + p, _nmKey = 'lv_name_' + p;
    let _svCid = '';
    try { _svCid = localStorage.getItem(_cidKey) || ''; } catch (e) {}
    if (!_svCid) _svCid = sessionStorage.lscid || rid(10);
    try { localStorage.setItem(_cidKey, _svCid); } catch (e) {}
    try { sessionStorage.lscid = _svCid; } catch (e) {}
    let _svName = '';
    try { _svName = localStorage.getItem(_nmKey) || ''; } catch (e) {}
    if (!_svName) _svName = sessionStorage.lsname || '';
    LS.cid = _svCid; LS.joinUI(_svName); return true;
    };
    const hdrF = () => '<div class="lv-sh"><div class="lv-sh-in"><div class="lv-sh-t">🎮 ' + E(LS.title || 'CHƠI TRỰC TIẾP') + (LS.tname ? ' <span class="lv-tag" style="background:' + TC[(LS.tidx || 0) % TC.length] + '">👥 ' + E(LS.tname) + '</span>' : '') + '</div><div id="ls-tm"></div></div></div>';
    const msg = (t, sub) => layer('lv-s', hdrF() + `<div class="lv-w" style="text-align:center;padding-top:60px"><div style="font-size:26px;font-weight:900">${t}</div><div style="margin-top:8px;font-weight:600;color:#475569">${sub || ''}</div></div>`);
    LS._tab = 'stu';
    LS.setTab = function (tb) {
        LS._tab = (tb === 'guest') ? 'guest' : 'stu';
        const nm = ($('ls-name') && $('ls-name').value) || LS.name || '';
        LS.joinUI(nm);
    };
    LS.clearSavedStu = function () {
        try { if (LS.host) localStorage.removeItem('lv_meta_' + LS.host); } catch (e) {}
        LS.stuUser = ''; LS.stuCls = ''; LS.isGuest = false;
        LS.joinUI('');
    };
    LS.joinUI = function (nm) {
        let meta = null;
        try { if (LS.host) meta = JSON.parse(localStorage.getItem('lv_meta_' + LS.host) || 'null'); } catch (e) { meta = null; }
        if (meta && meta.isGuest && !LS._tabForced) LS._tab = 'guest';
        const isStu = LS._tab !== 'guest';
        const hasSavedStu = isStu && meta && !meta.isGuest && meta.stuUser && meta.name;
        const tabBtn = (id, lb, act) => `<button type="button" onclick="LS._tabForced=true;LS.setTab('${id}')" style="flex:1;padding:10px 12px;border-radius:12px;font-weight:900;border:2px solid ${act ? '#4f46e5' : '#e2e8f0'};background:${act ? '#eef2ff' : '#fff'};color:${act ? '#3730a3' : '#64748b'};cursor:pointer">${lb}</button>`;
        const teamHtml = LS.team != null ? '<div style="margin:-2px 0 10px;font-weight:900;font-size:20px;color:' + TC[LS.team % TC.length] + '">👥 Em vào đội: ' + E(LS.tname || ('ĐỘI SỐ ' + (LS.team + 1))) + '</div>' : '';
        const stuBody = hasSavedStu
            ? `<div style="background:#ecfdf5;border:1.5px solid #10b981;border-radius:14px;padding:14px;margin-bottom:12px"><div style="font-weight:900;color:#065f46;font-size:18px">🎓 ${E(meta.name)}</div><div style="color:#047857;font-weight:700;margin-top:4px">Tài khoản: <b>${E(meta.stuUser)}</b>${meta.stuCls ? ' • Lớp <b>' + E(meta.stuCls) + '</b>' : ''}</div><div style="font-size:13px;color:#059669;margin-top:4px">✔ Điểm sẽ được ghi nhận vào Bảng điểm lớp</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="lv-b g" style="flex:1;font-size:18px" onclick="LS.join('saved_stu')">VÀO CHƠI NGAY</button><button type="button" class="lv-b s" onclick="LS.clearSavedStu()">Đổi tài khoản</button></div>`
            : `<div style="font-size:13px;color:#475569;font-weight:700;margin-bottom:10px">Đăng nhập bằng tài khoản học sinh để ghi nhận điểm vào Bảng điểm.</div><input id="ls-user" class="lv-i" maxlength="40" placeholder="Tên đăng nhập..." onkeydown="if(event.key==='Enter')$('ls-pass')&&$('ls-pass').focus()"><input id="ls-pass" type="password" class="lv-i" style="margin-top:10px" maxlength="40" placeholder="Mật khẩu..." onkeydown="if(event.key==='Enter')LS.join('stu')"><div id="ls-auth-err" style="color:#dc2626;font-weight:700;font-size:13px;margin-top:8px;display:none"></div><button id="ls-join-btn" class="lv-b g" style="margin-top:12px;font-size:18px;width:100%" onclick="LS.join('stu')">ĐĂNG NHẬP & VÀO CHƠI</button>`;
        const guestBody = `<div style="font-size:13px;color:#475569;font-weight:700;margin-bottom:10px">Chế độ Khách chỉ xếp hạng trong phòng chơi, không ghi vào Bảng điểm lớp.</div><input id="ls-name" class="lv-i" maxlength="40" value="${E(nm || '')}" placeholder="Họ và tên..." onkeydown="if(event.key==='Enter')LS.join('guest')"><button class="lv-b g" style="margin-top:12px;font-size:18px;width:100%" onclick="LS.join('guest')">VÀO CHƠI (KHÁCH)</button>`;
        layer('lv-s', hdrF() + `<div class="lv-w"><div class="lv-c" style="margin-top:30px"><div style="font-size:22px;font-weight:900;margin-bottom:12px">Tham gia Chơi trực tiếp</div>${teamHtml}<div style="display:flex;gap:8px;margin-bottom:14px">${tabBtn('stu', '🎓 Học sinh', isStu)}${tabBtn('guest', '👤 Khách', !isStu)}</div>${isStu ? stuBody : guestBody}</div></div>`);
    };
    LS.join = function (mode) {
        const m = mode || (LS._tab === 'guest' ? 'guest' : 'stu');
        if (m === 'saved_stu') {
            try {
                const meta = JSON.parse(localStorage.getItem('lv_meta_' + LS.host) || 'null');
                if (meta && meta.stuUser && meta.name) {
                    LS.name = meta.name; LS.stuUser = meta.stuUser; LS.stuCls = meta.stuCls || ''; LS.isGuest = false;
                    try { sessionStorage.lsname = LS.name; } catch (e) {}
                    try { if (LS.host) localStorage.setItem('lv_name_' + LS.host, LS.name); } catch (e) {}
                    LS.connect();
                    return;
                }
            } catch (e) {}
        }
        if (m === 'guest') {
            const n = ($('ls-name') && $('ls-name').value || '').trim(); if (!n) { $('ls-name') && $('ls-name').focus(); return; }
            LS.name = n; LS.stuUser = ''; LS.stuCls = ''; LS.isGuest = true;
            try { sessionStorage.lsname = n; } catch (e) {}
            try {
                if (LS.host) {
                    localStorage.setItem('lv_name_' + LS.host, n);
                    localStorage.setItem('lv_meta_' + LS.host, JSON.stringify({ name: n, stuUser: '', stuCls: '', isGuest: true }));
                }
            } catch (e) {}
            LS.connect();
            return;
        }
        const u = ($('ls-user') && $('ls-user').value || '').trim();
        const p = ($('ls-pass') && $('ls-pass').value) || '';
        const errEl = $('ls-auth-err');
        const showErr = msgTxt => { if (errEl) { errEl.textContent = msgTxt; errEl.style.display = 'block'; } };
        if (!u) { showErr('⚠️ Vui lòng nhập Tên đăng nhập!'); $('ls-user') && $('ls-user').focus(); return; }
        if (!p) { showErr('⚠️ Vui lòng nhập Mật khẩu!'); $('ls-pass') && $('ls-pass').focus(); return; }
        if (!window.HSAuth || typeof window.HSAuth.verify !== 'function') {
            showErr('⚠️ Hệ thống tài khoản chưa sẵn sàng, em thử tải lại trang.');
            return;
        }
        const btn = $('ls-join-btn');
        if (btn) { btn.disabled = true; btn.textContent = 'ĐANG KIỂM TRA...'; }
        window.HSAuth.verify(u, p).then(res => {
            if (btn) { btn.disabled = false; btn.textContent = 'ĐĂNG NHẬP & VÀO CHƠI'; }
            if (!res || !res.ok || !res.acc) {
                showErr((res && res.error) || '❌ Không xác thực được tài khoản!');
                return;
            }
            LS.name = res.acc.name;
            LS.stuUser = res.acc.u;
            LS.stuCls = res.acc.cls || '';
            LS.isGuest = false;
            try { sessionStorage.lsname = LS.name; } catch (e) {}
            try {
                if (LS.host) {
                    localStorage.setItem('lv_name_' + LS.host, LS.name);
                    localStorage.setItem('lv_meta_' + LS.host, JSON.stringify({ name: LS.name, stuUser: LS.stuUser, stuCls: LS.stuCls, isGuest: false }));
                }
            } catch (e) {}
            LS.connect();
        }).catch(() => {
            if (btn) { btn.disabled = false; btn.textContent = 'ĐĂNG NHẬP & VÀO CHƠI'; }
            showErr('⚠️ Lỗi kiểm tra tài khoản, em thử lại nhé!');
        });
    };
    LS.connect = function () {
        msg('Đang kết nối...', 'Vui lòng đợi trong giây lát');
        try { LS.peer && LS.peer.destroy(); } catch (e) { }
        clearTimeout(LS.to); LS.to = setTimeout(() => { if (!LS.ok) { msg('Không kết nối được', 'Kiểm tra mạng hoặc nhờ giáo viên kiểm tra phòng còn mở không.<br><br><button class="lv-b" onclick="LS.connect()">Thử lại</button>'); } }, 15000);
        LS.ok = false; LS.peer = (LS.trGas && LS.gasCfg) ? new GasStudent(LS.gasCfg) : ((LS.tr && LS.cfg) ? new FbStudent(LS.cfg) : new Peer(undefined, PEER_OPTS));
        LS.peer.on('open', () => {
            const c = LS.conn = LS.peer.connect(LS.host, { reliable: true });
            c.on('open', () => { LS.ok = true; LS.retry = 0; clearTimeout(LS.to); c.send({ t: 'join', cid: LS.cid, name: LS.name, team: LS.team, stuUser: LS.stuUser || '', stuCls: LS.stuCls || '', isGuest: !!LS.isGuest }); });
            c.on('data', LS.msg);
            c.on('close', () => { if (!LS.fin) { LS.ok = false; msg('Mất kết nối', 'Đang kết nối lại...'); setTimeout(() => { if (!LS.fin) LS.connect(); }, 2000); } });
        });
        LS.peer.on('error', e => {   // [CODE170] báo đúng nguyên nhân + tự thử lại thay vì im lặng
            const t = e && e.type;
            if (t === 'peer-unavailable') { clearTimeout(LS.to); msg('Phòng chơi không còn mở', 'Em nhờ giáo viên kiểm tra lại phòng, rồi bấm Thử lại.<br><br><button class="lv-b" onclick="LS.connect()">Thử lại</button>'); return; }
            if (!LS.ok && !LS.fin) { LS.retry = (LS.retry || 0) + 1; if (LS.retry <= 4) setTimeout(() => { if (!LS.ok && !LS.fin) LS.connect(); }, 1500 * LS.retry); else { clearTimeout(LS.to); msg('Không kết nối được', 'Lỗi: ' + E(t || 'mạng') + '. Em kiểm tra Wi-Fi/4G rồi bấm Thử lại.<br><br><button class="lv-b" onclick="LS.retry=0;LS.connect()">Thử lại</button>'); } }
        });
    };
    const tick = () => { const e = $('ls-tm'); if (!e || !LS.endAt) { if (e) e.textContent = ''; return; } const r = Math.max(0, LS.endAt - Date.now()); const tt = '⏳ ' + Math.floor(r / 60000) + ':' + String(Math.floor(r / 1000) % 60).padStart(2, '0'); if (e.textContent !== tt) e.textContent = tt; if (r <= 0 && LS.mode === 'pace' && !LS.sub) LS.submit(true); };
    setInterval(tick, 500);
    function shufQ(qs) {
        if (window.CODE121EN && qs.some(q => q.gm)) {   // [CODE121] đề English
            const sh = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };
            return [].concat(...['mc', 'tf', 'sa'].map(t => CODE121EN.shuffleList(qs.filter(q => q.type === t), sh)));
        }
        const by = { mc: [], tf: [], sa: [] }, g = {};
        qs.forEach(q => { if (q.gid) { if (!g[q.gid]) { g[q.gid] = []; by[q.type].push(g[q.gid]); } g[q.gid].push(q); } else by[q.type].push([q]); });
        return [].concat(...['mc', 'tf', 'sa'].map(t => { const a = by[t]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return [].concat(...a); }));
    }
    LS.msg = function (m) {
        if (m.t === 'hi' && m.ver && m.ver !== VER) {
            if (sessionStorage.lsrel !== m.ver) { sessionStorage.lsrel = m.ver; LS.fin = true; { const q = new URLSearchParams(location.search); q.set('v', m.ver); q.set('r', Date.now()); location.replace(location.pathname + '?' + q.toString()); } return; }
            LS.toast('⚠ Phiên bản app của em khác với giáo viên. Hãy tải lại trang hoặc xóa bộ nhớ đệm trình duyệt.');
        }
        if (m.t === 'hi') { if (m.title) LS.title = m.title; LS.mode = m.mode; LS.guard = m.guard; LS.tname = m.tname || ''; LS.tidx = m.team || 0; if (!LS.started) msg('✅ Đã vào phòng: ' + E(LS.name) + (LS.tname ? ' — 👥 ' + E(LS.tname) : ''), 'Đang chờ giáo viên bấm BẮT ĐẦU...' + (true ? '<div style="margin:16px auto;max-width:520px;padding:12px;border-radius:12px;background:#fef3c7;color:#92400e;font-weight:900;text-align:justify;text-justify:inter-word">⚠ LƯU Ý: Mỗi câu hỏi em chỉ được chọn đáp án 1 LẦN, không được chọn lại lần 2. Hãy suy nghĩ kĩ trước khi chọn!</div>' : '') + (m.guard && m.guard.on ? '<div style="margin:10px auto;max-width:520px;padding:12px;border-radius:12px;background:#fee2e2;color:#991b1b;font-weight:900;text-align:justify;text-justify:inter-word">🛡 Bài thi có giám sát màn hình: chuyển tab, thu nhỏ trình duyệt, sao chép - dán, chuột phải, in/chụp màn hình sẽ bị ghi nhận và báo cho giáo viên' + (m.guard.max && m.mode === 'pace' ? '. Vi phạm ' + m.guard.max + ' lần sẽ bị tự động nộp bài' : '') + '.' + (document.documentElement.requestFullscreen ? '<br><br><button class="lv-b" onclick="LS.fs()">⛶ Bật toàn màn hình</button>' : '') + '</div>' : '')); }
        else if (m.t === 'pick') { if (m.title) LS.title = m.title; LS.pickUI(m.teams || []); }
        else if (m.t === 'cd') { try { LV.audio(); } catch (e) { } window.lvCountdown(m.n || 3, null); }
        else if (m.t === 'late') { LS.fin = true; msg('Buổi chơi đã kết thúc', 'Phòng chơi trực tiếp này đã kết thúc hoặc hết giờ làm bài.'); }
        else if (m.t === 'start') {
            { const c = document.getElementById('lv-cd'); if (c && c._stop) c._stop(); }
            LS.started = true; LS.sub = false; LS.mode = 'pace'; LS.guard = m.guard; if (m.vio != null) LS.vio = Math.max(LS.vio, m.vio); LS.a = m.answers || {}; LS.endAt = Date.now() + m.remain;
            if (!LS.qs) LS.qs = m.shuf ? shufQ(m.qs) : m.qs;
            LS.nm = numMap(LS.qs);
            LS.paceUI();
        }
        else if (m.t === 'q') { { const c = document.getElementById('lv-cd'); if (c && c._stop) c._stop(); } LS.started = true; LS.mode = 'sync'; LS.guard = m.guard; if (m.vio != null) LS.vio = Math.max(LS.vio, m.vio); LS.q = m.q; LS.i = m.i; LS.n = m.n; LS.rv = null; LS.a1 = m.a || null; LS.tmp = {}; LS.autoSa = false; LS.endAt = m.remain ? Date.now() + m.remain : 0; LS.syncUI(); }
        else if (m.t === 'rev') { LS.rv = m; LS.endAt = 0; LS.syncUI(); }
        else if (m.t === 'end') { LS.fin = true; LS.endAt = 0; LS.endUI(m); }
    };
    LS.pickUI = function (teams) {
        layer('lv-s', hdrF() + `<div class="lv-w"><div class="lv-c" style="margin-top:30px"><div style="font-size:22px;font-weight:900;margin-bottom:10px">Em thuộc đội nào? Hãy chọn đội của mình:</div>${teams.map((n, i) => `<button class="lv-b" style="display:block;width:100%;margin:8px 0;font-size:18px;background:${TC[i % TC.length]}" onclick="LS.chooseTeam(${i})">👥 ${E(n)}</button>`).join('')}</div></div>`);
    };
    LS.chooseTeam = i => { LS.team = i; LS.send({ t: 'join', cid: LS.cid, name: LS.name, team: i }); };
    LS.act = () => !!(LS.guard && LS.guard.on && LS.started && !LS.fin && !LS.sub);
    LS.toast = function (t) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:9800;background:#dc2626;color:#fff;padding:12px 18px;border-radius:14px;font-weight:900;max-width:92%;text-align:center;box-shadow:0 8px 24px #0005'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4500); };
    LS.viol = function (k) {
        if (!LS.act()) return; const now = Date.now(); if (now - (LS.vt || 0) < 1500) return; LS.vt = now;
        LS.vio++; LS.send({ t: 'vio', k }); const e = $('ls-vio'); if (e) e.textContent = LS.vio;
        const g = LS.guard; LS.toast(`⚠ Cảnh báo ${LS.vio}${g.max && LS.mode === 'pace' ? '/' + g.max : ''}: ${k}. Giáo viên đã được thông báo!`);
        if (g.max && LS.vio >= g.max && LS.mode === 'pace') LS.submit(true, 'vio');
    };
    LS.back = function () { if (LS.away) { const sec = Math.round((Date.now() - LS.away) / 1000); LS.away = 0; if (sec >= 1) LS.send({ t: 'vback', sec }); } };
    LS.fs = function () { const e = document.documentElement; try { (e.requestFullscreen || e.webkitRequestFullscreen).call(e); LS.wasFs = true; } catch (x) { } };
    LS.guardBar = function () {
        const g = LS.guard; if (!g || !g.on) return '';
        return `<div style="padding:8px 14px;border-radius:12px;background:#fee2e2;color:#991b1b;font-weight:800;margin-bottom:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:space-between"><span style="flex:1;min-width:200px;text-align:justify;text-justify:inter-word">🛡 Bài thi đang được giám sát: rời khỏi màn hình sẽ bị ghi nhận và báo giáo viên${g.max && LS.mode === 'pace' ? ` (tự nộp bài sau ${g.max} lần)` : ''}. Đã vi phạm: <span id="ls-vio">${LS.vio}</span></span>${document.documentElement.requestFullscreen && !document.fullscreenElement ? '<button class="lv-b s" style="padding:4px 10px" onclick="LS.fs()">⛶ Toàn màn hình</button>' : ''}</div>`;
    };
    const away = () => { if (LS.act()) LS.away = LS.away || Date.now(); LS.viol('Rời khỏi màn hình bài thi'); };
    const wakeLiveOnReturn = () => {
        if (!LS.host || !LS.name || LS.fin) return;
        if (LS.conn && typeof LS.conn.wake === 'function') LS.conn.wake();
        if (!LS.ok || (LS.conn && LS.conn.open === false)) LS.connect();
    };
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) away();
        else { LS.back(); wakeLiveOnReturn(); }
    });
    window.addEventListener('online', wakeLiveOnReturn);
    window.addEventListener('blur', () => {   /* [CODE77] điện thoại: blur do bàn phím -> bỏ qua, đã có visibilitychange */
        if (LS.mute) return;
        let touch = false; try { touch = navigator.maxTouchPoints > 0 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''); } catch (x) { }
        if (touch) return;
        setTimeout(() => { if (!document.hasFocus() && !LS.mute) away(); }, 700);
    });
    window.addEventListener('focus', () => LS.back());
    ['copy', 'cut', 'paste'].forEach(ev => document.addEventListener(ev, e => { if (LS.act()) { e.preventDefault(); LS.viol('Thao tác ' + ({ copy: 'sao chép', cut: 'cắt', paste: 'dán' })[ev]); } }, true));
    document.addEventListener('contextmenu', e => { if (LS.act()) { e.preventDefault(); LS.viol('Mở menu chuột phải'); } }, true);
    document.addEventListener('keydown', e => {
        if (!LS.act()) return; const k = String(e.key).toLowerCase(), c = e.ctrlKey || e.metaKey;
        if (e.key === 'F12' || (c && ['c', 'v', 'x', 'u', 's', 'p'].includes(k)) || (c && e.shiftKey && ['i', 'j', 'c'].includes(k))) { e.preventDefault(); LS.viol('Dùng phím tắt bị cấm'); }
        if (e.key === 'PrintScreen') { LS.viol('Chụp màn hình (PrintScreen)'); try { navigator.clipboard.writeText(''); } catch (x) { } }
    }, true);
    window.addEventListener('beforeprint', () => LS.viol('In trang'));
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && LS.wasFs) { LS.wasFs = false; LS.viol('Thoát chế độ toàn màn hình'); } });
    LS.vio = 0;
    LS.send = m => { try { LS.conn.send(m); } catch (e) { } };
    LS.tmp = {};
    LS.set = function (qid, ua) {
        if (LS.mode === 'sync') { if (LS.rv || (LS.endAt && Date.now() > LS.endAt + 1000)) return; LS.a1 = ua; LS.send({ t: 'ans1', qid, ua }); LS.syncUI(); }
        else { if (LS.sub) return; LS.a[qid] = ua; LS.send({ t: 'ans', answers: LS.a }); LS.refresh(qid); }
    };
    const find = id => (LS.mode === 'sync' ? LS.q : (LS.qs || []).find(q => String(q.id) === String(id)));
    const cur = id => LS.mode === 'sync' ? LS.a1 : LS.a[id];
    LS.pick = (id, L) => { const c = cur(id); if (c && c.sel) return; LS.set(id, { sel: L }); };
    LS.tf = (id, j, v) => {
        const c = cur(id), vals = c && c.values ? c.values.slice() : [null, null, null, null];
        if (vals[j] === true || vals[j] === false) return; vals[j] = v;
        LS.set(id, { values: vals });
    };
    LS.sa = (id, v) => { LS.tmp[id] = v; };
    LS.saOk = id => { const v = String(LS.tmp[id] || '').trim(); const c = cur(id); if (!v || LS.sub || (c && c.locked)) return; LS.set(id, { value: v, locked: true }); };
    LS.refresh = function (id) {
        const q = find(id), el = $('c_' + id); if (!q || !el) return;
        const t = document.createElement('div'); t.innerHTML = card(q, LS.a[id], null, 'LS', true, { nm: LS.nm });
        const nc = t.firstChild, og = el.querySelector('[class*="q-options-"]'), ng = nc.querySelector('[class*="q-options-"]');
        if (og && ng) { ng.className = og.className; ng.setAttribute('data-f', '1'); }
        el.replaceWith(nc); LS.nav();
    };
    LS.nav = function () { const e = $('ls-prog'); if (e) e.textContent = `Đã trả lời ${LS.qs.filter(q => { const g = LS.a[q.id]; return g && (g.sel || (g.values && g.values.some(v => v === true || v === false)) || String(g.value || '').trim()); }).length}/${LS.qs.length} câu`; };
    LS.paceUI = function () {
        layer('lv-s', hdrF() + `<div class="lv-w"><div class="lv-pane" style="margin-bottom:40px"><div style="font-weight:900;font-size:17px;color:#334155;margin-bottom:10px">👤 ${E(LS.name)}</div>${listHtml(LS.qs, LS.a, null, 'LS', true)}<div class="lv-bar"><span id="ls-prog" style="font-size:14px;font-weight:900;color:#475569"></span><button type="button" class="lv-submit" onclick="LS.submit(false)">NỘP BÀI</button></div></div></div>`);
        LS.nav(); tick();
    };
    LS.submit = function (auto, why) {
        if (LS.sub) return;
        if (!auto) { LS.mute = true; const okc = confirm('Em chắc chắn muốn nộp bài?'); setTimeout(() => { LS.mute = false; }, 600); if (!okc) return; }
        Object.keys(LS.tmp).forEach(id => { const v = String(LS.tmp[id] || '').trim(); if (v && !LS.a[id]) LS.a[id] = { value: v, locked: true }; });
        LS.sub = true; LS.send({ t: 'submit', answers: LS.a }); msg(why === 'vio' ? '🚫 Đã tự động nộp bài do rời khỏi màn hình quá số lần cho phép' : auto ? '⏰ Hết giờ — đã tự nộp bài' : '✅ Đã nộp bài', 'Đang chờ kết quả...');
    };
    const WARN1 = '<div style="padding:10px 14px;border-radius:12px;background:#fef3c7;color:#92400e;font-weight:900;margin-bottom:8px;text-align:justify;text-justify:inter-word">⚠ Mỗi câu chỉ được chọn đáp án 1 LẦN duy nhất, không được đổi! Xếp hạng dựa vào điểm và tốc độ chọn đúng.</div>';
    setInterval(() => { if (LS.mode === 'sync' && LS.q && LS.endAt && !LS.rv && !LS.autoSa && Date.now() >= LS.endAt - 200) { LS.autoSa = true; if (LS.q.type === 'sa') LS.saOk(LS.q.id); } }, 300);
    LS.syncUI = function () {
        const old = $('lv-s'), y = old ? old.scrollTop : 0, q = LS.q;
        const k = LS.rv ? Object.assign({}, LS.rv.key, { ok: LS.rv.ok, a: hasAns(LS.a1) }) : null;
        const ctx = { nm: { [q.id]: { t: q.type, num: q.num || (LS.i + 1), g: q.gid ? { first: true, from: q.gf, to: q.gt, info: q.ginfo } : null } }, single: true };
        layer('lv-s', hdrF() + `<div class="lv-w"><div class="lv-pane"><div class="qc-live">${partHd(q.type)}${card(q, LS.a1, k, 'LS', true, ctx, { noSol: true })}</div>
        ${LS.rv ? `<div style="margin-top:12px;padding:12px;border-radius:12px;text-align:center;font-weight:900;font-size:20px;background:${LS.rv.ok ? '#d1fae5' : '#fee2e2'}">${LS.rv.ok ? '🎉 Chính xác!' : '❌ Chưa chính xác'} &nbsp; +${fm(LS.rv.e)} điểm &nbsp;•&nbsp; Tổng: ${fm(LS.rv.sc)}${LS.rv.rk ? ` &nbsp;•&nbsp; 🏅 Hạng ${LS.rv.rk}/${LS.rv.nn}` : ''}${LS.rv.trk ? `<div style="font-size:17px;margin-top:4px;color:#5b21b6">👥 ${E(LS.rv.tn)}: hạng ${LS.rv.trk}/${LS.rv.tnn} • điểm trung bình đội ${fm(LS.rv.tavg)}</div>` : ''}</div><div style="text-align:center;font-weight:600;color:#475569;margin-top:8px">Chờ giáo viên chuyển sang câu tiếp theo...</div>` : ''}</div></div>`);
        $('lv-s').scrollTop = y; tick();
    };
    LS.endUI = function (m) {
        const qs = LS.qs || m.qs || (LS.q ? [LS.q] : []);
        layer('lv-s', hdrF() + `<div class="lv-w"><div class="lv-pane" style="text-align:center"><div style="font-weight:900;font-size:19px;color:#334155">👤 ${E(LS.name)}</div><div style="font-size:84px;font-weight:900;color:#2563eb;line-height:1.1">${fm(m.sc)}<span style="font-size:30px;color:#64748b">/10</span></div><div style="font-weight:900;font-size:18px"><span style="color:#059669">✔ Đúng: ${m.ok}</span> &nbsp; <span style="color:#dc2626">✘ Sai: ${m.wr}</span> &nbsp; <span style="color:#64748b">○ Bỏ trống: ${m.bl}</span></div>${m.rk ? `<div style="font-weight:900;font-size:20px;margin-top:6px;color:#7c3aed">🏅 Xếp hạng: ${m.rk}/${m.nn}</div>` : ''}${m.trk ? `<div style="font-weight:900;font-size:20px;margin-top:6px;color:#7c3aed">👥 ${E(m.tn)}: hạng ${m.trk}/${m.tnn} • điểm trung bình đội ${fm(m.tavg)}</div>` : ''}</div>
        ${qs.length ? `<div class="lv-pane" style="margin-bottom:40px">${listHtml(qs, m.answers || LS.a, m.keys, 'LS')}</div>` : ''}</div>`);
    };
})();

// === [cloudsync-module] ===
/* ======================================================================
   [CODE60] ĐỒNG BỘ ĐÁM MÂY & HỢP NHẤT KẾT QUẢ ĐA THIẾT BỊ TRIỆT ĐỂ
   - Sửa triệt để lỗi: Máy tính báo kết quả tức thì nhưng GitHub báo 0 lượt nộp / "(đề không có trong Thư viện này)".
   - Tự động đối chiếu & gộp kết quả theo Tên chủ đề chuẩn hóa (subtitle + subject + grade) khi mã đề (topic.id) bị lệch giữa Máy tính và GitHub.
   - Tự động đồng bộ đề thi từ cả nhánh s/pub (đề đã giao) về Thư viện Giáo viên trên GitHub.
   - Cho phép trang GitHub đọc ngay đề & kết quả thông qua cấu hình nhúng sẵn (__CLOUD_CONFIG__) ngay cả trước khi nhập mã MQT1.
   - Hiển thị rõ Họ tên học sinh + Lớp + Giờ nộp của các nhánh kết quả khác mã trên máy chủ kèm nút [📥 Gộp vào đề này] chỉ 1 cú nhấp chuột.
   ====================================================================== */
(function () {
    'use strict';
    var LS_CFG = 'matrix_cloud_cfg_v1';
    var LS_STU = 'matrix_cloud_student_cfg_v1';
    var LS_META = 'matrix_cloud_meta_v1';
    var SV = { '.sv': 'timestamp' };
    var DEFAULT_TOPIC = 'topic_default_kim_loai';

    var S = {
        cfg: null,        // { u, t, p }  (giáo viên đầy đủ)
        stu: null,        // { u, p }     (học sinh / cấu hình nhúng trên GitHub)
        meta: null,
        pubTopics: {},    // bộ nhớ đệm đề thi trên s/pub (theo enc(id))
        tTopics: {},      // bộ nhớ đệm đề thi trên t/topics (theo enc(id))
        orphanCache: {},  // bộ nhớ đệm các kết quả khác mã trên máy chủ
        busy: false, again: false, timer: null, poll: null,
        lastOk: 0, lastErr: '', lastInfo: '',
        forcePub: new Set(), installed: false, applying: false, lastPullTs: 0
    };

    /* ---------------- tiện ích ---------------- */
    function $(id) { return document.getElementById(id); }
    var esc = window.LTDUtils.esc;
    function normStr(s) { return String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); }
    function topicTitleKey(t) { return t ? normStr(t.subtitle || t.topicTitle || t.title || '') : ''; }
    function topicFullKey(t) {
        if (!t) return '';
        var sub = topicTitleKey(t);
        if (!sub) return '';
        return sub + '||' + normStr(t.subject || t.topicSubject || '') + '||' + normStr(t.grade || t.topicGrade || '');
    }
    function hash(str) {
        var h = 0x811c9dc5;
        for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return (h >>> 0).toString(36) + '.' + str.length.toString(36);
    }
    function enc(k) { return String(k).replace(/[.$#\[\]\/\u0000-\u001f\u007f]/g, '_'); }
    function rnd(n) {
        var a = 'abcdefghijkmnpqrstuvwxyz23456789', out = '';
        try { var b = new Uint8Array(n); crypto.getRandomValues(b); for (var i = 0; i < n; i++) out += a[b[i] % a.length]; }
        catch (e) { for (var j = 0; j < n; j++) out += a[Math.floor(Math.random() * a.length)]; }
        return out;
    }
    function normUrl(u) {
        u = String(u || '').trim().replace(/\.json.*$/i, '').replace(/\/+$/, '');
        if (!u) return '';
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        try { var p = new URL(u); if (p.protocol !== 'https:' && p.protocol !== 'http:') return ''; return p.origin; } catch (e) { return ''; }
    }
    function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
    function b64e(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    function b64d(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
    function g(name) {
        try {
            if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function') {
                var bv = window.LTDLibBridge.getVar(name);
                if (bv !== undefined) return bv;
            }
        } catch (e0) {}
        try { return (0, eval)(name); } catch (e) { return undefined; }
    }
    function isStu() { return g('isStudentMode') === true; }

    /* ---------------- cấu hình ---------------- */
    function loadCfg() {
        var c = lsGet(LS_CFG);
        S.cfg = (c && c.u && c.t && c.p) ? c : null;
        if (!S.cfg && window.__CLOUD_TEACHER_CONFIG__ && window.__CLOUD_TEACHER_CONFIG__.u && window.__CLOUD_TEACHER_CONFIG__.t && window.__CLOUD_TEACHER_CONFIG__.p) {
            S.cfg = { u: normUrl(window.__CLOUD_TEACHER_CONFIG__.u), t: String(window.__CLOUD_TEACHER_CONFIG__.t), p: String(window.__CLOUD_TEACHER_CONFIG__.p) };
            lsSet(LS_CFG, S.cfg);
        }
        var s = lsGet(LS_STU);
        S.stu = (s && s.u && s.p) ? s : null;
        /* [CODE75] Cấu hình nhúng trong index.html (mới hơn) phải thay được cấu hình CŨ còn lưu trong bộ nhớ trình duyệt,
           nếu không máy học sinh bị kẹt ở kho cũ và không thấy đề/lớp mới. Cấu hình có dấu thời gian (do mở link/QR mới hơn bản build) vẫn được ưu tiên. */
        var ec = window.__CLOUD_CONFIG__;
        if (ec && ec.u && ec.p) {
            var bts = Number(String(window.__PRELOADED_BUILD_ID__ || '').replace(/\D/g, '')) || 0;
            var ecu = normUrl(ec.u), ecp = String(ec.p);
            var same = !!S.stu && ecu === S.stu.u && ecp === S.stu.p;
            if (!S.stu || (!same && (Number(S.stu.ts) || 0) < bts)) {
                S.stu = { u: ecu, p: ecp, ts: bts || Date.now(), src: 'embed' };
                lsSet(LS_STU, S.stu);
            }
        }
        var m = lsGet(LS_META);
        S.meta = (m && typeof m === 'object') ? m : {};
        var id = S.cfg ? hash(S.cfg.u + '|' + S.cfg.t + '|' + S.cfg.p) : (S.stu ? hash(S.stu.u + '|' + S.stu.p) : '');
        var bid = String(window.__PRELOADED_BUILD_ID__ || '');
        if (S.meta.cfgId !== id || S.meta.buildId !== bid) { S.meta = { cfgId: id, buildId: bid }; }
        if (!S.meta.rev) S.meta.rev = {};
    }
    function saveMeta() { lsSet(LS_META, S.meta); }
    function effStu() {
        if (S.cfg) return { u: S.cfg.u, p: S.cfg.p };
        if (S.stu) return S.stu;
        return null;
    }
    function teacherFullReady() { return !!S.cfg && !isStu(); }
    function teacherReady() { return !isStu() && !!(S.cfg || effStu()); }
    function studentReady() { return isStu() && !!effStu(); }
    var LS_FB_POOL = 'matrix_fb_pool_v1';
    var fbPoolCursor = Math.floor(Math.random() * 1000);
    function tokenFor(c) {
        if (!c || !c.u || !c.p) return '';
        return 'MQC1.' + b64e(String(c.u).replace(/^https:\/\//, '') + '|' + c.p);
    }
    function token() { return tokenFor(effStu()); }
    function loadFbPoolRaw() {
        var arr = lsGet(LS_FB_POOL, null);
        if (!Array.isArray(arr) && typeof window !== 'undefined' && Array.isArray(window.__FB_POOL__)) arr = window.__FB_POOL__;
        return Array.isArray(arr) ? arr : [];
    }
    function parseFbPoolText(raw) {
        var lines = String(raw || '').split(/[\r\n,;]+/);
        var valid = [], invalid = [], seen = {};
        var pri = effStu();
        if (pri && pri.u && pri.p) seen[pri.u + '|' + pri.p] = true;
        var fallbackP = (pri && pri.p) || '';
        if (!fallbackP) {
            for (var i = 0; i < lines.length; i++) {
                var probe = String(lines[i] || '').trim();
                var po = probe.indexOf('MQT1.') === 0 ? parseFullCode(probe) : (probe.indexOf('MQC1.') === 0 ? parseStuToken(probe) : null);
                if (po && po.p) { fallbackP = po.p; break; }
            }
        }
        if (!fallbackP) fallbackP = 'matrixquiz_pool_shared';
        lines.forEach(function (ln) {
            var s = String(ln || '').trim();
            if (!s) return;
            var obj = null;
            if (s.indexOf('MQT1.') === 0) obj = parseFullCode(s);
            else if (s.indexOf('MQC1.') === 0) obj = parseStuToken(s);
            else if (/^https?:\/\/[a-z0-9.-]+\.(?:firebasedatabase\.app|firebaseio\.com)/i.test(s)) {
                var nu = normUrl(s);
                if (nu) obj = { u: nu, p: fallbackP };
            }
            if (!obj || !obj.u || !obj.p) { invalid.push(s); return; }
            var k = obj.u + '|' + obj.p;
            if (!seen[k]) {
                seen[k] = true;
                valid.push({ u: obj.u, p: obj.p, raw: s });
            }
        });
        return { valid: valid, invalid: invalid };
    }
    function testFbPool() {
        var pool = getFbPool();
        if (!pool.length) return Promise.resolve({ allOk: false, results: [] });
        return Promise.all(pool.map(function (c, idx) {
            var started = Date.now();
            var tok = 'ok_' + started + '_' + idx;
            var pingUrl = c.u + '/s/' + encodeURIComponent(c.p) + '/_ping_' + idx + '.json';
            return fetch(pingUrl, {
                method: 'PUT',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ t: tok })
            }).then(function (rPut) {
                if (!rPut.ok) throw new Error('Ghi thất bại HTTP ' + rPut.status + ' (kiểm tra Rules .write)');
                return fetch(pingUrl + '?_t=' + Date.now(), { method: 'GET', cache: 'no-store' });
            }).then(function (rGet) {
                if (!rGet.ok) throw new Error('Đọc thất bại HTTP ' + rGet.status);
                return rGet.json();
            }).then(function (val) {
                if (!val || val.t !== tok) throw new Error('Dữ liệu đọc lại không khớp');
                fetch(pingUrl, { method: 'DELETE', cache: 'no-store' }).catch(function () { });
                return { idx: idx + 1, u: c.u, ok: true, ms: Date.now() - started };
            }).catch(function (e) {
                return { idx: idx + 1, u: c.u, ok: false, ms: Date.now() - started, error: (e && e.message) || 'Lỗi mạng' };
            });
        })).then(function (results) {
            return { allOk: results.every(function (x) { return x.ok; }), results: results };
        });
    }
    function saveFbPool(rawText) {
        var parsed = parseFbPoolText(rawText);
        var clean = parsed.valid.map(function (x) { return { u: x.u, p: x.p, raw: x.raw }; });
        lsSet(LS_FB_POOL, clean);
        return { ok: parsed.invalid.length === 0, saved: clean, invalid: parsed.invalid };
    }
    function getFbPool() {
        var out = [], seen = {};
        var pri = effStu();
        if (pri && pri.u && pri.p) {
            seen[pri.u + '|' + pri.p] = true;
            out.push({ u: pri.u, p: pri.p });
        }
        loadFbPoolRaw().forEach(function (x) {
            if (!x || !x.u || !x.p) return;
            var k = x.u + '|' + x.p;
            if (!seen[k]) { seen[k] = true; out.push({ u: x.u, p: x.p }); }
        });
        return out;
    }
    if (typeof window !== 'undefined') window.__LTD_GET_FB_POOL = getFbPool;
    function nextFbIdx() {
        var pool = getFbPool();
        if (!pool.length) return 0;
        var idx = fbPoolCursor % pool.length;
        fbPoolCursor = (fbPoolCursor + 1) % pool.length;
        return idx;
    }
    function pickLiveCfg(idxOverride) {
        var pool = getFbPool();
        if (!pool.length) return null;
        var idx = (typeof idxOverride === 'number' && isFinite(idxOverride)) ? (Math.abs(Math.floor(idxOverride)) % pool.length) : nextFbIdx();
        return pool[idx];
    }
    function parseStuToken(tok) {
        try {
            var raw = b64d(String(tok).replace(/^MQC1\./, '')); var i = raw.lastIndexOf('|');
            if (i < 1) return null;
            var u = normUrl(raw.slice(0, i)), p = raw.slice(i + 1);
            return (u && p.length >= 12) ? { u: u, p: p } : null;
        } catch (e) { return null; }
    }
    function fullCode() {
        if (!S.cfg) return '';
        return 'MQT1.' + b64e(JSON.stringify({ u: S.cfg.u, t: S.cfg.t, p: S.cfg.p }));
    }
    function parseFullCode(code) {
        try {
            var o = JSON.parse(b64d(String(code).trim().replace(/^MQT1\./, '')));
            var u = normUrl(o.u);
            if (u && o.t && String(o.t).length >= 16 && o.p && String(o.p).length >= 12) return { u: u, t: String(o.t), p: String(o.p) };
        } catch (e) { }
        return null;
    }

    (function captureLink() {
        try {
            var p = new URLSearchParams(location.search);
            var cl = p.get('cl');
            if (cl) { var c = parseStuToken(cl); if (c) { c.ts = Date.now(); c.src = 'link'; lsSet(LS_STU, c); } }
            var ct = p.get('ct');
            if (ct) { var tc = parseFullCode(ct); if (tc) lsSet(LS_CFG, tc); }
        } catch (e) { }
    })();

    /* ---------------- mạng ---------------- */
    function base(b) {
        if (b === 't') {
            if (!S.cfg) throw new Error('Chưa có Mã giáo viên (MQT1) trên trình duyệt này.');
            return S.cfg.u + '/t/' + S.cfg.t;
        }
        var c = effStu();
        if (!c) throw new Error('Chưa có kết nối máy chủ.');
        return c.u + '/s/' + c.p;
    }
    function req(method, b, path, body) {
        var q = ''; if (path && path.indexOf('?') >= 0) { q = path.slice(path.indexOf('?')); path = path.slice(0, path.indexOf('?')); }
        var url;
        try { url = base(b) + (path ? '/' + path : '') + '.json' + q; }
        catch (err) { return Promise.reject(err); }
        var opt = { method: method, cache: 'no-store' };
        if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers = { 'Content-Type': 'application/json' }; }
        return fetch(url, opt).then(function (r) {
            if (r.ok) return r.status === 204 ? null : r.json();   /* [CODE157] print=silent -> 204 không có nội dung */
            return r.text().then(function (t) {
                var msg = 'Lỗi máy chủ ' + r.status;
                if (r.status === 401 || r.status === 403) msg = 'Máy chủ từ chối truy cập (kiểm tra lại Rules của Firebase).';
                else if (r.status === 404) msg = 'Không tìm thấy Database (kiểm tra lại URL).';
                throw new Error(msg + (t ? ' ' + t.slice(0, 80) : ''));
            });
        }, function () { throw new Error('Không kết nối được mạng/máy chủ.'); });
    }

    /* ---------------- dữ liệu cục bộ & gắn nhãn tên đề vào kết quả ---------------- */
    function arr(name) { var v = g(name); return Array.isArray(v) ? v : []; }
    function enrichLocalResults() {
        try {
            var R = g('studentResultsByTopic') || {}, T = arr('savedTopics'), byId = {};
            T.forEach(function (t) { if (t && t.id) byId[t.id] = t; });
            var curId = g('currentTopicId'), curSub = ($('quiz-subtitle') && $('quiz-subtitle').textContent || '').trim();
            Object.keys(R).forEach(function (tid) {
                var list = Array.isArray(R[tid]) ? R[tid] : [];
                var tp = byId[tid] || S.pubTopics[enc(tid)] || S.tTopics[enc(tid)];
                list.forEach(function (r) {
                    if (!r) return;
                    if (!r.topicId) r.topicId = tid;
                    if (tp) {
                        if (!r.topicTitle && tp.subtitle) r.topicTitle = tp.subtitle;
                        if (!r.topicSubject && tp.subject) r.topicSubject = tp.subject;
                        if (!r.topicGrade && tp.grade) r.topicGrade = tp.grade;
                    } else if (tid === curId && curSub && curSub !== 'CHƯA CHỌN ĐỀ THI') {
                        if (!r.topicTitle) r.topicTitle = curSub;
                        if (!r.topicSubject) r.topicSubject = g('currentSubject') || '';
                        if (!r.topicGrade) r.topicGrade = g('currentGrade') || '';
                    }
                });
            });
        } catch (e) { }
    }
    function localMap(kind) {
        var m = new Map();
        if (kind === 'topics') arr('savedTopics').forEach(function (t) { if (t && t.id && t.id !== DEFAULT_TOPIC) m.set(t.id, t); });
        else if (kind === 'folders') arr('libraryFolders').forEach(function (f) { if (f && f.id) m.set(f.id, f); });
        else if (kind === 'classes') arr('classesData').forEach(function (c) { if (c && c.id) m.set(c.id, c); });
        else if (kind === 'results') {
            enrichLocalResults();
            var R = g('studentResultsByTopic') || {};
            Object.keys(R).forEach(function (tid) { (Array.isArray(R[tid]) ? R[tid] : []).forEach(function (r) { if (r && r.id) m.set(tid + '|' + r.id, r); }); });
        }
        return m;
    }
    function pubDesired() {
        var m = new Map(), pm = (S.meta.pub || {}), asg = {};
        /* [CODE67] Đề đã giao cho lớp học luôn được đưa lên máy chủ để học sinh mở được */
        arr('classesData').forEach(function (c) { ((c && c.assignments) || []).forEach(function (x) { if (x && x.topicId) asg[x.topicId] = 1; }); });
        arr('savedTopics').forEach(function (t) {
            if (!t || !t.id || t.id === DEFAULT_TOPIC) return;
            if (t.isPublished || pm[t.id] || S.forcePub.has(t.id) || asg[t.id]) {
                if (t.isMinMapDeck && t.minMapRole === 'hs') {
                    var copyHs = Object.assign({}, t, { isPublished: true });
                    delete copyHs.minMapMarkdown;
                    m.set(t.id, copyHs);
                } else {
                    m.set(t.id, t);
                }
            }
        });
        return m;
    }
    /* [CODE75] Thư mục chứa đề đã xuất bản/đã giao (kể cả thư mục cha) -> đưa lên s/pubfolders để học sinh thấy đề đúng thư mục */
    function pubFoldersDesired() {
        var m = new Map(), F = arr('libraryFolders'), T = arr('savedTopics'), byId = {}, need = {};
        F.forEach(function (f) { if (f && f.id) byId[f.id] = f; });
        var pd = pubDesired();
        T.forEach(function (t) {
            if (!t || !t.id || !pd.has(t.id)) return;
            var fid = t.folderId, guard = 0;
            while (fid && byId[fid] && !need[fid] && guard++ < 30) { need[fid] = 1; fid = byId[fid].parentId; }
        });
        Object.keys(need).forEach(function (id) { m.set(id, byId[id]); });
        F.forEach(function (f) { if (f && f.id && f.parentId === '__subjmeta') m.set(f.id, f); });   /* [CODE76] thứ tự các môn học */
        return m;
    }
    function deletedHas(kind, key) {
        if (kind === 'topics') return arr('deletedTopicIds').indexOf(key) >= 0;
        if (kind === 'folders') return arr('deletedFolderIds').indexOf(key) >= 0;
        return false;
    }

    /* ---------------- HỢP NHẤT KẾT QUẢ CỦA CÁC ĐỀ CÙNG TÊN ---------------- */
    function resultSig(r) {
        if (!r) return '';
        return normStr(r.studentName || r.name || '') + '|' + normStr(r.studentClass || r.className || '') + '|' + String(r.submittedTs || r.submittedAt || r.score || '');
    }
    function mergeResultRecordIntoTopic(tid, rec, topicObj) {
        if (!tid || !rec || !rec.id) return false;
        var R = g('studentResultsByTopic');
        if (!R) return false;
        if (!Array.isArray(R[tid])) R[tid] = [];
        var list = R[tid];
        var sig = resultSig(rec);
        var exists = list.some(function (x) {
            if (!x) return false;
            if (x.id === rec.id) return true;
            if (sig && resultSig(x) === sig && Math.abs((x.submittedTs || 0) - (rec.submittedTs || 0)) < 2000) return true;
            return false;
        });
        if (exists) {
            var idx = list.findIndex(function (x) { return x && x.id === rec.id; });
            if (idx >= 0 && !list[idx].detail && rec.detail) { list[idx] = Object.assign({}, rec, { topicId: tid }); return true; }
            return false;
        }
        var copy = Object.assign({}, rec, { topicId: tid });
        if (topicObj) {
            copy.topicTitle = copy.topicTitle || topicObj.subtitle || '';
            copy.topicSubject = copy.topicSubject || topicObj.subject || '';
            copy.topicGrade = copy.topicGrade || topicObj.grade || '';
        }
        list.push(copy);
        list.sort(function (a, b) { return (b.submittedTs || 0) - (a.submittedTs || 0); });
        return true;
    }

    /* Tự động ánh xạ các kết quả bị lệch mã đề (nhưng cùng tên chủ đề) về đúng đề trong Thư viện hiện tại */
    function unifySameTitleResults(ch) {
        var R = g('studentResultsByTopic') || {}, T = arr('savedTopics');
        if (!T.length) return 0;
        var byId = {}, byFull = {}, byTitle = {};
        T.forEach(function (t) {
            if (!t || !t.id) return;
            byId[t.id] = t;
            var fk = topicFullKey(t), tk = topicTitleKey(t);
            if (fk) (byFull[fk] = byFull[fk] || []).push(t);
            if (tk) (byTitle[tk] = byTitle[tk] || []).push(t);
        });
        var moved = 0;
        Object.keys(R).forEach(function (srcTid) {
            var list = Array.isArray(R[srcTid]) ? R[srcTid] : [];
            if (!list.length) return;
            var srcTopic = byId[srcTid] || S.pubTopics[enc(srcTid)] || S.tTopics[enc(srcTid)];
            var sample = list.find(function (r) { return r && r.topicTitle; });
            var fakeTopic = srcTopic || (sample ? { subtitle: sample.topicTitle, subject: sample.topicSubject, grade: sample.topicGrade } : null);
            if (!fakeTopic) return;
            var fk = topicFullKey(fakeTopic), tk = topicTitleKey(fakeTopic);
            var targets = (fk && byFull[fk] && byFull[fk].length) ? byFull[fk] : ((tk && byTitle[tk]) ? byTitle[tk] : []);
            targets.forEach(function (targetTopic) {
                if (!targetTopic || targetTopic.id === srcTid) return;
                list.forEach(function (rec) {
                    if (mergeResultRecordIntoTopic(targetTopic.id, rec, targetTopic)) {
                        moved++;
                        if (ch) { ch.results = true; ch.newRes = (ch.newRes || 0) + 1; }
                    }
                });
            });
        });
        if (moved > 0) S.dirty = true;
        return moved;
    }

    /* ---------------- ĐẨY LÊN ---------------- */
    var BASEOF = { topics: 't', folders: 't', classes: 't', results: 's', pub: 's', pubfolders: 's' };
    function resPath(key) { var i = key.indexOf('|'); return enc(key.slice(0, i)) + '/' + enc(key.slice(i + 1)); }
    function dataPath(kind, key) { return (kind === 'results') ? 'results/' + resPath(key) : kind + '/' + enc(key); }
    function tombPath(kind, key) { return 'del/' + kind + '/' + enc(key); }

    function gradedCount(r) {
        try { var n = 0, a = r && r.detail && r.detail.ans; if (!a) return 0; Object.keys(a).forEach(function (q) { var u = a[q]; if (u && u.type === 'es' && u.status === 'graded') n++; }); return n; } catch (e) { return 0; }
    }
    function gradeNewer(a, b) {
        var ga = gradedCount(a), gb = gradedCount(b);
        if (ga !== gb) return ga > gb;
        return (a && a.updatedAt || 0) > (b && b.updatedAt || 0);
    }
    function reconcileGrades(ch) {
        try { if (window.ESSAY && ESSAY.reconcile && ESSAY.reconcile(false) && ch) ch.results = true; } catch (e) {}
    }

    function collect(kind, desired, entries, allowDelete) {
        if (BASEOF[kind] === 't' && !S.cfg) return;
        var meta = S.meta[kind] || (S.meta[kind] = {});
        desired.forEach(function (obj, key) {
            if (kind === 'results') { try { if (window.ESSAY && ESSAY.sanitize) ESSAY.sanitize(obj); } catch (e) {} }
            var d = JSON.stringify(obj), h = hash(d), m = meta[key];
            if (m && m.h === h) return;
            if (kind === 'results' && m && m.h && !(((obj && obj.updatedAt) || 0) > (m.u || 0))) return;
            var up = {}, size = d.length, ou = (obj && obj.updatedAt) || 0;
            up[dataPath(kind, key)] = { k: key, h: h, ts: SV, d: d };
            if (kind !== 'pub' && kind !== 'pubfolders') up[tombPath(kind, key)] = null;
            entries.push({ b: BASEOF[kind], up: up, size: size, kind: kind, key: key, rev: kind, tid: kind === 'results' ? key.slice(0, key.indexOf('|')) : null, tomb: false, commit: function () { meta[key] = { h: h, rh: h, u: ou }; } });
        });
        if (!allowDelete) return;
        var keys = Object.keys(meta);
        if (kind === 'classes' && desired.size === 0 && keys.length >= 3) { S.meta[kind] = {}; delete S.meta.rev['t:classes']; S.again = true; return; }
        keys.forEach(function (key) {
            if (desired.has(key)) return;
            if (kind === 'classes' && meta[key] && meta[key].alias) return;   /* [CODE72] bản đã gộp: không xóa lớp của máy khác trên máy chủ */
            if ((kind === 'topics' || kind === 'folders') && !deletedHas(kind, key)) return;
            if (kind === 'results' && !resDeleted(key)) return;
            var up = {};
            up[dataPath(kind, key)] = null;
            if (kind !== 'pub' && kind !== 'pubfolders') up[tombPath(kind, key)] = { k: key, ts: SV };
            entries.push({ b: BASEOF[kind], up: up, size: 100, kind: kind, key: key, rev: kind, tid: kind === 'results' ? key.slice(0, key.indexOf('|')) : null, tomb: (kind !== 'pub' && kind !== 'pubfolders'), commit: function () { delete meta[key]; unmarkResDeleted(key); } });
        });
    }

    function sendEntries(entries) {
        if (!entries.length) return Promise.resolve(0);
        var byBase = { s: [], t: [] };
        entries.forEach(function (e) { if (byBase[e.b]) byBase[e.b].push(e); });
        var chain = Promise.resolve(), n = 0;
        /* [CODE60] Ưu tiên đẩy nhánh 's' (kết quả & đề giao học sinh) trước, và giảm kích thước mỗi gói xuống 800KB để không bị nghẽn */
        ['s', 't'].forEach(function (b) {
            var list = byBase[b]; if (!list.length) return;
            if (b === 't' && !S.cfg) return;
            var batches = [], cur = [], sz = 0;
            list.forEach(function (e) { if (cur.length && sz + e.size > 800000) { batches.push(cur); cur = []; sz = 0; } cur.push(e); sz += e.size; });
            if (cur.length) batches.push(cur);
            batches.forEach(function (batch, bi) {
                chain = chain.then(function () {
                    var body = {};
                    batch.forEach(function (e) { Object.keys(e.up).forEach(function (p) { body[p] = e.up[p]; }); });
                    if (bi === batches.length - 1) {
                        batch.forEach(function (e) {
                            if (e.rev === 'results') body['rev/results/' + enc(e.tid)] = SV; else body['rev/' + e.rev] = SV;
                            if (e.tomb) body['rev/del'] = SV;
                        });
                    }
                    return req('PATCH', b, '', body).then(function () { batch.forEach(function (e) { e.commit(); n++; }); });
                });
            });
        });
        return chain.then(function () { saveMeta(); return n; });
    }

    // [MT-19A-fix] Khi da gan link GAS #1 (khong phai che do 'firebase' thuan), ngung day/keo t/topics & t/folders len Firebase de tiet kiem & chong trung
    function isDriveLibManaged() {
        try {
            if (!window.GasBridge || typeof window.GasBridge.getConfig !== 'function') return false;
            var gCfg = window.GasBridge.getConfig();
            return !!(gCfg && gCfg.mode !== 'firebase' && Array.isArray(gCfg.urls) && gCfg.urls.length > 0);
        } catch (e) { return false; }
    }

    function pushTeacher() {
        if (isDriveLibManaged()) return Promise.resolve(0);
        var entries = [];
        collect('results', localMap('results'), entries, true);
        collect('pub', pubDesired(), entries, true);
        collect('pubfolders', pubFoldersDesired(), entries, true);
        if (S.cfg) {
            collect('topics', localMap('topics'), entries, true);
            collect('folders', localMap('folders'), entries, true);
            collect('classes', localMap('classes'), entries, true);
        }
        return sendEntries(entries);
    }
    function pushStudent() {
        if (isDriveLibManaged()) return Promise.resolve(0);
        var entries = [];
        collect('results', localMap('results'), entries, false);
        return sendEntries(entries);
    }

    /* ---------------- KÉO VỀ ---------------- */
    function parseEnv(env) { try { return JSON.parse(env.d); } catch (e) { return null; } }
    function revChanged(name, val) { return val !== undefined && val !== null && S.meta.rev[name] !== val; }

    function mergeClass(a, b) {
        var out = Object.assign({}, b);
        if (!out.subject && a && a.subject) out.subject = a.subject;   /* [CODE82] giữ môn học của lớp khi gộp */
        function nm(s) { return String(s && s.name || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); }
        /* [CODE79] Học sinh đã bị xóa / đã rời lớp (dấu vết "removed") không được gộp ngược lại từ máy khác.
           Lọc TRƯỚC khi gộp để học sinh được thêm lại sau đó (id mới, addedAt mới hơn) vẫn được giữ. */
        var rmAll = [], rmSeen = {};
        (b.removed || []).concat(a.removed || []).forEach(function (t) {
            if (!t) return; var kk = (t.id || '') + '|' + (t.nm || '');
            if (rmSeen[kk] === undefined) { rmSeen[kk] = rmAll.length; rmAll.push(t); }
            else if ((t.ts || 0) > (rmAll[rmSeen[kk]].ts || 0)) rmAll[rmSeen[kk]] = t;
        });
        function stTs(s) { if (s && s.addedAt) return s.addedAt; var mm = /^st_([0-9a-z]{8})/.exec(String(s && s.id || '')); return mm ? (parseInt(mm[1], 36) || 0) : 0; }
        function alive(s) { var n0 = nm(s), t0 = stTs(s); return !rmAll.some(function (t) { return (t.id === s.id || (t.nm && t.nm === n0)) && (t.ts || 0) >= t0; }); }
        var st = (b.students || []).filter(alive), seenId = new Set(st.map(function (s) { return s.id; })), seenNm = new Set(st.map(nm));
        (a.students || []).filter(alive).forEach(function (s) { if (!seenId.has(s.id) && !seenNm.has(nm(s))) st.push(s); });
        if (rmAll.length) out.removed = rmAll.slice(-200);
        var as = (b.assignments || []).slice(), seenA = new Set(as.map(function (x) { return x.id; }));
        (a.assignments || []).forEach(function (x) { if (!seenA.has(x.id)) as.push(x); });
        /* [CODE72] Cùng một đề giao ở hai máy (khác mã) -> chỉ giữ bản giao mới nhất */
        var byT = {}, as2 = [];
        as.forEach(function (x) {
            var t = x && x.topicId; if (!t) { as2.push(x); return; }
            var p = byT[t];
            if (!p) { byT[t] = x; as2.push(x); }
            else if ((x.assignedAt || 0) > (p.assignedAt || 0)) { as2[as2.indexOf(p)] = x; byT[t] = x; }
        });
        out.students = st; out.assignments = as2;
        return out;
    }
    function resolve(kind, local, remote) {
        if (kind === 'classes') return mergeClass(local, remote);
        if (kind === 'results') {
            if (gradeNewer(local, remote)) return local;
            if (gradeNewer(remote, local)) return remote;
        }
        if ((local.updatedAt || 0) > (remote.updatedAt || 0)) return local;
        return remote;
    }

    function applyItem(kind, key, obj, ch) {
        if (isDriveLibManaged() && (kind === 'topics' || kind === 'folders')) return;
        if (kind === 'topics') {
            S.tTopics[enc(key)] = obj;
            var T = g('savedTopics'), i = T.findIndex(function (t) { return t && t.id === key; });
            if (i >= 0) T[i] = obj;
            else {
                var fk = topicFullKey(obj);
                var sameIdx = fk ? T.findIndex(function (t) { return t && topicFullKey(t) === fk; }) : -1;
                if (sameIdx < 0) T.push(obj);
                else if ((obj.updatedAt || 0) > (T[sameIdx].updatedAt || 0)) {
                    /* Giữ đề hiện tại nhưng nhớ đề cùng tên để gộp kết quả */
                    T[sameIdx].questions = obj.questions || T[sameIdx].questions;
                }
            }
            try { markTopicLocallyModified(key); } catch (e) { }
            var D = g('deletedTopicIds'); if (Array.isArray(D) && D.indexOf(key) >= 0) { (0, eval)('deletedTopicIds = deletedTopicIds.filter(function(x){return x!==' + JSON.stringify(key) + '})'); }
        } else if (kind === 'folders') {
            var F = g('libraryFolders'), j = F.findIndex(function (f) { return f && f.id === key; });
            if (j >= 0) {
                F[j] = obj;
            } else {
                var normF2 = function (s) { return String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); };
                var dupF = F.find(function (f) {
                    if (!f || !f.id) return false;
                    return normF2(f.subject || '') === normF2(obj.subject || '') &&
                        String(f.parentId || '') === String(obj.parentId || '') &&
                        normF2(f.name || '') === normF2(obj.name || '');
                });
                if (!dupF) F.push(obj);
            }
            var DF = g('deletedFolderIds'); if (Array.isArray(DF) && DF.indexOf(key) >= 0) { (0, eval)('deletedFolderIds = deletedFolderIds.filter(function(x){return x!==' + JSON.stringify(key) + '})'); }
        } else if (kind === 'classes') {
            var C = g('classesData'), k = C.findIndex(function (c) { return c && c.id === key; });
            if (!Array.isArray(obj.students)) obj.students = []; if (!Array.isArray(obj.assignments)) obj.assignments = [];
            if (k >= 0) C[k] = obj;
            else {
                /* [CODE72] Lớp cùng tên (tạo riêng ở máy khác / trang GitHub) -> gộp vào lớp hiện có thay vì tạo lớp trùng */
                var kk = C.findIndex(function (c) {
                    if (!c || c.id === key || normStr(c.name) !== normStr(obj.name)) return false;
                    var g1 = normStr(c.grade), g2 = normStr(obj.grade);
                    return !g1 || !g2 || g1 === g2;
                });
                if (kk >= 0) {
                    var mg = mergeClass(C[kk], obj); mg.id = C[kk].id; C[kk] = mg;
                    S.lastAlias = mg.id; S.dirty = true; ch[kind] = true; return;
                }
                C.push(obj);
            }
        } else if (kind === 'results') {
            try { if (window.ESSAY && ESSAY.sanitize) ESSAY.sanitize(obj); } catch (e) {}
            var tid = key.slice(0, key.indexOf('|')), R = g('studentResultsByTopic');
            if (!Array.isArray(R[tid])) R[tid] = [];
            var x = R[tid].findIndex(function (r) { return r && r.id === obj.id; });
            if (x >= 0) R[tid][x] = obj; else { R[tid].push(obj); ch.newRes = (ch.newRes || 0) + 1; }
            R[tid].sort(function (a, b) { return (b.submittedTs || 0) - (a.submittedTs || 0); });
        }
        ch[kind] = true;
    }
    function removeItem(kind, key, ch) {
        if (isDriveLibManaged() && (kind === 'topics' || kind === 'folders')) return;
        if (kind === 'topics') {
            var T = g('savedTopics'); var i = T.findIndex(function (t) { return t && t.id === key; }); if (i >= 0) T.splice(i, 1);
            (0, eval)('deletedTopicIds = Array.from(new Set(deletedTopicIds.concat([' + JSON.stringify(key) + '])))');
        } else if (kind === 'folders') {
            var F = g('libraryFolders'); var j = F.findIndex(function (f) { return f && f.id === key; }); if (j >= 0) F.splice(j, 1);
            (0, eval)('deletedFolderIds = Array.from(new Set(deletedFolderIds.concat([' + JSON.stringify(key) + '])))');
        } else if (kind === 'classes') {
            var C = g('classesData'); var k = C.findIndex(function (c) { return c && c.id === key; }); if (k >= 0) C.splice(k, 1);
        } else if (kind === 'results') {
            var tid = key.slice(0, key.indexOf('|')), rid = key.slice(key.indexOf('|') + 1), R = g('studentResultsByTopic');
            if (Array.isArray(R[tid])) R[tid] = R[tid].filter(function (r) { return !(r && r.id === rid); });
        }
        ch[kind] = true;
    }

    function processKind(kind, remote, tomb, ch) {
        var meta = S.meta[kind] || (S.meta[kind] = {});
        var local = localMap(kind);
        Object.keys(remote || {}).forEach(function (ek) {
            var env = remote[ek]; if (!env || !env.k || typeof env.d !== 'string') return;
            var key = env.k, lo = local.get(key), m = meta[key];
            if (!lo) {
                if (deletedHas(kind, key)) return;
                if (kind === 'classes' && m && m.alias) {
                    /* [CODE72] Lớp này đã được gộp vào lớp cùng tên ở máy này: mỗi lần bản kia thay đổi thì gộp lại */
                    if (m.rh === env.h) return;
                    var oa = parseEnv(env); if (!oa) return;
                    if (!local.get(m.alias)) { delete meta[key]; return; }
                    S.lastAlias = null; applyItem(kind, key, oa, ch);
                    meta[key] = { h: m.h, rh: env.h, alias: m.alias }; return;
                }
                if (m && kind !== 'topics' && kind !== 'folders' && !(kind === 'results' && !resDeleted(key))) return;
                var o = parseEnv(env); if (!o) return;
                S.lastAlias = null;
                applyItem(kind, key, o, ch);
                meta[key] = { h: hash(JSON.stringify(o)), rh: env.h };
                if (kind === 'classes' && S.lastAlias) meta[key].alias = S.lastAlias;
                return;
            }
            if (kind === 'results' && lo && !lo.detail) {
                S.detailTried = S.detailTried || {};
                if (!S.detailTried[key]) { S.detailTried[key] = 1; var ro0 = parseEnv(env); if (ro0 && ro0.detail) { applyItem(kind, key, ro0, ch); meta[key] = { h: hash(JSON.stringify(ro0)), rh: env.h }; return; } }
            }
            if (m && m.rh === env.h) return;
            var lh = hash(JSON.stringify(lo));
            if (lh === env.h) { meta[key] = { h: lh, rh: env.h }; return; }
            var ro = parseEnv(env); if (!ro) return;
            var localChanged = !m || lh !== m.h;
            if (!localChanged) { applyItem(kind, key, ro, ch); meta[key] = { h: hash(JSON.stringify(ro)), rh: env.h }; return; }
            var win = resolve(kind, lo, ro);
            S.dirty = true;
            if (win === ro) { applyItem(kind, key, ro, ch); meta[key] = { h: hash(JSON.stringify(ro)), rh: env.h }; }
            else {
                if (win !== lo) applyItem(kind, key, win, ch);
                meta[key] = { h: '', rh: env.h };
            }
        });
        Object.keys(tomb || {}).forEach(function (ek) {
            var tb = tomb[ek]; if (!tb || !tb.k) return;
            var key = tb.k, lo = local.get(key), m = meta[key];
            if (!lo) { delete meta[key]; return; }
            if (!m) {
                if ((kind === 'topics' || kind === 'folders') && (lo.updatedAt || 0) <= (tb.ts || 0)) { removeItem(kind, key, ch); }
                return;
            }
            if (hash(JSON.stringify(lo)) === m.h) { removeItem(kind, key, ch); delete meta[key]; }
        });
    }

    function pullTeacher() {
        if (isDriveLibManaged()) return Promise.resolve({});
        var ch = {};
        S.pullErr = null;
        var pT = S.cfg ? req('GET', 't', 'rev').catch(function () { return {}; }) : Promise.resolve({});
        var pS = req('GET', 's', 'rev').catch(function () { return {}; });
        return Promise.all([pT, pS]).then(function (revs) {
            var rt = revs[0] || {}, rs = revs[1] || {};
            var needDelT = S.cfg && revChanged('t:del', rt.del), needDelS = revChanged('s:del', rs.del);
            var delT = null, delS = null;
            var p0 = needDelT ? req('GET', 't', 'del').then(function (d) { delT = d || {}; }, function () { }) : Promise.resolve();
            var p1 = needDelS ? req('GET', 's', 'del').then(function (d) { delS = d || {}; }, function () { }) : Promise.resolve();
            return Promise.all([p0, p1]).then(function () {
                var jobs = [];
                if (S.cfg) {
                    (isDriveLibManaged() ? [] : ['topics', 'folders', 'classes']).forEach(function (kind) {
                        /* [CODE74] Phục hồi khi localStorage bị xóa/không đầy đủ nhưng metadata đồng bộ cũ vẫn còn.
                           Trước đây chỉ nhìn revision Firebase; nếu revision không đổi, máy mới hoặc máy bị mất
                           dữ liệu sẽ bỏ qua GET và tiếp tục hiển thị danh sách rỗng. */
                        var localCount = localMap(kind).size;
                        var expectedCount = Number((S.meta.localCount || {})[kind] || 0);
                        var recoveryRev = (S.meta.recoveryRev || {})[kind];
                        var needsRecovery = localCount < expectedCount ||
                            (localCount === 0 && rt[kind] !== undefined && recoveryRev !== rt[kind]);
                        if (revChanged('t:' + kind, rt[kind]) || needDelT || needsRecovery) {
                            jobs.push(function () {
                                return req('GET', 't', kind).then(function (remote) {
                                    var tomb = delT ? (delT[kind] || {}) : {};
                                    processKind(kind, remote || {}, tomb, ch);
                                    if (rt[kind] !== undefined) S.meta.rev['t:' + kind] = rt[kind];
                                    S.meta.localCount = S.meta.localCount || {};
                                    S.meta.recoveryRev = S.meta.recoveryRev || {};
                                    S.meta.localCount[kind] = localMap(kind).size;
                                    if (rt[kind] !== undefined) S.meta.recoveryRev[kind] = rt[kind];
                                }, function (e) {
                                    /* [CODE75] Không cập nhật revision khi GET thất bại, nhưng KHÔNG chặn các nhánh khác và việc đẩy đề/kết quả lên máy chủ */
                                    S.pullErr = S.pullErr || e;
                                });
                            });
                        }
                    });
                }
                /* [CODE60] Luôn đọc s/pub để vừa nạp đề đã giao về máy GitHub, vừa biết tên các đề tương ứng với kết quả */
                if (revChanged('s:pub', rs.pub) || S.meta.pub === undefined || !Object.keys(S.pubTopics).length) {
                    jobs.push(function () {
                        return req('GET', 's', 'pub').then(function (pub) {
                            var old = S.meta.pub || {}, pm = {}, T = g('savedTopics');
                            Object.keys(pub || {}).forEach(function (e) {
                                var env = pub[e]; if (!env || !env.k) return;
                                pm[env.k] = old[env.k] || { h: env.h, rh: env.h };
                                var o = parseEnv(env);
                                if (o && o.id) {
                                    S.pubTopics[enc(o.id)] = o;
                                    if (!deletedHas('topics', o.id) && Array.isArray(T)) {
                                        var idx = T.findIndex(function (t) { return t && t.id === o.id; });
                                        var fk = topicFullKey(o);
                                        var sameIdx = fk ? T.findIndex(function (t) { return t && topicFullKey(t) === fk; }) : -1;
                                        if (idx < 0 && sameIdx < 0) { T.push(o); ch.topics = true; }
                                    }
                                }
                            });
                            S.meta.pub = pm;
                            if (rs.pub !== undefined) S.meta.rev['s:pub'] = rs.pub;
                        }, function () { });
                    });
                }
                var resRev = rs.results || {};
                Object.keys(resRev).forEach(function (etid) {
                    if (revChanged('s:results:' + etid, resRev[etid]) || needDelS) {
                        jobs.push(function () {
                            return req('GET', 's', 'results/' + etid).then(function (remote) {
                                var flat = {};
                                Object.keys(remote || {}).forEach(function (er) { var env = remote[er]; if (env && env.k) flat[er] = env; });
                                var tomb = {};
                                if (delS && delS.results) Object.keys(delS.results).forEach(function (ek) { var tb = delS.results[ek]; if (tb && tb.k && tb.k.slice(0, tb.k.indexOf('|')) && enc(tb.k.slice(0, tb.k.indexOf('|'))) === etid) tomb[ek] = tb; });
                                processKind('results', flat, tomb, ch);
                                S.meta.rev['s:results:' + etid] = resRev[etid];
                            }, function () { });
                        });
                    }
                });
                if (delS && delS.results) {
                    jobs.push(function () { processKind('results', {}, delS.results, ch); return Promise.resolve(); });
                }
                var chain = Promise.resolve();
                jobs.forEach(function (j) { chain = chain.then(j); });
                return chain;
            }).then(function () {
                if (needDelT && rt.del !== undefined) S.meta.rev['t:del'] = rt.del;
                if (needDelS && rs.del !== undefined) S.meta.rev['s:del'] = rs.del;
                unifySameTitleResults(ch);
            });
        }).then(function () { return ch; });
    }

    function pullStudent() {
        if (isDriveLibManaged()) {
            if (window.GasBridge && typeof window.GasBridge.pullPublishedForStudent === 'function') {
                return window.GasBridge.pullPublishedForStudent().then(function () { return {}; }).catch(function () { return {}; });
            }
            return Promise.resolve({});
        }
        var ch = {};
        return req('GET', 's', 'rev').then(function (rs) {
            rs = rs || {};
            var T0 = g('savedTopics') || [], seen0 = S.meta.stuPubSeen || {};
            /* [CODE75] Nếu bộ nhớ máy bị thiếu đề đã tải trước đó thì tải lại, không chỉ nhìn số hiệu phiên bản */
            var missing = Object.keys(seen0).some(function (id) { return !T0.some(function (t) { return t && t.id === id; }); });
            var F0 = g('libraryFolders') || [], fseen0 = S.meta.stuFolSeen || {};
            var fmissing = Object.keys(fseen0).some(function (id) { return !F0.some(function (f) { return f && f.id === id; }); });
            var chain = Promise.resolve();
            if (revChanged('s:pub', rs.pub) || !S.meta.stuPubSeen || missing) {
                chain = chain.then(function () {
                    return req('GET', 's', 'pub?cb=' + Date.now()).then(function (pub) {
                        pub = pub || {};
                        var T = g('savedTopics'), seen = {};
                        Object.keys(pub).forEach(function (e) {
                            var env = pub[e]; if (!env || !env.k) return;
                            var o = parseEnv(env); if (!o || !o.id) return;
                            if (o.isMinMapDeck && o.minMapRole === 'hs') o.isPublished = true;
                            seen[o.id] = true;
                            S.pubTopics[enc(o.id)] = o;
                            var i = T.findIndex(function (t) { return t && t.id === o.id; });
                            if (i < 0) { T.push(o); ch.topics = true; }
                            else if ((o.updatedAt || 0) >= (T[i].updatedAt || 0) && JSON.stringify(T[i]) !== env.d) { T[i] = o; ch.topics = true; }
                        });
                        var prev = S.meta.stuPubSeen || {};
                        Object.keys(prev).forEach(function (id) {
                            if (!seen[id]) {
                                var i = T.findIndex(function (t) { return t && t.id === id; });
                                if (i >= 0 && !(S.meta.topics && S.meta.topics[id])) { T.splice(i, 1); ch.topics = true; }
                            }
                        });
                        S.meta.stuPubSeen = seen;
                        if (rs.pub !== undefined) S.meta.rev['s:pub'] = rs.pub;
                    });
                });
            }
            if (revChanged('s:pubfolders', rs.pubfolders) || !S.meta.stuFolSeen || fmissing) {
                chain = chain.then(function () {
                    return req('GET', 's', 'pubfolders?cb=' + Date.now()).then(function (data) {
                        data = data || {};
                        var F = g('libraryFolders'), seen = {};
                        Object.keys(data).forEach(function (e) {
                            var env = data[e]; if (!env || !env.k) return;
                            var o = parseEnv(env); if (!o || !o.id) return;
                            seen[o.id] = true;
                            var i = F.findIndex(function (f) { return f && f.id === o.id; });
                            if (i < 0) { F.push(o); ch.folders = true; }
                            else if (JSON.stringify(F[i]) !== JSON.stringify(o)) { F[i] = o; ch.folders = true; }
                        });
                        var prev = S.meta.stuFolSeen || {};
                        Object.keys(prev).forEach(function (id) {
                            if (!seen[id]) { var i = F.findIndex(function (f) { return f && f.id === id; }); if (i >= 0) { F.splice(i, 1); ch.folders = true; } }
                        });
                        S.meta.stuFolSeen = seen;
                        if (rs.pubfolders !== undefined) S.meta.rev['s:pubfolders'] = rs.pubfolders;
                    });
                });
            }
            return chain;
        }).then(function () { return ch; });
    }

    /* [CODE75] Thanh trạng thái của học sinh trong Thư viện: số đề, giờ cập nhật, mã kho; nút cập nhật; ô dán mã khi chưa kết nối */
    function storeId() { var c = effStu(); return c ? hash(c.u + '|' + c.p).slice(0, 6) : ''; }
    function stuLine() {
        var i = S.stuInfo || {};
        if (i.err) return '⚠️ Chưa cập nhật được (' + esc(i.err) + '). Bấm “Cập nhật đề” để thử lại. • kho ' + storeId();
        if (!i.ts) return '⏳ Đang tải đề từ máy chủ... • kho ' + storeId();
        return '☁️ Đã cập nhật lúc ' + fmtTime(i.ts) + ' • ' + (i.topics || 0) + ' đề đã xuất bản • kho ' + storeId();
    }
    function updateStuLine() { var el = $('stu-sync-line'); if (el) el.innerHTML = stuLine(); }
    function studentBannerHtml() {
        if (!isStu()) return '';
        var box = 'margin:0 0 12px 0;padding:10px 14px;border-radius:14px;font-weight:800;font-size:14px;line-height:1.5;';
        if (isDriveLibManaged() && window.GasBridge && typeof window.GasBridge.getStuPullStatus === 'function') {
            var st = window.GasBridge.getStuPullStatus();
            if (!st) return '<div style="' + box + 'background:#eff6ff;border:2px solid #bfdbfe;color:#1d4ed8">⏳ Đang đồng bộ danh sách bài từ Google Drive...</div>';
            if (st.ok) return '<div style="' + box + 'background:#ecfdf5;border:2px solid #6ee7b7;color:#047857">✅ Đã đồng bộ ' + (st.count || 0) + ' bài xuất bản từ Google Drive</div>';
            return '<div style="' + box + 'background:#fef2f2;border:2px solid #fca5a5;color:#b91c1c">⚠️ Đồng bộ Google Drive: ' + esc(st.error || 'Chưa có dữ liệu') + '</div>';
        }
        if (!effStu()) {
            if (window.GasBridge && window.GasBridge.isGasEnabled && window.GasBridge.isGasEnabled()) {
                return '<div style="' + box + 'background:#ecfdf5;border:2px solid #6ee7b7;color:#047857">✅ Đã kết nối máy chủ Google Sheets (Hướng A).</div>';
            }
            return '<div style="' + box + 'background:#fffbeb;border:2px solid #f59e0b;color:#92400e">⚠️ Máy này chưa kết nối với giáo viên nên có thể <u>không thấy đề mới</u>. Hãy mở link/QR giáo viên gửi, hoặc dán link/mã (bắt đầu bằng <b>MQC1.</b>) vào ô dưới:' +
                '<textarea id="stu-code" rows="2" style="width:100%;margin-top:6px;border:2px solid #fbbf24;border-radius:10px;padding:6px 10px;font-weight:700;font-size:13px" placeholder="Dán link hoặc mã MQC1..."></textarea>' +
                '<button type="button" onclick="CloudSync.studentConnect()" style="margin-top:6px;padding:8px 20px;border-radius:10px;font-weight:900;color:#fff;background:#059669">Kết nối</button><span id="stu-conn-msg" style="margin-left:10px;color:#b91c1c"></span></div>';
        }
        /* [CODE77] Đã kết nối: không hiện thanh trạng thái nữa (máy tự đồng bộ nền). Chỉ cảnh báo khi chưa kết nối. */
        return '';
    }
    function studentRefresh() {
        S.meta.rev = {}; delete S.meta.stuPubSeen; delete S.meta.stuFolSeen;
        S.stuInfo = {}; updateStuLine();
        S.remoteCfgBusy = false; fetchRemoteConfig();
        clearTimeout(S.timer); S.dirty = true; sync();
    }
    function studentConnect() {
        var el = $('stu-code'), v = el ? el.value : '';
        if (setStudentToken(v)) { try { if (typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) { } }
        else { var m = $('stu-conn-msg'); if (m) m.textContent = 'Mã/link không hợp lệ.'; }
    }

    /* ---------------- áp dụng & vẽ lại giao diện ---------------- */
    var orig = {};
    function persist(ch) {
        S.applying = true;
        try {
            if (ch.topics && orig.saveToStorage) orig.saveToStorage();
            if (ch.folders && orig.saveFolders) orig.saveFolders();
            if (ch.classes && orig.cmSave) orig.cmSave();
            if (ch.results && orig.saveStudentResultsToStorage) orig.saveStudentResultsToStorage();
        } catch (e) { }
        S.applying = false;
    }
    function refreshUI(ch) {
        try {
            if (typeof window.renderLibraryList === 'function' && (ch.topics || ch.folders || ch.results)) window.renderLibraryList();
            var cm = $('class-modal');
            if ((ch.classes || ch.results) && typeof window.cmRender === 'function' && cm && !cm.classList.contains('hidden')) window.cmRender();
            var rm = $('results-modal');
            if (ch.results && typeof window.renderResultsModalContent === 'function' && rm && !rm.classList.contains('hidden')) repaintResults();
            if (typeof window.updateLibraryCountersUI === 'function') window.updateLibraryCountersUI();
        } catch (e) { }
    }

    /* ---------------- vòng đồng bộ ---------------- */
    function schedule(fast, noDirty) {
        if (!noDirty) S.dirty = true;
        if (!(teacherReady() || studentReady())) return;
        if (S.applying) return;
        clearTimeout(S.timer);
        S.timer = setTimeout(function () { sync(); }, fast ? 400 : 1500);
        updateBtn();
    }
    function resDeleted(key) { return ((S.meta && S.meta.delRes) || []).indexOf(key) >= 0; }
    function unmarkResDeleted(key) { var a = (S.meta && S.meta.delRes) || [], i = a.indexOf(key); if (i >= 0) a.splice(i, 1); }
    function noteResultDeleted(tid, rid) {
        if (!S.meta) return;
        if (!S.meta.delRes) S.meta.delRes = [];
        var k = tid + '|' + rid; if (S.meta.delRes.indexOf(k) < 0) S.meta.delRes.push(k);
        saveMeta(); S.dirty = true; schedule(true);
    }

    function repaintResults() {
        try {
            var rm = $('results-modal');
            if (rm && !rm.classList.contains('hidden') && typeof window.renderResultsModalContent === 'function') {
                window.renderResultsModalContent();
                var container = $('results-list-container');
                if (container && S.hint && S.hint.showBanner && !$('cloud-results-banner')) {
                    var div = document.createElement('div');
                    div.id = 'cloud-results-banner';
                    div.innerHTML = hintHtml();
                    container.insertBefore(div, container.firstChild);
                }
            }
        } catch (e) { }
    }

    function hintHtml() {
        if (isStu()) return '';
        var box = function (c, inner, isRaw) {
            return '<div id="cloud-results-banner" style="margin:12px auto;max-width:780px;padding:12px 16px;border-radius:14px;text-align:left;font-weight:700;font-size:14px;line-height:1.55;white-space:pre-wrap;' + c + '">' + (isRaw ? inner : esc(inner)) + '</div>';
        };
        var where = (location.protocol === 'file:') ? 'file trên máy tính' : location.host;
        if (!teacherReady()) return box('background:#fef2f2;color:#b91c1c;border:2px solid #fca5a5', '⚠️ Nơi này (' + where + ') CHƯA bật ĐỒNG BỘ nên không nhận được kết quả của học sinh.\nHãy vào: Thư viện → ☁️ ĐỒNG BỘ → dán "Mã kết nối" lấy từ máy đã bật đồng bộ.');
        if (S.hintBusy) return box('background:#eff6ff;color:#1d4ed8;border:2px solid #93c5fd', '⏳ Đang hỏi máy chủ & đối chiếu kết quả...');
        if (S.hint) {
            var st = S.hint.ok ? 'background:#ecfdf5;color:#047857;border:2px solid #6ee7b7' : 'background:#fffbeb;color:#92400e;border:2px solid #fcd34d';
            if (S.hint.rawHtml) return box(st, S.hint.rawHtml, true);
            return box(st, S.hint.text, false);
        }
        return '';
    }

    /* [CODE60] Gộp kết quả từ 1 nhánh khác mã (etid) trên máy chủ vào đề hiện tại (targetTid) chỉ với 1 cú bấm */
    function adoptOrphanResults(etid, targetTid) {
        if (!etid || !targetTid) return;
        var T = arr('savedTopics'), curTopic = T.find(function (t) { return t && t.id === targetTid; });
        var cached = S.orphanCache[etid];
        var p = cached ? Promise.resolve(cached) : req('GET', 's', 'results/' + etid).then(function (remote) {
            var recs = [];
            Object.keys(remote || {}).forEach(function (er) { var env = remote[er]; if (env && env.d) { var o = parseEnv(env); if (o) recs.push(o); } });
            return recs;
        });
        p.then(function (recs) {
            var added = 0;
            (recs || []).forEach(function (r) {
                if (mergeResultRecordIntoTopic(targetTid, r, curTopic)) added++;
            });
            var ch = { results: true, newRes: added };
            persist(ch); saveMeta(); S.dirty = true;
            S.hint = { ok: true, text: '✅ Đã gộp thành công ' + recs.length + ' kết quả vào đề "' + (curTopic ? curTopic.subtitle : targetTid) + '"!' };
            repaintResults(); refreshUI(ch);
            schedule(true);
            toast('✅ Đã gộp ' + recs.length + ' kết quả học sinh vào đề này!');
        }).catch(function (e) {
            toast('⚠️ Lỗi khi gộp kết quả: ' + msgOf(e));
        });
    }

    /* [CODE60] Hỏi máy chủ NGAY về kết quả của đề đang mở + Tự động tìm & gộp kết quả từ các bản sao cùng tên của đề */
    function refreshResultsNow(tid) {
        if (!tid || isStu()) return Promise.resolve();
        if (!teacherReady()) { S.hint = null; repaintResults(); return Promise.resolve(); }
        S.hintBusy = true; S.hint = null; repaintResults();
        var etid = enc(tid), T = arr('savedTopics');
        var curTopic = T.find(function (x) { return x && x.id === tid; });
        var curTitleKey = topicTitleKey(curTopic);

        /* Đảm bảo đã có danh sách đề trên s/pub và t/topics để đối chiếu tên đề chính xác */
        var prepPub = Object.keys(S.pubTopics).length ? Promise.resolve() : req('GET', 's', 'pub').then(function (pub) {
            Object.keys(pub || {}).forEach(function (k) { var o = pub[k] && parseEnv(pub[k]); if (o && o.id) S.pubTopics[enc(o.id)] = o; });
        }, function () { });
        var prepT = (S.cfg && !Object.keys(S.tTopics).length) ? req('GET', 't', 'topics').then(function (tp) {
            Object.keys(tp || {}).forEach(function (k) { var o = tp[k] && parseEnv(tp[k]); if (o && o.id) S.tTopics[enc(o.id)] = o; });
        }, function () { }) : Promise.resolve();

        return Promise.all([prepPub, prepT]).then(function () {
            return req('GET', 's', 'results?shallow=true');
        }).then(function (tops) {
            var allEtids = Object.keys(tops || {});
            if (allEtids.indexOf(etid) < 0) allEtids.unshift(etid);
            var autoMerged = 0, directCount = 0, otherBranches = [];

            return allEtids.reduce(function (chain, e) {
                return chain.then(function () {
                    return req('GET', 's', 'results/' + e).then(function (remote) {
                        var flat = {}, recs = [];
                        Object.keys(remote || {}).forEach(function (er) {
                            var env = remote[er];
                            if (env && env.k) {
                                flat[er] = env;
                                var o = parseEnv(env);
                                if (o) recs.push(o);
                            }
                        });
                        if (!recs.length) return;
                        var ch = {};
                        processKind('results', flat, {}, ch);

                        if (e === etid) {
                            directCount += recs.length;
                            return;
                        }

                        /* Kiểm tra xem nhánh e có cùng tên chủ đề với đề đang mở (curTopic) không */
                        var knownTopic = T.find(function (x) { return x && enc(x.id) === e; }) || S.pubTopics[e] || S.tTopics[e];
                        var sampleWithTitle = recs.find(function (r) { return r && r.topicTitle; });
                        var branchTitle = knownTopic ? knownTopic.subtitle : (sampleWithTitle ? sampleWithTitle.topicTitle : '');
                        var branchTitleKey = normStr(branchTitle);

                        if (curTitleKey && branchTitleKey && curTitleKey === branchTitleKey) {
                            /* TRÙNG TÊN ĐỀ -> Tự động gộp ngay vào đề đang mở! */
                            recs.forEach(function (r) {
                                if (mergeResultRecordIntoTopic(tid, r, curTopic)) autoMerged++;
                            });
                            directCount += recs.length;
                            return;
                        }

                        S.orphanCache[e] = recs;
                        otherBranches.push({
                            etid: e,
                            title: branchTitle,
                            inLib: !!T.find(function (x) { return x && enc(x.id) === e; }),
                            count: recs.length,
                            recs: recs
                        });
                    }, function () { });
                });
            }, Promise.resolve()).then(function () {
                var chAll = { results: true };
                unifySameTitleResults(chAll);
                persist(chAll); saveMeta(); refreshUI(chAll);
                if (autoMerged > 0) S.dirty = true;

                var localList = (g('studentResultsByTopic') || {})[tid] || [];
                if (localList.length > 0 && autoMerged > 0) {
                    S.hint = { ok: true, showBanner: true, text: '☁️ Đã tự động đồng bộ & hợp nhất ' + localList.length + ' kết quả của đề "' + (curTopic ? curTopic.subtitle : tid) + '" từ máy chủ!' };
                    schedule(true);
                    return;
                }
                if (localList.length > 0 && !otherBranches.length) {
                    S.hint = { ok: true, text: '☁️ Máy chủ có ' + localList.length + ' kết quả của đề này.' };
                    return;
                }
                if (!otherBranches.length && localList.length === 0) {
                    S.hint = { ok: false, text: 'Máy chủ CHƯA nhận được kết quả nào của học sinh.\nKiểm tra: học sinh phải mở đề bằng link/QR do giáo viên tạo SAU KHI bật ĐỒNG BỘ; nộp bài xong màn hình điểm báo "Đã gửi kết quả cho giáo viên".' };
                    return;
                }

                /* Xây dựng giao diện cho phép gộp 1 chạm đối với các nhánh khác mã đề */
                var orphanFirst = otherBranches.filter(function (b) { return !b.inLib; });
                var inLibBranches = otherBranches.filter(function (b) { return b.inLib; });
                var html = '<div style="font-weight:900;font-size:15px;margin-bottom:6px;color:#92400e">🔍 Phát hiện kết quả học sinh trên máy chủ (nếu có bài của đề này bị lệch mã đề, bấm "📥 Gộp vào đề này" để đưa vào bảng):</div>';
                var renderRow = function (b) {
                    var names = b.recs.slice(0, 3).map(function (r) {
                        return esc((r.studentName || 'HS') + (r.studentClass ? ' (' + r.studentClass + ')' : ''));
                    }).join(', ');
                    if (b.recs.length > 3) names += ' (+' + (b.recs.length - 3) + ' HS)';
                    var latest = b.recs[0] && b.recs[0].submittedAt ? ' • ' + esc(b.recs[0].submittedAt) : '';
                    var label = b.title ? ('<b>' + esc(b.title) + '</b>') : '<b style="color:#dc2626">(Đề khác mã trên máy chủ)</b>';
                    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:7px 10px;margin:5px 0;background:#fff;border:1.5px solid #fde68a;border-radius:10px">' +
                        '<div style="flex:1;min-width:220px;font-size:13.5px;line-height:1.4">• ' + label + ': <b>' + b.count + ' kết quả</b><br><span style="color:#475569;font-weight:600">👤 ' + names + latest + '</span></div>' +
                        '<button type="button" onclick="CloudSync.adoptOrphanResults(\'' + esc(b.etid) + '\',\'' + esc(tid) + '\')" style="padding:6px 12px;border-radius:9px;background:linear-gradient(90deg,#059669,#0d9488);color:#fff;font-weight:900;font-size:12.5px;border:0;cursor:pointer;white-space:nowrap">📥 Gộp ' + b.count + ' kết quả vào đề này</button>' +
                        '</div>';
                };
                orphanFirst.forEach(function (b) { html += renderRow(b); });
                if (inLibBranches.length) {
                    html += '<details style="margin-top:6px"><summary style="cursor:pointer;font-weight:800;font-size:13px;color:#b45309">📂 Xem thêm ' + inLibBranches.length + ' đề khác đã có trong Thư viện</summary>';
                    inLibBranches.forEach(function (b) { html += renderRow(b); });
                    html += '</details>';
                }
                S.hint = { ok: false, showBanner: localList.length === 0, rawHtml: html };
            });
        }).catch(function (e) { S.hint = { ok: false, text: '⚠️ ' + msgOf(e) }; }).then(function () { S.hintBusy = false; repaintResults(); });
    }

    function checkServer() {
        if (!teacherReady()) return Promise.resolve();
        S.diag = 'Đang kiểm tra máy chủ...'; renderModal();
        return req('GET', 's', 'results?shallow=true').then(function (tops) {
            tops = tops || {};
            var ids = Object.keys(tops), local = localMap('results'), lc = {}, lines = [], total = 0, miss = 0;
            local.forEach(function (v, k) { var e = enc(k.slice(0, k.indexOf('|'))); lc[e] = (lc[e] || 0) + 1; });
            var T = arr('savedTopics'), title = function (e) {
                var f = T.filter(function (x) { return x && enc(x.id) === e; })[0] || S.pubTopics[e] || S.tTopics[e];
                return f ? f.subtitle : ('Mã đề: ' + e);
            };
            return ids.reduce(function (p, e) {
                return p.then(function () {
                    return req('GET', 's', 'results/' + e + '?shallow=true').then(function (r) {
                        var n = Object.keys(r || {}).length, l = lc[e] || 0; total += n; if (n > l) miss += n - l;
                        lines.push('• ' + title(e) + ': máy chủ ' + n + ' | máy này ' + l);
                    });
                });
            }, Promise.resolve()).then(function () {
                var head = total === 0
                    ? 'Máy chủ CHƯA nhận được kết quả nào của học sinh.'
                    : (miss > 0 ? 'Máy chủ có ' + total + ' kết quả, còn ' + miss + ' kết quả CHƯA gộp về máy này → bấm "Tải & Gộp tất cả kết quả về máy".' : 'Máy chủ có ' + total + ' kết quả, máy này đã đồng bộ đủ.');
                S.diag = head + (lines.length ? '\n' + lines.join('\n') : '');
                renderModal();
            });
        }).catch(function (e) { S.diag = '⚠️ ' + msgOf(e); renderModal(); });
    }
    function pullAllResults() {
        var gCfg = window.GasBridge ? window.GasBridge.getConfig() : { mode: 'hybrid', urls: [] };
        var canGas = !!(window.GasBridge && gCfg.mode !== 'firebase' && gCfg.urls.length > 0);
        var canFb = teacherReady() && gCfg.mode !== 'gas';
        if (!canFb && !canGas) {
            setMsg('⚠️ Chưa bật Firebase hoặc chưa gắn link Apps Script.', false);
            return Promise.resolve();
        }
        S.diag = 'Đang tải & hợp nhất toàn bộ kết quả về máy...'; renderModal();
        var fbPromise = Promise.resolve();
        if (canFb) {
            S.meta.rev = {}; S.meta.results = {}; S.detailTried = {}; saveMeta();
            fbPromise = req('GET', 's', 'results?shallow=true').then(function (tops) {
                var ids = Object.keys(tops || {}), ch = {};
                return ids.reduce(function (p, e) {
                    return p.then(function () {
                        return req('GET', 's', 'results/' + e).then(function (remote) {
                            var flat = {};
                            Object.keys(remote || {}).forEach(function (er) { var env = remote[er]; if (env && env.k) flat[er] = env; });
                            processKind('results', flat, {}, ch);
                        }, function () { });
                    });
                }, Promise.resolve()).then(function () {
                    unifySameTitleResults(ch);
                    persist(ch); saveMeta(); refreshUI(ch);
                });
            }).catch(function () { });
        }
        return fbPromise.then(function () {
            if (!canGas) return canFb ? checkServer() : null;
            return window.GasBridge.flushQueue().catch(function () { }).then(function () {
                return window.GasBridge.mergeGasResultsToLocal();
            }).then(function (gRes) {
                try { if (typeof window.loadStudentResultsFromStorage === 'function') window.loadStudentResultsFromStorage(); } catch (e) { }
                try { if (typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) { }
                var gasNote = gRes && gRes.ok
                    ? ('✅ Google Sheets: Đã tải ' + gRes.total + ' bài (gộp mới +' + gRes.added + ' bài).')
                    : ('⚠️ Google Sheets: ' + ((gRes && gRes.error) || 'Không tải được dữ liệu.'));
                if (canFb) {
                    return checkServer().then(function () {
                        S.diag = gasNote + (S.diag ? '\n' + S.diag : '');
                        renderModal();
                    });
                }
                S.diag = gasNote;
                renderModal();
            });
        });
    }

    function msgOf(e) { return (e && e.message) || String(e || 'Lỗi không xác định'); }
    function sync() {
        if (!(teacherReady() || studentReady())) { updateBtn(); return Promise.resolve(); }
        if (S.busy) { S.again = true; return Promise.resolve(); }
        S.busy = true; updateBtn();
        var p = isStu() ? syncStudent() : syncTeacher();
        return p.then(function () {
            S.busy = false; updateBtn(); refreshModal();
            try { if (!isStu() && window.ClassNet && ClassNet.onSyncDone) ClassNet.onSyncDone(); } catch (e) { }
            if (S.again) { S.again = false; schedule(true, true); }
        });
    }
    function syncStudent() {
        var doPush = S.dirty; S.dirty = false;
        var step1 = Promise.resolve();
        if (doPush) {
            step1 = pushStudent().then(function (n) {
                S.lastOk = Date.now(); S.lastErr = '';
                if (S.res.state === 'sending' || S.res.state === 'error') resultState('sent');
                if (n > 0) toast('☁️ Đã gửi kết quả bài làm cho giáo viên');
            }, function (e) {
                S.dirty = true; S.lastErr = msgOf(e);
                resultState('error', (navigator.onLine === false) ? 'Máy đang không có mạng.' : msgOf(e));
            });
        }
        return step1.then(function () {
            return pullStudent().then(function (ch) {
                persist(ch); refreshUI(ch); saveMeta();
                var T = g('savedTopics') || [];
                S.stuInfo = { ts: Date.now(), topics: T.filter(function (t) { return t && t.isPublished; }).length, err: '' };
                S.lastPullTs = Date.now();
                updateStuLine();
            }, function (e) { S.stuInfo = Object.assign({}, S.stuInfo || {}, { err: msgOf(e) }); updateStuLine(); });
        }).then(function () { saveMeta(); });
    }
    function syncTeacher() {
        var doPush = false;
        try { if (!isStu() && typeof window !== 'undefined' && window.GasBridge && typeof window.GasBridge.syncTeacherPubStatusFromDrive === 'function') window.GasBridge.syncTeacherPubStatusFromDrive(); } catch (e) {}
        return waitLocal()
            .then(function () { return pullTeacher(); })
            .then(function (ch) {
                persist(ch); refreshUI(ch); saveMeta();
                if (ch.newRes && S.lastOk) toast('📥 Có ' + ch.newRes + ' kết quả mới từ học sinh');
                doPush = S.dirty; S.dirty = false;
                if (!doPush) return 0;
                return pushTeacher();
            })
            .then(function () {
                if (S.pullErr) { var pe = S.pullErr; S.pullErr = null; throw pe; }
                S.lastOk = Date.now(); S.lastErr = '';
            })
            .catch(function (e) {
                S.lastErr = msgOf(e);
                if (doPush || S.dirty === false) S.dirty = true;
            });
    }

    S.res = { state: 'idle', msg: '', ts: 0 };
    function resInner() {
        var st = S.res.state, b = function (t) { return '<div style="font-weight:800;font-size:14px;line-height:1.45">' + t + '</div>'; };
        if (st === 'sending') return b('⏳ Đang gửi kết quả cho giáo viên...');
        if (st === 'sent') return b('✅ Đã gửi kết quả cho giáo viên (' + fmtTime(S.res.ts) + ')');
        if (st === 'nolink') {
            if (window.GasBridge && window.GasBridge.getConfig().mode !== 'firebase' && window.GasBridge.getConfig().urls.length > 0) {
                return b('✅ Đã gửi kết quả về Google Sheets (Hướng A).');
            }
            return b('⚠️ Thiết bị này chưa có liên kết gửi kết quả (hãy mở đề bằng link / QR do giáo viên gửi). Em hãy gửi <u>Mã nộp bài</u> bên dưới cho giáo viên.');
        }
        if (st === 'error') return b('⚠️ Chưa gửi được: ' + esc(S.res.msg) + ' Máy sẽ tự gửi lại. ') +
            '<button type="button" onclick="CloudSync.retry()" style="margin-top:6px;padding:7px 16px;border-radius:12px;font-weight:900;font-size:13px;color:#fff;background:#dc2626;text-transform:uppercase">Gửi lại ngay</button>' +
            b('<span style="font-weight:700">Nếu vẫn lỗi, em gửi <u>Mã nộp bài</u> bên dưới cho giáo viên.</span>');
        return '';
    }
    function resColor() { var s = S.res.state; var gasOk = (s === 'nolink' && window.GasBridge && window.GasBridge.getConfig().mode !== 'firebase' && window.GasBridge.getConfig().urls.length > 0); return (s === 'sent' || gasOk) ? 'background:#ecfdf5;color:#047857;border:2px solid #6ee7b7' : (s === 'sending' ? 'background:#eff6ff;color:#1d4ed8;border:2px solid #93c5fd' : 'background:#fef2f2;color:#b91c1c;border:2px solid #fca5a5'); }
    function paintStatus() { var el = $('cloud-send-status'); if (!el) return; el.innerHTML = resInner(); el.style.cssText = S.res.state === 'idle' ? 'display:none' : 'margin-top:12px;max-width:560px;width:100%;padding:10px 14px;border-radius:14px;text-align:center;' + resColor(); }
    function resultState(st, msg) { S.res.state = st; S.res.msg = msg || ''; if (st === 'sent') S.res.ts = Date.now(); paintStatus(); }
    function statusHtml() {
        if (!isStu()) return '';
        return '<div id="cloud-send-status" style="' + (S.res.state === 'idle' ? 'display:none' : 'margin-top:12px;max-width:560px;width:100%;padding:10px 14px;border-radius:14px;text-align:center;' + resColor()) + '">' + resInner() + '</div>';
    }
    function retry() { resultState('sending'); S.dirty = true; clearTimeout(S.timer); sync(); }

    function flushBeacon() {
        try {
            if (!studentReady()) return;
            var mp = localMap('results'), meta = S.meta.results || {}, body = {}, any = false;
            mp.forEach(function (obj, key) {
                var d = JSON.stringify(obj), h = hash(d);
                if (meta[key] && meta[key].h === h) return;
                if (d.length > 30000) { d = JSON.stringify(Object.assign({}, obj, { detail: null })); h = hash(d); }
                body[dataPath('results', key)] = { k: key, h: h, ts: SV, d: d };
                body['rev/results/' + enc(key.slice(0, key.indexOf('|')))] = SV;
                any = true;
            });
            if (!any) return;
            fetch(base('s') + '.json', { method: 'PATCH', keepalive: true, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(function () { });
        } catch (e) { }
    }

    var localWaited = false;
    function waitLocal() {
        if (localWaited) return Promise.resolve();
        localWaited = true;
        if (typeof window.loadFromIndexedDB !== 'function') return Promise.resolve();
        return window.loadFromIndexedDB().then(function (r) {
            if (!r) return;
            try {
                if (Array.isArray(r.deletedIds)) (0, eval)('deletedTopicIds = mergeDeletedIds(deletedTopicIds, ' + JSON.stringify(r.deletedIds) + ')');
                if (Array.isArray(r.topics)) {
                    window.__cloudIdbTopics = r.topics;
                    (0, eval)('savedTopics = mergeTopicLists(savedTopics, window.__cloudIdbTopics, deletedTopicIds)');
                    window.__cloudIdbTopics = null;
                }
            } catch (e) { }
        }, function () { });
    }
    function startPolling() {
        clearInterval(S.poll);
        S.poll = setInterval(function () {
            if (document.hidden || !teacherReady()) return;
            sync();
        }, 12000);   /* [CODE158] giáo viên: 12 giây/lần */
    }

    function toast(msg) {
        try {
            var el = $('cloud-toast');
            if (!el) {
                el = document.createElement('div'); el.id = 'cloud-toast';
                el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 18px;border-radius:14px;font:800 15px/1.3 Roboto,Arial,sans-serif;z-index:100000;box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:90vw;text-align:center;opacity:0;transition:opacity .25s;pointer-events:none';
                document.body.appendChild(el);
            }
            el.textContent = msg; el.style.opacity = '1';
            clearTimeout(el._t); el._t = setTimeout(function () { el.style.opacity = '0'; }, 4200);
        } catch (e) { }
    }

    /* ---------------- giao diện cấu hình ---------------- */
    var RULES = '{\n  "rules": {\n    ".read": false,\n    ".write": false,\n    "t": { "$code": { ".read": "$code.length >= 16", ".write": "$code.length >= 16" } },\n    "s": { "$code": { ".read": "$code.length >= 12", ".write": "$code.length >= 12" } }\n  }\n}';
    function fmtTime(ts) { if (!ts) return '—'; var d = new Date(ts), p = function (n) { return String(n).padStart(2, '0'); }; return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); }
    function updateBtn() {
        var t;
        if (!teacherReady()) t = '☁️ ĐỒNG BỘ (chưa bật)';
        else if (S.busy) t = '☁️ Đang đồng bộ...';
        else if (S.lastErr) t = '⚠️ Lỗi đồng bộ';
        else if (S.lastOk) t = '☁️ Đã đồng bộ ' + fmtTime(S.lastOk);
        else t = '☁️ ĐỒNG BỘ';
        var bg = S.lastErr ? 'linear-gradient(90deg,#dc2626,#ea580c)' : (teacherReady() ? 'linear-gradient(90deg,#059669,#0d9488)' : 'linear-gradient(90deg,#64748b,#475569)');
        ['btn-cloud-sync', 'btn-class-cloud'].forEach(function (id) {
            var b = $(id); if (!b) return;
            b.textContent = t; b.style.background = bg;
        });
        /* [CODE72] Quản lí lớp học cần Mã giáo viên MQT1 mới đồng bộ được danh sách học sinh/đề giao giữa các máy */
        var cb = $('btn-class-cloud');
        if (cb && teacherReady() && !S.cfg && !S.lastErr) { cb.textContent = '⚠️ LỚP CHƯA ĐỒNG BỘ • NHẬP MÃ GV'; cb.style.background = 'linear-gradient(90deg,#d97706,#ea580c)'; }
        var lb = $('btn-cloud-sync');
        if (lb && teacherReady() && !S.cfg && !S.lastErr) { lb.textContent = '⚠️ THIẾU MÃ GV (MQT1) • đề/thư mục/lớp chưa đồng bộ'; lb.style.background = 'linear-gradient(90deg,#d97706,#ea580c)'; }
    }
    function copyText(t) {
        try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t); return; } } catch (e) { }
        var a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) { } document.body.removeChild(a);
    }
    var modalMsg = { text: '', ok: true };
    function setMsg(text, ok) { modalMsg = { text: text, ok: ok !== false }; var m = $('cloud-msg'); if (m) { m.textContent = text; m.style.color = ok === false ? '#dc2626' : '#047857'; } }
    function openUI() {
        var el = $('cloud-modal'); if (el) el.remove();
        el = document.createElement('div'); el.id = 'cloud-modal';
        el.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:99999;display:flex;align-items:center;justify-content:center;padding:12px;font-family:Roboto,Arial,sans-serif';
        el.innerHTML = '<div style="background:#fff;border-radius:20px;max-width:720px;width:100%;max-height:94vh;overflow:auto;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.5)">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div style="font-size:21px;font-weight:900;color:#0f172a">☁️ ĐỒNG BỘ NHIỀU THIẾT BỊ <span style="font-size:12px;font-weight:800;color:#059669">(CODE67 - có cả Lớp học)</span></div><button type="button" onclick="CloudSync.closeUI()" style="font-size:22px;font-weight:900;color:#475569;padding:2px 12px;border-radius:10px;background:#e2e8f0">✕</button></div>' +
            '<div id="cloud-body"></div></div>';
        document.body.appendChild(el);
        renderModal();
    }
    function closeUI() { var el = $('cloud-modal'); if (el) el.remove(); }
    function refreshModal() { if ($('cloud-modal')) renderModal(); }
    function renderModal() {
        var body = $('cloud-body'); if (!body) return;
        var c = S.cfg, hasStuOnly = !c && !!effStu(), h = '';
        var keep = { u: ($('cloud-url') || {}).value, t: ($('cloud-t') || {}).value, p: ($('cloud-p') || {}).value };
        var keepGas = { mode: ($('gas-mode') || {}).value, urls: ($('gas-urls') || {}).value, key: ($('gas-key') || {}).value };
        if (!S.defT) { S.defT = rnd(24); S.defP = rnd(16); }
        var inp = 'width:100%;border:2px solid #cbd5e1;border-radius:12px;padding:9px 12px;font-weight:700;font-size:15px;margin-top:4px';
        var btn = function (bg) { return 'padding:9px 16px;border-radius:12px;font-weight:900;color:#fff;background:' + bg + ';font-size:14px;text-transform:uppercase'; };
        h += '<div style="margin-top:12px;padding:12px 14px;border-radius:14px;font-weight:800;font-size:15px;background:' + (teacherReady() ? (S.lastErr ? '#fef2f2;color:#b91c1c' : '#ecfdf5;color:#047857') : '#f1f5f9;color:#475569') + '">';
        if (!teacherReady()) h += 'Chưa bật đồng bộ. Dữ liệu hiện chỉ lưu trên thiết bị này.';
        else if (S.lastErr) h += '⚠️ ' + esc(S.lastErr);
        else if (S.busy) h += '⏳ Đang đồng bộ...';
        else if (hasStuOnly) h += '✅ Đang nhận kết quả học sinh & đề giao qua cấu hình nhúng sẵn (' + (S.lastOk ? 'lần cuối ' + fmtTime(S.lastOk) : 'sẵn sàng') + '). Dán thêm Mã kết nối MQT1 bên dưới nếu muốn đồng bộ toàn bộ thư mục riêng của Giáo viên.';
        else h += '✅ Đã bật đồng bộ đầy đủ' + (S.lastOk ? ' • lần cuối ' + fmtTime(S.lastOk) : '') + '. Tự động gộp kết quả học sinh theo cả Mã đề lẫn Tên đề.';
        h += '</div>';
        h += '<div id="cloud-msg" style="margin-top:8px;font-weight:800;font-size:14px;min-height:18px;color:' + (modalMsg.ok ? '#047857' : '#dc2626') + '">' + esc(modalMsg.text) + '</div>';
        var _pubCnt = 0; try { var _ts = g('savedTopics'); if (Array.isArray(_ts)) _pubCnt = _ts.filter(function (x) { return x && x.isPublished; }).length; } catch (e) { }
        var _fbArr = getFbPool();
        var _gCfg0 = window.GasBridge ? window.GasBridge.getConfig() : { urls: [] };
        var _gQ0 = (window.GasBridge && window.GasBridge.getQueueCount) ? window.GasBridge.getQueueCount() : 0;
        var _cardCss = 'padding:10px 12px;border-radius:12px;border:1.5px solid ';
        h += '<div style="margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px">' +
            '<div style="' + _cardCss + '#93c5fd;background:#eff6ff"><div style="font-size:11px;font-weight:900;color:#1d4ed8;text-transform:uppercase">Tầng 0 • GitHub Tĩnh</div><div style="font-size:15px;font-weight:900;color:#0f172a;margin-top:2px">' + _pubCnt + ' đề đã xuất bản</div><div style="font-size:11.5px;font-weight:700;color:#475569">0 lượt đọc máy chủ</div></div>' +
            '<div style="' + _cardCss + (_fbArr.length ? '#a5b4fc;background:#eef2ff' : '#cbd5e1;background:#f8fafc') + '"><div style="font-size:11px;font-weight:900;color:#3730a3;text-transform:uppercase">Tầng 1 • Firebase Live</div><div style="font-size:15px;font-weight:900;color:#0f172a;margin-top:2px">' + (_fbArr.length ? (_fbArr.length + ' kho (~' + (_fbArr.length * 100) + ' kết nối)') : 'Chưa bật') + '</div><div style="font-size:11.5px;font-weight:700;color:#475569">Xoay vòng &amp; tự chuyển kho</div></div>' +
            '<div style="' + _cardCss + (_gCfg0.urls.length ? '#6ee7b7;background:#ecfdf5' : '#cbd5e1;background:#f8fafc') + '"><div style="font-size:11px;font-weight:900;color:#047857;text-transform:uppercase">Tầng 2 • Google Sheets</div><div style="font-size:15px;font-weight:900;color:#0f172a;margin-top:2px">' + (_gCfg0.urls.length ? (_gCfg0.urls.length + ' link /exec') : 'Chưa gắn link') + '</div><div style="font-size:11.5px;font-weight:700;color:#475569">' + _gQ0 + ' bài chờ gửi bù</div></div>' +
            '</div>';
        if (effStu()) h += '<div style="margin-top:6px;font-weight:800;font-size:13.5px;color:#334155">🗄️ Mã kho dữ liệu: <b style="font-size:16px;color:#0f766e">' + storeId() + '</b> — mọi máy giáo viên và học sinh phải hiện CÙNG mã này (học sinh xem ở thanh trạng thái trong Thư viện). Khác mã = đang dùng kho khác, sẽ không thấy đề/lớp của nhau.</div>';

        if (teacherReady()) {
            h += '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">' +
                '<button type="button" onclick="CloudSync.migrateDriveTo3ZonesGas()" style="' + btn('linear-gradient(90deg,#7c3aed,#4f46e5)') + '">🗂️ Quy hoạch Drive 3 vùng</button>' +
                '<button type="button" onclick="CloudSync.testGasConnection()" style="' + btn('#0f766e') + '">🔌 Kiểm tra kết nối</button>' +
                '<button type="button" onclick="CloudSync.syncNow()" style="' + btn('#4f46e5') + '">🔄 Đồng bộ Live</button>' +
                '</div>';
        } else {
            h += '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">' +
                '<button type="button" onclick="CloudSync.testGasConnection()" style="' + btn('#0f766e') + '">🔌 Kiểm tra kết nối</button>' +
                '</div>';
        }
        h += '<div id="gas-test-status" style="margin-top:10px"></div>';
        if (S.diag) h += '<div style="margin-top:8px;padding:10px 14px;border-radius:12px;background:#f1f5f9;font-weight:700;font-size:13.5px;line-height:1.55;color:#0f172a;white-space:pre-wrap">' + esc(S.diag) + '</div>';

        var gCfg = window.GasBridge ? window.GasBridge.getConfig() : { mode: 'hybrid', urls: [], key: '' };
        var gMode = keepGas.mode || gCfg.mode || 'hybrid';
        var gUrlsTxt = (typeof keepGas.urls === 'string') ? keepGas.urls : (gCfg.urls || []).join('\n');
        var gKeyVal = (typeof keepGas.key === 'string') ? keepGas.key : (gCfg.key || '');
        var gCount = (gCfg.urls || []).length;

        var fbExtra = loadFbPoolRaw();
        var fbAll = getFbPool();
        var keepPoolTxt = ($('fb-pool-codes') || {}).value;
        var fbPoolTxt = (typeof keepPoolTxt === 'string') ? keepPoolTxt : fbExtra.map(function (x) { return x.raw || tokenFor(x); }).join('\n');

        h += '<details style="margin-top:14px;padding:12px 14px;border-radius:16px;background:#f8fafc;border:2px solid #cbd5e1">' +
            '<summary style="cursor:pointer;font-size:15px;font-weight:900;color:#0f172a">⚙️ Cấu hình kỹ thuật &amp; Máy chủ (Mở khi cần — ' + (gCount ? gCount + ' link GAS' : 'Chưa gắn GAS') + ' • ' + fbAll.length + ' kho Live)</summary>' +
            '<div style="margin-top:10px"><label style="font-weight:900;font-size:13.5px;color:#0f172a">1) Chế độ vận hành</label>' +
            '<select id="gas-mode" style="' + inp + ';background:#fff;font-size:14px">' +
            '<option value="hybrid"' + (gMode === 'hybrid' ? ' selected' : '') + '>Hướng A — Tự động 2 tầng (Khuyên dùng: GAS Drive/Sheets + Firebase Live)</option>' +
            '<option value="gas"' + (gMode === 'gas' ? ' selected' : '') + '>Chỉ Google Apps Script + Drive (Không dùng Firebase)</option>' +
            '<option value="firebase"' + (gMode === 'firebase' ? ' selected' : '') + '>Chỉ Firebase (Chế độ cũ)</option>' +
            '</select></div>' +
            '<div style="margin-top:10px"><label style="font-weight:900;font-size:13.5px;color:#0f172a">2) Danh sách Link Web App Apps Script (<code>/exec</code>)</label>' +
            '<textarea id="gas-urls" rows="2" style="' + inp + ';font-family:monospace;font-size:12.5px" placeholder="https://script.google.com/macros/s/.../exec">' + esc(gUrlsTxt) + '</textarea></div>' +
            '<div style="margin-top:10px"><label style="font-weight:900;font-size:13.5px;color:#0f172a">3) Mã bảo mật SECRET_KEY (tùy chọn)</label>' +
            '<input id="gas-key" type="text" style="' + inp + ';font-size:13.5px" placeholder="Để trống nếu không dùng khóa" value="' + esc(gKeyVal) + '"></div>' +
            '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">' +
            '<button type="button" onclick="CloudSync.saveGasConfig()" style="' + btn('#0284c7') + '">💾 Lưu cấu hình GAS</button>' +
            '<button type="button" onclick="CloudSync.resetGasUrlsUI()" style="' + btn('#0f766e') + '">🔄 Nạp link mặc định</button>' +
            (c ? '<button type="button" onclick="CloudSync.disconnect()" style="' + btn('#dc2626') + '">Ngắt kết nối Firebase</button>' : '') +
            '</div>';

        if (!c) {
            h += '<div style="margin-top:14px;padding-top:12px;border-top:2px dashed #cbd5e1"><label style="font-weight:900;font-size:13.5px">Dán <b>Mã kết nối Firebase (MQT1...)</b> nếu cần:</label><textarea id="cloud-code" rows="2" style="' + inp + ';font-size:13px" placeholder="MQT1...."></textarea><button type="button" onclick="CloudSync.connectCode()" style="' + btn('linear-gradient(90deg,#2563eb,#4f46e5)') + ';margin-top:8px">📥 Nhập mã &amp; đồng bộ</button></div>';
        } else {
            h += '<div style="margin-top:14px;padding:10px 12px;border-radius:12px;background:#fffbeb;border:1.5px solid #fcd34d"><div style="font-weight:900;color:#92400e">📱 Mã kết nối Live (MQT1...)</div>' +
                '<textarea id="cloud-fullcode" readonly rows="2" style="' + inp + ';font-size:12px">' + esc(fullCode()) + '</textarea>' +
                '<button type="button" onclick="CloudSync.copyFull()" style="' + btn('#d97706') + ';margin-top:6px">📋 Sao chép Mã</button></div>';
        }

        h += '<div style="margin-top:12px;padding:12px;border-radius:12px;background:#eef2ff;border:1.5px solid #6366f1">' +
            '<div style="font-size:14px;font-weight:900;color:#3730a3">🔥 KHO FIREBASE PHỤ (Live >100 kết nối)</div>' +
            '<textarea id="fb-pool-codes" rows="2" style="' + inp + ';font-family:monospace;font-size:12px;margin-top:6px" placeholder="MQT1.... (mỗi dòng 1 mã kho phụ)">' + esc(fbPoolTxt) + '</textarea>' +
            '<div style="margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
            '<button type="button" onclick="CloudSync.saveFbPoolUI()" style="' + btn('#4f46e5') + '">💾 Lưu kho Live</button>' +
            '<button type="button" onclick="CloudSync.testFbPoolUI()" style="' + btn('#059669') + '">🔌 Kiểm tra kho Live</button>' +
            '<button type="button" onclick="window.GasBridge&&GasBridge.pushAllPublishedToFbPool&&GasBridge.pushAllPublishedToFbPool({force:true,uiTargetId:\'fb-pool-diag\'})" style="' + btn('#ea580c') + '">🚀 Đẩy lại 4 kho Firebase</button>' +
            '<span id="fb-pool-status" style="font-size:12.5px;font-weight:800;color:#3730a3"></span></div><div id="fb-pool-diag" style="margin-top:6px"></div></div>';
        h += '<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:900;color:#334155">🔐 Rules Firebase (bấm để xem)</summary><textarea id="cloud-rules" readonly rows="6" style="' + inp + ';font-family:monospace;font-size:12px">' + esc(RULES) + '</textarea><button type="button" onclick="CloudSync.copyRules()" style="' + btn('#475569') + ';margin-top:6px">📋 Sao chép Rules</button></details>';
        h += '</details>';
        body.innerHTML = h;
    }

    /* ---------------- hành động ---------------- */
    function testAndStart(cfg) {
        S.cfg = cfg; lsSet(LS_CFG, cfg);
        S.stu = { u: cfg.u, p: cfg.p }; lsSet(LS_STU, S.stu);
        S.meta = { cfgId: hash(cfg.u + '|' + cfg.t + '|' + cfg.p), rev: {} }; saveMeta();
        localWaited = false;
        setMsg('Đang kiểm tra kết nối...', true); renderModal();
        return req('PATCH', 't', '', { 'info/created': SV, 'info/app': 'matrix-quiz' }).then(function () {
            return req('PATCH', 's', '', { 'info/created': SV });
        }).then(function () {
            setMsg('✓ Kết nối thành công. Đang đồng bộ & hợp nhất dữ liệu...', true);
            installBtn(); updateBtn(); startPolling(); S.dirty = true;
            return sync().then(function () {
                if (S.lastErr) setMsg('⚠️ ' + S.lastErr, false);
                else setMsg('✓ Đồng bộ xong lúc ' + fmtTime(S.lastOk) + '.', true);
                renderModal();
            });
        }).catch(function (e) {
            S.cfg = null; localStorage.removeItem(LS_CFG);
            setMsg('⚠️ ' + (e.message || e), false); renderModal(); updateBtn();
        });
    }
    function connect() {
        var u = normUrl(($('cloud-url') || {}).value), t = String(($('cloud-t') || {}).value || '').trim(), p = String(($('cloud-p') || {}).value || '').trim();
        if (!u) return setMsg('⚠️ Hãy nhập địa chỉ Realtime Database (bắt đầu bằng https://).', false);
        if (t.length < 16) return setMsg('⚠️ Mã giáo viên phải có ít nhất 16 ký tự.', false);
        if (p.length < 12) return setMsg('⚠️ Mã học sinh phải có ít nhất 12 ký tự.', false);
        if (!/^[A-Za-z0-9_\-]+$/.test(t) || !/^[A-Za-z0-9_\-]+$/.test(p)) return setMsg('⚠️ Mã chỉ gồm chữ cái, số, gạch ngang, gạch dưới.', false);
        testAndStart({ u: u, t: t, p: p });
    }
    function connectCode() {
        var c = parseFullCode(($('cloud-code') || {}).value);
        if (!c) return setMsg('⚠️ Mã kết nối không hợp lệ. Hãy sao chép đầy đủ từ máy đầu tiên.', false);
        testAndStart(c);
    }
    function disconnect() {
        if (!confirm('Ngắt kết nối đồng bộ trên thiết bị này?')) return;
        S.cfg = null; localStorage.removeItem(LS_CFG); localStorage.removeItem(LS_META);
        S.meta = { rev: {} }; S.lastErr = ''; S.lastOk = 0; clearInterval(S.poll);
        setMsg('Đã ngắt kết nối.', true); updateBtn(); renderModal();
    }
    function syncNow() {
        /* Làm mới cưỡng bức revision để tải lại đề, thư mục, lớp và kết quả từ Firebase. */
        S.meta.rev = {}; S.meta.recoveryRev = {}; S.dirty = true;
        setMsg('Đang tải dữ liệu mới nhất từ máy chủ...', true);
        sync().then(function () {
            setMsg(S.lastErr ? '⚠️ ' + S.lastErr + ' — dữ liệu chưa được xác nhận đồng bộ.' : '✓ Đã kiểm tra và đồng bộ dữ liệu lúc ' + fmtTime(S.lastOk) + '.', !S.lastErr);
            renderModal();
        });
    }
    function copyFull() { copyText(fullCode()); setMsg('✓ Đã sao chép Mã kết nối.', true); }
    function copyRules() { copyText(RULES); setMsg('✓ Đã sao chép Rules.', true); }

    /* ---------------- gắn vào app ---------------- */
    function installBtn() {
        var ex = $('btn-cloud-sync');
        if (ex) { ex.onclick = openUI; updateBtn(); return; }
        var host = $('library-footer-teacher-actions'); if (!host) return;
        var b = document.createElement('button');
        b.type = 'button'; b.id = 'btn-cloud-sync'; b.onclick = openUI;
        b.className = 'px-4 py-2 rounded-xl font-black text-white shadow-sm text-[15px] uppercase';
        host.appendChild(b); updateBtn();
    }
    function wrap(name) {
        var f = window[name];
        if (typeof f !== 'function' || orig[name]) return;
        orig[name] = f;
        window[name] = function () {
            if (name === 'saveStudentResultsToStorage') enrichLocalResults();
            var r = f.apply(this, arguments);
            var stuRes = (name === 'saveStudentResultsToStorage' && isStu());
            if (stuRes) {
                S.dirty = true;
                if (!effStu()) resultState('nolink');
                else {
                    resultState('sending');
                    flushBeacon();
                    clearTimeout(S.timer); setTimeout(function () { sync(); }, 0);
                }
            } else if (!S.applying) schedule(false);
            return r;
        };
    }
    function wrapOpen(name) {
        var f = window[name];
        if (typeof f !== 'function' || orig[name]) return;
        orig[name] = f;
        window[name] = function () {
            var r = f.apply(this, arguments);
            if (teacherReady()) {
                schedule(true, true);
                if (name === 'openResultsModal') refreshResultsNow(arguments[0]);
            } else if (name === 'openResultsModal') {
                S.hint = null; repaintResults();
            }
            return r;
        };
    }
    /* [CODE75] Tệp cloud-config.json đặt cạnh index.html trên GitHub = nơi duy nhất báo cho MỌI máy biết đang dùng kho nào. */
    function fetchRemoteConfig() {
        try {
            if (S.cfg || S.remoteCfgBusy || location.protocol === 'file:') return;
            S.remoteCfgBusy = true;
            var u = location.href.split('#')[0].split('?')[0].replace(/[^\/]*$/, '') + 'cloud-config.json?cb=' + Date.now();
            fetch(u, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (o) {
                S.remoteCfgBusy = false;
                if (!o || typeof o !== 'object') return;
                var c = o.token ? parseStuToken(o.token) : ((o.u && o.p) ? { u: normUrl(o.u), p: String(o.p) } : null);
                if (!c || !c.u || String(c.p).length < 12) return;
                if (S.stu && S.stu.u === c.u && S.stu.p === c.p) return;
                S.stu = { u: c.u, p: c.p, ts: Date.now(), src: 'json' }; lsSet(LS_STU, S.stu);
                S.meta = { cfgId: hash(c.u + '|' + c.p), buildId: String(window.__PRELOADED_BUILD_ID__ || ''), rev: {} }; saveMeta();
                S.stuInfo = {};
                schedule(true, true);
                try { if (typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) { }
            }).catch(function () { S.remoteCfgBusy = false; });
        } catch (e) { S.remoteCfgBusy = false; }
    }
    function downloadConfigJson() {
        var c = effStu();
        if (!c) { setMsg('Chưa có kết nối máy chủ để tạo cloud-config.json.', false); return; }
        var data = JSON.stringify({ u: c.u, p: c.p, note: 'Đặt tệp này cùng thư mục với index.html trên GitHub. Mọi máy học sinh/giáo viên mở trang sẽ tự nhận đúng kho dữ liệu này.' }, null, 2);
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
        a.download = 'cloud-config.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setMsg('✓ Đã tải cloud-config.json. Hãy tải tệp này lên GitHub, cùng thư mục với index.html.', true);
    }

    function install() {
        if (S.installed) return; S.installed = true;
        loadCfg();
        fetchRemoteConfig();
        ['saveToStorage', 'saveFolders', 'cmSave', 'saveStudentResultsToStorage'].forEach(wrap);
        ['openResultsModal', 'openClassManager'].forEach(wrapOpen);
        document.addEventListener('visibilitychange', function () { if (document.hidden) flushBeacon(); });
        window.addEventListener('pagehide', flushBeacon);
        var bsu = window.buildStudentShareUrl;
        if (typeof bsu === 'function') {
            window.buildStudentShareUrl = function (topic) {
                if (topic && teacherReady()) {
                    S.forcePub.add(topic.id); schedule(true);
                    var baseUrl = (typeof window.getEffectiveBaseUrl === 'function') ? window.getEffectiveBaseUrl() : (location.href.split('#')[0].split('?')[0]);
                    return baseUrl + '?id=' + encodeURIComponent(topic.id) + '&mode=hs&cl=' + token();
                }
                return bsu.apply(this, arguments);
            };
        }
        var esm = window.enableStudentModeUI;
        if (typeof esm === 'function') {
            window.enableStudentModeUI = function () {
                var r = esm.apply(this, arguments);
                try { S.stuInfo = {}; S.dirty = true; fetchRemoteConfig(); setTimeout(function () { schedule(true, true); }, 50); } catch (e) { }
                return r;
            };
        }
        installBtn(); updateBtn();
        window.addEventListener('online', function () { schedule(true, true); });
        document.addEventListener('visibilitychange', function () { if (!document.hidden) schedule(true, true); });
        window.addEventListener('focus', function () { if (Date.now() - S.lastPullTs > 4000) { S.lastPullTs = Date.now(); schedule(true, true); } });
        if (teacherReady()) { startPolling(); }
        S.dirty = true;
        setTimeout(function () { schedule(true); }, 900);
        setInterval(function () {
            if (studentReady() && !S.busy && (S.dirty || !S.lastOk || (!document.hidden && Date.now() - S.lastPullTs > 30000))) { S.lastPullTs = Date.now(); schedule(true, true); }   /* [CODE158] học sinh: 30 giây/lần (vẫn tải ngay khi mở lại tab / có mạng) */
        }, 8000);
    }

    function bootStudentLink() {
        try {
            if (!S.installed) install();
            var p = new URLSearchParams(location.search), id = p.get('id');
            if (!id || p.get('mode') !== 'hs') return false;
            var c = effStu(); if (!c) return false;
            window.enableStudentModeUI(); window.checkSavedLoginSession(true);
            var st = $('status-message'); if (st) st.textContent = '⏳ Đang tải đề thi từ máy chủ...';
            var cached = function () { var T = g('savedTopics'); return T.find(function (t) { return t && t.id === id; }) || null; };
            req('GET', 's', 'pub/' + enc(id)).then(function (env) {
                var o = env && typeof env.d === 'string' ? parseEnv(env) : null;
                if (!o) {
                    var c0 = cached(); if (c0) { window.applyTopic(c0); schedule(true); return; }
                    throw new Error('Đề thi này chưa được giáo viên xuất bản hoặc đã bị xóa.');
                }
                S.pubTopics[enc(o.id)] = o;
                var T = g('savedTopics'), i = T.findIndex(function (t) { return t && t.id === o.id; });
                if (i >= 0) T[i] = o; else T.push(o);
                S.applying = true; try { orig.saveToStorage ? orig.saveToStorage() : window.saveToStorage(); } catch (e) { } S.applying = false;
                window.applyTopic(o);
                schedule(true, true);
            }).catch(function (e) {
                var c1 = cached();
                if (c1) { window.applyTopic(c1); return; }
                window.showModal('Không tải được đề', (e && e.message ? e.message : 'Lỗi không xác định') + '\nHãy kiểm tra mạng rồi tải lại trang (hoặc nhờ giáo viên gửi lại link).', 'info');
            });
            return true;
        } catch (e) { return false; }
    }

    /* [CODE67] Học sinh dán link / mã MQC1 do giáo viên gửi để kết nối khi chưa mở bằng link */
    function setStudentToken(v) {
        v = String(v || '').trim();
        var m = v.match(/[?&]cl=([^&#\s]+)/);
        if (m) { try { v = decodeURIComponent(m[1]); } catch (e) { v = m[1]; } }
        var c = parseStuToken(v);
        if (!c) return false;
        c.ts = Date.now(); c.src = 'link'; S.stu = c; lsSet(LS_STU, c);
        S.meta = { cfgId: hash(c.u + '|' + c.p), buildId: String(window.__PRELOADED_BUILD_ID__ || ''), rev: {} }; saveMeta();
        schedule(true, true);
        return true;
    }

    window.CloudSync = {
        setStudentToken: setStudentToken,
        publishNow: function (topicId) {
            if (topicId) S.forcePub.add(String(topicId));
            S.dirty = true;
            if (!(teacherReady() || studentReady())) return Promise.resolve();
            if (S.busy) { S.again = true; return Promise.resolve(); }
            return sync();
        },
        liveCfg: function () { var c = effStu(); return c ? { u: c.u, p: c.p } : null; }, liveToken: token, tokenFor: tokenFor, parseToken: parseStuToken,
        getFbPool: getFbPool, pickLiveCfg: pickLiveCfg, nextFbIdx: nextFbIdx, saveFbPool: saveFbPool, testFbPool: testFbPool,
        testFbPoolUI: function () {
            if ($('fb-pool-codes') && window.CloudSync && window.CloudSync.saveFbPoolUI) {
                window.CloudSync.saveFbPoolUI();
            }
            var diag = $('fb-pool-diag');
            if (diag) diag.innerHTML = '<div style="font-size:12.5px;font-weight:800;color:#1d4ed8">⏳ Đang kiểm tra Ghi-Đọc-Xóa thật (PUT → GET → DELETE) trên từng kho Firebase...</div>';
            return testFbPool().then(function (rep) {
                if (!diag) return rep;
                if (!rep.results.length) {
                    diag.innerHTML = '<div style="font-size:12.5px;font-weight:800;color:#dc2626">⚠️ Chưa có kho Firebase nào được cấu hình.</div>';
                    return rep;
                }
                diag.innerHTML = rep.results.map(function (r) {
                    return r.ok
                        ? '<div style="margin-top:4px;padding:6px 10px;border-radius:8px;background:#ecfdf5;color:#047857;font-size:12.5px;font-weight:800">✅ Kho #' + r.idx + ': Ghi-Đọc-Xóa thật thành công (' + r.ms + ' ms) — ' + esc(r.u) + '</div>'
                        : '<div style="margin-top:4px;padding:6px 10px;border-radius:8px;background:#fef2f2;color:#b91c1c;font-size:12.5px;font-weight:800">❌ Kho #' + r.idx + ': ' + esc(r.error) + ' — ' + esc(r.u) + '</div>';
                }).join('');
                return rep;
            });
        },
        saveFbPoolUI: function () {
            var raw = ($('fb-pool-codes') || {}).value || '';
            var r = saveFbPool(raw);
            var st = $('fb-pool-status');
            var total = getFbPool().length;
            var bg = $('fb-pool-badge');
            if (bg) bg.textContent = total + ' kho Live (~' + (total * 100) + ' kết nối)';
            if (!r.ok) {
                if (st) { st.style.color = '#dc2626'; st.textContent = '⚠️ Đã lưu ' + r.saved.length + ' kho hợp lệ, bỏ qua ' + r.invalid.length + ' mã sai định dạng.'; }
                return r;
            }
            if (st) { st.style.color = '#047857'; st.textContent = '✅ Đã lưu! Tổng ' + total + ' kho Live (~' + (total * 100) + ' kết nối).'; }
            return r;
        },
        install: install, bootStudentLink: bootStudentLink, openUI: openUI, closeUI: closeUI,
        connect: connect, connectCode: connectCode, disconnect: disconnect, syncNow: syncNow,
        copyFull: copyFull, copyRules: copyRules, schedule: schedule, sync: sync, retry: retry,
        statusHtml: statusHtml, checkServer: checkServer, refreshResultsNow: refreshResultsNow,
        hintHtml: hintHtml, studentBannerHtml: studentBannerHtml, studentRefresh: studentRefresh, studentConnect: studentConnect, downloadConfigJson: downloadConfigJson, pullAllResults: pullAllResults, noteResultDeleted: noteResultDeleted,
        adoptOrphanResults: adoptOrphanResults, unifySameTitleResults: unifySameTitleResults,
        linkSuffix: function () { var t = (S.cfg || effStu()) ? token() : ''; return t ? '&cl=' + t : ''; },
        resetGasUrlsUI: function () {
            if (!window.GasBridge || typeof window.GasBridge.resetToEmbeddedConfig !== 'function') return;
            var res = window.GasBridge.resetToEmbeddedConfig();
            if (res && res.ok) {
                var ta = $('gas-urls');
                if (ta) ta.value = (res.config.urls || []).join('\n');
                var box = $('gas-test-status');
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#ecfdf5;color:#047857;font-weight:800;font-size:13.5px">✅ Đã nạp lại ' + res.config.urls.length + ' link mặc định từ embedded-data.js.</div>';
                setMsg('✅ Đã nạp lại link mặc định.', true);
            }
        },
        saveGasConfig: function () {
            if (!window.GasBridge) return;
            var mode = ($('gas-mode') || {}).value || 'hybrid';
            var rawUrls = ($('gas-urls') || {}).value || '';
            var key = ($('gas-key') || {}).value || '';
            var res = window.GasBridge.saveConfig({ mode: mode, urls: rawUrls, key: key });
            var box = $('gas-test-status');
            if (!res.ok) {
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#fef2f2;color:#b91c1c;font-weight:800;font-size:13.5px">❌ ' + esc(res.error) + '</div>';
                setMsg('❌ ' + res.error, false);
                return res;
            }
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#ecfdf5;color:#047857;font-weight:800;font-size:13.5px">✅ Đã lưu cấu hình Hướng A (' + esc(res.config.mode) + ' • ' + res.config.urls.length + ' link). Bấm "Kiểm tra kết nối" để xác nhận máy chủ.</div>';
            setMsg('✅ Đã lưu cấu hình Hướng A.', true);
            return res;
        },
        testGasConnection: function () {
            if (!window.GasBridge) return Promise.resolve();
            var mode = ($('gas-mode') || {}).value || 'hybrid';
            var rawUrls = ($('gas-urls') || {}).value || '';
            var key = ($('gas-key') || {}).value || '';
            var saved = window.GasBridge.saveConfig({ mode: mode, urls: rawUrls, key: key });
            var box = $('gas-test-status');
            if (!saved.ok) {
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#fef2f2;color:#b91c1c;font-weight:800;font-size:13.5px">❌ ' + esc(saved.error) + '</div>';
                return Promise.resolve(saved);
            }
            if (!saved.config.urls.length) {
                var msg = '⚠️ Hãy dán ít nhất 1 link Web App Apps Script (/exec) trước khi kiểm tra.';
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#fef2f2;color:#b91c1c;font-weight:800;font-size:13.5px">' + msg + '</div>';
                return Promise.resolve({ ok: false, error: msg });
            }
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13.5px">⏳ Đang gọi kiểm tra ' + saved.config.urls.length + ' máy chủ Apps Script...</div>';
            return window.GasBridge.pingAll(saved.config.urls, saved.config.key).then(function (report) {
                var out = '';
                report.results.forEach(function (r, idx) {
                    var roleTag = idx === 0 ? 'Chính — Drive &amp; Sheets' : 'Trạm phụ — Nộp bài Sheets';
                    if (r.ok) {
                        var verLabel = r.gasVersion ? ('Phiên bản ' + esc(r.gasVersion)) : 'Bản cũ';
                        var isOldPrimary = (idx === 0 && r.oldGasVersion);
                        var bg = isOldPrimary ? '#fef2f2;border:1px solid #fca5a5;color:#b91c1c' : '#ecfdf5;border:1px solid #86efac;color:#047857';
                        var icon = isOldPrimary ? '⚠️' : '✅';
                        var sheetNote = r.missingSheets && r.missingSheets.length
                            ? 'Thiếu trang tính: ' + r.missingSheets.join(', ')
                            : 'Đủ 4 trang tính';
                        out += '<div style="margin-top:6px;padding:10px 12px;border-radius:10px;background:' + bg + ';font-weight:800;font-size:13px">' + icon + ' Link #' + (idx + 1) + ' (' + roleTag + '): ' + verLabel + ' (' + r.latencyMs + ' ms) • ' + esc(sheetNote) + (isOldPrimary ? ' — <b>Cần cập nhật bản mới (v20.5) mới được ghi Drive!</b>' : '') + '</div>';
                        if (idx === 0 && r.driveHealth) {
                            var dh = r.driveHealth;
                            var dhClean = !!dh.clean3Zones;
                            var dhBg = dhClean ? '#eff6ff;border:1px solid #93c5fd;color:#1d4ed8' : '#fffbeb;border:1px solid #fcd34d;color:#b45309';
                            var dhText = dhClean
                                ? ('🟢 Sức khỏe Drive 3 vùng: Sạch chuẩn 3 vùng • Mục lục đang có ' + Number(dh.indexFolderCount || 0) + ' thư mục &amp; ' + Number(dh.indexTopicCount || 0) + ' đề thi.')
                                : ('🟠 Sức khỏe Drive 3 vùng: Phát hiện ' + Number(dh.legacyFolderCount || 0) + ' thư mục rác cũ ở gốc (' + esc((dh.legacyFolders || []).slice(0, 6).join(', ')) + '). Hãy bấm nút <b>Quy hoạch Drive 3 vùng</b> để dọn sạch 1 chạm!');
                            out += '<div style="margin-top:6px;padding:10px 12px;border-radius:10px;background:' + dhBg + ';font-weight:800;font-size:13px">' + dhText + '</div>';
                        }
                    } else {
                        out += '<div style="margin-top:6px;padding:10px 12px;border-radius:10px;background:#fef2f2;border:1px solid #fca5a5;color:#b91c1c;font-weight:800;font-size:13px">❌ Link #' + (idx + 1) + ' (' + roleTag + '): ' + esc(r.error || 'Lỗi không xác định') + '</div>';
                    }
                });
                if (box) box.innerHTML = out;
                setMsg(report.allOk ? '✅ Kết nối Apps Script thành công!' : '⚠️ Có link Apps Script chưa kết nối được.', report.allOk);
                return report;
            });
        },
        syncClassesAndAccountsGas: function () {
            if (!window.GasBridge) return Promise.resolve();
            var box = $('gas-test-status');
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang đồng bộ Lớp học &amp; Tài khoản HS lên Google Sheets...</div>';
            return Promise.all([
                window.GasBridge.syncClassesToGas(),
                window.GasBridge.syncAllAccountsToGas()
            ]).then(function (arr) {
                var cRes = arr[0] || {}, aRes = arr[1] || {};
                var ok = !!(cRes.ok && aRes.ok);
                var msg = ok
                    ? ('✅ Đã đồng bộ lên Sheets: ' + (cRes.count || 0) + ' lớp học &amp; ' + (aRes.count || 0) + ' tài khoản HS.')
                    : ('⚠️ Đồng bộ chưa đủ: ' + (cRes.error || aRes.error || 'Lỗi kết nối'));
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:' + (ok ? '#ecfdf5;color:#047857' : '#fef2f2;color:#b91c1c') + ';font-weight:800;font-size:13px">' + msg + '</div>';
                var cmSt = $('cm-gas-status'); if (cmSt) { cmSt.style.color = ok ? '#047857' : '#b91c1c'; cmSt.innerHTML = msg; }
                return { ok: ok, classes: cRes, accounts: aRes };
            });
        },
        pullClassesAndAccountsGas: function () {
            if (!window.GasBridge) return Promise.resolve();
            var box = $('gas-test-status');
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang tải Lớp học &amp; Tài khoản HS từ Google Sheets...</div>';
            return window.GasBridge.pullClassesAndAccountsFromGas().then(function (res) {
                if (res && res.ok) {
                    try { if (window.ClassNet && ClassNet.onSyncDone) ClassNet.onSyncDone(); } catch (e) { }
                    if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#ecfdf5;color:#047857;font-weight:800;font-size:13px">✅ Đã tải &amp; gộp từ Sheets: ' + res.classesAdded + ' lớp mới (tổng ' + res.classesTotal + ' lớp), ' + res.accountsAdded + ' tài khoản HS mới.</div>';
                    var cmSt2 = $('cm-gas-status'); if (cmSt2) { cmSt2.style.color = '#047857'; cmSt2.textContent = '✅ Đã tải ' + res.classesTotal + ' lớp & ' + res.accountsAdded + ' TK mới.'; }
                } else {
                    if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#fef2f2;color:#b91c1c;font-weight:800;font-size:13px">❌ ' + esc((res && res.error) || 'Không tải được dữ liệu.') + '</div>';
                }
                return res;
            });
        },
        backupBankGas: function () {
            if (!window.GasBridge) return Promise.resolve();
            var box = $('gas-test-status');
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang sao lưu Ngân hàng câu hỏi lên Google Sheets...</div>';
            return window.GasBridge.backupBankToGas().then(function (res) {
                var ok = !!(res && res.ok);
                var msg = ok
                    ? ('✅ Đã sao lưu Ngân hàng đề lên Sheets (' + (res.questionCount || 0) + ' câu hỏi, chia ' + (res.chunks || 1) + ' gói).')
                    : ('❌ ' + esc((res && res.error) || 'Sao lưu thất bại.'));
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:' + (ok ? '#ecfdf5;color:#047857' : '#fef2f2;color:#b91c1c') + ';font-weight:800;font-size:13px">' + msg + '</div>';
                return res;
            });
        },
        restoreBankGas: function () {
            if (!window.GasBridge) return Promise.resolve();
            var box = $('gas-test-status');
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang khôi phục Ngân hàng câu hỏi từ Google Sheets...</div>';
            return window.GasBridge.restoreBankFromGas().then(function (res) {
                var ok = !!(res && res.ok);
                var msg = ok
                    ? ('✅ Đã khôi phục Ngân hàng đề từ Sheets (' + (res.questionCount || 0) + ' câu hỏi).')
                    : ('❌ ' + esc((res && res.error) || 'Khôi phục thất bại.'));
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:' + (ok ? '#ecfdf5;color:#047857' : '#fef2f2;color:#b91c1c') + ';font-weight:800;font-size:13px">' + msg + '</div>';
                return res;
            });
        },
        quickPushDriveMain: function () {
            if (!window.GasBridge || !window.GasBridge.pushLibraryToDrive) return Promise.resolve();
            if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                if (!window.confirm('Đẩy Drive (Ghi đè 1-1):\nToàn bộ Thư viện, danh sách bài Học sinh xuất bản và đề trên Google Drive sẽ bị ghi đè khớp 100% với máy hiện tại (bài đã xóa trên máy cũng bị dọn khỏi Drive).\nTiếp tục?')) {
                    return Promise.resolve({ ok: false, cancelled: true });
                }
            }
            var st = $('main-drive-status');
            if (st) { st.classList.remove('hidden'); st.style.color = '#1d4ed8'; st.textContent = '⏳ Đang đẩy lên Drive...'; }
            return window.GasBridge.pushLibraryToDrive(function (prog) {
                if (st && prog) st.textContent = '⏳ Đang đẩy: ' + (prog.done || 0) + '/' + (prog.total || 0) + ' đề...';
            }).then(function (res) {
                var ok = !!(res && res.ok);
                var summaryMsg = ok
                    ? ('✅ Đẩy xong · Mới: ' + (res.newCount || 0) + ' · Cập nhật: ' + (res.updatedCount || 0) + ' · Bỏ qua: ' + (res.skippedCount || 0) + ' · Dọn: ' + (res.prunedCount || 0))
                    : ('❌ ' + ((res && res.error) || 'Lỗi đẩy Drive'));
                if (st) {
                    st.style.color = ok ? '#047857' : '#b91c1c';
                    st.textContent = summaryMsg;
                }
                if (typeof toast === 'function') toast(summaryMsg);
                return res;
            });
        },
        quickPullDriveMain: function () {
            if (!window.GasBridge || !window.GasBridge.pullLibraryFromDrive) return Promise.resolve();
            if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                if (!window.confirm('Kéo Drive (Ghi đè 1-1 về máy):\nToàn bộ đề thi và thư mục hiện có trên trình duyệt máy này sẽ bị xóa sạch và thay thế 100% bằng bản trên Google Drive.\nTiếp tục?')) {
                    return Promise.resolve({ ok: false, cancelled: true });
                }
            }
            var st = $('main-drive-status');
            if (st) { st.classList.remove('hidden'); st.style.color = '#1d4ed8'; st.textContent = '⏳ Đang kéo từ Drive...'; }
            return window.GasBridge.pullLibraryFromDrive(function (prog) {
                if (st && prog) st.textContent = '⏳ Đang kéo: ' + (prog.done || 0) + '/' + (prog.total || 0) + ' đề...';
            }).then(function (res) {
                var ok = !!(res && res.ok);
                if (st) {
                    st.style.color = ok ? '#047857' : '#b91c1c';
                    st.textContent = ok ? ('✅ Kéo xong · Tải mới: ' + (res.pulledCount || 0) + ' · Bỏ qua (có sẵn): ' + (res.reusedCount || 0)) : ('❌ ' + ((res && res.error) || 'Lỗi kéo Drive'));
                }
                if (typeof toast === 'function') toast(ok ? '✅ Đã kéo Thư viện & MinMap từ Drive!' : ('❌ ' + ((res && res.error) || 'Lỗi kéo Drive')));
                return res;
            });
        },
        pushLibraryToDriveGas: function () {
            if (!window.GasBridge || !window.GasBridge.pushLibraryToDrive) return Promise.resolve();
            if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                if (!window.confirm('Đẩy Drive (Ghi đè 1-1):\nToàn bộ Thư viện, danh sách bài Học sinh xuất bản và đề trên Google Drive sẽ bị ghi đè khớp 100% với máy hiện tại (bài đã xóa trên máy cũng bị dọn khỏi Drive).\nTiếp tục?')) {
                    return Promise.resolve({ ok: false, cancelled: true });
                }
            }
            var box = $('gas-test-status');
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang chuẩn bị đẩy Thư viện &amp; MinMap lên Google Drive (GAS #1)...</div>';
            return window.GasBridge.pushLibraryToDrive(function (prog) {
                if (!box || !prog) return;
                box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang đẩy lên Drive: ' + (prog.done || 0) + '/' + (prog.total || 0) + ' đề...</div>';
            }).then(function (res) {
                var ok = !!(res && res.ok);
                var msg = ok
                    ? ('✅ Đẩy Drive xong · Mới: ' + (res.newCount || 0) + ' · Cập nhật: ' + (res.updatedCount || 0) + ' · Bỏ qua: ' + (res.skippedCount || 0) + ' · Dọn: ' + (res.prunedCount || 0) + ' (' + (res.imageCount || 0) + ' ảnh mới).')
                    : ('❌ ' + esc((res && res.error) || 'Đẩy lên Drive thất bại.'));
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:' + (ok ? '#ecfdf5;color:#047857' : '#fef2f2;color:#b91c1c') + ';font-weight:800;font-size:13px">' + msg + '</div>';
                return res;
            });
        },
        migrateDriveTo3ZonesGas: function () {
            if (!window.GasBridge || !window.GasBridge.migrateDriveTo3Zones) return Promise.resolve();
            if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                if (!window.confirm('Quy hoạch Google Drive thành 3 vùng chuẩn (01_ThuVien_DeThi, 02_MinMap_BaiGiang, 03_HeThong_MucLuc)?\nDữ liệu cũ được giữ nguyên an toàn.')) {
                    return Promise.resolve({ ok: false, cancelled: true });
                }
            }
            var box = $('gas-test-status');
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang quy hoạch Drive 3 vùng...</div>';
            return window.GasBridge.migrateDriveTo3Zones().then(function (res) {
                var ok = !!(res && res.ok);
                var msg = ok
                    ? ('✅ Quy hoạch xong · Mục lục: ' + (res.migratedIndexes || 0) + ' · MinMap: ' + (res.migratedDecks || 0) + ' bộ (' + (res.migratedImages || 0) + ' ảnh).')
                    : ('❌ ' + ((res && res.error) || 'Lỗi quy hoạch Drive (hãy cập nhật GAS v19).'));
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:' + (ok ? '#ecfdf5;color:#065f46' : '#fef2f2;color:#b91c1c') + ';font-weight:800;font-size:13px">' + msg + '</div>';
                if (typeof toast === 'function') toast(msg);
                return res;
            });
        },
        pullLibraryIndexOnlyGas: function () {
            if (!window.GasBridge || !window.GasBridge.pullLibraryIndexOnly) return Promise.resolve();
            if (typeof toast === 'function') toast('⏳ Đang kéo Mục lục Thư viện trực tiếp từ Drive...');
            return window.GasBridge.pullLibraryIndexOnly({ silent: false, forceDrive: true, syncFirebaseIfNewer: true }).then(function (res) {
                var ok = !!(res && res.ok);
                if (typeof toast === 'function') {
                    var syncNote = (ok && res.fbSynced) ? ' · Đã đồng bộ Firebase.' : '';
                    toast(ok
                        ? ('✅ Đã kéo Mục lục Drive: ' + (res.folderCount || 0) + ' thư mục · ' + (res.total || 0) + ' đề (bấm đề nào tải đề đó).' + syncNote)
                        : ('❌ ' + ((res && res.error) || 'Lỗi kéo Mục lục Drive')));
                }
                return res;
            });
        },
        pullLibraryFromDriveGas: function () {
            if (!window.GasBridge || !window.GasBridge.pullLibraryFromDrive) return Promise.resolve();
            if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                if (!window.confirm('Kéo Drive (Ghi đè 1-1 về máy):\nToàn bộ đề thi và thư mục hiện có trên trình duyệt máy này sẽ bị xóa sạch và thay thế 100% bằng bản trên Google Drive.\nTiếp tục?')) {
                    return Promise.resolve({ ok: false, cancelled: true });
                }
            }
            var box = $('gas-test-status');
            if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang tải Mục lục Thư viện từ Google Drive (GAS #1)...</div>';
            return window.GasBridge.pullLibraryFromDrive(function (prog) {
                if (!box || !prog) return;
                box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-weight:800;font-size:13px">⏳ Đang kéo từ Drive: ' + (prog.done || 0) + '/' + (prog.total || 0) + ' đề...</div>';
            }).then(function (res) {
                var ok = !!(res && res.ok);
                var msg = ok
                    ? ('✅ Đã kéo từ Drive: ' + (res.pulledCount || 0) + ' đề mới/cập nhật (tổng ' + (res.totalInIndex || 0) + ' đề trong Mục lục).')
                    : ('❌ ' + esc((res && res.error) || 'Kéo từ Drive thất bại.'));
                if (box) box.innerHTML = '<div style="padding:10px 12px;border-radius:10px;background:' + (ok ? '#ecfdf5;color:#047857' : '#fef2f2;color:#b91c1c') + ';font-weight:800;font-size:13px">' + msg + '</div>';
                return res;
            });
        },
        gas: function () { return window.GasBridge; },
        embedSnippet: function () {
            var c = effStu();
            var s = c ? 'window.__CLOUD_CONFIG__ = ' + JSON.stringify(c).replace(/</g, '\u003c') + '; ' : '';
            var extra = loadFbPoolRaw().map(function (x) { return { u: x.u, p: x.p }; });
            if (extra.length) s += 'window.__FB_POOL__ = ' + JSON.stringify(extra).replace(/</g, '\u003c') + '; ';
            if (window.GasBridge) s += window.GasBridge.embedSnippet();
            return s;
        },
        _state: S, _hash: hash, _enc: enc,
        api: { req: req, enc: enc, effStu: effStu, teacherReady: teacherReady, teacherFull: teacherFullReady, fullCode: fullCode, isStu: isStu, hash: hash, token: token,
                status: function () { return { lastOk: S.lastOk, lastErr: S.lastErr, busy: S.busy }; } }
    };
})();

// === [gas-bridge-module] ===
/* ======================================================================
   [HƯỚNG A - MICRO-TASK 2] GAS BRIDGE: CẤU HÌNH & KIỂM TRA KẾT NỐI APPS SCRIPT
   - Lưu cấu hình vào localStorage (matrix_gas_cfg_v1) + đọc fallback window.__GAS_CONFIG__.
   - Hỗ trợ 3 chế độ: hybrid (Hướng A 2 tầng), gas (Chỉ Apps Script), firebase (Chỉ Firebase).
   - Hỗ trợ 1 hoặc nhiều link /exec (xoay vòng chia tải ở các chặng sau).
   - Kiểm tra kết nối bằng GET ?action=ping (không gửi custom header để tránh lỗi CORS).
====================================================================== */
(function () {
    var LS_GAS_CFG = 'matrix_gas_cfg_v1';
    var LS_GAS_EMB_SIG = 'matrix_gas_emb_sig_v1';
    var lastStuPullStatus = null;
    var _topicFetchInflight = {};
    var EXPECTED_SHEETS = ['DeThi_CauHinh', 'KetQua_NopBai', 'LopHoc_TaiKhoan', 'PhongThi_Live'];
    var rrIndex = Math.floor(Math.random() * 1000);

    function safeJsonParse(raw, fallback) {
        try { return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
    }

    function normalizeMode(m) {
        return (m === 'gas' || m === 'firebase' || m === 'hybrid') ? m : 'hybrid';
    }

    function parseUrls(input) {
        var list = Array.isArray(input) ? input : String(input || '').split(/[\r\n,;]+/);
        var seen = {};
        var valid = [];
        var invalid = [];
        for (var i = 0; i < list.length; i++) {
            var u = String(list[i] || '').trim();
            if (!u) continue;
            if (!/^https:\/\//i.test(u) || u.indexOf('script.google.com') === -1 || u.indexOf('/exec') === -1) {
                invalid.push(u);
                continue;
            }
            if (!seen[u]) {
                seen[u] = true;
                valid.push(u);
            }
        }
        return { valid: valid, invalid: invalid };
    }

    function getConfig() {
        var saved = null;
        try {
            if (typeof localStorage !== 'undefined') {
                saved = safeJsonParse(localStorage.getItem(LS_GAS_CFG), null);
            }
        } catch (e) { }
        var emb = (typeof window !== 'undefined' && window.__GAS_CONFIG__ && typeof window.__GAS_CONFIG__ === 'object') ? window.__GAS_CONFIG__ : null;
        var embParsed = emb ? parseUrls(emb.urls || []) : { valid: [] };
        if (embParsed.valid.length) {
            var embSig = embParsed.valid.join('|');
            var prevSig = null;
            try {
                if (typeof localStorage !== 'undefined') prevSig = localStorage.getItem(LS_GAS_EMB_SIG);
            } catch (e) { }
            if (prevSig !== embSig) {
                saved = saved && typeof saved === 'object' ? saved : {};
                saved.urls = embParsed.valid.slice();
                if (!saved.mode) saved.mode = emb.mode || 'hybrid';
                if (!saved.key && emb.key) saved.key = emb.key;
                try {
                    if (typeof localStorage !== 'undefined') {
                        localStorage.setItem(LS_GAS_CFG, JSON.stringify({ mode: normalizeMode(saved.mode), urls: saved.urls, key: String(saved.key || '').trim() }));
                        localStorage.setItem(LS_GAS_EMB_SIG, embSig);
                    }
                } catch (e) { }
            }
        }
        if (!saved && emb) saved = emb;
        saved = saved || {};
        var parsed = parseUrls(saved.urls || []);
        if (!parsed.valid.length && embParsed.valid.length) {
            parsed = embParsed;
            if (!saved.mode) saved.mode = emb.mode;
            if (!saved.key && emb.key) saved.key = emb.key;
        }
        return {
            mode: normalizeMode(saved.mode),
            urls: parsed.valid,
            key: String(saved.key || '').trim()
        };
    }

    function resetToEmbeddedConfig() {
        var emb = (typeof window !== 'undefined' && window.__GAS_CONFIG__ && typeof window.__GAS_CONFIG__ === 'object') ? window.__GAS_CONFIG__ : null;
        var embParsed = emb ? parseUrls(emb.urls || []) : { valid: [] };
        if (!embParsed.valid.length) return { ok: false, error: 'Không có link mặc định trong embedded-data.js.' };
        var cfg = {
            mode: normalizeMode(emb.mode || 'hybrid'),
            urls: embParsed.valid.slice(),
            key: String(emb.key || '').trim()
        };
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(LS_GAS_CFG, JSON.stringify(cfg));
                localStorage.setItem(LS_GAS_EMB_SIG, embParsed.valid.join('|'));
            }
        } catch (e) { }
        return { ok: true, config: cfg };
    }

    function saveConfig(input) {
        input = input || {};
        var mode = normalizeMode(input.mode);
        var parsed = parseUrls(input.urls || '');
        if (parsed.invalid.length > 0) {
            return {
                ok: false,
                error: 'Link không đúng định dạng Web App Apps Script (phải bắt đầu bằng https://script.google.com/... và kết thúc bằng /exec): ' + parsed.invalid[0]
            };
        }
        if (mode === 'gas' && parsed.valid.length === 0) {
            return {
                ok: false,
                error: 'Chế độ "Chỉ Google Apps Script" yêu cầu nhập ít nhất 1 link /exec.'
            };
        }
        var cfg = {
            mode: mode,
            urls: parsed.valid,
            key: String(input.key || '').trim()
        };
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(LS_GAS_CFG, JSON.stringify(cfg));
            }
        } catch (e) {
            return { ok: false, error: 'Không lưu được vào bộ nhớ trình duyệt: ' + (e.message || e) };
        }
        return { ok: true, config: cfg };
    }

    function pickUrl(seed) {
        var cfg = getConfig();
        if (!cfg.urls.length) return '';
        if (typeof seed === 'number' && isFinite(seed)) {
            return cfg.urls[Math.abs(Math.floor(seed)) % cfg.urls.length];
        }
        var u = cfg.urls[rrIndex % cfg.urls.length];
        rrIndex = (rrIndex + 1) % cfg.urls.length;
        return u;
    }

    function pingUrl(url, key) {
        var started = Date.now();
        var sep = url.indexOf('?') >= 0 ? '&' : '?';
        var fullUrl = url + sep + 'action=ping' + (key ? '&key=' + encodeURIComponent(key) : '') + '&_t=' + started;
        return fetch(fullUrl, { method: 'GET', redirect: 'follow' }).then(function (res) {
            return res.text().then(function (txt) {
                var data = safeJsonParse(txt, null);
                var latencyMs = Date.now() - started;
                if (!res.ok) {
                    return { url: url, ok: false, latencyMs: latencyMs, error: 'HTTP ' + res.status };
                }
                if (!data) {
                    return { url: url, ok: false, latencyMs: latencyMs, error: 'Phản hồi không phải JSON (kiểm tra quyền "Anyone / Bất kỳ ai" khi triển khai Web App).' };
                }
                if (!data.ok || data.status !== 'OK') {
                    return { url: url, ok: false, latencyMs: latencyMs, error: data.message || data.error || 'Máy chủ trả về trạng thái lỗi.' };
                }
                var sheets = Array.isArray(data.sheets) ? data.sheets : [];
                var missing = EXPECTED_SHEETS.filter(function (s) { return sheets.indexOf(s) === -1; });
                return {
                    url: url,
                    ok: true,
                    latencyMs: latencyMs,
                    app: data.app || '',
                    version: data.version || '',
                    gasVersion: (typeof data.version === 'string' && data.version.indexOf('v20.5') === 0) ? data.version : (data.gasVersion || data.version || ''),
                    oldGasVersion: !(function (v) { return v === 'v20.3' || v === 'v20.4' || (typeof v === 'string' && v.indexOf('v20.5') === 0); })((typeof data.version === 'string' && data.version.indexOf('v20.5') === 0) ? data.version : (data.gasVersion || data.version || '')),
                    driveHealth: data.driveHealth || null,
                    sheets: sheets,
                    missingSheets: missing
                };
            });
        }).catch(function (err) {
            return {
                url: url,
                ok: false,
                latencyMs: Date.now() - started,
                error: 'Không kết nối được (' + (err && err.message ? err.message : 'Lỗi mạng/CORS') + ')'
            };
        });
    }

    function pingAll(urls, key) {
        var parsed = parseUrls(urls);
        var list = parsed.valid;
        if (!list.length) {
            return Promise.resolve({ allOk: false, results: [] });
        }
        return Promise.all(list.map(function (u) { return pingUrl(u, key); })).then(function (results) {
            var allOk = results.length > 0 && results.every(function (r) { return r.ok; });
            return { allOk: allOk, results: results };
        });
    }

    function embedSnippet() {
        var cfg = getConfig();
        if (!cfg.urls.length && cfg.mode === 'hybrid') return '';
        var pub = { mode: cfg.mode, urls: cfg.urls, key: cfg.key };
        return 'window.__GAS_CONFIG__ = ' + JSON.stringify(pub).replace(/</g, '\u003c') + '; ';
    }

    var LS_GAS_QUEUE = 'matrix_gas_retry_q_v1';

    function getQueue() {
        try {
            if (typeof localStorage === 'undefined') return [];
            var q = safeJsonParse(localStorage.getItem(LS_GAS_QUEUE), []);
            return Array.isArray(q) ? q : [];
        } catch (e) { return []; }
    }

    function saveQueue(q) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(LS_GAS_QUEUE, JSON.stringify(Array.isArray(q) ? q : []));
            }
        } catch (e) { }
    }

    function getQueueCount() { return getQueue().length; }

    function enqueueResult(submitId, payload) {
        var q = getQueue();
        var idx = -1;
        for (var i = 0; i < q.length; i++) {
            if (q[i] && q[i].submitId === submitId) { idx = i; break; }
        }
        var item = { submitId: submitId, payload: payload, attempts: (idx >= 0 ? (q[idx].attempts || 0) : 0), ts: Date.now() };
        if (idx >= 0) q[idx] = item; else q.push(item);
        saveQueue(q);
    }

    function removeFromQueue(submitId) {
        var q = getQueue().filter(function (x) { return x && x.submitId !== submitId; });
        saveQueue(q);
    }

    function postToGas(payload, retryLeft, seed, attemptIdx) {
        var cfg = getConfig();
        if (cfg.mode === 'firebase' || !cfg.urls.length) {
            return Promise.resolve({ ok: false, skipped: true });
        }
        var url = pickUrl(seed);
        var primaryUrl = pickPrimaryUrl() || url;
        var bodyObj = Object.assign({}, payload, cfg.key ? { key: cfg.key } : {});
        return ensurePrimaryGasVersion(primaryUrl, cfg.key).catch(function () { return null; }).then(function (gate) {
            if (gate && gate.blockedByVersionGate) {
                var gErr = new Error(gate.error || 'Chặn gửi dữ liệu do Link GAS đang chạy bản cũ (< v20.3).');
                gErr.blockedByVersionGate = true;
                throw gErr;
            }
            return fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify(bodyObj),
                redirect: 'follow'
            });
        }).then(function (res) {
            return res.text().then(function (txt) {
                var data = safeJsonParse(txt, null);
                if (!res.ok || !data || !data.ok) {
                    throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
                }
                return data;
            });
        }).catch(function (err) {
            if (err && err.blockedByVersionGate) throw err;
            if ((retryLeft || 0) > 0) {
                var att = attemptIdx || 0;
                var backoffMs = Math.min(12000, 800 * Math.pow(2, att)) + Math.floor(Math.random() * 500);
                var nextSeed = (typeof seed === 'number' ? seed : 0) + 1;
                return new Promise(function (resolve) {
                    setTimeout(function () {
                        resolve(postToGas(payload, retryLeft - 1, nextSeed, att + 1));
                    }, backoffMs);
                });
            }
            throw err;
        });
    }

    function mapResultToGas(topicId, r, examTitle) {
        r = r || {};
        var submitId = String(r.id || ('res_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)));
        return {
            submitId: submitId,
            submittedAt: r.submittedAt || new Date().toISOString(),
            examId: String(topicId || 'default_topic'),
            examTitle: String(examTitle || ''),
            studentName: String(r.studentName || 'Học sinh'),
            className: String(r.className || r.studentClass || ''),
            sbd: String(r.studentUser || ''),
            score: (r.score10 !== null && r.score10 !== undefined) ? Number(r.score10) : Number(r.scorePercent || 0),
            totalQuestions: Number(r.totalQuestions || 0),
            durationSec: Number(r.durationSec || 0),
            detail: {
                mode: r.mode || 'exam',
                scorePercent: r.scorePercent,
                score10: r.score10,
                firstTryCorrect: r.firstTryCorrect,
                studentClass: r.studentClass,
                classIds: r.classIds || null,
                submittedTs: r.submittedTs || Date.now(),
                rawDetail: r.detail || null
            }
        };
    }

    function submitResult(topicId, resultObj, examTitle, opts) {
        opts = opts || {};
        var cfg = getConfig();
        if (cfg.mode === 'firebase' || !cfg.urls.length) {
            return Promise.resolve({ ok: false, skipped: true });
        }
        var mapped = mapResultToGas(topicId, resultObj, examTitle);
        var payload = { action: 'submitResult', result: mapped };
        var maxJitter = (typeof opts.maxJitterMs === 'number') ? opts.maxJitterMs : 3500;
        var delayMs = maxJitter > 0 ? Math.floor(Math.random() * maxJitter) : 0;
        var retries = (typeof opts.retries === 'number') ? opts.retries : 4; // tổng 5 lần thử xoay vòng Pool GAS

        return new Promise(function (resolve) {
            setTimeout(function () {
                postToGas(payload, retries).then(function (res) {
                    removeFromQueue(mapped.submitId);
                    resolve({ ok: true, submitId: mapped.submitId, duplicate: !!res.duplicate, jitterMs: delayMs });
                }).catch(function (err) {
                    enqueueResult(mapped.submitId, payload);
                    resolve({ ok: false, queued: true, submitId: mapped.submitId, error: (err && err.message) || String(err) });
                });
            }, delayMs);
        });
    }

    function flushQueue() {
        var cfg = getConfig();
        if (cfg.mode === 'firebase' || !cfg.urls.length) return Promise.resolve({ ok: true, sent: 0, remaining: getQueueCount() });
        var q = getQueue();
        if (!q.length) return Promise.resolve({ ok: true, sent: 0, remaining: 0 });
        var sent = 0;
        return q.reduce(function (p, item) {
            return p.then(function () {
                return postToGas(item.payload, 1).then(function () {
                    removeFromQueue(item.submitId);
                    sent++;
                }).catch(function () { });
            });
        }, Promise.resolve()).then(function () {
            return { ok: true, sent: sent, remaining: getQueueCount() };
        });
    }

    function fetchResults(filterExamId, filterClass) {
        var cfg = getConfig();
        if (cfg.mode === 'firebase' || !cfg.urls.length) {
            return Promise.resolve({ ok: false, items: [], error: 'Chưa cấu hình link Apps Script.' });
        }
        var url = pickUrl();
        var sep = url.indexOf('?') >= 0 ? '&' : '?';
        var fullUrl = url + sep + 'action=getResults' +
            (cfg.key ? '&key=' + encodeURIComponent(cfg.key) : '') +
            (filterExamId ? '&examId=' + encodeURIComponent(filterExamId) : '') +
            (filterClass ? '&className=' + encodeURIComponent(filterClass) : '') +
            '&_t=' + Date.now();
        return fetch(fullUrl, { method: 'GET', redirect: 'follow' }).then(function (res) {
            return res.text().then(function (txt) {
                var data = safeJsonParse(txt, null);
                if (!res.ok || !data || !data.ok) {
                    return { ok: false, items: [], error: (data && (data.message || data.error)) || ('HTTP ' + res.status) };
                }
                return { ok: true, items: Array.isArray(data.items) ? data.items : [] };
            });
        }).catch(function (err) {
            return { ok: false, items: [], error: (err && err.message) || 'Lỗi mạng' };
        });
    }

    function mergeGasResultsToLocal() {
        return fetchResults().then(function (res) {
            if (!res.ok) return { ok: false, added: 0, total: 0, error: res.error };
            var cur = {};
            try {
                if (typeof localStorage !== 'undefined') {
                    cur = safeJsonParse(localStorage.getItem('matrix_student_results_v1'), {}) || {};
                }
            } catch (e) { cur = {}; }
            var added = 0;
            res.items.forEach(function (it) {
                if (!it || !it.submitId) return;
                var topicKey = String(it.examId || 'default_topic');
                if (!Array.isArray(cur[topicKey])) cur[topicKey] = [];
                var det = (it.detail && typeof it.detail === 'object') ? it.detail : {};
                var rec = {
                    id: String(it.submitId),
                    mode: String(det.mode || 'exam'),
                    studentName: String(it.studentName || 'Học sinh'),
                    studentClass: String(det.studentClass || it.className || ''),
                    studentUser: String(it.sbd || ''),
                    scorePercent: (det.scorePercent !== undefined) ? det.scorePercent : it.score,
                    score10: (det.score10 !== undefined) ? det.score10 : it.score,
                    firstTryCorrect: det.firstTryCorrect || 0,
                    totalQuestions: Number(it.totalQuestions || 0),
                    submittedAt: String(it.submittedAt || ''),
                    submittedTs: Number(det.submittedTs || Date.parse(it.submittedAt) || Date.now()),
                    classIds: det.classIds || undefined,
                    className: it.className || undefined,
                    detail: det.rawDetail || null
                };
                var idx = cur[topicKey].findIndex(function (x) { return x && x.id === rec.id; });
                if (idx < 0) {
                    cur[topicKey].push(rec);
                    added++;
                } else if (rec.detail && !cur[topicKey][idx].detail) {
                    cur[topicKey][idx] = rec;
                }
                cur[topicKey].sort(function (a, b) { return (b.submittedTs || 0) - (a.submittedTs || 0); });
            });
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem('matrix_student_results_v1', JSON.stringify(cur));
                }
            } catch (e) { }
            return { ok: true, added: added, total: res.items.length };
        });
    }

    try {
        if (typeof window !== 'undefined' && window.addEventListener) {
            window.addEventListener('online', function () { flushQueue(); });
            setTimeout(function () { flushQueue(); }, 2500);
            setInterval(function () { if ((typeof navigator === 'undefined' || navigator.onLine !== false) && getQueueCount() > 0) flushQueue(); }, 45000);
        }
    } catch (e) { }

    function isGasEnabled() {
        var cfg = getConfig();
        return cfg.mode !== 'firebase' && cfg.urls.length > 0;
    }

    function safeAccKey(u) {
        return 'HS_ACC_' + String(u || '').replace(/[^a-zA-Z0-9._-]/g, '_');
    }

    function getFromGas(action, extraParams) {
        var cfg = getConfig();
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var url = pickUrl();
        var primaryUrl = pickPrimaryUrl() || url;
        var sep = url.indexOf('?') >= 0 ? '&' : '?';
        var qs = 'action=' + encodeURIComponent(action) + (cfg.key ? '&key=' + encodeURIComponent(cfg.key) : '');
        if (extraParams) {
            Object.keys(extraParams).forEach(function (k) {
                if (extraParams[k] !== undefined && extraParams[k] !== null && extraParams[k] !== '') {
                    qs += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(String(extraParams[k]));
                }
            });
        }
        return ensurePrimaryGasVersion(primaryUrl, cfg.key).catch(function () { return null; }).then(function (gate) {
            if (gate && gate.blockedByVersionGate) {
                return { ok: false, blockedByVersionGate: true, error: gate.error || 'Chặn đọc dữ liệu do Link GAS đang chạy bản cũ (< v20.3).' };
            }
            return fetch(url + sep + qs + '&_t=' + Date.now(), { method: 'GET', redirect: 'follow' }).then(function (res) {
            return res.text().then(function (txt) {
                var data = safeJsonParse(txt, null);
                if (!res.ok || !data || !data.ok) {
                    return { ok: false, error: (data && (data.message || data.error)) || ('HTTP ' + res.status) };
                }
                return data;
            });
            }).catch(function (err) {
                return { ok: false, error: (err && err.message) || 'Lỗi mạng' };
            });
        });
    }

    function syncClassesToGas() {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var classes = [];
        try {
            if (typeof localStorage !== 'undefined') {
                classes = safeJsonParse(localStorage.getItem('matrix_classes_v1'), []) || [];
            }
        } catch (e) { classes = []; }
        if (!Array.isArray(classes)) classes = [];
        return postToGas({
            action: 'saveClassData',
            keyName: 'ALL_CLASSES',
            title: 'Danh sách Lớp học (' + classes.length + ')',
            data: { classes: classes, updatedAt: Date.now() }
        }, 1).then(function () {
            return { ok: true, count: classes.length };
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function saveAccountToGas(u, rec) {
        if (!isGasEnabled() || !u || !rec) return Promise.resolve(false);
        return postToGas({
            action: 'saveClassData',
            keyName: safeAccKey(u),
            title: String(rec.className || rec.fullName || u),
            data: { username: u, account: rec }
        }, 1).then(function () { return true; }).catch(function () { return false; });
    }

    function syncAllAccountsToGas() {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var db = { users: {} };
        try {
            if (typeof localStorage !== 'undefined') {
                db = safeJsonParse(localStorage.getItem('matrix_hs_accounts_v1'), { users: {} }) || { users: {} };
            }
        } catch (e) { db = { users: {} }; }
        var users = (db && db.users && typeof db.users === 'object') ? db.users : {};
        var keys = Object.keys(users);
        return postToGas({
            action: 'saveClassData',
            keyName: 'HS_ACCOUNTS',
            title: 'Tài khoản Học sinh (' + keys.length + ')',
            data: { users: users, updatedAt: Date.now() }
        }, 1).then(function () {
            return { ok: true, count: keys.length };
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function getAccountFromGas(u) {
        if (!isGasEnabled() || !u) return Promise.resolve(null);
        return getFromGas('getClassData', { keyName: safeAccKey(u) }).then(function (r1) {
            if (r1 && r1.ok && r1.data && r1.data.account) return r1.data.account;
            return getFromGas('getClassData', { keyName: 'HS_ACCOUNTS' }).then(function (r2) {
                if (r2 && r2.ok && r2.data && r2.data.users && r2.data.users[u]) return r2.data.users[u];
                return null;
            });
        });
    }

    function pullClassesAndAccountsFromGas() {
        return Promise.all([
            getFromGas('getClassData', { keyName: 'ALL_CLASSES' }),
            getFromGas('getClassData', { keyName: 'HS_ACCOUNTS' })
        ]).then(function (arr) {
            var rCls = arr[0] || {}, rAcc = arr[1] || {};
            if (!rCls.ok && !rAcc.ok) return { ok: false, error: rCls.error || rAcc.error || 'Không tải được dữ liệu.' };

            var curClasses = [];
            var curAcc = { users: {} };
            try {
                if (typeof localStorage !== 'undefined') {
                    curClasses = safeJsonParse(localStorage.getItem('matrix_classes_v1'), []) || [];
                    curAcc = safeJsonParse(localStorage.getItem('matrix_hs_accounts_v1'), { users: {} }) || { users: {} };
                }
            } catch (e) { }
            if (!Array.isArray(curClasses)) curClasses = [];
            if (!curAcc || typeof curAcc.users !== 'object') curAcc = { users: {} };

            var classesAdded = 0, accountsAdded = 0;
            if (rCls.ok && rCls.data && Array.isArray(rCls.data.classes)) {
                rCls.data.classes.forEach(function (cls) {
                    if (!cls || !cls.id) return;
                    var idx = curClasses.findIndex(function (x) { return x && x.id === cls.id; });
                    if (idx < 0) { curClasses.push(cls); classesAdded++; }
                    else { curClasses[idx] = cls; }
                });
            }
            if (rAcc.ok && rAcc.data && rAcc.data.users && typeof rAcc.data.users === 'object') {
                Object.keys(rAcc.data.users).forEach(function (u) {
                    if (!curAcc.users[u]) { curAcc.users[u] = rAcc.data.users[u]; accountsAdded++; }
                });
            }

            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem('matrix_classes_v1', JSON.stringify(curClasses));
                    localStorage.setItem('matrix_hs_accounts_v1', JSON.stringify(curAcc));
                }
            } catch (e) { }
            return { ok: true, classesAdded: classesAdded, classesTotal: curClasses.length, accountsAdded: accountsAdded };
        });
    }

    function backupBankToGas() {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var meta = null, questions = null;
        try {
            if (typeof localStorage !== 'undefined') {
                meta = safeJsonParse(localStorage.getItem('matrix_bank_v1'), null);
                questions = safeJsonParse(localStorage.getItem('matrix_bank_questions_v1'), null);
            }
        } catch (e) { }
        var qCount = Array.isArray(questions) ? questions.length : (questions && typeof questions === 'object' ? Object.keys(questions).length : 0);
        return postToGas({
            action: 'saveBankData',
            keyName: 'MAIN',
            title: 'Sao lưu Ngân hàng câu hỏi',
            data: { meta: meta, questions: questions, savedAt: Date.now() }
        }, 1).then(function () {
            return { ok: true, questionCount: qCount, chunks: 1 };
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function restoreBankFromGas() {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        return getFromGas('getBankData', { keyName: 'MAIN' }).then(function (r) {
            if (!r || !r.ok || !r.data) {
                return { ok: false, error: (r && r.error) || 'Chưa có bản sao lưu Ngân hàng đề trên Sheets.' };
            }
            var payload = r.data;
            try {
                if (typeof localStorage !== 'undefined') {
                    if (payload.meta !== null && payload.meta !== undefined) {
                        localStorage.setItem('matrix_bank_v1', JSON.stringify(payload.meta));
                    }
                    if (payload.questions !== null && payload.questions !== undefined) {
                        localStorage.setItem('matrix_bank_questions_v1', JSON.stringify(payload.questions));
                    }
                }
            } catch (e) {
                return { ok: false, error: 'Không ghi được vào bộ nhớ trình duyệt: ' + (e.message || e) };
            }
            var qs = payload.questions;
            var qCount = Array.isArray(qs) ? qs.length : (qs && typeof qs === 'object' ? Object.keys(qs).length : 0);
            return { ok: true, questionCount: qCount };
        });
    }

    // [MT-18A] GAS #1 (urls[0]) la may chu chinh quan ly kho Google Drive (Topics/ & MinMap_Images/)
    function pickPrimaryUrl() {
        var cfg = getConfig();
        return (cfg.urls && cfg.urls.length) ? cfg.urls[0] : '';
    }

    var REQUIRED_PRIMARY_GAS_VERSION = 'v20.5-MT99b';
    var DRIVE_WRITE_ACTIONS = {
        saveLibIndex: true,
        savePubIndex: true,
        saveTopicToDrive: true,
        saveImageToDrive: true,
        saveImageBatchToDrive: true,
        saveFileToDrive: true,
        deleteFileFromDrive: true,
        pruneDriveTopics: true,
        resolveMinMapDeckTarget: true,
        saveMinMapDeckToDrive: true,
        deleteMinMapDeckFromDrive: true,
        saveMinMapImageToDrive: true,
        migrateDriveTo3Zones: true
    };
    var _primaryVerCache = { url: '', checkedAt: 0, ok: false, gasVersion: '', driveHealth: null };
    var _primaryVerInflight = null;
    var _verWarnShownAt = 0;

    function resetPrimaryVersionGate() {
        _primaryVerCache = { url: '', checkedAt: 0, ok: false, gasVersion: '', driveHealth: null };
        _primaryVerInflight = null;
    }

    function ensurePrimaryGasVersion(url, key) {
        var now = Date.now();
        if (_primaryVerCache.url === url && _primaryVerCache.ok && (now - _primaryVerCache.checkedAt) < 300000) {
            return Promise.resolve({ ok: true, gasVersion: _primaryVerCache.gasVersion, driveHealth: _primaryVerCache.driveHealth });
        }
        if (_primaryVerInflight && _primaryVerInflight.url === url) {
            return _primaryVerInflight.promise;
        }
        var cfgAll = getConfig();
        var url2 = (cfgAll.urls && cfgAll.urls.length > 1 && cfgAll.urls[1] !== url) ? cfgAll.urls[1] : '';
        var p2 = url2 ? pingUrl(url2, key).catch(function () { return null; }) : Promise.resolve(null);
        var p = Promise.all([pingUrl(url, key), p2]).then(function (pair) {
            var r = pair[0], r2 = pair[1];
            _primaryVerInflight = null;
            if (!r || !r.ok) {
                return { ok: false, error: (r && r.error) || 'Không kết nối được Link GAS #1.' };
            }
            var isAcceptedVer = function (v) { return v === 'v20.3' || v === 'v20.4' || v === REQUIRED_PRIMARY_GAS_VERSION || (typeof v === 'string' && v.indexOf('v20.5') === 0); };
            var ver1Ok = isAcceptedVer(r.gasVersion);
            var ver2Ok = (!url2 || !r2 || !r2.ok) ? true : isAcceptedVer(r2.gasVersion);
            var verOk = ver1Ok && ver2Ok;
            _primaryVerCache = {
                url: url,
                checkedAt: Date.now(),
                ok: verOk,
                gasVersion: r.gasVersion || '',
                driveHealth: r.driveHealth || null
            };
            if (!ver1Ok || !ver2Ok) {
                var badIdx = !ver1Ok ? '#1' : '#2';
                var badVer = !ver1Ok ? (r.gasVersion || 'không rõ') : (r2.gasVersion || 'không rõ');
                var warnMsg = 'Link GAS ' + badIdx + ' đang chạy bản cũ (' + badVer + '). Đã tạm khóa ghi Drive để tránh đẻ thư mục cũ — thầy hãy triển khai lại Thi_Online_LTD_Cloud_v20.gs!';
                if (typeof toast === 'function' && (Date.now() - _verWarnShownAt) > 12000) {
                    _verWarnShownAt = Date.now();
                    try { toast('⛔ ' + warnMsg); } catch (eT) {}
                }
                return { ok: false, blockedByVersionGate: true, gasVersion: badVer, badGasIndex: badIdx, error: warnMsg };
            }
            return { ok: true, gasVersion: r.gasVersion, driveHealth: r.driveHealth || null };
        });
        _primaryVerInflight = { url: url, promise: p };
        return p;
    }

    function postToPrimaryGas(payload, retryLeft) {
        var cfg = getConfig();
        if (cfg.mode === 'firebase' || !cfg.urls.length) {
            return Promise.resolve({ ok: false, skipped: true, error: 'Chưa gắn link Apps Script.' });
        }
        var url = pickPrimaryUrl();
        var actionName = payload && payload.action ? String(payload.action) : '';
        if (DRIVE_WRITE_ACTIONS[actionName] && !(payload && payload._bypassVersionGate)) {
            return ensurePrimaryGasVersion(url, cfg.key).then(function (gate) {
                if (!gate || !gate.ok) {
                    return { ok: false, blockedByVersionGate: !!(gate && gate.blockedByVersionGate), error: (gate && gate.error) || 'Chặn ghi Drive do Link GAS #1 chưa đạt v20.3.' };
                }
                return postToPrimaryGas(Object.assign({}, payload, { _bypassVersionGate: true }), retryLeft);
            });
        }
        var cleanPayload = Object.assign({}, payload);
        delete cleanPayload._bypassVersionGate;
        var bodyObj = Object.assign({}, cleanPayload, cfg.key ? { key: cfg.key } : {});
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(bodyObj),
            redirect: 'follow'
        }).then(function (res) {
            return res.text().then(function (txt) {
                var data = safeJsonParse(txt, null);
                if (!res.ok || !data || !data.ok) {
                    throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
                }
                return data;
            });
        }).catch(function (err) {
            if ((retryLeft || 0) > 0) {
                return new Promise(function (resolve) {
                    setTimeout(function () {
                        resolve(postToPrimaryGas(payload, retryLeft - 1));
                    }, 900);
                });
            }
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function getFromPrimaryGas(action, extraParams) {
        var cfg = getConfig();
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var url = pickPrimaryUrl();
        var sep = url.indexOf('?') >= 0 ? '&' : '?';
        var qs = 'action=' + encodeURIComponent(action) + (cfg.key ? '&key=' + encodeURIComponent(cfg.key) : '');
        if (extraParams) {
            Object.keys(extraParams).forEach(function (k) {
                if (extraParams[k] !== undefined && extraParams[k] !== null && extraParams[k] !== '') {
                    qs += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(String(extraParams[k]));
                }
            });
        }
        return fetch(url + sep + qs + '&_t=' + Date.now(), { method: 'GET', redirect: 'follow' }).then(function (res) {
            return res.text().then(function (txt) {
                var data = safeJsonParse(txt, null);
                if (!res.ok || !data || !data.ok) {
                    return { ok: false, error: (data && (data.message || data.error)) || ('HTTP ' + res.status) };
                }
                return data;
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || 'Lỗi mạng' };
        });
    }

    var lastLoadedLibIndexMeta = {};

    function rememberLibIndexMeta(res) {
        try {
            var topics = res && res.ok && res.data && Array.isArray(res.data.topics) ? res.data.topics : [];
            topics.forEach(function (rt) {
                if (rt && rt.id) lastLoadedLibIndexMeta[String(rt.id)] = rt;
            });
        } catch (e) {}
        return res;
    }

    function sanitizeLibIndexBeforeSave(indexObj) {
        if (!indexObj || !Array.isArray(indexObj.topics)) return indexObj || {};
        var cloned = JSON.parse(JSON.stringify(indexObj));
        cloned.topics = cloned.topics.map(function (t) {
            if (!t || !t.id) return t;
            var prev = lastLoadedLibIndexMeta[String(t.id)];
            var q0 = Number(t.qCount || 0) === 0 && Number(t.hsCount || 0) === 0;
            var prevHasData = prev && (Number(prev.qCount || 0) > 0 || Number(prev.hsCount || 0) > 0);
            if (q0 && prevHasData) {
                t.qCount = Number(prev.qCount || 0);
                t.hsCount = Number(prev.hsCount || 0);
                if (!t.driveFolderId && prev.driveFolderId) t.driveFolderId = prev.driveFolderId;
                if (prev.syncHash) t.syncHash = prev.syncHash;
                if (prev.contentHash) t.contentHash = prev.contentHash;
            }
            if (!t.driveFolderId && prev && prev.driveFolderId) {
                t.driveFolderId = prev.driveFolderId;
            }
            return t;
        });
        return cloned;
    }

    var FB_LIB_INDEX_MAX_BYTES = 400000;
    /* [MT-94/MT-105] Nhân bản Mục lục nhẹ LIB_INDEX_V2 (~80KB) lên toàn bộ shard Firebase Pool, tự thử lại 1 lượt cho shard hụt */
    function mirrorLibIndexToFbPool(safeIndex) {
        try {
            var pool = getFbPool();
            if (!pool.length || !safeIndex || !Array.isArray(safeIndex.topics)) return Promise.resolve({ ok: true, skipped: true, okCount: 0, total: 0 });
            var raw = JSON.stringify(safeIndex);
            if (raw.length > FB_LIB_INDEX_MAX_BYTES) return Promise.resolve({ ok: false, skipped: true, tooLarge: true, error: 'LIB_INDEX_V2 vượt ngưỡng Firebase' });
            return Promise.all(pool.map(function (c) {
                return fbPutOneShard(c, 'lib_index_v2.json', raw, 4500);
            })).then(function (arr1) {
                var res = Array.isArray(arr1) ? arr1.slice() : pool.map(function () { return false; });
                var failedIdx = [];
                for (var i = 0; i < pool.length; i++) {
                    if (!res[i]) failedIdx.push(i);
                }
                if (!failedIdx.length) {
                    return { ok: true, results: res, okCount: pool.length, total: pool.length };
                }
                return Promise.all(failedIdx.map(function (idx) {
                    return fbPutOneShard(pool[idx], 'lib_index_v2.json', raw, 4500);
                })).then(function (retryArr) {
                    for (var r = 0; r < failedIdx.length; r++) {
                        if (retryArr[r]) res[failedIdx[r]] = true;
                    }
                    var okCount = res.filter(Boolean).length;
                    var allOk = (okCount === pool.length);
                    return {
                        ok: allOk,
                        results: res,
                        okCount: okCount,
                        total: pool.length,
                        error: allOk ? '' : ('Chỉ ghi được ' + okCount + '/' + pool.length + ' shard Firebase (lib_index_v2)')
                    };
                });
            }).catch(function (e) {
                return { ok: false, error: (e && e.message) || 'Lỗi ghi lib_index_v2 lên Firebase' };
            });
        } catch (e) {
            return Promise.resolve({ ok: false, error: (e && e.message) || 'Lỗi ghi lib_index_v2 lên Firebase' });
        }
    }

    function saveLibIndexToDrive(indexObj) {
        var safeIndex = sanitizeLibIndexBeforeSave(indexObj);
        return postToPrimaryGas({
            action: 'saveLibIndex',
            data: safeIndex
        }, 1).then(function (res) {
            if (res && res.ok) {
                return mirrorLibIndexToFbPool(safeIndex).then(function (fbRes) {
                    if (fbRes && fbRes.skipped && !fbRes.tooLarge) {
                        res.libFbOk = true;
                    } else if (fbRes && fbRes.ok) {
                        res.libFbOk = true;
                    } else {
                        res.libFbOk = false;
                        res.libFbError = (fbRes && fbRes.error) || 'Không đồng bộ đủ shard Firebase (lib_index_v2)';
                    }
                    return res;
                });
            }
            return res;
        });
    }

    /* [MT-108] Fail-Closed helpers & đồng bộ 3 tầng deletedTopicIds (RAM + localStorage + IndexedDB) */
    function isValidRemoteIndexRes(res) {
        return !!(res && res.ok && res.data && Array.isArray(res.data.topics));
    }

    function stripIdsFromDeleted(list, restoreIds) {
        var restoreSet = {};
        (Array.isArray(restoreIds) ? restoreIds : []).forEach(function (id) {
            if (id) restoreSet[String(id)] = true;
        });
        var seen = {};
        var out = [];
        (Array.isArray(list) ? list : []).forEach(function (id) {
            if (!id) return;
            var s = String(id);
            if (restoreSet[s] || seen[s]) return;
            seen[s] = true;
            out.push(s);
        });
        return out;
    }

    function mergeDeletedLists(localDel, remoteDel, restoreIds) {
        var combined = [];
        if (Array.isArray(localDel)) combined = combined.concat(localDel);
        if (Array.isArray(remoteDel)) combined = combined.concat(remoteDel);
        return stripIdsFromDeleted(combined, restoreIds);
    }

    function syncLocalDeletedIds(nextDel) {
        var clean = stripIdsFromDeleted(nextDel, []);
        var cur = getGlobalVarSafe('deletedTopicIds', null);
        if (Array.isArray(cur)) {
            cur.length = 0;
            clean.forEach(function (id) { cur.push(id); });
        } else {
            setGlobalVarSafe('deletedTopicIds', clean.slice());
        }
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem('matrix_deleted_topic_ids_v2', JSON.stringify(clean));
            }
        } catch (e) {}
        try {
            if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') {
                window.saveToStorage();
            } else if (typeof window !== 'undefined' && typeof window.saveToIndexedDB === 'function') {
                var st = getGlobalVarSafe('savedTopics', []);
                window.saveToIndexedDB(Array.isArray(st) ? st : [], clean);
            }
        } catch (e) {}
        return clean;
    }

    function loadLibIndexFromDrive(opts) {
        var forceDrive = !!(opts && (opts.scanDrive || opts.forceDrive));
        var extra = (opts && opts.scanDrive) ? { scanDrive: '1' } : undefined;
        if (!forceDrive && getFbPool().length > 0) {
            return readFromFbPoolFast('lib_index_v2.json', 2, function (d) {
                return !!(d && d.version === 'LIB_INDEX_V2' && Array.isArray(d.topics));
            }).then(function (fbRes) {
                if (fbRes && fbRes.ok && fbRes.data) {
                    fbRes.fromFirebase = true;
                    return rememberLibIndexMeta(fbRes);
                }
                return getFromPrimaryGas('getLibIndex', extra).then(rememberLibIndexMeta);
            }).catch(function () {
                return getFromPrimaryGas('getLibIndex', extra).then(rememberLibIndexMeta);
            });
        }
        return getFromPrimaryGas('getLibIndex', extra).then(rememberLibIndexMeta);
    }

    function isUnloadedTopicStub(t) {
        if (!t || !t.id) return false;
        var hasQs = Array.isArray(t.questions) && t.questions.length > 0;
        var hasHs = Array.isArray(t.hsSlideKeys) && t.hsSlideKeys.length > 0;
        var hasMm = !!String(t.minMapMarkdown || '').trim();
        if (hasQs || hasHs || hasMm) return false;
        var cachedTs = Number(t._cachedUpdatedAt || 0);
        var remoteTs = Number(t._remoteUpdatedAt || 0);
        return (remoteTs > 0 && cachedTs === 0) || Number(t.qCount || 0) > 0 || Number(t.hsCount || 0) > 0;
    }

    /* [MT-125] Lưu bền vững driveFolderId về savedTopics cục bộ (debounce nhẹ 250ms tránh spam storage khi đẩy lô) */
    var _mt125SaveTimer = null;
    function syncLocalDriveFolderIdSafe(topicId, driveFolderId) {
        var tid = String(topicId || '').trim();
        var fid = String(driveFolderId || '').trim();
        if (!tid || !fid) return;
        try {
            var cur = getGlobalVarSafe('savedTopics', []);
            if (Array.isArray(cur)) {
                var changed = false;
                for (var i = 0; i < cur.length; i++) {
                    if (cur[i] && String(cur[i].id) === tid && String(cur[i].driveFolderId || '') !== fid) {
                        cur[i].driveFolderId = fid;
                        changed = true;
                        break;
                    }
                }
                if (changed && typeof window !== 'undefined' && typeof window.saveToStorage === 'function') {
                    if (_mt125SaveTimer) clearTimeout(_mt125SaveTimer);
                    _mt125SaveTimer = setTimeout(function () {
                        _mt125SaveTimer = null;
                        try { window.saveToStorage(); } catch (e) {}
                    }, 250);
                }
            }
        } catch (e) {}
    }

    /* [MT-125] Bộ lọc trung tâm chống vỏ ma LIB_INDEX_V2: chỉ cho phép đề có driveFolderId hợp lệ hoặc vừa đẩy thành công */
    function preserveRemoteDriveFolderId(lightObj, existingRemote) {
        if (!lightObj || typeof lightObj !== 'object') return lightObj;
        var curFid = String(lightObj.driveFolderId || '').trim();
        var remFid = (existingRemote && String(existingRemote.driveFolderId || '').trim()) || '';
        if (!curFid && remFid) lightObj.driveFolderId = remFid;
        return lightObj;
    }

    function filterDriveBackedTopics(topicsList, remoteTopics, confirmedIdsMap) {
        var remoteFidById = {};
        (Array.isArray(remoteTopics) ? remoteTopics : []).forEach(function (rt) {
            if (!rt || !rt.id) return;
            var rfid = String(rt.driveFolderId || '').trim();
            if (rfid) remoteFidById[String(rt.id)] = rfid;
        });
        var out = [];
        (Array.isArray(topicsList) ? topicsList : []).forEach(function (t) {
            if (!t || !t.id) return;
            var tid = String(t.id);
            var ownFid = String(t.driveFolderId || '').trim();
            var remFid = remoteFidById[tid] || '';
            var isConfirmed = !!(confirmedIdsMap && confirmedIdsMap[tid]);
            if (ownFid) {
                out.push(t);
            } else if (remFid) {
                out.push(Object.assign({}, t, { driveFolderId: remFid }));
            } else if (isConfirmed) {
                out.push(t);
            }
        });
        return out;
    }

    /* [MT-125] Hàng đợi tuần tự theo từng topicId dùng chung cho autoPushTopicToDrive & syncStudioArtifactsToCloud */
    var _topicPushChains = {};
    function runSerializedForTopic(topicId, taskFn) {
        var tid = String(topicId || '').trim();
        if (!tid) return Promise.resolve().then(taskFn);
        var prev = _topicPushChains[tid] || Promise.resolve();
        var next = prev.catch(function () { return null; }).then(taskFn);
        var marker = next.catch(function () { return null; });
        _topicPushChains[tid] = marker;
        marker.then(function () {
            if (_topicPushChains[tid] === marker) delete _topicPushChains[tid];
        });
        return next;
    }

    function saveTopicToDrive(topicObj) {
        if (!topicObj || !topicObj.id) {
            return Promise.resolve({ ok: false, error: 'Thiếu topic.id.' });
        }
        var pushCore = function (fullTopic) {
            var cleanTopic = Object.assign({}, fullTopic);
            delete cleanTopic._pulledRemoteUpdatedAt;
            delete cleanTopic._pulledBaseUpdatedAt;
            delete cleanTopic._pulledRemoteHash;
            return postToPrimaryGas({
                action: 'saveTopicToDrive',
                topicId: String(fullTopic.id),
                driveFolderId: String(fullTopic.driveFolderId || ''),
                topic: cleanTopic
            }, 1).then(function (res) {
                if (res && res.ok && (res.driveFolderId || res.folderId)) {
                    fullTopic.driveFolderId = String(res.driveFolderId || res.folderId);
                    topicObj.driveFolderId = fullTopic.driveFolderId;
                    syncLocalDriveFolderIdSafe(fullTopic.id, fullTopic.driveFolderId);
                }
                return res;
            });
        };
        if (isUnloadedTopicStub(topicObj)) {
            return loadTopicFromDrive(String(topicObj.id), String(topicObj.driveFolderId || '')).then(function (fullRes) {
                if (fullRes && fullRes.ok && fullRes.data && ((Array.isArray(fullRes.data.questions) && fullRes.data.questions.length > 0) || (Array.isArray(fullRes.data.hsSlideKeys) && fullRes.data.hsSlideKeys.length > 0) || !!String(fullRes.data.minMapMarkdown || '').trim())) {
                    var merged = Object.assign({}, fullRes.data, {
                        title: topicObj.title || fullRes.data.title,
                        subtitle: topicObj.subtitle !== undefined ? topicObj.subtitle : fullRes.data.subtitle,
                        subject: topicObj.subject || fullRes.data.subject,
                        grade: topicObj.grade !== undefined ? topicObj.grade : fullRes.data.grade,
                        folderId: topicObj.folderId !== undefined ? topicObj.folderId : fullRes.data.folderId,
                        isPublished: topicObj.isPublished !== undefined ? !!topicObj.isPublished : !!fullRes.data.isPublished,
                        publishScope: topicObj.publishScope !== undefined ? topicObj.publishScope : fullRes.data.publishScope,
                        wordLayoutConfig: topicObj.wordLayoutConfig !== undefined ? topicObj.wordLayoutConfig : fullRes.data.wordLayoutConfig,
                        studentPdfKey: topicObj.studentPdfKey !== undefined ? topicObj.studentPdfKey : (fullRes.data.studentPdfKey || ''),
                        studentPdfName: topicObj.studentPdfName !== undefined ? topicObj.studentPdfName : (fullRes.data.studentPdfName || ''),
                        studentPdfUrl: topicObj.studentPdfUrl !== undefined ? topicObj.studentPdfUrl : (fullRes.data.studentPdfUrl || ''),
                        teacherDocxKey: topicObj.teacherDocxKey !== undefined ? topicObj.teacherDocxKey : (fullRes.data.teacherDocxKey || ''),
                        teacherDocxName: topicObj.teacherDocxName !== undefined ? topicObj.teacherDocxName : (fullRes.data.teacherDocxName || ''),
                        teacherDocxHsKey: topicObj.teacherDocxHsKey !== undefined ? topicObj.teacherDocxHsKey : (fullRes.data.teacherDocxHsKey || ''),
                        teacherDocxHsName: topicObj.teacherDocxHsName !== undefined ? topicObj.teacherDocxHsName : (fullRes.data.teacherDocxHsName || ''),
                        teacherDocxHsUrl: topicObj.teacherDocxHsUrl !== undefined ? topicObj.teacherDocxHsUrl : (fullRes.data.teacherDocxHsUrl || ''),
                        teacherDocxGvKey: topicObj.teacherDocxGvKey !== undefined ? topicObj.teacherDocxGvKey : (fullRes.data.teacherDocxGvKey || ''),
                        teacherDocxGvName: topicObj.teacherDocxGvName !== undefined ? topicObj.teacherDocxGvName : (fullRes.data.teacherDocxGvName || ''),
                        teacherDocxGvUrl: topicObj.teacherDocxGvUrl !== undefined ? topicObj.teacherDocxGvUrl : (fullRes.data.teacherDocxGvUrl || ''),
                        updatedAt: Number(topicObj.updatedAt || fullRes.data.updatedAt || Date.now()),
                        _cachedUpdatedAt: Number(fullRes.data.updatedAt || Date.now())
                    });
                    upsertLocalTopicSafe(merged);
                    return pushCore(merged);
                }
                return { ok: false, blockedStubPush: true, error: 'Đã chặn đẩy bản rút gọn chưa tải câu hỏi lên Drive (' + topicObj.id + ').' };
            });
        }
        return pushCore(topicObj);
    }

    function loadTopicFromDrive(topicId, driveFolderId) {
        if (!topicId) return Promise.resolve({ ok: false, error: 'Thiếu topicId.' });
        var params = { topicId: String(topicId) };
        if (driveFolderId) params.driveFolderId = String(driveFolderId);
        return getFromBalancedGas('getTopicFromDrive', params);
    }

    function saveImageToDrive(imageId, dataUrl, meta) {
        if (!imageId || !dataUrl) return Promise.resolve({ ok: false, error: 'Thiếu imageId hoặc dataUrl.' });
        var payload = {
            action: 'saveImageToDrive',
            imageId: String(imageId),
            dataUrl: String(dataUrl)
        };
        if (meta && meta.topicId) {
            payload.topicId = String(meta.topicId);
            payload.topicTitle = String(meta.topicTitle || '');
            payload.grade = String(meta.grade || '');
        }
        return postToPrimaryGas(payload, 1);
    }

    function loadImageFromDrive(imageId, meta) {
        if (!imageId) return Promise.resolve({ ok: false, error: 'Thiếu imageId.' });
        var params = { imageId: String(imageId) };
        if (meta && meta.topicId) params.topicId = String(meta.topicId);
        if (meta && meta.driveFolderId) params.driveFolderId = String(meta.driveFolderId);
        if (meta && meta.deckId) params.deckId = String(meta.deckId);
        return getFromPrimaryGas('getImageFromDrive', params);
    }

    // [MT-96b] Đẩy ảnh theo gói (6 ảnh/gói), tự lùi về đẩy lẻ nếu GAS là bản v20.3 cũ
    function saveImageBatchToDrive(items) {
        var list = Array.isArray(items) ? items.filter(function (x) { return x && x.imageId && x.dataUrl; }) : [];
        if (!list.length) return Promise.resolve({ ok: true, results: [], savedCount: 0, failedCount: 0 });
        var BATCH_SIZE = 6;
        var allResults = [];
        var savedCount = 0;
        var failedCount = 0;
        var chain = Promise.resolve();

        function fallbackSingle(slice) {
            return Promise.all(slice.map(function (it) {
                if (it.deckId) {
                    return postToPrimaryGas({
                        action: 'saveMinMapImageToDrive',
                        deckId: String(it.deckId),
                        deckName: String(it.deckName || 'BaiGiang'),
                        grade: String(it.grade || ''),
                        imageId: String(it.imageId),
                        dataUrl: String(it.dataUrl)
                    }, 1).then(function (r) {
                        return Object.assign({ imageId: it.imageId }, r || { ok: false });
                    }).catch(function () { return { imageId: it.imageId, ok: false }; });
                }
                return saveImageToDrive(it.imageId, it.dataUrl, it).then(function (r) {
                    return Object.assign({ imageId: it.imageId }, r || { ok: false });
                }).catch(function () { return { imageId: it.imageId, ok: false }; });
            }));
        }

        for (var i = 0; i < list.length; i += BATCH_SIZE) {
            (function (slice) {
                chain = chain.then(function () {
                    return postToPrimaryGas({
                        action: 'saveImageBatchToDrive',
                        items: slice
                    }, 1).then(function (res) {
                        if (res && res.ok && Array.isArray(res.results)) {
                            res.results.forEach(function (r) {
                                allResults.push(r);
                                if (r && r.ok) savedCount++; else failedCount++;
                            });
                            return;
                        }
                        var errMsg = String((res && res.error) || '');
                        if (!res || /không hỗ trợ|Action POST|hành động/i.test(errMsg) || !Array.isArray(res.results)) {
                            return fallbackSingle(slice).then(function (fbList) {
                                fbList.forEach(function (r) {
                                    allResults.push(r);
                                    if (r && r.ok) savedCount++; else failedCount++;
                                });
                            });
                        }
                        slice.forEach(function (it) {
                            failedCount++;
                            allResults.push({ imageId: it.imageId, ok: false, error: errMsg || 'Lỗi đẩy gói ảnh.' });
                        });
                    }).catch(function () {
                        return fallbackSingle(slice).then(function (fbList) {
                            fbList.forEach(function (r) {
                                allResults.push(r);
                                if (r && r.ok) savedCount++; else failedCount++;
                            });
                        });
                    });
                });
            })(list.slice(i, i + BATCH_SIZE));
        }

        return chain.then(function () {
            return { ok: savedCount > 0 || failedCount === 0, results: allResults, savedCount: savedCount, failedCount: failedCount };
        });
    }

    // [MT-96c] Tải ảnh theo gói (tối đa 5 ảnh/gói), chống gọi trùng in-flight, tự lùi về tải lẻ nếu GAS v20.3
    var _imgBatchInflight = {};
    function getImageBatchFromDrive(items, meta) {
        meta = meta || {};
        var rawList = Array.isArray(items) ? items : [];
        var normalized = [];
        var seenKey = {};
        rawList.forEach(function (it) {
            var obj = (typeof it === 'string') ? { imageId: it } : (it && typeof it === 'object' ? Object.assign({}, it) : null);
            if (!obj || !obj.imageId) return;
            obj.imageId = String(obj.imageId);
            if (!obj.topicId && meta.topicId) obj.topicId = String(meta.topicId);
            if (!obj.driveFolderId && meta.driveFolderId) obj.driveFolderId = String(meta.driveFolderId);
            if (!obj.deckId && meta.deckId) obj.deckId = String(meta.deckId);
            var k = obj.imageId + '|' + (obj.topicId || '') + '|' + (obj.deckId || '');
            if (seenKey[k]) return;
            seenKey[k] = true;
            obj._inflightKey = k;
            normalized.push(obj);
        });
        if (!normalized.length) return Promise.resolve({ ok: true, results: [], foundCount: 0, map: {} });

        var BATCH_SIZE = 5;
        var waitingPromises = [];
        var toFetch = [];
        normalized.forEach(function (item) {
            if (_imgBatchInflight[item._inflightKey]) {
                waitingPromises.push(_imgBatchInflight[item._inflightKey]);
            } else {
                toFetch.push(item);
            }
        });

        function fallbackSingleGet(slice) {
            return Promise.all(slice.map(function (it) {
                return loadImageFromDrive(it.imageId, it).then(function (r) {
                    var url = (r && r.ok && ((r.data && r.data.dataUrl) || r.dataUrl)) || '';
                    return { imageId: it.imageId, ok: !!url, dataUrl: url, data: url ? { dataUrl: url } : null };
                }).catch(function () {
                    return { imageId: it.imageId, ok: false, dataUrl: '' };
                });
            }));
        }

        var fetchResolvers = {};
        toFetch.forEach(function (item) {
            var p = new Promise(function (resolve) {
                fetchResolvers[item._inflightKey] = resolve;
            });
            _imgBatchInflight[item._inflightKey] = p;
            waitingPromises.push(p);
        });

        var chain = Promise.resolve();
        for (var i = 0; i < toFetch.length; i += BATCH_SIZE) {
            (function (slice) {
                var payloadItems = slice.map(function (it) {
                    var p = { imageId: it.imageId };
                    if (it.topicId) p.topicId = it.topicId;
                    if (it.driveFolderId) p.driveFolderId = it.driveFolderId;
                    if (it.deckId) p.deckId = it.deckId;
                    return p;
                });
                chain = chain.then(function () {
                    var reqBody = { action: 'getImageBatchFromDrive', items: payloadItems };
                    if (meta.topicId) reqBody.topicId = String(meta.topicId);
                    if (meta.driveFolderId) reqBody.driveFolderId = String(meta.driveFolderId);
                    if (meta.deckId) reqBody.deckId = String(meta.deckId);
                    return postToPrimaryGas(reqBody, 1).then(function (res) {
                        if (res && res.ok && Array.isArray(res.results)) {
                            return res.results.map(function (r) {
                                var url = (r && r.ok && ((r.data && r.data.dataUrl) || r.dataUrl)) || '';
                                return { imageId: String((r && r.imageId) || ''), ok: !!(r && r.ok && url), dataUrl: url, data: (r && r.data) || (url ? { dataUrl: url } : null) };
                            });
                        }
                        var errMsg = String((res && res.error) || '');
                        if (!res || /không hỗ trợ|Action POST|hành động/i.test(errMsg) || !Array.isArray(res.results)) {
                            return fallbackSingleGet(slice);
                        }
                        return slice.map(function (it) { return { imageId: it.imageId, ok: false, dataUrl: '' }; });
                    }).catch(function () {
                        return fallbackSingleGet(slice);
                    }).then(function (sliceResults) {
                        var byId = {};
                        (Array.isArray(sliceResults) ? sliceResults : []).forEach(function (r) {
                            if (r && r.imageId) byId[String(r.imageId)] = r;
                        });
                        slice.forEach(function (it) {
                            var out = byId[it.imageId] || { imageId: it.imageId, ok: false, dataUrl: '' };
                            if (fetchResolvers[it._inflightKey]) fetchResolvers[it._inflightKey](out);
                            delete _imgBatchInflight[it._inflightKey];
                        });
                    });
                });
            })(toFetch.slice(i, i + BATCH_SIZE));
        }

        return Promise.all(waitingPromises).then(function (allRes) {
            var foundCount = 0;
            var map = {};
            allRes.forEach(function (r) {
                if (r && r.ok && r.dataUrl) {
                    foundCount++;
                    map[r.imageId] = r.dataUrl;
                }
            });
            return { ok: true, results: allRes, foundCount: foundCount, map: map };
        });
    }

    // [MT-18B] Outbox hang doi + Day/Keo theo lo 10 de/luot + Lazy-load may moi
    var LS_GAS_TOPIC_OUTBOX = 'matrix_gas_topic_outbox_v1';
    var TOPIC_BATCH_SIZE = 10;

    function getGlobalVarSafe(name, fallback) {
        try {
            if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function') {
                var v = window.LTDLibBridge.getVar(name);
                if (v !== undefined) return v;
            }
            if (typeof window !== 'undefined' && window[name] !== undefined) return window[name];
        } catch (e) { }
        return fallback;
    }

    function setGlobalVarSafe(name, val) {
        try {
            var safeVal = Array.isArray(val) ? val.slice() : val;
            if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.setVar === 'function') {
                window.LTDLibBridge.setVar(name, safeVal);
                return;
            }
            if (typeof window !== 'undefined') window[name] = safeVal;
        } catch (e) { }
    }

    function getTopicOutbox() {
        try {
            if (typeof localStorage === 'undefined') return [];
            var arr = safeJsonParse(localStorage.getItem(LS_GAS_TOPIC_OUTBOX), []);
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }

    function saveTopicOutbox(arr) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(LS_GAS_TOPIC_OUTBOX, JSON.stringify(Array.isArray(arr) ? arr : []));
            }
        } catch (e) { }
    }

    function getTopicOutboxCount() { return getTopicOutbox().length; }

    function enqueueTopicSync(topicId) {
        if (!topicId) return;
        var id = String(topicId);
        var q = getTopicOutbox();
        if (q.indexOf(id) === -1) {
            q.push(id);
            saveTopicOutbox(q);
        }
    }

    function dequeueTopicSync(topicId) {
        if (!topicId) return;
        var id = String(topicId);
        var q = getTopicOutbox();
        var next = q.filter(function (x) { return String(x) !== id; });
        if (next.length !== q.length) {
            saveTopicOutbox(next);
        }
    }

    function fnv1a32(str) {
        var h = 0x811c9dc5;
        var s = String(str || '');
        for (var i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
        }
        return h.toString(36);
    }

    // [MT-96c] Chuẩn hóa hsSlideKeys & questions khi tính hash để bản cục bộ đã xả base64 khớp 100% bản Drive
    function normalizeHsKeysForHash(arr) {
        if (!Array.isArray(arr)) return [];
        return arr.map(function (k) {
            if (!k || typeof k !== 'object' || !k.id) return k;
            return Object.assign({}, k, { dataUrl: '' });
        });
    }
    function normalizeQuestionsForHash(arr) {
        if (!Array.isArray(arr)) return [];
        return arr.map(function (q) {
            if (!q || typeof q !== 'object' || !q.obsSlideKey) return q;
            return Object.assign({}, q, { obsSlideData: '' });
        });
    }

    function computeTopicSyncHash(t) {
        if (!t || typeof t !== 'object') return '';
        var img = String(t.minMapImgDataUrl || '');
        var imgSig = img ? (img.length + ':' + img.slice(0, 32) + ':' + img.slice(-32)) : '';
        var core = JSON.stringify({
            title: String(t.title || ''),
            subtitle: String(t.subtitle || ''),
            subject: String(t.subject || ''),
            grade: String(t.grade || ''),
            folderId: t.folderId || null,
            isPublished: !!t.isPublished,
            publishScope: t.publishScope || '',
            allowStudentPdf: !!t.allowStudentPdf,
            studentPdfKey: t.studentPdfKey || '',
            studentPdfUrl: t.studentPdfUrl || '',
            teacherDocxKey: t.teacherDocxKey || '',
            teacherDocxHsKey: t.teacherDocxHsKey || '',
            teacherDocxGvKey: t.teacherDocxGvKey || '',
            wordLayoutConfig: t.wordLayoutConfig || null,
            videoUrl: t.videoUrl || '',
            isMinMapDeck: !!t.isMinMapDeck,
            minMapRole: t.minMapRole || '',
            minMapMarkdown: String(t.minMapMarkdown || ''),
            hsSlideKeys: normalizeHsKeysForHash(t.hsSlideKeys),
            questions: normalizeQuestionsForHash(t.questions),
            imgSig: imgSig
        });
        return core.length + '_' + fnv1a32(core);
    }

    function computeTopicContentHash(t) {
        if (!t || typeof t !== 'object') return '';
        var img = String(t.minMapImgDataUrl || '');
        var imgSig = img ? (img.length + ':' + img.slice(0, 32) + ':' + img.slice(-32)) : '';
        var core = JSON.stringify({
            title: String(t.title || ''),
            subtitle: String(t.subtitle || ''),
            subject: String(t.subject || ''),
            grade: String(t.grade || ''),
            allowStudentPdf: !!t.allowStudentPdf,
            studentPdfKey: t.studentPdfKey || '',
            studentPdfUrl: t.studentPdfUrl || '',
            teacherDocxKey: t.teacherDocxKey || '',
            teacherDocxHsKey: t.teacherDocxHsKey || '',
            teacherDocxGvKey: t.teacherDocxGvKey || '',
            wordLayoutConfig: t.wordLayoutConfig || null,
            videoUrl: t.videoUrl || '',
            isMinMapDeck: !!t.isMinMapDeck,
            minMapRole: t.minMapRole || '',
            minMapMarkdown: String(t.minMapMarkdown || ''),
            hsSlideKeys: normalizeHsKeysForHash(t.hsSlideKeys),
            questions: normalizeQuestionsForHash(t.questions),
            imgSig: imgSig
        });
        return core.length + '_' + fnv1a32(core);
    }

    function buildLightLibIndex(topics, folders, deletedIds) {
        var lightTopics = (Array.isArray(topics) ? topics : []).filter(Boolean).map(function (t) {
            /* [MT-94] Bảo toàn metadata (qCount, hsCount, syncHash, contentHash) cho bản rút gọn chưa tải thân bài */
            var isStub = !Array.isArray(t.questions) || isUnloadedTopicStub(t);
            var qCountVal = Array.isArray(t.questions) && t.questions.length > 0
                ? t.questions.length
                : (isStub ? Number(t.qCount || 0) : 0);
            var hsCountVal = Array.isArray(t.hsSlideKeys) && t.hsSlideKeys.length > 0
                ? t.hsSlideKeys.length
                : (isStub ? Number(t.hsCount || 0) : 0);
            var syncHashVal = (isStub && t.syncHash) ? String(t.syncHash) : computeTopicSyncHash(t);
            var contentHashVal = (isStub && t.contentHash) ? String(t.contentHash) : computeTopicContentHash(t);
            return {
                id: String(t.id || ''),
                title: String(t.title || ''),
                subtitle: String(t.subtitle || ''),
                subject: String(t.subject || ''),
                grade: String(t.grade || ''),
                folderId: t.folderId || null,
                driveFolderId: String(t.driveFolderId || ''),
                isMinMapDeck: !!t.isMinMapDeck,
                minMapRole: t.minMapRole || '',
                updatedAt: Number(t.updatedAt || 0),
                isPublished: !!t.isPublished,
                syncHash: syncHashVal,
                contentHash: contentHashVal,
                qCount: qCountVal,
                hsCount: hsCountVal,
                hsPdfKey: t.hsPdfKey ? String(t.hsPdfKey) : '',
                hsPdfUrl: t.hsPdfUrl ? String(t.hsPdfUrl) : '',
                studentPdfKey: t.studentPdfKey ? String(t.studentPdfKey) : '',
                studentPdfName: t.studentPdfName ? String(t.studentPdfName) : '',
                studentPdfUrl: t.studentPdfUrl ? String(t.studentPdfUrl) : '',
                teacherDocxKey: t.teacherDocxKey ? String(t.teacherDocxKey) : '',
                teacherDocxName: t.teacherDocxName ? String(t.teacherDocxName) : '',
                teacherDocxHsKey: t.teacherDocxHsKey ? String(t.teacherDocxHsKey) : '',
                teacherDocxHsName: t.teacherDocxHsName ? String(t.teacherDocxHsName) : '',
                teacherDocxHsUrl: t.teacherDocxHsUrl ? String(t.teacherDocxHsUrl) : '',
                teacherDocxGvKey: t.teacherDocxGvKey ? String(t.teacherDocxGvKey) : '',
                teacherDocxGvName: t.teacherDocxGvName ? String(t.teacherDocxGvName) : '',
                teacherDocxGvUrl: t.teacherDocxGvUrl ? String(t.teacherDocxGvUrl) : ''
            };
        });
        return {
            version: 'LIB_INDEX_V2',
            updatedAt: Date.now(),
            topics: lightTopics,
            folders: Array.isArray(folders) ? folders : [],
            deletedTopicIds: Array.isArray(deletedIds) ? deletedIds : []
        };
    }

    function pushSingleTopicWithImagesAndFb(t) {
        if (t && t.isPublished) normalizeTopicGradeScope(t);
        return pushSingleTopicWithImages(t).then(function (r) {
            if (r && r.ok && t && t.isPublished) {
                try { syncPubTopicToFbPool(t); } catch (e) {}
            }
            return r;
        });
    }

    function pushSingleTopicWithImages(t) {
        if (!t || !t.id) return Promise.resolve({ ok: false, images: 0 });
        var batchItems = [];
        if (Array.isArray(t.questions)) {
            t.questions.forEach(function (q, idx) {
                if (q && q.obsSlideData && /^data:image\//i.test(q.obsSlideData)) {
                    var imgId = q.obsSlideKey || (t.id + '_q_' + idx);
                    batchItems.push({
                        imageId: imgId,
                        dataUrl: q.obsSlideData,
                        topicId: t.id,
                        driveFolderId: t.driveFolderId || '',
                        topicTitle: t.subtitle || t.title || 'DeThi',
                        grade: t.grade || ''
                    });
                }
            });
        }
        if (Array.isArray(t.hsSlideKeys)) {
            t.hsSlideKeys.forEach(function (k, idx) {
                if (k && k.dataUrl && /^data:image\//i.test(k.dataUrl)) {
                    var hId = k.id || (t.id + '_hs_' + idx);
                    batchItems.push({
                        imageId: hId,
                        dataUrl: k.dataUrl,
                        topicId: t.id,
                        driveFolderId: t.driveFolderId || '',
                        topicTitle: t.subtitle || t.title || 'DeThi',
                        grade: t.grade || ''
                    });
                }
            });
        }
        var preUpload = batchItems.length
            ? saveImageBatchToDrive(batchItems).then(function (br) { return (br && Array.isArray(br.results)) ? br.results : []; })
            : Promise.resolve([]);
        return preUpload.then(function (resList) {
            var okMap = {};
            var okImgs = 0;
            resList.forEach(function (r, idx) {
                if (r && r.ok) {
                    okImgs++;
                    var idKey = (r.imageId) || (batchItems[idx] && batchItems[idx].imageId);
                    if (idKey) okMap[idKey] = true;
                }
            });
            var topicForDrive = t;
            if (okImgs > 0) {
                topicForDrive = JSON.parse(JSON.stringify(t));
                if (Array.isArray(topicForDrive.questions)) {
                    topicForDrive.questions.forEach(function (q, idx) {
                        var imgId = (q && q.obsSlideKey) || (topicForDrive.id + '_q_' + idx);
                        if (q && q.obsSlideData && okMap[imgId]) q.obsSlideData = '';
                    });
                }
                if (Array.isArray(topicForDrive.hsSlideKeys)) {
                    topicForDrive.hsSlideKeys.forEach(function (k, idx) {
                        var hId = (k && k.id) || (topicForDrive.id + '_hs_' + idx);
                        if (k && k.dataUrl && okMap[hId]) k.dataUrl = '';
                    });
                }
            }
            return saveTopicToDrive(topicForDrive).then(function (tRes) {
                if (!tRes || !tRes.ok) return { ok: false, error: (tRes && tRes.error) || 'Lỗi lưu đề', images: okImgs };
                if (topicForDrive !== t && topicForDrive.driveFolderId) t.driveFolderId = topicForDrive.driveFolderId;
                return { ok: true, images: okImgs };
            });
        });
    }

    function sleepMs(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }


    function normLibFolderName(s) {
        return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }

    function buildFolderPathNormMap(folders) {
        var byId = {};
        (Array.isArray(folders) ? folders : []).forEach(function (f) {
            if (f && f.id) byId[String(f.id)] = f;
        });
        var cache = {};
        function getPath(fid) {
            var key = String(fid || '');
            if (!key || !byId[key]) return '';
            if (cache[key] !== undefined) return cache[key];
            var parts = [];
            var seen = {};
            var cur = byId[key];
            while (cur && cur.id && !seen[String(cur.id)]) {
                seen[String(cur.id)] = true;
                parts.unshift(normLibFolderName(cur.name));
                cur = cur.parentId ? byId[String(cur.parentId)] : null;
            }
            cache[key] = parts.join(' > ');
            return cache[key];
        }
        Object.keys(byId).forEach(getPath);
        return cache;
    }

    function resolveScopedFolderIds(targetFid, folderName, localFolders, remoteFolders) {
        var fidStr = String(targetFid || '');
        var rFolders = Array.isArray(remoteFolders) ? remoteFolders : [];
        var lFolders = Array.isArray(localFolders) ? localFolders : [];
        var rById = {};
        var childrenMap = {};
        rFolders.forEach(function (f) {
            if (!f || !f.id) return;
            var id = String(f.id);
            rById[id] = f;
            var pid = f.parentId ? String(f.parentId) : '';
            if (pid) {
                if (!childrenMap[pid]) childrenMap[pid] = [];
                childrenMap[pid].push(id);
            }
        });
        var localPathMap = buildFolderPathNormMap(lFolders);
        var remotePathMap = buildFolderPathNormMap(rFolders);
        var targetPath = (fidStr && (localPathMap[fidStr] || remotePathMap[fidStr])) || '';

        var roots = {};
        if (fidStr && rById[fidStr]) roots[fidStr] = true;
        if (targetPath) {
            rFolders.forEach(function (f) {
                if (f && f.id && remotePathMap[String(f.id)] === targetPath) {
                    roots[String(f.id)] = true;
                }
            });
        } else if (!Object.keys(roots).length) {
            var targetNameNorm = normLibFolderName(folderName);
            if (targetNameNorm) {
                rFolders.forEach(function (f) {
                    if (f && f.id && normLibFolderName(f.name) === targetNameNorm) {
                        roots[String(f.id)] = true;
                    }
                });
            }
        }

        // Expand BFS to include all descendant subfolders inside the selected area
        var matched = {};
        var queue = Object.keys(roots);
        while (queue.length) {
            var curId = queue.shift();
            if (matched[curId]) continue;
            matched[curId] = true;
            var kids = childrenMap[curId] || [];
            for (var i = 0; i < kids.length; i++) {
                if (!matched[kids[i]]) queue.push(kids[i]);
            }
        }
        return matched;
    }

    // [MT-96a] Chốt chặn 2 (tách khóa thủ công khỏi tác vụ nền) & Chốt chặn 6 (Hộp cát Khách CODE202)
    var _manualSyncLock = '';
    function isGuestSandboxActive() {
        try {
            return !!(typeof window !== 'undefined' && window.__TGCore && typeof window.__TGCore.active === 'function' && window.__TGCore.active());
        } catch (e) { return false; }
    }

    function listDriveTopicsInFolder(folderId, folderName, localFolders, opts) {
        if (isGuestSandboxActive()) return Promise.resolve({ ok: false, error: 'Đang ở Chế độ Khách (hộp cát) — không đồng bộ Drive.' });
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var targetFid = String(folderId || '');
        var loadOpts = (opts && opts.scanDrive) ? { scanDrive: true } : ((opts && opts.forceDrive) ? { forceDrive: true } : undefined);
        return loadLibIndexFromDrive(loadOpts).then(function (res) {
            if (!res || !res.ok || !res.data) {
                return { ok: false, error: (res && res.error) || 'Chưa có Mục lục LIB_INDEX_V2 trên Drive.' };
            }
            var idxData = res.data;
            var allTopics = (Array.isArray(idxData.topics) ? idxData.topics : []).filter(function (rt) { return rt && rt.id; });
            var allFolders = Array.isArray(idxData.folders) ? idxData.folders : [];
            var folderNameById = {};
            allFolders.forEach(function (f) {
                if (f && f.id) folderNameById[String(f.id)] = String(f.name || '');
            });
            var matchedFolderIds = resolveScopedFolderIds(targetFid, folderName, localFolders, allFolders);
            var enrichedAll = allTopics.map(function (rt) {
                var fid = String(rt.folderId || '');
                return Object.assign({}, rt, {
                    _driveFolderLabel: folderNameById[fid] || rt.grade || (fid ? 'Thư mục khác' : 'Chưa phân thư mục')
                });
            });
            var matched = enrichedAll.filter(function (rt) {
                return !!matchedFolderIds[String(rt.folderId || '')];
            });
            return {
                ok: true,
                topics: matched,
                allTopics: enrichedAll,
                folders: allFolders,
                updatedAt: idxData.updatedAt || 0,
                source: (opts && opts.scanDrive) ? 'drive_scan' : ((res && res.fromFirebase) ? 'firebase' : 'drive')
            };
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function pushSelectedTopicsToDrive(topicIds, onProgress) {
        if (isGuestSandboxActive()) return Promise.resolve({ ok: false, error: 'Đang ở Chế độ Khách (hộp cát) — không đẩy đề lên Drive.' });
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var idSet = {};
        (Array.isArray(topicIds) ? topicIds : []).forEach(function (id) { if (id) idSet[String(id)] = true; });
        var allLocal = getGlobalVarSafe('savedTopics', []);
        var selectedTopics = (Array.isArray(allLocal) ? allLocal : []).filter(function (t) { return t && t.id && idSet[String(t.id)]; });
        if (!selectedTopics.length) return Promise.resolve({ ok: false, error: 'Chưa chọn đề nào để đẩy lên Drive.' });
        if (_manualSyncLock) {
            return Promise.resolve({ ok: false, busy: true, error: 'Đang có thao tác ' + _manualSyncLock + ' chạy, vui lòng đợi hoàn tất rồi thử lại.' });
        }
        _manualSyncLock = 'đẩy đề';
        var releasePushLock = function () { if (_manualSyncLock === 'đẩy đề') _manualSyncLock = ''; };

        var localFolders = getGlobalVarSafe('libraryFolders', []);
        if ((!localFolders || !localFolders.length) && typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getFolders === 'function') localFolders = window.LTDLibBridge.getFolders();

        var SAFE_BATCH = 2;
        var total = selectedTopics.length;
        var done = 0;
        var imgTotal = 0;
        var pushedOkTopics = [];
        var pushedOkSet = {};
        var failedPushes = [];
        var chain = Promise.resolve();

        for (var start = 0; start < total; start += SAFE_BATCH) {
            (function (slice, isFirst) {
                chain = chain.then(function () {
                    return (isFirst ? Promise.resolve() : sleepMs(150)).then(function () {
                        return Promise.all(slice.map(pushSingleTopicWithImagesAndFb)).then(function (results) {
                            results.forEach(function (r, sIdx) {
                                var st = slice[sIdx];
                                if (r && r.ok) {
                                    imgTotal += (r.images || 0);
                                    if (st && st.id) {
                                        pushedOkTopics.push(st);
                                        pushedOkSet[String(st.id)] = true;
                                    }
                                } else {
                                    failedPushes.push({
                                        id: (st && st.id) ? String(st.id) : '',
                                        title: (st && (st.subtitle || st.title)) ? String(st.subtitle || st.title) : '',
                                        error: (r && r.error) || 'Lỗi đẩy đề'
                                    });
                                }
                            });
                            done += slice.length;
                            if (typeof onProgress === 'function') {
                                try { onProgress({ phase: 'topics', done: done, total: total }); } catch (e) { }
                            }
                        });
                    });
                });
            })(selectedTopics.slice(start, start + SAFE_BATCH), start === 0);
        }

        return chain.then(function () {
            if (!pushedOkTopics.length) {
                return {
                    ok: false,
                    pushedCount: 0,
                    failedCount: failedPushes.length,
                    failedTopics: failedPushes,
                    error: 'Không đẩy được đề nào lên Drive: ' + failedPushes.map(function (fp) { return (fp.title || fp.id) + ' (' + fp.error + ')'; }).join('; ')
                };
            }
            return loadLibIndexFromDrive({ forceDrive: true }).catch(function () { return null; });
        }).then(function (remoteRes) {
            if (remoteRes && remoteRes.ok === false && remoteRes.failedCount > 0 && !remoteRes.data) {
                return remoteRes;
            }
            if (!isValidRemoteIndexRes(remoteRes)) {
                return { ok: false, error: (remoteRes && remoteRes.error) || 'Không đọc được Mục lục LIB_INDEX_V2 trên Drive — đã hủy ghi đè để tránh mất bài.' };
            }
            var rData = remoteRes.data;
            var rTopics = rData.topics.slice();
            var rFolders = Array.isArray(rData.folders) ? rData.folders.slice() : [];
            var pushedIdsList = pushedOkTopics.map(function (t) { return t && t.id ? String(t.id) : ''; }).filter(Boolean);
            var localDelPst = getGlobalVarSafe('deletedTopicIds', []);
            var rDeleted = mergeDeletedLists(localDelPst, rData.deletedTopicIds, pushedIdsList);

            var lightNew = buildLightLibIndex(pushedOkTopics, localFolders, []).topics;
            var rTopicIdx = {};
            rTopics.forEach(function (rt, idx) { if (rt && rt.id) rTopicIdx[String(rt.id)] = idx; });
            lightNew.forEach(function (lt) {
                if (!lt || !lt.id) return;
                if (Object.prototype.hasOwnProperty.call(rTopicIdx, lt.id)) {
                    preserveRemoteDriveFolderId(lt, rTopics[rTopicIdx[lt.id]]);
                    rTopics[rTopicIdx[lt.id]] = lt;
                } else if (String(lt.driveFolderId || '').trim()) {
                    rTopicIdx[lt.id] = rTopics.length;
                    rTopics.push(lt);
                }
            });

            var rFolderMap = {};
            rFolders.forEach(function (f, idx) { if (f && f.id) rFolderMap[String(f.id)] = idx; });
            (Array.isArray(localFolders) ? localFolders : []).forEach(function (lf) {
                if (!lf || !lf.id) return;
                if (Object.prototype.hasOwnProperty.call(rFolderMap, String(lf.id))) {
                    rFolders[rFolderMap[String(lf.id)]] = lf;
                } else {
                    rFolderMap[String(lf.id)] = rFolders.length;
                    rFolders.push(lf);
                }
            });

            var mergedIndex = {
                version: 'LIB_INDEX_V2',
                updatedAt: Date.now(),
                topics: rTopics,
                folders: rFolders,
                deletedTopicIds: rDeleted
            };
            return saveLibIndexToDrive(mergedIndex).then(function (idxRes) {
                if (!idxRes || !idxRes.ok) {
                    return { ok: false, error: (idxRes && idxRes.error) || 'Không lưu được Mục lục LIB_INDEX_V2 lên Drive.' };
                }
                syncLocalDeletedIds(rDeleted);
                var outbox = getTopicOutbox().filter(function (oid) { return !pushedOkSet[String(oid)]; });
                saveTopicOutbox(outbox);
                var failWarn = failedPushes.length > 0
                    ? ('Có ' + failedPushes.length + ' đề đẩy lỗi (không ghi vào mục lục): ' + failedPushes.map(function (fp) { return (fp.title || fp.id) + ' (' + fp.error + ')'; }).join('; '))
                    : '';
                var hasPubChange = pushedOkTopics.some(function (t) { return t && t.isPublished; });
                if (!hasPubChange) {
                    var okOut = { ok: true, pushedCount: pushedOkTopics.length, failedCount: failedPushes.length, failedTopics: failedPushes, imageCount: imgTotal, totalRemoteTopics: rTopics.length };
                    if (failWarn) okOut.warning = failWarn;
                    return okOut;
                }
                return loadPubIndexFromDrive(true, true).catch(function () { return null; }).then(function (pubRes) {
                    if (!isValidRemoteIndexRes(pubRes)) {
                        return { ok: false, libOk: true, pubOk: false, pushedCount: pushedOkTopics.length, failedCount: failedPushes.length, failedTopics: failedPushes, imageCount: imgTotal, totalRemoteTopics: rTopics.length, error: (pubRes && pubRes.error) || 'Không đọc được PUB_INDEX.json trên Drive — đã hủy ghi đè mục lục học sinh.' };
                    }
                    var pData = pubRes.data;
                    var pTopics = pData.topics.slice();
                    var pFolders = Array.isArray(pData.folders) ? pData.folders.slice() : [];
                    var addPub = buildPubIndexPayload(pushedOkTopics, localFolders);
                    var pIdx = {};
                    pTopics.forEach(function (pt, idx) { if (pt && pt.id) pIdx[String(pt.id)] = idx; });
                    (addPub.topics || []).forEach(function (nt) {
                        if (!nt || !nt.id) return;
                        if (Object.prototype.hasOwnProperty.call(pIdx, String(nt.id))) pTopics[pIdx[String(nt.id)]] = nt;
                        else { pIdx[String(nt.id)] = pTopics.length; pTopics.push(nt); }
                    });
                    var pfIdx = {};
                    pFolders.forEach(function (pf, idx) { if (pf && pf.id) pfIdx[String(pf.id)] = idx; });
                    (addPub.folders || []).forEach(function (nf) {
                        if (!nf || !nf.id) return;
                        if (Object.prototype.hasOwnProperty.call(pfIdx, String(nf.id))) pFolders[pfIdx[String(nf.id)]] = nf;
                        else { pfIdx[String(nf.id)] = pFolders.length; pFolders.push(nf); }
                    });
                    return savePubIndexToDrive({
                        version: 'PUB_INDEX_V1',
                        updatedAt: Date.now(),
                        topics: pTopics,
                        folders: pFolders
                    }).catch(function () { return null; }).then(function () {
                        var pubOut = { ok: true, pushedCount: pushedOkTopics.length, failedCount: failedPushes.length, failedTopics: failedPushes, imageCount: imgTotal, totalRemoteTopics: rTopics.length };
                        if (failWarn) pubOut.warning = failWarn;
                        return pubOut;
                    });
                });
            });
        }).then(function (finalRes) {
            releasePushLock();
            return finalRes;
        }, function (err) {
            releasePushLock();
            throw err;
        });
    }

    function pullSelectedTopicsFromDrive(topicIds, onProgress, targetFolderId, options) {
        if (isGuestSandboxActive()) return Promise.resolve({ ok: false, error: 'Đang ở Chế độ Khách (hộp cát) — không kéo đề từ Drive.' });
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var ids = (Array.isArray(topicIds) ? topicIds : []).map(function (id) { return String(id || ''); }).filter(Boolean);
        if (!ids.length) return Promise.resolve({ ok: false, error: 'Chưa chọn đề nào để kéo từ Drive.' });
        if (_manualSyncLock) {
            return Promise.resolve({ ok: false, busy: true, error: 'Đang có thao tác ' + _manualSyncLock + ' chạy, vui lòng đợi hoàn tất rồi thử lại.' });
        }
        _manualSyncLock = 'kéo đề';
        var releasePullLock = function () { if (_manualSyncLock === 'kéo đề') _manualSyncLock = ''; };

        var providedDriveFolderMap = (options && options.driveFolderIdMap && typeof options.driveFolderIdMap === 'object') ? options.driveFolderIdMap : {};
        var preloaded = (options && options.preloadedIndex && Array.isArray(options.preloadedIndex.topics)) ? options.preloadedIndex : null;
        var idxPromise = preloaded
            ? Promise.resolve({ ok: true, data: preloaded })
            : loadLibIndexFromDrive().catch(function () { return null; });
        return idxPromise.then(function (idxRes) {
            var rFolders = (idxRes && idxRes.ok && idxRes.data && Array.isArray(idxRes.data.folders)) ? idxRes.data.folders : [];
            var idxTopicFolderMap = {};
            var idxTopicMetaMap = {};
            var rIndexTopics = (idxRes && idxRes.ok && idxRes.data && Array.isArray(idxRes.data.topics)) ? idxRes.data.topics : [];
            rIndexTopics.forEach(function (rt) {
                if (rt && rt.id) {
                    idxTopicMetaMap[String(rt.id)] = rt;
                    if (rt.folderId) idxTopicFolderMap[String(rt.id)] = String(rt.folderId);
                }
            });
            var missingDriveFid = ids.some(function (tid) {
                var m = idxTopicMetaMap[String(tid)];
                return !(providedDriveFolderMap[String(tid)] || (m && m.driveFolderId));
            });
            var scanFallbackP = missingDriveFid ? loadLibIndexFromDrive({ scanDrive: true }).catch(function () { return null; }) : Promise.resolve(null);
            return scanFallbackP.then(function (scanRes) {
                if (scanRes && scanRes.ok && scanRes.data && Array.isArray(scanRes.data.topics)) {
                    scanRes.data.topics.forEach(function (rt) {
                        if (rt && rt.id) {
                            if (!idxTopicMetaMap[String(rt.id)] || !idxTopicMetaMap[String(rt.id)].driveFolderId) {
                                idxTopicMetaMap[String(rt.id)] = rt;
                            }
                            if (rt.folderId && !idxTopicFolderMap[String(rt.id)]) {
                                idxTopicFolderMap[String(rt.id)] = String(rt.folderId);
                            }
                        }
                    });
                }
            if (rFolders.length) {
                var curFolders = getGlobalVarSafe('libraryFolders', []);
                var mergedFolders = Array.isArray(curFolders) ? curFolders.slice() : [];
                var fMap = {};
                mergedFolders.forEach(function (f) { if (f && f.id) fMap[String(f.id)] = true; });
                rFolders.forEach(function (rf) { if (rf && rf.id && !fMap[String(rf.id)]) { fMap[String(rf.id)] = true; mergedFolders.push(rf); } });
                clearDeletedFoldersSafe(rFolders);
                setGlobalVarSafe('libraryFolders', mergedFolders);
                try { if (typeof localStorage !== 'undefined') localStorage.setItem('matrix_library_folders_v1', JSON.stringify(mergedFolders)); } catch (e) { }
                try { if (typeof window !== 'undefined' && typeof window.saveFolders === 'function') window.saveFolders(); } catch (e) { }
            }

            var SAFE_BATCH = 5;
            var total = ids.length;
            var done = 0;
            var pulledCount = 0;
            var pulledTopics = [];
            var failedTopics = [];
            var chain = Promise.resolve();

            for (var start = 0; start < total; start += SAFE_BATCH) {
                (function (slice, isFirst) {
                    chain = chain.then(function () {
                        return (isFirst ? Promise.resolve() : sleepMs(150)).then(function () {
                            return Promise.all(slice.map(function (tid) {
                                var meta = idxTopicMetaMap[String(tid)];
                                var dFid = String(providedDriveFolderMap[String(tid)] || (meta && meta.driveFolderId) || '');
                                return loadTopicFromDrive(tid, dFid);
                            })).then(function (tResList) {
                                tResList.forEach(function (tr, sIdx) {
                                    var reqId = slice[sIdx];
                                    if (tr && tr.ok && tr.data && tr.data.id) {
                                        pulledTopics.push(tr.data);
                                        pulledCount++;
                                    } else {
                                        var reqMeta = idxTopicMetaMap[String(reqId)] || null;
                                        var reqTitle = (reqMeta && (reqMeta.subtitle || reqMeta.title)) ? String(reqMeta.subtitle || reqMeta.title) : String(reqId);
                                        var hasDriveFid = !!String(providedDriveFolderMap[String(reqId)] || (reqMeta && reqMeta.driveFolderId) || '').trim();
                                        var fallbackErr = hasDriveFid
                                            ? 'Không tải được nội dung topic.json từ Drive'
                                            : 'Chưa có tệp topic.json trên Drive (hãy đẩy đề từ máy gốc)';
                                        failedTopics.push({
                                            id: reqId,
                                            title: reqTitle,
                                            error: (tr && tr.error) || fallbackErr
                                        });
                                    }
                                });
                                done += slice.length;
                                if (typeof onProgress === 'function') {
                                    try { onProgress({ phase: 'topics', done: done, total: total }); } catch (e) { }
                                }
                            });
                        });
                    });
                })(ids.slice(start, start + SAFE_BATCH), start === 0);
            }

            return chain.then(function () {
                var curTopics = getGlobalVarSafe('savedTopics', []);
                var list = Array.isArray(curTopics) ? curTopics.slice() : [];
                pulledTopics.forEach(function (pt) {
                    var idx = list.findIndex(function (x) { return x && String(x.id) === String(pt.id); });
                    var existing = idx >= 0 ? list[idx] : null;
                    var resolvedFolderId = (targetFolderId ? String(targetFolderId) : '') || idxTopicFolderMap[String(pt.id)] || (existing && existing.folderId) || pt.folderId || '';
                    if (resolvedFolderId) pt.folderId = resolvedFolderId;
                    var rtMeta = idxTopicMetaMap[String(pt.id)] || {};
                    var preserveLocalPub = !(options && options.preserveLocalPublished === false);
                    if (existing && preserveLocalPub) {
                        pt.isPublished = !!existing.isPublished;
                        if (existing.publishScope !== undefined) pt.publishScope = existing.publishScope;
                    } else {
                        // [MT-96a] 1 nguồn sự thật duy nhất LIB_INDEX_V2 (khớp 100% với hộp thoại so sánh)
                        if (rtMeta.isPublished !== undefined) {
                            pt.isPublished = !!rtMeta.isPublished;
                        } else {
                            pt.isPublished = !!pt.isPublished;
                        }
                        if (rtMeta.publishScope !== undefined) {
                            pt.publishScope = rtMeta.publishScope;
                        } else if (!pt.isPublished) {
                            pt.publishScope = { mode: 'grades', grades: [pt.grade || 'Lớp 10'], classIds: [], classNames: [] };
                        }
                    }
                    pt._pulledRemoteUpdatedAt = Math.max(Number(rtMeta.updatedAt || 0), Number(pt.updatedAt || 0), 1);
                    pt._pulledBaseUpdatedAt = Number(pt.updatedAt || 0);
                    pt._pulledRemoteHash = String(rtMeta.contentHash || rtMeta.syncHash || computeTopicContentHash(pt) || '');
                    if (idx >= 0) list[idx] = pt;
                    else list.push(pt);
                });
                setGlobalVarSafe('savedTopics', list);
                try { if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') window.saveToStorage(); } catch (e) { }
                try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) { }
                if (pulledCount === 0 && failedTopics.length > 0) {
                    return {
                        ok: false,
                        pulledCount: 0,
                        failedCount: failedTopics.length,
                        failedTopics: failedTopics,
                        error: 'Không kéo được ' + failedTopics.length + ' đề: ' + failedTopics.map(function (ft) { return (ft.title || ft.id) + ' (' + ft.error + ')'; }).join('; ')
                    };
                }
                var outRes = { ok: true, pulledCount: pulledCount, totalLocalTopics: list.length };
                if (failedTopics.length > 0) {
                    outRes.failedCount = failedTopics.length;
                    outRes.failedTopics = failedTopics;
                    outRes.warning = 'Kéo xong ' + pulledCount + ' đề, nhưng ' + failedTopics.length + ' đề bị lỗi: ' + failedTopics.map(function (ft) { return (ft.title || ft.id) + ' (' + ft.error + ')'; }).join('; ');
                }
                return outRes;
            });
            });
        }).then(function (finalRes) {
            releasePullLock();
            return finalRes;
        }, function (err) {
            releasePullLock();
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function pushLibraryToDrive(onProgress) {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var topics = getGlobalVarSafe('savedTopics', []);
        var folders = getGlobalVarSafe('libraryFolders', []);
        if ((!folders || !folders.length) && typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getFolders === 'function') folders = window.LTDLibBridge.getFolders();
        var deletedIds = getGlobalVarSafe('deletedTopicIds', []);
        if (!Array.isArray(topics)) topics = [];

        var outboxMap = {};
        getTopicOutbox().forEach(function (id) { outboxMap[String(id)] = true; });

        return loadLibIndexFromDrive({ forceDrive: true }).catch(function () { return null; }).then(function (remoteIdxRes) {
            if (!isValidRemoteIndexRes(remoteIdxRes)) {
                return { ok: false, error: (remoteIdxRes && remoteIdxRes.error) || 'Không đọc được Mục lục LIB_INDEX_V2 trên Drive — đã hủy đồng bộ để tránh mất bài hoặc dọn nhầm.' };
            }
            var remoteMap = {};
            remoteIdxRes.data.topics.forEach(function (rt) {
                if (rt && rt.id) remoteMap[String(rt.id)] = rt;
            });

            var topicsToPush = [];
            var newCount = 0;
            var updatedCount = 0;
            var skippedCount = 0;
            topics.forEach(function (t) {
                if (!t || !t.id) return;
                var tid = String(t.id);
                var rt = remoteMap[tid];
                if (rt && rt.driveFolderId && !t.driveFolderId) {
                    t.driveFolderId = String(rt.driveFolderId);
                }
                var localHash = computeTopicSyncHash(t);
                if (!rt) {
                    newCount++;
                    topicsToPush.push(t);
                } else if (rt.syncHash && rt.syncHash === localHash && !outboxMap[tid]) {
                    skippedCount++;
                } else {
                    updatedCount++;
                    topicsToPush.push(t);
                }
            });

            var SAFE_BATCH = 6;
            var total = topics.length;
            var pushTotal = topicsToPush.length;
            var batches = Math.max(1, Math.ceil(pushTotal / SAFE_BATCH));
            var done = skippedCount;
            var imgTotal = 0;
            var failedPushes = [];
            var chain = Promise.resolve();

            if (typeof onProgress === 'function' && skippedCount > 0) {
                try { onProgress({ phase: 'topics', done: done, total: total, skipped: skippedCount }); } catch (e) { }
            }

            for (var start = 0; start < pushTotal; start += SAFE_BATCH) {
                (function (slice, isFirst) {
                    chain = chain.then(function () {
                        return (isFirst ? Promise.resolve() : sleepMs(150)).then(function () {
                            return Promise.all(slice.map(pushSingleTopicWithImagesAndFb)).then(function (results) {
                                results.forEach(function (r, rIdx) {
                                    if (r && r.ok) {
                                        imgTotal += (r.images || 0);
                                    } else {
                                        var ft = slice[rIdx];
                                        failedPushes.push({
                                            id: (ft && ft.id) ? String(ft.id) : '',
                                            title: (ft && (ft.subtitle || ft.title)) ? String(ft.subtitle || ft.title) : '',
                                            error: (r && r.error) || 'Lỗi đẩy đề'
                                        });
                                    }
                                });
                                done += slice.length;
                                if (typeof onProgress === 'function') {
                                    try { onProgress({ phase: 'topics', done: done, total: total, skipped: skippedCount }); } catch (e) { }
                                }
                            });
                        });
                    });
                })(topicsToPush.slice(start, start + SAFE_BATCH), start === 0);
            }

            return chain.then(function () {
                var rData = remoteIdxRes.data;
                var rTopics = rData.topics;
                var rFolders = Array.isArray(rData.folders) ? rData.folders : [];
                var localTopicIds = topics.map(function (t) { return t && t.id ? String(t.id) : ''; }).filter(Boolean);
                var mergedDelIds = mergeDeletedLists(deletedIds, rData.deletedTopicIds, localTopicIds);
                var safeFolders = mergeFoldersProtectRemote(folders, rFolders);
                var failedPushMap = {};
                failedPushes.forEach(function (fp) { if (fp && fp.id) failedPushMap[String(fp.id)] = true; });
                var okLocalTopics = (Array.isArray(topics) ? topics : []).filter(function (t) { return t && t.id && !failedPushMap[String(t.id)]; });
                var safeTopicsForLib = filterDriveBackedTopics(mergeRemoteTopicsProtect(okLocalTopics, rTopics, mergedDelIds), rTopics, null);
                var indexObj = buildLightLibIndex(safeTopicsForLib, safeFolders, mergedDelIds);
                return saveLibIndexToDrive(indexObj).then(function (idxRes) {
                    if (idxRes && idxRes.ok) syncLocalDeletedIds(mergedDelIds);
                    return { idxRes: idxRes, safeFolders: safeFolders, safeTopicsForLib: safeTopicsForLib, mergedDelIds: mergedDelIds };
                });
            }).then(function (wrap) {
                var idxRes = wrap.idxRes;
                var safeFolders = wrap.safeFolders;
                var safeTopicsForLib = wrap.safeTopicsForLib;
                var mergedDelIds = wrap.mergedDelIds || deletedIds;
                if (!idxRes || !idxRes.ok) {
                    return { ok: false, error: (idxRes && idxRes.error) || 'Không lưu được Mục lục LIB_INDEX_V2 lên Drive.' };
                }
                var keepIds = safeTopicsForLib.map(function (t) { return t && t.id ? String(t.id) : ''; }).filter(Boolean);
                var pubWarn = '';
                return loadPubIndexFromDrive(true, true).catch(function () { return null; }).then(function (pubRemoteRes) {
                    if (!isValidRemoteIndexRes(pubRemoteRes)) {
                        return { ok: false, error: (pubRemoteRes && pubRemoteRes.error) || 'Không đọc được PUB_INDEX.json trên Drive — đã hủy ghi đè mục lục học sinh.' };
                    }
                    var rpTopics = pubRemoteRes.data.topics;
                    var rpFolders = Array.isArray(pubRemoteRes.data.folders) ? pubRemoteRes.data.folders : [];
                    var activePubList = topics.filter(function (t) { return t && t.isPublished; });
                    var safePubDelIds = sanitizeDeletedIdsForPublished(mergedDelIds, activePubList, '');
                    var mergedPubTopics = mergeRemoteTopicsProtect(activePubList, rpTopics, safePubDelIds);
                    var mergedPubFolders = mergeFoldersProtectRemote(safeFolders, rpFolders);
                    var pubPayload = buildPubIndexPayload(mergedPubTopics, mergedPubFolders);
                    return savePubIndexToDrive(pubPayload);
                }).then(function (pubRes) {
                    if (!pubRes || !pubRes.ok) {
                        pubWarn = 'Không lưu được PUB_INDEX.json: ' + ((pubRes && pubRes.error) || 'Lỗi kết nối');
                    } else if (pubRes.fbOk === false) {
                        pubWarn = 'Đã lưu Drive nhưng Firebase Pool chưa đồng bộ đủ: ' + (pubRes.fbError || 'Lỗi mạng');
                    }
                    /* [MT-94] Chặn pruneDriveTopics khi có bài đẩy lỗi để tránh dọn nhầm bài trên Drive */
                    if (failedPushes.length > 0) {
                        return { ok: false, prunedCount: 0, skippedPrune: true };
                    }
                    return postToPrimaryGas({ action: 'pruneDriveTopics', keepTopicIds: keepIds }, 1)
                        .catch(function () { return { ok: false, prunedCount: 0 }; });
                }).then(function (pruneRes) {
                    /* [MT-94] Giữ lại các bài đẩy lỗi trong outbox thay vì xóa trắng */
                    var remainOutbox = failedPushes.map(function (fp) { return fp.id; }).filter(Boolean);
                    saveTopicOutbox(remainOutbox);
                    var warns = [];
                    if (failedPushes.length > 0) {
                        warns.push('Có ' + failedPushes.length + ' bài đẩy chưa thành công: ' + failedPushes.map(function (fp) { return (fp.title || fp.id) + ' (' + fp.error + ')'; }).join('; '));
                    }
                    if (pubWarn) warns.push(pubWarn);
                    var out = {
                        ok: true,
                        topicCount: total,
                        pushedCount: pushTotal - failedPushes.length,
                        failedCount: failedPushes.length,
                        failedTopics: failedPushes,
                        newCount: newCount,
                        updatedCount: updatedCount,
                        skippedCount: skippedCount,
                        batches: batches,
                        imageCount: imgTotal,
                        prunedCount: (pruneRes && pruneRes.prunedCount) || 0
                    };
                    if (warns.length) out.warning = warns.join(' | ');
                    return out;
                });
            });
        });
    }

    function flushTopicOutbox() {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, skipped: true });
        var q = getTopicOutbox();
        if (!q.length) return Promise.resolve({ ok: true, flushed: 0 });
        var topics = getGlobalVarSafe('savedTopics', []);
        var folders = getGlobalVarSafe('libraryFolders', []);
        if ((!folders || !folders.length) && typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getFolders === 'function') folders = window.LTDLibBridge.getFolders();
        var deletedIds = getGlobalVarSafe('deletedTopicIds', []);
        var map = {};
        (Array.isArray(topics) ? topics : []).forEach(function (t) { if (t && t.id) map[String(t.id)] = t; });

        var batchIds = q.slice(0, TOPIC_BATCH_SIZE);
        var restIds = q.slice(TOPIC_BATCH_SIZE);
        var jobs = batchIds.map(function (id) {
            var t = map[String(id)];
            return t ? pushSingleTopicWithImagesAndFb(t) : Promise.resolve({ ok: true, missingLocal: true });
        });
        /* [MT-125] Chờ đẩy topic.json xong TRƯỚC khi ghi LIB_INDEX_V2 để không bao giờ tạo vỏ ma */
        return Promise.all(jobs).then(function (results) {
            var okIdMap = {};
            var okBatchIds = [];
            var failedBatchIds = [];
            results.forEach(function (r, idx) {
                var bid = String(batchIds[idx] || '');
                if (r && r.ok) {
                    if (map[bid]) {
                        okIdMap[bid] = true;
                        okBatchIds.push(bid);
                    }
                } else if (bid) {
                    failedBatchIds.push(bid);
                }
            });
            if (!okBatchIds.length) {
                var remainNoOk = restIds.concat(failedBatchIds);
                saveTopicOutbox(remainNoOk);
                return { ok: remainNoOk.length === 0, libOk: true, flushed: 0, remaining: remainNoOk.length };
            }
            return loadLibIndexFromDrive({ forceDrive: true }).catch(function () { return null; }).then(function (remoteRes) {
                if (!isValidRemoteIndexRes(remoteRes)) {
                    return { ok: false, remaining: q.length, error: (remoteRes && remoteRes.error) || 'Không đọc được LIB_INDEX_V2 trên Drive — giữ nguyên outbox.' };
                }
                var rData = remoteRes.data;
                var safeFolders = mergeFoldersProtectRemote(folders, Array.isArray(rData.folders) ? rData.folders : []);
                var mergedDelIds = mergeDeletedLists(deletedIds, rData.deletedTopicIds, okBatchIds);
                var safeTopics = filterDriveBackedTopics(mergeRemoteTopicsProtect(topics, rData.topics, mergedDelIds), rData.topics, okIdMap);
                var safeTopicIds = safeTopics.map(function (t) { return t && t.id ? String(t.id) : ''; }).filter(Boolean);
                var finalDelIds = stripIdsFromDeleted(mergedDelIds, safeTopicIds);
                return saveLibIndexToDrive(buildLightLibIndex(safeTopics, safeFolders, finalDelIds)).then(function (idxRes) {
                    var idxOk = !!(idxRes && idxRes.ok);
                    if (idxOk) syncLocalDeletedIds(finalDelIds);
                    var remaining = idxOk ? restIds.concat(failedBatchIds) : restIds.concat(batchIds);
                    saveTopicOutbox(remaining);
                    var out = { ok: idxOk && remaining.length === 0, libOk: idxOk, flushed: idxOk ? okBatchIds.length : 0, remaining: remaining.length };
                    if (!idxOk) out.error = (idxRes && idxRes.error) || 'Không lưu được LIB_INDEX_V2 — giữ nguyên outbox.';
                    return out;
                });
            });
        }).catch(function () {
            return { ok: false, remaining: q.length };
        });
    }

    function upsertLocalTopicSafe(topicObj) {
        if (!topicObj || !topicObj.id) return;
        if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.upsertTopic === 'function') {
            window.LTDLibBridge.upsertTopic(topicObj);
            return;
        }
        var cur = getGlobalVarSafe('savedTopics', []);
        var list = Array.isArray(cur) ? cur.slice() : [];
        var idx = list.findIndex(function (x) { return x && String(x.id) === String(topicObj.id); });
        if (idx >= 0) list[idx] = topicObj;
        else list.push(topicObj);
        setGlobalVarSafe('savedTopics', list);
        try { if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') window.saveToStorage(); } catch (e) { }
    }

    function clearDeletedFoldersSafe(folders) {
        if (!Array.isArray(folders) || !folders.length) return;
        var ids = folders.map(function (f) { return f && f.id ? String(f.id) : ''; }).filter(Boolean);
        if (!ids.length) return;
        try {
            if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.clearDeletedFolders === 'function') {
                window.LTDLibBridge.clearDeletedFolders(ids);
                return;
            }
        } catch (e) {}
        try {
            if (typeof localStorage !== 'undefined') {
                var curDel = safeJsonParse(localStorage.getItem('matrix_deleted_folder_ids_v1'), []);
                if (Array.isArray(curDel) && curDel.length) {
                    var idMap = {};
                    ids.forEach(function (id) { idMap[id] = true; });
                    localStorage.setItem('matrix_deleted_folder_ids_v1', JSON.stringify(curDel.filter(function (x) { return !idMap[String(x)]; })));
                }
            }
        } catch (e) {}
    }

    /* [MT-110] Đồng bộ thông minh Drive -> Firebase theo dấu thời gian updatedAt (Fail-Closed, 0 tốn băng thông khi bằng nhau) */
    var __ltdDriveFbAutoChecked = false;

    function syncDriveIndexesToFirebaseIfNewer(libIdxData, opts) {
        opts = opts || {};
        try {
            if (!libIdxData || libIdxData.version !== 'LIB_INDEX_V2' || !Array.isArray(libIdxData.topics) || libIdxData.topics.length === 0) {
                return Promise.resolve({ ok: false, skipped: true, reason: 'invalid_or_empty_drive_lib', libSynced: false, pubSynced: false });
            }
            var pool = getFbPool();
            if (!pool.length) {
                return Promise.resolve({ ok: true, skipped: true, reason: 'no_fb_pool', libSynced: false, pubSynced: false });
            }
            var forceCountDiff = !!opts.forceCountDiff;
            var wantPubSync = opts.syncPub !== false;
            var driveLibTs = Number(libIdxData.updatedAt || 0);
            var driveLibCount = libIdxData.topics.length;

            return readFromFbPoolFast('lib_index_v2.json', 2, function (d) {
                return !!(d && d.version === 'LIB_INDEX_V2' && Array.isArray(d.topics));
            }).catch(function () { return null; }).then(function (fbLibRes) {
                var fbLibData = (fbLibRes && fbLibRes.ok && fbLibRes.data) ? fbLibRes.data : null;
                var fbLibTs = fbLibData ? Number(fbLibData.updatedAt || 0) : 0;
                var fbLibCount = fbLibData && Array.isArray(fbLibData.topics) ? fbLibData.topics.length : -1;
                var needLibPush = !fbLibData || (driveLibTs > fbLibTs) || (forceCountDiff && driveLibCount !== fbLibCount);

                var libPushP = needLibPush
                    ? mirrorLibIndexToFbPool(libIdxData).then(function (mr) {
                        return { libSynced: !!(mr && mr.ok), libSkipped: false };
                    }).catch(function () { return { libSynced: false, libSkipped: false }; })
                    : Promise.resolve({ libSynced: false, libSkipped: true });

                return libPushP.then(function (libOut) {
                    if (!wantPubSync) {
                        return { ok: true, libSynced: libOut.libSynced, libSkipped: libOut.libSkipped, pubSynced: false, pubSkipped: true };
                    }
                    // Chỉ kiểm tra PUB_INDEX khi lib vừa cần đẩy HOẶC khi người dùng chủ động kéo tay (opts.checkPubAlways)
                    if (!needLibPush && !opts.checkPubAlways) {
                        return { ok: true, libSynced: libOut.libSynced, libSkipped: libOut.libSkipped, pubSynced: false, pubSkipped: true };
                    }
                    return readFromFbPoolFast('pub_index.json', 2, function (d) {
                        return !!(d && Array.isArray(d.topics));
                    }).catch(function () { return null; }).then(function (fbPubRes) {
                        var fbPubData = (fbPubRes && fbPubRes.ok && fbPubRes.data) ? fbPubRes.data : null;
                        var fbPubTs = fbPubData ? Number(fbPubData.updatedAt || 0) : 0;
                        var fbPubCount = fbPubData && Array.isArray(fbPubData.topics) ? fbPubData.topics.length : -1;
                        return getFromBalancedGas('getPubIndex').catch(function () { return null; }).then(function (drivePubRes) {
                            var pubData = (drivePubRes && drivePubRes.ok && drivePubRes.data) ? drivePubRes.data : null;
                            if (!pubData || !Array.isArray(pubData.topics) || pubData.topics.length === 0) {
                                return { ok: true, libSynced: libOut.libSynced, libSkipped: libOut.libSkipped, pubSynced: false, pubSkipped: true, pubReason: 'invalid_or_empty_drive_pub' };
                            }
                            var drivePubTs = Number(pubData.updatedAt || 0);
                            var needPubPush = !fbPubData || (drivePubTs > fbPubTs) || (forceCountDiff && pubData.topics.length !== fbPubCount);
                            if (!needPubPush) {
                                return { ok: true, libSynced: libOut.libSynced, libSkipped: libOut.libSkipped, pubSynced: false, pubSkipped: true };
                            }
                            return syncPubIndexToFbPool(pubData).then(function (pr) {
                                return { ok: true, libSynced: libOut.libSynced, libSkipped: libOut.libSkipped, pubSynced: !!(pr && pr.ok), pubSkipped: false };
                            }).catch(function () {
                                return { ok: true, libSynced: libOut.libSynced, libSkipped: libOut.libSkipped, pubSynced: false, pubSkipped: false };
                            });
                        });
                    });
                });
            });
        } catch (e) {
            return Promise.resolve({ ok: false, error: (e && e.message) || 'Lỗi syncDriveIndexesToFirebaseIfNewer', libSynced: false, pubSynced: false });
        }
    }

    function autoCheckDriveVsFirebaseOnce(opts) {
        opts = opts || {};
        if (__ltdDriveFbAutoChecked && !opts.forceReset) {
            return Promise.resolve({ ok: true, skipped: true, reason: 'already_checked_this_session' });
        }
        if (!isGasEnabled()) {
            return Promise.resolve({ ok: false, skipped: true, reason: 'gas_disabled' });
        }
        __ltdDriveFbAutoChecked = true;
        return loadLibIndexFromDrive({ forceDrive: true }).then(function (res) {
            if (!res || !res.ok || !res.data || !Array.isArray(res.data.topics) || res.data.topics.length === 0) {
                return { ok: false, skipped: true, reason: 'drive_empty_or_error' };
            }
            return syncDriveIndexesToFirebaseIfNewer(res.data, { syncPub: true, forceCountDiff: true, checkPubAlways: false }).then(function (sr) {
                var didSync = !!(sr && (sr.libSynced || sr.pubSynced));
                if (didSync) {
                    return pullLibraryIndexOnly({ silent: true, _prefetchedRes: res }).then(function () {
                        return { ok: true, synced: true, libSynced: !!sr.libSynced, pubSynced: !!sr.pubSynced, total: res.data.topics.length };
                    });
                }
                return { ok: true, synced: false, libSynced: false, pubSynced: false, total: res.data.topics.length };
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || 'autoCheck_error' };
        });
    }

    function pullLibraryIndexOnly(opts) {
        opts = opts || {};
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var idxPromise = opts._prefetchedRes ? Promise.resolve(opts._prefetchedRes) : loadLibIndexFromDrive(opts);
        return idxPromise.then(function (res) {
            if (!res || !res.ok || !res.data) {
                return { ok: false, error: (res && res.error) || 'Chưa có Mục lục LIB_INDEX_V2 trên Drive.' };
            }
            var idxData = res.data;
            var remoteFolders = Array.isArray(idxData.folders) ? idxData.folders.slice() : [];
            var remoteDeleted = Array.isArray(idxData.deletedTopicIds) ? idxData.deletedTopicIds.slice() : [];
            var remoteList = Array.isArray(idxData.topics) ? idxData.topics : [];

            // [MT-59-Fix] Ánh xạ lại folderId của các đề trên máy sang ID mới tương ứng theo đường dẫn tên trước khi thay cây thư mục
            if (remoteFolders.length > 0) {
                var prevFolders = getGlobalVarSafe('libraryFolders', []);
                var normFNm = function (s) { return String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); };
                var buildMap = function (arr) {
                    var m = {};
                    (Array.isArray(arr) ? arr : []).forEach(function (f) { if (f && f.id) m[String(f.id)] = f; });
                    return m;
                };
                var pathKeyOf = function (fid, byId) {
                    var f = byId[String(fid || '')];
                    if (!f) return '';
                    var p = f.parentId ? byId[String(f.parentId)] : null;
                    return (p ? normFNm(p.name) + '>' : '') + normFNm(f.name);
                };
                var prevById = buildMap(prevFolders);
                var remById = buildMap(remoteFolders);
                var remPathToId = {};
                remoteFolders.forEach(function (rf) {
                    if (!rf || !rf.id) return;
                    var pk = pathKeyOf(rf.id, remById);
                    if (pk && !remPathToId[pk]) remPathToId[pk] = String(rf.id);
                });
                var locTopicsPre = getGlobalVarSafe('savedTopics', []);
                var remappedAny = false;
                if (Array.isArray(locTopicsPre) && locTopicsPre.length) {
                    locTopicsPre.forEach(function (lt) {
                        if (!lt || !lt.folderId) return;
                        var pk = pathKeyOf(lt.folderId, prevById);
                        if (pk && remPathToId[pk] && String(lt.folderId) !== remPathToId[pk]) {
                            lt.folderId = remPathToId[pk];
                            remappedAny = true;
                        }
                    });
                }
                clearDeletedFoldersSafe(remoteFolders);
                setGlobalVarSafe('libraryFolders', remoteFolders);
                try { if (typeof localStorage !== 'undefined') localStorage.setItem('matrix_library_folders_v1', JSON.stringify(remoteFolders)); } catch (e) {}
                try { if (typeof window !== 'undefined' && typeof window.saveFolders === 'function') window.saveFolders(); } catch (e) {}
                if (remappedAny) {
                    try { if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') window.saveToStorage(); } catch (e) {}
                }
            }

            // [MT-108] Loại bỏ ID đang tồn tại trong remoteList khỏi remoteDeleted trước khi lọc/ghi 3 tầng
            var activeRemoteIds = remoteList.map(function (rt) { return rt && rt.id ? String(rt.id) : ''; }).filter(Boolean);
            remoteDeleted = stripIdsFromDeleted(remoteDeleted, activeRemoteIds);
            var delMap = {};
            remoteDeleted.forEach(function (did) { if (did) delMap[String(did)] = true; });
            var curTopics = getGlobalVarSafe('savedTopics', []);
            if (Array.isArray(curTopics)) {
                if (Object.keys(delMap).length > 0) {
                    var filtered = curTopics.filter(function (lt) { return lt && lt.id && !delMap[String(lt.id)]; });
                    if (filtered.length !== curTopics.length) {
                        setGlobalVarSafe('savedTopics', filtered);
                        curTopics = getGlobalVarSafe('savedTopics', []);
                    }
                }
                var curDelT = getGlobalVarSafe('deletedTopicIds', []);
                var mergedPullDel = mergeDeletedLists(curDelT, remoteDeleted, activeRemoteIds);
                syncLocalDeletedIds(mergedPullDel);
            }
            var topicMap = {};
            (Array.isArray(curTopics) ? curTopics : []).forEach(function (lt) {
                if (lt && lt.id) topicMap[String(lt.id)] = lt;
            });
            var addedCount = 0;
            remoteList.forEach(function (rt) {
                if (!rt || !rt.id) return;
                var idStr = String(rt.id);
                var existing = topicMap[idStr];
                if (existing) {
                    var remTs = Number(rt.updatedAt || 0);
                    var locTs = Number(existing.updatedAt || 0);
                    existing._remoteUpdatedAt = remTs;
                    if (remTs >= locTs) {
                        if (rt.folderId !== undefined) existing.folderId = rt.folderId;
                        if (rt.driveFolderId) existing.driveFolderId = rt.driveFolderId;
                        if (rt.title) existing.title = rt.title;
                        if (rt.subtitle !== undefined) existing.subtitle = rt.subtitle;
                        if (rt.subject) existing.subject = rt.subject;
                        if (rt.grade !== undefined) existing.grade = rt.grade;
                        if (rt.isPublished !== undefined) existing.isPublished = !!rt.isPublished;
                        if (rt.publishScope) existing.publishScope = rt.publishScope;
                        if (rt.isMinMapDeck !== undefined) existing.isMinMapDeck = !!rt.isMinMapDeck;
                        if (rt.minMapRole !== undefined) existing.minMapRole = rt.minMapRole;
                        if (rt.hsCount !== undefined) existing.hsCount = rt.hsCount;
                        if (rt.syncHash) existing.syncHash = rt.syncHash;
                    }
                    upsertLocalTopicSafe(existing);
                } else {
                    var stub = Object.assign({}, rt, {
                        questions: [],
                        hsSlideKeys: [],
                        _remoteUpdatedAt: Number(rt.updatedAt || 0),
                        _cachedUpdatedAt: 0
                    });
                    upsertLocalTopicSafe(stub);
                    addedCount++;
                }
            });

            try { if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.dedupeFolders === 'function') window.LTDLibBridge.dedupeFolders(); } catch (e) {}
            try { if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') window.saveToStorage(); } catch (e) {}
            try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) {}
            try { if (typeof window !== 'undefined' && window.CODE83Home && typeof window.CODE83Home.refresh === 'function') window.CODE83Home.refresh(); } catch (e) {}

            if (!(opts && opts.silent) && addedCount > 0 && typeof toast === 'function') {
                toast('✅ Đã tự động đồng bộ ' + addedCount + ' đề & ' + remoteFolders.length + ' thư mục từ Drive (bấm đề nào tải đề đó).');
            }
            var outBase = { ok: true, total: remoteList.length, addedCount: addedCount, folderCount: remoteFolders.length, fromFirebase: !!res.fromFirebase, fbSynced: false };
            if (opts && opts.syncFirebaseIfNewer && !res.fromFirebase && remoteList.length > 0) {
                return syncDriveIndexesToFirebaseIfNewer(idxData, { syncPub: true, forceCountDiff: true, checkPubAlways: true }).then(function (sr) {
                    outBase.fbSynced = !!(sr && (sr.libSynced || sr.pubSynced));
                    outBase.fbSyncDetail = sr || null;
                    return outBase;
                }).catch(function () { return outBase; });
            }
            return outBase;
        });
    }

    function pullLibraryFromDrive(onProgress) {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        return loadLibIndexFromDrive({ forceDrive: true }).then(function (res) {
            if (!res || !res.ok || !res.data) {
                return { ok: false, error: (res && res.error) || 'Chưa có Mục lục LIB_INDEX_V2 trên Drive.' };
            }
            var idxData = res.data;
            if (!res.fromFirebase && Array.isArray(idxData.topics) && idxData.topics.length > 0) {
                try { syncDriveIndexesToFirebaseIfNewer(idxData, { syncPub: true, forceCountDiff: true, checkPubAlways: true }); } catch (eFb) {}
            }
            var remoteFolders = Array.isArray(idxData.folders) ? idxData.folders.slice() : [];
            var remoteDeleted = Array.isArray(idxData.deletedTopicIds) ? idxData.deletedTopicIds.slice() : [];
            var remoteList = Array.isArray(idxData.topics) ? idxData.topics : [];

            var localTopics = getGlobalVarSafe('savedTopics', []);
            var localMap = {};
            (Array.isArray(localTopics) ? localTopics : []).forEach(function (lt) {
                if (lt && lt.id) localMap[String(lt.id)] = lt;
            });

            var total = remoteList.length;
            var done = 0;
            var pulledCount = 0;
            var reusedCount = 0;
            var failedTopics = [];
            var newTopics = [];
            var needFetch = [];

            function hasLocalTopicBody(lt) {
                if (!lt) return false;
                if (Array.isArray(lt.questions) && lt.questions.length > 0) return true;
                if (lt.isMinMap || lt.minMapImgDataUrl) return true;
                if (lt.isMinMapDeck && ((Array.isArray(lt.hsSlideKeys) && lt.hsSlideKeys.length > 0) || String(lt.minMapMarkdown || '').trim())) return true;
                return false;
            }

            remoteList.forEach(function (rt) {
                if (!rt || !rt.id) return;
                var lt = localMap[String(rt.id)];
                var localTs = lt ? Number(lt.updatedAt || 0) : 0;
                var remoteTs = Number(rt.updatedAt || 0);
                var hasBody = hasLocalTopicBody(lt);
                var localHash = lt ? computeTopicSyncHash(lt) : '';
                var hashMatched = (rt.syncHash && localHash && rt.syncHash === localHash);
                var tsFresh = (localTs > 0 && remoteTs > 0 && localTs >= remoteTs && (!rt.syncHash || !localHash || rt.syncHash === localHash));
                if (lt && hasBody && (hashMatched || tsFresh)) {
                    if (rt.driveFolderId && !lt.driveFolderId) lt.driveFolderId = String(rt.driveFolderId);
                    newTopics.push(lt);
                    reusedCount++;
                    done++;
                } else {
                    needFetch.push(rt);
                }
            });

            if (typeof onProgress === 'function' && reusedCount > 0) {
                try { onProgress({ phase: 'topics', done: done, total: total, reused: reusedCount }); } catch (e) { }
            }

            var SAFE_BATCH = 5;
            var chain = Promise.resolve();

            for (var start = 0; start < needFetch.length; start += SAFE_BATCH) {
                (function (slice, isFirst) {
                    chain = chain.then(function () {
                        return (isFirst ? Promise.resolve() : sleepMs(150)).then(function () {
                            return Promise.all(slice.map(function (rt) { return loadTopicFromDrive(rt.id, rt.driveFolderId || ''); })).then(function (tResList) {
                                tResList.forEach(function (tr, idx) {
                                    var rt = slice[idx];
                                    if (tr && tr.ok && tr.data && tr.data.id) {
                                        if (rt && rt.driveFolderId && !tr.data.driveFolderId) tr.data.driveFolderId = String(rt.driveFolderId);
                                        newTopics.push(tr.data);
                                        pulledCount++;
                                    } else {
                                        /* [MT-94] Chống mất bài âm thầm: giữ lại bản cục bộ có thân bài nếu kéo lỗi và báo rõ */
                                        var ltKeep = rt && rt.id ? localMap[String(rt.id)] : null;
                                        if (ltKeep && hasLocalTopicBody(ltKeep)) {
                                            newTopics.push(ltKeep);
                                        }
                                        failedTopics.push({
                                            id: (rt && rt.id) ? String(rt.id) : '',
                                            title: (rt && (rt.subtitle || rt.title)) ? String(rt.subtitle || rt.title) : '',
                                            error: (tr && tr.error) || 'Lỗi tải từ Drive'
                                        });
                                    }
                                });
                                done += slice.length;
                                if (typeof onProgress === 'function') {
                                    try { onProgress({ phase: 'topics', done: done, total: total, reused: reusedCount }); } catch (e) { }
                                }
                            });
                        });
                    });
                })(needFetch.slice(start, start + SAFE_BATCH), start === 0);
            }

            return chain.then(function () {
                // Ghi đè 1-1 thư mục, danh sách đã xóa và toàn bộ đề thi trên máy bằng bản Drive
                var curFolders = getGlobalVarSafe('libraryFolders', null);
                if (Array.isArray(curFolders)) {
                    curFolders.length = 0;
                    remoteFolders.forEach(function (f) { curFolders.push(f); });
                } else {
                    setGlobalVarSafe('libraryFolders', remoteFolders);
                }
                clearDeletedFoldersSafe(remoteFolders);
                try { if (typeof localStorage !== 'undefined') localStorage.setItem('matrix_library_folders_v1', JSON.stringify(remoteFolders)); } catch (e) { }
                try { if (typeof window !== 'undefined' && typeof window.saveFolders === 'function') window.saveFolders(); } catch (e) { }

                var activeNewIds = (Array.isArray(remoteList) ? remoteList : []).concat(Array.isArray(newTopics) ? newTopics : []).map(function (t) { return t && t.id ? String(t.id) : ''; }).filter(Boolean);
                var cleanRemoteDel = stripIdsFromDeleted(remoteDeleted, activeNewIds);
                syncLocalDeletedIds(cleanRemoteDel);

                var curTopics = getGlobalVarSafe('savedTopics', null);
                if (Array.isArray(curTopics)) {
                    curTopics.length = 0;
                    newTopics.forEach(function (t) { curTopics.push(t); });
                } else {
                    setGlobalVarSafe('savedTopics', newTopics);
                }
                if (typeof window !== 'undefined') {
                    window.__PRELOADED_LIBRARY__ = [];
                }
                saveTopicOutbox([]);
                try { if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') window.saveToStorage(); } catch (e) { }
                try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) { }
                var pullOut = { ok: true, pulledCount: pulledCount, reusedCount: reusedCount, failedCount: failedTopics.length, failedTopics: failedTopics, totalInIndex: remoteList.length, fromFirebaseIndex: !!res.fromFirebase };
                if (failedTopics.length > 0) {
                    pullOut.warning = 'Kéo xong ' + pulledCount + ' bài, nhưng có ' + failedTopics.length + ' bài bị lỗi: ' + failedTopics.map(function (ft) { return (ft.title || ft.id) + ' (' + ft.error + ')'; }).join('; ');
                }
                return pullOut;
            });
        });
    }


    function getFbPool() {
        try { return (typeof window !== 'undefined' && typeof window.__LTD_GET_FB_POOL === 'function') ? window.__LTD_GET_FB_POOL() : []; } catch (e) { return []; }
    }
    // [MT-82] Tang toc 4 Firebase + 2 GAS CacheService cho Hoc sinh doc PUB_INDEX & chon lam bai
    var FB_CHUNK_THRESHOLD = 450000;
    var FB_CHUNK_SIZE = 380000;
    var FB_PUB_MAX_BYTES = 5000000;

    function fetchJsonWithTimeout(url, opts, timeoutMs) {
        var ms = timeoutMs || 6000;
        if (typeof AbortController === 'function') {
            var ctrl = new AbortController();
            var timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms);
            var reqOpts = Object.assign({}, opts || {}, { signal: ctrl.signal });
            return fetch(url, reqOpts).then(function (res) {
                clearTimeout(timer);
                return res;
            }, function (err) {
                clearTimeout(timer);
                throw err;
            });
        }
        return fetch(url, opts || {});
    }

    function pickShuffledFbPool() {
        var pool = getFbPool();
        if (!pool.length) return [];
        var start = Math.floor(Math.random() * pool.length);
        var out = [];
        for (var i = 0; i < pool.length; i++) {
            out.push(pool[(start + i) % pool.length]);
        }
        return out;
    }

    function fbPutOneShard(c, relPath, rawStr, timeoutMs) {
        if (!c || !c.u || !c.p) return Promise.resolve(false);
        var u = c.u + '/s/' + encodeURIComponent(c.p) + '/' + relPath;
        return fetchJsonWithTimeout(u, {
            method: 'PUT',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: rawStr
        }, timeoutMs || 5000).then(function (r) { return !!(r && r.ok); }).catch(function () { return false; });
    }

    function fbPutAllShards(relPath, rawStr, timeoutMs) {
        var pool = getFbPool();
        if (!pool.length) return Promise.resolve([]);
        return Promise.all(pool.map(function (c) {
            return fbPutOneShard(c, relPath, rawStr, timeoutMs);
        })).catch(function () { return []; });
    }

    function syncPubIndexToFbPool(pubObj) {
        try {
            var pool = getFbPool();
            if (!pool.length || !pubObj) return Promise.resolve({ ok: true, skipped: true });
            var raw = JSON.stringify(pubObj);
            if (raw.length > FB_PUB_MAX_BYTES) return Promise.resolve({ ok: false, skipped: true, tooLarge: true, error: 'PUB_INDEX vượt ngưỡng Firebase' });
            var verStr = JSON.stringify(Number(pubObj.updatedAt || Date.now()));
            // [MT-93c1] Ghi du toan bo shard Firebase, tu thu lai rieng cac shard bi hut de khong bao xanh gia
            function putAllShardsStrict(path, payload, timeoutMs) {
                return Promise.all(pool.map(function (c) {
                    return fbPutOneShard(c, path, payload, timeoutMs);
                })).then(function (arr1) {
                    var res = Array.isArray(arr1) ? arr1.slice() : pool.map(function () { return false; });
                    var failedIdx = [];
                    for (var i = 0; i < pool.length; i++) {
                        if (!res[i]) failedIdx.push(i);
                    }
                    if (!failedIdx.length) {
                        return { ok: true, results: res, okCount: pool.length, total: pool.length };
                    }
                    return Promise.all(failedIdx.map(function (idx) {
                        return fbPutOneShard(pool[idx], path, payload, timeoutMs);
                    })).then(function (retryArr) {
                        for (var r = 0; r < failedIdx.length; r++) {
                            if (retryArr[r]) res[failedIdx[r]] = true;
                        }
                        var okCount = res.filter(Boolean).length;
                        var allOk = (okCount === pool.length);
                        return {
                            ok: allOk,
                            results: res,
                            okCount: okCount,
                            total: pool.length,
                            error: allOk ? '' : ('Chỉ đồng bộ được ' + okCount + '/' + pool.length + ' máy chủ Firebase (' + path + ')')
                        };
                    });
                }).catch(function (err) {
                    return { ok: false, results: [], okCount: 0, total: pool.length, error: (err && err.message) || ('Lỗi ghi ' + path) };
                });
            }
            return putAllShardsStrict('pub_index.json', raw, 5500).then(function (idxRes) {
                if (!idxRes || !idxRes.ok) {
                    return { ok: false, error: (idxRes && idxRes.error) || 'Ghi pub_index.json thất bại' };
                }
                return putAllShardsStrict('pub_ver.json', verStr, 4500).then(function (verRes) {
                    if (!verRes || !verRes.ok) {
                        return { ok: false, error: (verRes && verRes.error) || 'Ghi pub_ver.json thất bại' };
                    }
                    return { ok: true, results: idxRes.results, okCount: idxRes.okCount, total: idxRes.total };
                });
            });
        } catch (e) { return Promise.resolve({ ok: false, error: (e && e.message) || 'Lỗi syncPubIndexToFbPool' }); }
    }

    function syncPubTopicToFbPool(topicObj) {
        try {
            var pool = getFbPool();
            if (!pool.length || !topicObj || !topicObj.id) return Promise.resolve({ skipped: true });
            var lite = Object.assign({}, topicObj);
            if (lite.isMinMapDeck && (lite.minMapRole === 'hs' || lite.minMapRole === 'both')) {
                lite.minMapRole = 'hs';
                lite.questions = [];
                delete lite.minMapMarkdown;
                delete lite.minMapSlidesMeta;
            }
            var raw = JSON.stringify(lite);
            if (raw.length > FB_PUB_MAX_BYTES) return Promise.resolve({ skipped: true, tooLarge: true });
            var tidEnc = encodeURIComponent(String(topicObj.id));
            if (raw.length <= FB_CHUNK_THRESHOLD) {
                return fbPutAllShards('pub_topics/' + tidEnc + '.json', raw, 5000);
            }
            var totalChunks = Math.ceil(raw.length / FB_CHUNK_SIZE);
            var chunkJobs = [];
            for (var ci = 0; ci < totalChunks; ci++) {
                var partStr = raw.slice(ci * FB_CHUNK_SIZE, (ci + 1) * FB_CHUNK_SIZE);
                chunkJobs.push(fbPutAllShards('pub_topics/' + tidEnc + '_p' + ci + '.json', JSON.stringify(partStr), 6000));
            }
            var manifest = JSON.stringify({
                _chunked: true,
                id: topicObj.id,
                updatedAt: Number(topicObj.updatedAt || Date.now()),
                chunks: totalChunks,
                totalLen: raw.length
            });
            return Promise.all(chunkJobs).then(function (allRes) {
                var okAll = allRes.every(function (arr) { return Array.isArray(arr) && arr.some(Boolean); });
                if (!okAll) return { ok: false, chunked: true };
                return fbPutAllShards('pub_topics/' + tidEnc + '.json', manifest, 5000);
            }).catch(function () { return []; });
        } catch (e) { return Promise.resolve([]); }
    }

    function deletePubTopicFromFbPool(topicId) {
        try {
            var pool = getFbPool();
            if (!pool.length || !topicId) return Promise.resolve([]);
            var tidEnc = encodeURIComponent(String(topicId));
            return Promise.all(pool.map(function (c) {
                var u = c.u + '/s/' + encodeURIComponent(c.p) + '/pub_topics/' + tidEnc + '.json';
                return fetchJsonWithTimeout(u, { method: 'DELETE', cache: 'no-store' }, 4000)
                    .then(function (r) { return r && r.ok; }).catch(function () { return false; });
            })).catch(function () { return []; });
        } catch (e) { return Promise.resolve([]); }
    }

    function readFromFbPoolFast(relPath, maxTries, validatorFn) {
        var candidates = pickShuffledFbPool();
        if (!candidates.length) return Promise.resolve(null);
        var limit = Math.min(maxTries || 2, candidates.length);
        var idx = 0;
        function tryNext() {
            if (idx >= limit) return Promise.resolve(null);
            var c = candidates[idx++];
            var u = c.u + '/s/' + encodeURIComponent(c.p) + '/' + relPath + '?_t=' + Date.now();
            return fetchJsonWithTimeout(u, { method: 'GET', cache: 'no-store' }, 4000).then(function (res) {
                if (!res || !res.ok) return tryNext();
                return res.json().then(function (data) {
                    if (data === null || data === undefined || (typeof validatorFn === 'function' && !validatorFn(data))) return tryNext();
                    return { ok: true, data: data, fromFirebase: true };
                }).catch(function () { return tryNext(); });
            }).catch(function () {
                return tryNext();
            });
        }
        return tryNext();
    }

    function readTopicFromFbPoolSmart(topicId, remoteTs) {
        var pool = getFbPool();
        if (!pool.length || !topicId) return Promise.resolve(null);
        var tidEnc = encodeURIComponent(String(topicId));
        var tries = pool.length;
        return readFromFbPoolFast('pub_topics/' + tidEnc + '.json', tries, function (d) {
            if (!d || !d.id) return false;
            if (Number(d.updatedAt || 0) < remoteTs) return false;
            if (d._chunked === true && Number(d.chunks || 0) > 0) return true;
            return (Array.isArray(d.questions) && d.questions.length > 0) || (Array.isArray(d.hsSlideKeys) && d.hsSlideKeys.length > 0);
        }).then(function (fbRes) {
            if (!fbRes || !fbRes.ok || !fbRes.data) return null;
            var d = fbRes.data;
            if (d._chunked !== true) return fbRes;
            var n = Number(d.chunks || 0);
            var jobs = [];
            for (var i = 0; i < n; i++) {
                jobs.push(readFromFbPoolFast('pub_topics/' + tidEnc + '_p' + i + '.json', tries, function (s) {
                    return typeof s === 'string' && s.length > 0;
                }));
            }
            return Promise.all(jobs).then(function (parts) {
                if (!parts.length || parts.some(function (p) { return !p || !p.ok || typeof p.data !== 'string'; })) {
                    return null;
                }
                var fullRaw = parts.map(function (p) { return p.data; }).join('');
                var parsed = safeJsonParse(fullRaw, null);
                if (!parsed || !parsed.id) return null;
                var hasBody = (Array.isArray(parsed.questions) && parsed.questions.length > 0) || (Array.isArray(parsed.hsSlideKeys) && parsed.hsSlideKeys.length > 0);
                if (!hasBody) return null;
                return { ok: true, data: parsed, fromFirebase: true, chunked: true };
            }).catch(function () { return null; });
        });
    }

    function clearPubCacheAllGas(topicId) {
        try {
            var cfg = getConfig();
            if (!cfg.urls || !cfg.urls.length) return Promise.resolve([]);
            return Promise.all(cfg.urls.map(function (u) {
                var sep = u.indexOf('?') >= 0 ? '&' : '?';
                var qs = 'action=clearPubCache' + (cfg.key ? '&key=' + encodeURIComponent(cfg.key) : '') + (topicId ? '&topicId=' + encodeURIComponent(String(topicId)) : '') + '&_t=' + Date.now();
                return fetchJsonWithTimeout(u + sep + qs, { method: 'GET', redirect: 'follow' }, 4000).catch(function () { return null; });
            })).catch(function () { return []; });
        } catch (e) { return Promise.resolve([]); }
    }

    function getFromBalancedGas(action, extraParams) {
        var cfg = getConfig();
        if (!isGasEnabled() || !cfg.urls.length) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var urls = cfg.urls.slice();
        var startIdx = Math.floor(Math.random() * urls.length);
        var ordered = [];
        for (var i = 0; i < urls.length; i++) ordered.push(urls[(startIdx + i) % urls.length]);
        var qs = 'action=' + encodeURIComponent(action) + (cfg.key ? '&key=' + encodeURIComponent(cfg.key) : '');
        if (extraParams) {
            Object.keys(extraParams).forEach(function (k) {
                if (extraParams[k] !== undefined && extraParams[k] !== null && extraParams[k] !== '') {
                    qs += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(String(extraParams[k]));
                }
            });
        }
        var attempt = 0;
        function tryGas() {
            if (attempt >= ordered.length) return Promise.resolve({ ok: false, error: 'Không kết nối được máy chủ GAS.' });
            var url = ordered[attempt++];
            var sep = url.indexOf('?') >= 0 ? '&' : '?';
            var gasTimeoutMs = (action === 'getTopicFromDrive') ? 25000 : 8000;
            return fetchJsonWithTimeout(url + sep + qs + '&_t=' + Date.now(), { method: 'GET', redirect: 'follow' }, gasTimeoutMs).then(function (res) {
                return res.text().then(function (txt) {
                    var data = safeJsonParse(txt, null);
                    if (!res.ok || !data || !data.ok) {
                        if (attempt < ordered.length) {
                            var jitter = 150 + Math.floor(Math.random() * 450);
                            return new Promise(function (r) { setTimeout(function () { r(tryGas()); }, jitter); });
                        }
                        return { ok: false, error: (data && (data.message || data.error)) || ('HTTP ' + res.status) };
                    }
                    return data;
                });
            }).catch(function (err) {
                if (attempt < ordered.length) {
                    var jitter = 150 + Math.floor(Math.random() * 450);
                    return new Promise(function (r) { setTimeout(function () { r(tryGas()); }, jitter); });
                }
                return { ok: false, error: (err && err.message) || 'Lỗi mạng' };
            });
        }
        return tryGas();
    }

    function savePubIndexToDrive(pubObj) {
        var pFb = Promise.resolve(syncPubIndexToFbPool(pubObj)).catch(function (e) { return { ok: false, error: (e && e.message) || 'Lỗi ghi Firebase' }; });
        clearPubCacheAllGas('');
        return Promise.all([
            postToPrimaryGas({ action: 'savePubIndex', data: pubObj || {} }, 1),
            pFb
        ]).then(function (arr) {
            var gasRes = arr[0];
            var fbRes = arr[1];
            if (gasRes && typeof gasRes === 'object') {
                if (fbRes && fbRes.skipped && !fbRes.tooLarge) {
                    gasRes.fbOk = true;
                } else if (fbRes && fbRes.ok) {
                    gasRes.fbOk = true;
                } else {
                    gasRes.fbOk = false;
                    gasRes.fbError = (fbRes && fbRes.error) || 'Không ghi được Firebase Pool';
                }
            }
            return gasRes;
        });
    }

    function loadPubIndexFromDrive(forceDrive, skipFbMirror) {
        if (forceDrive && isGasEnabled()) {
            return clearPubCacheAllGas('').catch(function () { return null; }).then(function () {
                return getFromBalancedGas('getPubIndex');
            }).then(function (gasRes) {
                if (gasRes && gasRes.ok && gasRes.data && Array.isArray(gasRes.data.topics)) {
                    if (!skipFbMirror) {
                        try { syncPubIndexToFbPool(gasRes.data); } catch (e) {}
                    }
                    return gasRes;
                }
                return readFromFbPoolFast('pub_index.json', 2, function (d) {
                    return d && Array.isArray(d.topics);
                }).then(function (fbRes) {
                    return (fbRes && fbRes.ok && fbRes.data) ? fbRes : gasRes;
                });
            });
        }
        return readFromFbPoolFast('pub_index.json', 2, function (d) {
            return d && Array.isArray(d.topics);
        }).then(function (fbRes) {
            if (fbRes && fbRes.ok && fbRes.data) return fbRes;
            return getFromBalancedGas('getPubIndex');
        });
    }

    function inferGradeFromFolderPath(topicObj, folders) {
        try {
            var list = Array.isArray(folders) ? folders : getGlobalVarSafe('libraryFolders', []);
            var byF = {};
            (Array.isArray(list) ? list : []).forEach(function (f) { if (f && f.id) byF[String(f.id)] = f; });
            var fid = topicObj && topicObj.folderId ? String(topicObj.folderId) : '';
            var g = 0;
            while (fid && byF[fid] && g++ < 25) {
                var nm = String(byF[fid].name || '').toLowerCase();
                if (/h[oó]a\s*h[oọ]c\s*10|\bl[oớ]p\s*10\b/.test(nm)) return 'Lớp 10';
                if (/h[oó]a\s*h[oọ]c\s*11|\bl[oớ]p\s*11\b/.test(nm)) return 'Lớp 11';
                if (/h[oó]a\s*h[oọ]c\s*12|\bl[oớ]p\s*12\b/.test(nm)) return 'Lớp 12';
                fid = byF[fid].parentId ? String(byF[fid].parentId) : '';
            }
        } catch (e) {}
        var tg = String((topicObj && topicObj.grade) || '').trim();
        if (/10/.test(tg)) return 'Lớp 10';
        if (/11/.test(tg)) return 'Lớp 11';
        if (/12/.test(tg)) return 'Lớp 12';
        return '';
    }

    function normalizeTopicGradeScope(topicObj, folders) {
        if (!topicObj || typeof topicObj !== 'object') return topicObj;
        var g = inferGradeFromFolderPath(topicObj, folders);
        if (!g) return topicObj;
        var sc = topicObj.publishScope;
        if (!sc || !sc.mode || sc.mode === 'all') {
            topicObj.grade = g;
            topicObj.publishScope = { mode: 'grades', grades: [g], classIds: [], classNames: [] };
        } else if (!topicObj.grade) {
            topicObj.grade = g;
        }
        return topicObj;
    }

    function buildPubIndexPayload(topics, folders) {
        var pubTopics = (Array.isArray(topics) ? topics : []).filter(function (t) { return t && t.id && t.isPublished; });
        var byF = {}, needF = {};
        (Array.isArray(folders) ? folders : []).forEach(function (f) { if (f && f.id) byF[f.id] = f; });
        pubTopics.forEach(function (t) {
            var fid = t.folderId, g = 0;
            while (fid && byF[fid] && !needF[fid] && g++ < 25) {
                needF[fid] = byF[fid];
                fid = byF[fid].parentId;
            }
        });
        (Array.isArray(folders) ? folders : []).forEach(function (f) {
            if (f && f.id && String(f.parentId || '').toLowerCase() === '__subjmeta') needF[f.id] = f;
        });
        return {
            version: 'PUB_INDEX_V1',
            updatedAt: Date.now(),
            topics: pubTopics.map(function (t) {
                return {
                    id: String(t.id),
                    title: String(t.title || ''),
                    subtitle: String(t.subtitle || ''),
                    subject: String(t.subject || ''),
                    grade: String(t.grade || ''),
                    timeLimit: Number(t.timeLimit || 50),
                    folderId: t.folderId || null,
                    isPublished: true,
                    publishScope: (normalizeTopicGradeScope(t, folders) && t.publishScope) ? t.publishScope : { mode: 'grades', grades: [inferGradeFromFolderPath(t, folders) || 'Lớp 12'], classIds: [], classNames: [] },
                    isMinMapDeck: !!t.isMinMapDeck,
                    minMapRole: (t.isMinMapDeck && t.minMapRole === 'both') ? 'hs' : (t.minMapRole || ''),
                    hsCount: (Array.isArray(t.hsSlideKeys) && t.hsSlideKeys.length > 0) ? t.hsSlideKeys.length : Number(t.hsCount || 0),
                    hsSlideKeys: (t.isMinMapDeck && (t.minMapRole === 'hs' || t.minMapRole === 'both')) ? [] : undefined,
                    questions: (t.isMinMapDeck && (t.minMapRole === 'hs' || t.minMapRole === 'both')) ? [] : undefined,
                    allowStudentPdf: !!t.allowStudentPdf,
                    studentPdfKey: t.studentPdfKey ? String(t.studentPdfKey) : '',
                    studentPdfName: t.studentPdfName ? String(t.studentPdfName) : '',
                    studentPdfUrl: t.studentPdfUrl ? String(t.studentPdfUrl) : '',
                    hsPdfKey: t.hsPdfKey ? String(t.hsPdfKey) : '',
                    hsPdfUrl: t.hsPdfUrl ? String(t.hsPdfUrl) : '',
                    videoLectures: Array.isArray(t.videoLectures) ? t.videoLectures : [],
                    updatedAt: Number(t.updatedAt || Date.now()),
                    order: typeof t.order === 'number' ? t.order : undefined
                };
            }),
            folders: Object.keys(needF).map(function (k) { return needF[k]; })
        };
    }

    var LS_MM_UPLOADED_IMGS = 'LTD_MM_UPLOADED_IMGS_V1';
    function normalizeDeckName(name) {
        return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }
    function quickImgSig(url) {
        var s = String(url || '');
        if (!s) return '';
        var h1 = 2166136261 >>> 0;
        var h2 = 33554467 >>> 0;
        for (var i = 0; i < s.length; i++) {
            var c = s.charCodeAt(i);
            h1 ^= c;
            h1 = Math.imul(h1, 16777619) >>> 0;
            h2 ^= (c + (i & 255));
            h2 = Math.imul(h2, 16777619) >>> 0;
        }
        return s.length + ':' + h1.toString(16) + '_' + h2.toString(16);
    }
    function readUploadedImgCache() {
        try {
            var raw = localStorage.getItem(LS_MM_UPLOADED_IMGS);
            var obj = raw ? JSON.parse(raw) : {};
            return (obj && typeof obj === 'object') ? obj : {};
        } catch (e) { return {}; }
    }
    function writeUploadedImgCache(map) {
        try { localStorage.setItem(LS_MM_UPLOADED_IMGS, JSON.stringify(map || {})); } catch (e) {}
    }

    // [MT-96c] Hợp nhất tải ảnh MinMap qua lõi loadImageFromDrive dùng chung (vẫn hỗ trợ dự phòng Vùng 2 GAS cũ)
    function fetchMinMapImageWithRetry(imageId, deckId, retriesLeft) {
        var meta = deckId ? { deckId: String(deckId) } : undefined;
        return loadImageFromDrive(imageId, meta).then(function (ir) {
            var imgUrl = (ir && ir.data && ir.data.dataUrl) || (ir && ir.dataUrl) || '';
            if (ir && ir.ok && imgUrl) return { ok: true, dataUrl: imgUrl };
            if (deckId) {
                return getFromPrimaryGas('getMinMapDeckImageFromDrive', { deckId: String(deckId), imageId: String(imageId) }).then(function (ir2) {
                    var imgUrl2 = (ir2 && ir2.data && ir2.data.dataUrl) || (ir2 && ir2.dataUrl) || '';
                    if (ir2 && ir2.ok && imgUrl2) return { ok: true, dataUrl: imgUrl2 };
                    return { ok: false };
                });
            }
            return { ok: false };
        }).catch(function () {
            return { ok: false };
        }).then(function (res) {
            if (res && res.ok) return res;
            if ((retriesLeft || 0) > 0) {
                return sleepMs(250).then(function () {
                    return fetchMinMapImageWithRetry(imageId, deckId, retriesLeft - 1);
                });
            }
            return { ok: false };
        });
    }

    function migrateDriveTo3Zones() {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        return postToPrimaryGas({ action: 'migrateDriveTo3Zones' }, 1);
    }

    function pushMinMapDraftsToDrive(decksMeta, getSlideDataUrlFn, onProgress, opts) {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var meta = Array.isArray(decksMeta) ? { activeId: (decksMeta[0] && decksMeta[0].id) || '', decks: decksMeta } : (decksMeta && typeof decksMeta === 'object' ? decksMeta : { activeId: '', decks: [] });
        var decks = Array.isArray(meta.decks) ? meta.decks : [];
        var uploadedCache = readUploadedImgCache();
        var okImgs = 0;
        var skippedImgs = 0;
        var IMG_BATCH = 4;
        var confirmConflictFn = (opts && typeof opts.confirmConflict === 'function') ? opts.confirmConflict : null;

        // [MT-123] Đọc danh sách bài trên Drive TRƯỚC khi gọi resolveMinMapDeckTarget (0 request phát sinh)
        var remoteById = {};
        var remoteDeckImgs = {};
        var preListChain = getFromPrimaryGas('listMinMapDecksFromDrive').then(function (lRes) {
            if (lRes && lRes.ok && Array.isArray(lRes.decks)) {
                lRes.decks.forEach(function (rd) {
                    if (!rd || !rd.id) return;
                    var rid = String(rd.id);
                    remoteById[rid] = rd;
                    var map = {};
                    if (Array.isArray(rd.imageIds)) {
                        rd.imageIds.forEach(function (id) { if (id) map[String(id)] = true; });
                    }
                    remoteDeckImgs[rid] = { exists: true, imgs: map, hasImgList: Array.isArray(rd.imageIds) };
                });
            }
        }).catch(function () {});

        // [MT-123] Khóa chống ghi đè lệch tên hoặc lệch số lượng ảnh/slide (Kiểu 1)
        var resolvedIdMap = {};
        var resolvedDecks = [];
        var isCancelled = false;
        var guardChain = preListChain.then(function () {
            var cChain = Promise.resolve();
            decks.forEach(function (dk) {
                if (!dk || !dk.id) return;
                var hasSlides = Array.isArray(dk.slides) && dk.slides.length > 0;
                var hasHsSlides = Array.isArray(dk.hsSlides) && dk.hsSlides.length > 0;
                var hasMd = !!String(dk.minMapMarkdown || '').trim();
                if (!hasSlides && !hasHsSlides && !hasMd) return;
                var origId = String(dk.id);
                var dName = String(dk.name || 'Bài giảng').trim() || 'Bài giảng';
                var dGrade = String(dk.grade || '');
                var rd = remoteById[origId];
                if (!rd) return;
                var remoteName = String(rd.name || '').trim();
                var localGv = Array.isArray(dk.slides) ? dk.slides.length : 0;
                var localHs = Array.isArray(dk.hsSlides) ? dk.hsSlides.length : 0;
                var localTotal = localGv + localHs;
                var driveGv = Number(rd.slideCount != null ? rd.slideCount : 0);
                var driveHs = Number(rd.hsSlideCount != null ? rd.hsSlideCount : 0);
                var hasImgList = Array.isArray(rd.imageIds);
                var driveImgCount = hasImgList ? rd.imageIds.length : (driveGv + driveHs);
                var nameDiff = normalizeDeckName(dName) !== normalizeDeckName(remoteName);
                var countDiff = (localGv !== driveGv) || (localHs !== driveHs) || (hasImgList && localTotal !== driveImgCount);
                if (!nameDiff && !countDiff) return;
                cChain = cChain.then(function () {
                    if (isCancelled) return;
                    var info = {
                        deckId: origId,
                        localName: dName,
                        remoteName: remoteName || '(Không tên)',
                        localGv: localGv,
                        localHs: localHs,
                        localTotal: localTotal,
                        driveGv: driveGv,
                        driveHs: driveHs,
                        driveImgCount: driveImgCount,
                        hasImgList: hasImgList,
                        nameDiff: nameDiff,
                        countDiff: countDiff
                    };
                    var askPromise;
                    if (confirmConflictFn) {
                        askPromise = Promise.resolve(confirmConflictFn(info));
                    } else if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                        var msg = 'Phát hiện khác biệt với bài giảng đang có trên Drive:\n'
                            + '- Trên Drive: ' + info.remoteName + ' (' + driveGv + ' GV · ' + driveHs + ' HS · ' + driveImgCount + ' ảnh)\n'
                            + '- Đang đẩy lên: ' + info.localName + ' (' + localGv + ' GV · ' + localHs + ' HS · ' + localTotal + ' ảnh)\n\n'
                            + 'OK = Tạo thành bài mới (giữ nguyên bài cũ)\nCancel = Hủy đẩy lên Drive';
                        askPromise = Promise.resolve(window.confirm(msg) ? 'new' : 'cancel');
                    } else {
                        askPromise = Promise.resolve('cancel');
                    }
                    return askPromise.then(function (choice) {
                        if (choice === 'new') {
                            var newId = 'deck_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
                            resolvedIdMap[origId] = newId;
                            resolvedDecks.push({
                                oldId: origId,
                                newId: newId,
                                name: dName,
                                grade: dGrade,
                                folderId: '',
                                folderName: ''
                            });
                        } else if (choice === 'overwrite') {
                            resolvedIdMap[origId] = origId;
                        } else {
                            isCancelled = true;
                        }
                    });
                });
            });
            return cChain;
        });

        // [MT-61] Khóa định danh thư mục (deckId + tên bài) trước khi đẩy ảnh để tránh trộn bài & chặn trùng thư mục
        var resolveChain = guardChain.then(function () {
            if (isCancelled) return;
            var rChain = Promise.resolve();
            decks.forEach(function (dk) {
                if (!dk || !dk.id) return;
                var hasSlides = Array.isArray(dk.slides) && dk.slides.length > 0;
                var hasHsSlides = Array.isArray(dk.hsSlides) && dk.hsSlides.length > 0;
                var hasMd = !!String(dk.minMapMarkdown || '').trim();
                if (!hasSlides && !hasHsSlides && !hasMd) return;
                var origId = String(dk.id);
                var reqId = resolvedIdMap[origId] || origId;
                var dName = String(dk.name || 'Bài giảng').trim() || 'Bài giảng';
                var dGrade = String(dk.grade || '');
                rChain = rChain.then(function () {
                    return postToPrimaryGas({
                        action: 'resolveMinMapDeckTarget',
                        deckId: reqId,
                        deckName: dName,
                        grade: dGrade
                    }, 1).then(function (rRes) {
                        var finalId = (rRes && rRes.ok && rRes.resolvedDeckId) ? String(rRes.resolvedDeckId) : reqId;
                        resolvedIdMap[origId] = finalId;
                        if (finalId !== origId) {
                            var existingRec = null;
                            for (var ri = 0; ri < resolvedDecks.length; ri++) {
                                if (resolvedDecks[ri].oldId === origId) { existingRec = resolvedDecks[ri]; break; }
                            }
                            if (existingRec) {
                                existingRec.newId = finalId;
                                existingRec.grade = (rRes && rRes.grade) || existingRec.grade || dGrade;
                                existingRec.folderId = (rRes && rRes.folderId) || existingRec.folderId || '';
                                existingRec.folderName = (rRes && rRes.folderName) || existingRec.folderName || '';
                            } else {
                                resolvedDecks.push({
                                    oldId: origId,
                                    newId: finalId,
                                    name: dName,
                                    grade: (rRes && rRes.grade) || dGrade,
                                    folderId: (rRes && rRes.folderId) || '',
                                    folderName: (rRes && rRes.folderName) || ''
                                });
                            }
                        }
                    }).catch(function () {
                        resolvedIdMap[origId] = reqId;
                    });
                });
            });
            return rChain;
        });

        // [MT-54B-Fix6] Dùng lại danh sách ảnh thực tế trên Drive trước khi bỏ qua ảnh cũ
        var allSlides = [];
        var verifyChain = resolveChain.then(function () {
            if (isCancelled) return;
            decks.forEach(function (dk) {
                if (!dk || !dk.id) return;
                var origId = String(dk.id);
                var dId = resolvedIdMap[origId] || origId;
                var dName = String(dk.name || 'Bài giảng').trim() || 'Bài giảng';
                var dGrade = String(dk.grade || '');
                (Array.isArray(dk.slides) ? dk.slides : []).forEach(function (s) { if (s && s.id) allSlides.push({ id: s.id, deckId: dId, deckName: dName, grade: dGrade }); });
                (Array.isArray(dk.hsSlides) ? dk.hsSlides : []).forEach(function (s) { if (s && s.id) allSlides.push({ id: s.id, deckId: dId, deckName: dName, grade: dGrade }); });
            });
            // Xóa cache dấu vân tay cho các deck đã bị xóa khỏi Drive
            decks.forEach(function (dk) {
                if (!dk || !dk.id) return;
                var dId = resolvedIdMap[String(dk.id)] || String(dk.id);
                if (!remoteDeckImgs[dId]) {
                    Object.keys(uploadedCache).forEach(function (ck) {
                        if (ck.indexOf(dId + ':') === 0) delete uploadedCache[ck];
                    });
                }
            });
        });

        var doneImgs = 0;
        var imgChain = verifyChain.then(function () {
            if (isCancelled) return;
            // [MT-96c] Đẩy ảnh dự phòng Vùng 2 theo gói 6 ảnh/lần qua saveImageBatchToDrive (tự lùi về saveMinMapImageToDrive nếu GAS cũ)
            var totalImgs = allSlides.length;
            var BATCH_UPLOAD = 6;
            var batchChain = Promise.resolve();
            for (var i = 0; i < totalImgs; i += BATCH_UPLOAD) {
                (function (slice) {
                    batchChain = batchChain.then(function () {
                        return Promise.all(slice.map(function (sl) {
                            return Promise.resolve(typeof getSlideDataUrlFn === 'function' ? getSlideDataUrlFn(sl.id) : '').then(function (url) {
                                if (!url || String(url).indexOf('data:image/') !== 0) return null;
                                var cacheKey = sl.deckId + ':' + sl.id;
                                var sig = quickImgSig(url);
                                var rDeck = remoteDeckImgs[sl.deckId];
                                var existsOnDrive = !!(rDeck && rDeck.exists && (!rDeck.hasImgList || rDeck.imgs[String(sl.id)]));
                                if (sig && uploadedCache[cacheKey] === sig && existsOnDrive) {
                                    skippedImgs++;
                                    return null;
                                }
                                return {
                                    deckId: sl.deckId,
                                    deckName: sl.deckName,
                                    grade: sl.grade || '',
                                    imageId: sl.id,
                                    dataUrl: url,
                                    _cacheKey: cacheKey,
                                    _sig: sig
                                };
                            });
                        })).then(function (prepared) {
                            var toUpload = prepared.filter(Boolean);
                            if (!toUpload.length) return;
                            var sigById = {};
                            var payloadItems = toUpload.map(function (it) {
                                sigById[it.imageId] = { cacheKey: it._cacheKey, sig: it._sig };
                                return {
                                    deckId: it.deckId,
                                    deckName: it.deckName,
                                    grade: it.grade,
                                    imageId: it.imageId,
                                    dataUrl: it.dataUrl
                                };
                            });
                            return saveImageBatchToDrive(payloadItems).then(function (bRes) {
                                var rList = (bRes && Array.isArray(bRes.results)) ? bRes.results : [];
                                rList.forEach(function (r) {
                                    if (r && r.ok && (r.folderId || r.fileId || r.ok === true)) {
                                        okImgs++;
                                        var metaSig = sigById[r.imageId];
                                        if (metaSig) uploadedCache[metaSig.cacheKey] = metaSig.sig;
                                    }
                                });
                            });
                        }).then(function () {
                            doneImgs += slice.length;
                            if (typeof onProgress === 'function') {
                                try { onProgress({ phase: 'images', done: doneImgs, total: totalImgs, skipped: skippedImgs }); } catch (e) {}
                            }
                        });
                    });
                })(allSlides.slice(i, i + BATCH_UPLOAD));
            }
            return batchChain;
        });

        return imgChain.then(function () {
            if (isCancelled) {
                return { ok: false, cancelled: true, error: 'Đã hủy đẩy lên Drive để bảo vệ bài giảng cũ.' };
            }
            var totalImgs = allSlides.length;
            writeUploadedImgCache(uploadedCache);
            var saveJobs = Promise.resolve();
            var pushedCount = 0;
            var fallbackDecks = [];
            decks.forEach(function (dk) {
                if (!dk || !dk.id) return;
                var hasSlides = Array.isArray(dk.slides) && dk.slides.length > 0;
                var hasHsSlides = Array.isArray(dk.hsSlides) && dk.hsSlides.length > 0;
                var hasMd = !!String(dk.minMapMarkdown || '').trim();
                if (!hasSlides && !hasHsSlides && !hasMd) return; // [MT-54B-Fix3] Bỏ qua bộ MinMap rỗng
                var origId = String(dk.id);
                var targetId = resolvedIdMap[origId] || origId;
                var deckPayload = {
                    id: targetId,
                    name: String(dk.name || 'Bài giảng').trim() || 'Bài giảng',
                    grade: String(dk.grade || ''),
                    minMapMarkdown: String(dk.minMapMarkdown || ''),
                    slides: Array.isArray(dk.slides) ? dk.slides : [],
                    hsSlides: Array.isArray(dk.hsSlides) ? dk.hsSlides : [],
                    updatedAt: Date.now()
                };
                saveJobs = saveJobs.then(function () {
                    return postToPrimaryGas({ action: 'saveMinMapDeckToDrive', deck: deckPayload }, 1).then(function (res) {
                        if (res && res.ok && (res.folderId || res.fileId)) {
                            pushedCount++;
                            if (res.resolvedDeckId && String(res.resolvedDeckId) !== origId && !resolvedDecks.some(function (x) { return x.oldId === origId; })) {
                                resolvedDecks.push({ oldId: origId, newId: String(res.resolvedDeckId), name: deckPayload.name, grade: deckPayload.grade, folderId: res.folderId || '', folderName: res.folderName || '' });
                            }
                        } else {
                            fallbackDecks.push(deckPayload);
                        }
                    });
                });
            });
            return saveJobs.then(function () {
                if (!fallbackDecks.length) {
                    return { ok: true, deckCount: pushedCount, imageCount: okImgs, skippedImages: skippedImgs, totalSlides: totalImgs, resolvedDecks: resolvedDecks };
                }
                // Compatibility fallback for GAS v18
                return getFromPrimaryGas('getBankData', { keyName: 'MINMAP_DRAFTS_INDEX' }).catch(function () { return null; }).then(function (remoteRes) {
                    var remoteDecks = (remoteRes && remoteRes.ok && remoteRes.data && Array.isArray(remoteRes.data.decks)) ? remoteRes.data.decks.slice() : [];
                    var byNormName = {};
                    remoteDecks.forEach(function (rd, idx) { if (rd && rd.name) byNormName[normalizeDeckName(rd.name)] = idx; });
                    var CHUNK = 10;
                    var fbJobs = Promise.resolve();
                    var lastTargetId = String(meta.activeId || '');
                    fallbackDecks.forEach(function (dk) {
                        var norm = normalizeDeckName(dk.name);
                        var existIdx = (norm && byNormName.hasOwnProperty(norm)) ? byNormName[norm] : -1;
                        var targetId = existIdx >= 0 ? String(remoteDecks[existIdx].id || dk.id) : String(dk.id);
                        lastTargetId = targetId;
                        var gv = dk.slides, hs = dk.hsSlides;
                        var parts = Math.max(1, Math.ceil(Math.max(gv.length, hs.length) / CHUNK));
                        var entry = { id: targetId, name: dk.name, minMapMarkdown: dk.minMapMarkdown, parts: parts, slideCount: gv.length, hsSlideCount: hs.length, updatedAt: Date.now() };
                        if (existIdx >= 0) remoteDecks[existIdx] = entry;
                        else { byNormName[norm] = remoteDecks.length; remoteDecks.push(entry); }
                        pushedCount++;
                        for (var p = 0; p < parts; p++) {
                            (function (deckId, partIdx, gvSlice, hsSlice) {
                                fbJobs = fbJobs.then(function () {
                                    return postToPrimaryGas({ action: 'saveBankData', keyName: 'MINMAP_DECK_' + deckId + '_P' + partIdx, title: 'MinMap Draft ' + deckId + ' P' + partIdx, data: { slides: gvSlice, hsSlides: hsSlice } }, 1);
                                });
                            })(targetId, p, gv.slice(p * CHUNK, (p + 1) * CHUNK), hs.slice(p * CHUNK, (p + 1) * CHUNK));
                        }
                    });
                    return fbJobs.then(function () {
                        return postToPrimaryGas({ action: 'saveBankData', keyName: 'MINMAP_DRAFTS_INDEX', title: 'MinMap Drafts Index', data: { activeId: lastTargetId, decks: remoteDecks, updatedAt: Date.now() } }, 1);
                    }).then(function () {
                        return { ok: true, deckCount: pushedCount, imageCount: okImgs, skippedImages: skippedImgs, totalSlides: totalImgs };
                    });
                });
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function listMinMapDraftsFromDrive() {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var sortByUpdatedDesc = function (arr) {
            return (Array.isArray(arr) ? arr.slice() : []).sort(function (a, b) {
                return Number((b && (b.updatedAt || b.createdAt)) || 0) - Number((a && (a.updatedAt || a.createdAt)) || 0);
            });
        };
        return getFromPrimaryGas('listMinMapDecksFromDrive').then(function (res) {
            if (res && res.ok && Array.isArray(res.decks)) {
                return { ok: true, activeId: '', decks: sortByUpdatedDesc(res.decks), updatedAt: res.updatedAt || Date.now() };
            }
            return getFromPrimaryGas('getBankData', { keyName: 'MINMAP_DRAFTS_INDEX' }).then(function (idxRes) {
                if (!idxRes || !idxRes.ok || !idxRes.data || !Array.isArray(idxRes.data.decks)) {
                    return { ok: false, error: (idxRes && idxRes.error) || 'Chưa có bộ Bài giảng MinMap nào trên Drive.' };
                }
                return {
                    ok: true,
                    activeId: String(idxRes.data.activeId || ''),
                    decks: sortByUpdatedDesc(idxRes.data.decks.map(function (d) { return Object.assign({}, d, { source: 'legacy' }); })),
                    updatedAt: idxRes.data.updatedAt || 0
                };
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function deleteMinMapDraftsFromDrive(selectedIds) {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var list = Array.isArray(selectedIds) ? selectedIds.filter(Boolean) : (selectedIds ? [selectedIds] : []);
        if (!list.length) return Promise.resolve({ ok: false, error: 'Chưa chọn bài giảng nào để xóa.' });
        return postToPrimaryGas({ action: 'deleteMinMapDeckFromDrive', deckIds: list }, 1).then(function (delRes) {
            if (delRes && delRes.ok) {
                var uc = readUploadedImgCache();
                list.forEach(function (did) {
                    var prefix = String(did) + ':';
                    Object.keys(uc).forEach(function (ck) { if (ck.indexOf(prefix) === 0) delete uc[ck]; });
                });
                writeUploadedImgCache(uc);
                return listMinMapDraftsFromDrive().then(function (listRes) {
                    return {
                        ok: true,
                        deletedCount: Number(delRes.deletedCount || list.length),
                        trashedFolders: delRes.trashedFolders || [],
                        remainingDecks: (listRes && listRes.ok && Array.isArray(listRes.decks)) ? listRes.decks : []
                    };
                });
            }
            // Fallback for older GAS v18
            var selMap = {};
            var selNorm = {};
            list.forEach(function (v) { var s = String(v || '').trim(); if (s) { selMap[s] = true; selNorm[normalizeDeckName(s)] = true; } });
            return getFromPrimaryGas('getBankData', { keyName: 'MINMAP_DRAFTS_INDEX' }).then(function (idxRes) {
                if (!idxRes || !idxRes.ok || !idxRes.data || !Array.isArray(idxRes.data.decks)) {
                    return { ok: false, error: (delRes && delRes.error) || 'Không xóa được bài giảng trên Drive.' };
                }
                var idxData = idxRes.data;
                var removedCount = 0;
                var remainingDecks = [];
                idxData.decks.forEach(function (dk) {
                    if (!dk) return;
                    if ((dk.id && selMap[String(dk.id)]) || (dk.name && selNorm[normalizeDeckName(dk.name)])) removedCount++;
                    else remainingDecks.push(dk);
                });
                var curActive = String(idxData.activeId || '');
                var nextActive = remainingDecks.some(function (d) { return d && String(d.id) === curActive; }) ? curActive : (remainingDecks[0] ? String(remainingDecks[0].id) : '');
                return postToPrimaryGas({
                    action: 'saveBankData',
                    keyName: 'MINMAP_DRAFTS_INDEX',
                    title: 'MinMap Drafts Index',
                    data: { activeId: nextActive, decks: remainingDecks, updatedAt: Date.now() }
                }, 1).then(function (sv) {
                    if (!sv || !sv.ok) return { ok: false, error: (sv && sv.error) || 'Lỗi cập nhật mục lục Drive.' };
                    return { ok: true, deletedCount: removedCount, remainingDecks: remainingDecks };
                });
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    function pullMinMapDraftsFromDrive(putSlideDataUrlFn, onProgress, selectedIds) {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        return listMinMapDraftsFromDrive().then(function (idxRes) {
            if (!idxRes || !idxRes.ok || !Array.isArray(idxRes.decks) || !idxRes.decks.length) {
                return { ok: false, error: (idxRes && idxRes.error) || 'Chưa có bộ Bài giảng MinMap nào trên Drive.' };
            }
            var selMap = null;
            if (Array.isArray(selectedIds)) {
                selMap = {};
                selectedIds.forEach(function (sid) { selMap[String(sid)] = true; });
            }
            var targetMetas = selMap
                ? idxRes.decks.filter(function (dk) { return dk && dk.id && selMap[String(dk.id)]; })
                : idxRes.decks;
            if (!targetMetas.length) {
                return { ok: false, error: 'Chưa chọn bài giảng nào để kéo từ Drive.' };
            }
            var outDecks = [];
            var deckChain = Promise.resolve();

            targetMetas.forEach(function (dkMeta) {
                if (!dkMeta || !dkMeta.id) return;
                if (dkMeta.source === 'folder') {
                    deckChain = deckChain.then(function () {
                        return getFromPrimaryGas('pullMinMapDeckFromDrive', { deckId: String(dkMeta.id) }).then(function (dRes) {
                            if (dRes && dRes.ok && dRes.deck) {
                                dRes.deck._deckFolderId = dkMeta.id;
                                outDecks.push(dRes.deck);
                            }
                        });
                    });
                } else {
                    var parts = Math.max(1, Number(dkMeta.parts || 1));
                    var deckObj = {
                        id: String(dkMeta.id),
                        name: String(dkMeta.name || 'Bài giảng'),
                        minMapMarkdown: String(dkMeta.minMapMarkdown || ''),
                        slides: [],
                        hsSlides: []
                    };
                    for (var p = 0; p < parts; p++) {
                        (function (dObj, partIdx) {
                            deckChain = deckChain.then(function () {
                                return getFromPrimaryGas('getBankData', { keyName: 'MINMAP_DECK_' + dObj.id + '_P' + partIdx }).then(function (pRes) {
                                    if (pRes && pRes.ok && pRes.data) {
                                        if (Array.isArray(pRes.data.slides)) dObj.slides = dObj.slides.concat(pRes.data.slides);
                                        if (Array.isArray(pRes.data.hsSlides)) dObj.hsSlides = dObj.hsSlides.concat(pRes.data.hsSlides);
                                    }
                                });
                            });
                        })(deckObj, p);
                    }
                    deckChain = deckChain.then(function () { outDecks.push(deckObj); });
                }
            });

            return deckChain.then(function () {
                var allItems = [];
                outDecks.forEach(function (dk) {
                    var dId = dk._deckFolderId ? String(dk.id) : '';
                    (Array.isArray(dk.slides) ? dk.slides : []).forEach(function (s) { if (s && s.id) allItems.push({ id: s.id, deckId: dId }); });
                    (Array.isArray(dk.hsSlides) ? dk.hsSlides : []).forEach(function (s) { if (s && s.id) allItems.push({ id: s.id, deckId: dId }); });
                    delete dk._deckFolderId;
                });
                var total = allItems.length;
                var done = 0;
                var loadedImgs = 0;
                var imgChain = Promise.resolve();
                var IMG_BATCH = 3;

                for (var i = 0; i < total; i += IMG_BATCH) {
                    (function (slice, isFirst) {
                        imgChain = imgChain.then(function () {
                            return (isFirst ? Promise.resolve() : sleepMs(120)).then(function () {
                                return Promise.all(slice.map(function (item) {
                                    return fetchMinMapImageWithRetry(item.id, item.deckId, 2).then(function (ir) {
                                        if (ir && ir.ok && ir.dataUrl && typeof putSlideDataUrlFn === 'function') {
                                            loadedImgs++;
                                            return Promise.resolve(putSlideDataUrlFn(item.id, ir.dataUrl));
                                        }
                                    }).catch(function () {});
                                })).then(function () {
                                    done += slice.length;
                                    if (typeof onProgress === 'function') {
                                        try { onProgress({ phase: 'images', done: done, total: total }); } catch (e) {}
                                    }
                                });
                            });
                        });
                    })(allItems.slice(i, i + IMG_BATCH), i === 0);
                }

                return imgChain.then(function () {
                    return {
                        ok: true,
                        data: { activeId: idxRes.activeId || (outDecks[0] && outDecks[0].id) || '', decks: outDecks },
                        deckCount: outDecks.length,
                        imageCount: loadedImgs,
                        totalImages: total
                    };
                });
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) || String(err) };
        });
    }

    // [MT-93c1] Loai bo cac ID dang xuat ban khoi danh sach deletedIds de khong bi xoa nham khoi PUB_INDEX.json
    function sanitizeDeletedIdsForPublished(deletedIds, activePubTopics, explicitKeepId) {
        var keepSet = {};
        (Array.isArray(activePubTopics) ? activePubTopics : []).forEach(function (t) {
            if (t && t.id && t.isPublished) keepSet[String(t.id)] = true;
        });
        if (explicitKeepId) keepSet[String(explicitKeepId)] = true;
        return (Array.isArray(deletedIds) ? deletedIds : []).filter(function (id) {
            return id && !keepSet[String(id)];
        });
    }

    function mergeRemoteTopicsProtect(localTopics, remoteTopics, deletedIds) {
        var delSet = {};
        (Array.isArray(deletedIds) ? deletedIds : []).forEach(function (id) { if (id) delSet[String(id)] = true; });
        var map = {}, out = [];
        (Array.isArray(localTopics) ? localTopics : []).forEach(function (lt) {
            if (!lt || !lt.id) return;
            var tid = String(lt.id);
            if (delSet[tid] || map[tid]) return;
            map[tid] = true;
            out.push(lt);
        });
        (Array.isArray(remoteTopics) ? remoteTopics : []).forEach(function (rt) {
            if (!rt || !rt.id) return;
            var tid = String(rt.id);
            if (delSet[tid] || map[tid]) return;
            map[tid] = true;
            out.push(rt);
        });
        return out;
    }

    function mergeFoldersProtectRemote(localFolders, remoteFolders) {
        var delF = getGlobalVarSafe('deletedFolderIds', []);
        var delSet = {};
        (Array.isArray(delF) ? delF : []).forEach(function (id) { if (id) delSet[String(id)] = true; });
        var map = {}, out = [];
        (Array.isArray(remoteFolders) ? remoteFolders : []).forEach(function (rf) {
            if (!rf || !rf.id || delSet[String(rf.id)]) return;
            map[String(rf.id)] = rf;
            out.push(rf);
        });
        (Array.isArray(localFolders) ? localFolders : []).forEach(function (lf) {
            if (!lf || !lf.id || delSet[String(lf.id)]) return;
            if (Object.prototype.hasOwnProperty.call(map, String(lf.id))) {
                var idx = out.findIndex(function (x) { return x && String(x.id) === String(lf.id); });
                if (idx >= 0) out[idx] = lf;
            } else {
                map[String(lf.id)] = lf;
                out.push(lf);
            }
        });
        return out;
    }

    function deleteTopicsFromDrive(deletedItems) {
        var list = Array.isArray(deletedItems) ? deletedItems : (deletedItems ? [deletedItems] : []);
        var normalized = [];
        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (!item) continue;
            if (typeof item === 'string') {
                if (item.trim()) normalized.push({ id: item.trim(), driveFolderId: '' });
            } else if (item.id) {
                normalized.push({ id: String(item.id).trim(), driveFolderId: String(item.driveFolderId || '').trim() });
            }
        }
        if (!normalized.length) return Promise.resolve({ ok: true, skipped: true, trashedCount: 0 });
        return postToPrimaryGas({
            action: 'deleteTopicsFromDrive',
            topics: normalized
        }, 1);
    }

    function syncAfterDelete(deletedItems) {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var topics = getGlobalVarSafe('savedTopics', []);
        var folders = getGlobalVarSafe('libraryFolders', []);
        if ((!folders || !folders.length) && typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getFolders === 'function') {
            folders = window.LTDLibBridge.getFolders();
        }
        var deletedIds = getGlobalVarSafe('deletedTopicIds', []);
        if (!Array.isArray(topics)) topics = [];
        if (!Array.isArray(folders)) folders = [];
        return Promise.all([
            loadLibIndexFromDrive({ forceDrive: true }).catch(function () { return null; }),
            loadPubIndexFromDrive(true, true).catch(function () { return null; })
        ]).then(function (pairRes) {
            var remoteRes = pairRes[0];
            var pubRemoteRes = pairRes[1];
            var libReadOk = isValidRemoteIndexRes(remoteRes);
            var pubReadOk = isValidRemoteIndexRes(pubRemoteRes);
            var rData = libReadOk ? remoteRes.data : {};
            var rFolders = Array.isArray(rData.folders) ? rData.folders : [];
            var rTopics = libReadOk ? rData.topics : [];
            var rpTopics = pubReadOk ? pubRemoteRes.data.topics : [];
            var rpFolders = (pubReadOk && Array.isArray(pubRemoteRes.data.folders)) ? pubRemoteRes.data.folders : [];
            var safeFolders = mergeFoldersProtectRemote(folders, rFolders);
            if (libReadOk && safeFolders.length > folders.length) {
                setGlobalVarSafe('libraryFolders', safeFolders);
                try { if (typeof localStorage !== 'undefined') localStorage.setItem('matrix_library_folders_v1', JSON.stringify(safeFolders)); } catch (e) {}
            }
            var mergedDelIds = libReadOk ? mergeDeletedLists(deletedIds, rData.deletedTopicIds, []) : stripIdsFromDeleted(deletedIds, []);
            var safeLibTopics = libReadOk ? filterDriveBackedTopics(mergeRemoteTopicsProtect(topics, rTopics, mergedDelIds), rTopics, null) : [];
            var safePubTopics = pubReadOk ? mergeRemoteTopicsProtect(topics.filter(function (t) { return t && t.isPublished; }), rpTopics, mergedDelIds) : [];
            var safePubFolders = mergeFoldersProtectRemote(safeFolders, rpFolders);
            var libPayload = libReadOk ? buildLightLibIndex(safeLibTopics, safeFolders, mergedDelIds) : null;
            var pubPayload = pubReadOk ? buildPubIndexPayload(safePubTopics, safePubFolders) : null;
            (Array.isArray(deletedItems) ? deletedItems : [deletedItems]).forEach(function (it) {
                var did = typeof it === 'string' ? it : (it && it.id ? it.id : '');
                if (did) { deletePubTopicFromFbPool(did); clearPubCacheAllGas(did); }
            });
            var pLibSave = libReadOk
                ? saveLibIndexToDrive(libPayload).then(function (res) { if (res && res.ok) syncLocalDeletedIds(mergedDelIds); return res; })
                : Promise.resolve({ ok: false, error: (remoteRes && remoteRes.error) || 'Không đọc được LIB_INDEX_V2 trên Drive — đã hủy ghi đè.' });
            var pPubSave = pubReadOk
                ? savePubIndexToDrive(pubPayload)
                : Promise.resolve({ ok: false, error: (pubRemoteRes && pubRemoteRes.error) || 'Không đọc được PUB_INDEX.json trên Drive — đã hủy ghi đè.' });
            return Promise.all([
                pLibSave,
                pPubSave,
                deleteTopicsFromDrive(deletedItems)
            ]).then(function (results) {
                var rLib = results[0] || {};
                var rPub = results[1] || {};
                var rDel = results[2] || { ok: true };
                return {
                    ok: !!(rLib.ok && rPub.ok && rDel.ok),
                    libOk: !!rLib.ok,
                    pubOk: !!rPub.ok,
                    driveDeleteOk: !!rDel.ok,
                    trashedCount: Number(rDel.trashedCount || 0),
                    error: (!rPub.ok && rPub.error) || (!rLib.ok && rLib.error) || (!rDel.ok && rDel.error) || ''
                };
            });
        });
    }

    var _pubSyncChain = Promise.resolve();
    function publishTopicToDrive(topicObj) {
        if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
        var targetId = (topicObj && topicObj.id) ? String(topicObj.id) : '';
        if (targetId) {
            enqueueTopicSync(targetId);
        }
        var snapshotTopic = topicObj ? Object.assign({}, topicObj) : null;
        var runOne = function () {
            var topics = getGlobalVarSafe('savedTopics', []);
            var folders = getGlobalVarSafe('libraryFolders', []);
            if ((!folders || !folders.length) && typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getFolders === 'function') {
                folders = window.LTDLibBridge.getFolders();
            }
            return Promise.all([
                loadLibIndexFromDrive({ forceDrive: true }).catch(function () { return null; }),
                loadPubIndexFromDrive(true, true).catch(function () { return null; })
            ]).then(function (pairRes) {
                var remoteRes = pairRes[0];
                var pubRemoteRes = pairRes[1];
                var libReadOk = isValidRemoteIndexRes(remoteRes);
                var pubReadOk = isValidRemoteIndexRes(pubRemoteRes);
                var rData = libReadOk ? remoteRes.data : {};
                var rFolders = Array.isArray(rData.folders) ? rData.folders : [];
                var rTopics = libReadOk ? rData.topics.slice() : [];
                var rpTopics = pubReadOk ? pubRemoteRes.data.topics : [];
                var rpFolders = (pubReadOk && Array.isArray(pubRemoteRes.data.folders)) ? pubRemoteRes.data.folders : [];
                var safeFolders = mergeFoldersProtectRemote(folders, rFolders);
                var rawDelIds = getGlobalVarSafe('deletedTopicIds', []);
                var pubLocalAndTarget = topics.filter(function (t) { return t && t.isPublished; });
                var explicitKeepId = '';
                var explicitUnpubId = '';
                if (snapshotTopic && snapshotTopic.id) {
                    pubLocalAndTarget = pubLocalAndTarget.filter(function (t) { return String(t.id) !== String(snapshotTopic.id); });
                    if (snapshotTopic.isPublished) {
                        pubLocalAndTarget.push(snapshotTopic);
                        explicitKeepId = String(snapshotTopic.id);
                    } else {
                        explicitUnpubId = String(snapshotTopic.id);
                    }
                }
                var delIds = sanitizeDeletedIdsForPublished(rawDelIds, pubLocalAndTarget, explicitKeepId);
                if (explicitKeepId && Array.isArray(rawDelIds) && delIds.length !== rawDelIds.length) {
                    syncLocalDeletedIds(delIds);
                }
                /* explicitUnpubId chỉ dùng để ẩn khỏi PUB_INDEX, tuyệt đối KHÔNG đưa vào LIB_INDEX_V2.deletedTopicIds */
                var pubDelIds = (explicitUnpubId && delIds.indexOf(explicitUnpubId) < 0)
                    ? delIds.concat([explicitUnpubId])
                    : delIds;
                var pubPayload = null;
                if (pubReadOk) {
                    var safePubTopics = mergeRemoteTopicsProtect(pubLocalAndTarget, rpTopics, pubDelIds);
                    var safePubFolders = mergeFoldersProtectRemote(safeFolders, rpFolders);
                    pubPayload = buildPubIndexPayload(safePubTopics, safePubFolders);
                    if (explicitKeepId && (!Array.isArray(pubPayload.topics) || !pubPayload.topics.some(function (pt) { return pt && String(pt.id) === explicitKeepId; }))) {
                        var fallbackBuilt = buildPubIndexPayload([snapshotTopic], safePubFolders);
                        if (fallbackBuilt && Array.isArray(fallbackBuilt.topics) && fallbackBuilt.topics.length) {
                            pubPayload.topics = (Array.isArray(pubPayload.topics) ? pubPayload.topics : []).concat(fallbackBuilt.topics);
                        }
                    }
                }
                var pFbTopic = Promise.resolve(null);
                if (snapshotTopic && snapshotTopic.id && pubReadOk) {
                    pFbTopic = snapshotTopic.isPublished
                        ? Promise.resolve(syncPubTopicToFbPool(snapshotTopic)).catch(function () { return null; })
                        : Promise.resolve(deletePubTopicFromFbPool(snapshotTopic.id)).catch(function () { return null; });
                    clearPubCacheAllGas(snapshotTopic.id);
                }
                var isUnpublish = !!(snapshotTopic && snapshotTopic.id && !snapshotTopic.isPublished);
                var pTopicGate;
                if (snapshotTopic && snapshotTopic.id) {
                    if (isUnpublish) {
                        // [MT-105] Hủy xuất bản: đẩy thân bài chạy nền không chặn để tránh bài nặng (MinMap 28 slide) làm chết lệnh hủy
                        Promise.resolve().then(function () { return pushSingleTopicWithImages(snapshotTopic); }).catch(function () { return null; });
                        pTopicGate = Promise.resolve({ ok: true, deferred: true });
                    } else {
                        pTopicGate = Promise.resolve(pushSingleTopicWithImages(snapshotTopic));
                    }
                } else {
                    pTopicGate = Promise.resolve({ ok: true });
                }

                return Promise.all([pTopicGate, pFbTopic]).then(function (gatePair) {
                    var topicGateRes = gatePair ? gatePair[0] : null;
                    /* [MT-125] Khi xuất bản mới/cập nhật mà đẩy topic.json thất bại -> chặn ghi PUB_INDEX & LIB_INDEX_V2 */
                    if (!isUnpublish && snapshotTopic && snapshotTopic.id && (!topicGateRes || !topicGateRes.ok)) {
                        return {
                            ok: false,
                            libOk: false,
                            pubOk: false,
                            error: (topicGateRes && topicGateRes.error) || 'Không đẩy được nội dung đề lên Drive — đã hủy xuất bản để tránh tạo đề rỗng.'
                        };
                    }
                    var nextLibPayload = null;
                    var nextLibDeleted = null;
                    if (snapshotTopic && snapshotTopic.id && libReadOk) {
                        var lightOne = buildLightLibIndex([snapshotTopic], safeFolders, []).topics[0];
                        var tIdx = rTopics.findIndex(function (x) { return x && String(x.id) === String(snapshotTopic.id); });
                        preserveRemoteDriveFolderId(lightOne, tIdx >= 0 ? rTopics[tIdx] : null);
                        if (String(lightOne.driveFolderId || '').trim()) {
                            if (tIdx >= 0) rTopics[tIdx] = Object.assign({}, rTopics[tIdx], lightOne);
                            else rTopics.push(lightOne);
                            nextLibDeleted = stripIdsFromDeleted(rData.deletedTopicIds, [String(snapshotTopic.id)]);
                            nextLibPayload = {
                                version: 'LIB_INDEX_V2',
                                updatedAt: Date.now(),
                                topics: rTopics,
                                folders: safeFolders,
                                deletedTopicIds: nextLibDeleted
                            };
                        }
                    }
                    var pPubSave = pubReadOk
                        ? savePubIndexToDrive(pubPayload)
                        : Promise.resolve({ ok: false, error: (pubRemoteRes && pubRemoteRes.error) || 'Không đọc được PUB_INDEX.json trên Drive — đã hủy ghi đè mục lục học sinh.' });
                    return pPubSave.then(function (pubRes) {
                        var finalRes = (pubRes && typeof pubRes === 'object') ? pubRes : { ok: false, error: 'Phản hồi lưu PUB_INDEX không hợp lệ' };
                        if (snapshotTopic && snapshotTopic.id && !libReadOk) {
                            finalRes.libOk = false;
                            finalRes.libFbOk = false;
                            finalRes.libError = (remoteRes && remoteRes.error) || 'Không đọc được LIB_INDEX_V2 trên Drive — đã hủy ghi đè để tránh mất bài.';
                            return finalRes;
                        }
                        if (nextLibPayload && typeof saveLibIndexToDrive === 'function') {
                            return saveLibIndexToDrive(nextLibPayload).catch(function (e) {
                                return { ok: false, libFbOk: false, error: (e && e.message) || 'Lỗi lưu LIB_INDEX_V2' };
                            }).then(function (libRes) {
                                var libOk = !!(libRes && libRes.ok);
                                var libFbOk = !!(libRes && libRes.libFbOk !== false);
                                finalRes.libOk = libOk;
                                finalRes.libFbOk = libFbOk;
                                if (libOk && nextLibDeleted) {
                                    syncLocalDeletedIds(nextLibDeleted);
                                }
                                if (!libOk) {
                                    finalRes.libError = (libRes && libRes.error) || 'Không cập nhật được LIB_INDEX_V2 trên Drive';
                                }
                                if (!libFbOk) {
                                    finalRes.libFbError = (libRes && libRes.libFbError) || 'Không đồng bộ đủ shard Firebase (lib_index_v2)';
                                    finalRes.fbOk = false;
                                    finalRes.fbError = finalRes.fbError
                                        ? (finalRes.fbError + '; ' + finalRes.libFbError)
                                        : finalRes.libFbError;
                                }
                                if (targetId && finalRes.ok && finalRes.libOk && finalRes.fbOk !== false) {
                                    dequeueTopicSync(targetId);
                                }
                                return finalRes;
                            });
                        }
                        if (targetId && finalRes.ok && finalRes.fbOk !== false) {
                            dequeueTopicSync(targetId);
                        }
                        return finalRes;
                    });
                });
            });
        };
        var chained = _pubSyncChain.catch(function () { return null; }).then(runOne);
        _pubSyncChain = chained.catch(function () { return null; });
        return chained;
    }

    var _stuPullPromise = null;
    var _stuSyncDone = false;
    var _teacherPubSyncedOnce = false;
    var _teacherPubSyncRunning = false;
    var LS_STU_PUB_CACHE = 'matrix_stu_pub_cache_v1';
    var LS_STU_GAS_CHK_TS = 'matrix_stu_gas_chk_ts';
    var LS_STU_TOPIC_CACHE = 'matrix_stu_topic_cache_v1';
    var STU_GAS_CHK_INTERVAL_MS = 15 * 60 * 1000;

    function safeLsSet(key, valStr) {
        if (typeof localStorage === 'undefined') return false;
        try { localStorage.setItem(key, valStr); return true; } catch (e) { return false; }
    }

    function getStuTopicCache(topicId, remoteTs) {
        try {
            if (typeof localStorage === 'undefined' || !topicId) return null;
            var map = safeJsonParse(localStorage.getItem(LS_STU_TOPIC_CACHE), null);
            if (!map || typeof map !== 'object') return null;
            var item = map[String(topicId)];
            if (!item || !item.id) return null;
            if (Number(item.updatedAt || 0) < Number(remoteTs || 0)) return null;
            var isHsMm = !!(item.isMinMapDeck && (item.minMapRole === 'hs' || item.minMapRole === 'both'));
            var okBody = isHsMm
                ? (Array.isArray(item.hsSlideKeys) && item.hsSlideKeys.length > 0 && item.hsSlideKeys.every(function (k) { return !!(k && k.dataUrl); }))
                : ((Array.isArray(item.questions) && item.questions.length > 0) || (Array.isArray(item.hsSlideKeys) && item.hsSlideKeys.length > 0));
            return okBody ? item : null;
        } catch (e) { return null; }
    }

    function setStuTopicCache(topicObj) {
        try {
            if (typeof localStorage === 'undefined' || !topicObj || !topicObj.id) return false;
            var map = safeJsonParse(localStorage.getItem(LS_STU_TOPIC_CACHE), {});
            if (!map || typeof map !== 'object' || Array.isArray(map)) map = {};
            var copy = JSON.parse(JSON.stringify(topicObj));
            copy._lruTs = Date.now();
            map[String(copy.id)] = copy;
            var keys = Object.keys(map).sort(function (a, b) {
                return Number((map[b] && map[b]._lruTs) || 0) - Number((map[a] && map[a]._lruTs) || 0);
            });
            while (keys.length > 3) {
                var dropK = keys.pop();
                delete map[dropK];
            }
            if (safeLsSet(LS_STU_TOPIC_CACHE, JSON.stringify(map))) return true;
            while (keys.length > 1) {
                var oldest = keys.pop();
                delete map[oldest];
                if (safeLsSet(LS_STU_TOPIC_CACHE, JSON.stringify(map))) return true;
            }
            return false;
        } catch (e) { return false; }
    }

    function syncTeacherPubStatusFromDrive() {
        try {
            if (isGuestSandboxActive()) return Promise.resolve({ skipped: true, guest: true });
            if (_teacherPubSyncedOnce || _teacherPubSyncRunning) return Promise.resolve({ skipped: true });
            if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function' && window.LTDLibBridge.getVar('isStudentMode') === true) {
                return Promise.resolve({ skipped: true });
            }
            var pool = getFbPool();
            if (!pool.length && !isGasEnabled()) return Promise.resolve({ skipped: true });
            _teacherPubSyncRunning = true;

            function applyLibIndexPubToTeacher(libData) {
                if (!libData || !Array.isArray(libData.topics)) return false;
                var libMap = {};
                libData.topics.forEach(function (rt) { if (rt && rt.id) libMap[String(rt.id)] = rt; });
                var outbox = {};
                getTopicOutbox().forEach(function (id) { outbox[String(id)] = true; });
                var cur = getGlobalVarSafe('savedTopics', []);
                if (!Array.isArray(cur) || !cur.length) return false;
                var changed = false;
                var next = cur.map(function (t) {
                    if (!t || !t.id) return t;
                    var tid = String(t.id);
                    if (outbox[tid]) return t;
                    var rt = libMap[tid];
                    if (!rt || rt.isPublished === undefined) return t;
                    var targetPub = !!rt.isPublished;
                    var normG = inferGradeFromFolderPath(t);
                    var defScope = normG ? { mode: 'grades', grades: [normG], classIds: [], classNames: [] } : (t.publishScope || { mode: 'grades', grades: ['Lớp 12'], classIds: [], classNames: [] });
                    var rtSc = rt.publishScope;
                    var targetScope = (rtSc && rtSc.mode && rtSc.mode !== 'all') ? rtSc : (t.publishScope || defScope);
                    var samePub = (!!t.isPublished === targetPub);
                    var sameScope = !rtSc || (JSON.stringify(t.publishScope || { mode: 'all' }) === JSON.stringify(targetScope));
                    if (samePub && sameScope) return t;
                    changed = true;
                    return Object.assign({}, t, { isPublished: targetPub, publishScope: targetScope });
                });
                if (changed) {
                    setGlobalVarSafe('savedTopics', next);
                    try { if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') window.saveToStorage(); } catch (e) {}
                    try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) {}
                }
                return changed;
            }

            // [MT-96a] Đọc 1 nguồn sự thật duy nhất LIB_INDEX_V2 (Firebase REST trước, tự lùi Drive nếu lỗi — 0 lượt GAS getPubIndex khi F5)
            return loadLibIndexFromDrive().then(function (idxRes) {
                if (idxRes && idxRes.ok && idxRes.data) {
                    applyLibIndexPubToTeacher(idxRes.data);
                }
            }).then(function () {
                var curCheck = getGlobalVarSafe('savedTopics', []);
                if (Array.isArray(curCheck) && curCheck.length > 0) _teacherPubSyncedOnce = true;
                _teacherPubSyncRunning = false;
                return { ok: true };
            }, function () {
                _teacherPubSyncRunning = false;
                return { ok: false };
            });
        } catch (e) {
            _teacherPubSyncRunning = false;
            return Promise.resolve({ ok: false });
        }
    }

    function waitForStudentSync() {
        if (_stuPullPromise) return _stuPullPromise;
        if (_stuSyncDone) return Promise.resolve(lastStuPullStatus || { ok: true });
        return pullPublishedForStudent();
    }


    function pullPublishedForStudent(forceFresh) {
        if (_stuPullPromise && !forceFresh) return _stuPullPromise;
        if (!isGasEnabled() && !getFbPool().length) {
            _stuSyncDone = true;
            lastStuPullStatus = { ok: false, error: 'Chưa gắn link Apps Script hoặc Firebase.', ts: Date.now() };
            return Promise.resolve(lastStuPullStatus);
        }
        function applyPubIndexDataForStudent(data) {
            var cleanFolders = Array.isArray(data.folders) ? data.folders.slice() : [];
            setGlobalVarSafe('libraryFolders', cleanFolders);
            safeLsSet('matrix_stu_library_folders_v1', JSON.stringify(cleanFolders));

            var remoteTopics = Array.isArray(data.topics) ? data.topics : [];
            var remoteIds = {};
            var curList = getGlobalVarSafe('savedTopics', []);
            var curMap = {};
            if (Array.isArray(curList)) {
                curList.forEach(function (x) { if (x && x.id) curMap[String(x.id)] = x; });
            }
            var mergedTopics = [];
            remoteTopics.forEach(function (rt) {
                if (!rt || !rt.id) return;
                var rid = String(rt.id);
                remoteIds[rid] = true;
                var existing = curMap[rid];
                var rUpd = Number(rt.updatedAt || 0);
                var keepBody = existing && Number(existing._cachedUpdatedAt || existing.updatedAt || 0) >= rUpd;
                var merged = Object.assign({}, existing || {}, rt, {
                    id: rt.id,
                    isPublished: true,
                    publishScope: rt.publishScope || { mode: 'all' },
                    folderId: rt.folderId || '',
                    subject: rt.subject || (existing && existing.subject) || 'Hóa học',
                    title: rt.title || (existing && existing.title) || '',
                    subtitle: rt.subtitle || (existing && existing.subtitle) || '',
                    grade: rt.grade || (existing && existing.grade) || '',
                    timeLimit: rt.timeLimit || (existing && existing.timeLimit) || 50,
                    order: rt.order !== undefined ? rt.order : (existing && existing.order),
                    qCount: rt.qCount !== undefined ? rt.qCount : ((existing && existing.qCount) || 0),
                    hsCount: (Number(rt.hsCount || 0) > 0) ? Number(rt.hsCount) : Number((existing && existing.hsCount) || 0),
                    allowStudentPdf: !!rt.allowStudentPdf,
                    studentPdfKey: rt.studentPdfKey || '',
                    studentPdfName: rt.studentPdfName || '',
                    studentPdfUrl: rt.studentPdfUrl || '',
                    isMinMapDeck: !!rt.isMinMapDeck,
                    minMapRole: rt.minMapRole || '',
                    hsPdfKey: rt.hsPdfKey || '',
                    hsPdfName: rt.hsPdfName || '',
                    hsPdfUrl: rt.hsPdfUrl || '',
                    videoLectures: Array.isArray(rt.videoLectures) ? rt.videoLectures : ((existing && Array.isArray(existing.videoLectures)) ? existing.videoLectures : undefined),
                    questions: keepBody && Array.isArray(existing.questions) ? existing.questions : (Array.isArray(rt.questions) ? rt.questions : []),
                    hsSlideKeys: keepBody && Array.isArray(existing.hsSlideKeys) ? existing.hsSlideKeys : (Array.isArray(rt.hsSlideKeys) ? rt.hsSlideKeys : []),
                    _remoteUpdatedAt: rUpd,
                    _cachedUpdatedAt: keepBody ? Number(existing._cachedUpdatedAt || existing.updatedAt || 0) : 0
                });
                mergedTopics.push(merged);
            });

            setGlobalVarSafe('savedTopics', mergedTopics);
            if (typeof window !== 'undefined' && Array.isArray(window.__PRELOADED_LIBRARY__)) {
                window.__PRELOADED_LIBRARY__ = window.__PRELOADED_LIBRARY__.filter(function (pt) {
                    return pt && pt.id && remoteIds[String(pt.id)];
                });
            }
            var slimStu = mergedTopics.map(function (t) {
                var c = Object.assign({}, t);
                if (c.isMinMapDeck || (Array.isArray(c.questions) && c.questions.length > 20) || (Array.isArray(c.hsSlideKeys) && c.hsSlideKeys.length > 0)) {
                    c.questions = [];
                    c.hsSlideKeys = [];
                }
                return c;
            });
            safeLsSet('matrix_stu_topics_v1', JSON.stringify(slimStu));

            _stuSyncDone = true;
            try { if (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.dedupeFolders === 'function') window.LTDLibBridge.dedupeFolders(); } catch (e) {}
            try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) {}
            try { if (typeof window !== 'undefined' && window.CODE83Home && typeof window.CODE83Home.refresh === 'function') window.CODE83Home.refresh(); } catch (e) {}
            return remoteTopics.length;
        }

        function fetchPubWithVerGuard() {
            // [MT-93c1] Khi hoc sinh chu dong lam moi (forceFresh), pha bo nho dem cu ngay lap tuc
            if (forceFresh) {
                try { if (typeof localStorage !== 'undefined') localStorage.removeItem(LS_STU_PUB_CACHE); } catch (e) {}
                return loadPubIndexFromDrive(true);
            }
            var pool = getFbPool();
            var cached = (typeof localStorage !== 'undefined') ? safeJsonParse(localStorage.getItem(LS_STU_PUB_CACHE), null) : null;
            if (pool.length > 0 && cached && Array.isArray(cached.topics) && Number(cached.updatedAt || 0) > 0) {
                return readFromFbPoolFast('pub_ver.json', Math.max(2, pool.length), function (v) {
                    return typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v));
                }).then(function (verRes) {
                    if (verRes && verRes.ok && Number(verRes.data || 0) > 0 && Number(verRes.data) <= Number(cached.updatedAt)) {
                        return { ok: true, data: cached, fromFirebase: true, fromVerCache: true };
                    }
                    return loadPubIndexFromDrive(false);
                });
            }
            return loadPubIndexFromDrive(false);
        }

        _stuPullPromise = fetchPubWithVerGuard().then(function (res) {
            if (!res || !res.ok || !res.data) {
                _stuSyncDone = true;
                _stuPullPromise = null;
                lastStuPullStatus = { ok: false, error: (res && res.error) || 'Chưa có danh sách bài xuất bản.', ts: Date.now() };
                try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) {}
                try { if (typeof window !== 'undefined' && window.CODE83Home && typeof window.CODE83Home.refresh === 'function') window.CODE83Home.refresh(); } catch (e) {}
                return lastStuPullStatus;
            }
            var fbData = res.data;
            if (!res.fromVerCache) {
                try { safeLsSet(LS_STU_PUB_CACHE, JSON.stringify(fbData)); } catch (e) {}
            }
            var cnt = applyPubIndexDataForStudent(fbData);
            _stuPullPromise = null;
            lastStuPullStatus = { ok: true, count: cnt, ts: Date.now() };

            // [MT-93b] Gian nhip GAS 15 phut/lan + tre ngau nhien (0.5-3s) de bao ve GAS khi >100 HS mo cung luc
            if (isGasEnabled() && getFbPool().length > 0) {
                var lastChk = 0;
                try { lastChk = (typeof localStorage !== 'undefined') ? Number(localStorage.getItem(LS_STU_GAS_CHK_TS) || 0) : 0; } catch (e) {}
                var minGapMs = forceFresh ? 15000 : STU_GAS_CHK_INTERVAL_MS;
                if ((Date.now() - lastChk) >= minGapMs) {
                    var jitterMs = forceFresh ? 100 : (500 + Math.floor(Math.random() * 2500));
                    setTimeout(function () {
                        try { if (typeof localStorage !== 'undefined') localStorage.setItem(LS_STU_GAS_CHK_TS, String(Date.now())); } catch (e) {}
                        getFromBalancedGas('getPubIndex').then(function (driveRes) {
                            if (!driveRes || !driveRes.ok || !driveRes.data || !Array.isArray(driveRes.data.topics)) return;
                            var dd = driveRes.data;
                            var fbUpd = Number(fbData.updatedAt || 0);
                            var ddUpd = Number(dd.updatedAt || 0);
                            var fbLen = Array.isArray(fbData.topics) ? fbData.topics.length : 0;
                            var ddLen = dd.topics.length;
                            if (ddUpd > fbUpd || ddLen !== fbLen) {
                                try { safeLsSet(LS_STU_PUB_CACHE, JSON.stringify(dd)); } catch (e) {}
                                var freshCnt = applyPubIndexDataForStudent(dd);
                                lastStuPullStatus = { ok: true, count: freshCnt, ts: Date.now() };
                                try { syncPubIndexToFbPool(dd); } catch (e) {}
                            }
                        }).catch(function () {});
                    }, jitterMs);
                }
            }
            return lastStuPullStatus;
        }, function (err) {
            _stuSyncDone = true;
            _stuPullPromise = null;
            lastStuPullStatus = { ok: false, error: (err && err.message) || 'Lỗi đồng bộ danh sách bài học.', ts: Date.now() };
            try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) {}
            try { if (typeof window !== 'undefined' && window.CODE83Home && typeof window.CODE83Home.refresh === 'function') window.CODE83Home.refresh(); } catch (e) {}
            return lastStuPullStatus;
        });
        return _stuPullPromise;
    }

    function ensureTopicLoadedFromDrive(topicId) {
        if (!topicId) return Promise.resolve({ ok: false, error: 'Thiếu topicId.' });
        var key = String(topicId);
        var localTopics = getGlobalVarSafe('savedTopics', []);
        var existing = (Array.isArray(localTopics) ? localTopics : []).find(function (t) { return t && String(t.id) === key; });
        var isHsMinMap = !!(existing && existing.isMinMapDeck && (existing.minMapRole === 'hs' || existing.minMapRole === 'both'));
        var hasHsData = !!(existing && Array.isArray(existing.hsSlideKeys) && existing.hsSlideKeys.length > 0 && existing.hsSlideKeys.every(function (k) { return !!(k && k.dataUrl); }));
        var hasContent = existing && (isHsMinMap ? hasHsData : ((Array.isArray(existing.questions) && existing.questions.length > 0) || (Array.isArray(existing.hsSlideKeys) && existing.hsSlideKeys.length > 0)));
        var cachedTs = existing ? Number(existing._cachedUpdatedAt || existing.updatedAt || 0) : 0;
        var remoteTs = existing ? Number(existing._remoteUpdatedAt || 0) : 0;
        if (hasContent && cachedTs >= remoteTs) {
            return Promise.resolve({ ok: true, data: existing, fromCache: true });
        }
        var isStuFetch = (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function' && window.LTDLibBridge.getVar('isStudentMode') === true);
        if (isStuFetch) {
            var lsCached = getStuTopicCache(key, remoteTs);
            if (lsCached) {
                lsCached._cachedUpdatedAt = Number(lsCached.updatedAt || remoteTs || Date.now());
                lsCached._remoteUpdatedAt = Number(remoteTs || lsCached.updatedAt || 0);
                upsertLocalTopicSafe(lsCached);
                return Promise.resolve({ ok: true, data: lsCached, fromCache: true });
            }
        }
        if (_topicFetchInflight[key]) return _topicFetchInflight[key];
        var fetchPromise = isStuFetch
            ? readTopicFromFbPoolSmart(key, remoteTs).then(function (fbRes) {
                if (fbRes && fbRes.ok && fbRes.data) return fbRes;
                return loadTopicFromDrive(key, existing && existing.driveFolderId ? String(existing.driveFolderId) : '');
            })
            : loadTopicFromDrive(key, existing && existing.driveFolderId ? String(existing.driveFolderId) : '');
        _topicFetchInflight[key] = fetchPromise.then(function (res) {
            delete _topicFetchInflight[key];
            if (res && res.ok && res.data) {
                var isStu = (typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function' && window.LTDLibBridge.getVar('isStudentMode') === true);
                if (isStu && res.data.isMinMapDeck && res.data.minMapRole === 'both') {
                    res.data.minMapRole = 'hs';
                    res.data.questions = [];
                    delete res.data.minMapMarkdown;
                    delete res.data.minMapSlidesMeta;
                }
                res.data._cachedUpdatedAt = Number(res.data.updatedAt || remoteTs || Date.now());
                res.data._remoteUpdatedAt = Number(remoteTs || res.data.updatedAt || 0);
                upsertLocalTopicSafe(res.data);
                if (isStu) {
                    setStuTopicCache(res.data);
                    if (!res.fromFirebase && getFbPool().length > 0) {
                        try { syncPubTopicToFbPool(res.data); } catch (e) {}
                    }
                }
                return { ok: true, data: res.data, fromCache: false };
            }
            return { ok: false, error: (res && res.error) || 'Không tải được đề từ Drive.' };
        }, function (err) {
            delete _topicFetchInflight[key];
            return { ok: false, error: (err && err.message) || 'Không tải được đề từ Drive.' };
        });
        return _topicFetchInflight[key];
    }

    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('online', function () { flushTopicOutbox(); });
        setTimeout(function () {
            flushTopicOutbox();
            try {
                var isStuUrl = (typeof location !== 'undefined' && /[?&]mode=hs\b/i.test(location.search || ''));
                var isStuVar = (window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function' && window.LTDLibBridge.getVar('isStudentMode') === true);
                var activeSessRole = '';
                var lastProfRole = '';
                try {
                    var rawAct = localStorage.getItem('matrix_active_session_v1');
                    if (rawAct) activeSessRole = (JSON.parse(rawAct) || {}).role || '';
                } catch (eAct) {}
                try {
                    var rawProf = localStorage.getItem('matrix_saved_profiles_v1');
                    if (rawProf) lastProfRole = (JSON.parse(rawProf) || {}).lastRole || '';
                } catch (eProf) {}
                var isStuContext = isStuUrl || isStuVar || activeSessRole === 'HS' || (!isStuUrl && !activeSessRole && lastProfRole === 'HS');
                if (isStuContext && isGasEnabled()) {
                    pullPublishedForStudent();
                } else if (!isStuContext && isGasEnabled()) {
                    var hasGvSession = false;
                    try {
                        hasGvSession = !!(window.TeacherAuth && typeof window.TeacherAuth.getSession === 'function' && window.TeacherAuth.getSession());
                    } catch (eGv) {}
                    if (hasGvSession) {
                        var bootFolders = getGlobalVarSafe('libraryFolders', []);
                        var hasLocalF = Array.isArray(bootFolders) && bootFolders.length > 0;
                        // [MT-54B-Fix] Luôn tự động kéo nền LIB_INDEX_V2.json khi mở trang Giáo viên để khôi phục ngay cây thư mục nếu thiếu
                        pullLibraryIndexOnly({ silent: hasLocalF }).then(function () {
                            try { autoCheckDriveVsFirebaseOnce(); } catch (eAc) {}
                        });
                        syncTeacherPubStatusFromDrive().then(function () {
                            try { pushAllPublishedToFbPool({ autoOnce: true }); } catch (e) {}
                        });
                    }
                }
            } catch (e) {}
        }, 450);
    }

    var LS_FB_PUB_MIGRATED = 'matrix_fb_pub_migrated_v93b3';
    function pushAllPublishedToFbPool(opts) {
        try {
            opts = opts || {};
            var pool = getFbPool();
            if (!pool.length) return Promise.resolve({ ok: false, skipped: true, reason: 'no_fb_pool' });
            if (opts.autoOnce && typeof localStorage !== 'undefined' && localStorage.getItem(LS_FB_PUB_MIGRATED) === '1') {
                return Promise.resolve({ ok: true, skipped: true, reason: 'already_migrated' });
            }
            var topics = getGlobalVarSafe('savedTopics', []);
            var folders = getGlobalVarSafe('libraryFolders', []);
            if (!Array.isArray(topics) || !topics.length) return Promise.resolve({ ok: false, skipped: true, reason: 'empty_topics' });
            var diagEl = (opts.uiTargetId && typeof document !== 'undefined') ? document.getElementById(opts.uiTargetId) : null;
            var changedLocal = false;
            topics.forEach(function (t) {
                if (!t || !t.id || !t.isPublished) return;
                var before = JSON.stringify(t.publishScope || null);
                normalizeTopicGradeScope(t, folders);
                if (JSON.stringify(t.publishScope || null) !== before) changedLocal = true;
            });
            if (changedLocal) {
                setGlobalVarSafe('savedTopics', topics);
                try { if (typeof window !== 'undefined' && typeof window.saveToStorage === 'function') window.saveToStorage(); } catch (e) {}
                try { if (typeof window !== 'undefined' && typeof window.renderLibraryList === 'function') window.renderLibraryList(); } catch (e) {}
            }
            var pubPayload = buildPubIndexPayload(topics, folders);
            var pubList = topics.filter(function (t) { return t && t.id && t.isPublished; });
            if (diagEl) diagEl.innerHTML = '<div style="font-size:12.5px;font-weight:800;color:#ea580c">⏳ Đang đồng bộ ' + pubList.length + ' đề xuất bản lên 4 kho Firebase...</div>';

            return Promise.resolve(syncPubIndexToFbPool(pubPayload)).then(function (idxRes) {
                var idxOk = Array.isArray(idxRes) ? idxRes.some(Boolean) : !!(idxRes && !idxRes.skipped);
                var pushed = 0, i = 0;
                function nextBatch() {
                    if (i >= pubList.length) return Promise.resolve();
                    var slice = pubList.slice(i, i + 2);
                    i += 2;
                    return Promise.all(slice.map(function (t) {
                        var hasBody = (Array.isArray(t.questions) && t.questions.length > 0) || (Array.isArray(t.hsSlideKeys) && t.hsSlideKeys.length > 0);
                        var pLoad = hasBody ? Promise.resolve(t) : loadTopicFromDrive(String(t.id), t.driveFolderId ? String(t.driveFolderId) : '').then(function (r) {
                            return (r && r.ok && r.data) ? normalizeTopicGradeScope(r.data, folders) : t;
                        }).catch(function () { return t; });
                        return pLoad.then(function (fullT) {
                            return syncPubTopicToFbPool(fullT).then(function () { pushed++; }).catch(function () {});
                        });
                    })).then(function () {
                        return new Promise(function (r) { setTimeout(r, 120); });
                    }).then(nextBatch);
                }
                return nextBatch().then(function () {
                    if (idxOk && typeof localStorage !== 'undefined') {
                        try { localStorage.setItem(LS_FB_PUB_MIGRATED, '1'); } catch (e) {}
                    }
                    if (diagEl) diagEl.innerHTML = '<div style="font-size:12.5px;font-weight:800;color:#059669">✅ Đã đồng bộ xong ' + pushed + '/' + pubList.length + ' đề &amp; mục lục chuẩn khối lên 4 kho Firebase!</div>';
                    return { ok: idxOk, total: pubList.length, pushed: pushed };
                });
            }).catch(function (err) {
                if (diagEl) diagEl.innerHTML = '<div style="font-size:12.5px;font-weight:800;color:#dc2626">⚠️ Lỗi đẩy 4 kho Firebase: ' + ((err && err.message) || err) + '</div>';
                return { ok: false, error: (err && err.message) || 'Lỗi đồng bộ Firebase' };
            });
        } catch (e) { return Promise.resolve({ ok: false, error: e && e.message }); }
    }

    window.GasBridge = {
        getConfig: getConfig,
        getFbPool: getFbPool,
        saveConfig: saveConfig,
        resetToEmbeddedConfig: resetToEmbeddedConfig,
        getStuPullStatus: function () { return lastStuPullStatus; },
        parseUrls: parseUrls,
        pickUrl: pickUrl,
        pickPrimaryUrl: pickPrimaryUrl,
        pingUrl: pingUrl,
        pingAll: pingAll,
        ensurePrimaryGasVersion: ensurePrimaryGasVersion,
        resetPrimaryVersionGate: resetPrimaryVersionGate,
        submitResult: submitResult,
        flushQueue: flushQueue,
        getQueueCount: getQueueCount,
        fetchResults: fetchResults,
        mergeGasResultsToLocal: mergeGasResultsToLocal,
        isGasEnabled: isGasEnabled,
        syncClassesToGas: syncClassesToGas,
        saveAccountToGas: saveAccountToGas,
        syncAllAccountsToGas: syncAllAccountsToGas,
        getAccountFromGas: getAccountFromGas,
        pullClassesAndAccountsFromGas: pullClassesAndAccountsFromGas,
        backupBankToGas: backupBankToGas,
        restoreBankFromGas: restoreBankFromGas,
        saveLibIndexToDrive: saveLibIndexToDrive,
        loadLibIndexFromDrive: loadLibIndexFromDrive,
        saveTopicToDrive: saveTopicToDrive,
        loadTopicFromDrive: loadTopicFromDrive,
        saveImageToDrive: saveImageToDrive,
        saveImageBatchToDrive: saveImageBatchToDrive,
        getImageBatchFromDrive: getImageBatchFromDrive,
        loadImageFromDrive: loadImageFromDrive,
        fetchMinMapImageWithRetry: fetchMinMapImageWithRetry,
        saveFileToDrive: function (fileId, dataUrl, opts) {
            if (!fileId || !dataUrl) return Promise.resolve({ ok: false, error: 'Thiếu fileId hoặc dataUrl.' });
            var keyStr = String(fileId);
            var forcePriv = (keyStr.indexOf('docx_hs_') === 0 || keyStr.indexOf('docx_gv_') === 0);
            var isPub = forcePriv ? false : ((opts && typeof opts.isPublic === 'boolean') ? opts.isPublic : (keyStr.indexOf('pdf_stu_') === 0));
            var fName = (opts && opts.fileName) ? String(opts.fileName) : '';
            return postToPrimaryGas({
                action: 'saveAttachmentToDrive',
                fileKey: keyStr,
                fileName: fName,
                dataUrl: String(dataUrl),
                isPublic: isPub
            }, 1);
        },
        loadFileFromDrive: function (fileId) {
            if (!fileId) return Promise.resolve({ ok: false, error: 'Thiếu fileId.' });
            var keyStr = String(fileId);
            return getFromPrimaryGas('getAttachmentFromDrive', { fileKey: keyStr }).then(function (res) {
                if (res && res.ok && res.data && res.data.dataUrl) {
                    return { ok: true, dataUrl: res.data.dataUrl, filename: res.data.filename || '' };
                }
                // Tương thích ngược các tệp cũ lưu qua topic_*.json
                return loadTopicFromDrive(keyStr).then(function (legacyRes) {
                    if (legacyRes && legacyRes.ok && legacyRes.data && legacyRes.data.dataUrl) {
                        return { ok: true, dataUrl: legacyRes.data.dataUrl };
                    }
                    return { ok: false, error: (res && res.error) || (legacyRes && legacyRes.error) || 'Không tìm thấy tệp trên Drive.' };
                });
            });
        },
        deleteFileFromDrive: function (fileId) {
            if (!fileId) return Promise.resolve({ ok: false, error: 'Thiếu fileId.' });
            return postToPrimaryGas({
                action: 'deleteAttachmentFromDrive',
                fileKey: String(fileId)
            }, 1);
        },
        enqueueTopicSync: enqueueTopicSync,
        dequeueTopicSync: dequeueTopicSync,
        getTopicOutboxCount: getTopicOutboxCount,
        flushTopicOutbox: flushTopicOutbox,
        computeTopicSyncHash: computeTopicSyncHash,
        computeTopicContentHash: computeTopicContentHash,
        resolveScopedFolderIds: resolveScopedFolderIds,
        listDriveTopicsInFolder: listDriveTopicsInFolder,
        pushSelectedTopicsToDrive: pushSelectedTopicsToDrive,
        pullSelectedTopicsFromDrive: pullSelectedTopicsFromDrive,
        pushLibraryToDrive: pushLibraryToDrive,
        pullLibraryIndexOnly: pullLibraryIndexOnly,
        pullLibraryFromDrive: pullLibraryFromDrive,
        syncDriveIndexesToFirebaseIfNewer: syncDriveIndexesToFirebaseIfNewer,
        autoCheckDriveVsFirebaseOnce: autoCheckDriveVsFirebaseOnce,
        savePubIndexToDrive: savePubIndexToDrive,
        loadPubIndexFromDrive: loadPubIndexFromDrive,
        migrateDriveTo3Zones: migrateDriveTo3Zones,
        deleteMinMapDraftsFromDrive: deleteMinMapDraftsFromDrive,
        listMinMapDraftsFromDrive: listMinMapDraftsFromDrive,
        normalizeDeckName: normalizeDeckName,
        pushMinMapDraftsToDrive: pushMinMapDraftsToDrive,
        pullMinMapDraftsFromDrive: pullMinMapDraftsFromDrive,
        syncAfterDelete: syncAfterDelete,
        publishTopicToDrive: publishTopicToDrive,
        /* [MT-125] Tự đẩy nền 1 đề mới/cập nhật lên Drive theo hàng đợi tuần tự từng topicId */
        autoPushTopicToDrive: function (topicObj) {
            if (!topicObj || !topicObj.id) return Promise.resolve({ ok: false, skipped: true, error: 'Thiếu topic.id.' });
            if (isGuestSandboxActive()) return Promise.resolve({ ok: false, skipped: true, guestLocalOnly: true });
            if (getGlobalVarSafe('isStudentMode', false)) return Promise.resolve({ ok: false, skipped: true, studentMode: true });
            if (!isGasEnabled()) return Promise.resolve({ ok: false, skipped: true, error: 'Chưa gắn link Apps Script.' });
            var tid = String(topicObj.id);
            return runSerializedForTopic(tid, function () {
                return pushSingleTopicWithImages(topicObj).then(function (tRes) {
                    if (!tRes || !tRes.ok) {
                        enqueueTopicSync(tid);
                        return { ok: false, topicId: tid, error: (tRes && tRes.error) || 'Không đẩy được nội dung đề lên Drive.' };
                    }
                    var libStep = _pubSyncChain.catch(function () { return null; }).then(function () {
                        return loadLibIndexFromDrive({ forceDrive: true }).catch(function () { return null; }).then(function (libRes) {
                            if (!isValidRemoteIndexRes(libRes)) {
                                return { ok: false, error: (libRes && libRes.error) || 'Không đọc được LIB_INDEX_V2 trên Drive — đã hủy ghi đè để tránh mất bài.' };
                            }
                            var rData = libRes.data;
                            var rTopics = rData.topics.slice();
                            var localFolders = getGlobalVarSafe('libraryFolders', []);
                            if ((!localFolders || !localFolders.length) && typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getFolders === 'function') {
                                localFolders = window.LTDLibBridge.getFolders();
                            }
                            var safeFolders = mergeFoldersProtectRemote(localFolders, Array.isArray(rData.folders) ? rData.folders : []);
                            var lightOne = buildLightLibIndex([topicObj], safeFolders, []).topics[0];
                            var idx = rTopics.findIndex(function (x) { return x && String(x.id) === tid; });
                            preserveRemoteDriveFolderId(lightOne, idx >= 0 ? rTopics[idx] : null);
                            if (!String(lightOne.driveFolderId || '').trim()) {
                                return { ok: false, error: 'Thiếu driveFolderId sau khi lưu đề lên Drive.' };
                            }
                            if (idx >= 0) rTopics[idx] = Object.assign({}, rTopics[idx], lightOne);
                            else rTopics.push(lightOne);
                            var nextDel = stripIdsFromDeleted(rData.deletedTopicIds, [tid]);
                            var nextLib = {
                                version: 'LIB_INDEX_V2',
                                updatedAt: Date.now(),
                                topics: rTopics,
                                folders: safeFolders,
                                deletedTopicIds: nextDel
                            };
                            return saveLibIndexToDrive(nextLib).then(function (idxRes) {
                                if (idxRes && idxRes.ok) {
                                    syncLocalDeletedIds(nextDel);
                                    var outbox = getTopicOutbox().filter(function (oid) { return String(oid) !== tid; });
                                    saveTopicOutbox(outbox);
                                }
                                return idxRes;
                            });
                        });
                    });
                    _pubSyncChain = libStep.catch(function () { return null; });
                    return libStep.then(function (idxRes) {
                        if (!idxRes || !idxRes.ok) {
                            enqueueTopicSync(tid);
                            return { ok: false, topicId: tid, libRes: idxRes, error: (idxRes && idxRes.error) || 'Không cập nhật được LIB_INDEX_V2.' };
                        }
                        return { ok: true, topicId: tid, driveFolderId: String(topicObj.driveFolderId || ''), images: tRes.images || 0 };
                    });
                });
            });
        },
        filterDriveBackedTopics: filterDriveBackedTopics,
        preserveRemoteDriveFolderId: preserveRemoteDriveFolderId,
        syncStudioArtifactsToCloud: function (topicObj) {
            if (!topicObj || !topicObj.id) return Promise.resolve({ ok: false, error: 'Thiếu topic.id.' });
            if (isGuestSandboxActive()) return Promise.resolve({ ok: true, guestLocalOnly: true, publishedSynced: false });
            if (!isGasEnabled()) return Promise.resolve({ ok: false, error: 'Chưa gắn link Apps Script.' });
            var tid = String(topicObj.id);
            /* [MT-125] Nối vào _topicPushChains[tid] để chờ autoPushTopicToDrive xong (nếu đang chạy), đảm bảo ghi đè đúng 1 thư mục */
            var coreSyncP = runSerializedForTopic(tid, function () {
                return saveTopicToDrive(topicObj).then(function (tRes) {
                    if (!tRes || !tRes.ok) return tRes || { ok: false, error: 'Không lưu được topic_<id>.json lên Drive.' };
                    /* [MT-108] Tuần tự hóa riêng bước đọc -> gộp -> ghi LIB_INDEX_V2 qua _pubSyncChain để tránh race condition; gọi publishTopicToDrive BÊN NGOÀI để tránh deadlock */
                    var libStep = _pubSyncChain.catch(function () { return null; }).then(function () {
                        return loadLibIndexFromDrive({ forceDrive: true }).catch(function () { return null; }).then(function (libRes) {
                            if (!isValidRemoteIndexRes(libRes)) {
                                return { ok: false, error: (libRes && libRes.error) || 'Không đọc được LIB_INDEX_V2 trên Drive — đã hủy ghi đè để tránh mất bài.' };
                            }
                            var rData = libRes.data;
                            var rTopics = rData.topics.slice();
                            var localFolders = getGlobalVarSafe('libraryFolders', []);
                            if ((!localFolders || !localFolders.length) && typeof window !== 'undefined' && window.LTDLibBridge && typeof window.LTDLibBridge.getFolders === 'function') {
                                localFolders = window.LTDLibBridge.getFolders();
                            }
                            var safeFolders = mergeFoldersProtectRemote(localFolders, Array.isArray(rData.folders) ? rData.folders : []);
                            var lightOne = buildLightLibIndex([topicObj], safeFolders, []).topics[0];
                            var idx = rTopics.findIndex(function (x) { return x && String(x.id) === tid; });
                            preserveRemoteDriveFolderId(lightOne, idx >= 0 ? rTopics[idx] : null);
                            if (String(lightOne.driveFolderId || '').trim()) {
                                if (idx >= 0) rTopics[idx] = Object.assign({}, rTopics[idx], lightOne);
                                else rTopics.push(lightOne);
                            }
                            var nextDel = stripIdsFromDeleted(rData.deletedTopicIds, [tid]);
                            var nextLib = {
                                version: 'LIB_INDEX_V2',
                                updatedAt: Date.now(),
                                topics: rTopics,
                                folders: safeFolders,
                                deletedTopicIds: nextDel
                            };
                            return saveLibIndexToDrive(nextLib).then(function (idxRes) {
                                if (idxRes && idxRes.ok) syncLocalDeletedIds(nextDel);
                                return idxRes;
                            });
                        });
                    });
                    _pubSyncChain = libStep.catch(function () { return null; });
                    return libStep.then(function (idxRes) {
                        if (!idxRes || !idxRes.ok) {
                            return { ok: false, libRes: idxRes, publishedSynced: false, error: (idxRes && idxRes.error) || 'Không cập nhật được LIB_INDEX_V2.' };
                        }
                        return { ok: true, libRes: idxRes, needPublish: !!topicObj.isPublished };
                    });
                });
            });
            return coreSyncP.then(function (res) {
                if (!res || !res.ok) return res;
                if (!res.needPublish) {
                    return { ok: true, libRes: res.libRes, publishedSynced: false };
                }
                return publishTopicToDrive(topicObj).then(function (pubRes) {
                    return { ok: !!(pubRes && pubRes.ok), libRes: res.libRes, pubRes: pubRes, publishedSynced: true };
                });
            });
        },
        syncTeacherPubStatusFromDrive: syncTeacherPubStatusFromDrive,
        pushAllPublishedToFbPool: pushAllPublishedToFbPool,
        pullPublishedForStudent: pullPublishedForStudent,
        waitForStudentSync: waitForStudentSync,
        isStudentSyncReady: function () { return _stuSyncDone; },
        safeLsSet: safeLsSet,
        ensureTopicLoadedFromDrive: ensureTopicLoadedFromDrive,
        embedSnippet: embedSnippet,
        EXPECTED_SHEETS: EXPECTED_SHEETS
    };
})();

// === [hs-auth-module] ===
/* ======================================================================
   [MT-20] TÀI KHOẢN HỌC SINH DO GIÁO VIÊN QUẢN LÝ TẬP TRUNG
   - Phía Học sinh: Ẩn hoàn toàn nút ĐĂNG KÍ, chỉ còn ĐĂNG NHẬP.
     Chưa có tài khoản / quên MK -> báo "Liên hệ Giáo viên để được cấp tài khoản".
   - Phía Giáo viên: Cấp hàng loạt từ Danh sách lớp / Excel (.xlsx/.csv),
     Reset mật khẩu, Khóa/Mở khóa, Xóa tài khoản, Xuất Excel danh sách gửi lớp,
     tự động đồng bộ lên cả Firebase (s/accounts) và Google Sheets (GasBridge).
   ====================================================================== */
(function () {
    'use strict';
    var LS_ACC = 'matrix_hs_accounts_v1';
    var view = 'login';
    var busy = false;
    var lastBatchCreated = [];

    function $(id) { return document.getElementById(id); }
    function show(id, on) { var el = $(id); if (el) el.classList.toggle('hidden', !on); }
    function api() { return (window.CloudSync && window.CloudSync.api) || null; }
    function cloudOn() { try { var a = api(); return !!(a && a.effStu()); } catch (e) { return false; } }

    function load() {
        try { var o = JSON.parse(localStorage.getItem(LS_ACC) || 'null'); if (o && o.users) return o; } catch (e) {}
        return { users: {} };
    }
    function save(o) { try { localStorage.setItem(LS_ACC, JSON.stringify(o)); return true; } catch (e) { return false; } }
    function normUser(u) { return String(u == null ? '' : u).normalize('NFC').trim().toLowerCase(); }
    function validUser(u) { return /^[a-z0-9._-]{3,30}$/.test(u); }
    function cleanText(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
    function noAccentSlug(s) {
        return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '');
    }
    function cloudKey(u) { return 'accounts/' + String(u).replace(/[.$#\[\]\/\u0000-\u001f\u007f]/g, '_'); }

    function rndSalt() {
        var a = 'abcdefghijklmnopqrstuvwxyz0123456789', out = '';
        try { var b = new Uint8Array(12); crypto.getRandomValues(b); for (var i = 0; i < 12; i++) out += a[b[i] % a.length]; }
        catch (e) { for (var j = 0; j < 12; j++) out += a[Math.floor(Math.random() * a.length)]; }
        return out;
    }
    function fallbackHash(str) {
        var h1 = 0x811c9dc5, h2 = 0x1b873593;
        for (var i = 0; i < str.length; i++) {
            var c = str.charCodeAt(i);
            h1 ^= c; h1 = Math.imul(h1, 0x01000193);
            h2 = Math.imul(h2 ^ c, 0x85ebca6b); h2 ^= h2 >>> 13;
        }
        return 'f' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
    }
    function hashPw(salt, pw) {
        var s = 'hs|' + salt + '|' + pw;
        try {
            if (window.crypto && crypto.subtle && window.TextEncoder) {
                return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (buf) {
                    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
                }).catch(function () { return fallbackHash(s); });
            }
        } catch (e) {}
        return Promise.resolve(fallbackHash(s));
    }

    function cloudGet(u) {
        var gasOn = !!(window.GasBridge && window.GasBridge.isGasEnabled && window.GasBridge.isGasEnabled());
        if (gasOn) {
            return window.GasBridge.getAccountFromGas(u).then(function (gr) { return gr && gr.ph && !gr.deleted ? gr : null; });
        }
        return cloudOn()
            ? api().req('GET', 's', cloudKey(u)).then(function (r) { return r && r.ph && !r.deleted ? r : null; }, function () { return null; })
            : Promise.resolve(null);
    }
    function cloudPut(u, rec) {
        var gasOn = !!(window.GasBridge && window.GasBridge.isGasEnabled && window.GasBridge.isGasEnabled());
        if (gasOn) {
            return window.GasBridge.saveAccountToGas(u, rec);
        }
        return cloudOn()
            ? api().req('PUT', 's', cloudKey(u), rec).then(function () { return true; }, function () { return false; })
            : Promise.resolve(false);
    }
    function findAccount(u) {
        var local = load().users[u];
        if (local && !local.deleted) return Promise.resolve(local);
        return cloudGet(u).then(function (r) {
            if (r && !r.deleted) { var db = load(); db.users[u] = r; save(db); return r; }
            return null;
        });
    }

    function setText(id, t) { var el = $(id); if (el) el.textContent = t; }
    function clearErr() { if (typeof clearLoginError === 'function') clearLoginError(); }
    function err(msg, input, box) { if (typeof showLoginError === 'function') showLoginError(msg, input, box); }
    function resetErrClass() {
        var el = $('login-error-msg'); if (el) el.className = 'hidden bg-red-50 border-2 border-red-300 text-red-600 rounded-xl px-3.5 py-2 text-xs font-black text-center shadow-sm';
    }
    function setBtn(txt, visible) {
        var b = $('login-submit-btn'); if (!b) return;
        b.textContent = txt;
        if (b.parentElement) b.parentElement.classList.toggle('hidden', !visible);
    }

    function showView(v, keepMsg) {
        var blockedReg = (v === 'register');
        view = 'login';
        if (!keepMsg) { clearErr(); resetErrClass(); }
        ['login-name-group', 'login-class-group', 'login-user-group', 'login-pass-group', 'login-pass2-group',
         'login-showpass-wrap', 'login-gv-greet', 'login-gv-blocked', 'login-gv-hint', 'login-reset-wrap', 'login-hs-menu', 'login-hs-back']
            .forEach(function (id) { show(id, false); });
        ['login-pass-input', 'login-pass2-input'].forEach(function (id) { var el = $(id); if (el) { el.value = ''; el.type = 'password'; } });
        var chk = $('login-showpass-check'); if (chk) chk.checked = false;
        var pi = $('login-pass-input');

        show('login-user-group', true);
        show('login-pass-group', true);
        show('login-showpass-wrap', true);
        setText('login-user-label', '2. Tên đăng nhập:');
        setText('login-pass-label', '3. Mật khẩu:');
        if (pi) pi.setAttribute('autocomplete', 'current-password');
        setBtn('ĐĂNG NHẬP ➜', true);
        setText('login-hero-title', 'ĐĂNG NHẬP HỌC SINH');
        if (blockedReg) {
            err('🔒 Tài khoản học sinh do Giáo viên cấp. Em hãy liên hệ Giáo viên!', $('login-user-input'), $('login-user-box'));
        }
        if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
            setTimeout(function () {
                var f = $('login-user-input');
                if (f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
            }, 60);
        }
    }

    function doLogin() {
        var ui = $('login-user-input'), pi = $('login-pass-input');
        var user = normUser(ui && ui.value), pass = pi ? pi.value : '';
        if (!user) return err('⚠️ Vui lòng nhập Tên đăng nhập!', ui, $('login-user-box'));
        if (!pass) return err('⚠️ Vui lòng nhập Mật khẩu!', pi, $('login-pass-box'));
        if (busy) return; busy = true; setBtn('ĐANG KIỂM TRA...', true);
        var bad = function (msg, el, box) { busy = false; setBtn('ĐĂNG NHẬP ➜', true); err(msg, el, box); };

        findAccount(user).then(function (acc) {
            if (!acc || acc.deleted) return bad('❌ Chưa có tài khoản "' + user + '". Em hãy liên hệ Giáo viên để được cấp tài khoản!', ui, $('login-user-box'));
            if (acc.locked) return bad('🔒 Tài khoản "' + user + '" đang tạm khóa. Em hãy liên hệ Giáo viên!', ui, $('login-user-box'));
            return hashPw(acc.salt, pass).then(function (ph) {
                if (ph !== acc.ph) { if (pi) pi.value = ''; return bad('❌ Mật khẩu chưa đúng. Nếu quên mật khẩu, em hãy liên hệ Giáo viên để đặt lại!', pi, $('login-pass-box')); }
                busy = false; setBtn('ĐĂNG NHẬP ➜', true);
                if (typeof finishLoginModal === 'function') finishLoginModal('HS', acc.name, acc.cls, acc.u);
            });
        }).catch(function () { bad('⚠️ Có lỗi khi đăng nhập, em thử lại nhé!'); });
    }

    function uniqueUsername(name, cls, usersMap) {
        var baseName = noAccentSlug(name) || 'hocsinh';
        var baseCls = noAccentSlug(cls);
        var base = baseCls ? (baseName + '_' + baseCls) : baseName;
        if (base.length > 26) base = base.slice(0, 26);
        if (!validUser(base)) base = ('hs_' + base).slice(0, 26);
        var cand = base, n = 2;
        while (usersMap[cand] && !usersMap[cand].deleted) {
            cand = base.slice(0, 24) + '_' + n;
            n++;
        }
        return cand;
    }

    function syncAccountsBoth() {
        return (window.GasBridge && window.GasBridge.isGasEnabled && window.GasBridge.isGasEnabled())
            ? window.GasBridge.syncAllAccountsToGas()
            : Promise.resolve({ ok: true });
    }

    function bulkCreate(rows, defaultPass) {
        var pass = String(defaultPass || '123456').trim();
        if (pass.length < 4) return Promise.resolve({ ok: false, error: 'Mật khẩu mặc định cần ít nhất 4 ký tự.' });
        var db = load();
        var list = Array.isArray(rows) ? rows : [];
        var created = [], skipped = [];
        var chain = Promise.resolve();

        list.forEach(function (row) {
            var name = cleanText(row && row.name);
            var cls = cleanText((row && row.cls) || '');
            if (!name) return;
            var reqUser = row && row.u ? normUser(row.u) : '';
            if (reqUser && db.users[reqUser] && !db.users[reqUser].deleted) {
                skipped.push({ name: name, cls: cls, u: reqUser, reason: 'Trùng tên đăng nhập' });
                return;
            }
            var user = (reqUser && validUser(reqUser)) ? reqUser : uniqueUsername(name, cls, db.users);
            db.users[user] = { u: user, name: name, cls: cls, salt: '', ph: '', ts: Date.now(), locked: false };
            chain = chain.then(function () {
                var salt = rndSalt();
                return hashPw(salt, pass).then(function (ph) {
                    var rec = { u: user, name: name, cls: cls, salt: salt, ph: ph, plainPw: pass, ts: Date.now(), locked: false };
                    db.users[user] = rec;
                    created.push({ u: user, name: name, cls: cls, defaultPass: pass });
                    return cloudPut(user, rec);
                });
            });
        });

        return chain.then(function () {
            save(db);
            lastBatchCreated = created.slice();
            return syncAccountsBoth().then(function () {
                return { ok: true, created: created, skipped: skipped };
            });
        });
    }

    function resetPassword(u, newPass) {
        var user = normUser(u), pass = String(newPass || '').trim();
        if (pass.length < 4) return Promise.resolve({ ok: false, error: 'Mật khẩu mới cần ít nhất 4 ký tự.' });
        var db = load(), acc = db.users[user];
        if (!acc || acc.deleted) return Promise.resolve({ ok: false, error: 'Không tìm thấy tài khoản.' });
        var salt = rndSalt();
        return hashPw(salt, pass).then(function (ph) {
            acc.salt = salt; acc.ph = ph; acc.plainPw = pass; acc.ts = Date.now();
            save(db);
            return cloudPut(user, acc).then(function () { return syncAccountsBoth(); }).then(function () { return { ok: true, u: user }; });
        });
    }

    function toggleLock(u) {
        var user = normUser(u), db = load(), acc = db.users[user];
        if (!acc || acc.deleted) return Promise.resolve({ ok: false, error: 'Không tìm thấy tài khoản.' });
        acc.locked = !acc.locked; acc.ts = Date.now();
        save(db);
        return cloudPut(user, acc).then(function () { return syncAccountsBoth(); }).then(function () { return { ok: true, u: user, locked: acc.locked }; });
    }

    function deleteAccount(u) {
        var user = normUser(u), db = load(), acc = db.users[user];
        if (!acc) return Promise.resolve({ ok: false, error: 'Không tìm thấy tài khoản.' });
        var tombstone = { u: user, name: acc.name, cls: acc.cls, salt: '', ph: '', deleted: true, ts: Date.now() };
        delete db.users[user];
        save(db);
        return cloudPut(user, tombstone).then(function () { return syncAccountsBoth(); }).then(function () { return { ok: true, u: user }; });
    }

    function listAccounts() {
        var users = load().users || {};
        return Object.keys(users).map(function (k) { return users[k]; })
            .filter(function (a) { return a && !a.deleted; })
            .sort(function (a, b) { return String(a.cls || '').localeCompare(String(b.cls || '')) || String(a.name || '').localeCompare(String(b.name || '')); });
    }

    function exportAccountsExcel(customRows, filterClass) {
        var clsFilter = String(filterClass || '').trim();
        var src = (Array.isArray(customRows) && customRows.length) ? customRows : listAccounts().map(function (a) {
            return { u: a.u, name: a.name, cls: a.cls, defaultPass: a.plainPw || '(Chưa lưu MK - hãy Reset MK)', status: a.locked ? 'Đang khóa' : 'Hoạt động' };
        });
        var rows = clsFilter ? src.filter(function (r) { return String(r.cls || '').trim().toLowerCase() === clsFilter.toLowerCase(); }) : src;
        if (!rows.length) return false;
        var aoa = [['STT', 'Họ và tên', 'Lớp', 'Tên đăng nhập', 'Mật khẩu', 'Trạng thái']];
        rows.forEach(function (r, idx) {
            aoa.push([idx + 1, r.name || '', r.cls || '', r.u || '', r.defaultPass || '(Chưa lưu MK - hãy Reset MK)', r.status || 'Hoạt động']);
        });
        var safeCls = clsFilter ? clsFilter.replace(/[^a-zA-Z0-9_-]+/g, '') : 'HS';
        var baseName = 'Danh_Sach_Tai_Khoan_' + (safeCls || 'HS');
        if (window.XLSX && XLSX.utils && XLSX.writeFile) {
            var wb = XLSX.utils.book_new();
            var ws = XLSX.utils.aoa_to_sheet(aoa);
            XLSX.utils.book_append_sheet(wb, ws, 'TaiKhoan_' + (safeCls || 'HS'));
            XLSX.writeFile(wb, baseName + '.xlsx');
            return true;
        }
        var csv = '\uFEFF' + aoa.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = baseName + '.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        return true;
    }

    function getClassesSafe() {
        try {
            if (window.LTDLibBridge && typeof window.LTDLibBridge.getClasses === 'function') return window.LTDLibBridge.getClasses();
            if (window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function') {
                var c = window.LTDLibBridge.getVar('classesData');
                if (Array.isArray(c)) return c;
            }
        } catch (e) {}
        return [];
    }

    function escH(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
    }

    function openManager(preselectCls) {
        try {
            if (window.LTDLibBridge && typeof window.LTDLibBridge.getVar === 'function' && window.LTDLibBridge.getVar('isStudentMode')) {
                return;
            }
        } catch (e) {}
        var old = $('hs-acc-mgr-modal');
        if (old) old.remove();

        var ov = document.createElement('div');
        ov.id = 'hs-acc-mgr-modal';
        ov.style.cssText = 'position:fixed;inset:0;z-index:100005;background:rgba(15,23,42,.65);display:flex;align-items:center;justify-content:center;padding:12px;font-family:"Segoe UI",system-ui,sans-serif';
        var classes = getClassesSafe();
        var clsOpts = '<option value="">-- Chọn lớp trong Quản lí lớp học --</option>' + classes.map(function (c) {
            return '<option value="' + escH(c.id) + '">' + escH(c.name || c.id) + ' (' + (Array.isArray(c.students) ? c.students.length : 0) + ' HS)</option>';
        }).join('');

        ov.innerHTML =
            '<div style="background:#fff;border-radius:18px;width:100%;max-width:860px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.3);overflow:hidden">' +
            '  <div style="padding:14px 18px;background:linear-gradient(90deg,#1e293b,#312e81);color:#fff;display:flex;justify-content:space-between;align-items:center">' +
            '    <div style="font-size:16px;font-weight:900">👥 QUẢN LÝ TÀI KHOẢN HỌC SINH (GIÁO VIÊN CẤP)</div>' +
            '    <button type="button" id="hs-mgr-close" style="background:rgba(255,255,255,.15);color:#fff;border:none;border-radius:8px;padding:4px 10px;font-weight:900;cursor:pointer">✕</button>' +
            '  </div>' +
            '  <div style="padding:14px 18px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:12px">' +
            '    <div style="padding:12px;border-radius:12px;background:#f8fafc;border:1.5px solid #cbd5e1">' +
            '      <div style="font-weight:900;color:#0f172a;margin-bottom:8px">1) Cấp hàng loạt từ Danh sách lớp hoặc file Excel (.xlsx/.csv)</div>' +
            '      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">' +
            '        <select id="hs-mgr-cls-sel" style="flex:1;min-width:200px;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:700">' + clsOpts + '</select>' +
            '        <input id="hs-mgr-cls-name" type="text" placeholder="Tên lớp (VD: 12A1)" style="width:140px;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:700">' +
            '        <input id="hs-mgr-def-pw" type="text" value="123456" placeholder="MK mặc định" style="width:130px;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-weight:700">' +
            '        <label style="padding:8px 12px;border-radius:8px;background:#0284c7;color:#fff;font-weight:800;font-size:13px;cursor:pointer">📄 Nạp Excel (.xlsx/.csv)<input id="hs-mgr-excel" type="file" accept=".xlsx,.xls,.csv" style="display:none"></label>' +
            '      </div>' +
            '      <textarea id="hs-mgr-bulk-txt" rows="4" style="width:100%;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:13px" placeholder="Mỗi dòng 1 học sinh: Họ và tên (hoặc Họ và tên | Lớp)..."></textarea>' +
            '      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px">' +
            '        <button type="button" id="hs-mgr-create-btn" style="padding:9px 14px;border-radius:10px;border:none;background:linear-gradient(90deg,#4f46e5,#2563eb);color:#fff;font-weight:900;cursor:pointer">⚡ Cấp tài khoản hàng loạt</button>' +
            '        <select id="hs-mgr-export-cls" style="padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:10px;font-weight:800;font-size:13px"></select>' +
            '        <button type="button" id="hs-mgr-export-btn" style="padding:9px 14px;border-radius:10px;border:none;background:#059669;color:#fff;font-weight:900;cursor:pointer">📥 Xuất Excel theo lớp</button>' +
            '        <span id="hs-mgr-status" style="font-size:13px;font-weight:800;color:#0369a1"></span>' +
            '      </div>' +
            '    </div>' +
            '    <div>' +
            '      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">' +
            '        <b style="color:#0f172a">2) Danh sách tài khoản đã cấp (<span id="hs-mgr-count">0</span>)</b>' +
            '        <input id="hs-mgr-search" type="text" placeholder="🔍 Tìm tên, lớp, username..." style="width:240px;padding:6px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:13px">' +
            '      </div>' +
            '      <div id="hs-mgr-list" style="border:1.5px solid #e2e8f0;border-radius:10px;max-height:260px;overflow:auto"></div>' +
            '    </div>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(ov);

        function renderList() {
            var q = noAccentSlug(($('hs-mgr-search') && $('hs-mgr-search').value) || '');
            var clsFilter = ($('hs-mgr-export-cls') && $('hs-mgr-export-cls').value) || '';
            var all = listAccounts();
            var byCls = clsFilter ? all.filter(function (a) { return String(a.cls || '').trim().toLowerCase() === clsFilter.toLowerCase(); }) : all;
            var cntEl = $('hs-mgr-count'); if (cntEl) cntEl.textContent = String(byCls.length);
            var filtered = byCls.filter(function (a) {
                if (!q) return true;
                return noAccentSlug(a.name + a.cls + a.u).indexOf(q) >= 0;
            });
            var box = $('hs-mgr-list');
            if (!box) return;
            if (!filtered.length) {
                box.innerHTML = '<div style="padding:16px;text-align:center;color:#64748b;font-weight:700">Chưa có tài khoản học sinh nào.</div>';
                return;
            }
            box.innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:13px">' +
                '<thead><tr style="background:#f1f5f9;text-align:left"><th style="padding:8px">Họ và tên</th><th style="padding:8px">Lớp</th><th style="padding:8px">Tên đăng nhập</th><th style="padding:8px">Trạng thái</th><th style="padding:8px">Thao tác</th></tr></thead><tbody>' +
                filtered.map(function (a) {
                    return '<tr style="border-top:1px solid #e2e8f0">' +
                        '<td style="padding:7px 8px;font-weight:700">' + escH(a.name) + '</td>' +
                        '<td style="padding:7px 8px">' + escH(a.cls || '') + '</td>' +
                        '<td style="padding:7px 8px;font-family:monospace;font-weight:800;color:#1d4ed8">' + escH(a.u) + '</td>' +
                        '<td style="padding:7px 8px">' + (a.locked ? '<span style="color:#b91c1c;font-weight:800">🔒 Đã khóa</span>' : '<span style="color:#047857;font-weight:800">✅ Hoạt động</span>') + '</td>' +
                        '<td style="padding:7px 8px;display:flex;gap:4px;flex-wrap:wrap">' +
                        '  <button type="button" data-act="reset" data-u="' + escH(a.u) + '" style="padding:4px 8px;border:none;border-radius:6px;background:#e0e7ff;color:#3730a3;font-weight:800;cursor:pointer">🔑 Reset MK</button>' +
                        '  <button type="button" data-act="lock" data-u="' + escH(a.u) + '" style="padding:4px 8px;border:none;border-radius:6px;background:#fef3c7;color:#92400e;font-weight:800;cursor:pointer">' + (a.locked ? '🔓 Mở' : '🔒 Khóa') + '</button>' +
                        '  <button type="button" data-act="del" data-u="' + escH(a.u) + '" style="padding:4px 8px;border:none;border-radius:6px;background:#fee2e2;color:#b91c1c;font-weight:800;cursor:pointer">🗑️ Xóa</button>' +
                        '</td></tr>';
                }).join('') + '</tbody></table>';
        }

        $('hs-mgr-close').onclick = function () { ov.remove(); };
        $('hs-mgr-search').oninput = renderList;
        $('hs-mgr-cls-sel').onchange = function (e) {
            var cid = e.target.value;
            var clsObj = classes.find(function (c) { return c && c.id === cid; });
            if (!clsObj) return;
            $('hs-mgr-cls-name').value = clsObj.name || '';
            var lines = (clsObj.students || []).map(function (s) { return (s && s.name) ? s.name : ''; }).filter(Boolean);
            $('hs-mgr-bulk-txt').value = lines.join('\n');
        };
        $('hs-mgr-excel').onchange = function (e) {
            var f = e.target.files && e.target.files[0];
            if (!f || !window.XLSX) return;
            var reader = new FileReader();
            reader.onload = function (ev) {
                try {
                    var wb = XLSX.read(ev.target.result, { type: 'array' });
                    var ws = wb.Sheets[wb.SheetNames[0]];
                    var rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
                    var lines = [];
                    rows.forEach(function (r, idx) {
                        if (!Array.isArray(r) || !r.length) return;
                        var c0 = cleanText(r[0]), c1 = cleanText(r[1]);
                        if (idx === 0 && /ho.*ten|stt/i.test(noAccentSlug(c0))) return;
                        var name = (/^\d+$/.test(c0) && c1) ? c1 : c0;
                        var cls = (/^\d+$/.test(c0) && r[2]) ? cleanText(r[2]) : c1;
                        if (name) lines.push(cls ? (name + ' | ' + cls) : name);
                    });
                    $('hs-mgr-bulk-txt').value = lines.join('\n');
                    $('hs-mgr-status').textContent = '✓ Đã nạp ' + lines.length + ' dòng từ Excel.';
                } catch (err2) {
                    $('hs-mgr-status').textContent = '❌ Không đọc được file Excel.';
                }
            };
            reader.readAsArrayBuffer(f);
        };
        $('hs-mgr-create-btn').onclick = function () {
            var raw = $('hs-mgr-bulk-txt').value || '';
            var defCls = cleanText($('hs-mgr-cls-name').value);
            var defPw = ($('hs-mgr-def-pw').value || '123456').trim();
            var rows = raw.split(/\r?\n/).map(function (ln) {
                var parts = ln.split('|').map(cleanText);
                if (!parts[0]) return null;
                return { name: parts[0], cls: parts[1] || defCls };
            }).filter(Boolean);
            if (!rows.length) { $('hs-mgr-status').textContent = '⚠️ Chưa có danh sách học sinh.'; return; }
            $('hs-mgr-status').textContent = '⏳ Đang tạo & đồng bộ tài khoản...';
            bulkCreate(rows, defPw).then(function (res) {
                if (res.ok) {
                    $('hs-mgr-status').textContent = '✅ Đã cấp ' + res.created.length + ' tài khoản (MK: ' + defPw + ').';
                    renderList();
                } else {
                    $('hs-mgr-status').textContent = '❌ ' + (res.error || 'Lỗi tạo tài khoản.');
                }
            });
        };
        function refreshExportClsOpts(preferCls) {
            var sel = $('hs-mgr-export-cls');
            if (!sel) return;
            var prev = preferCls || sel.value || '';
            var set = {};
            listAccounts().forEach(function (a) { if (a && a.cls) set[String(a.cls).trim()] = 1; });
            getClassesSafe().forEach(function (c) { if (c && c.name) set[String(c.name).trim()] = 1; });
            var names = Object.keys(set).sort();
            sel.innerHTML = '<option value="">Tất cả các lớp</option>' + names.map(function (n) {
                return '<option value="' + escH(n) + '">' + escH(n) + '</option>';
            }).join('');
            if (prev && names.indexOf(prev) >= 0) sel.value = prev;
        }
        refreshExportClsOpts(preselectCls || '');
        if ($('hs-mgr-export-cls')) $('hs-mgr-export-cls').onchange = function () { renderList(); };
        $('hs-mgr-export-btn').onclick = function () {
            var clsVal = ($('hs-mgr-export-cls') && $('hs-mgr-export-cls').value) || '';
            var ok = exportAccountsExcel(null, clsVal);
            if (!ok && $('hs-mgr-status')) $('hs-mgr-status').textContent = '⚠️ Lớp đã chọn chưa có tài khoản nào để xuất.';
        };
        $('hs-mgr-list').onclick = function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('button[data-act]') : null;
            if (!btn) return;
            var act = btn.getAttribute('data-act'), u = btn.getAttribute('data-u');
            if (act === 'reset') {
                var np = prompt('Nhập mật khẩu mới cho "' + u + '" (tối thiểu 4 ký tự):', '123456');
                if (np) resetPassword(u, np).then(function () { $('hs-mgr-status').textContent = '✅ Đã đổi mật khẩu cho ' + u; });
            } else if (act === 'lock') {
                toggleLock(u).then(function (r) { renderList(); $('hs-mgr-status').textContent = r.locked ? '🔒 Đã khóa ' + u : '🔓 Đã mở khóa ' + u; });
            } else if (act === 'del') {
                if (confirm('Xóa tài khoản "' + u + '"?')) deleteAccount(u).then(function () { renderList(); $('hs-mgr-status').textContent = '🗑️ Đã xóa ' + u; });
            }
        };
        renderList();
    }

    function verifyAccount(userRaw, passRaw) {
        var u = normUser(userRaw), pass = String(passRaw || '');
        if (!u) return Promise.resolve({ ok: false, error: '⚠️ Vui lòng nhập Tên đăng nhập!' });
        if (!pass) return Promise.resolve({ ok: false, error: '⚠️ Vui lòng nhập Mật khẩu!' });
        return findAccount(u).then(function (acc) {
            if (!acc || acc.deleted) return { ok: false, error: '❌ Chưa có tài khoản "' + u + '". Em hãy liên hệ Giáo viên!' };
            if (acc.locked) return { ok: false, error: '🔒 Tài khoản "' + u + '" đang tạm khóa. Em hãy liên hệ Giáo viên!' };
            return hashPw(acc.salt, pass).then(function (ph) {
                if (ph !== acc.ph) return { ok: false, error: '❌ Mật khẩu chưa đúng!' };
                return { ok: true, acc: { u: acc.u, name: acc.name, cls: acc.cls || '' } };
            });
        }).catch(function () {
            return { ok: false, error: '⚠️ Có lỗi khi kiểm tra tài khoản!' };
        });
    }

    window.HSAuth = {
        view: function () { return view; },
        verify: verifyAccount,
        show: showView,
        submit: function () { doLogin(); },
        hasAccount: function (u) { var a = load().users[normUser(u)]; return !!(a && !a.deleted); },
        get: function (u) { var a = load().users[normUser(u)]; return (a && !a.deleted) ? a : null; },
        list: listAccounts,
        exportAccountsExcel: exportAccountsExcel,
        bulkCreate: bulkCreate,
        resetPassword: resetPassword,
        toggleLock: toggleLock,
        deleteAccount: deleteAccount,
        listAccounts: listAccounts,
        exportAccountsExcel: exportAccountsExcel,
        openManager: openManager
    };
    window.hsAuthShow = showView;
})();
/* [MT-86] Chặn Khách HS mở Lớp học & đồng bộ GuestMode */
(function () {
    document.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('#btn-student-class') : null;
        if (b && window.GuestMode && GuestMode.is && GuestMode.is()) {
            e.preventDefault(); e.stopImmediatePropagation();
            GuestMode.requireLogin('class');
        }
    }, true);
})();