import { connect } from 'cloudflare:sockets';

const userID = '54c876b3-ef7d-404e-a379-01a05b0dc523';
const proxyIPs = ['104.16.132.229'];

export default {
  async fetch(request, env, ctx) {
    try {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader !== 'websocket') {
        return new Response('Loay Free Net Server is Running.', { status: 200 });
      }
      
      const webSocketPair = new WebSocketPair();
      const [client, server] = Object.values(webSocketPair);
      server.accept();
      
      handleWebSocket(server);
      
      return new Response(null, { status: 101, webSocket: client });
    } catch (err) {
      return new Response(err.toString(), { status: 500 });
    }
  }
};

async function handleWebSocket(ws) {
  let remoteSocket = null;
  ws.addEventListener('message', async (event) => {
    const message = event.data;
    if (!remoteSocket) {
      const buffer = new Uint8Array(message);
      const version = buffer[0];
      const id = Array.from(buffer.slice(1, 17)).map(b => b.toString(16).padStart(2, '0')).join('');
      const formattedID = `${id.slice(0,8)}-${id.slice(8,12)}-${id.slice(12,16)}-${id.slice(16,20)}-${id.slice(20)}`;
      
      if (formattedID !== userID) {
        ws.close();
        return;
      }
      
      remoteSocket = connect({ hostname: proxyIPs[0], port: 443 });
      remoteSocket.opened.then(() => {
        ws.send(new Uint8Array([version, 0]));
      });
      
      const writer = remoteSocket.writable.getWriter();
      writer.write(buffer.slice(18));
      writer.releaseLock();
    }
  });
}
