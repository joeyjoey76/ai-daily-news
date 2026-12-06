#!/usr/bin/env bash
# 在 OCI 免费实例（Ubuntu）上首次部署：在实例上以 root 运行本脚本
set -euo pipefail
REPO_URL="${REPO_URL:-https://github.com/joeyjoey76/ai-daily-news.git}"
APP_DIR="/opt/ai-daily-news"

apt-get update
apt-get install -y nginx git python3

if [ ! -d "$APP_DIR/.git" ]; then
  git clone "$REPO_URL" "$APP_DIR"
else
  git -C "$APP_DIR" pull --ff-only
fi

cp "$APP_DIR/deploy/nginx.conf" /etc/nginx/sites-available/ai-daily-news
ln -sf /etc/nginx/sites-available/ai-daily-news /etc/nginx/sites-enabled/ai-daily-news
# 注意：绝不删除/修改已有的其他站点配置。本站只是新增一个 server 块，
# 与现有网站靠 server_name（域名）区分，互不影响。改完先 nginx -t 通过才 reload。
cp "$APP_DIR/deploy/ai-daily-news.cron" /etc/cron.d/ai-daily-news
chmod +x "$APP_DIR/deploy/update.sh"

nginx -t && systemctl reload nginx
# 首次采集一份当天数据
python3 "$APP_DIR/scripts/collect.py" || true
echo "Done. 开放 OCI 安全列表/防火墙的 80 端口后，用实例公网 IP 即可访问。"
echo "有域名后：把 deploy/nginx.conf 的 server_name 改为域名，再运行 sudo certbot --nginx 申请 HTTPS。"
