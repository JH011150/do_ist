'use strict';
// preload.js : 화면(renderer)이 main에게 "요청"할 수 있는 통로만 열어 둔 파일이에요.
// 화면에서는 window.api.xxx() 로 쓰고, 파일을 직접 만지는 건 main.js 만 해요.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    // → { data, warning?, error? }
    loadData: () => ipcRenderer.invoke('data:load'),
    // → { ok: true } 또는 { ok: false, error }
    saveData: (data) => ipcRenderer.invoke('data:save', data),

    getSettings: () => ipcRenderer.invoke('settings:get'),
    setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
    onSettingsChanged: (callback) => ipcRenderer.on('settings:changed', (_event, settings) => callback(settings)),
});
