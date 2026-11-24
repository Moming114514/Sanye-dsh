# 迁移清单（阿里云 → 腾讯云，2026-12 计划）

> 目标机：4C4G（或 2C8G）Ubuntu 24.04+，公网 IP 固定，磁盘 ≥60G。
> 原则：新机先跑通、再切流量；旧机保留 7 天可回滚。

## 0. 迁移前检查（旧机）
- [ ] `df -h` 根分区 <70%；`free -m` 有 swap
- [ ] `systemctl list-units --type=service --state=running | grep -E 'dsh|surf|asr|her'`
- [ ] 记录版本：`dsh --version`、`node -v`、`docker ps --format '{{.Image}}'`
- [ ] 备份：`tar czf /tmp/surfcore-$(date +%F).tgz -C /home/dsh apps/surfcore state备份`
- [ ] 导出 NapCat 配置：`/home/dsh/napcat/config/onebot11*.json`
- [ ] 导出 `~/.dsh/`（含 `.credentials.yaml`、`surfcore/characters/`、`surfcore/state/`）

## 1. 新机基线
- [ ] 创建 dsh 用户、`mkdir -p /opt /home/dsh/apps`
- [ ] 安装 Node v22：解压到 `/opt/node-v22.23.4`，`ln -s /opt/node-v22.23.4/bin/* /usr/local/bin/`
- [ ] `npm i -g @deepseek-ai/dsh@<当前版本>`
- [ ] 系统：`vm.swappiness=0`? 不——保持 60；`zram 1G`；`fail2ban`；sshd 只允许密钥

## 2. 服务
- [ ] `dsh-web.service`（`web --host 127.0.0.1 --port 3080 --no-open`，User=dsh）
- [ ] `surfcore-bridge.service`（`node src/bridge.js`，WorkingDirectory，Restart=always）
- [ ] `surfcore-bridge-watch.timer`（探 3080/3100/3001，不 pgrep）
- [ ] `asr-shim.socket/.service`（8765，空闲 300s 退出）
- [ ] `her-console.service`（0.0.0.0:7800，token 在 `/opt/her-console/token.txt`）
- [ ] `surfcore-digest.timer`(18:00) / `surfcore-vec.timer`(04:40) / `surfcore-balance.timer`(23:55) / `token-snapshot.timer`(00:05)

## 3. 数据拷贝
- [ ] `rsync -a /home/dsh/apps/surfcore <new>:/home/dsh/apps/`
- [ ] `rsync -a /home/dsh/.dsh <new>:/home/dsh/`（.credentials.yaml 600）
- [ ] `rsync -a /home/dsh/napcat <new>:/home/dsh/`
- [ ] `rsync -a /opt/her-console <new>:/opt/`

## 4. NapCat
- [ ] `docker run -d --name napcat --restart=always --privileged -p 127.0.0.1:6099:6099 -p 127.0.0.1:3000:3000 -p 127.0.0.1:3001:3001 -v /home/dsh/napcat:/app/napcat mlikiowa/napcat-docker:latest`
- [ ] 用面板扫码登录（**别用截图里的二维码，TTL 1~2 分钟**）
- [ ] 验证：`curl -s -H "Authorization: Bearer <token>" http://127.0.0.1:3000/get_login_info`

## 5. 切换验证
- [ ] 私聊发一句，5 秒内回
- [ ] 群里 @ 一次，能回
- [ ] `npm run verify` = VERIFY_PASS
- [ ] 面板 7800 打开、`/api/cost` 有数
- [ ] `journalctl -u surfcore-bridge --since -10min` 无 ReferenceError/TDZ

## 6. 回收
- [ ] 旧机 `systemctl stop` 全部 surfcore 服务（保留 7 天）
- [ ] 观察 48h 无异常后销毁
