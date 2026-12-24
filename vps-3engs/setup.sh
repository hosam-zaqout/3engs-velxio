#!/bin/bash
# One-time preparation of a fresh Ubuntu 24.04 server. Safe to run again.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
[ "$(uname -m)" = x86_64 ] || { echo "This image needs an x86 server (not ARM / CAX)"; exit 1; }

apt-get update -q
apt-get install -yq docker.io docker-compose-v2 ufw unattended-upgrades iptables curl
systemctl enable --now docker

# Security updates every day, by themselves
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

# SSH by key only — and only if a key is really there, so nobody is locked out
if [ -s /root/.ssh/authorized_keys ]; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/00-3engs.conf
  sshd -t && systemctl reload ssh
else
  echo "WARNING: no SSH key found, password sign-in stays on"
fi

ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
ufw --force enable

# Memory cushion for parallel builds
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon -a

# Containers must not reach the provider's metadata address
cat > /etc/systemd/system/3engs-firewall.service <<'U'
[Unit]
After=docker.service
Requires=docker.service
PartOf=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'iptables -C DOCKER-USER -d 169.254.0.0/16 -j DROP 2>/dev/null || iptables -I DOCKER-USER -d 169.254.0.0/16 -j DROP'
[Install]
WantedBy=multi-user.target docker.service
U

# Restart the simulator if it stops answering
cat > /etc/systemd/system/3engs-watch.service <<'U'
[Service]
Type=oneshot
ExecStart=/bin/sh -c 'for c in $(docker ps -q --filter label=com.docker.compose.project=sim --filter health=unhealthy); do docker restart $c; done'
U
cat > /etc/systemd/system/3engs-watch.timer <<'U'
[Timer]
OnBootSec=5min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
U
systemctl daemon-reload
systemctl enable --now 3engs-firewall.service 3engs-watch.timer
mkdir -p /opt/3engs-sim/cache/artifacts-3eng
echo "SETUP OK: $(nproc) CPUs, $(free -g | awk '/^Mem/{print $2}') GB RAM, $(df -h / | awk 'NR==2{print $4}') free"
