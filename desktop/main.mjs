import { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } from "electron";
import { createServer } from "node:net";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(directory, "..");
const defaultToddleUrl = "https://web.toddleapp.com/";
let baseUrl;
let mainWindow;
let focusWindow;
let toddleWindow;
let activeToddleWindow;
const toddleWindows = new Set();
let focusBlockState = { sites: [], active: false, updatedAt: 0 };
const hasSingleInstanceLock = app.requestSingleInstanceLock();

function openAiKeyPath(dataDirectory) {
  return path.join(dataDirectory, "openai-api-key.bin");
}

async function loadOpenAiKey(dataDirectory) {
  let encrypted;
  try {
    encrypted = await readFile(openAiKeyPath(dataDirectory));
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("Windows/macOS secure storage is unavailable, so Meridian cannot safely unlock the saved OpenAI key.");
  }
  const key = safeStorage.decryptString(encrypted);
  if (!key.startsWith("sk-")) throw new Error("The saved OpenAI key is invalid. Remove it in Revision Studio and add a valid API key.");
  process.env.MERIDIAN_OPENAI_API_KEY = key;
}

async function saveOpenAiKey(dataDirectory, value) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("Windows/macOS secure storage is unavailable. Meridian won't save the API key.");
  }
  const key = typeof value === "string" ? value.trim() : "";
  if (!key.startsWith("sk-") || key.length > 500 || /[\r\n]/.test(key)) {
    throw new Error("Enter a valid OpenAI API key starting with sk-.");
  }
  const encrypted = safeStorage.encryptString(key);
  await writeFile(openAiKeyPath(dataDirectory), encrypted, { mode: 0o600 });
  process.env.MERIDIAN_OPENAI_API_KEY = key;
}

async function clearOpenAiKey(dataDirectory) {
  delete process.env.MERIDIAN_OPENAI_API_KEY;
  try {
    await unlink(openAiKeyPath(dataDirectory));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function reservePort(port = 0) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(port, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function getPersistentPort(dataDirectory) {
  const portFile = path.join(dataDirectory, "meridian.port");
  await mkdir(dataDirectory, { recursive: true });
  let savedPort = 0;
  try {
    const parsedPort = Number((await readFile(portFile, "utf8")).trim());
    if (Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536) savedPort = parsedPort;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let port;
  try {
    port = savedPort ? await reservePort(savedPort) : await reservePort();
  } catch (error) {
    if (!savedPort || error.code !== "EADDRINUSE") throw error;
    port = await reservePort();
  }
  await writeFile(portFile, String(port), "utf8");
  return port;
}

async function waitForBackend() {
  let lastError;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
      lastError = new Error(`Meridian's local service returned ${response.status}.`);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Meridian's local service did not start: ${lastError?.message || "unknown error"}`);
}

function secureWindowOptions(options) {
  return {
    ...options,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...options.webPreferences
    }
  };
}

function openExternalHttps(event, url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      event.preventDefault();
      void shell.openExternal(parsed.href);
    }
  } catch {
    event.preventDefault();
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow(secureWindowOptions({
    width: 1440,
    height: 960,
    minWidth: 850,
    minHeight: 640,
    show: false,
    backgroundColor: "#f4f6fb",
    title: "Meridian",
    webPreferences: { preload: path.join(directory, "preload.cjs") }
  }));
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    try {
      if (new URL(url).origin === new URL(baseUrl).origin) return;
    } catch {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    openExternalHttps(event, url);
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
    if (focusWindow && !focusWindow.isDestroyed()) focusWindow.close();
  });
  void mainWindow.loadURL(baseUrl);
}

function openFocusWindow() {
  if (focusWindow && !focusWindow.isDestroyed()) {
    focusWindow.show();
    focusWindow.focus();
    return;
  }
  focusWindow = new BrowserWindow(secureWindowOptions({
    width: 430,
    height: 590,
    minWidth: 360,
    minHeight: 480,
    title: "Meridian Focus",
    backgroundColor: "#172235",
    webPreferences: {}
  }));
  focusWindow.on("closed", () => { focusWindow = null; });
  void focusWindow.loadURL(`${baseUrl}/focus.html`);
}

function isToddleUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "toddleapp.com" || url.hostname.endsWith(".toddleapp.com"));
  } catch {
    return false;
  }
}

function trackToddleWindow(window) {
  toddleWindows.add(window);
  activeToddleWindow = window;
  window.on("focus", () => { activeToddleWindow = window; });
  window.on("closed", () => {
    toddleWindows.delete(window);
    if (window === toddleWindow) toddleWindow = null;
    if (activeToddleWindow === window) activeToddleWindow = [...toddleWindows].pop() || null;
  });
}

