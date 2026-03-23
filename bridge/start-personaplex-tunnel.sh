#!/bin/bash
# PersonaPlex SSH Tunnel
# Forwards Vast.ai PersonaPlex (port 8081) to localhost
#
# Usage: ./start-personaplex-tunnel.sh
# Stop:  kill $(lsof -ti:8081)

SSH_KEY="$HOME/.ssh/vast_ai_key"
REMOTE="root@1.208.108.242"
PORT=54651
LOCAL_PORT=8081
REMOTE_PORT=8081

echo "[tunnel] Connecting to Vast.ai PersonaPlex..."
echo "[tunnel] PersonaPlex will be available at http://localhost:${LOCAL_PORT}"
echo "[tunnel] Press Ctrl+C to stop"

ssh -p $PORT \
  -i "$SSH_KEY" \
  -o StrictHostKeyChecking=no \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -N -L ${LOCAL_PORT}:localhost:${REMOTE_PORT} \
  "$REMOTE"
