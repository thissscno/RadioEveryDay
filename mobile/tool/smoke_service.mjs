// Test-only TLS listener for the real private backend. Never enable providers.
import { makeServer } from '../../mobile-service/index.mjs';
import { createServer } from 'node:https';
import { readFileSync, writeFileSync } from 'node:fs';
const [, , dir] = process.argv;
const api = makeServer({MOBILE_ACCESS_TOKEN:'temporary-local-test'},()=>{throw Error('unexpected upstream request')});
const server = createServer({cert:readFileSync(dir+'/crt'),key:readFileSync(dir+'/key')},api.listeners('request')[0]);
server.listen(0,'127.0.0.1',()=>writeFileSync(dir+'/port',String(server.address().port)));
