import type { Config } from 'tailwindcss';
export default { content: ['./app/**/*.{ts,tsx}'], theme: { extend: { colors: { ink:'#171a21', muted:'#777d8b', line:'#e9eaf0', violet:'#7058e8', canvas:'#f7f7fa' }, boxShadow:{card:'0 2px 12px rgba(29,32,47,.04)'} } }, plugins: [] } satisfies Config;
