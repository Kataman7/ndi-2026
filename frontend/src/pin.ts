// The cockpit PIN, typed by a person: kept in this page's memory only, never in storage,
// the URL or the build. Shared by every human control (Valider, Couper la liaison, clés jury).
let memoryPin = ''

export const getPin = () => memoryPin
export const setPin = (pin: string) => {
  memoryPin = pin
}
