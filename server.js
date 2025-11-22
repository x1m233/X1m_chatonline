const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

// 创建应用
const app = express();
const server = http.createServer(app);

// 安全中间件
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 跨域配置（更安全且兼容）
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  pingTimeout: 60000,
  pingInterval: 25000
});

// 存储在线用户
let onlineUsers = [];

// 输入验证函数
function validateUser(user) {
  if (!user || typeof user !== 'object') return false;
  if (!user.name || typeof user.name !== 'string' || user.name.trim().length === 0) return false;
  if (user.name.length > 20) return false; // 用户名长度限制
  if (!user.avatar || typeof user.avatar !== 'string') return false;
  return true;
}

function validateMessage(message) {
  if (!message || typeof message !== 'object') return false;
  if (!message.sender || !validateUser(message.sender)) return false;
  if (!message.content || typeof message.content !== 'string') return false;
  if (message.content.length > 1000) return false; // 消息长度限制
  return true;
}

function validateFileData(fileData) {
  if (!fileData || typeof fileData !== 'object') return false;
  if (!fileData.sender || !validateUser(fileData.sender)) return false;
  if (!fileData.fileName || typeof fileData.fileName !== 'string') return false;
  if (!fileData.fileType || typeof fileData.fileType !== 'string') return false;
  if (!fileData.fileData || typeof fileData.fileData !== 'string') return false;
  // 文件大小限制（5MB）
  if (fileData.fileData.length > 5 * 1024 * 1024) return false;
  return true;
}

