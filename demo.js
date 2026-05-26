// ==UserScript==
// @name         B站用户动态抓取工具 + AI 画像分析 + 评论区查成分
// @namespace    https://space.bilibili.com/
// @version      2.1.0
// @description  抓取B站用户全部动态，支持导出JSON/CSV，接入大模型分析用户画像。评论区一键查成分，点击用户昵称旁按钮自动抓取该用户动态。
// @author       You
// @match        https://*.bilibili.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      api.bilibili.com
// @connect      api.deepseek.com
// @connect      api.openai.com
// @connect      *
// @run-at       document-end
// @icon         https://www.bilibili.com/favicon.ico
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    // ============ AI 配置 ============
    const AI_CONFIG = {
        apiKey: GM_getValue("ai_api_key", ""),
        baseUrl: GM_getValue("ai_base_url", "https://api.deepseek.com/v1"),
        model: GM_getValue("ai_model", "deepseek-chat"),
    };

    function showAISettings() {
        const key = prompt("请输入您的 API Key:", AI_CONFIG.apiKey);
        if (key === null) return;
        const url = prompt("请输入 Base URL (默认 DeepSeek):", AI_CONFIG.baseUrl);
        const model = prompt("请输入模型名称 (默认 deepseek-chat):", AI_CONFIG.model);
        GM_setValue("ai_api_key", key.trim());
        if (url) GM_setValue("ai_base_url", url.trim().replace(/\/+$/, ""));
        if (model) GM_setValue("ai_model", model.trim());
        alert("设置已保存，页面即将刷新。");
        location.reload();
    }

    GM_registerMenuCommand("⚙️ 设置 AI 接口", showAISettings);
    GM_registerMenuCommand("📋 打开动态抓取面板", () => {
        const panel = document.querySelector('#bili-dynamic-crawler');
        if (panel) panel.style.display = 'block';
    });

    // ============ 抓取配置 ============
    const CONFIG = {
        hostMid: '',
        delay: 500,
        maxPages: 0,
        autoStart: false
    };

    let isRunning = false;
    let shouldStop = false;
    let allItems = [];
    let currentPage = 0;

    // ============ 样式 ============
    const STYLE = `
        #bili-dynamic-crawler {
            position: fixed;
            top: 80px;
            right: 20px;
            width: 420px;
            background: #fff;
            border-radius: 12px;
            box-shadow: 0 8px 32px rgba(0,0,0,0.15);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            z-index: 999999;
            overflow: hidden;
            border: 1px solid #e3e5e7;
        }
        #bili-dynamic-crawler .bdc-header {
            background: linear-gradient(135deg, #00a1d6 0%, #008ac5 100%);
            color: #fff;
            padding: 14px 16px;
            font-size: 15px;
            font-weight: 600;
            display: flex;
            align-items: center;
            justify-content: space-between;
        }
        #bili-dynamic-crawler .bdc-header .bdc-close {
            cursor: pointer;
            width: 24px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 4px;
            transition: background 0.2s;
        }
        #bili-dynamic-crawler .bdc-header .bdc-close:hover {
            background: rgba(255,255,255,0.2);
        }
        #bili-dynamic-crawler .bdc-body {
            padding: 16px;
            max-height: 500px;
            overflow-y: auto;
        }
        #bili-dynamic-crawler .bdc-config {
            margin-bottom: 12px;
        }
        #bili-dynamic-crawler .bdc-config label {
            display: block;
            font-size: 12px;
            color: #61666d;
            margin-bottom: 4px;
        }
        #bili-dynamic-crawler .bdc-config input {
            width: 100%;
            padding: 6px 10px;
            border: 1px solid #e3e5e7;
            border-radius: 6px;
            font-size: 13px;
            box-sizing: border-box;
            outline: none;
            transition: border-color 0.2s;
        }
        #bili-dynamic-crawler .bdc-config input:focus {
            border-color: #00a1d6;
        }
        #bili-dynamic-crawler .bdc-config .bdc-hint {
            font-size: 11px;
            color: #9499a0;
            margin-top: 4px;
        }
        #bili-dynamic-crawler .bdc-btn-group {
            display: flex;
            gap: 8px;
            margin-bottom: 12px;
        }
        #bili-dynamic-crawler .bdc-btn {
            flex: 1;
            padding: 8px 0;
            border: none;
            border-radius: 6px;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.2s;
        }
        #bili-dynamic-crawler .bdc-btn-primary {
            background: #00a1d6;
            color: #fff;
        }
        #bili-dynamic-crawler .bdc-btn-primary:hover:not(:disabled) {
            background: #008ac5;
        }
        #bili-dynamic-crawler .bdc-btn-primary:disabled {
            background: #c0c0c0;
            cursor: not-allowed;
        }
        #bili-dynamic-crawler .bdc-btn-secondary {
            background: #f1f2f3;
            color: #18191c;
        }
        #bili-dynamic-crawler .bdc-btn-secondary:hover:not(:disabled) {
            background: #e3e5e7;
        }
        #bili-dynamic-crawler .bdc-btn-danger {
            background: #ff4d4f;
            color: #fff;
        }
        #bili-dynamic-crawler .bdc-btn-danger:hover:not(:disabled) {
            background: #ff7875;
        }
        #bili-dynamic-crawler .bdc-btn-ai {
            background: linear-gradient(135deg, #6b4fbb 0%, #8e44ad 100%);
            color: #fff;
        }
        #bili-dynamic-crawler .bdc-btn-ai:hover:not(:disabled) {
            background: linear-gradient(135deg, #5a3fa0 0%, #7d3c98 100%);
        }
        #bili-dynamic-crawler .bdc-btn-ai:disabled {
            background: #c0c0c0;
            cursor: not-allowed;
        }
        #bili-dynamic-crawler .bdc-progress {
            margin-bottom: 12px;
        }
        #bili-dynamic-crawler .bdc-progress-bar {
            height: 6px;
            background: #f1f2f3;
            border-radius: 3px;
            overflow: hidden;
        }
        #bili-dynamic-crawler .bdc-progress-fill {
            height: 100%;
            background: linear-gradient(90deg, #00a1d6, #00b5e5);
            border-radius: 3px;
            transition: width 0.3s ease;
            width: 0%;
        }
        #bili-dynamic-crawler .bdc-progress-text {
            font-size: 12px;
            color: #9499a0;
            margin-top: 6px;
            text-align: center;
        }
        #bili-dynamic-crawler .bdc-log {
            background: #f6f7f8;
            border-radius: 6px;
            padding: 10px;
            font-size: 12px;
            color: #61666d;
            max-height: 120px;
            overflow-y: auto;
            line-height: 1.6;
        }
        #bili-dynamic-crawler .bdc-log .log-item {
            padding: 2px 0;
            border-bottom: 1px solid #eee;
        }
        #bili-dynamic-crawler .bdc-log .log-item:last-child {
            border-bottom: none;
        }
        #bili-dynamic-crawler .bdc-log .log-success { color: #00b5e5; }
        #bili-dynamic-crawler .bdc-log .log-error { color: #ff4d4f; }
        #bili-dynamic-crawler .bdc-log .log-info { color: #61666d; }
        #bili-dynamic-crawler .bdc-ai-panel {
            display: none;
            margin-top: 12px;
            padding-top: 12px;
            border-top: 2px solid #6b4fbb;
        }
        #bili-dynamic-crawler .bdc-ai-status {
            font-size: 12px;
            color: #6b4fbb;
            font-weight: bold;
            margin-bottom: 8px;
        }
        #bili-dynamic-crawler .bdc-ai-output {
            font-size: 13px;
            line-height: 1.6;
            color: #2c3e50;
            max-height: 300px;
            overflow-y: auto;
            background: #faf8ff;
            border-radius: 6px;
            padding: 12px;
            border: 1px solid #e8e0f0;
        }
        #bili-dynamic-crawler .bdc-ai-output h3 {
            color: #6b4fbb;
            margin: 12px 0 6px 0;
            font-size: 14px;
        }
        #bili-dynamic-crawler .bdc-ai-output ul {
            margin: 4px 0;
            padding-left: 20px;
        }
        #bili-dynamic-crawler .bdc-ai-output li {
            margin: 3px 0;
        }
        #bili-dynamic-crawler .bdc-uid-source {
            font-size: 11px;
            color: #9499a0;
            margin-top: 4px;
            padding: 4px 8px;
            background: #f6f7f8;
            border-radius: 4px;
        }

        /* ===== 评论区查成分按钮样式 ===== */
        .bdc-check-btn {
            display: inline-flex;
            align-items: center;
            margin-left: 8px;
            padding: 3px 10px;
            background: #00a1d6;
            color: #fff;
            font-size: 12px;
            border-radius: 6px;
            cursor: pointer;
            line-height: 1.5;
            font-weight: 500;
            vertical-align: middle;
            white-space: nowrap;
            border: none;
            outline: none;
            user-select: none;
            transition: background 0.2s, box-shadow 0.2s, transform 0.2s;
        }
        .bdc-check-btn:hover {
            background: #00b5e5;
            box-shadow: 0 2px 8px rgba(0,161,214,0.4);
            transform: translateY(-1px);
        }
        .bdc-check-btn:active {
            transform: translateY(0);
        }
        .bdc-check-btn.bdc-checking {
            background: #9499a0;
            cursor: wait;
        }
    `;

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function log(msg, type = 'info') {
        const logEl = document.querySelector('#bdc-log-content');
        if (!logEl) return;
        const div = document.createElement('div');
        div.className = `log-item log-${type}`;
        div.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
        logEl.appendChild(div);
        logEl.scrollTop = logEl.scrollHeight;
    }

    function updateProgress(current, total) {
        const fill = document.querySelector('#bdc-progress-fill');
        const text = document.querySelector('#bdc-progress-text');
        if (!fill || !text) return;
        const pct = total > 0 ? Math.round((current / total) * 100) : 0;
        fill.style.width = pct + '%';
        text.textContent = `已获取 ${current} 条动态${total > 0 ? ` / 约 ${total} 条` : ''}`;
    }

    function getHostMid() {
        const manualUid = document.querySelector('#bdc-uid')?.value?.trim();
        if (manualUid && /^\d+$/.test(manualUid)) {
            return { uid: manualUid, source: '手动输入' };
        }
        const urlMatch = location.pathname.match(/\/(\d+)(?:\/|$)/);
        if (urlMatch) {
            return { uid: urlMatch[1], source: '页面URL' };
        }
        const newCommentUsers = document.querySelectorAll('.user-name, .sub-user-name');
        for (const el of newCommentUsers) {
            const uid = el.dataset?.userId;
            if (uid && /^\d+$/.test(uid)) {
                return { uid: uid, source: '评论区元素(data-user-id)' };
            }
        }
        const oldCommentUsers = document.querySelectorAll('.user');
        for (const el of oldCommentUsers) {
            const link = el.querySelector('a[href*="/space.bilibili.com/"]');
            if (link) {
                const uidMatch = link.href.match(/\/(\d+)(?:\/|$)/);
                if (uidMatch) {
                    return { uid: uidMatch[1], source: '评论区链接' };
                }
            }
        }
        const avatarLink = document.querySelector('a[href*="/space.bilibili.com/"]');
        if (avatarLink) {
            const uidMatch = avatarLink.href.match(/\/(\d+)(?:\/|$)/);
            if (uidMatch) {
                return { uid: uidMatch[1], source: '页面头像链接' };
            }
        }
        try {
            const initialState = window.__INITIAL_STATE__;
            if (initialState?.upData?.mid) {
                return { uid: String(initialState.upData.mid), source: '页面初始数据' };
            }
            if (initialState?.mid) {
                return { uid: String(initialState.mid), source: '页面初始数据' };
            }
        } catch (e) { }
        return { uid: null, source: null };
    }

    function extractText(item) {
        const m = item.modules;
        if (!m) return '';
        let texts = [];
        if (m.module_dynamic?.desc?.text) texts.push(m.module_dynamic.desc.text);
        if (m.module_dynamic?.major?.archive?.title) texts.push(m.module_dynamic.major.archive.title);
        if (m.module_dynamic?.major?.archive?.desc) texts.push(m.module_dynamic.major.archive.desc);
        if (m.module_dynamic?.major?.draw?.items) texts.push('[图文动态]');
        if (item.type === 'DYNAMIC_TYPE_FORWARD' && m.module_dynamic?.desc?.text) texts.push(m.module_dynamic.desc.text);
        if (m.module_interaction?.items) {
            m.module_interaction.items.forEach(inter => {
                if (inter.desc?.text) texts.push(inter.desc.text);
            });
        }
        return texts.join(' | ');
    }

    // ============ 核心抓取逻辑 ============
    async function fetchDynamics(targetUid) {
        const { uid: detectedUid, source } = getHostMid();
        const hostMid = targetUid || detectedUid;

        if (!hostMid) {
            log('无法获取用户UID', 'error');
            return;
        }

        if (targetUid) {
            log(`评论区查成分: UID ${hostMid}`);
        } else {
            log(`检测到UID: ${hostMid} (来源: ${source})`);
        }

        const blog = 'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?&host_mid=';
        let offset = '';
        let hasMore = true;
        let page = 0;

        isRunning = true;
        shouldStop = false;
        allItems = [];
        currentPage = 0;

        const btnStart = document.querySelector('#bdc-btn-start');
        const btnStop = document.querySelector('#bdc-btn-stop');
        const btnAI = document.querySelector('#bdc-btn-ai');
        if (btnStart) btnStart.disabled = true;
        if (btnStop) btnStop.disabled = false;
        if (btnAI) btnAI.disabled = true;
        const aiPanel = document.querySelector('.bdc-ai-panel');
        if (aiPanel) aiPanel.style.display = 'none';

        // 如果是评论区查成分，自动填充UID到输入框并打开面板
        if (targetUid) {
            const uidInput = document.querySelector('#bdc-uid');
            const uidSource = document.querySelector('#bdc-uid-source');
            if (uidInput) uidInput.value = targetUid;
            if (uidSource) uidSource.textContent = '当前UID来源: 评论区查成分';
            const panel = document.querySelector('#bili-dynamic-crawler');
            if (panel) panel.style.display = 'block';
        }

        log(`开始抓取用户 UID: ${hostMid}`);

        while (hasMore && !shouldStop) {
            page++;
            currentPage = page;
            if (CONFIG.maxPages > 0 && page > CONFIG.maxPages) {
                log(`已达到最大页数限制 (${CONFIG.maxPages})，停止抓取`, 'info');
                break;
            }
            const url = blog + hostMid + (offset ? '&offset=' + offset : '');
            log(`正在获取第 ${page} 页...`);
            try {
                const res = await fetch(url, {
                    credentials: 'include',
                    headers: {
                        'User-Agent': navigator.userAgent,
                        'Referer': 'https://space.bilibili.com/' + hostMid + '/dynamic'
                    }
                });
                const data = await res.json();
                if (data.code !== 0) {
                    log(`请求失败: ${data.message} (code: ${data.code})`, 'error');
                    break;
                }
                const items = data.data?.items || [];
                log(`第 ${page} 页获取 ${items.length} 条动态`, 'success');
                const simplified = items.map(item => ({
                    id: item.id_str,
                    type: item.type,
                    time: item.modules?.module_author?.pub_time,
                    author: item.modules?.module_author?.name,
                    text: extractText(item),
                    url: 'https://t.bilibili.com/' + item.id_str
                }));
                allItems = allItems.concat(simplified);
                updateProgress(allItems.length, data.data?.total || 0);
                hasMore = data.data.has_more;
                offset = data.data.offset;
                if (hasMore) await sleep(CONFIG.delay);
            } catch (err) {
                log(`网络错误: ${err.message}`, 'error');
                break;
            }
        }

        isRunning = false;
        if (btnStart) btnStart.disabled = false;
        if (btnStop) btnStop.disabled = true;
        if (btnAI) btnAI.disabled = false;
        if (shouldStop) log('用户手动停止', 'info');
        log('========================');
        log(`总共获取 ${allItems.length} 条动态`);
        log('========================');
        window.allDynamics = allItems;
        
    }

    function stopFetch() {
        shouldStop = true;
        log('正在停止...', 'info');
    }

    function buildAIPrompt(data) {
        const typeCount = {};
        data.forEach(item => {
            typeCount[item.type] = (typeCount[item.type] || 0) + 1;
        });
        const allTexts = data.map(item => item.text).filter(t => t && t !== '[图文动态]').slice(0, 50);
        const timeSlots = { morning: 0, afternoon: 0, evening: 0, night: 0 };
        data.forEach(item => {
            if (!item.time) return;
            const hour = parseInt(item.time.match(/\d{2}:\d{2}/)?.[0]?.split(':')[0]);
            if (hour >= 6 && hour < 12) timeSlots.morning++;
            else if (hour >= 12 && hour < 18) timeSlots.afternoon++;
            else if (hour >= 18 && hour < 23) timeSlots.evening++;
            else timeSlots.night++;
        });
        return `你是一个冷酷、严谨的 B站用户数据分析器。请对提供的用户动态数据进行定量与定性分析，拒绝任何无根据的猜测与脑补。

【重要原则】：
1. 所有的结论必须能从数据中找到直接的对应文字，没有提到的背景（如性别、性格、线下生活）绝对不许编造。
2. 如果动态数据为空或有效信息过少，请直接输出："该用户极其低调，暂无足够公开数据进行画像。"，并结束回答。

【用户动态统计】：
- 总动态数: ${data.length}
- 动态类型分布: ${JSON.stringify(typeCount)}
- 活跃时段分布: 早晨(${timeSlots.morning}) 下午(${timeSlots.afternoon}) 晚上(${timeSlots.evening}) 深夜(${timeSlots.night})

【动态内容样本】(前50条):
${allTexts.join("\n") || "无文字内容"}

严格用 Markdown 输出，总字数不超 300 字：

### 🕵️‍♂️ 成分鉴定
[根据动态类型和内容主题分类：是技术UP、生活区、游戏玩家、二次元、还是综合型用户？用一句话客观定性]

### 📊 行为特征
* **内容偏好**: [根据动态类型分布，提炼该用户最高频发布的内容类型]
* **活跃规律**: [根据时间分布，总结其上线习惯]
* **互动风格**: [根据文本内容判断：干货分享型、情绪表达型、转发搬运型、还是沉默潜水型]

### 🏷️ 兴趣标签
* **高频关键词**: [3-5个从数据中提炼的具体关键词，必须对应动态中的实际内容]
* **领域定位**: [一句话概括其在B站的主要活动领域]

### 💡 数据总结
[一句话概括该用户在B站留下的事实数据特征]`;
    }

    async function analyzeWithAI() {
        if (!allItems.length) {
            log('请先抓取动态数据', 'error');
            return;
        }
        if (!AI_CONFIG.apiKey) {
            if (confirm('尚未配置 API Key，是否现在去设置？')) {
                showAISettings();
            }
            return;
        }
        const aiPanel = document.querySelector('.bdc-ai-panel');
        const aiStatus = document.querySelector('.bdc-ai-status');
        const aiOutput = document.querySelector('.bdc-ai-output');
        const btnAI = document.querySelector('#bdc-btn-ai');
        if (aiPanel) aiPanel.style.display = 'block';
        if (aiStatus) aiStatus.textContent = '▋ AI 分析中...';
        if (aiOutput) aiOutput.innerHTML = '<div style="color:#999;">正在向大模型发送数据...</div>';
        if (btnAI) btnAI.disabled = true;

        const prompt = buildAIPrompt(allItems);

        GM_xmlhttpRequest({
            method: 'POST',
            url: AI_CONFIG.baseUrl + '/chat/completions',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + AI_CONFIG.apiKey.trim()
            },
            data: JSON.stringify({
                model: AI_CONFIG.model,
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.7
            }),
            onload: function (res) {
                if (btnAI) btnAI.disabled = false;
                if (res.status === 200) {
                    try {
                        const content = JSON.parse(res.responseText).choices[0].message.content;
                        if (aiStatus) aiStatus.textContent = '✅ AI 画像生成完毕';
                        if (aiOutput) {
                            let html = content
                                .replace(/### (.*)/g, '<h3>$1</h3>')
                                .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                                .replace(/\* (.*)/g, '<li>$1</li>')
                                .replace(/\n/g, '<br>');
                            aiOutput.innerHTML = html;
                        }
                        log('AI 画像分析完成', 'success');
                    } catch (e) {
                        if (aiStatus) aiStatus.textContent = '❌ 解析响应失败';
                        if (aiOutput) aiOutput.textContent = res.responseText;
                        log('AI 响应解析失败', 'error');
                    }
                } else {
                    if (aiStatus) aiStatus.textContent = `❌ 错误: ${res.status}`;
                    if (aiOutput) aiOutput.textContent = res.responseText || '请求失败';
                    log(`AI 请求失败: ${res.status}`, 'error');
                }
            },
            onerror: function (err) {
                if (btnAI) btnAI.disabled = false;
                if (aiStatus) aiStatus.textContent = '❌ 网络错误';
                if (aiOutput) aiOutput.textContent = '无法连接到 AI 服务，请检查网络或 API 配置';
                log('AI 请求网络错误', 'error');
            }
        });
    }

    // ============ 评论区查成分注入 ============

    // 已注入按钮的 UID，按 UID 去重（避免不同选择器/session 重复插入）
    const injectedUids = new Set();

    function attachBtnToAvatar(avatarLink, uid) {
        if (injectedUids.has(uid)) return;  // 每个 UID 只注入一次
        injectedUids.add(uid);

        const btn = document.createElement('span');
        btn.className = 'bdc-check-btn';
        btn.textContent = '🔍 查成分';
        btn.title = `查看 UID:${uid} 的动态画像`;
        btn.dataset.uid = uid;

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (isRunning) {
                log('正在抓取中，请稍后再试', 'error');
                return;
            }
            btn.classList.add('bdc-checking');
            btn.textContent = '⏳ 查询中...';

            fetchDynamics(uid).then(() => {
                btn.classList.remove('bdc-checking');
                btn.textContent = '🔍 查成分';
            }).catch(() => {
                btn.classList.remove('bdc-checking');
                btn.textContent = '🔍 查成分';
            });
        });

        // 插入到头像链接后面
        if (avatarLink.parentNode) {
            avatarLink.parentNode.insertBefore(btn, avatarLink.nextSibling);
        }
    }

    function walkShadowForAvatars(root, depth = 0) {
        if (depth > 5) return;

        // 只找头像链接：id="user-avatar"，href 带 space.bilibili.com
        const avatarLinks = root.querySelectorAll('a[href*="space.bilibili.com"]');
        for (const link of avatarLinks) {
            // UID 来源：data-user-profile-id > data-user-id > href 解析
            let uid = link.getAttribute('data-user-profile-id')
                || link.getAttribute('data-user-id');
            if (!uid) {
                const m = link.href.match(/\/(\d+)(?:\/|$)/);
                uid = m?.[1];
            }
            if (uid && /^\d+$/.test(uid)) {
                attachBtnToAvatar(link, uid);
            }
        }

        // 递归进入子 Shadow Root
        for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) {
                walkShadowForAvatars(el.shadowRoot, depth + 1);
            }
        }
    }

    function injectCommentButtons() {
        walkShadowForAvatars(document);
    }

    // ============ UI 构建 ============
    function createUI() {
        const styleEl = document.createElement('style');
        styleEl.textContent = STYLE;
        document.head.appendChild(styleEl);

        const { uid: initialUid, source: initialSource } = getHostMid();

        const panel = document.createElement('div');
        panel.id = 'bili-dynamic-crawler';
        panel.style.display = 'none';  // 默认隐藏，通过菜单打开
        panel.innerHTML = `
            <div class="bdc-header">
                <span>📋 B站动态抓取 + AI 画像</span>
                <span class="bdc-close" id="bdc-close-btn">✕</span>
            </div>
            <div class="bdc-body">
                <div class="bdc-config">
                    <label>用户UID（留空自动检测）</label>
                    <input type="text" id="bdc-uid" placeholder="支持从页面URL/评论区自动获取" value="${initialUid || ''}">
                    <div class="bdc-hint">支持在用户空间页、视频评论区、动态页使用。评论区点击 🔍 查成分 按钮可直接查询。</div>
                    
                </div>
                
                <div class="bdc-btn-group">
                    <button id="bdc-btn-start" class="bdc-btn bdc-btn-primary">🚀 开始抓取</button>
                    <button id="bdc-btn-stop" class="bdc-btn bdc-btn-danger" disabled>⏹ 停止</button>
                </div>
                <div class="bdc-btn-group">
                    <button id="bdc-btn-ai" class="bdc-btn bdc-btn-ai" disabled>🤖 AI 画像分析</button>
                </div>
                <div class="bdc-progress">
                    <div class="bdc-progress-bar">
                        <div id="bdc-progress-fill" class="bdc-progress-fill"></div>
                    </div>
                    <div id="bdc-progress-text" class="bdc-progress-text">等待开始...</div>
                </div>
                <div id="bdc-log-content" class="bdc-log">
                    <div class="log-item log-info">就绪。点击评论区 🔍 查成分 或手动输入UID开始</div>
                </div>
                <div class="bdc-ai-panel" id="bdc-ai-panel">
                    <div class="bdc-ai-status" id="bdc-ai-status">▋ AI 观察中...</div>
                    <div class="bdc-ai-output" id="bdc-ai-output"></div>
                </div>
            </div>
        `;
        document.body.appendChild(panel);

        document.querySelector('#bdc-close-btn').addEventListener('click', () => {
            panel.style.display = 'none';
        });

        document.querySelector('#bdc-btn-start').addEventListener('click', () => {
            CONFIG.delay = parseInt(document.querySelector('#bdc-delay').value) || 500;
            CONFIG.maxPages = parseInt(document.querySelector('#bdc-maxpages').value) || 0;
            fetchDynamics();
        });

        document.querySelector('#bdc-btn-stop').addEventListener('click', stopFetch);
        document.querySelector('#bdc-btn-ai').addEventListener('click', analyzeWithAI);

        const uidInput = document.querySelector('#bdc-uid');
        if (uidInput) {
            uidInput.addEventListener('input', () => {
                const val = uidInput.value.trim();
                const hint = document.querySelector('#bdc-uid-source');
                if (val && /^\d+$/.test(val)) {
                    if (hint) hint.textContent = '当前UID来源: 手动输入';
                } else if (!val) {
                    const { uid, source } = getHostMid();
                    if (hint) hint.textContent = source ? `当前UID来源: ${source}` : '未检测到UID，请手动输入、前往用户空间页面、或点击评论区 🔍 查成分';
                }
            });
        }
    }

    // ============ 初始化 ============
    function init() {
        createUI();
        // 定时扫描评论区，注入查成分按钮
        setInterval(injectCommentButtons, 2000);
        // 立即执行一次
        injectCommentButtons();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
