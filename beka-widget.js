(function() {
  'use strict';

  // ============================================================
  // BEKA WIDGET - Test version (black theme)
  // Fullscreen chat, welcome bubble once per session
  // ============================================================

  // --- Configuration ---
  const WEBHOOK_URL = 'https://n8n.saini.es/webhook/beka-v2-test-2026-03-11';
  const BEKA_AVATAR = 'https://cdn.prod.website-files.com/6848517027a4041bb764c02d/68f21d20799640ae7f7f4218_Beka.jpg';
  const BRAND_COLOR = '#1a1a1a';
  const BRAND_COLOR_HOVER = '#000000';
  const BRAND_COLOR_SHADOW = 'rgba(0, 0, 0, 0.35)';
  const BRAND_COLOR_SHADOW_HOVER = 'rgba(0, 0, 0, 0.5)';
  const WELCOME_TEXT = '¡Hola! Soy Beka, ¿puedo ayudarte?';
  const SESSION_KEY = 'beka_welcome_dismissed';

  // Read k_comisionista from script URL
  let K_COMISIONISTA = '';
  try {
    const scriptTag = document.currentScript || document.querySelector('script[src*="beka-widget"]');
    if (scriptTag && scriptTag.src) {
      const scriptParams = new URL(scriptTag.src).searchParams;
      K_COMISIONISTA = scriptParams.get('k_comisionista') || '';
    }
  } catch(e) {
    console.warn('[Beka Widget] No se pudo leer k_comisionista del script tag');
  }

  // --- State ---
  let isOpen = false;
  let isLoading = false;
  let messages = [];
  let sessionId = K_COMISIONISTA || sessionStorage.getItem('beka_session_id');
  if (!sessionId) {
    sessionId = 'widget-' + Math.random().toString(36).substring(2, 10) + '-' + Date.now().toString(36);
    sessionStorage.setItem('beka_session_id', sessionId);
  }

  // --- Markdown Parser (lightweight) ---
  function parseMarkdown(text) {
    if (!text) return '';

    text = text.replace(/!\[([^\]]*)\]\(([^)\n]*)\n\s*(\d+)\.\s*(jpg|jpeg|png|gif|webp|svg)\s*\)/gi, '![$1]($2$3.$4)');
    text = text.replace(/!\[([^\]]*)\]\(([^)\n]*)\n([^)]*)\)/g, '![$1]($2$3)');
    text = text.replace(/^(\d)\n(\d+\.\s)/gm, '$1$2');
    text = text.replace(/(\*{0,2}Stock:?\*{0,2})\s*\n\s*/gi, '$1 ');
    text = text.replace(/<img\s[^>]*>/gi, function(match) {
      return match.replace(/\n/g, ' ');
    });

    let html = text
      .replace(/```([\s\S]*?)```/g, '<pre class="beka-code-block">$1</pre>')
      .replace(/`([^`]+)`/g, '<code class="beka-inline-code">$1</code>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, function(match, alt, url) {
        url = (url || '').trim();
        if (!url || url === 'null' || url === 'undefined') return '';
        var safeUrl = url.replace(/"/g, '&quot;');
        var safeAlt = (alt || 'Producto').replace(/"/g, '&quot;');
        return '<img src="' + safeUrl + '" alt="' + safeAlt + '" class="beka-img" />';
      })
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="beka-link">$1</a>')
      .replace(/^\s*[-•]\s+(.+)$/gm, '<li>$1</li>')
      .replace(/^\s*\d+\.\s+(.+)$/gm, '<li>$1</li>')
      .replace(/\n/g, '<br>');

    html = html.replace(/((?:<li>.*?<\/li><br>?)+)/g, function(match) {
      const items = match.replace(/<br>/g, '');
      return '<ul class="beka-list">' + items + '</ul>';
    });

    return html;
  }

  // --- Product Content Renderer ---
  function renderAgentContent(text) {
    if (!text) return '';

    text = text.replace(/!\[([^\]]*)\]\(([^)\n]*)\n\s*(\d+)\.\s*(jpg|jpeg|png|gif|webp|svg)\s*\)/gi, '![$1]($2$3.$4)');
    text = text.replace(/!\[([^\]]*)\]\(([^)\n]*)\n([^)]*)\)/g, '![$1]($2$3)');
    text = text.replace(/^(\d)\n(\d+\.\s)/gm, '$1$2');
    text = text.replace(/(\*{0,2}Stock:?\*{0,2})\s*\n\s*/gi, '$1 ');

    if (!/!\[[^\]]*\]\([^)]+\)/.test(text)) return parseMarkdown(text);
    if (text.indexOf('\u{1F4E6}') !== -1) return renderProductsByMarker(text, '\u{1F4E6}');
    if (/\d+\.\s*\*\*[^*]+\*\*/.test(text)) return renderNumberedProducts(text);
    return renderGenericImageContent(text);
  }

  function buildProductBlockHtml(imageUrl, altText, textHtml) {
    var safeUrl = (imageUrl || '').trim().replace(/\s+/g, '').replace(/"/g, '&quot;');
    var safeAlt = (altText || 'Producto').replace(/"/g, '&quot;');
    if (!safeUrl || safeUrl === 'null' || safeUrl === 'undefined') {
      return '<div class="beka-product-text">' + textHtml + '</div>';
    }
    return '<div class="beka-product-block">' +
      '<div class="beka-product-img-wrap">' +
      '<img src="' + safeUrl + '" alt="' + safeAlt + '" class="beka-product-img" onerror="this.style.display=\'none\'" />' +
      '</div>' +
      '<div class="beka-product-info">' + textHtml + '</div>' +
      '</div>';
  }

  function renderProductsByMarker(text, marker) {
    var parts = text.split(marker);
    var html = '';
    if (parts[0] && parts[0].trim()) {
      html += '<div class="beka-product-text">' + parseMarkdown(parts[0].trim()) + '</div>';
    }
    for (var i = 1; i < parts.length; i++) {
      var block = marker + parts[i];
      if (!block.trim()) continue;
      var imgMatch = /!\[([^\]]*)\]\(([^)]+)\)/.exec(block);
      var clean = block.replace(/!\[[^\]]*\]\([^)]+\)/g, '').trim();
      if (imgMatch) {
        html += buildProductBlockHtml(imgMatch[2], imgMatch[1], parseMarkdown(clean));
      } else if (clean) {
        html += '<div class="beka-product-text">' + parseMarkdown(clean) + '</div>';
      }
    }
    return html;
  }

  function renderNumberedProducts(text) {
    var regex = /(\d+\.\s*\*\*[^*]+\*\*)/g;
    var parts = text.split(regex);
    var html = '';
    if (parts[0] && parts[0].trim()) {
      html += '<div class="beka-product-text">' + parseMarkdown(parts[0].trim()) + '</div>';
    }
    for (var i = 1; i < parts.length; i += 2) {
      var full = (parts[i] || '') + (parts[i + 1] || '');
      var imgMatch = /!\[([^\]]*)\]\(([^)]+)\)/.exec(full);
      var clean = full.replace(/!\[[^\]]*\]\([^)]+\)/g, '').trim();
      if (imgMatch) {
        html += buildProductBlockHtml(imgMatch[2], imgMatch[1], parseMarkdown(clean));
      } else if (clean) {
        html += '<div class="beka-product-text">' + parseMarkdown(clean) + '</div>';
      }
    }
    return html;
  }

  function renderGenericImageContent(text) {
    var allImages = text.match(/!\[[^\]]*\]\([^)]+\)/g);
    if (!allImages || allImages.length > 1) return parseMarkdown(text);
    var imgMatch = /!\[([^\]]*)\]\(([^)]+)\)/.exec(text);
    var clean = text.replace(/!\[[^\]]*\]\([^)]+\)/, '').trim();
    if (imgMatch) return buildProductBlockHtml(imgMatch[2], imgMatch[1], parseMarkdown(clean));
    return parseMarkdown(text);
  }

  // --- Styles (BLACK THEME) ---
  function injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .beka-widget-container *,
      .beka-widget-container *::before,
      .beka-widget-container *::after {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
        font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
        -webkit-font-smoothing: antialiased;
      }

      /* Floating Button */
      .beka-trigger-btn {
        position: fixed;
        bottom: 24px;
        right: 24px;
        width: 64px;
        height: 64px;
        border-radius: 50%;
        background: ${BRAND_COLOR};
        border: 3px solid ${BRAND_COLOR};
        cursor: pointer;
        box-shadow: 0 4px 20px ${BRAND_COLOR_SHADOW};
        z-index: 99998;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: transform 0.2s ease, box-shadow 0.2s ease;
        overflow: hidden;
        padding: 0;
      }

      .beka-trigger-btn:hover {
        transform: scale(1.08);
        box-shadow: 0 6px 28px ${BRAND_COLOR_SHADOW_HOVER};
      }

      .beka-trigger-btn img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: 50%;
      }

      .beka-trigger-btn.beka-hidden {
        opacity: 0;
        pointer-events: none;
        transform: scale(0.5);
      }

      /* Welcome Bubble */
      .beka-welcome-bubble {
        position: fixed;
        bottom: 96px;
        right: 24px;
        background: #ffffff;
        color: #171d27;
        padding: 12px 40px 12px 16px;
        border-radius: 12px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
        z-index: 99997;
        font-size: 14px;
        max-width: 260px;
        line-height: 1.4;
        animation: beka-bubbleIn 0.3s ease;
        cursor: pointer;
      }

      .beka-welcome-bubble::after {
        content: '';
        position: absolute;
        bottom: -8px;
        right: 28px;
        width: 16px;
        height: 16px;
        background: #ffffff;
        transform: rotate(45deg);
        box-shadow: 4px 4px 8px rgba(0, 0, 0, 0.06);
      }

      .beka-welcome-bubble-close {
        position: absolute;
        top: 6px;
        right: 8px;
        background: none;
        border: none;
        cursor: pointer;
        padding: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #999;
        font-size: 16px;
        line-height: 1;
        border-radius: 50%;
        width: 22px;
        height: 22px;
        transition: background 0.15s, color 0.15s;
      }

      .beka-welcome-bubble-close:hover {
        background: #f0f0f0;
        color: #333;
      }

      @keyframes beka-bubbleIn {
        from { opacity: 0; transform: translateY(10px); }
        to { opacity: 1; transform: translateY(0); }
      }

      .beka-welcome-bubble.beka-bubble-out {
        animation: beka-bubbleOut 0.2s ease forwards;
      }

      @keyframes beka-bubbleOut {
        from { opacity: 1; transform: translateY(0); }
        to { opacity: 0; transform: translateY(10px); }
      }

      /* Chat Dialog - Fullscreen */
      .beka-chat-dialog {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: #f7f8fa;
        z-index: 99999;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        opacity: 0;
        transform: scale(0.95);
        pointer-events: none;
        transition: opacity 0.25s ease, transform 0.25s ease;
      }

      .beka-chat-dialog.beka-visible {
        opacity: 1;
        transform: scale(1);
        pointer-events: all;
      }

      /* Header - BLACK */
      .beka-header {
        background: ${BRAND_COLOR};
        padding: 16px 20px;
        display: flex;
        align-items: center;
        gap: 12px;
        flex-shrink: 0;
      }

      .beka-header-avatar {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: #ffffff;
        border: 2px solid rgba(255, 255, 255, 0.3);
        overflow: hidden;
        flex-shrink: 0;
      }

      .beka-header-avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .beka-header-info { flex: 1; }

      .beka-header-title {
        color: #ffffff;
        font-size: 16px;
        font-weight: 700;
      }

      .beka-header-subtitle {
        color: rgba(255, 255, 255, 0.7);
        font-size: 12px;
        margin-top: 2px;
      }

      .beka-header-close {
        background: rgba(255, 255, 255, 0.15);
        border: none;
        cursor: pointer;
        padding: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        transition: background 0.15s;
        width: 36px;
        height: 36px;
      }

      .beka-header-close:hover {
        background: rgba(255, 255, 255, 0.25);
      }

      .beka-header-close svg {
        width: 18px;
        height: 18px;
        fill: #ffffff;
      }

      /* Messages Area */
      .beka-messages {
        flex: 1;
        overflow-y: auto;
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        background: #f7f8fa;
      }

      .beka-messages::-webkit-scrollbar { width: 4px; }
      .beka-messages::-webkit-scrollbar-track { background: transparent; }
      .beka-messages::-webkit-scrollbar-thumb { background: #ccc; border-radius: 4px; }

      /* Welcome Message */
      .beka-welcome {
        text-align: center;
        padding: 40px 16px 24px;
        color: #636e80;
        font-size: 14px;
        line-height: 1.5;
      }

      .beka-welcome-avatar {
        width: 80px;
        height: 80px;
        border-radius: 50%;
        overflow: hidden;
        margin: 0 auto 16px;
        border: 3px solid ${BRAND_COLOR};
      }

      .beka-welcome-avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .beka-welcome-title {
        font-size: 20px;
        font-weight: 600;
        color: #171d27;
        margin-bottom: 8px;
      }

      /* Message Bubbles */
      .beka-msg {
        max-width: 85%;
        padding: 12px 16px;
        border-radius: 16px;
        font-size: 14px;
        line-height: 1.5;
        word-wrap: break-word;
        animation: beka-fadeIn 0.2s ease;
      }

      @keyframes beka-fadeIn {
        from { opacity: 0; transform: translateY(6px); }
        to { opacity: 1; transform: translateY(0); }
      }

      .beka-msg-user {
        align-self: flex-end;
        background: ${BRAND_COLOR};
        color: #ffffff;
        border-bottom-right-radius: 4px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
      }

      .beka-msg-agent {
        align-self: flex-start;
        background: #ffffff;
        color: #171d27;
        border: 1px solid #dfe3ea;
        border-bottom-left-radius: 4px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
      }

      .beka-msg-agent .beka-link {
        color: ${BRAND_COLOR};
        text-decoration: none;
        font-weight: 500;
      }

      .beka-msg-agent .beka-link:hover {
        text-decoration: underline;
      }

      .beka-msg-agent .beka-list {
        padding-left: 18px;
        margin: 6px 0;
      }

      .beka-msg-agent .beka-list li {
        margin-bottom: 4px;
      }

      .beka-msg-agent .beka-code-block {
        background: #eff1f5;
        padding: 8px 10px;
        border-radius: 6px;
        font-family: 'Courier New', monospace;
        font-size: 13px;
        overflow-x: auto;
        margin: 6px 0;
        display: block;
      }

      .beka-msg-agent .beka-inline-code {
        background: #eff1f5;
        padding: 1px 5px;
        border-radius: 3px;
        font-family: 'Courier New', monospace;
        font-size: 13px;
      }

      .beka-msg-agent .beka-img {
        max-width: 220px;
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: 8px;
        margin: 8px 0;
        display: block;
      }

      .beka-msg-agent .beka-img[src=""],
      .beka-msg-agent .beka-img:not([src]) {
        display: none;
      }

      /* Typing Indicator */
      .beka-typing {
        align-self: flex-start;
        display: flex;
        gap: 6px;
        padding: 12px 16px;
        background: #ffffff;
        border: 1px solid #dfe3ea;
        border-radius: 16px;
        border-bottom-left-radius: 4px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
        animation: beka-fadeIn 0.2s ease;
      }

      .beka-typing-dot {
        width: 6px;
        height: 6px;
        background: #636e80;
        border-radius: 50%;
        animation: beka-bounce 1s infinite ease;
      }

      .beka-typing-dot:nth-child(1) { animation-delay: 0s; }
      .beka-typing-dot:nth-child(2) { animation-delay: 0.15s; }
      .beka-typing-dot:nth-child(3) { animation-delay: 0.3s; }

      @keyframes beka-bounce {
        0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
        40% { transform: translateY(-6px); opacity: 1; }
      }

      /* Feedback */
      .beka-feedback {
        display: flex;
        gap: 4px;
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid rgba(0, 0, 0, 0.06);
      }

      .beka-feedback-label {
        font-size: 12px;
        color: #999;
        margin-right: 4px;
        align-self: center;
      }

      .beka-feedback-btn {
        background: none;
        border: 1px solid #dfe3ea;
        border-radius: 6px;
        padding: 4px 10px;
        cursor: pointer;
        font-size: 14px;
        color: #636e80;
        transition: all 0.15s;
        display: flex;
        align-items: center;
        gap: 4px;
        font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      }

      .beka-feedback-btn:hover { background: #f0f2f5; border-color: #c0c6d0; }
      .beka-feedback-btn.beka-fb-active-up { background: #e8f5e9; border-color: #4caf50; color: #2e7d32; }
      .beka-feedback-btn.beka-fb-active-down { background: #fce4ec; border-color: #ef5350; color: #c62828; }
      .beka-feedback-btn.beka-fb-disabled { opacity: 0.4; cursor: default; pointer-events: none; }

      /* Feedback Form */
      .beka-feedback-form {
        margin-top: 8px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        animation: beka-fadeIn 0.2s ease;
      }

      .beka-feedback-form-title { font-size: 13px; font-weight: 600; color: #171d27; }
      .beka-feedback-form-desc { font-size: 12px; color: #636e80; }

      .beka-feedback-textarea {
        width: 100%;
        min-height: 80px;
        padding: 10px 12px;
        border: 1px solid #dfe3ea;
        border-radius: 8px;
        font-size: 13px;
        font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
        resize: none;
        outline: none;
        background: #f7f8fa;
        color: #171d27;
        transition: border-color 0.15s, background 0.15s;
      }

      .beka-feedback-textarea::placeholder { color: #999; }
      .beka-feedback-textarea:focus { border-color: ${BRAND_COLOR}; background: #ffffff; }

      .beka-feedback-actions { display: flex; gap: 8px; justify-content: flex-end; }

      .beka-feedback-cancel-btn,
      .beka-feedback-submit-btn {
        padding: 6px 16px;
        border-radius: 6px;
        font-size: 13px;
        cursor: pointer;
        border: none;
        font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
        transition: background 0.15s;
      }

      .beka-feedback-cancel-btn { background: #eff1f5; color: #636e80; }
      .beka-feedback-cancel-btn:hover { background: #dfe3ea; }
      .beka-feedback-submit-btn { background: ${BRAND_COLOR}; color: #ffffff; }
      .beka-feedback-submit-btn:hover { background: ${BRAND_COLOR_HOVER}; }
      .beka-feedback-submit-btn:disabled { opacity: 0.5; cursor: not-allowed; }

      /* Input Area */
      .beka-input-area {
        padding: 16px;
        background: #ffffff;
        border-top: 1px solid #dfe3ea;
        box-shadow: 0 -2px 4px rgba(0, 0, 0, 0.03);
        display: flex;
        align-items: center;
        gap: 12px;
        flex-shrink: 0;
      }

      .beka-input {
        flex: 1;
        border: 1px solid #dfe3ea;
        border-radius: 8px;
        padding: 12px 16px;
        font-size: 14px;
        outline: none;
        transition: border-color 0.15s, background 0.15s;
        background: #eff1f5;
        color: #171d27;
        font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      }

      .beka-input::placeholder { color: #636e80; }
      .beka-input:focus { border-color: ${BRAND_COLOR}; background: #ffffff; }

      .beka-send-btn {
        height: 42px;
        padding: 0 20px;
        border-radius: 8px;
        background: ${BRAND_COLOR};
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background 0.15s, transform 0.1s;
        flex-shrink: 0;
      }

      .beka-send-btn:hover { background: ${BRAND_COLOR_HOVER}; }
      .beka-send-btn:active { transform: scale(0.94); }
      .beka-send-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .beka-send-btn svg { width: 16px; height: 16px; fill: white; }

      /* Product Block */
      .beka-product-block {
        display: flex;
        gap: 12px;
        margin-bottom: 16px;
        align-items: flex-start;
      }

      .beka-product-img-wrap { flex-shrink: 0; }

      .beka-product-img {
        width: 150px;
        height: 150px;
        object-fit: cover;
        border-radius: 8px;
        border: 1px solid #dfe3ea;
      }

      .beka-product-info { flex: 1; min-width: 0; }
      .beka-product-text { margin-bottom: 12px; }

      /* Mobile */
      @media (max-width: 480px) {
        .beka-trigger-btn {
          bottom: 16px;
          right: 16px;
          width: 56px;
          height: 56px;
        }

        .beka-welcome-bubble {
          bottom: 80px;
          right: 16px;
          max-width: 220px;
          font-size: 13px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  // --- Build Welcome Bubble ---
  function buildWelcomeBubble(container) {
    if (sessionStorage.getItem(SESSION_KEY)) return null;

    const bubble = document.createElement('div');
    bubble.className = 'beka-welcome-bubble';
    bubble.innerHTML = `
      <span>${WELCOME_TEXT}</span>
      <button class="beka-welcome-bubble-close" aria-label="Cerrar">&times;</button>
    `;

    container.appendChild(bubble);

    const closeBtn = bubble.querySelector('.beka-welcome-bubble-close');
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      dismissBubble(bubble);
    });

    bubble.addEventListener('click', function() {
      dismissBubble(bubble);
    });

    return bubble;
  }

  function dismissBubble(bubble) {
    if (!bubble || !bubble.parentNode) return;
    sessionStorage.setItem(SESSION_KEY, '1');
    bubble.classList.add('beka-bubble-out');
    setTimeout(() => { if (bubble.parentNode) bubble.remove(); }, 200);
  }

  // --- Build DOM ---
  function buildWidget() {
    const container = document.createElement('div');
    container.className = 'beka-widget-container';

    const triggerBtn = document.createElement('button');
    triggerBtn.className = 'beka-trigger-btn';
    triggerBtn.setAttribute('aria-label', 'Abrir chat con Beka');
    triggerBtn.innerHTML = `<img src="${BEKA_AVATAR}" alt="Beka" />`;

    const dialog = document.createElement('div');
    dialog.className = 'beka-chat-dialog';
    dialog.innerHTML = `
      <div class="beka-header">
        <div class="beka-header-avatar"><img src="${BEKA_AVATAR}" alt="Beka" /></div>
        <div class="beka-header-info">
          <div class="beka-header-title">Beka</div>
          <div class="beka-header-subtitle">Asistente IA de Blinker</div>
        </div>
        <button class="beka-header-close" aria-label="Minimizar chat">
          <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
        </button>
      </div>
      <div class="beka-messages">
        <div class="beka-welcome">
          <div class="beka-welcome-avatar"><img src="${BEKA_AVATAR}" alt="Beka" /></div>
          <div class="beka-welcome-title">¡Hola! Soy Beka</div>
          <div>Tu asistente de Blinker. ¿En qué puedo ayudarte?</div>
        </div>
      </div>
      <div class="beka-input-area">
        <input class="beka-input" type="text" placeholder="Escribe tu mensaje..." autocomplete="off" />
        <button class="beka-send-btn" aria-label="Enviar mensaje" disabled>
          <svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
        </button>
      </div>
    `;

    container.appendChild(dialog);
    container.appendChild(triggerBtn);
    document.body.appendChild(container);

    const bubble = buildWelcomeBubble(container);
    return { container, triggerBtn, dialog, bubble };
  }

  // --- Event Handlers ---
  function initEvents(elements) {
    const { triggerBtn, dialog, bubble } = elements;
    const closeBtn = dialog.querySelector('.beka-header-close');
    const input = dialog.querySelector('.beka-input');
    const sendBtn = dialog.querySelector('.beka-send-btn');
    const messagesContainer = dialog.querySelector('.beka-messages');

    function openChat() {
      isOpen = true;
      dialog.classList.add('beka-visible');
      triggerBtn.classList.add('beka-hidden');
      if (bubble && bubble.parentNode) dismissBubble(bubble);
      setTimeout(() => input.focus(), 300);
    }

    function closeChat() {
      isOpen = false;
      dialog.classList.remove('beka-visible');
      triggerBtn.classList.remove('beka-hidden');
    }

    triggerBtn.addEventListener('click', openChat);
    closeBtn.addEventListener('click', closeChat);

    if (bubble) {
      bubble.addEventListener('click', function() { openChat(); });
    }

    input.addEventListener('input', function() {
      sendBtn.disabled = !this.value.trim() || isLoading;
    });

    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey && this.value.trim() && !isLoading) {
        e.preventDefault();
        sendMessage(input, sendBtn, messagesContainer);
      }
    });

    sendBtn.addEventListener('click', function() {
      if (input.value.trim() && !isLoading) {
        sendMessage(input, sendBtn, messagesContainer);
      }
    });
  }

  // --- Send Message ---
  async function sendMessage(input, sendBtn, messagesContainer) {
    const text = input.value.trim();
    if (!text) return;

    const welcome = messagesContainer.querySelector('.beka-welcome');
    if (welcome) welcome.remove();

    addMessage(messagesContainer, text, 'user');
    input.value = '';
    sendBtn.disabled = true;
    isLoading = true;

    const typing = showTyping(messagesContainer);

    try {
      const response = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          email: sessionId,
          k_comisionista: K_COMISIONISTA,
          canal: 'widget'
        })
      });

      if (typing && typing.parentNode) typing.remove();

      let reply = '';
      const contentType = response.headers.get('content-type') || '';

      if (contentType.includes('application/json')) {
        const data = await response.json();
        reply = data.reply || data.message || data.text || data.markdown || data.output || data.response || '';
        if (!reply && typeof data === 'object') {
          if (data.data) reply = data.data.reply || data.data.message || data.data.text || '';
          if (!reply) reply = JSON.stringify(data);
        }
      } else {
        reply = await response.text();
      }

      if (reply) {
        addMessage(messagesContainer, reply, 'agent');
      } else {
        addMessage(messagesContainer, 'No he podido procesar tu mensaje. Inténtalo de nuevo.', 'agent');
      }
    } catch (error) {
      if (typing && typing.parentNode) typing.remove();
      addMessage(messagesContainer, 'Error de conexión. Inténtalo de nuevo.', 'agent');
      console.error('[Beka Widget] Error:', error);
    }

    isLoading = false;
    sendBtn.disabled = !input.value.trim();
  }

  // --- Add Message ---
  function addMessage(container, text, type) {
    const msg = document.createElement('div');
    msg.className = `beka-msg beka-msg-${type}`;

    if (type === 'agent') {
      msg.innerHTML = renderAgentContent(text);

      var feedback = document.createElement('div');
      feedback.className = 'beka-feedback';
      feedback.innerHTML = '<span class="beka-feedback-label">Valora esta respuesta</span><button class="beka-feedback-btn" data-rating="up" aria-label="Útil">&#128077;</button><button class="beka-feedback-btn" data-rating="down" aria-label="No útil">&#128078;</button>';

      var msgIndex = messages.length;
      var upBtn = feedback.querySelector('[data-rating="up"]');
      var downBtn = feedback.querySelector('[data-rating="down"]');

      upBtn.addEventListener('click', function() {
        var buttons = feedback.querySelectorAll('.beka-feedback-btn');
        buttons.forEach(function(b) { b.classList.remove('beka-fb-active-up', 'beka-fb-active-down', 'beka-fb-disabled'); });
        upBtn.classList.add('beka-fb-active-up');
        buttons.forEach(function(b) { if (b !== upBtn) b.classList.add('beka-fb-disabled'); });
        var existingForm = msg.querySelector('.beka-feedback-form');
        if (existingForm) existingForm.remove();
        sendFeedback(text, 'up', msgIndex);
      });

      downBtn.addEventListener('click', function() {
        var buttons = feedback.querySelectorAll('.beka-feedback-btn');
        buttons.forEach(function(b) { b.classList.remove('beka-fb-active-up', 'beka-fb-active-down', 'beka-fb-disabled'); });
        downBtn.classList.add('beka-fb-active-down');
        buttons.forEach(function(b) { if (b !== downBtn) b.classList.add('beka-fb-disabled'); });

        if (!msg.querySelector('.beka-feedback-form')) {
          var form = document.createElement('div');
          form.className = 'beka-feedback-form';
          form.innerHTML =
            '<div class="beka-feedback-form-title">\u00bfC\u00f3mo deber\u00eda ser la respuesta correcta?</div>' +
            '<div class="beka-feedback-form-desc">Tu feedback nos ayuda a mejorar.</div>' +
            '<textarea class="beka-feedback-textarea" placeholder="Escribe aqu\u00ed tu comentario..." rows="3"></textarea>' +
            '<div class="beka-feedback-actions">' +
            '<button class="beka-feedback-cancel-btn">Cancelar</button>' +
            '<button class="beka-feedback-submit-btn" disabled>Enviar</button>' +
            '</div>';

          var textarea = form.querySelector('.beka-feedback-textarea');
          var submitBtn = form.querySelector('.beka-feedback-submit-btn');
          var cancelBtn = form.querySelector('.beka-feedback-cancel-btn');

          textarea.addEventListener('input', function() { submitBtn.disabled = !this.value.trim(); });

          submitBtn.addEventListener('click', function() {
            var comment = textarea.value.trim();
            if (comment) {
              sendFeedback(text, 'down', msgIndex, comment);
              form.innerHTML = '<div class="beka-feedback-form-desc">\u00a1Gracias por tu feedback!</div>';
            }
          });

          cancelBtn.addEventListener('click', function() {
            form.remove();
            buttons.forEach(function(b) { b.classList.remove('beka-fb-active-up', 'beka-fb-active-down', 'beka-fb-disabled'); });
          });

          msg.appendChild(form);
          textarea.focus();
        }
      });

      msg.appendChild(feedback);
    } else {
      msg.textContent = text;
    }

    messages.push({ text, type });
    container.appendChild(msg);
    if (type === 'agent') {
      msg.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      container.scrollTop = container.scrollHeight;
    }
  }

  // --- Show Typing ---
  function showTyping(container) {
    const typing = document.createElement('div');
    typing.className = 'beka-typing';
    typing.innerHTML = `
      <div class="beka-typing-dot"></div>
      <div class="beka-typing-dot"></div>
      <div class="beka-typing-dot"></div>
    `;
    container.appendChild(typing);
    container.scrollTop = container.scrollHeight;
    return typing;
  }

  // --- Send Feedback ---
  function sendFeedback(messageText, rating, messageIndex, comment) {
    var payload = {
      type: 'feedback',
      rating: rating,
      message_text: messageText.substring(0, 500),
      message_index: messageIndex,
      k_comisionista: K_COMISIONISTA,
      email: sessionId,
      timestamp: new Date().toISOString()
    };
    if (comment) {
      payload.comment = comment;
      payload.respuesta_correcta = comment;
    }
    fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(function(err) {
      console.error('[Beka Widget] Error enviando feedback:', err);
    });
  }

  // --- Initialize ---
  function init() {
    injectStyles();
    const elements = buildWidget();
    initEvents(elements);
    console.log('[Beka Widget] Test version inicializado (black theme)');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
