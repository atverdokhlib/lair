import { knowledge } from '../lib/knowledge';
export const GET = () => new Response(JSON.stringify(knowledge), { headers: { 'Content-Type': 'application/json' } });
