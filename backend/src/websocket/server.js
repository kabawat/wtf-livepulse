const { WebSocketServer, WebSocket } = require('ws');
const { logger } = require('../lib/logger');

const MAX_BUFFERED = 1024 * 1024;

function createWsServer(server, { path = '/ws', heartbeatMs = 30000 } = {}) {
  const wss = new WebSocketServer({ server, path });

  wss.on('connection', (socket) => {
    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('error', (err) => logger.warn({ err: err.message }, 'websocket client error'));
  });

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();

  function broadcast(event) {
    const data = JSON.stringify(event);
    for (const socket of wss.clients) {
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < MAX_BUFFERED) {
        socket.send(data);
      }
    }
  }

  function close() {
    clearInterval(heartbeat);
    for (const socket of wss.clients) socket.terminate();
    return new Promise((resolve) => wss.close(resolve));
  }

  return { broadcast, close };
}

module.exports = { createWsServer };