function blockedHostForUrl(value) {
  if (!focusBlockState.active || Date.now() - focusBlockState.updatedAt > 15_000) return "";
  let hostname;
  try {
    hostname = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
  return focusBlockState.sites.find(host => hostname === host || hostname.endsWith(`.${host}`)) || "";
}

function enforceCurrentToddlePages() {
  if (!focusBlockState.active) return;
  for (const window of toddleWindows) {
    if (window.isDestroyed()) continue;
    const blockedHost = blockedHostForUrl(window.webContents.getURL());
    if (blockedHost) {
      void window.loadURL(`${baseUrl}/blocked.html?site=${encodeURIComponent(blockedHost)}`)
        .catch(error => console.error("Meridian couldn't show a blocked-site page:", error));
    }
  }
}

function configureToddleSiteBlocking() {
  const toddleSession = session.fromPartition("persist:meridian-toddle");
  toddleSession.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (details, callback) => {
    let requestOrigin;
    try { requestOrigin = new URL(details.url).origin; }
    catch { callback({}); return; }
    if (requestOrigin === new URL(baseUrl).origin) { callback({}); return; }
    const blockedHost = blockedHostForUrl(details.url);
    if (!blockedHost) { callback({}); return; }
    if (details.resourceType === "mainFrame") {
      callback({ redirectURL: `${baseUrl}/blocked.html?site=${encodeURIComponent(blockedHost)}` });
      return;
    }
    callback(details.resourceType === "subFrame" ? { cancel: true } : {});
  });
}

function openToddleSession() {
  if (activeToddleWindow && !activeToddleWindow.isDestroyed()) {
    activeToddleWindow.show();
    activeToddleWindow.focus();
    return;
  }
  toddleWindow = new BrowserWindow(secureWindowOptions({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 600,
    title: "Toddle — Meridian private session",
    backgroundColor: "#ffffff",
    webPreferences: { partition: "persist:meridian-toddle" }
  }));
  toddleWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      if (new URL(url).protocol !== "https:") return { action: "deny" };
    } catch {
      return { action: "deny" };
    }
    return {
      action: "allow",
      overrideBrowserWindowOptions: secureWindowOptions({
        width: 1100,
        height: 760,
        webPreferences: { partition: "persist:meridian-toddle" }
      })
    };
  });
  trackToddleWindow(toddleWindow);
  toddleWindow.webContents.on("did-create-window", childWindow => trackToddleWindow(childWindow));
  void toddleWindow.loadURL(defaultToddleUrl);
}

