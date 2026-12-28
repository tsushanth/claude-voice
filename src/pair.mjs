import { Auth } from './auth.mjs';
console.log('Pairing code (10 minutes, one use):', new Auth(new URL('../state/auth.json', import.meta.url).pathname).newCode());
