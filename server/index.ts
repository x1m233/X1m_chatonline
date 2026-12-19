import { createChatServer } from './app.ts';

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';

const chat = await createChatServer();

try {
  const actualPort = await chat.listen(port, host);
  const isProduction = process.env.NODE_ENV === 'production';
  console.log('');
  console.log('  X1M Chat 2.0');
  console.log(`  ➜ 本地访问:   http://localhost:${actualPort}`);
  if (!isProduction) console.log('  ➜ 开发前端:   http://localhost:5173  (npm run dev)');
  console.log(`  ➜ 数据目录:   ${chat.dataDir}`);
  console.log('');
} catch (error) {
  console.error('[server] 启动失败:', error);
  await chat.close().catch(() => undefined);
  process.exit(1);
}

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] 收到 ${signal}，正在安全关闭...`);
  try {
    await chat.close();
  } catch (error) {
    console.error('[server] 关闭时出错:', error);
  }
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