async function readToddlePage() {
  const pageWindow = activeToddleWindow;
  if (!pageWindow || pageWindow.isDestroyed()) {
    return { allowed: false, reason: "Open Toddle in Meridian first." };
  }
  if (!isToddleUrl(pageWindow.webContents.getURL())) {
    return { allowed: false, reason: "The current page is not a Toddle page." };
  }
  const currentPage = new URL(pageWindow.webContents.getURL());
  const consent = await dialog.showMessageBox(mainWindow, {
    type: "question",
    title: "Allow Meridian to read this Toddle page?",
    message: `Allow visible text from ${currentPage.hostname}${currentPage.pathname} to be read once?`,
    detail: "If you continue, visible text is analyzed on this computer with Ollama if available, or with Meridian's offline reader. It is not sent to a cloud AI unless you separately approve a second prompt. Meridian will ask again the next time you request page reading.",
    buttons: ["Allow once", "Cancel"],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  if (consent.response !== 0) return { allowed: false, reason: "Page reading cancelled. No page text was read." };
  if (activeToddleWindow !== pageWindow || pageWindow.isDestroyed() || !isToddleUrl(pageWindow.webContents.getURL())) {
    return { allowed: false, reason: "The Toddle page changed before it could be read." };
  }
  const frames = pageWindow.webContents.mainFrame.framesInSubtree;
  const frameTexts = [];
  const frameErrors = [];
  for (const frame of frames) {
    if (!isToddleUrl(frame.url)) continue;
    try {
      const frameText = await frame.executeJavaScript(`(() => {
        const bodyText = document.body?.innerText || "";
        const visibleControls = [...document.querySelectorAll("button, a, [role='button'], [aria-label], input, textarea, select")]
          .filter(element => element.getClientRects().length)
          .map(element => element.innerText || element.getAttribute("aria-label") || element.getAttribute("placeholder") || "")
          .filter(Boolean);
        return [document.title, bodyText, ...visibleControls].join("\\n").slice(0, 18000);
      })()`);
      if (typeof frameText === "string" && frameText.trim()) frameTexts.push(frameText.trim());
    } catch (error) {
      frameErrors.push(error.message);
    }
  }
  if (!frameTexts.length && frameErrors.length) {
    throw new Error(`Meridian couldn't read the visible Toddle page: ${frameErrors[0]}`);
  }
  const text = [...new Set(frameTexts)].join("\n").slice(0, 18000);
  const resultUrl = pageWindow.webContents.getURL();
  if (!isToddleUrl(resultUrl)) return { allowed: false, reason: "The Toddle page changed before it could be read." };
  return { allowed: true, text, url: resultUrl };
}

ipcMain.handle("focus:open", () => {
  openFocusWindow();
  return { opened: true };
});

ipcMain.handle("focus:update-state", (event, state) => {
  if (!mainWindow || mainWindow.webContents !== event.sender) throw new Error("Focus blocking state can only be updated by Meridian's main window.");
  if (!state || typeof state !== "object" || !Array.isArray(state.sites) || state.sites.length > 100 || typeof state.active !== "boolean") {
    throw new Error("The focus blocking settings are invalid.");
  }
  const sites = [];
  for (const value of state.sites) {
    if (typeof value !== "string" || value.length > 253) throw new Error("A blocked website address is invalid.");
    let hostname;
    try {
      const parsed = new URL(value.includes("://") ? value : `https://${value}`);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only website addresses can be blocked.");
      hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    } catch (error) {
      throw new Error(`A blocked website address is invalid: ${error.message}`);
    }
    if (!hostname || !hostname.includes(".")) throw new Error("Enter a website domain such as example.com.");
    if (!sites.includes(hostname)) sites.push(hostname);
  }
  focusBlockState = { sites, active: state.active, updatedAt: Date.now() };
  enforceCurrentToddlePages();
  return { ok: true };
});

ipcMain.handle("toddle:open", () => {
  openToddleSession();
  return { opened: true };
});

ipcMain.handle("toddle:read", readToddlePage);
ipcMain.handle("openai:save-key", async (_event, key) => {
  await saveOpenAiKey(process.env.MERIDIAN_DATA_DIR, key);
  return { configured: true };
});
ipcMain.handle("openai:clear-key", async () => {
  await clearOpenAiKey(process.env.MERIDIAN_DATA_DIR);
  return { configured: false };
});
ipcMain.handle("openai:consent", async (event, purpose) => {
  const parent = BrowserWindow.fromWebContents(event.sender);
  const isToddle = purpose === "toddle";
  if (!isToddle && purpose !== "revision") return false;
  const choice = await dialog.showMessageBox(parent, {
    type: "warning",
    title: "Send selected study text to OpenAI?",
    message: isToddle
      ? "Send the visible text from this Toddle page to OpenAI for a task summary?"
      : "Send your revision materials to OpenAI to create a practice paper?",
    detail: isToddle
      ? "This sends the visible text you just approved from Toddle to OpenAI over the internet. Your OpenAI API account may be billed. Don't send private student information unless you have permission. Cancel sends nothing."
      : "This sends your saved curriculum, paper-pattern guide, readable uploaded PDF/Markdown text, and extra instructions to OpenAI over the internet. Your OpenAI API account may be billed. Don't send private student information unless you have permission. Cancel sends nothing.",
    buttons: ["Send once", "Cancel"],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  return choice.response === 0;
});

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  try {
    app.setAppUserModelId("app.meridian.student");
    const dataDirectory = path.resolve(process.env.MERIDIAN_DATA_DIR || app.getPath("userData"));
    const port = await getPersistentPort(dataDirectory);
    process.env.HOST = "127.0.0.1";
    process.env.PORT = String(port);
    process.env.MERIDIAN_DATA_DIR = dataDirectory;
    await loadOpenAiKey(dataDirectory);
    baseUrl = `http://127.0.0.1:${port}`;
    await import(pathToFileURL(path.join(projectDirectory, "server.mjs")).href);
    await waitForBackend();
    const denyBrowserPermission = (_contents, _permission, callback) => callback(false);
    session.defaultSession.setPermissionRequestHandler(denyBrowserPermission);
    const toddleSession = session.fromPartition("persist:meridian-toddle");
    toddleSession.setPermissionRequestHandler(denyBrowserPermission);
    configureToddleSiteBlocking();
    createMainWindow();
  } catch (error) {
    await dialog.showMessageBox({
      type: "error",
      title: "Meridian couldn't start",
      message: error.message,
      detail: "Close this message and try starting Meridian again. Your study data has not been deleted."
    });
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && baseUrl) createMainWindow();
});

app.on("second-instance", () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.on("window-all-closed", () => {
  focusBlockState = { ...focusBlockState, active: false };
  if (process.platform !== "darwin") app.quit();
});
