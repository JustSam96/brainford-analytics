const {contextBridge,ipcRenderer}=require('electron');
const i=c=>a=>ipcRenderer.invoke(c,a);
contextBridge.exposeInMainWorld('bf',{dbQuery:i('db:query'),runScript:i('script:run'),exportReport:i('report:export'),pickFile:i('file:pick'),connList:i('conn:list'),connSave:i('conn:save'),connDelete:i('conn:delete'),loadExcel:i('src:excel'),loadUrl:i('src:url'),loadGsheet:i('src:gsheet'),storeGet:i('store:get'),storeSet:i('store:set')});
