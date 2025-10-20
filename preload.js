// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // 从渲染器到主进程
    send: (channel, data) => {
        ipcRenderer.send(channel, data);
    },
    // 从主进程到渲染器
    on: (channel, func) => {
        const subscription = (event, ...args) => func(...args);
        ipcRenderer.on(channel, subscription);
        // 返回一个取消订阅的函数
        return () => ipcRenderer.removeListener(channel, subscription);
    },
    // 双向通信
    invoke: (channel, data) => {
        return ipcRenderer.invoke(channel, data);
    }
});
