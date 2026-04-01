# proxy_server.py
# 本地代理转发器
# 运行方式: 双击此文件，或在命令行输入: python proxy_server.py
# 关闭: 按 Ctrl+C

import http.server
import http.client
import socketserver
import json
import urllib.parse
import sys
import os

# ─────────────────────────────────────────────
# 配置
# ─────────────────────────────────────────────
PORT = 8765
UPSTREAM = "music-api.gdstudio.xyz"

# 如果需要指定端口（默认443）
UPSTREAM_PORT = 443
USE_HTTPS = True

class ProxyHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        print(f"[代理] {args[0]}")

    def do_GET(self):
        # 构造转发到上游的路径
        path = self.path
        if path.startswith('/'):
            upstream_path = path
        else:
            upstream_path = '/' + path

        try:
            if USE_HTTPS:
                conn = http.client.HTTPSConnection(UPSTREAM, UPSTREAM_PORT, timeout=15)
            else:
                conn = http.client.HTTPConnection(UPSTREAM, UPSTREAM_PORT, timeout=15)

            # 转发原始 query string
            conn.request("GET", upstream_path, headers={
                "Host": UPSTREAM,
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "zh-CN,zh;q=0.9",
                "Referer": "https://music.gdstudio.xyz/",
                "Origin": "https://music.gdstudio.xyz",
            })

            resp = conn.getresponse()
            body = resp.read()

            # 返回给客户端
            self.send_response(resp.status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()
            self.wfile.write(body)
            conn.close()

            print(f"[OK] {upstream_path} -> {resp.status}")

        except Exception as e:
            print(f"[错误] {upstream_path} -> {e}")
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode())

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()


def get_local_ip():
    """获取本机局域网IP"""
    try:
        import socket
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except:
        return "127.0.0.1"

if __name__ == "__main__":
    local_ip = get_local_ip()
    print("=" * 50)
    print("  🎵 点歌台 API 代理服务器")
    print("=" * 50)
    print(f"  本地地址: http://127.0.0.1:{PORT}")
    print(f"  局域网:   http://{local_ip}:{PORT}")
    print()
    print("  小程序手机预览时，API 地址填:")
    print(f"  → http://{local_ip}:{PORT}")
    print()
    print("  按 Ctrl+C 停止服务器")
    print("=" * 50)

    with socketserver.TCPServer(("", PORT), ProxyHandler) as httpd:
        httpd.serve_forever()
