// Phần duy nhất trang web trong app được gọi ra ngoài: chọn thư mục, đổi màu thanh tiêu đề.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('meatro', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  setTheme: (name) => ipcRenderer.send('theme', name),
});
