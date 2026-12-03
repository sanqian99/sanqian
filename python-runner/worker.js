'use strict';

const PYODIDE_CDN = 'https://fastly.jsdelivr.net/pyodide/v0.29.0/full/';
const FONT_URL = 'https://fastly.jsdelivr.net/gh/notofonts/noto-cjk@Sans2.004/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf';
let runtimePromise, currentId, running = false, plotting = false, namespace;
const send = (type, extra = {}) => self.postMessage({ id: currentId, type, ...extra });
self.__hexoEmitPNG = encoded => {
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  self.postMessage({ id: currentId, type: 'image', buffer: bytes.buffer }, [bytes.buffer]);
};

async function runtime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      importScripts(PYODIDE_CDN + 'pyodide.js');
      const py = await loadPyodide({
        indexURL: PYODIDE_CDN,
        stdout: text => send('stdout', { text }),
        stderr: text => send('stderr', { text })
      });
      py.setStdin({ stdin: () => { throw new Error('此代码块暂不支持 input()，请在代码中直接赋值'); } });
      namespace = py.runPython('dict(__name__="__main__")');
      return py;
    })();
  }
  try { return await runtimePromise; }
  catch (error) { runtimePromise = undefined; throw error; }
}

self.onmessage = async ({ data }) => {
  if (running) return;
  running = true;
  currentId = data.id;
  const start = performance.now();
  try {
    const py = await runtime();
    if (data.plot && !plotting) {
      send('status', { text: '正在加载 NumPy / Matplotlib……' });
      await py.loadPackage('matplotlib', {
        messageCallback: text => send('status', { text }),
        errorCallback: text => send('stderr', { text })
      });
      send('status', { text: '正在加载思源中文绘图字体（首次约 16 MB）……' });
      const fontResponse = await fetch(FONT_URL);
      if (!fontResponse.ok) throw new Error('中文字体加载失败：HTTP ' + fontResponse.status);
      py.FS.writeFile('/tmp/NotoSansCJKsc-Regular.otf', new Uint8Array(await fontResponse.arrayBuffer()));
      py.runPython(`
import matplotlib as _hexo_mpl
_hexo_mpl.use("Agg", force=True)
import matplotlib.pyplot as _hexo_plt
from matplotlib import font_manager as _hexo_fm
_hexo_fm.fontManager.addfont('/tmp/NotoSansCJKsc-Regular.otf')
_hexo_mpl.rcParams['font.family'] = ['Noto Sans CJK SC', 'DejaVu Sans']
_hexo_mpl.rcParams['axes.unicode_minus'] = False
import io as _hexo_io
import base64 as _hexo_base64
from js import __hexoEmitPNG as _hexo_emit

def _hexo_show(*args, **kwargs):
    for _number in _hexo_plt.get_fignums():
        _fig = _hexo_plt.figure(_number)
        _buffer = _hexo_io.BytesIO()
        _fig.savefig(_buffer, format="png", dpi=110, bbox_inches="tight")
        _hexo_emit(_hexo_base64.b64encode(_buffer.getvalue()).decode("ascii"))
        _buffer.close()
        _hexo_plt.close(_fig)

_hexo_plt.show = _hexo_show
`);
      plotting = true;
    }
    if (plotting) py.runPython('_hexo_plt.close("all")');
    send('status', { text: 'Python 正在运行……' });
    const result = await py.runPythonAsync(data.code, { globals: namespace });
    if (result !== undefined && result !== null) send('stdout', { text: String(result) });
    if (result && typeof result.destroy === 'function') result.destroy();
    if (plotting) py.runPython('_hexo_show()');
    send('done', { ms: performance.now() - start });
  } catch (error) {
    send('error', { text: String(error) });
  } finally {
    running = false;
  }
};
