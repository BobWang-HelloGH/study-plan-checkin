#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""零依赖手写 Windows Shell Link (.lnk) 快捷方式。

不使用 PowerShell COM（本机安全策略拦截 WScript.Shell），仅用 struct 按
MS-SHLLINK 规范拼装 ShellLinkHeader + LinkInfo + StringData + TerminalBlock。

运行：python tools/gen_shortcut.py
"""
from __future__ import annotations

import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.normpath(os.path.join(HERE, ".."))
ICON_PATH = os.path.join(APP_DIR, "frog.ico")
ELECTRON_EXE = os.path.normpath(os.path.join(
    APP_DIR, "..", ".electron-probe", "node_modules", "electron", "dist", "electron.exe"))
LNK_PATH = r"D:\系统默认\虚拟C盘\学习青蛙.lnk"

# 标准 Shell Link CLSID: 00021401-0000-0000-C000-000000000046
LINK_CLSID = bytes.fromhex("0114020000000000c000000000000046")

# HasLinkInfo | HasName | HasWorkingDir | HasArguments | HasIconLocation | IsUnicode
LINK_FLAGS = 0x02 | 0x04 | 0x10 | 0x20 | 0x40 | 0x80

LINK_INFO_HEADER_SIZE = 0x1C
DRIVE_FIXED = 3
SW_SHOWNORMAL = 1


def wide_string(text: str) -> bytes:
    """把字符串编码为 [UINT16 字符数][UTF-16LE 字符数据]。"""
    encoded = text.encode("utf-16le")
    return struct.pack("<H", len(encoded) // 2) + encoded


def build_link_info(target_path: str) -> bytes:
    """构造包含本地路径的 LinkInfo（VolumeID + LocalBasePath + CommonPathSuffix）。"""
    local_base_path = target_path.encode("ascii") + b"\x00"
    volume_label = b"FROG\x00"
    volume_id_size = 16 + len(volume_label)
    volume_id = struct.pack("<IIII", volume_id_size, DRIVE_FIXED, 0, 16) + volume_label

    local_base_path_offset = LINK_INFO_HEADER_SIZE + len(volume_id)
    suffix_offset = local_base_path_offset + len(local_base_path)
    link_info_size = suffix_offset + 1  # 结尾的 CommonPathSuffix 空字符

    header = struct.pack(
        "<IIIIIII",
        link_info_size,
        LINK_INFO_HEADER_SIZE,
        0x01,  # VolumeIDAndLocalBasePath
        LINK_INFO_HEADER_SIZE,  # VolumeIDOffset
        local_base_path_offset,
        0,  # 无网络相对链接
        suffix_offset,
    )
    return header + volume_id + local_base_path + b"\x00"


def build_lnk() -> bytes:
    """按规范顺序拼装完整 .lnk 二进制内容。"""
    if not os.path.isfile(ELECTRON_EXE):
        raise FileNotFoundError(f"未找到 Electron 主程序: {ELECTRON_EXE}")
    if not os.path.isfile(ICON_PATH):
        raise FileNotFoundError(f"未找到图标文件: {ICON_PATH}")

    # 76 字节 ShellLinkHeader
    header = (struct.pack("<I", 0x4C) + LINK_CLSID +
              struct.pack("<IIQQQIiIHHII", LINK_FLAGS, 0, 0, 0, 0, 0, 0,
                          SW_SHOWNORMAL, 0, 0, 0, 0))
    assert len(header) == 76, "ShellLinkHeader 长度必须为 76 字节"

    link_info = build_link_info(ELECTRON_EXE)
    # StringData 顺序：NAME, RELATIVE_PATH(无), WORKING_DIR, ARGUMENTS, ICON_LOCATION
    strings = (wide_string("学习青蛙") +
               wide_string(APP_DIR) +
               wide_string('"' + APP_DIR + '"') +
               wide_string(ICON_PATH))
    terminal = struct.pack("<I", 0)
    return header + link_info + strings + terminal


def verify_lnk(path: str) -> None:
    """回读并解析刚写出的 .lnk，核对目标、参数、工作目录与图标位置。"""
    with open(path, "rb") as handle:
        blob = handle.read()
    assert len(blob) >= 76, "文件过短，不是有效 Shell Link"
    header_size, clsid = struct.unpack_from("<I16s", blob, 0)
    assert header_size == 0x4C and clsid == LINK_CLSID, "Shell Link 头/CLSID 错误"
    flags = struct.unpack_from("<I", blob, 20)[0]
    assert flags & 0x02 and flags & 0x80, "缺少 LinkInfo 或 Unicode 标志"

    info_size, info_header, info_flags, volume_off, lbp_off, _net_off, suffix_off = \
        struct.unpack_from("<IIIIIII", blob, 76)
    assert info_header == LINK_INFO_HEADER_SIZE and info_flags == 0x01, "LinkInfo 格式错误"
    local_path = blob[76 + lbp_off:76 + suffix_off].rstrip(b"\x00").decode("ascii")
    assert local_path == ELECTRON_EXE, f"目标路径不符: {local_path}"

    position = 76 + info_size
    expected = ["学习青蛙", APP_DIR, '"' + APP_DIR + '"', ICON_PATH]
    for index, want in enumerate(expected):
        char_count = struct.unpack_from("<H", blob, position)[0]
        position += 2
        value = blob[position:position + char_count * 2].decode("utf-16le")
        position += char_count * 2
        assert value == want, f"StringData[{index}] 不符: {value!r}"
    assert struct.unpack_from("<I", blob, position)[0] == 0, "缺少 TerminalBlock"
    assert position + 4 == len(blob), "存在多余数据"

    print(f"[verify] {path}")
    print(f"  - size       : {len(blob)} bytes")
    print(f"  - target     : {local_path}")
    print(f"  - arguments  : {expected[2]}")
    print(f"  - working dir: {expected[1]}")
    print(f"  - icon       : {expected[3]}")
    print("  - structure  : OK")


def main() -> None:
    """生成桌面快捷方式并自检；保留原有 .bat 不做删除。"""
    os.makedirs(os.path.dirname(LNK_PATH), exist_ok=True)
    with open(LNK_PATH, "wb") as handle:
        handle.write(build_lnk())
    print(f"[ok] 已生成 {LNK_PATH}")
    verify_lnk(LNK_PATH)


if __name__ == "__main__":
    main()
