import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import http from 'node:http';

const requestedApiPort = Number(process.env.PIKIPICK_ISOLATED_API_PORT || '8011');
if (![8011, 8012, 8013, 8014, 8015, 8016].includes(requestedApiPort)) throw new Error('Unsupported isolated API port');
const apiPort = requestedApiPort;
const webPort = apiPort === 8011 ? 5181 : apiPort === 8012 ? 5182 : apiPort === 8013 ? 5183 : apiPort === 8014 ? 5184 : apiPort === 8015 ? 5185 : 5186;
const api = `http://127.0.0.1:${apiPort}`;
const prefix = '/__isolated_api';
const csp = `default-src 'self'; connect-src 'self' ws://127.0.0.1:${webPort}; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`;

export default defineConfig(({ mode }) => {
  if (mode !== 'isolated' || process.env.VITE_API_BASE_URL !== prefix ||
      process.env.VITE_LEARNING_API_RECORDING_ENABLED !== 'true') {
    throw new Error('Isolated frontend requires explicit isolated mode and exact API configuration');
  }
  return {
    define: {
      'import.meta.env.VITE_DAILY_REVIEW_ENABLED': JSON.stringify([8012, 8013, 8014, 8015].includes(apiPort) ? 'true' : 'false'),
      'import.meta.env.VITE_PERSISTENT_PHASE01_REVIEW': JSON.stringify(apiPort === 8016 ? 'true' : 'false'),
      'import.meta.env.VITE_ISOLATED_STORAGE_MODE': JSON.stringify(apiPort === 8016 ? 'persistent' : 'temporary'),
    },
    plugins: [react(), {
      name: 'isolated-api-guard',
      configureServer(server) {
        server.middlewares.use('/__safety_check', (req, res) => {
          if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': csp });
          res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>PIKIPICK 격리 안전 점검</title></head><body><h1>격리 안전 점검 전용</h1><p>놀이를 실행하지 않습니다. 개발자 도구를 연 뒤 아래 버튼을 누르세요.</p><button id="check">안전한 GET 요청 점검</button><pre id="output">대기 중</pre><script>
const out=document.getElementById('output');
document.getElementById('check').onclick=async()=>{
 out.textContent='점검 중…'; const violations=[];
 const onViolation=e=>violations.push(e.blockedURI+' ('+e.violatedDirective+')');
 document.addEventListener('securitypolicyviolation',onViolation);
 const checks=[['격리 API','/__isolated_api/health/db'],['공통 API 8000','http://127.0.0.1:8000/health'],['외부 주소','https://example.com/']];
 const rows=[];
 for(const [label,url] of checks){try{const r=await fetch(url,{method:'GET',credentials:'omit',cache:'no-store'});rows.push(label+': HTTP '+r.status+(label==='격리 API'?' '+await r.text():''));}catch{rows.push(label+': 요청 실패 (Console과 CSP 위반 메시지 확인)');}}
 await new Promise(resolve=>setTimeout(resolve,300)); document.removeEventListener('securitypolicyviolation',onViolation);
 out.textContent=rows.join('\\n')+'\\nCSP 위반: '+(violations.length?violations.join(', '):'없음 — 차단 확인 불가');
};</script></body></html>`);
        });
        server.middlewares.use(prefix, async (req, res) => {
          try {
            const probe = await fetch(`${api}/__isolated_identity`, { signal: AbortSignal.timeout(2000), redirect: 'error' });
            const identity = await probe.json();
            if (apiPort === 8016) {
              if (!probe.ok || identity.mode !== 'isolated-file-v1' || identity.database !== 'sqlite-file'
                  || identity.data_origin !== 'synthetic' || identity.phase01_review !== true) throw new Error('wrong persistent review target');
            } else {
              if (!probe.ok || identity.mode !== 'isolated-memory-v1' || identity.database !== 'sqlite-memory') throw new Error('wrong target');
              if (apiPort === 8012 && identity.daily_review !== true) throw new Error('legacy daily review fixture required');
              if ([8013, 8014, 8015].includes(apiPort) && identity.phase01_review !== true) throw new Error('Phase 01 review fixture required');
            }
            const path = req.url || '/';
            if (!path.startsWith('/api/') && path !== '/health/db') throw new Error('disallowed path');
            if (path.includes('\\') || path.startsWith('//')) throw new Error('invalid path');
            const upstream = http.request({ hostname: '127.0.0.1', port: apiPort, method: req.method, path,
              headers: { ...req.headers, host: `127.0.0.1:${apiPort}` } }, response => {
              if ((response.statusCode || 0) >= 300 && (response.statusCode || 0) < 400) {
                response.resume(); res.writeHead(502); res.end('Redirect blocked'); return;
              }
              res.writeHead(response.statusCode || 502, response.headers); response.pipe(res);
            });
            upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('Isolated API unavailable'); });
            req.pipe(upstream);
          } catch {
            res.writeHead(503, { 'Content-Type': 'text/plain' }); res.end('Isolated API unavailable or invalid');
          }
        });
      },
    }],
    server: { host: '127.0.0.1', port: webPort, strictPort: true,
      headers: { 'Content-Security-Policy': csp, 'Cache-Control': 'no-store' },
      watch: { ignored: ['**/.chrome-terrain/**'] } },
  };
});
