(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const mount = () => document.querySelectorAll('.hexo-python').forEach(block => {
    if (block.dataset.mounted) return;
    block.dataset.mounted = 'true';
    const code = block.querySelector('textarea');
    const initial = code.value;
    const run = block.querySelector('[data-action="run"]');
    const stop = block.querySelector('[data-action="stop"]');
    const reset = block.querySelector('[data-action="reset"]');
    const output = block.querySelector('.hexo-python__output');
    const plots = block.querySelector('.hexo-python__plots');
    const status = block.querySelector('.hexo-python__status');
    let worker, timer, busy = false, runId = 0, bytes = 0, truncated = false;
    let urls = [];
    const clearPlots = () => {
      urls.forEach(url => URL.revokeObjectURL(url));
      urls = [];
      plots.replaceChildren();
    };
    const append = text => {
      if (truncated) return;
      bytes += text.length;
      if (bytes > 100000) {
        output.textContent += '\n[输出过长，已截断显示]';
        truncated = true;
        return;
      }
      output.textContent += text;
      output.scrollTop = output.scrollHeight;
    };
    const finish = text => {
      clearTimeout(timer);
      busy = false;
      run.disabled = false;
      stop.disabled = true;
      status.textContent = text;
    };
    const terminate = () => {
      if (worker) worker.terminate();
      worker = undefined;
    };
    const cancel = text => {
      ++runId;
      terminate();
      finish(text);
    };
    const addImage = buffer => {
      const url = URL.createObjectURL(new Blob([buffer], { type: 'image/png' }));
      urls.push(url);
      const figure = document.createElement('figure');
      const img = document.createElement('img');
      img.src = url;
      img.alt = 'Python Matplotlib 绘图 ' + urls.length;
      const caption = document.createElement('figcaption');
      const link = document.createElement('a');
      link.href = url;
      link.download = 'python-figure-' + urls.length + '.png';
      link.textContent = '下载 PNG';
      caption.append(link);
      figure.append(img, caption);
      plots.append(figure);
    };
    run.addEventListener('click', () => {
      if (busy) return;
      const id = ++runId;
      busy = true;
      bytes = 0;
      truncated = false;
      output.textContent = '';
      clearPlots();
      run.disabled = true;
      stop.disabled = false;
      status.textContent = '正在初始化 Python，首次加载稍慢……';
      try {
        if (!worker) {
          worker = new Worker(new URL('worker.js?v=4', base));
          worker.onmessage = ({ data }) => {
            if (data.id !== runId) return;
            switch (data.type) {
              case 'status': status.textContent = data.text; break;
              case 'stdout': case 'stderr': append(data.text + '\n'); break;
              case 'image': addImage(data.buffer); break;
              case 'done':
                if (!output.textContent) output.textContent = plots.childElementCount ? '(绘图完成)' : '(运行完成，没有输出)';
                finish('运行完成 · ' + (data.ms / 1000).toFixed(2) + ' 秒');
                break;
              case 'error': append('\n' + data.text); finish('运行出错，可修改后重试'); break;
            }
          };
          worker.onerror = event => {
            append('\n运行环境错误：' + event.message);
            terminate();
            finish('加载失败，可重试');
          };
        }
        worker.postMessage({ id, code: code.value, plot: block.dataset.plot === 'true' });
        timer = setTimeout(() => {
          cancel('已停止：超过 120 秒上限');
          append('\n[执行或初始化超时，环境已重置]');
        }, 120000);
      } catch (error) {
        append(String(error));
        terminate();
        finish('运行环境创建失败');
      }
    });
    stop.addEventListener('click', () => { cancel('已停止 · 下次运行将重新初始化'); append('\n[已停止执行]'); });
    reset.addEventListener('click', () => {
      cancel('已重置代码与 Python 环境');
      code.value = initial;
      output.textContent = '点击运行查看结果';
      clearPlots();
    });
    code.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        run.click();
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        const start = code.selectionStart, end = code.selectionEnd;
        code.setRangeText('    ', start, end, 'end');
      }
    });
    window.addEventListener('pagehide', () => { terminate(); clearTimeout(timer); clearPlots(); }, { once: true });
  });
  mount();
  document.addEventListener('pjax:complete', mount);
})();
