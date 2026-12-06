// Bridge between the avatar page (frontend, ?mode=desktop) and main.js.
// The page only gets these few functions, not Node or Electron itself.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sakiDesktop', {
  // true = the mouse is over SAKI (catch clicks), false = let clicks through.
  setHit: (hit) => ipcRenderer.send('saki:hit', !!hit),
  // Drag the window with the mouse (main.js follows the cursor until dragEnd).
  dragStart: () => ipcRenderer.send('saki:drag', true),
  dragEnd: () => ipcRenderer.send('saki:drag', false),
  // Right-click on SAKI: the tray menu.
  openMenu: () => ipcRenderer.send('saki:menu'),
  // Chat box open: the whole window catches the mouse and gets keyboard focus.
  setInteractive: (on) => ipcRenderer.send('saki:interactive', !!on),
  // The push-to-talk hotkey was pressed (start or stop a voice message).
  onTalk: (cb) => {
    const listener = () => cb()
    ipcRenderer.on('saki:talk', listener)
    return () => ipcRenderer.removeListener('saki:talk', listener)
  },
  // You stayed on another app window (only when "Comment on what I'm doing" is on).
  onFocus: (cb) => {
    const listener = (_e, info) => cb(info)
    ipcRenderer.on('saki:focus', listener)
    return () => ipcRenderer.removeListener('saki:focus', listener)
  },
  // A one-off move from main.js: 'dizzy', 'goodbye', 'trip', 'dance'.
  onGesture: (cb) => {
    const listener = (_e, name) => cb(name)
    ipcRenderer.on('saki:gesture', listener)
    return () => ipcRenderer.removeListener('saki:gesture', listener)
  },
  // Where the mouse is, relative to SAKI's window (px), whenever it moves.
  onCursor: (cb) => {
    const listener = (_e, p) => cb(p)
    ipcRenderer.on('saki:cursor', listener)
    return () => ipcRenderer.removeListener('saki:cursor', listener)
  },
  // She dozed off / woke up (main.js pauses walks while she sleeps).
  setAsleep: (on) => ipcRenderer.send('saki:asleep', !!on),
  // Hands-free talking on/off (checkbox in her menu), and when it changes.
  handsFree: () => ipcRenderer.invoke('saki:hands-free'),
  onHandsFree: (cb) => {
    const listener = (_e, on) => cb(!!on)
    ipcRenderer.on('saki:hands-free', listener)
    return () => ipcRenderer.removeListener('saki:hands-free', listener)
  },
  // The hotkey's name, for the hint under the chat box.
  talkKey: () => ipcRenderer.invoke('saki:talk-key'),
  // Body state from the physics in main.js: 'standing' | 'held' | 'falling' | 'landing' | 'sitting' | 'walkLeft' | 'walkRight' | 'peekLeft' | 'peekRight'.
  // Returns a function that stops listening.
  onBody: (cb) => {
    const listener = (_e, state) => cb(state)
    ipcRenderer.on('saki:body', listener)
    return () => ipcRenderer.removeListener('saki:body', listener)
  },
})
