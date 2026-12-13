import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, Api, Signal } from '../shared/model'

function method<K extends keyof Api>(key: K) {
  return (...args: Parameters<Api[K]>) => ipcRenderer.invoke('oneshot:' + key, ...args)
}
const bridge: Bridge = {
  mac: process.platform === 'darwin',
  init: method('init'),
  thumbnail: method('thumbnail'),
  state: method('state'),
  loginItem: method('loginItem'),
  configure: method('configure'),
  start: method('start'),
  choose: method('choose'),
  recall: method('recall'),
  togglePins: method('togglePins'),
  nudgePin: method('nudgePin'),
  paste: method('paste'),
  open: method('open'),
  edit: method('edit'),
  history: method('history'),
  finish: method('finish'),
  text: method('text'),
  ocr: method('ocr'),
  session: method('session'),
  nextFrame: method('nextFrame'),
  recording: method('recording'),
  movePin: method('movePin'),
  saveVideo: method('saveVideo'),
  videoChunk: method('videoChunk'),
  pin: method('pin'),
  zoom: method('zoom'),
  claim: method('claim'),
  window: method('window'),
  listen(handler) {
    const receive = (_event: unknown, signal: Signal) => handler(signal)
    ipcRenderer.on('oneshot:event', receive)
    return () => {
      ipcRenderer.off('oneshot:event', receive)
    }
  },
}
contextBridge.exposeInMainWorld('shot', bridge)
