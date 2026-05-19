import { connect } from 'cloudflare:sockets';

// المعطيات الثابتة تاعك
const userID = '54c876b3-ef7d-404e-a379-01a05b0dc523';

export default {
  async fetch(request, env, ctx) {
    try {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader !== 'websocket') {
        return new Response('Loay Pages VLESS Server is Active.', { status: 200 });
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
  let writer = null;

  ws.addEventListener('message', async (event) => {
    const message = event.data;
    const buffer = new Uint8Array(message);

    if (!remoteSocket) {
      // 1. التحقق من الـ UUID (الحساب تعك)
      const version = buffer[0];
      const id = Array.from(buffer.slice(1, 17)).map(b => b.toString(16).padStart(2, '0')).join('');
      const formattedID = `${id.slice(0,8)}-${id.slice(8,12)}-${id.slice(12,16)}-${id.slice(16,20)}-${id.slice(20)}`;
      
      if (formattedID !== userID) {
        ws.close();
        return;
      }
      
      // 2. فك تشفير عنوان الهدف (Target Address & Port) المبعوث من التلفون
      let portOffset = 17;
      const port = (buffer[portOffset] << 8) | buffer[portOffset + 1];
      
      let addressOffset = 19;
      const addressType = buffer[addressOffset];
      let address = '';
      let addressLength = 0;

      if (addressType === 1) { // IPv4
        address = Array.from(buffer.slice(addressOffset + 1, addressOffset + 5)).join('.');
        addressLength = 4;
      } else if (addressType === 2) { // Domain Name
        addressLength = buffer[addressOffset + 1];
        address = new TextDecoder().decode(buffer.slice(addressOffset + 2, addressOffset + 2 + addressLength));
        addressLength += 1; // زيادة بايت الطول
      } else if (addressType === 3) { // IPv6
        addressLength = 16;
        // تحويل مبسط لعناوين الـ IPv6 إذا استعملت
      }

      // حساب مكان بداية البيانات الفعلية (Payload)
      const commandLength = buffer[17 + 1 + 1 + addressLength]; 
      const actualDataOffset = addressOffset + 1 + addressLength + 1; 

      // 3. الاتصال بالإنترنت الحقيقية وتوجيه البيانات قبالة
      try {
        remoteSocket = connect({ hostname: address, port: port });
        await remoteSocket.opened;
        
        // إرسال استجابة الموافقة للتلفون (VLESS response header)
        ws.send(new Uint8Array([version, 0]));
        
        writer = remoteSocket.writable.getWriter();
        if (buffer.length > actualDataOffset) {
          await writer.write(buffer.slice(actualDataOffset));
        }
        
        // تحويل البيانات القادمة من السيرفر وإرجاعها للتلفون
        linkSockets(remoteSocket, ws);
      } catch (e) {
        ws.close();
        return;
      }
    } else {
      // إذا كان الاتصال مفتوح ديجا، ابعث البيانات ديريكت للسيرفر المستهدف
      if (writer) {
        await writer.write(buffer);
      }
    }
  });

  ws.addEventListener('close', () => {
    if (remoteSocket) remoteSocket.close();
  });
}

async function linkSockets(remoteSocket, ws) {
  const reader = remoteSocket.readable.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      ws.send(value);
    }
  } catch (err) {
    ws.close();
  } finally {
    reader.releaseLock();
  }
}
