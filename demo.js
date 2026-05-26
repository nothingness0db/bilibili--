// ==UserScript==
// @name         B站动态抓取与AI画像分析
// @namespace    https://github.com/bili-dynamic-crawler
// @version      3.0.0
// @description  抓取B站用户动态，调用AI生成成分鉴定与画像分析（中立/锐评/兴趣三种模式）
// @author       you
// @match        https://space.bilibili.com/*
// @match        https://www.bilibili.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @connect      api.bilibili.com
// @connect      api.openai.com
// @connect      api.deepseek.com
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    /* ============================================================
     * 配置 & 状态
     * ============================================================ */
    const STORAGE_KEY = 'bdc_ai_config_v2';
    const DEFAULT_CONFIG = {
        provider: 'deepseek',
        apiBase: 'https://api.deepseek.com/v1/chat/completions',
        apiKey: '',
        model: 'deepseek-chat',
        temperature: 0.7,
    };

    const PROVIDER_PRESETS = {
        deepseek: {
            label: 'DeepSeek',
            apiBase: 'https://api.deepseek.com/v1/chat/completions',
            model: 'deepseek-chat',
        },
        openai: {
            label: 'OpenAI',
            apiBase: 'https://api.openai.com/v1/chat/completions',
            model: 'gpt-4o-mini',
        },
        kimi: {
            label: 'Kimi (Moonshot)',
            apiBase: 'https://api.moonshot.cn/v1/chat/completions',
            model: 'moonshot-v1-8k',
        },
        custom: {
            label: '自定义 (OpenAI 兼容)',
            apiBase: '',
            model: '',
        },
    };

    const AI_CONFIG = Object.assign({}, DEFAULT_CONFIG, loadConfig());
    let allItems = [];
    let isCrawling = false;

    function loadConfig() {
        try {
            const raw = (typeof GM_getValue === 'function')
                ? GM_getValue(STORAGE_KEY, null)
                : localStorage.getItem(STORAGE_KEY);
            return raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
        } catch (e) { return {}; }
    }
    function saveConfig() {
        const data = JSON.stringify(AI_CONFIG);
        if (typeof GM_setValue === 'function') GM_setValue(STORAGE_KEY, data);
        else localStorage.setItem(STORAGE_KEY, data);
    }

    /* ============================================================
     * 样式
     * ============================================================ */
    const STYLE = `
    #bili-dynamic-crawler, #bili-dynamic-crawler * { box-sizing: border-box; }
    #bili-dynamic-crawler {
        position: fixed; top: 72px; right: 20px; width: 380px;
        max-height: calc(100vh - 100px); display: flex; flex-direction: column;
        background: #ffffff; border-radius: 14px;
        box-shadow: 0 12px 40px rgba(0,0,0,.12), 0 2px 8px rgba(0,0,0,.06);
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif;
        font-size: 13px; color: #18191c; z-index: 999999;
        overflow: hidden; border: 1px solid #e3e5e7;
        transition: width .25s ease, height .25s ease, transform .25s ease, opacity .2s ease;
    }
    #bili-dynamic-crawler.bdc-collapsed { height: 48px; max-height: 48px; }
    #bili-dynamic-crawler.bdc-collapsed .bdc-body { display: none; }
    #bili-dynamic-crawler .bdc-header {
        background: linear-gradient(135deg, #00aeec 0%, #0085c1 100%);
        color: #fff; padding: 12px 14px; font-size: 14px; font-weight: 600;
        display: flex; align-items: center; justify-content: space-between;
        flex-shrink: 0; cursor: move; user-select: none;
    }
    #bili-dynamic-crawler .bdc-title { display: flex; align-items: center; gap: 8px; }
    #bili-dynamic-crawler .bdc-logo {
        width: 22px; height: 22px; border-radius: 6px;
        background: rgba(255,255,255,.2); display: flex; align-items: center; justify-content: center;
        font-size: 13px;
    }
    #bili-dynamic-crawler .bdc-head-actions { display: flex; gap: 4px; }
    #bili-dynamic-crawler .bdc-icon-btn {
        width: 26px; height: 26px; border-radius: 6px; border: 0; cursor: pointer;
        background: rgba(255,255,255,.15); color: #fff; font-size: 14px;
        display: flex; align-items: center; justify-content: center;
        transition: background .15s;
    }
    #bili-dynamic-crawler .bdc-icon-btn:hover { background: rgba(255,255,255,.3); }

    #bili-dynamic-crawler .bdc-body {
        padding: 14px; overflow-y: auto; flex: 1;
        display: flex; flex-direction: column; gap: 12px;
    }
    #bili-dynamic-crawler .bdc-body::-webkit-scrollbar { width: 6px; }
    #bili-dynamic-crawler .bdc-body::-webkit-scrollbar-thumb { background: #d9dde1; border-radius: 3px; }

    #bili-dynamic-crawler .bdc-section { display: flex; flex-direction: column; gap: 8px; }
    #bili-dynamic-crawler .bdc-section-title {
        font-size: 11px; font-weight: 600; color: #61666d;
        text-transform: uppercase; letter-spacing: .5px;
    }

    #bili-dynamic-crawler .bdc-input-row { display: flex; gap: 6px; align-items: center; }
    #bili-dynamic-crawler input[type="text"],
    #bili-dynamic-crawler input[type="number"],
    #bili-dynamic-crawler input[type="password"],
    #bili-dynamic-crawler select,
    #bili-dynamic-crawler textarea {
        width: 100%; padding: 8px 10px; border-radius: 8px;
        border: 1px solid #e3e5e7; background: #f6f7f8;
        font-size: 13px; color: #18191c; outline: none;
        transition: border-color .15s, background .15s;
        font-family: inherit;
    }
    #bili-dynamic-crawler input:focus,
    #bili-dynamic-crawler select:focus,
    #bili-dynamic-crawler textarea:focus {
        border-color: #00aeec; background: #fff;
    }

    #bili-dynamic-crawler .bdc-btn {
        padding: 8px 14px; border-radius: 8px; border: 0; cursor: pointer;
        font-size: 13px; font-weight: 500;
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        transition: transform .1s, box-shadow .15s, background .15s, opacity .15s;
        white-space: nowrap;
    }
    #bili-dynamic-crawler .bdc-btn:active { transform: translateY(1px); }
    #bili-dynamic-crawler .bdc-btn:disabled { opacity: .5; cursor: not-allowed; }
    #bili-dynamic-crawler .bdc-btn-primary { background: #00aeec; color: #fff; }
    #bili-dynamic-crawler .bdc-btn-primary:hover:not(:disabled) { background: #0095cf; }
    #bili-dynamic-crawler .bdc-btn-ghost { background: #f1f2f3; color: #18191c; }
    #bili-dynamic-crawler .bdc-btn-ghost:hover:not(:disabled) { background: #e3e5e7; }
    #bili-dynamic-crawler .bdc-btn-danger { background: #f56c6c; color: #fff; }
    #bili-dynamic-crawler .bdc-btn-danger:hover:not(:disabled) { background: #e85a5a; }

    #bili-dynamic-crawler .bdc-btn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

    #bili-dynamic-crawler .bdc-status {
        background: #f6f7f8; border-radius: 8px; padding: 10px;
        font-size: 12px; color: #61666d; min-height: 36px;
        display: flex; align-items: center; gap: 8px;
    }
    #bili-dynamic-crawler .bdc-stat-grid {
        display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
    }
    #bili-dynamic-crawler .bdc-stat {
        background: #f6f7f8; border-radius: 8px; padding: 8px;
        text-align: center;
    }
    #bili-dynamic-crawler .bdc-stat-num {
        font-size: 18px; font-weight: 700; color: #00aeec; line-height: 1.1;
    }
    #bili-dynamic-crawler .bdc-stat-label {
        font-size: 11px; color: #9499a0; margin-top: 2px;
    }

    #bili-dynamic-crawler .bdc-log {
        background: #f6f7f8; border-radius: 8px; padding: 8px 10px;
        font-size: 11px; max-height: 110px; overflow-y: auto;
        font-family: ui-monospace, SFMono-Regular, "SF Mono", Consolas, monospace;
        line-height: 1.55;
    }
    #bili-dynamic-crawler .bdc-log-line { word-break: break-all; }
    #bili-dynamic-crawler .bdc-log-info { color: #61666d; }
    #bili-dynamic-crawler .bdc-log-success { color: #5cb85c; }
    #bili-dynamic-crawler .bdc-log-warn { color: #e6a23c; }
    #bili-dynamic-crawler .bdc-log-error { color: #f56c6c; }

    /* ---------- Modal ---------- */
    .bdc-modal-mask {
        position: fixed; inset: 0; z-index: 1000000;
        background: rgba(0,0,0,.45); backdrop-filter: blur(4px);
        display: flex; align-items: center; justify-content: center;
        animation: bdcFade .15s ease;
    }
    @keyframes bdcFade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes bdcPop { from { transform: scale(.96); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    .bdc-modal {
        background: #fff; border-radius: 16px; width: min(560px, 92vw);
        max-height: 88vh; display: flex; flex-direction: column;
        box-shadow: 0 20px 60px rgba(0,0,0,.25);
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 13px; color: #18191c; overflow: hidden;
        animation: bdcPop .18s ease;
    }
    .bdc-modal-header {
        padding: 18px 22px; border-bottom: 1px solid #f1f2f3;
        display: flex; align-items: center; justify-content: space-between;
    }
    .bdc-modal-title { font-size: 16px; font-weight: 600; }
    .bdc-modal-sub { font-size: 12px; color: #9499a0; margin-top: 2px; }
    .bdc-modal-close {
        width: 30px; height: 30px; border-radius: 8px; border: 0; cursor: pointer;
        background: #f6f7f8; color: #61666d; font-size: 18px;
        display: flex; align-items: center; justify-content: center;
    }
    .bdc-modal-close:hover { background: #e3e5e7; color: #18191c; }
    .bdc-modal-body {
        padding: 18px 22px; overflow-y: auto; flex: 1;
        display: flex; flex-direction: column; gap: 16px;
    }
    .bdc-modal-footer {
        padding: 14px 22px; border-top: 1px solid #f1f2f3;
        display: flex; justify-content: flex-end; gap: 8px; background: #fafbfc;
    }
    .bdc-field { display: flex; flex-direction: column; gap: 6px; }
    .bdc-label {
        font-size: 12px; font-weight: 500; color: #18191c;
        display: flex; align-items: center; justify-content: space-between;
    }
    .bdc-label-hint { font-size: 11px; color: #9499a0; font-weight: 400; }
    .bdc-modal input, .bdc-modal select, .bdc-modal textarea {
        width: 100%; padding: 9px 12px; border-radius: 9px;
        border: 1px solid #e3e5e7; background: #fff;
        font-size: 13px; color: #18191c; outline: none;
        transition: border-color .15s, box-shadow .15s;
        font-family: inherit;
    }
    .bdc-modal input:focus, .bdc-modal select:focus, .bdc-modal textarea:focus {
        border-color: #00aeec; box-shadow: 0 0 0 3px rgba(0,174,236,.12);
    }
    .bdc-provider-tabs {
        display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;
    }
    .bdc-provider-tab {
        padding: 9px 6px; border-radius: 9px; border: 1px solid #e3e5e7;
        background: #fff; cursor: pointer; text-align: center;
        font-size: 12px; color: #61666d;
        transition: all .15s;
    }
    .bdc-provider-tab:hover { border-color: #00aeec; color: #00aeec; }
    .bdc-provider-tab.active {
        background: #e8f7fd; border-color: #00aeec; color: #0085c1; font-weight: 600;
    }
    .bdc-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .bdc-pwd-wrap { position: relative; }
    .bdc-pwd-wrap input { padding-right: 64px; }
    .bdc-pwd-toggle {
        position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
        background: transparent; border: 0; cursor: pointer; color: #61666d;
        font-size: 11px; padding: 4px 8px; border-radius: 6px;
    }
    .bdc-pwd-toggle:hover { background: #f1f2f3; }
    .bdc-test-result {
        padding: 10px 12px; border-radius: 9px; font-size: 12px;
        display: none; align-items: flex-start; gap: 8px;
    }
    .bdc-test-result.show { display: flex; }
    .bdc-test-result.ok { background: #e8f7e8; color: #2d8a2d; }
    .bdc-test-result.err { background: #fdecec; color: #c0392b; }

    /* ---------- Toast ---------- */
    .bdc-toast-host {
        position: fixed; top: 24px; left: 50%; transform: translateX(-50%);
        z-index: 1000001; display: flex; flex-direction: column; gap: 8px;
        pointer-events: none;
    }
    .bdc-toast {
        background: #18191c; color: #fff; padding: 10px 16px; border-radius: 10px;
        font-size: 13px; box-shadow: 0 8px 24px rgba(0,0,0,.2);
        animation: bdcToastIn .25s ease;
        max-width: 80vw;
    }
    .bdc-toast.success { background: #2d8a2d; }
    .bdc-toast.error { background: #c0392b; }
    .bdc-toast.warn { background: #c97a16; }
    @keyframes bdcToastIn {
        from { transform: translateY(-12px); opacity: 0; }
        to { transform: translateY(0); opacity: 1; }
    }

    /* ---------- Report panel ---------- */
    .bdc-report-mask {
        position: fixed; inset: 0; z-index: 1000000;
        background: rgba(0,0,0,.45); backdrop-filter: blur(4px);
        display: flex; align-items: center; justify-content: center;
    }
    .bdc-report {
        background: #fff; border-radius: 16px; width: min(640px, 92vw);
        max-height: 88vh; display: flex; flex-direction: column;
        box-shadow: 0 20px 60px rgba(0,0,0,.25); overflow: hidden;
        animation: bdcPop .18s ease;
    }
    .bdc-report-header {
        padding: 16px 22px; background: linear-gradient(135deg, #00aeec 0%, #fb7299 100%);
        color: #fff; display: flex; align-items: center; justify-content: space-between;
    }
    .bdc-report-body {
        padding: 22px; overflow-y: auto; flex: 1;
        line-height: 1.75; font-size: 14px; color: #18191c;
    }
    .bdc-report-body h3 {
        margin: 18px 0 8px; font-size: 15px; font-weight: 700;
        padding-bottom: 6px; border-bottom: 1px solid #f1f2f3;
    }
    .bdc-report-body h3:first-child { margin-top: 0; }
    .bdc-report-body ul { margin: 8px 0; padding-left: 22px; }
    .bdc-report-body li { margin: 4px 0; }
    .bdc-report-body strong { color: #00aeec; }
    .bdc-report-body code {
        background: #f6f7f8; padding: 1px 6px; border-radius: 4px; font-size: 12px;
    }
    .bdc-report-footer {
        padding: 12px 22px; border-top: 1px solid #f1f2f3; background: #fafbfc;
        display: flex; justify-content: flex-end; gap: 8px;
    }

    /* ---------- Floating reopener ---------- */
    .bdc-fab {
        position: fixed; top: 100px; right: 20px; z-index: 999998;
        width: 48px; height: 48px; border-radius: 50%; cursor: pointer;
        background: linear-gradient(135deg, #00aeec 0%, #fb7299 100%);
        color: #fff; border: 0; font-size: 22px;
        box-shadow: 0 8px 24px rgba(0,0,0,.18);
        display: none; align-items: center; justify-content: center;
        transition: transform .15s;
    }
    .bdc-fab:hover { transform: scale(1.06); }
    `;

    if (typeof GM_addStyle === 'function') GM_addStyle(STYLE);
    else { const s = document.createElement('style'); s.textContent = STYLE; document.head.appendChild(s); }

    /* ============================================================
     * Toast
     * ============================================================ */
    let toastHost;
    function toast(msg, type = '') {
        if (!toastHost) {
            toastHost = document.createElement('div');
            toastHost.className = 'bdc-toast-host';
            document.body.appendChild(toastHost);
        }
        const el = document.createElement('div');
        el.className = 'bdc-toast' + (type ? ' ' + type : '');
        el.textContent = msg;
        toastHost.appendChild(el);
        setTimeout(() => {
            el.style.transition = 'opacity .25s, transform .25s';
            el.style.opacity = '0';
            el.style.transform = 'translateY(-8px)';
            setTimeout(() => el.remove(), 260);
        }, 2400);
    }

    /* ============================================================
     * Panel UI
     * ============================================================ */
    let panel, logEl, statusEl, statTotalEl, statTypesEl, statTimeEl;
    let fab;

    function buildPanel() {
        panel = document.createElement('div');
        panel.id = 'bili-dynamic-crawler';
        panel.innerHTML = `
            <div class="bdc-header" id="bdc-header">
                <div class="bdc-title">
                    <div class="bdc-logo">B</div>
                    <span>动态抓取 · AI 画像</span>
                </div>
                <div class="bdc-head-actions">
                    <button class="bdc-icon-btn" data-act="settings" title="API 设置">⚙</button>
                    <button class="bdc-icon-btn" data-act="collapse" title="折叠">—</button>
                    <button class="bdc-icon-btn" data-act="close" title="关闭">×</button>
                </div>
            </div>
            <div class="bdc-body">
                <div class="bdc-section">
                    <div class="bdc-section-title">目标用户</div>
                    <div class="bdc-input-row">
                        <input type="text" id="bdc-uid" placeholder="UID (默认当前页面)" />
                    </div>
                </div>

                <div class="bdc-section">
                    <div class="bdc-section-title">抓取设置</div>
                    <div class="bdc-input-row">
                        <input type="number" id="bdc-max-pages" min="1" max="50" value="5" placeholder="最大页数" style="width:50%" />
                        <select id="bdc-host-mid" style="width:50%">
                            <option value="self">当前用户</option>
                            <option value="auto">自动检测</option>
                        </select>
                    </div>
                </div>

                <div class="bdc-section">
                    <div class="bdc-section-title">操作</div>
                    <div class="bdc-btn-grid">
                        <button class="bdc-btn bdc-btn-primary" data-act="crawl">开始抓取</button>
                        <button class="bdc-btn bdc-btn-ghost" data-act="stop">停止</button>
                    </div>
                </div>

                <div class="bdc-section">
                    <div class="bdc-section-title">AI 分析</div>
                    <select id="bdc-mode" style="margin-bottom:6px"></select>
                    <div class="bdc-btn-grid">
                        <button class="bdc-btn bdc-btn-primary" data-act="analyze">开始分析</button>
                        <button class="bdc-btn bdc-btn-ghost" data-act="export">导出 JSON</button>
                    </div>
                </div>

                <div class="bdc-section">
                    <div class="bdc-section-title">统计</div>
                    <div class="bdc-stat-grid">
                        <div class="bdc-stat"><div class="bdc-stat-num" id="bdc-stat-total">0</div><div class="bdc-stat-label">条数</div></div>
                        <div class="bdc-stat"><div class="bdc-stat-num" id="bdc-stat-types">0</div><div class="bdc-stat-label">类型</div></div>
                        <div class="bdc-stat"><div class="bdc-stat-num" id="bdc-stat-time">—</div><div class="bdc-stat-label">活跃时段</div></div>
                    </div>
                </div>

                <div class="bdc-section">
                    <div class="bdc-section-title">日志</div>
                    <div class="bdc-log" id="bdc-log"></div>
                </div>
            </div>
        `;
        document.body.appendChild(panel);

        logEl = panel.querySelector('#bdc-log');
        statTotalEl = panel.querySelector('#bdc-stat-total');
        statTypesEl = panel.querySelector('#bdc-stat-types');
        statTimeEl = panel.querySelector('#bdc-stat-time');

        const modeSel = panel.querySelector('#bdc-mode');
        modeSel.innerHTML = Object.entries(PROMPT_MODES)
            .map(([k, v]) => `<option value="${k}">${v.label} — ${v.desc}</option>`).join('');
        modeSel.value = currentMode;
        modeSel.addEventListener('change', () => { currentMode = modeSel.value; });

        panel.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-act]');
            if (!btn) return;
            const act = btn.dataset.act;
            if (act === 'close') hidePanel();
            else if (act === 'collapse') panel.classList.toggle('bdc-collapsed');
            else if (act === 'settings') showAISettings();
            else if (act === 'crawl') startCrawl();
            else if (act === 'stop') stopCrawl();
            else if (act === 'analyze') analyzeWithAI();
            else if (act === 'export') exportData();
        });

        makeDraggable(panel, panel.querySelector('#bdc-header'));
        log('就绪，输入 UID 或在用户主页直接点击开始抓取', 'info');
    }

    function buildFab() {
        fab = document.createElement('button');
        fab.className = 'bdc-fab';
        fab.title = '打开抓取面板';
        fab.textContent = 'B';
        fab.addEventListener('click', showPanel);
        document.body.appendChild(fab);
    }

    function showPanel() {
        if (panel) panel.style.display = '';
        if (fab) fab.style.display = 'none';
    }
    function hidePanel() {
        if (panel) panel.style.display = 'none';
        if (fab) fab.style.display = 'flex';
    }

    function makeDraggable(el, handle) {
        let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
        handle.addEventListener('mousedown', (e) => {
            if (e.target.closest('button')) return;
            dragging = true;
            sx = e.clientX; sy = e.clientY;
            const r = el.getBoundingClientRect();
            ox = r.left; oy = r.top;
            el.style.right = 'auto';
            document.body.style.userSelect = 'none';
        });
        document.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            const nx = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, ox + e.clientX - sx));
            const ny = Math.max(8, Math.min(window.innerHeight - 60, oy + e.clientY - sy));
            el.style.left = nx + 'px';
            el.style.top = ny + 'px';
        });
        document.addEventListener('mouseup', () => {
            dragging = false;
            document.body.style.userSelect = '';
        });
    }

    /* ============================================================
     * 日志 / 状态
     * ============================================================ */
    function log(msg, type = 'info') {
        if (!logEl) return;
        const line = document.createElement('div');
        line.className = `bdc-log-line bdc-log-${type}`;
        const t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        line.textContent = `[${t}] ${msg}`;
        logEl.appendChild(line);
        logEl.scrollTop = logEl.scrollHeight;
        while (logEl.children.length > 200) logEl.removeChild(logEl.firstChild);
    }

    function updateStats() {
        if (!statTotalEl) return;
        statTotalEl.textContent = allItems.length;
        const typeSet = new Set(allItems.map(i => i.type));
        statTypesEl.textContent = typeSet.size;
        const slots = computeTimeSlots(allItems);
        const top = Object.entries(slots).sort((a, b) => b[1] - a[1])[0];
        statTimeEl.textContent = top && top[1] > 0 ? slots._labels[top[0]] : '—';
    }

    /* ============================================================
     * 抓取逻辑
     * ============================================================ */
    function getUidFromPage() {
        const m = location.pathname.match(/^\/(\d+)/);
        return m ? m[1] : '';
    }

    async function startCrawl() {
        if (isCrawling) { toast('正在抓取中', 'warn'); return; }
        const uidInput = panel.querySelector('#bdc-uid').value.trim();
        const uid = uidInput || getUidFromPage();
        if (!uid) { toast('请输入 UID 或在用户主页打开', 'error'); return; }
        const maxPages = Math.max(1, Math.min(50, +panel.querySelector('#bdc-max-pages').value || 5));

        isCrawling = true;
        allItems = [];
        updateStats();
        log(`开始抓取 UID=${uid}, 最多 ${maxPages} 页`, 'info');

        let offset = '';
        let page = 0;
        try {
            while (isCrawling && page < maxPages) {
                page++;
                const url = `https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?offset=${encodeURIComponent(offset)}&host_mid=${uid}`;
                log(`抓取第 ${page} 页…`, 'info');
                const json = await httpJSON(url);
                if (!json || json.code !== 0) {
                    log(`API 异常: ${json && json.message || 'unknown'}`, 'error');
                    break;
                }
                const data = json.data || {};
                const items = (data.items || []).map(normalizeItem);
                allItems.push(...items);
                updateStats();
                log(`+${items.length} 条 (总计 ${allItems.length})`, 'success');
                if (!data.has_more) { log('没有更多了', 'info'); break; }
                offset = data.offset || '';
                if (!offset) break;
                await sleep(600);
            }
        } catch (e) {
            log('抓取出错: ' + (e && e.message || e), 'error');
        } finally {
            isCrawling = false;
            log(`完成。共 ${allItems.length} 条`, 'success');
            toast(`抓取完成，共 ${allItems.length} 条`, 'success');
        }
    }

    function stopCrawl() {
        if (!isCrawling) return;
        isCrawling = false;
        log('已停止', 'warn');
    }

    function normalizeItem(it) {
        const modules = it.modules || {};
        const author = modules.module_author || {};
        const dyn = modules.module_dynamic || {};
        const stat = modules.module_stat || {};
        const text = (dyn.desc && dyn.desc.text) || '';
        const major = dyn.major || {};
        let extraText = '', partition = '', mediaTitle = '';
        if (major.archive) {
            mediaTitle = major.archive.title || '';
            extraText = mediaTitle;
            partition = major.archive.cover_left_text_2 || major.archive.badge && major.archive.badge.text || '';
        } else if (major.opus) {
            extraText = (major.opus.summary && major.opus.summary.text) || '';
            mediaTitle = (major.opus.title) || '';
        } else if (major.article) {
            mediaTitle = major.article.title || '';
            extraText = mediaTitle + ' ' + (major.article.desc || '');
        } else if (major.live || major.live_rcmd) {
            const lv = major.live || major.live_rcmd;
            mediaTitle = (lv.title || lv.content) || '';
            extraText = mediaTitle;
        }
        const isForward = it.type === 'DYNAMIC_TYPE_FORWARD';
        const origItem = isForward && it.orig ? normalizeItem(it.orig) : null;
        return {
            id: it.id_str,
            type: it.type,
            text: [text, extraText].filter(Boolean).join(' / '),
            raw_text: text,
            media_title: mediaTitle,
            partition,
            pub_ts: author.pub_ts || 0,
            pub_time: author.pub_time || '',
            is_forward: isForward,
            orig_type: origItem ? origItem.type : '',
            orig_text: origItem ? origItem.text : '',
            likes: (stat.like && stat.like.count) || 0,
            comments: (stat.comment && stat.comment.count) || 0,
            forwards: (stat.forward && stat.forward.count) || 0,
        };
    }

    function httpJSON(url) {
        return new Promise((resolve, reject) => {
            if (typeof GM_xmlhttpRequest === 'function') {
                GM_xmlhttpRequest({
                    method: 'GET', url,
                    headers: { 'Accept': 'application/json' },
                    onload: (r) => { try { resolve(JSON.parse(r.responseText)); } catch (e) { reject(e); } },
                    onerror: (e) => reject(e),
                });
            } else {
                fetch(url, { credentials: 'include' }).then(r => r.json()).then(resolve).catch(reject);
            }
        });
    }
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    /* ============================================================
     * 统计辅助
     * ============================================================ */
    function computeTimeSlots(items) {
        const slots = { morning: 0, afternoon: 0, evening: 0, night: 0 };
        const labels = { morning: '早晨', afternoon: '下午', evening: '晚上', night: '深夜' };
        for (const it of items) {
            if (!it.pub_ts) continue;
            const h = new Date(it.pub_ts * 1000).getHours();
            if (h >= 5 && h < 12) slots.morning++;
            else if (h >= 12 && h < 18) slots.afternoon++;
            else if (h >= 18 && h < 23) slots.evening++;
            else slots.night++;
        }
        slots._labels = labels;
        return slots;
    }

    function computeTypeCount(items) {
        const c = {};
        for (const it of items) c[it.type] = (c[it.type] || 0) + 1;
        return c;
    }

    /* ============================================================
     * 导出
     * ============================================================ */
    function exportData() {
        if (!allItems.length) { toast('没有数据可导出', 'warn'); return; }
        const blob = new Blob([JSON.stringify(allItems, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `bili_dynamics_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        toast('已导出', 'success');
    }

    /* ============================================================
     * AI 设置
     * ============================================================ */
    function showAISettings() {
        const mask = document.createElement('div');
        mask.className = 'bdc-modal-mask';
        mask.innerHTML = `
            <div class="bdc-modal" role="dialog">
                <div class="bdc-modal-header">
                    <div>
                        <div class="bdc-modal-title">AI 服务配置</div>
                        <div class="bdc-modal-sub">支持 OpenAI 兼容协议的服务</div>
                    </div>
                    <button class="bdc-modal-close" data-act="close">×</button>
                </div>
                <div class="bdc-modal-body">
                    <div class="bdc-field">
                        <div class="bdc-label">服务商<span class="bdc-label-hint">点击切换预设</span></div>
                        <div class="bdc-provider-tabs" id="bdc-provider-tabs">
                            ${Object.entries(PROVIDER_PRESETS).map(([k, v]) =>
                                `<div class="bdc-provider-tab ${AI_CONFIG.provider === k ? 'active' : ''}" data-key="${k}">${v.label}</div>`
                            ).join('')}
                        </div>
                    </div>

                    <div class="bdc-field">
                        <div class="bdc-label">API Base<span class="bdc-label-hint">需以 /chat/completions 结尾</span></div>
                        <input type="text" id="bdc-api-base" value="${escAttr(AI_CONFIG.apiBase)}" placeholder="https://api.deepseek.com/v1/chat/completions" />
                    </div>

                    <div class="bdc-field">
                        <div class="bdc-label">API Key<span class="bdc-label-hint">本地存储，不上传</span></div>
                        <div class="bdc-pwd-wrap">
                            <input type="password" id="bdc-api-key" value="${escAttr(AI_CONFIG.apiKey)}" placeholder="sk-..." autocomplete="off" />
                            <button class="bdc-pwd-toggle" type="button" id="bdc-pwd-toggle">显示</button>
                        </div>
                    </div>

                    <div class="bdc-row-2">
                        <div class="bdc-field">
                            <div class="bdc-label">模型</div>
                            <input type="text" id="bdc-model" value="${escAttr(AI_CONFIG.model)}" placeholder="deepseek-chat" />
                        </div>
                        <div class="bdc-field">
                            <div class="bdc-label">Temperature<span class="bdc-label-hint">0 ~ 2</span></div>
                            <input type="number" id="bdc-temp" step="0.1" min="0" max="2" value="${AI_CONFIG.temperature}" />
                        </div>
                    </div>

                    <div class="bdc-test-result" id="bdc-test-result"></div>
                </div>
                <div class="bdc-modal-footer">
                    <button class="bdc-btn bdc-btn-ghost" id="bdc-test">测试连接</button>
                    <button class="bdc-btn bdc-btn-ghost" data-act="close">取消</button>
                    <button class="bdc-btn bdc-btn-primary" id="bdc-save">保存</button>
                </div>
            </div>
        `;
        document.body.appendChild(mask);

        const close = () => mask.remove();
        mask.addEventListener('click', (e) => {
            if (e.target === mask) close();
            if (e.target.dataset.act === 'close') close();
        });

        const tabs = mask.querySelector('#bdc-provider-tabs');
        tabs.addEventListener('click', (e) => {
            const tab = e.target.closest('.bdc-provider-tab');
            if (!tab) return;
            const key = tab.dataset.key;
            tabs.querySelectorAll('.bdc-provider-tab').forEach(t => t.classList.toggle('active', t === tab));
            const preset = PROVIDER_PRESETS[key];
            mask.querySelector('#bdc-api-base').value = preset.apiBase || '';
            mask.querySelector('#bdc-model').value = preset.model || '';
            AI_CONFIG.provider = key;
        });

        const pwd = mask.querySelector('#bdc-api-key');
        mask.querySelector('#bdc-pwd-toggle').addEventListener('click', () => {
            const showing = pwd.type === 'text';
            pwd.type = showing ? 'password' : 'text';
            mask.querySelector('#bdc-pwd-toggle').textContent = showing ? '显示' : '隐藏';
        });

        mask.querySelector('#bdc-test').addEventListener('click', async () => {
            const tmp = collectFromForm(mask);
            const res = mask.querySelector('#bdc-test-result');
            res.className = 'bdc-test-result show';
            res.textContent = '⏳ 正在测试…';
            try {
                await callAI('回复一个字: 1', tmp, 32);
                res.className = 'bdc-test-result show ok';
                res.textContent = '✓ 连接成功，API 配置可用';
            } catch (e) {
                res.className = 'bdc-test-result show err';
                res.textContent = '✗ ' + (e && e.message || e);
            }
        });

        mask.querySelector('#bdc-save').addEventListener('click', () => {
            Object.assign(AI_CONFIG, collectFromForm(mask));
            saveConfig();
            toast('配置已保存', 'success');
            close();
        });
    }

    function collectFromForm(root) {
        return {
            provider: AI_CONFIG.provider,
            apiBase: root.querySelector('#bdc-api-base').value.trim(),
            apiKey: root.querySelector('#bdc-api-key').value.trim(),
            model: root.querySelector('#bdc-model').value.trim(),
            temperature: parseFloat(root.querySelector('#bdc-temp').value) || 0.7,
        };
    }

    function escAttr(s) { return String(s == null ? '' : s).replace(/"/g, '&quot;'); }

    /* ============================================================
     * AI 调用 & 分析
     * ============================================================ */
    function callAI(prompt, cfg = AI_CONFIG, maxTokens = 1200) {
        return new Promise((resolve, reject) => {
            if (!cfg.apiBase || !cfg.apiKey) return reject(new Error('请先配置 API Base 与 API Key'));
            const body = JSON.stringify({
                model: cfg.model || 'deepseek-chat',
                messages: [{ role: 'user', content: prompt }],
                temperature: cfg.temperature,
                max_tokens: maxTokens,
            });
            const headers = {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + cfg.apiKey,
            };
            const onResp = (text, status) => {
                try {
                    const j = JSON.parse(text);
                    if (status >= 400) return reject(new Error(j.error && j.error.message || `HTTP ${status}`));
                    const content = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
                    if (!content) return reject(new Error('响应中没有内容'));
                    resolve(content);
                } catch (e) { reject(new Error('解析响应失败: ' + e.message)); }
            };
            if (typeof GM_xmlhttpRequest === 'function') {
                GM_xmlhttpRequest({
                    method: 'POST', url: cfg.apiBase, headers, data: body,
                    onload: (r) => onResp(r.responseText, r.status),
                    onerror: () => reject(new Error('网络错误，可能是 CORS 或域名未授权')),
                    ontimeout: () => reject(new Error('请求超时')),
                    timeout: 60000,
                });
            } else {
                fetch(cfg.apiBase, { method: 'POST', headers, body })
                    .then(async r => onResp(await r.text(), r.status))
                    .catch(e => reject(e));
            }
        });
    }

    /* ---------- 特征提取 ---------- */
    const STOPWORDS = new Set([
        '的','了','是','在','和','也','都','就','还','我','你','他','她','它','我们','你们','他们',
        '这','那','一个','一些','什么','怎么','为什么','可以','可能','应该','已经','没有','不是',
        '但是','不过','然后','如果','因为','所以','而且','并且','或者','以及','这个','那个','里',
        '上','下','吗','呢','吧','啊','哦','嗯','哈','哈哈','哈哈哈','啦','呀','嘛','的话','一下',
        '真的','其实','感觉','觉得','大家','自己','现在','时候','东西','一直','一样','一定','非常',
        'a','an','the','is','are','to','of','in','and','or','for','on','at','with','this','that',
    ]);

    function extractTopics(text) {
        const out = []; const re = /#([^#\s]+?)#/g; let m;
        while ((m = re.exec(text)) !== null) out.push(m[1]);
        return out;
    }
    function extractMentions(text) {
        const out = []; const re = /@([^\s@:：,，。！？]+)/g; let m;
        while ((m = re.exec(text)) !== null) out.push(m[1]);
        return out;
    }
    function countEmoji(text) {
        const reEmoji = /\p{Extended_Pictographic}/gu;
        const reBili = /\[[^\[\]]{1,8}\]/g;
        return ((text.match(reEmoji) || []).length) + ((text.match(reBili) || []).length);
    }
    function topKeywords(texts, n = 10) {
        const freq = new Map();
        for (const t of texts) {
            const cleaned = (t || '')
                .replace(/https?:\/\/\S+/g, ' ')
                .replace(/#[^#]+#/g, ' ')
                .replace(/@\S+/g, ' ')
                .replace(/\[[^\[\]]{1,8}\]/g, ' ');
            const tokens = [];
            const reCJK = /[\u4e00-\u9fa5]{2,4}/g;
            const reEN = /[A-Za-z]{3,}/g;
            let m;
            while ((m = reCJK.exec(cleaned)) !== null) tokens.push(m[0]);
            while ((m = reEN.exec(cleaned)) !== null) tokens.push(m[0].toLowerCase());
            for (const tok of tokens) {
                if (STOPWORDS.has(tok)) continue;
                freq.set(tok, (freq.get(tok) || 0) + 1);
            }
        }
        return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
    }

    function extractFeatures(items) {
        const total = items.length;
        const typeCount = computeTypeCount(items);
        const slots = computeTimeSlots(items);
        const forwardCnt = items.filter(i => i.is_forward).length;
        const origCnt = total - forwardCnt;
        const lens = items.map(i => (i.raw_text || '').length).filter(l => l > 0);
        const avgLen = lens.length ? Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) : 0;
        const maxLen = lens.length ? Math.max(...lens) : 0;
        const allTopics = items.flatMap(i => extractTopics(i.text));
        const allMentions = items.flatMap(i => extractMentions(i.text));
        const totalEmoji = items.reduce((s, i) => s + countEmoji(i.text), 0);
        const totalChars = items.reduce((s, i) => s + (i.text || '').length, 0);
        const emojiRate = totalChars ? (totalEmoji / totalChars * 100).toFixed(1) : '0';
        const totalLikes = items.reduce((s, i) => s + (i.likes || 0), 0);
        const totalComments = items.reduce((s, i) => s + (i.comments || 0), 0);
        const avgLikes = total ? Math.round(totalLikes / total) : 0;
        const avgComments = total ? Math.round(totalComments / total) : 0;
        const topKw = topKeywords(items.map(i => i.text), 12);
        const topTopics = freqTop(allTopics, 8);
        const topMentions = freqTop(allMentions, 8);

        const now = Date.now() / 1000;
        const days30 = items.filter(i => i.pub_ts && now - i.pub_ts < 30 * 86400).length;
        const days7 = items.filter(i => i.pub_ts && now - i.pub_ts < 7 * 86400).length;
        const sortedTs = items.map(i => i.pub_ts).filter(Boolean).sort();
        const earliest = sortedTs[0] ? new Date(sortedTs[0] * 1000).toISOString().slice(0, 10) : '—';
        const latest = sortedTs[sortedTs.length - 1] ? new Date(sortedTs[sortedTs.length - 1] * 1000).toISOString().slice(0, 10) : '—';

        const topLiked = [...items].sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, 5);
        const samples = items.slice(0, 30).map(i => ({
            t: i.pub_time,
            kind: i.is_forward ? '转发' : '原创',
            txt: (i.text || '').slice(0, 120),
        }));

        return {
            total, typeCount, slots, forwardCnt, origCnt, avgLen, maxLen,
            allTopics, topTopics, topMentions, totalEmoji, emojiRate,
            totalLikes, totalComments, avgLikes, avgComments,
            topKw, days30, days7, earliest, latest, topLiked, samples,
        };
    }
    function freqTop(arr, n) {
        const m = new Map();
        for (const x of arr) m.set(x, (m.get(x) || 0) + 1);
        return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
    }

    function featuresToText(f) {
        const slotLabels = f.slots._labels;
        return [
            `总动态: ${f.total} | 原创: ${f.origCnt} | 转发: ${f.forwardCnt}`,
            `数据跨度: ${f.earliest} ~ ${f.latest} | 近30天: ${f.days30} | 近7天: ${f.days7}`,
            `类型分布: ${Object.entries(f.typeCount).map(([k, v]) => `${k.replace('DYNAMIC_TYPE_', '')}=${v}`).join(', ')}`,
            `时段分布: 早${f.slots.morning} 午${f.slots.afternoon} 晚${f.slots.evening} 夜${f.slots.night}`,
            `文本: 平均${f.avgLen}字, 最长${f.maxLen}字 | emoji密度: ${f.emojiRate}%`,
            `互动: 总赞${f.totalLikes} 总评${f.totalComments} | 均赞${f.avgLikes} 均评${f.avgComments}`,
            `高频关键词: ${f.topKw.map(([w, c]) => `${w}×${c}`).join(', ') || '无'}`,
            `话题: ${f.topTopics.map(([w, c]) => `#${w}#×${c}`).join(', ') || '无'}`,
            `@提及: ${f.topMentions.map(([w, c]) => `@${w}×${c}`).join(', ') || '无'}`,
            `高赞内容Top5: ${f.topLiked.map(i => `[${i.likes}赞] ${(i.text || '').slice(0, 50)}`).join(' || ') || '无'}`,
        ].join('\n');
    }

    /* ---------- Prompt 模板 ---------- */
    const PROMPT_MODES = {
        neutral: {
            label: '🧪 中立画像',
            desc: '客观、不带情绪的事实描述',
            build: (f, samples) => `你是数据分析师。基于以下B站用户动态的统计特征与原文样本，进行**客观、不带情绪**的画像。

【硬性要求】
1. 所有结论必须能在数据中找到直接证据，禁止脑补性别、年龄、职业等数据没体现的属性。
2. 涉及行为模式时，引用具体数字（例如"转发占比 60%"）。
3. 不使用褒贬词，只描述。
4. 若数据样本过少（<10条有效），输出"数据不足以画像"并停止。

【统计特征】
${featuresToText(f)}

【动态样本(${samples.length}条)】
${samples.map((s, i) => `${i+1}. [${s.t}|${s.kind}] ${s.txt}`).join('\n')}

请用 Markdown 输出，控制在 400 字内：

### 一句话定性
[一句话说清楚这是个什么类型的用户]

### 内容构成
- **创作模式**: [原创 vs 转发的比例与含义]
- **内容主题**: [基于关键词和高赞内容归纳 2-3 个主要话题域]
- **媒介偏好**: [类型分布说明用户更倾向发什么]

### 行为节律
- **活跃时段**: [基于时段分布]
- **更新频率**: [基于近 7/30 天数据]
- **文本风格**: [长度、emoji 密度反映出的表达方式]

### 社交特征
[基于互动数据、@提及、话题参与度判断是孤狼/社牛/某圈子常客]

### 关键证据
[列 2-3 条最能代表该用户的具体动态原文（引用样本里的文字）]`,
        },
        roast: {
            label: '🔥 锐评模式',
            desc: '基于证据的尖锐解读',
            build: (f, samples) => `你是一个**毒舌但讲证据**的网络观察家。你的任务：根据这位B站用户的动态数据，写出一份"这人到底是个什么货色"的锐评。

【风格要求】
- 像在跟朋友吐槽，自然、口语、有梗，但**不许人身攻击和侮辱性词汇**。
- 不许编造任何数据没体现的事实。每个吐槽点必须有具体证据（引原文 / 引数字）。
- 不许打太极不许端水，看出问题就指出，没问题就承认这人正常。
- 不需要"客观中立"，但要"准确"——锐评的前提是事实没说错。

【判断维度（不一定都覆盖，挑有料的写）】
- 内容含金量：是干货？情绪垃圾？转发搬运工？复读机？
- 表达水平：文字驾驭能力、有没有想法
- 社交人设：是装的还是真的？立的什么人设？
- 矛盾点：动态里有没有自己打自己脸的地方？
- 圈层定位：在哪个圈层混，圈层质量如何？

【统计特征】
${featuresToText(f)}

【动态原文样本(${samples.length}条)】
${samples.map((s, i) => `${i+1}. [${s.t}|${s.kind}] ${s.txt}`).join('\n')}

用 Markdown 输出，500 字内：

### 🎯 一句话评价
[一句话给这人定性，要狠但准]

### 📌 主要观察
[3-4 段，每段一个点。每段必须包含：观察 + 具体证据（直接引用动态原文或数字）]

### 🪞 矛盾或亮点
[发现的反差点：表里不一 / 出人意料的优点 / 自相矛盾的地方。没有就写"暂未发现明显矛盾"]

### 🏷️ 综合标签
[3-5 个最贴切的标签，比如：转发型嘴替 / 装内行的小白 / 真·技术宅 / 情绪宣泄口 / 摆烂哲学家。要具体不要套话]

### 📝 备注
[一句话总结：这人值得follow吗？为什么？]`,
        },
        interest: {
            label: '🎯 兴趣推荐',
            desc: '提炼兴趣画像与内容推荐',
            build: (f, samples) => `基于该用户的动态数据，推断其兴趣偏好，并给出推荐方向。

【数据】
${featuresToText(f)}

【样本】
${samples.slice(0, 20).map((s, i) => `${i+1}. ${s.txt}`).join('\n')}

输出 Markdown，300 字内：

### 核心兴趣 (基于数据)
[3-5 个有数据支持的兴趣领域]

### 可能的延伸兴趣
[基于已有兴趣的合理推断，标注"推测"]

### 推荐方向
- **UP主类型**: [3-5 种适合 follow 的内容创作者类型]
- **话题/标签**: [3-5 个值得关注的话题]
- **避雷**: [基于其偏好，不太可能感兴趣的方向]`,
        },
    };

    let currentMode = 'neutral';

    function buildPrompt(mode) {
        const f = extractFeatures(allItems);
        const samples = f.samples;
        const fn = (PROMPT_MODES[mode] || PROMPT_MODES.neutral).build;
        return fn(f, samples);
    }

    async function analyzeWithAI() {
        if (!allItems.length) { toast('请先抓取动态数据', 'error'); return; }
        if (!AI_CONFIG.apiKey) {
            if (confirm('尚未配置 API Key，是否现在去设置？')) showAISettings();
            return;
        }
        const modeLabel = (PROMPT_MODES[currentMode] || PROMPT_MODES.neutral).label;
        log(`开始 AI 分析 (${modeLabel}) …`, 'info');
        toast('AI 正在分析…');
        try {
            const md = await callAI(buildPrompt(currentMode), AI_CONFIG, 2000);
            log('AI 分析完成', 'success');
            showReport(md, modeLabel);
        } catch (e) {
            log('AI 失败: ' + (e && e.message || e), 'error');
            toast('AI 调用失败: ' + (e && e.message || e), 'error');
        }
    }

    /* ============================================================
     * 报告面板
     * ============================================================ */
    function showReport(md, title) {
        const mask = document.createElement('div');
        mask.className = 'bdc-report-mask';
        mask.innerHTML = `
            <div class="bdc-report">
                <div class="bdc-report-header">
                    <div style="font-weight:600;font-size:15px;">${title || '📊 用户画像报告'}</div>
                    <button class="bdc-icon-btn" data-act="close" style="background:rgba(255,255,255,.2)">×</button>
                </div>
                <div class="bdc-report-body" id="bdc-report-content"></div>
                <div class="bdc-report-footer">
                    <button class="bdc-btn bdc-btn-ghost" data-act="copy">复制 Markdown</button>
                    <button class="bdc-btn bdc-btn-primary" data-act="close">关闭</button>
                </div>
            </div>
        `;
        mask.querySelector('#bdc-report-content').innerHTML = mdToHTML(md);
        document.body.appendChild(mask);
        mask.addEventListener('click', (e) => {
            if (e.target === mask) mask.remove();
            const act = e.target.closest('[data-act]') && e.target.closest('[data-act]').dataset.act;
            if (act === 'close') mask.remove();
            if (act === 'copy') {
                navigator.clipboard.writeText(md).then(() => toast('已复制', 'success'),
                    () => toast('复制失败', 'error'));
            }
        });
    }

    function mdToHTML(md) {
        const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const lines = md.split('\n');
        let html = '', inList = false;
        for (const raw of lines) {
            const line = raw.trimEnd();
            if (/^###\s+/.test(line)) {
                if (inList) { html += '</ul>'; inList = false; }
                html += `<h3>${inline(esc(line.replace(/^###\s+/, '')))}</h3>`;
            } else if (/^\*\s+/.test(line) || /^-\s+/.test(line)) {
                if (!inList) { html += '<ul>'; inList = true; }
                html += `<li>${inline(esc(line.replace(/^[\*-]\s+/, '')))}</li>`;
            } else if (line === '') {
                if (inList) { html += '</ul>'; inList = false; }
            } else {
                if (inList) { html += '</ul>'; inList = false; }
                html += `<p>${inline(esc(line))}</p>`;
            }
        }
        if (inList) html += '</ul>';
        return html;
        function inline(s) {
            return s
                .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
                .replace(/`([^`]+)`/g, '<code>$1</code>');
        }
    }

    /* ============================================================
     * 初始化
     * ============================================================ */
    function init() {
        if (document.getElementById('bili-dynamic-crawler')) return;
        buildPanel();
        buildFab();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
