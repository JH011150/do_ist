const { app, BrowserWindow, ipcMain } = require('electron/main');
const path = require('path');
const fs = require('fs');

const getDataPath = () => path.join(__dirname, 'todolist.json')

const loadData = () => {
    try{
        return JSON.parse(fs.readFileSync(getDataPath(), 'utf-8'));
    } catch {
        console.log('불러오기 실패:', getDataPath(), err.message);
        return{};
    }
};

const saveData = (data) => {
    fs.writeFileSync(getDataPath(), JSON.stringify(data,null,2), 'utf-8');
};

ipcMain.handle('data:load', () => loadData());
ipcMain.handle('data:save', (event, data) => saveData(data));

const createWindow = () => {
    const win = new BrowserWindow({
        width: 800,
        height: 600,
        webPreferences: {
            preload: path.join(__dirname,'preload.js')
        }
    });

    win.loadFile('index.html').catch(err => console.log(err));
};

app.whenReady().then(()=>{
    createWindow();

    app.on('activate', ()=> {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed',()=>{
    if (process.platform !== 'darwin') {
        app.quit();
    }
});