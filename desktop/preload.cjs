const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("meridianDesktop", Object.freeze({
  openFocusWindow: () => ipcRenderer.invoke("focus:open"),
  updateFocusState: state => ipcRenderer.invoke("focus:update-state", state),
  openToddleSession: () => ipcRenderer.invoke("toddle:open"),
  readToddlePage: () => ipcRenderer.invoke("toddle:read"),
  saveOpenAiKey: key => ipcRenderer.invoke("openai:save-key", key),
  clearOpenAiKey: () => ipcRenderer.invoke("openai:clear-key"),
  confirmOpenAiUse: purpose => ipcRenderer.invoke("openai:consent", purpose)
}));
