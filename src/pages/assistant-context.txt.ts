// Системний контекст AI-помічника. Його читає сервіс chat/ на сервері після кожної збірки.
import { contextText } from '../lib/knowledge';
export const GET = () => new Response(contextText(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