// 处理连接
io.on('connection', (socket) => {
  console.log('新连接:', socket.id);

  // 心跳检测
  socket.on('ping', (cb) => {
    if (typeof cb === 'function') {
      cb('pong');
    }
  });

  // 用户加入
  socket.on('user_join', (user) => {
    try {
      if (!validateUser(user)) {
        socket.emit('error', '用户信息无效');
        return;
      }

      // 检查用户名是否已存在
      const existingUser = onlineUsers.find(item => item.user.name === user.name);
      if (existingUser) {
        socket.emit('error', '用户名已存在，请选择其他用户名');
        return;
      }

      onlineUsers.push({ id: socket.id, user });
      io.emit('system_message', `${user.name} 加入聊天室`);
      io.emit('update_online_count', onlineUsers.length);
      // 发送在线用户列表给所有用户
      io.emit('update_online_users', onlineUsers.map(item => item.user));
    } catch (error) {
      console.error('用户加入错误:', error);
      socket.emit('error', '服务器内部错误');
    }
  });

  // 接收消息并转发（群聊）
  socket.on('send_message', (message) => {
    try {
      if (!validateMessage(message)) {
        socket.emit('error', '消息格式无效');
        return;
      }

      // XSS防护：转义HTML特殊字符
      message.content = message.content
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;');

      // 广播给所有用户（包括发送者）
      io.emit('new_message', message);
    } catch (error) {
      console.error('发送消息错误:', error);
      socket.emit('error', '发送消息失败');
    }
  });

  // 处理私聊消息
  socket.on('send_private_message', (data) => {
    try {
      if (!data || !data.targetUserId || !data.message) {
        socket.emit('error', '私聊数据无效');
        return;
      }

      if (!validateMessage(data.message)) {
        socket.emit('error', '消息格式无效');
        return;
      }

      // XSS防护
      data.message.content = data.message.content
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;');

      const targetUser = onlineUsers.find(item => item.user.name === data.targetUserId);
      if (targetUser) {
        // 发送给目标用户
        io.to(targetUser.id).emit('private_message', data.message);
        // 发送给自己
        io.to(socket.id).emit('private_message', data.message);
      } else {
        socket.emit('error', '用户不在线');
      }
    } catch (error) {
      console.error('私聊消息错误:', error);
      socket.emit('error', '发送私聊消息失败');
    }
  });

  // 处理撤回消息（群聊）
  socket.on('recall_message', (data) => {
    try {
      if (!data || !data.messageId) {
        socket.emit('error', '撤回数据无效');
        return;
      }
      
      // 广播消息撤回通知给所有用户
      io.emit('message_recalled', {
        messageId: data.messageId,
        recalledBy: socket.id
      });
      
      console.log('消息已撤回:', data.messageId);
    } catch (error) {
      console.error('撤回消息错误:', error);
      socket.emit('error', '撤回消息失败');
    }
  });

  // 处理撤回私聊消息
  socket.on('recall_private_message', (data) => {
    try {
      if (!data || !data.messageId || !data.targetUserId) {
        socket.emit('error', '撤回私聊数据无效');
        return;
      }
      
      // 查找目标用户
      const targetUser = onlineUsers.find(user => user.user.name === data.targetUserId);
      if (targetUser) {
        // 发送撤回通知给目标用户
        io.to(targetUser.id).emit('message_recalled', {
          messageId: data.messageId,
          recalledBy: socket.id
        });
      }
      
      console.log('私聊消息已撤回:', data.messageId);
    } catch (error) {
      console.error('撤回私聊消息错误:', error);
      socket.emit('error', '撤回私聊消息失败');
    }
  });

  // 用户离开
  socket.on('disconnect', () => {
    try {
      const leaveUser = onlineUsers.find(item => item.id === socket.id);
      if (leaveUser) {
        onlineUsers = onlineUsers.filter(item => item.id !== socket.id);
        io.emit('system_message', `${leaveUser.user.name} 离开聊天室`);
        io.emit('update_online_count', onlineUsers.length);
        // 更新在线用户列表
        io.emit('update_online_users', onlineUsers.map(item => item.user));
      }
      console.log('断开连接:', socket.id);
    } catch (error) {
      console.error('用户离开错误:', error);
    }
  });
  
  // 文件传输功能 - 群聊
  socket.on('send_file', (fileData) => {
    try {
      if (!validateFileData(fileData)) {
        socket.emit('error', '文件数据无效或过大（最大5MB）');
        return;
      }

      // 检查文件类型
      const allowedTypes = ['image/', 'video/', 'audio/', 'application/pdf', 'text/'];
      const isValidType = allowedTypes.some(type => fileData.fileType.startsWith(type));
      
      if (!isValidType) {
        socket.emit('error', '不支持的文件类型');
        return;
      }

      // 广播给所有用户（包括发送者）
      io.emit('new_file', fileData);
    } catch (error) {
      console.error('文件传输错误:', error);
      socket.emit('error', '文件传输失败');
    }
  });
  
  // 文件传输功能 - 私聊
  socket.on('send_private_file', (data) => {
    try {
      if (!data || !data.targetUserId || !data.fileData) {
        socket.emit('error', '文件数据无效');
        return;
      }

      if (!validateFileData(data.fileData)) {
        socket.emit('error', '文件数据无效或过大（最大5MB）');
        return;
      }

      // 检查文件类型
      const allowedTypes = ['image/', 'video/', 'audio/', 'application/pdf', 'text/'];
      const isValidType = allowedTypes.some(type => data.fileData.fileType.startsWith(type));
      
      if (!isValidType) {
        socket.emit('error', '不支持的文件类型');
        return;
      }

      const targetUser = onlineUsers.find(item => item.user.name === data.targetUserId);
      if (targetUser) {
        // 只发送给目标用户
        io.to(targetUser.id).emit('private_file', data.fileData);
      } else {
        socket.emit('error', '用户不在线');
      }
    } catch (error) {
      console.error('私聊文件传输错误:', error);
      socket.emit('error', '私聊文件传输失败');
    }
  });

  // 错误处理
  socket.on('error', (error) => {
    console.error('客户端错误:', error);
  });
});

// 静态文件服务
app.use(express.static(path.join(__dirname, '.')));

// 全局错误处理中间件
app.use((err, req, res, next) => {
  console.error('服务器错误:', err);
  res.status(500).json({ error: '服务器内部错误' });
});

// 404处理
app.use((req, res) => {
  res.status(404).json({ error: '接口不存在' });
});

// 启动服务器（使用命令行参数或默认3001端口）
const PORT = process.argv[2] || 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`服务器运行在 http://0.0.0.0:${PORT} (公网可访问)`);
  console.log(`您可以通过 http://101.200.34.186:${PORT} 访问`);
  console.log(`安全措施已启用：`);
  console.log(`- 输入验证和XSS防护`);
  console.log(`- 文件类型和大小限制（5MB）`);
  console.log(`- 心跳检测和连接稳定性优化`);
  console.log(`- 错误处理和日志记录`);
}).on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口${PORT}被占用！请用命令: node server.js [新端口号] 更换端口`);
    process.exit(1);
  }
  console.error('服务器启动错误:', err);
  process.exit(1);
});