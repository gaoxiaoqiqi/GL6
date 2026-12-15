'use strict';

// Keep the failure visible even on pages with disappearing status messages.
function showGL6SetupProblem(error) {
  if (!String(error?.message).includes('WebGL2 unavailable')) return false;
  if (document.getElementById('webgl-unavailable')) return true;
  const box = document.createElement('dialog');
  box.id = 'webgl-unavailable';
  box.style.cssText =
    'width:min(440px,85vw);box-sizing:border-box;background:white;color:#1e304e;border:1px solid #dbe2f0;border-radius:16px;padding:28px;box-shadow:0 16px 70px #14284c20;font:15px/1.7 system-ui;';
  const title = document.createElement('strong');
  title.textContent = '无法启动 WebGL2';
  title.style.fontSize = '20px';
  const detail = document.createElement('p');
  detail.textContent =
    '浏览器未能创建图形上下文。请检查硬件加速是否已启用，关闭其他占用图形资源的页面后重试，或换用支持 WebGL2 的浏览器。';
  detail.style.margin = '12px 0 20px';
  const retry = document.createElement('button');
  retry.textContent = '重新加载';
  retry.onclick = () => location.reload();
  retry.style.cssText =
    'background:#305dd6;color:white;border:0;border-radius:8px;cursor:pointer;padding:9px 16px;font-size:14px;';
  box.append(title, detail, retry);
  document.body.append(box);
  box.showModal();
  return true;
}
