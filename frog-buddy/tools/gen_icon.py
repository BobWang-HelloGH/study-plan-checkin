#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""零依赖生成“旅行青蛙”风格桌面图标 frog.ico。

仅使用 Python 标准库 (struct / zlib / math)：
  1. 在 512×512 超采样画布上用解析形状绘制青蛙，2×2 区域平均得到 256×256 母版；
  2. 由母版按面积平均缩小到 16 / 32 / 48 / 64 / 256；
  3. 每个尺寸编码为带 alpha 的 PNG，再打包成标准 ICO（PNG 压缩条目）。

运行：python tools/gen_icon.py
"""
from __future__ import annotations

import math
import os
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ICO_PATH = os.path.normpath(os.path.join(HERE, "..", "frog.ico"))
MASTER = 256
SS = 2                          # 每个母版像素 2×2 超采样
ICO_SIZES = (16, 32, 48, 64, 256)


def clamp01(value: float) -> float:
    """把浮点值裁剪到 [0, 1]。"""
    return 0.0 if value < 0.0 else (1.0 if value > 1.0 else value)


def ellipse(x: float, y: float, cx: float, cy: float, rx: float, ry: float) -> float:
    """硬边椭圆覆盖度；抗锯齿由超采样完成。"""
    dx = (x - cx) / rx
    dy = (y - cy) / ry
    return 1.0 if dx * dx + dy * dy <= 1.0 else 0.0


def circle(x: float, y: float, cx: float, cy: float, radius: float) -> float:
    """硬边圆形覆盖度。"""
    return ellipse(x, y, cx, cy, radius, radius)


def over(acc, coverage: float, color, opacity: float = 1.0):
    """source-over 合成；acc 为预乘 alpha 的 (r, g, b, a) 浮点元组。"""
    if coverage <= 0.0 or opacity <= 0.0:
        return acc
    sa = coverage * opacity
    keep = 1.0 - sa
    pr, pg, pb, pa = acc
    return (
        color[0] * sa + pr * keep,
        color[1] * sa + pg * keep,
        color[2] * sa + pb * keep,
        sa + pa * keep,
    )


def hat_crown(x: float, y: float) -> float:
    """草帽帽顶：上窄下宽的圆角梯形。"""
    if not (0.055 <= y <= 0.205):
        return 0.0
    half = 0.180 - 0.075 * ((0.205 - y) / 0.150)
    if y < 0.095:
        half -= 0.018 * ((0.095 - y) / 0.040)
    return 1.0 if abs(x - 0.5) <= half else 0.0


def smile_arc(x: float, y: float) -> float:
    """微笑：下半段椭圆环。"""
    if y <= 0.625:
        return 0.0
    dx = (x - 0.5) / 0.105
    dy = (y - 0.605) / 0.090
    distance = math.sqrt(dx * dx + dy * dy)
    return 1.0 if 0.84 <= distance <= 1.16 else 0.0


def shade(x: float, y: float):
    """按绘制顺序合成一个子采样点，返回预乘 RGBA。"""
    acc = (0.0, 0.0, 0.0, 0.0)

    # 脚掌（位于身体后方）
    acc = over(acc, ellipse(x, y, 0.255, 0.865, 0.125, 0.070), (126, 182, 79))
    acc = over(acc, ellipse(x, y, 0.745, 0.865, 0.125, 0.070), (126, 182, 79))

    # 身体：深绿描边 + 上浅下深的草绿渐变
    acc = over(acc, ellipse(x, y, 0.500, 0.600, 0.365, 0.355), (63, 107, 53))
    body_t = clamp01((y - 0.28) / 0.66)
    body = (196 - 76 * body_t, 238 - 54 * body_t, 146 - 68 * body_t)
    acc = over(acc, ellipse(x, y, 0.500, 0.600, 0.345, 0.335), body)

    # 浅色肚皮
    belly_t = clamp01((y - 0.52) / 0.36)
    belly = (255 - 33 * belly_t, 254 - 12 * belly_t, 228 - 56 * belly_t)
    acc = over(acc, ellipse(x, y, 0.500, 0.710, 0.205, 0.185), belly)

    # 眼睛鼓包：描边 + 绿色球体
    for center_x in (0.325, 0.675):
        acc = over(acc, circle(x, y, center_x, 0.345, 0.164), (63, 107, 53))
        eye_t = clamp01((y - 0.20) / 0.30)
        eye_color = (187 - 38 * eye_t, 234 - 27 * eye_t, 134 - 36 * eye_t)
        acc = over(acc, circle(x, y, center_x, 0.345, 0.152), eye_color)

    # 眼白 + 瞳孔 + 双高光（小尺寸下依然醒目）
    for center_x, pupil_x in ((0.325, 0.345), (0.675, 0.695)):
        acc = over(acc, ellipse(x, y, center_x, 0.345, 0.103, 0.113), (255, 254, 246))
        acc = over(acc, circle(x, y, pupil_x, 0.355, 0.055), (48, 62, 40))
        acc = over(acc, circle(x, y, pupil_x - 0.020, 0.330, 0.019), (255, 255, 255))
        acc = over(acc, circle(x, y, pupil_x + 0.012, 0.372, 0.008), (255, 255, 255))

    # 粉色腮红
    acc = over(acc, ellipse(x, y, 0.255, 0.580, 0.072, 0.043), (246, 150, 150), 0.80)
    acc = over(acc, ellipse(x, y, 0.745, 0.580, 0.072, 0.043), (246, 150, 150), 0.80)

    # 微笑的嘴
    acc = over(acc, smile_arc(x, y), (75, 107, 58))

    # 旅行青蛙的暖黄小草帽：帽顶 -> 帽带 -> 帽檐
    hat_t = clamp01((y - 0.05) / 0.16)
    crown = (250 - 34 * hat_t, 224 - 55 * hat_t, 150 - 62 * hat_t)
    acc = over(acc, hat_crown(x, y), crown)
    if 0.103 <= y <= 0.128 and hat_crown(x, y) > 0:
        acc = over(acc, 1.0, (186, 143, 66))
    acc = over(acc, ellipse(x, y, 0.500, 0.202, 0.385, 0.083), (150, 110, 50))
    brim_t = clamp01((y - 0.13) / 0.15)
    brim = (248 - 34 * brim_t, 219 - 48 * brim_t, 140 - 56 * brim_t)
    acc = over(acc, ellipse(x, y, 0.500, 0.200, 0.370, 0.072), brim)

    # 帽顶探出的两片小草叶
    acc = over(acc, ellipse(x, y, 0.480, 0.048, 0.032, 0.022), (128, 190, 88))
    acc = over(acc, ellipse(x, y, 0.535, 0.036, 0.030, 0.020), (150, 206, 100))

    return acc


def render_master() -> list:
    """渲染 MASTER×MASTER 的预乘 RGBA 母版（扁平 float 列表）。"""
    source = MASTER * SS
    result = [0.0] * (MASTER * MASTER * 4)
    inv = 1.0 / (SS * SS)
    for sy in range(MASTER):
        for sx in range(MASTER):
            red = green = blue = alpha = 0.0
            for oy in range(SS):
                for ox in range(SS):
                    px = (sx * SS + ox + 0.5) / source
                    py = (sy * SS + oy + 0.5) / source
                    pr, pg, pb, pa = shade(px, py)
                    red += pr
                    green += pg
                    blue += pb
                    alpha += pa
            index = (sy * MASTER + sx) * 4
            result[index] = red * inv
            result[index + 1] = green * inv
            result[index + 2] = blue * inv
            result[index + 3] = alpha * inv
    return result


def downsample(source: list, source_size: int, target_size: int) -> list:
    """面积平均缩小；输入输出均为预乘 RGBA float 列表。"""
    result = [0.0] * (target_size * target_size * 4)
    for y in range(target_size):
        y0 = y * source_size // target_size
        y1 = max(y0 + 1, (y + 1) * source_size // target_size)
        for x in range(target_size):
            x0 = x * source_size // target_size
            x1 = max(x0 + 1, (x + 1) * source_size // target_size)
            red = green = blue = alpha = 0.0
            for sy in range(y0, y1):
                row_base = sy * source_size * 4
                for sx in range(x0, x1):
                    i = row_base + sx * 4
                    red += source[i]
                    green += source[i + 1]
                    blue += source[i + 2]
                    alpha += source[i + 3]
            count = (x1 - x0) * (y1 - y0)
            j = (y * target_size + x) * 4
            result[j] = red / count
            result[j + 1] = green / count
            result[j + 2] = blue / count
            result[j + 3] = alpha / count
    return result


def png_chunk(tag: bytes, data: bytes) -> bytes:
    """组装带 CRC32 的 PNG chunk。"""
    return (struct.pack(">I", len(data)) + tag + data +
            struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff))


def encode_png(premul: list, size: int) -> bytes:
    """把预乘 RGBA 转为 8bit RGBA PNG（filter 全为 None）。"""
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        row_base = y * size * 4
        for x in range(size):
            i = row_base + x * 4
            alpha = premul[i + 3]
            if alpha <= 1e-6:
                raw.extend((0, 0, 0, 0))
            else:
                inv = 1.0 / alpha
                raw.extend((
                    min(255, max(0, round(premul[i] * inv))),
                    min(255, max(0, round(premul[i + 1] * inv))),
                    min(255, max(0, round(premul[i + 2] * inv))),
                    min(255, max(0, round(alpha * 255))),
                ))
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" +
            png_chunk(b"IHDR", ihdr) +
            png_chunk(b"IDAT", zlib.compress(bytes(raw), 9)) +
            png_chunk(b"IEND", b""))


def build_ico(pngs) -> bytes:
    """把多尺寸 PNG 打包成 ICONDIR + ICONDIRENTRY 结构。"""
    header = struct.pack("<HHH", 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries = bytearray()
    payload = bytearray()
    for size, png in pngs:
        byte_size = size if size < 256 else 0
        entries.extend(struct.pack("<BBBBHHII", byte_size, byte_size, 0, 0, 1, 32,
                                   len(png), offset))
        payload.extend(png)
        offset += len(png)
    return bytes(header) + bytes(entries) + bytes(payload)


def verify_ico(path: str) -> None:
    """自检：文件头、目录项、PNG 签名 / 尺寸 / 每个 chunk 的 CRC。"""
    with open(path, "rb") as handle:
        blob = handle.read()
    assert blob[:4] == b"\x00\x00\x01\x00", "ICO 文件头错误"
    count = struct.unpack_from("<H", blob, 4)[0]
    print(f"[verify] {os.path.basename(path)}: {len(blob)} bytes, {count} 个尺寸条目")
    for i in range(count):
        width_byte, height_byte, _colors, _reserved, _planes, bits, data_len, offset = \
            struct.unpack_from("<BBBBHHII", blob, 6 + 16 * i)
        width = width_byte if width_byte else 256
        height = height_byte if height_byte else 256
        chunk = blob[offset:offset + data_len]
        assert len(chunk) == data_len, f"{width}px 数据越界"
        assert chunk[:8] == b"\x89PNG\r\n\x1a\n", f"{width}px 条目不是 PNG"
        iw, ih = struct.unpack_from(">II", chunk, 16)
        assert (iw, ih) == (width, height), f"{width}px IHDR 尺寸不符"
        pos = 8
        while pos < data_len:
            length = struct.unpack_from(">I", chunk, pos)[0]
            tag = chunk[pos + 4:pos + 8]
            body = chunk[pos + 8:pos + 8 + length]
            crc = struct.unpack_from(">I", chunk, pos + 8 + length)[0]
            assert crc == (zlib.crc32(tag + body) & 0xffffffff), f"{width}px CRC 错误"
            pos += 12 + length
        assert pos == data_len, f"{width}px 数据长度不符"
        print(f"  - {width}x{height}  RGBA bits={bits}  PNG={data_len} bytes  OK")


def main() -> None:
    """生成 frog.ico 并立即自检。"""
    master = render_master()
    pngs = []
    for size in ICO_SIZES:
        pixels = master if size == MASTER else downsample(master, MASTER, size)
        pngs.append((size, encode_png(pixels, size)))
    os.makedirs(os.path.dirname(ICO_PATH), exist_ok=True)
    with open(ICO_PATH, "wb") as handle:
        handle.write(build_ico(pngs))
    print(f"[ok] 已生成 {ICO_PATH}")
    verify_ico(ICO_PATH)


if __name__ == "__main__":
    main()
