# 把 AI 生成的"白底黑剪影"处理成透明背景的剪影素材
# 用法：python tools/prep-figure.py 输入.png 输出.png [目标高度]
#   - 白底变透明（软阈值，保留边光）
#   - 自动裁掉四周空白
#   - 等比缩放到目标高度并优化体积
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
target_h = int(sys.argv[3]) if len(sys.argv) > 3 else 900

im = Image.open(src).convert('RGBA')
px = im.load()
w, h = im.size

# 1) 亮度 -> alpha：白底透明，剪影保留
lo, hi = 208.0, 242.0          # 低于 lo 全不透明，高于 hi 全透明
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        k = (hi - lum) / (hi - lo)
        k = 0.0 if k < 0 else (1.0 if k > 1 else k)
        # 纸面噪点去掉：alpha 很低又偏亮的像素直接清掉
        if k < 0.12:
            k = 0.0
        px[x, y] = (r, g, b, int(k * 255))

# 2) 裁掉透明边
bbox = im.getbbox()
if bbox:
    im = im.crop(bbox)

# 3) 等比缩放到目标高度
if im.height != target_h:
    nw = max(1, round(im.width * target_h / im.height))
    im = im.resize((nw, target_h), Image.LANCZOS)

# 4) 阶梯量化：剪影本身只有黑与一道边光，量化后 PNG 能小一个数量级
Q = 16
qp = im.load()
for y in range(im.height):
    for x in range(im.width):
        r, g, b, a = qp[x, y]
        qp[x, y] = ((r // Q) * Q, (g // Q) * Q, (b // Q) * Q, (a // Q) * Q)

if out == '-':
    # 某些环境里 Python 不能写文件：把 PNG 以 base64 打到 stdout，由调用方落盘
    import base64, io
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True)
    data = buf.getvalue()
    sys.stderr.write('输出 %dx%d  %d KB\n' % (im.width, im.height, len(data) // 1024))
    sys.stdout.write(base64.b64encode(data).decode('ascii'))
else:
    im.save(out, 'PNG', optimize=True)
    print('输出 %s  %dx%d  %d KB' % (out, im.width, im.height, len(open(out, 'rb').read()) // 1024))
