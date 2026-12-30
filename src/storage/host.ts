// True on a hosted deployment, false on this computer's dev server.
export const online = typeof location !== 'undefined' &&
  !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
