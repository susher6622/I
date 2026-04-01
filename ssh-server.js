const http    = require('http');
const WebSocket = require('ws');
const { Client } = require('ssh2');

const PORT = 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('AX SSH Bridge running.');
});

const wss = new WebSocket.Server({ server, path: '/ssh' });

wss.on('connection', (ws) => {
  let sshClient = null;
  let stream    = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'connect') {
      sshClient = new Client();
      const config = {
        host: msg.host, port: parseInt(msg.port)||22,
        username: msg.username, readyTimeout: 15000,
      };
      if (msg.key)      config.privateKey = Buffer.from(msg.key, 'utf8');
      else if (msg.password) config.password = msg.password;

      sshClient.on('ready', () => {
        ws.send(JSON.stringify({ type:'status', text:'Connected', ok:true }));
        sshClient.shell({ term:'xterm-256color', rows:30, cols:120 }, (err, s) => {
          if (err) { ws.send(JSON.stringify({ type:'error', text:err.message })); return; }
          stream = s;
          stream.on('data',        d => ws.send(JSON.stringify({ type:'data', text:d.toString('utf8') })));
          stream.stderr.on('data', d => ws.send(JSON.stringify({ type:'data', text:d.toString('utf8') })));
          stream.on('close', () => { ws.send(JSON.stringify({ type:'status', text:'Session closed.', ok:false })); sshClient.end(); });
        });
      });
      sshClient.on('error', err => ws.send(JSON.stringify({ type:'error', text:err.message })));
      try { sshClient.connect(config); } catch(e) { ws.send(JSON.stringify({ type:'error', text:e.message })); }
      return;
    }
    if (msg.type==='input'  && stream) { stream.write(msg.data); return; }
    if (msg.type==='resize' && stream) { stream.setWindow(msg.rows, msg.cols, 0, 0); return; }
    if (msg.type==='disconnect') {
      if (stream)    try { stream.end(); }    catch {}
      if (sshClient) try { sshClient.end(); } catch {}
    }
  });

  ws.on('close', () => {
    if (stream)    try { stream.end(); }    catch {}
    if (sshClient) try { sshClient.end(); } catch {}
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  AX SSH Bridge → ws://0.0.0.0:' + PORT + '/ssh\n');
});
